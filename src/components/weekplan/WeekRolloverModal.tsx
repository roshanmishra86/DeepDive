import { useEffect, useRef } from 'react'
import type { PreviousWeekUnfinishedWork } from '../../lib/weekPlan'
import { formatDuration } from '../../lib/time'
import { formatPriorityDueDate } from '../../lib/weekPlan'
import { X } from '@phosphor-icons/react/dist/csr/X'
import { Clock } from '@phosphor-icons/react/dist/csr/Clock'
import { Target } from '@phosphor-icons/react/dist/csr/Target'

export interface WeekRolloverModalProps {
  isOpen: boolean
  unfinishedWork: PreviousWeekUnfinishedWork
  onConfirm: () => Promise<void> | void
  onDismiss: () => void
}

const FOCUSABLE_SELECTOR =
  'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function WeekRolloverModal({
  isOpen,
  unfinishedWork,
  onConfirm,
  onDismiss,
}: WeekRolloverModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const primaryBtn = panelRef.current?.querySelector<HTMLElement>('.btn-primary')
    if (primaryBtn) {
      primaryBtn.focus()
    } else {
      panelRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus()
    }
  }, [isOpen])

  if (!isOpen || unfinishedWork.totalCount === 0) return null

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onDismiss()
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

  const { blocks, priorities, totalCount } = unfinishedWork
  const countLabel = `${totalCount} unfinished ${totalCount === 1 ? 'item' : 'items'}`

  return (
    <div className="modal-overlay" onClick={onDismiss}>
      <div
        className="modal-panel week-rollover-modal"
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Previous week unfinished work"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="modal-header">
          <h2 className="modal-title">Unfinished Work from Previous Week</h2>
          <button
            type="button"
            className="btn-icon"
            onClick={onDismiss}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <p className="week-rollover-prompt">
            Should previous week unfinished work be imported to the current week?
          </p>
          <p className="week-rollover-sub">
            {countLabel} remaining from last week can be moved to your current week schedule.
          </p>

          <div className="week-rollover-list" role="list">
            {blocks.map((block) => (
              <div key={`block-${block.id}`} className="week-rollover-item" role="listitem">
                <div className="week-rollover-item-left">
                  <Clock size={14} className="week-rollover-icon" aria-hidden="true" />
                  <span className="week-rollover-item-title">{block.title}</span>
                </div>
                <div className="week-rollover-item-meta">
                  <span className="week-rollover-badge">{block.kind}</span>
                  <span>{formatDuration(block.durationMin)}</span>
                </div>
              </div>
            ))}

            {priorities.map((task) => (
              <div key={`priority-${task.id}`} className="week-rollover-item" role="listitem">
                <div className="week-rollover-item-left">
                  <Target size={14} className="week-rollover-icon" aria-hidden="true" />
                  <span className="week-rollover-item-title">{task.title}</span>
                </div>
                <div className="week-rollover-item-meta">
                  <span
                    className={`week-priority-badge ${task.priority === 'high' ? 'week-priority-badge-high' : task.priority === 'medium' ? 'week-priority-badge-medium' : 'week-priority-badge-low'}`}
                  >
                    {task.priority.charAt(0).toUpperCase() + task.priority.slice(1)}
                  </span>
                  {task.dueAt && <span>{formatPriorityDueDate(task.dueAt)}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn-secondary" onClick={onDismiss}>
            Don't Import
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void onConfirm()}
          >
            Import to Current Week
          </button>
        </div>
      </div>
    </div>
  )
}
