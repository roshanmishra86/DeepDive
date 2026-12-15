import { useEffect } from 'react'
import { useArchiveStore } from '../../stores/archive'
import { useAppStore } from '../../stores/app'
import { useDayStore } from '../../stores/day'
import { openDatabase } from '../../db/index'
import { MonthCalendar } from '../archive/MonthCalendar'
import { DeepHoursHistogram } from '../archive/DeepHoursHistogram'
import { DayRecordPane } from '../archive/DayRecordPane'

export function ArchiveView() {
  const hydrate = useArchiveStore((s) => s.hydrate)
  const loading = useArchiveStore((s) => s.loading)
  const error = useArchiveStore((s) => s.error)
  const headline = useArchiveStore((s) => s.headline)
  const hasDayRecords = useArchiveStore((s) => s.hasDayRecords)
  const setView = useAppStore((s) => s.setView)

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const driver = await openDatabase()
        if (!mounted) return
        const today = useDayStore.getState().currentDay
        await hydrate(driver, today)
      } catch (err) {
        console.error('Failed to hydrate archive view:', err)
        if (mounted) {
          useArchiveStore.setState({ error: String(err), loading: false })
        }
      }
    })()
    return () => {
      mounted = false
    }
  }, [hydrate])

  const dayInitialLoading = loading && headline === null

  return (
    <div className="arc-view">
      <div className="arc-inner">
        <div className="arc-header">
          <div>
            <div className="arc-title">Archive</div>
            <div className="arc-subtitle">
              Every day you planned blocks. A dot means the day has a record — open it to see what actually landed.
            </div>
          </div>

          {headline && hasDayRecords && (
            <div className="arc-headline">
              <div className="arc-stat">
                <div className="arc-stat-value">{headline.blocksDone}</div>
                <div className="arc-stat-label">Blocks done</div>
              </div>
              <div className="arc-stat">
                <div className="arc-stat-value">
                  {headline.completionPct}
                  <span className="arc-stat-pct">%</span>
                </div>
                <div className="arc-stat-label">Completion</div>
              </div>
              <div className="arc-stat">
                <div className="arc-stat-value">{headline.dayStreak}</div>
                <div className="arc-stat-label">Day streak</div>
              </div>
            </div>
          )}
        </div>

        <div className="arc-body">
          {dayInitialLoading ? (
            <div className="arc-section-status">Loading archive…</div>
          ) : error ? (
            <div className="arc-section-status arc-section-error">Error: {error}</div>
          ) : !hasDayRecords ? (
            <div className="view-empty">
              <div className="view-empty-title">No recorded days yet</div>
              <div className="view-empty-text">The archive fills in as you plan days — every day with blocks or a shut-down note lands here.</div>
              <button type="button" className="btn-accent arc-empty-cta" onClick={() => setView('today')}>Plan today</button>
            </div>
          ) : (
            <div className="arc-main-row">
              <div className="arc-left-column">
                <MonthCalendar />
                <DeepHoursHistogram />
              </div>
              <DayRecordPane />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
