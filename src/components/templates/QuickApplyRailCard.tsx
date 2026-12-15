import { useState } from 'react'
import { useTemplatesStore } from '../../stores/templates'
import { useDayStore } from '../../stores/day'

export function QuickApplyRailCard() {
  const templates = useTemplatesStore((s) => s.templates)
  const applyTemplateGtd = useTemplatesStore((s) => s.applyTemplateGtd)
  const currentDay = useDayStore((s) => s.currentDay)

  const [selectedTplId, setSelectedTplId] = useState<string>('')
  const [applying, setApplying] = useState(false)

  const handleApply = async () => {
    if (!selectedTplId) return
    const id = Number(selectedTplId)
    if (Number.isNaN(id)) return

    setApplying(true)
    try {
      await applyTemplateGtd(id, 'inbox', currentDay)
      setSelectedTplId('')
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="tpl-rail-widget">
      <div className="tpl-rail-head">
        <span className="tpl-rail-title">Quick apply</span>
        <span className="tpl-rail-sub">Apply a template directly to Today.</span>
      </div>

      <select
        className="tpl-rail-select"
        value={selectedTplId}
        onChange={(e) => setSelectedTplId(e.target.value)}
        aria-label="Select template to apply"
      >
        <option value="">Select a template...</option>
        {templates.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>

      <button
        type="button"
        className="tpl-rail-apply-btn"
        disabled={!selectedTplId || applying}
        onClick={() => void handleApply()}
      >
        {applying ? 'Applying…' : 'Apply'}
      </button>
    </div>
  )
}
