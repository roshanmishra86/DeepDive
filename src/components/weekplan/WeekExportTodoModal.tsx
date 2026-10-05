import { useState, useEffect, useRef } from 'react'
import type { Task } from '../../db/types'
import { formatPriorityDueDate } from '../../lib/weekPlan'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { Check } from '@phosphor-icons/react/dist/csr/Check'
import { MagnifyingGlass } from '@phosphor-icons/react/dist/csr/MagnifyingGlass'

export interface WeekExportTodoModalProps {
  isOpen: boolean
  onClose: () => void
  onExport: (taskIds: number[]) => Promise<void> | void
  priorities: Task[]
}

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function WeekExportTodoModal({
  isOpen,
  onClose,
  onExport,
  priorities,
}: WeekExportTodoModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [search, setSearch] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (isOpen) {
      setSelectedIds(new Set(priorities.map((p) => p.id)))
      setSearch('')
    }
  }, [isOpen, priorities])

  if (!isOpen) return null

  const filtered = priorities.filter((p) =>
    p.title.toLowerCase().includes(search.toLowerCase())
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
    if (selectedIds.size === filtered.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filtered.map((p) => p.id)))
    }
  }

  const handleConfirmExport = async () => {
    if (selectedIds.size === 0) return
    await onExport(Array.from(selectedIds))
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
        aria-label="Export to TODO"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Export to TODO</h2>
            <p className="week-todo-sub">
              Select weekly priorities to move back to the general TODO backlog.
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
          {priorities.length > 5 && (
            <div className="week-todo-controls-row">
              <div className="week-todo-search-box">
                <MagnifyingGlass size={14} className="week-todo-search-icon" aria-hidden="true" />
                <input
                  type="text"
                  className="week-todo-search-input"
                  placeholder="Filter priorities…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="week-todo-list-header">
            <span className="week-todo-list-count">
              Current priorities ({filtered.length})
            </span>
            {filtered.length > 0 && (
              <button
                type="button"
                className="week-todo-select-all-btn"
                onClick={handleSelectAll}
              >
                {selectedIds.size === filtered.length ? 'Deselect all' : 'Select all'}
              </button>
            )}
          </div>

          <div className="week-todo-list" role="list">
            {filtered.length === 0 ? (
              <div className="week-todo-empty">No priorities to export.</div>
            ) : (
              filtered.map((task) => {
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
                            Target: {formatPriorityDueDate(task.dueAt)}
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
            onClick={() => void handleConfirmExport()}
            disabled={selectedIds.size === 0}
          >
            Export to TODO {selectedIds.size > 0 ? `(${selectedIds.size})` : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
