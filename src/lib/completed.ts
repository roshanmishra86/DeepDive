import type { Subtask, Task } from '../db/types'
import { formatTaskEstimate, formatDueChipLabel } from './todo'

export type CompletedSortKey = 'newest' | 'oldest' | 'title' | 'priority'

export interface CompletedTaskSummary {
  estimateLabel: string | null
  dueLabel: string | null
  subtaskSummary: string | null
  tags: string[]
  energy: string | null
}

/**
 * Returns a deduplicated array of all completed tasks from both
 * active tasks (with done = true) and archived tasks.
 * Sorted by most recently completed first by default.
 */
export function getCompletedTasks(tasks: Task[], archivedTasks: Task[]): Task[] {
  const seen = new Set<number>()
  const completedList: Task[] = []

  // Add active completed tasks
  for (const t of tasks) {
    if (t.done && !seen.has(t.id)) {
      seen.add(t.id)
      completedList.push(t)
    }
  }

  // Add archived tasks
  for (const t of archivedTasks) {
    if (!seen.has(t.id)) {
      seen.add(t.id)
      completedList.push(t)
    }
  }

  return sortCompletedTasks(completedList, 'newest')
}

/**
 * Formats a completion timestamp for display.
 * e.g. "Today at 3:30 PM", "Yesterday at 10:15 AM", "Mon, 5 Oct at 2:00 PM", or "12 Dec 2025 at 1:00 PM".
 */
export function formatCompletionDate(
  dateStr: string | null | undefined,
  now: Date = new Date()
): string {
  if (!dateStr) return 'Recently'
  const date = new Date(dateStr)
  if (Number.isNaN(date.getTime())) return 'Recently'

  const timeStr = date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()

  if (isSameDay) {
    return `Today at ${timeStr}`
  }

  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()

  if (isYesterday) {
    return `Yesterday at ${timeStr}`
  }

  const isSameYear = date.getFullYear() === now.getFullYear()
  const weekday = date.toLocaleDateString([], { weekday: 'short' })
  const month = date.toLocaleDateString([], { month: 'short' })
  const dayNum = date.getDate()

  if (isSameYear) {
    return `${weekday}, ${dayNum} ${month} at ${timeStr}`
  }

  return `${dayNum} ${month} ${date.getFullYear()} at ${timeStr}`
}

/**
 * Sorts completed tasks based on the chosen sort criterion.
 * Pure function returning a new array.
 */
export function sortCompletedTasks(tasks: Task[], sortKey: CompletedSortKey): Task[] {
  const priorityRank: Record<string, number> = {
    high: 0,
    medium: 1,
    low: 2,
  }

  return [...tasks].sort((a, b) => {
    if (sortKey === 'newest') {
      const timeA = new Date(a.completedAt ?? a.archivedAt ?? a.createdAt).getTime()
      const timeB = new Date(b.completedAt ?? b.archivedAt ?? b.createdAt).getTime()
      return timeB - timeA
    }
    if (sortKey === 'oldest') {
      const timeA = new Date(a.completedAt ?? a.archivedAt ?? a.createdAt).getTime()
      const timeB = new Date(b.completedAt ?? b.archivedAt ?? b.createdAt).getTime()
      return timeA - timeB
    }
    if (sortKey === 'title') {
      return a.title.localeCompare(b.title)
    }
    if (sortKey === 'priority') {
      const rankA = priorityRank[a.priority] ?? 1
      const rankB = priorityRank[b.priority] ?? 1
      if (rankA !== rankB) return rankA - rankB
      return a.title.localeCompare(b.title)
    }
    return 0
  })
}

/**
 * Filters completed tasks by query string and optional tag.
 */
export function filterCompletedTasks(
  tasks: Task[],
  query: string,
  tagFilter?: string | null
): Task[] {
  const q = query.trim().toLowerCase()
  return tasks.filter((task) => {
    if (tagFilter && (!task.tags || !task.tags.includes(tagFilter))) {
      return false
    }
    if (!q) return true
    const titleMatch = task.title.toLowerCase().includes(q)
    const notesMatch = task.notes ? task.notes.toLowerCase().includes(q) : false
    const tagMatch = task.tags ? task.tags.some((t) => t.toLowerCase().includes(q)) : false
    return titleMatch || notesMatch || tagMatch
  })
}

/**
 * Collects task metadata and information for display in the completed work list.
 */
export function getCompletedTaskSummary(
  task: Task,
  subtasks: Subtask[] = [],
  now: Date = new Date()
): CompletedTaskSummary {
  const estimateLabel = task.estimateMin ? formatTaskEstimate(task.estimateMin) : null
  const dueLabel = task.dueAt ? formatDueChipLabel(task.dueAt, now) : null

  let subtaskSummary: string | null = null
  if (subtasks.length > 0) {
    const doneCount = subtasks.filter((s) => s.done).length
    subtaskSummary = `${doneCount}/${subtasks.length} subtasks`
  }

  return {
    estimateLabel,
    dueLabel,
    subtaskSummary,
    tags: task.tags ?? [],
    energy: task.energy ?? null,
  }
}
