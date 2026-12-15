import { useEffect, useMemo, useState } from 'react'
import { useTasksStore } from '../../stores/tasks'
import { useAppStore } from '../../stores/app'
import { useDayStore } from '../../stores/day'
import { openDatabase } from '../../db/index'
import { fromDayKey } from '../../lib/time'
import { isEmptyNote, notePlainText } from '../../lib/richText'
import type { Task } from '../../db/types'
import {
  getCompletedTasks,
  formatCompletionDate,
  sortCompletedTasks,
  filterCompletedTasks,
  getCompletedTaskSummary,
  type CompletedSortKey,
} from '../../lib/completed'
import { SubtaskList } from '../todo/SubtaskList'
import { ConfirmActionModal } from '../common/ConfirmActionModal'
import { CheckCircle } from '@phosphor-icons/react/dist/csr/CheckCircle'
import { Clock } from '@phosphor-icons/react/dist/csr/Clock'
import { Calendar } from '@phosphor-icons/react/dist/csr/Calendar'
import { ArrowUUpLeft } from '@phosphor-icons/react/dist/csr/ArrowUUpLeft'
import { NotePencil } from '@phosphor-icons/react/dist/csr/NotePencil'
import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'
import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'
import { Lightning } from '@phosphor-icons/react/dist/csr/Lightning'
import { Tag } from '@phosphor-icons/react/dist/csr/Tag'

