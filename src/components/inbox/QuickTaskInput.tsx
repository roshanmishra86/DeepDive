import { useState, useRef, useEffect, type KeyboardEvent } from 'react'
import type { EnergyLevel, InboxGroup } from '../../db/types'
import { useBlocksStore } from '../../stores/blocks'
import { useDayStore } from '../../stores/day'
import { addDays, fromDayKey, toDayKey } from '../../lib/time'
import { composeDueAt } from '../../lib/todo'
import { Lightning } from '@phosphor-icons/react/dist/csr/Lightning'
import { Clock } from '@phosphor-icons/react/dist/csr/Clock'
import { Tag } from '@phosphor-icons/react/dist/csr/Tag'
import { CalendarBlank } from '@phosphor-icons/react/dist/csr/CalendarBlank'
import { CaretDown } from '@phosphor-icons/react/dist/csr/CaretDown'

const ESTIMATE_OPTIONS = [15, 25, 30, 45, 60, 90]

const TAG_OPTIONS = [
  'Deep Work',
  'Admin',
  'Research',
  'Reading',
  'Communication',
  'Planning',
  'Errand',
]

const ENERGY_OPTIONS: { level: EnergyLevel; label: string }[] = [
  { level: 'high', label: 'High energy' },
  { level: 'medium', label: 'Medium energy' },
  { level: 'low', label: 'Low energy' },
]

