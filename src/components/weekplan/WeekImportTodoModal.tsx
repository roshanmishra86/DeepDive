import { useState, useEffect, useRef } from 'react'
import type { Task } from '../../db/types'
import { fromDayKey } from '../../lib/time'
import { formatPriorityDueDate } from '../../lib/weekPlan'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { Plus } from '@phosphor-icons/react/dist/csr/Plus'
import { Check } from '@phosphor-icons/react/dist/csr/Check'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'

export interface WeekImportTodoModalProps {
  isOpen: boolean
  onClose: () => void
  onImport: (taskIds: number[], targetDay: string) => Promise<void> | void
  importableTasks: Task[]
  days: string[]
  defaultDay: string
}

function formatDayOption(dayKey: string): string {
  const date = fromDayKey(dayKey)
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' })
  const dayNum = date.getDate()
  const month = date.toLocaleDateString('en-US', { month: 'short' })
  return `${weekday} ${dayNum} ${month}`
}

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function WeekImportTodoModal({
  isOpen,
  onClose,
  onImport,
  importableTasks,
  days,
  defaultDay,
}: WeekImportTodoModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [search, setSearch] = useState('')
  const [targetDay, setTargetDay] = useState(defaultDay)
  const panelRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(new Set())
      setSearch('')
      setTargetDay(days.includes(defaultDay) ? defaultDay : days[0] ?? '')
      setTimeout(() => {
        searchInputRef.current?.focus()
      }, 50)
    }
  }, [isOpen, defaultDay, days])

  if (!isOpen) return null

  const filteredTasks = importableTasks.filter((t) =>
    t.title.toLowerCase().includes(search.toLowerCase())
  )

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleSelectAll = () => {
    if (selectedIds.size === filteredTasks.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredTasks.map((t) => t.id)))
    }
  }

  const handleQuickImportSingle = async (taskId: number) => {
    await onImport([taskId], targetDay)
    onClose()
  }

  const handleBulkImport = async () => {
    if (selectedIds.size === 0) return
    await onImport(Array.from(selectedIds), targetDay)
    onClose()
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab' || !panelRef.current) return
    const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-panel week-todo-modal"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Import from TODO"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Import from TODO</h2>
            <p className="week-todo-sub">
              Select tasks from your backlog to add to this week&apos;s priorities.
            </p>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="week-todo-controls-row">
            <div className="week-todo-search-box">
              <MagnifyingGlass size={14} className="week-todo-search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="text"
                className="week-todo-search-input"
                placeholder="Search TODO tasks…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="week-todo-day-select-group">
              <label htmlFor="week-todo-target-day" className="week-todo-day-label">
                Target day:
              </label>
              <select
                id="week-todo-target-day"
                className="week-todo-day-select"
                value={targetDay}
                onChange={(e) => setTargetDay(e.target.value)}
              >
                {days.map((d) => (
                  <option key={d} value={d}>
                    {formatDayOption(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="week-todo-list-header">
            <span className="week-todo-list-count">
              Available tasks ({filteredTasks.length})
            </span>
            {filteredTasks.length > 0 && (
              <button
                type="button"
                className="week-todo-select-all-btn"
                onClick={handleSelectAll}
              >
                {selectedIds.size === filteredTasks.length ? 'Deselect all' : 'Select all'}
              </button>
            )}
          </div>

          <div className="week-todo-list" role="list">
            {filteredTasks.length === 0 ? (
              <div className="week-todo-empty">
                {importableTasks.length === 0
                  ? 'No pending tasks found in TODO backlog.'
                  : 'No tasks matching your search.'}
              </div>
            ) : (
              filteredTasks.map((task) => {
                const isSelected = selectedIds.has(task.id)
                return (
                  <div
                    key={task.id}
                    className={`week-todo-item${isSelected ? ' week-todo-item-selected' : ''}`}
                    onClick={() => toggleSelect(task.id)}
                    role="listitem"
                  >
                    <div className="week-todo-item-left">
                      <div
                        className={`week-todo-checkbox${isSelected ? ' week-todo-checkbox-checked' : ''}`}
                        aria-hidden="true"
                      >
                        {isSelected && <Check size={11} weight="bold" />}
                      </div>
                      <div className="week-todo-item-content">
                        <span className="week-todo-item-title">{task.title}</span>
                        {task.dueAt && (
                          <span className="week-todo-item-due">
                            Due {formatPriorityDueDate(task.dueAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="week-todo-item-meta">
                      <span
                        className={`week-priority-badge ${
                          task.priority === 'high'
                            ? 'week-priority-badge-high'
                            : task.priority === 'medium'
                              ? 'week-priority-badge-medium'
                              : 'week-priority-badge-low'
                        }`}
                      >
                        {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)}
                      </span>
                      {task.estimateMin && (
                        <span className="week-todo-estimate">{task.estimateMin}m</span>
                      )}
                      <button
                        type="button"
                        className="week-todo-quick-import-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          void handleQuickImportSingle(task.id)
                        }}
                        aria-label={`Import ${task.title}`}
                        title="Import directly"
                      >
                        <Plus size={13} weight="bold" />
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleBulkImport()}
            disabled={selectedIds.size === 0}
          >
            Import {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