export function CompletedView() {
  const tasks = useTasksStore((s) => s.tasks)
  const archivedTasks = useTasksStore((s) => s.archivedTasks)
  const loading = useTasksStore((s) => s.loading)
  const loadingArchived = useTasksStore((s) => s.loadingArchived)
  const subtasksByTask = useTasksStore((s) => s.subtasksByTask)
  const hydrateActive = useTasksStore((s) => s.hydrateActive)
  const hydrateArchived = useTasksStore((s) => s.hydrateArchived)
  const restoreTaskAction = useTasksStore((s) => s.restoreTask)
  const removeTaskAction = useTasksStore((s) => s.removeTask)
  const setView = useAppStore((s) => s.setView)
  const openPlan = useAppStore((s) => s.openPlan)
  const currentDay = useDayStore((s) => s.currentDay)
  const nowMin = useDayStore((s) => s.nowMin)
  const now = useMemo(() => {
    const date = fromDayKey(currentDay)
    date.setMinutes(nowMin)
    return date
  }, [currentDay, nowMin])

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<CompletedSortKey>('newest')
  const [expandedNotesTaskId, setExpandedNotesTaskId] = useState<number | null>(null)
  const [expandedSubtasksTaskId, setExpandedSubtasksTaskId] = useState<number | null>(null)
  const [deleteTaskId, setDeleteTaskId] = useState<number | null>(null)
  const [restoredNotice, setRestoredNotice] = useState<string | null>(null)

  // Hydrate both active (where done = true) and archived completed tasks on mount
  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const driver = await openDatabase()
        if (!mounted) return
        await Promise.all([hydrateActive(), hydrateArchived(driver)])
      } catch (err) {
        console.error('Failed to hydrate completed tasks:', err)
      }
    })()
    return () => {
      mounted = false
    }
  }, [hydrateActive, hydrateArchived])

  // Clear restore notice after a short duration
  useEffect(() => {
    if (!restoredNotice) return
    const timer = setTimeout(() => setRestoredNotice(null), 3000)
    return () => clearTimeout(timer)
  }, [restoredNotice])

  // Gather all completed tasks
  const allCompleted = useMemo(() => {
    return getCompletedTasks(tasks, archivedTasks)
  }, [tasks, archivedTasks])

  // Available unique tags for filtering
  const allTags = useMemo(() => {
    const tagsSet = new Set<string>()
    for (const t of allCompleted) {
      if (t.tags) {
        for (const tag of t.tags) {
          tagsSet.add(tag)
        }
      }
    }
    return Array.from(tagsSet).sort()
  }, [allCompleted])

  // Filtered and sorted tasks
  const displayedTasks = useMemo(() => {
    const filtered = filterCompletedTasks(allCompleted, searchQuery, selectedTag)
    return sortCompletedTasks(filtered, sortKey)
  }, [allCompleted, searchQuery, selectedTag, sortKey])

  const handleRestore = async (task: Task) => {
    const success = await restoreTaskAction(task.id)
    if (success) {
      setRestoredNotice(`Restored "${task.title}" back to active work.`)
    }
  }

  const handleDeleteConfirm = async () => {
    if (deleteTaskId === null) return
    await removeTaskAction(deleteTaskId)
    setDeleteTaskId(null)
  }

  const taskToDelete = deleteTaskId !== null ? allCompleted.find((t) => t.id === deleteTaskId) : null
  const isLoading = (loading || loadingArchived) && allCompleted.length === 0

  return (
    <div className="completed-view">
      <div className="completed-inner">
        {/* Header */}
        <header className="completed-header">
          <div className="completed-header-main">
            <div className="completed-title-row">
              <h1 className="completed-title">Completed Work</h1>
              <span className="completed-count-badge">
                {allCompleted.length} {allCompleted.length === 1 ? 'task' : 'tasks'}
              </span>
            </div>
            <p className="completed-subtitle">
              All tasks completed across Today, Week, and your TODO backlog.
            </p>
          </div>

          {/* Controls: Search, Tag filter, Sort */}
          <div className="completed-controls">
            <div className="completed-search-wrap">
              <MagnifyingGlass size={15} className="completed-search-icon" />
              <input
                type="text"
                className="completed-search-input"
                placeholder="Search completed work..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search completed work"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="completed-search-clear"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="completed-select-wrap">
              <select
                className="completed-select"
                value={sortKey}
                onChange={(e) => setSortKey(e.target.value as CompletedSortKey)}
                aria-label="Sort completed tasks"
              >
                <option value="newest">Sort: Newest completed</option>
                <option value="oldest">Sort: Oldest completed</option>
                <option value="title">Sort: Title (A–Z)</option>
                <option value="priority">Sort: Priority</option>
              </select>
              <CaretDown size={12} className="completed-select-chevron" />
            </div>
          </div>

          {/* Quick Tag Filter Pills */}
          {allTags.length > 0 && (
            <div className="completed-tag-filter-row" role="group" aria-label="Filter by tag">
              <button
                type="button"
                className={`completed-tag-filter-pill${selectedTag === null ? ' active' : ''}`}
                onClick={() => setSelectedTag(null)}
              >
                All tags
              </button>
              {allTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  className={`completed-tag-filter-pill${selectedTag === tag ? ' active' : ''}`}
                  onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}

          {/* Notification feedback */}
          {restoredNotice && (
            <div className="completed-notice" role="status">
              <span>{restoredNotice}</span>
              <button
                type="button"
                className="completed-notice-cta"
                onClick={() => setView('todo')}
              >
                View in TODO →
              </button>
            </div>
          )}
        </header>

        {/* List View */}
        <div className="completed-body">
          {isLoading ? (
            <div className="completed-status-msg">Loading completed work…</div>
          ) : allCompleted.length === 0 ? (
            <div className="completed-empty">
              <div className="completed-empty-icon" aria-hidden>
                <CheckCircle size={44} weight="duotone" />
              </div>
              <h2 className="completed-empty-title">No completed tasks yet</h2>
              <p className="completed-empty-desc">
                Tasks completed in Today, Week, or TODO are automatically gathered here with completion dates and full details.
              </p>
              <div className="completed-empty-actions">
                <button
                  type="button"
                  className="btn-accent completed-empty-btn"
                  onClick={() => setView('todo')}
                >
                  Go to TODO
                </button>
                <button
                  type="button"
                  className="completed-empty-secondary-btn"
                  onClick={() => setView('today')}
                >
                  Go to Today
                </button>
              </div>
            </div>
          ) : displayedTasks.length === 0 ? (
            <div className="completed-empty">
              <h2 className="completed-empty-title">No matching tasks found</h2>
              <p className="completed-empty-desc">
                No completed tasks match your search query &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                className="btn-accent completed-empty-btn"
                onClick={() => {
                  setSearchQuery('')
                  setSelectedTag(null)
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="completed-list" role="list" aria-label="Completed tasks">
              {displayedTasks.map((task) => {
                const subtasks = subtasksByTask[task.id] ?? []
                const summary = getCompletedTaskSummary(task, subtasks)
                const completionTime = task.completedAt ?? task.archivedAt ?? task.createdAt
                const formattedDate = formatCompletionDate(completionTime)
                const hasNotes = Boolean(task.notes && !isEmptyNote(task.notes))
                const plainNotes = hasNotes ? notePlainText(task.notes).trim() : ''
                const isNotesExpanded = expandedNotesTaskId === task.id
                const isSubtasksExpanded = expandedSubtasksTaskId === task.id

                return (
                  <article className="completed-card" key={task.id} role="listitem">
                    <div className="completed-card-main">
                      {/* Check / restore button */}
                      <button
                        type="button"
                        className="completed-check-toggle"
                        onClick={() => void handleRestore(task)}
                        title="Click to restore to active work"
                        aria-label={`Restore "${task.title}" to active work`}
                      >
                        <CheckCircle size={20} weight="fill" className="completed-check-icon" />
                        <ArrowUUpLeft size={16} className="completed-check-hover-icon" />
                      </button>

                      {/* Content block */}
                      <div className="completed-card-content">
                        {/* Title and date row */}
                        <div className="completed-card-title-row">
                          <button
                            type="button"
                            className="completed-task-title-btn"
                            onClick={() => void openPlan({ kind: 'task', id: task.id })}
                            title="Open plan / notes"
                          >
                            {task.title}
                          </button>

                          <span className="completed-date-pill" title={completionTime ?? undefined}>
                            <Clock size={12} weight="bold" />
                            <span>Completed {formattedDate}</span>
                          </span>
                        </div>

                        {/* Metadata row: Priority, Due, Estimate, Tags, Energy, Subtasks */}
                        <div className="completed-meta-row">
                          {/* Priority */}
                          <span
                            className={`completed-pill completed-priority-pill ${
                              task.priority === 'high'
                                ? 'completed-priority-high'
                                : task.priority === 'medium'
                                  ? 'completed-priority-medium'
                                  : 'completed-priority-low'
                            }`}
                          >
                            <span className="completed-priority-dot" />
                            <span>{task.priority.charAt(0).toUpperCase() + task.priority.slice(1)}</span>
                          </span>

                          {/* Due Date */}
                          {summary.dueLabel && (
                            <span className="completed-pill">
                              <Calendar size={12} />
                              <span>{summary.dueLabel}</span>
                            </span>
                          )}

                          {/* Estimate */}
                          {summary.estimateLabel && (
                            <span className="completed-pill">
                              <Clock size={12} />
                              <span>{summary.estimateLabel}</span>
                            </span>
                          )}

                          {/* Energy */}
                          {summary.energy && (
                            <span className="completed-pill">
                              <Lightning size={12} />
                              <span>{summary.energy} energy</span>
                            </span>
                          )}

                          {/* Tags */}
                          {summary.tags.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              className="completed-pill completed-tag-pill"
                              onClick={() => setSelectedTag(tag)}
                              title={`Filter by #${tag}`}
                            >
                              <Tag size={11} />
                              <span>#{tag}</span>
                            </button>
                          ))}

                          {/* Subtasks summary */}
                          {summary.subtaskSummary && (
                            <button
                              type="button"
                              className={`completed-pill completed-subtasks-pill${isSubtasksExpanded ? ' active' : ''}`}
                              onClick={() =>
                                setExpandedSubtasksTaskId(isSubtasksExpanded ? null : task.id)
                              }
                              title="Toggle subtasks"
                            >
                              <span>{summary.subtaskSummary}</span>
                              <CaretDown size={10} className={`completed-chevron${isSubtasksExpanded ? ' rotate' : ''}`} />
                            </button>
                          )}

                          {/* Notes toggle button if notes exist */}
                          {hasNotes && (
                            <button
                              type="button"
                              className={`completed-pill completed-notes-toggle-pill${isNotesExpanded ? ' active' : ''}`}
                              onClick={() =>
                                setExpandedNotesTaskId(isNotesExpanded ? null : task.id)
                              }
                              title="Toggle notes preview"
                            >
                              <span>{isNotesExpanded ? 'Hide notes' : 'View notes'}</span>
                              <CaretDown size={10} className={`completed-chevron${isNotesExpanded ? ' rotate' : ''}`} />
                            </button>
                          )}
                        </div>

                        {/* Collapsible Notes Preview */}
                        {hasNotes && isNotesExpanded && (
                          <div className="completed-notes-preview">
                            <div className="completed-notes-text">{plainNotes}</div>
                          </div>
                        )}

                        {/* Collapsible Subtasks */}
                        {subtasks.length > 0 && isSubtasksExpanded && (
                          <div className="completed-subtasks-container">
                            <SubtaskList task={task} now={now} />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Actions: Restore, Plan, Delete */}
                    <div className="completed-card-actions">
                      <button
                        type="button"
                        className="completed-action-btn"
                        onClick={() => void handleRestore(task)}
                        title="Restore task to active work"
                        aria-label={`Restore ${task.title}`}
                      >
                        <ArrowUUpLeft size={15} />
                        <span>Restore</span>
                      </button>

                      <button
                        type="button"
                        className="btn-icon completed-action-btn"
                        onClick={() => void openPlan({ kind: 'task', id: task.id })}
                        title="Open notes and plan"
                        aria-label={`Open plan for ${task.title}`}
                      >
                        <NotePencil size={15} weight={task.notes ? 'fill' : 'regular'} />
                      </button>

                      <button
                        type="button"
                        className="btn-icon completed-action-btn completed-action-danger"
                        onClick={() => setDeleteTaskId(task.id)}
                        title="Delete task permanently"
                        aria-label={`Delete ${task.title}`}
                      >
                        <Trash size={15} />
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {taskToDelete && (
        <ConfirmActionModal
          title={`Delete "${taskToDelete.title}"?`}
          description="This will permanently delete this completed task. This action cannot be undone."
          confirmLabel="Delete task"
          destructive={true}
          onCancel={() => setDeleteTaskId(null)}
          onConfirm={() => void handleDeleteConfirm()}
        />
      )}
    </div>
  )
}