export function QuickTaskInput() {
  const currentDay = useDayStore((s) => s.currentDay)
  const nowMin = useDayStore((s) => s.nowMin)
  const addInboxTask = useBlocksStore((s) => s.addInboxTask)

  const [saving, setSaving] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [title, setTitle] = useState('')
  const [energy, setEnergy] = useState<EnergyLevel | null>(null)
  const [estimateMin, setEstimateMin] = useState<number>(25)
  const [tags, setTags] = useState<string[]>([])
  const [dueChoice, setDueChoice] = useState<string | null>(null)

  const [activeMenu, setActiveMenu] = useState<'energy' | 'estimate' | 'tag' | 'due' | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  // Close menus on click outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setActiveMenu(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSubmit = async () => {
    const trimmed = title.trim()
    if (!trimmed || saving) return

    let group: InboxGroup = 'next'
    let dueAt: string | null = null

    if (dueChoice === 'waiting') {
      group = 'waiting'
    } else if (dueChoice === 'tomorrow') {
      const tomorrowKey = toDayKey(addDays(fromDayKey(currentDay), 1))
      dueAt = composeDueAt(tomorrowKey, '17:00')
      group = 'waiting'
    } else if (dueChoice === 'someday') {
      group = 'waiting'
    }

    setSaving(true)
    setSaveFailed(false)
    const id = await addInboxTask(currentDay, {
      title: trimmed,
      energy,
      estimateMin,
      tags: tags.length > 0 ? tags : undefined,
      dueAt,
      group,
      fromMin: nowMin,
    })

    setSaving(false)
    if (id === null) {
      setSaveFailed(true)
      return
    }
    setTitle('')
    setEnergy(null)
    setEstimateMin(25)
    setTags([])
    setDueChoice(null)
    setActiveMenu(null)
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void handleSubmit()
    }
  }

  return (
    <div className="quick-capture-card" ref={containerRef}>
      {saveFailed && <div className="modal-error" role="alert">Could not save to Today. Check TODO before retrying.</div>}
      <div className="quick-capture-top">
        <div className="quick-capture-circle" />
        <input
          type="text"
          readOnly={saving}
          className="quick-capture-input"
          placeholder="What needs to get done?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={handleKeyDown}
        />
      </div>

      <div className="quick-capture-bottom" inert={saving}>
        <div className="quick-capture-chips">
          {/* Energy Chip */}
          <div className="quick-chip-wrap">
            <button
              type="button"
              className={`quick-chip-btn ${energy ? 'quick-chip-btn-active' : ''}`}
              onClick={() => setActiveMenu(activeMenu === 'energy' ? null : 'energy')}
            >
              <Lightning size={13} />
              <span>{energy ? energy.charAt(0).toUpperCase() + energy.slice(1) : 'Energy'}</span>
              <CaretDown size={10} />
            </button>
            {activeMenu === 'energy' && (
              <div className="quick-chip-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={`quick-chip-menu-item ${energy === null ? 'quick-chip-menu-item-selected' : ''}`}
                  onClick={() => {
                    setEnergy(null)
                    setActiveMenu(null)
                  }}
                >
                  None
                </button>
                {ENERGY_OPTIONS.map((opt) => (
                  <button
                    type="button"
                    role="menuitem"
                    key={opt.level}
                    className={`quick-chip-menu-item ${energy === opt.level ? 'quick-chip-menu-item-selected' : ''}`}
                    onClick={() => {
                      setEnergy(opt.level)
                      setActiveMenu(null)
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Estimate Chip */}
          <div className="quick-chip-wrap">
            <button
              type="button"
              className={`quick-chip-btn ${estimateMin ? 'quick-chip-btn-active' : ''}`}
              onClick={() => setActiveMenu(activeMenu === 'estimate' ? null : 'estimate')}
            >
              <Clock size={13} />
              <span>{estimateMin ? `${estimateMin}m` : 'Estimate'}</span>
              <CaretDown size={10} />
            </button>
            {activeMenu === 'estimate' && (
              <div className="quick-chip-menu" role="menu">
                {ESTIMATE_OPTIONS.map((min) => (
                  <button
                    type="button"
                    role="menuitem"
                    key={min}
                    className={`quick-chip-menu-item ${estimateMin === min ? 'quick-chip-menu-item-selected' : ''}`}
                    onClick={() => {
                      setEstimateMin(min)
                      setActiveMenu(null)
                    }}
                  >
                    {min} min
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tag Chip */}
          <div className="quick-chip-wrap">
            <button
              type="button"
              className={`quick-chip-btn ${tags.length > 0 ? 'quick-chip-btn-active' : ''}`}
              onClick={() => setActiveMenu(activeMenu === 'tag' ? null : 'tag')}
            >
              <Tag size={13} />
              <span>{tags.length > 0 ? tags.join(', ') : 'Project / Tag'}</span>
              <CaretDown size={10} />
            </button>
            {activeMenu === 'tag' && (
              <div className="quick-chip-menu" role="menu">
                {TAG_OPTIONS.map((tagName) => {
                  const isSelected = tags.includes(tagName)
                  return (
                    <button
                      type="button"
                      role="menuitem"
                      key={tagName}
                      className={`quick-chip-menu-item ${isSelected ? 'quick-chip-menu-item-selected' : ''}`}
                      onClick={() => {
                        if (isSelected) {
                          setTags(tags.filter((t) => t !== tagName))
                        } else {
                          setTags([...tags, tagName])
                        }
                        setActiveMenu(null)
                      }}
                    >
                      {tagName}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Due Later Chip */}
          <div className="quick-chip-wrap">
            <button
              type="button"
              className={`quick-chip-btn ${dueChoice ? 'quick-chip-btn-active' : ''}`}
              onClick={() => setActiveMenu(activeMenu === 'due' ? null : 'due')}
            >
              <CalendarBlank size={13} />
              <span>{dueChoice ? dueChoice : 'Due later'}</span>
              <CaretDown size={10} />
            </button>
            {activeMenu === 'due' && (
              <div className="quick-chip-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={`quick-chip-menu-item ${dueChoice === null ? 'quick-chip-menu-item-selected' : ''}`}
                  onClick={() => {
                    setDueChoice(null)
                    setActiveMenu(null)
                  }}
                >
                  Today (Do Next)
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={`quick-chip-menu-item ${dueChoice === 'waiting' ? 'quick-chip-menu-item-selected' : ''}`}
                  onClick={() => {
                    setDueChoice('waiting')
                    setActiveMenu(null)
                  }}
                >
                  Waiting / Later
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={`quick-chip-menu-item ${dueChoice === 'tomorrow' ? 'quick-chip-menu-item-selected' : ''}`}
                  onClick={() => {
                    setDueChoice('tomorrow')
                    setActiveMenu(null)
                  }}
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={`quick-chip-menu-item ${dueChoice === 'someday' ? 'quick-chip-menu-item-selected' : ''}`}
                  onClick={() => {
                    setDueChoice('someday')
                    setActiveMenu(null)
                  }}
                >
                  Someday
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="quick-capture-actions">
          <span className="quick-capture-hint">Press Enter to add</span>
          <button type="button" className="quick-capture-add-btn" onClick={() => void handleSubmit()}>
            Add
          </button>
        </div>
      </div>
    </div>
  )
}
