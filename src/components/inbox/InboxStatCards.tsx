import type { DayBlock } from '../../db/types'
import { computeInboxMetrics, formatFocusTime } from '../../lib/inbox'
import { ArrowCounterClockwise } from '@phosphor-icons/react/dist/csr/ArrowCounterClockwise'

interface InboxStatCardsProps {
  blocks: DayBlock[]
  onOpenImportTodo?: () => void
}

export function InboxStatCards({ blocks, onOpenImportTodo }: InboxStatCardsProps) {
  const metrics = computeInboxMetrics(blocks)

  return (
    <div className="inbox-stats-row">
      <div className="inbox-summary-metrics">
        <span className="inbox-summary-item">
          <strong className="inbox-summary-val">{metrics.capturedToday}</strong> captured
        </span>
        <span className="inbox-summary-sep" aria-hidden="true">·</span>
        <span className="inbox-summary-item">
          <strong className="inbox-summary-val">{metrics.completedToday}</strong> completed
        </span>
        <span className="inbox-summary-sep" aria-hidden="true">·</span>
        <span className="inbox-summary-item">
          <strong className="inbox-summary-val">{formatFocusTime(metrics.focusSecLogged)}</strong> focused
        </span>
      </div>

      {onOpenImportTodo && (
        <button
          type="button"
          className="inbox-summary-import-btn"
          onClick={onOpenImportTodo}
        >
          <ArrowCounterClockwise size={13} />
          <span>Import from TODO</span>
          {metrics.importedFromTodoCount > 0 && (
            <span className="inbox-summary-import-count">{metrics.importedFromTodoCount}</span>
          )}
        </button>
      )}
    </div>
  )
}

