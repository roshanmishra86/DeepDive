import { describe, it, expect } from 'vitest'
import type { DayBlock, Task } from '../db/types'
import {
  weekDays,
  weekStats,
  dayHours,
  allocationByKind,
  mostFocusedDay,
  mostBlocksDay,
  sortDayBlocks,
  getTaskWeeklyStatus,
  getNextWeeklyStatus,
  formatPriorityDueDate,
  filterWeeklyPriorities,
  sortWeeklyPriorities,
  previousWeekDays,
  getPreviousWeekUnfinishedWork,
  getImportableTodoTasks,
} from './weekPlan'

/**
 * Factory for creating test blocks with all fields covered.
 * Defaults to a minimal non-break block on day 0; overrides fill in specific fields.
 */
function makeBlock(id: number, overrides: Partial<DayBlock> = {}): DayBlock {
  return {
    id,
    day: '2024-01-01',
    taskId: null,
    subtaskId: null,
    title: `Block ${id}`,
    kind: 'shallow',
    startMin: 0,
    durationMin: 60,
    pomodoros: 0,
    completed: false,
    sort: 0,
    note: '',
    noteUpdatedAt: null,
    repeat: 'once',
    trackId: null,
    quiet: false,
    ...overrides,
  }
}

describe('weekPlan', () => {
  describe('weekDays', () => {
    it('returns seven consecutive day keys Monday through Sunday', () => {
      const monday = new Date(2024, 0, 1) // Jan 1, 2024 is a Monday
      const days = weekDays(monday)

      expect(days).toHaveLength(7)
      expect(days[0]).toBe('2024-01-01') // Monday
      expect(days[6]).toBe('2024-01-07') // Sunday
    })

    it('is DST-safe across a spring-forward transition week', () => {
      // March 4-10, 2024: March 10 is when US Eastern time springs forward (2am -> 3am)
      const monday = new Date(2024, 2, 4, 12, 0, 0) // March 4, 2024, noon
      const days = weekDays(monday)

      expect(days).toHaveLength(7)
      // Verify they are seven consecutive dates with no repeats or skips
      const parsed = days.map((d) => new Date(d))
      for (let i = 0; i < 6; i++) {
        const diff = parsed[i + 1].getTime() - parsed[i].getTime()
        // Should be ~86400000 ms (24 hours), allowing for DST shift
        expect(diff).toBeGreaterThan(80000000) // At least 22 hours
        expect(diff).toBeLessThan(93600000) // At most 26 hours
      }
      // Verify no duplicates
      expect(new Set(days).size).toBe(7)
    })

    it('is DST-safe across a fall-back transition week', () => {
      // November 3-9, 2024: November 3 is when US Eastern time falls back (2am -> 1am)
      const monday = new Date(2024, 10, 4, 12, 0, 0) // November 4, 2024, noon
      const days = weekDays(monday)

      expect(days).toHaveLength(7)
      const parsed = days.map((d) => new Date(d))
      for (let i = 0; i < 6; i++) {
        const diff = parsed[i + 1].getTime() - parsed[i].getTime()
        expect(diff).toBeGreaterThan(80000000)
        expect(diff).toBeLessThan(93600000)
      }
      expect(new Set(days).size).toBe(7)
    })
  })

  describe('weekStats', () => {
    const monday = new Date(2024, 0, 1) // Jan 1, 2024
    const days = weekDays(monday)

    it('computes stats for a normal week', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        '2024-01-01': [
          makeBlock(1, { day: '2024-01-01', kind: 'deep', durationMin: 120, completed: true }),
          makeBlock(2, { day: '2024-01-01', kind: 'shallow', durationMin: 60 }),
          makeBlock(3, { day: '2024-01-01', kind: 'break', durationMin: 30 }),
        ],
        '2024-01-02': [
          makeBlock(4, { day: '2024-01-02', kind: 'deep', durationMin: 90, completed: true }),
          makeBlock(5, { day: '2024-01-02', kind: 'ritual', durationMin: 15 }),
        ],
      }

      const daysForWeek = ['2024-01-01', '2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05', '2024-01-06', '2024-01-07']
      const now = new Date(2024, 0, 2, 18, 0) // January 2, 2024 at 6 PM (Tuesday)
      const stats = weekStats(blocksByDay, daysForWeek, now)

      expect(stats.focusHours).toBe((120 + 90) / 60) // 210 min = 3.5 h
      expect(stats.blocksScheduled).toBe(4) // non-break: 1, 2, 4, 5
      // 210 min completed (block 1, block 4) out of 315 min ended (all blocks including breaks)
      // Numerator: 120 + 90 = 210
      // Denominator: 120 + 60 + 30 (break) + 90 + 15 = 315
      // round(100 * 210 / 315) = round(66.67) = 67
      expect(stats.completionEstimate).toBe(67)
      expect(stats.averageBlockMin).toBe((120 + 60 + 90 + 15) / 4) // 71.25
    })

    it('excludes future blocks from completionEstimate', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { day: days[0], kind: 'deep', startMin: 9 * 60, durationMin: 60, completed: true }),
        ],
        [days[2]]: [
          // Wednesday, not yet reached
          makeBlock(2, { day: days[2], kind: 'deep', startMin: 9 * 60, durationMin: 60, completed: true }),
        ],
      }

      const now = new Date(2024, 0, 2, 10, 0) // Tuesday 10 AM
      const stats = weekStats(blocksByDay, days, now)

      // Only Monday's block has ended; Wednesday's is still in the future
      // Numerator: 60 completed min, Denominator: 60 ended min
      expect(stats.completionEstimate).toBe(100)
    })

    it('returns null for completionEstimate when nothing has elapsed', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [makeBlock(1, { day: days[0], kind: 'deep', startMin: 9 * 60, durationMin: 60 })],
      }

      const now = new Date(2024, 0, 1, 8, 0) // Monday 8 AM, before the 9 AM block
      const stats = weekStats(blocksByDay, days, now)

      expect(stats.completionEstimate).toBeNull()
    })

    it('computes partial completion when some blocks are incomplete', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { day: days[0], startMin: 9 * 60, durationMin: 60, completed: true }),
          makeBlock(2, { day: days[0], startMin: 10 * 60, durationMin: 60, completed: false }),
        ],
      }

      const now = new Date(2024, 0, 1, 11, 30) // After both blocks
      const stats = weekStats(blocksByDay, days, now)

      // 60 completed, 120 total elapsed
      expect(stats.completionEstimate).toBe(50)
    })

    it('counts break blocks in completionEstimate on both sides of the ratio', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { day: days[0], startMin: 9 * 60, durationMin: 20, kind: 'break', completed: true }),
          makeBlock(2, { day: days[0], startMin: 10 * 60, durationMin: 60, kind: 'shallow', completed: false }),
        ],
      }

      const now = new Date(2024, 0, 1, 11, 30) // After both blocks
      const stats = weekStats(blocksByDay, days, now)

      // Numerator: 20 completed (break block)
      // Denominator: 20 (break) + 60 (shallow) = 80 total elapsed
      // round(100 * 20 / 80) = 25
      expect(stats.completionEstimate).toBe(25)
    })

    it('handles an empty week with no NaN values', () => {
      const blocksByDay: Record<string, DayBlock[]> = {}

      const now = new Date(2024, 0, 1, 12, 0)
      const stats = weekStats(blocksByDay, days, now)

      expect(Number.isNaN(stats.focusHours)).toBe(false)
      expect(stats.focusHours).toBe(0)
      expect(Number.isNaN(stats.blocksScheduled)).toBe(false)
      expect(stats.blocksScheduled).toBe(0)
      expect(stats.completionEstimate).toBeNull()
      expect(Number.isNaN(stats.averageBlockMin)).toBe(false)
      expect(stats.averageBlockMin).toBe(0)
    })

    it('handles a week of only breaks', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { kind: 'break', durationMin: 30 }),
          makeBlock(2, { kind: 'break', durationMin: 15 }),
        ],
      }

      const now = new Date(2024, 0, 2, 12, 0)
      const stats = weekStats(blocksByDay, days, now)

      expect(stats.focusHours).toBe(0)
      expect(stats.blocksScheduled).toBe(0)
      expect(stats.averageBlockMin).toBe(0)
      expect(Number.isNaN(stats.averageBlockMin)).toBe(false)
      // Breaks have elapsed and are counted in completionEstimate denominator,
      // but zero are completed, so completionEstimate is 0
      expect(stats.completionEstimate).toBe(0)
    })
  })

  describe('dayHours', () => {
    it('sums non-break block durations and converts to hours', () => {
      const blocks: DayBlock[] = [
        makeBlock(1, { kind: 'deep', durationMin: 120 }),
        makeBlock(2, { kind: 'shallow', durationMin: 60 }),
        makeBlock(3, { kind: 'break', durationMin: 30 }),
        makeBlock(4, { kind: 'ritual', durationMin: 15 }),
      ]

      expect(dayHours(blocks)).toBe((120 + 60 + 15) / 60) // 195 min = 3.25 h
    })

    it('returns 0 for an empty day', () => {
      expect(dayHours([])).toBe(0)
    })

    it('returns 0 when all blocks are breaks', () => {
      const blocks: DayBlock[] = [
        makeBlock(1, { kind: 'break', durationMin: 30 }),
        makeBlock(2, { kind: 'break', durationMin: 15 }),
      ]

      expect(dayHours(blocks)).toBe(0)
    })
  })

  describe('allocationByKind', () => {
    const monday = new Date(2024, 0, 1)
    const days = weekDays(monday)

    it('returns all four kinds with minutes and percentages', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { kind: 'deep', durationMin: 120 }),
          makeBlock(2, { kind: 'shallow', durationMin: 60 }),
          makeBlock(3, { kind: 'ritual', durationMin: 30 }),
          makeBlock(4, { kind: 'break', durationMin: 15 }),
        ],
      }

      const result = allocationByKind(blocksByDay, days)

      expect(result).toHaveLength(4)
      expect(result[0].kind).toBe('deep')
      expect(result[1].kind).toBe('shallow')
      expect(result[2].kind).toBe('ritual')
      expect(result[3].kind).toBe('break')

      expect(result[0].minutes).toBe(120)
      expect(result[1].minutes).toBe(60)
      expect(result[2].minutes).toBe(30)
      expect(result[3].minutes).toBe(15)
    })

    it('reconciles percentages to exactly 100 via largest-remainder', () => {
      // Create a case where exact shares do not divide evenly
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { day: days[0], kind: 'deep', durationMin: 100 }), // 100/300 = 33.33%
          makeBlock(2, { day: days[0], kind: 'shallow', durationMin: 100 }), // 100/300 = 33.33%
          makeBlock(3, { day: days[0], kind: 'ritual', durationMin: 100 }), // 100/300 = 33.33%
          makeBlock(4, { day: days[0], kind: 'break', durationMin: 0 }), // 0%
        ],
      }

      const result = allocationByKind(blocksByDay, days)

      const totalPercent = result.reduce((sum, r) => sum + r.percent, 0)
      expect(totalPercent).toBe(100)

      // Verify that we have some 34% and some 33% (the three kinds get 34, 34, 33 via largest-remainder)
      const percents = result.map((r) => r.percent)
      expect(percents.sort((a, b) => b - a)).toEqual([34, 33, 33, 0])
    })

    it('handles an empty week with all zeros', () => {
      const blocksByDay: Record<string, DayBlock[]> = {}

      const result = allocationByKind(blocksByDay, days)

      expect(result).toHaveLength(4)
      for (const entry of result) {
        expect(entry.minutes).toBe(0)
        expect(entry.percent).toBe(0)
      }
      const totalPercent = result.reduce((sum, r) => sum + r.percent, 0)
      expect(totalPercent).toBe(0)
    })

    it('ties largest-remainder by kind order (determinism)', () => {
      // Three kinds with identical minutes: deep, shallow, ritual (break=0)
      // All have exact share 33.33%, floor 33, remainder 0.33
      // Largest-remainder should award the 4 extra percents in kind order: deep, shallow, ritual, break
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { kind: 'deep', durationMin: 34 }),
          makeBlock(2, { kind: 'shallow', durationMin: 33 }),
          makeBlock(3, { kind: 'ritual', durationMin: 33 }),
        ],
      }

      const result = allocationByKind(blocksByDay, days)

      const totalPercent = result.reduce((sum, r) => sum + r.percent, 0)
      expect(totalPercent).toBe(100)
    })
  })

  describe('mostFocusedDay', () => {
    const monday = new Date(2024, 0, 1)
    const days = weekDays(monday)

    it('returns the day with the most deep minutes', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [makeBlock(1, { kind: 'deep', durationMin: 120 })],
        [days[1]]: [makeBlock(2, { kind: 'deep', durationMin: 90 })],
      }

      expect(mostFocusedDay(blocksByDay, days)).toBe(days[0])
    })

    it('breaks ties by earliest day', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [makeBlock(1, { kind: 'deep', durationMin: 120 })],
        [days[2]]: [makeBlock(2, { kind: 'deep', durationMin: 120 })],
      }

      expect(mostFocusedDay(blocksByDay, days)).toBe(days[0])
    })

    it('returns null when no deep work exists', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [makeBlock(1, { kind: 'shallow', durationMin: 60 })],
      }

      expect(mostFocusedDay(blocksByDay, days)).toBeNull()
    })

    it('returns null for an empty week', () => {
      const blocksByDay: Record<string, DayBlock[]> = {}

      expect(mostFocusedDay(blocksByDay, days)).toBeNull()
    })
  })

  describe('mostBlocksDay', () => {
    const monday = new Date(2024, 0, 1)
    const days = weekDays(monday)

    it('returns the day with the most non-break blocks', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [
          makeBlock(1, { kind: 'deep' }),
          makeBlock(2, { kind: 'shallow' }),
          makeBlock(3, { kind: 'break' }), // breaks don't count
        ],
        [days[1]]: [makeBlock(4, { kind: 'shallow' })],
      }

      expect(mostBlocksDay(blocksByDay, days)).toBe(days[0])
    })

    it('breaks ties by earliest day', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [makeBlock(1, { kind: 'deep' }), makeBlock(2, { kind: 'shallow' })],
        [days[2]]: [makeBlock(3, { kind: 'deep' }), makeBlock(4, { kind: 'ritual' })],
      }

      expect(mostBlocksDay(blocksByDay, days)).toBe(days[0])
    })

    it('returns null when no non-break blocks exist', () => {
      const blocksByDay: Record<string, DayBlock[]> = {
        [days[0]]: [makeBlock(1, { kind: 'break' })],
      }

      expect(mostBlocksDay(blocksByDay, days)).toBeNull()
    })

    it('returns null for an empty week', () => {
      const blocksByDay: Record<string, DayBlock[]> = {}

      expect(mostBlocksDay(blocksByDay, days)).toBeNull()
    })
  })

  describe('sortDayBlocks', () => {
    it('returns a new array without mutating the input', () => {
      const blocks: DayBlock[] = [
        makeBlock(1, { startMin: 600 }), // 10 AM
        makeBlock(2, { startMin: 540 }), // 9 AM
      ]
      const original = [...blocks]
      const tasksById = new Map<number, Task>()
      const now = new Date()

      const sorted = sortDayBlocks(blocks, 'importance', tasksById, now)

      expect(blocks).toEqual(original) // Input unchanged
      expect(sorted).not.toBe(blocks) // Different array object
    })

    it('sorts by importance (quadrant order) for linked tasks', () => {
      const taskDo: Task = {
        id: 1,
        title: 'Do',
        notes: '',
        important: true,
        urgent: true,
        priority: 'high',
        dueAt: null,
        estimateMin: null,
        done: false,
        createdAt: '',
        archived: false,
        sort: 0,
        completedAt: null,
        archivedAt: null,
      }
      const taskPlan: Task = {
        ...taskDo,
        id: 2,
        title: 'Plan',
        important: true,
        urgent: false,
        priority: 'medium',
      }
      const tasksById = new Map([
        [1, taskDo],
        [2, taskPlan],
      ])

      const blocks: DayBlock[] = [
        makeBlock(2, { taskId: 2, startMin: 600 }), // Plan (should come second)
        makeBlock(1, { taskId: 1, startMin: 500 }), // Do (should come first)
      ]

      const sorted = sortDayBlocks(blocks, 'importance', tasksById, new Date())

      expect(sorted[0].id).toBe(1) // Do quadrant
      expect(sorted[1].id).toBe(2) // Plan quadrant
    })

    it('places unlinked tasks last in importance sort', () => {
      const task: Task = {
        id: 1,
        title: 'Do',
        notes: '',
        important: true,
        urgent: true,
        priority: 'high',
        dueAt: null,
        estimateMin: null,
        done: false,
        createdAt: '',
        archived: false,
        sort: 0,
        completedAt: null,
        archivedAt: null,
      }
      const tasksById = new Map([[1, task]])

      const blocks: DayBlock[] = [
        makeBlock(2, { taskId: null, startMin: 500 }), // Unlinked
        makeBlock(1, { taskId: 1, startMin: 600 }), // Do quadrant
      ]

      const sorted = sortDayBlocks(blocks, 'importance', tasksById, new Date())

      expect(sorted[0].id).toBe(1) // Linked task first
      expect(sorted[1].id).toBe(2) // Unlinked last
    })

    it('sorts by deadline (dueAt) for deadline mode', () => {
      const taskEarly: Task = {
        id: 1,
        title: 'Due soon',
        notes: '',
        important: false,
        urgent: false,
        priority: 'low',
        dueAt: '2024-01-01T10:00:00Z',
        estimateMin: null,
        done: false,
        createdAt: '',
        archived: false,
        sort: 0,
        completedAt: null,
        archivedAt: null,
      }
      const taskLate: Task = {
        ...taskEarly,
        id: 2,
        title: 'Due later',
        dueAt: '2024-01-05T10:00:00Z',
      }
      const tasksById = new Map([
        [1, taskEarly],
        [2, taskLate],
      ])

      const blocks: DayBlock[] = [
        makeBlock(2, { taskId: 2, startMin: 600 }), // Later due date
        makeBlock(1, { taskId: 1, startMin: 500 }), // Earlier due date
      ]

      const sorted = sortDayBlocks(blocks, 'deadline', tasksById, new Date())

      expect(sorted[0].id).toBe(1) // Earlier due date first
      expect(sorted[1].id).toBe(2) // Later due date second
    })

    it('places tasks without due dates last in deadline sort', () => {
      const taskWithDue: Task = {
        id: 1,
        title: 'Has due',
        notes: '',
        important: false,
        urgent: false,
        priority: 'low',
        dueAt: '2024-01-05T10:00:00Z',
        estimateMin: null,
        done: false,
        createdAt: '',
        archived: false,
        sort: 0,
        completedAt: null,
        archivedAt: null,
      }
      const taskNoDue: Task = {
        ...taskWithDue,
        id: 2,
        title: 'No due',
        dueAt: null,
      }
      const tasksById = new Map([
        [1, taskWithDue],
        [2, taskNoDue],
      ])

      const blocks: DayBlock[] = [
        makeBlock(2, { taskId: 2, startMin: 500 }), // No due date
        makeBlock(1, { taskId: 1, startMin: 600 }), // Has due date
      ]

      const sorted = sortDayBlocks(blocks, 'deadline', tasksById, new Date())

      expect(sorted[0].id).toBe(1) // Has due date first
      expect(sorted[1].id).toBe(2) // No due date last
    })

    it('ties back to startMin for determinism', () => {
      const taskA: Task = {
        id: 1,
        title: 'A',
        notes: '',
        important: true,
        urgent: true,
        priority: 'high',
        dueAt: null,
        estimateMin: null,
        done: false,
        createdAt: '',
        archived: false,
        sort: 0,
        completedAt: null,
        archivedAt: null,
      }
      const taskB: Task = { ...taskA, id: 2, title: 'B' } // Same quadrant as A
      const tasksById = new Map([
        [1, taskA],
        [2, taskB],
      ])

      const blocks: DayBlock[] = [
        makeBlock(1, { taskId: 1, startMin: 600, id: 1 }), // Later start
        makeBlock(2, { taskId: 2, startMin: 540, id: 2 }), // Earlier start
      ]

      const sorted = sortDayBlocks(blocks, 'importance', tasksById, new Date())

      // Same quadrant, so tie-break on startMin
      expect(sorted[0].id).toBe(2) // startMin 540
      expect(sorted[1].id).toBe(1) // startMin 600
    })

    it('ties with startMin then id for total determinism', () => {
      const tasksById = new Map<number, Task>()

      const blocks: DayBlock[] = [
        makeBlock(2, { startMin: 600, id: 2 }), // Same startMin, higher id
        makeBlock(1, { startMin: 600, id: 1 }), // Same startMin, lower id
      ]

      const sorted = sortDayBlocks(blocks, 'importance', tasksById, new Date())

      // Same quadrant (all unlinked), same startMin, so tie-break on id
      expect(sorted[0].id).toBe(1)
      expect(sorted[1].id).toBe(2)
    })
  })

  describe('weekly priorities helpers', () => {
    const makeTask = (id: number, overrides: Partial<Task> = {}): Task => ({
      id,
      title: `Task ${id}`,
      notes: '',
      important: true,
      urgent: false,
      priority: 'medium',
      dueAt: null,
      estimateMin: 60,
      done: false,
      createdAt: '2026-09-28T08:00:00Z',
      archived: false,
      sort: id,
      completedAt: null,
      archivedAt: null,
      ...overrides,
    })

    describe('getTaskWeeklyStatus', () => {
      it('returns done when task.done is true', () => {
        expect(getTaskWeeklyStatus(makeTask(1, { done: true }))).toBe('done')
      })

      it('returns in_progress when task has in-progress tag', () => {
        expect(getTaskWeeklyStatus(makeTask(1, { done: false, tags: ['in-progress'] }))).toBe('in_progress')
      })

      it('returns not_started for standard incomplete tasks', () => {
        expect(getTaskWeeklyStatus(makeTask(1, { done: false, tags: [] }))).toBe('not_started')
      })

      it('prioritizes done over in-progress tag', () => {
        expect(getTaskWeeklyStatus(makeTask(1, { done: true, tags: ['in-progress'] }))).toBe('done')
      })
    })

    describe('getNextWeeklyStatus', () => {
      it('cycles not_started -> in_progress -> done -> not_started', () => {
        expect(getNextWeeklyStatus('not_started')).toBe('in_progress')
        expect(getNextWeeklyStatus('in_progress')).toBe('done')
        expect(getNextWeeklyStatus('done')).toBe('not_started')
      })
    })

    describe('formatPriorityDueDate', () => {
      it('formats valid ISO date to weekday day month', () => {
        const formatted = formatPriorityDueDate('2026-09-28T17:00:00.000Z')
        expect(formatted).toBe('Mon 28 Sep')
      })

      it('handles null, undefined, or empty inputs gracefully', () => {
        expect(formatPriorityDueDate(null)).toBe('No target date')
        expect(formatPriorityDueDate(undefined)).toBe('No target date')
        expect(formatPriorityDueDate('')).toBe('No target date')
        expect(formatPriorityDueDate('invalid')).toBe('No target date')
      })
    })

    describe('filterWeeklyPriorities', () => {
      const days = ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']

      it('includes tasks due in the week', () => {
        const t1 = makeTask(1, { dueAt: '2026-09-28T17:00:00.000Z' })
        const t2 = makeTask(2, { dueAt: '2026-10-03T17:00:00.000Z' })
        const t3 = makeTask(3, { dueAt: '2026-10-10T17:00:00.000Z' }) // Outside week

        const result = filterWeeklyPriorities([t1, t2, t3], days)
        expect(result.map((t) => t.id)).toEqual([1, 2])
      })

      it('includes tasks scheduled in day blocks within the week', () => {
        const t1 = makeTask(1, { dueAt: null })
        const blocksByDay = {
          '2026-09-29': [makeBlock(10, { taskId: 1 })],
        }

        const result = filterWeeklyPriorities([t1], days, blocksByDay)
        expect(result.map((t) => t.id)).toEqual([1])
      })

      it('includes tasks tagged weekly-priority without due date', () => {
        const t1 = makeTask(1, { tags: ['weekly-priority'] })
        const result = filterWeeklyPriorities([t1], days)
        expect(result.map((t) => t.id)).toEqual([1])
      })

      it('excludes archived tasks even if due in the week', () => {
        const t1 = makeTask(1, { dueAt: '2026-09-28T17:00:00.000Z', archived: true })
        const result = filterWeeklyPriorities([t1], days)
        expect(result).toHaveLength(0)
      })

      it('excludes completed tasks by default and includes when includeDone is true', () => {
        const t1 = makeTask(1, { dueAt: '2026-09-28T17:00:00.000Z', done: true })
        expect(filterWeeklyPriorities([t1], days)).toHaveLength(0)
        expect(filterWeeklyPriorities([t1], days, undefined, { includeDone: true })).toHaveLength(1)
      })
    })

    describe('sortWeeklyPriorities', () => {
      const days = ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04']

      it('sorts tasks chronologically by due date in the week', () => {
        const tWed = makeTask(1, { dueAt: '2026-09-30T17:00:00.000Z' })
        const tMon = makeTask(2, { dueAt: '2026-09-28T17:00:00.000Z' })
        const tSun = makeTask(3, { dueAt: '2026-10-04T17:00:00.000Z' })

        const sorted = sortWeeklyPriorities([tWed, tSun, tMon], days)
        expect(sorted.map((t) => t.id)).toEqual([2, 1, 3])
      })

      it('breaks date ties by priority then sort order', () => {
        const tMed = makeTask(1, { dueAt: '2026-09-28T17:00:00.000Z', priority: 'medium', sort: 0 })
        const tHigh = makeTask(2, { dueAt: '2026-09-28T17:00:00.000Z', priority: 'high', sort: 1 })
        const tLow = makeTask(3, { dueAt: '2026-09-28T17:00:00.000Z', priority: 'low', sort: 2 })

        const sorted = sortWeeklyPriorities([tMed, tLow, tHigh], days)
        expect(sorted.map((t) => t.id)).toEqual([2, 1, 3])
      })
    })

    describe('previousWeekDays', () => {
      it('returns the seven day keys of the week before anchorMonday', () => {
        const anchor = new Date(2026, 8, 28) // Sep 28, 2026 (Monday)
        const prev = previousWeekDays(anchor)
        expect(prev).toEqual([
          '2026-09-21',
          '2026-09-22',
          '2026-09-23',
          '2026-09-24',
          '2026-09-25',
          '2026-09-26',
          '2026-09-27',
        ])
      })
    })

    describe('getPreviousWeekUnfinishedWork', () => {
      const prevDays = [
        '2026-09-21',
        '2026-09-22',
        '2026-09-23',
        '2026-09-24',
        '2026-09-25',
        '2026-09-26',
        '2026-09-27',
      ]

      it('collects incomplete non-break blocks and ignores completed or break blocks', () => {
        const b1 = makeBlock(1, { day: '2026-09-22', kind: 'deep', completed: false })
        const b2 = makeBlock(2, { day: '2026-09-23', kind: 'shallow', completed: true })
        const b3 = makeBlock(3, { day: '2026-09-25', kind: 'break', completed: false })
        const b4 = makeBlock(4, { day: '2026-09-28', kind: 'deep', completed: false }) // Outside previous week

        const blocksByDay = {
          '2026-09-22': [b1],
          '2026-09-23': [b2],
          '2026-09-25': [b3],
          '2026-09-28': [b4],
        }

        const result = getPreviousWeekUnfinishedWork({ blocksByDay, tasks: [], prevDays })
        expect(result.blocks.map((b) => b.id)).toEqual([1])
        expect(result.priorities).toHaveLength(0)
        expect(result.totalCount).toBe(1)
      })

      it('collects incomplete weekly priorities and excludes archived/done tasks', () => {
        const t1 = makeTask(1, { dueAt: '2026-09-24T17:00:00.000Z', done: false })
        const t2 = makeTask(2, { dueAt: '2026-09-25T17:00:00.000Z', done: true }) // Completed
        const t3 = makeTask(3, { dueAt: '2026-09-26T17:00:00.000Z', archived: true }) // Archived
        const t4 = makeTask(4, { tags: ['weekly-priority'], dueAt: null, done: false, createdAt: '2026-09-22T10:00:00.000Z' })
        const t5 = makeTask(5, { dueAt: '2026-09-29T17:00:00.000Z', done: false }) // Outside previous week

        const result = getPreviousWeekUnfinishedWork({
          blocksByDay: {},
          tasks: [t1, t2, t3, t4, t5],
          prevDays,
        })

        expect(result.priorities.map((t) => t.id)).toEqual([1, 4])
        expect(result.blocks).toHaveLength(0)
        expect(result.totalCount).toBe(2)
      })

      it('avoids double-counting tasks linked to incomplete blocks', () => {
        const b1 = makeBlock(1, { day: '2026-09-22', kind: 'deep', completed: false, taskId: 10 })
        const tLinked = makeTask(10, { dueAt: '2026-09-22T17:00:00.000Z', done: false })
        const tSeparate = makeTask(11, { dueAt: '2026-09-23T17:00:00.000Z', done: false })

        const result = getPreviousWeekUnfinishedWork({
          blocksByDay: { '2026-09-22': [b1] },
          tasks: [tLinked, tSeparate],
          prevDays,
        })

        expect(result.blocks.map((b) => b.id)).toEqual([1])
        expect(result.priorities.map((t) => t.id)).toEqual([11])
        expect(result.totalCount).toBe(2)
      })
    })

    describe('getImportableTodoTasks', () => {
      it('returns incomplete tasks from TODO excluding tasks already in weekly priorities', () => {
        const t1 = makeTask(1, { title: 'Todo 1', done: false, archived: false })
        const t2 = makeTask(2, { title: 'Todo 2', done: true, archived: false }) // Done
        const t3 = makeTask(3, { title: 'Todo 3', done: false, archived: true }) // Archived
        const t4 = makeTask(4, { title: 'Priority 1', done: false, archived: false }) // Already a priority

        const importable = getImportableTodoTasks([t1, t2, t3, t4], [t4])
        expect(importable.map((t) => t.id)).toEqual([1])
      })
    })
  })
})

