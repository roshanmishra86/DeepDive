import { describe, it, expect } from 'vitest'
import type { Subtask, Task } from '../db/types'
import {
  getCompletedTasks,
  formatCompletionDate,
  sortCompletedTasks,
  filterCompletedTasks,
  getCompletedTaskSummary,
} from './completed'

const makeTask = (id: number, patch: Partial<Task> = {}): Task => ({
  id,
  title: `Task ${id}`,
  notes: '',
  important: true,
  urgent: false,
  priority: 'medium',
  dueAt: null,
  estimateMin: 60,
  done: false,
  createdAt: '2026-10-01T08:00:00Z',
  archived: false,
  sort: id,
  completedAt: null,
  archivedAt: null,
  ...patch,
})

describe('completed utilities', () => {
  describe('getCompletedTasks', () => {
    it('gathers completed tasks from active tasks and archived tasks', () => {
      const activeIncomplete = makeTask(1, { done: false })
      const activeCompleted = makeTask(2, { done: true, completedAt: '2026-10-05T12:00:00Z' })
      const archivedTask = makeTask(3, { done: true, archived: true, archivedAt: '2026-10-04T12:00:00Z' })

      const result = getCompletedTasks([activeIncomplete, activeCompleted], [archivedTask])
      expect(result.map((t) => t.id)).toEqual([2, 3])
    })

    it('deduplicates tasks if present in both lists', () => {
      const taskInBoth = makeTask(1, { done: true, completedAt: '2026-10-05T12:00:00Z' })
      const result = getCompletedTasks([taskInBoth], [taskInBoth])
      expect(result).toHaveLength(1)
    })
  })

  describe('formatCompletionDate', () => {
    const baseNow = new Date('2026-10-05T15:30:00Z')

    it('returns "Recently" for empty, null, or invalid dates', () => {
      expect(formatCompletionDate(null, baseNow)).toBe('Recently')
      expect(formatCompletionDate(undefined, baseNow)).toBe('Recently')
      expect(formatCompletionDate('invalid-date', baseNow)).toBe('Recently')
    })

    it('formats today timestamp', () => {
      const todayIso = new Date('2026-10-05T09:15:00Z').toISOString()
      const formatted = formatCompletionDate(todayIso, baseNow)
      expect(formatted).toMatch(/^Today at /)
    })

    it('formats yesterday timestamp', () => {
      const yesterdayIso = new Date('2026-10-04T14:20:00Z').toISOString()
      const formatted = formatCompletionDate(yesterdayIso, baseNow)
      expect(formatted).toMatch(/^Yesterday at /)
    })

    it('formats earlier date in the same year with weekday and month', () => {
      const earlierIso = new Date('2026-08-12T10:00:00Z').toISOString()
      const formatted = formatCompletionDate(earlierIso, baseNow)
      expect(formatted).toContain('Aug')
    })

    it('formats previous year date including the full year', () => {
      const prevYearIso = new Date('2025-11-20T10:00:00Z').toISOString()
      const formatted = formatCompletionDate(prevYearIso, baseNow)
      expect(formatted).toContain('2025')
    })
  })

  describe('sortCompletedTasks', () => {
    it('sorts newest first by default', () => {
      const t1 = makeTask(1, { completedAt: '2026-10-01T10:00:00Z' })
      const t2 = makeTask(2, { completedAt: '2026-10-05T10:00:00Z' })
      const t3 = makeTask(3, { completedAt: '2026-10-03T10:00:00Z' })

      const sorted = sortCompletedTasks([t1, t2, t3], 'newest')
      expect(sorted.map((t) => t.id)).toEqual([2, 3, 1])
    })

    it('sorts oldest first', () => {
      const t1 = makeTask(1, { completedAt: '2026-10-01T10:00:00Z' })
      const t2 = makeTask(2, { completedAt: '2026-10-05T10:00:00Z' })

      const sorted = sortCompletedTasks([t1, t2], 'oldest')
      expect(sorted.map((t) => t.id)).toEqual([1, 2])
    })

    it('sorts by title alphabetically', () => {
      const t1 = makeTask(1, { title: 'Zeppelin' })
      const t2 = makeTask(2, { title: 'Alpha' })
      const t3 = makeTask(3, { title: 'Beta' })

      const sorted = sortCompletedTasks([t1, t2, t3], 'title')
      expect(sorted.map((t) => t.title)).toEqual(['Alpha', 'Beta', 'Zeppelin'])
    })

    it('sorts by priority: high -> medium -> low', () => {
      const t1 = makeTask(1, { priority: 'low', title: 'Task Low' })
      const t2 = makeTask(2, { priority: 'high', title: 'Task High' })
      const t3 = makeTask(3, { priority: 'medium', title: 'Task Medium' })

      const sorted = sortCompletedTasks([t1, t2, t3], 'priority')
      expect(sorted.map((t) => t.priority)).toEqual(['high', 'medium', 'low'])
    })
  })

  describe('filterCompletedTasks', () => {
    const tasks: Task[] = [
      makeTask(1, { title: 'Fix auth bug', notes: 'JWT token expiration', tags: ['backend', 'security'] }),
      makeTask(2, { title: 'Design landing page', notes: 'Use Figma tokens', tags: ['design'] }),
      makeTask(3, { title: 'Deploy release v1.2', notes: 'Production rollout', tags: ['devops', 'release'] }),
    ]

    it('matches task title case-insensitively', () => {
      const result = filterCompletedTasks(tasks, 'AUTH')
      expect(result.map((t) => t.id)).toEqual([1])
    })

    it('matches task notes case-insensitively', () => {
      const result = filterCompletedTasks(tasks, 'figma')
      expect(result.map((t) => t.id)).toEqual([2])
    })

    it('matches task tags case-insensitively', () => {
      const result = filterCompletedTasks(tasks, 'devops')
      expect(result.map((t) => t.id)).toEqual([3])
    })

    it('filters by tagFilter when provided', () => {
      const result = filterCompletedTasks(tasks, '', 'security')
      expect(result.map((t) => t.id)).toEqual([1])
    })

    it('returns all tasks when query is empty and no tagFilter is set', () => {
      const result = filterCompletedTasks(tasks, '')
      expect(result).toHaveLength(3)
    })
  })

  describe('getCompletedTaskSummary', () => {
    it('summarizes task estimate, due date, subtasks, tags, and energy', () => {
      const subtasks: Subtask[] = [
        { id: 101, taskId: 1, title: 'Sub 1', estimateMin: 15, done: true, sort: 0, createdAt: '', dueAt: null },
        { id: 102, taskId: 1, title: 'Sub 2', estimateMin: 15, done: true, sort: 1, createdAt: '', dueAt: null },
      ]
      const task = makeTask(1, {
        estimateMin: 45,
        dueAt: '2026-10-15T17:00:00Z',
        tags: ['weekly-priority', 'deep-work'],
        energy: 'high',
      })

      const summary = getCompletedTaskSummary(task, subtasks, new Date('2026-10-05T00:00:00Z'))
      expect(summary.estimateLabel).toBe('45 m')
      expect(summary.dueLabel).toBe('Due 15 Oct')
      expect(summary.subtaskSummary).toBe('2/2 subtasks')
      expect(summary.tags).toEqual(['weekly-priority', 'deep-work'])
      expect(summary.energy).toBe('high')
    })

    it('handles task without optional fields gracefully', () => {
      const task = makeTask(1, {
        estimateMin: null,
        dueAt: null,
        tags: [],
        energy: null,
      })

      const summary = getCompletedTaskSummary(task, [])
      expect(summary.estimateLabel).toBeNull()
      expect(summary.dueLabel).toBeNull()
      expect(summary.subtaskSummary).toBeNull()
      expect(summary.tags).toEqual([])
      expect(summary.energy).toBeNull()
    })
  })
})
