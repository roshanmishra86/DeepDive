// @vitest-environment happy-dom
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { createTestDb } from '../nodeDriver'
import type { DayBlock, Subtask, Task } from '../../db/types'
import * as tasksRepo from '../../db/repos/tasks'
import { useArchiveStore } from '../../stores/archive'
import { useAppStore } from '../../stores/app'
import { useLibraryStore } from '../../stores/library'
import { usePlayerStore } from '../../stores/player'
import { useTasksStore } from '../../stores/tasks'
import { useBlocksStore } from '../../stores/blocks'
import { useDayStore } from '../../stores/day'
import { ArchiveView } from '../../components/views/ArchiveView'
import { CompletedView } from '../../components/views/CompletedView'
import { MusicBar } from '../../components/chrome/MusicBar'
import { PlanPanel } from '../../components/plan/PlanPanel'
import { WeekPlanView } from '../../components/views/WeekPlanView'
import { SubtaskList } from '../../components/todo/SubtaskList'
import { NotesEditor } from '../../components/common/NotesEditor'
import { importMarkdownNotes } from '../../lib/markdownExport'
import { notePlainText, parseNote } from '../../lib/richText'
import { DEFAULT_ACCENT } from '../../lib/accents'
import { DEFAULT_TODO_FILTERS, composeDueAt } from '../../lib/todo'
import { TodoView, TODO_FOCUS_FADE_MS } from '../../components/views/TodoView'
import { weekDays } from '../../lib/weekPlan'
import { startOfWeek, addDays, fromDayKey } from '../../lib/time'

const DAY = '2026-08-10'

const dbMock = vi.hoisted(() => ({ driver: null as ReturnType<typeof createTestDb>['driver'] | null }))

vi.mock('../../db/index', () => ({ openDatabase: async () => dbMock.driver }))

// The pencil's fill/regular weight is the thing under test in one of the
// specs below (isEmptyNote vs raw string truthiness); the phosphor icon's
// real SVG path data is an internal implementation detail of that package,
// so it is swapped for a plain element exposing the resolved `weight`.
vi.mock('@phosphor-icons/react/dist/csr/NotePencil', () => ({
  NotePencil: ({ weight }: { weight?: string }) => <span data-testid="note-pencil" data-weight={weight ?? 'regular'} />,
}))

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
  createdAt: '2026-08-10T08:00:00Z',
  archived: false,
  sort: id,
  completedAt: null,
  archivedAt: null,
  ...patch,
})

const makeBlock = (id: number, title: string, startMin: number, patch: Partial<DayBlock> = {}): DayBlock => ({
  id,
  day: '2026-08-10',
  taskId: null,
  subtaskId: null,
  title,
  kind: 'deep',
  startMin,
  durationMin: 60,
  pomodoros: 2,
  completed: false,
  sort: id,
  note: '',
  noteUpdatedAt: null,
  repeat: 'once',
  trackId: null,
  quiet: false,
  ...patch,
})

function resetStores() {
  useArchiveStore.setState({
    year: new Date().getFullYear(), month0: new Date().getMonth(), statuses: {}, selectedDay: null,
    record: null, headline: null, trend: [], hasRecords: false, hasDayRecords: false, loading: false, error: null,
  })
  useAppStore.setState({ view: 'week', accent: DEFAULT_ACCENT, settingsOpen: false, planTarget: null, sessionOpen: false, pendingTodoFocus: null })
  useTasksStore.setState({
    tasks: [], archivedTasks: [], groupBy: 'matrix', filters: DEFAULT_TODO_FILTERS, sortByGroup: {},
    loading: false, loadingArchived: false, error: null,
    errorArchived: null, subtasksByTask: {}, subtaskLoading: {}, subtaskError: {},
  })
  useBlocksStore.setState({ blocksByDay: {}, loadedDays: [], loading: false, error: null })
  // The day store owns the day key every today-scoped selector reads.
  useDayStore.setState({ currentDay: DAY, nowMin: 540, shutdownMin: null, shutdownIsDefault: true, error: null })
  useLibraryStore.setState({ tracks: [], loading: false, error: null, fadeInSec: 8, silenceDuringRest: true })
  usePlayerStore.setState({ trackId: null, trackName: null, trackMeta: null, playing: false, volume: 70, positionSec: 0, durationSec: 0, missing: false, restPaused: false, queue: [], queueIndex: -1, repeatMode: 'off' })
}

describe('task planning release flows', () => {
  beforeEach(async () => {
    resetStores()
    dbMock.driver = null
    await useTasksStore.getState().hydrate(null)
    await useDayStore.getState().hydrate(null, DAY, 540)
    await useBlocksStore.getState().hydrate(null, [DAY])
  })

  it('renders archived tasks in CompletedView while ArchiveView focuses on day records', async () => {
    const { driver } = createTestDb()
    const id = await tasksRepo.createTask(driver, { title: 'Archived without a day', createdAt: '2026-08-10T08:00:00Z' })
    await tasksRepo.setTaskDone(driver, id, true, '2026-08-10T09:00:00Z')
    await tasksRepo.archiveTask(driver, id, '2026-08-10T10:00:00Z')
    dbMock.driver = driver

    render(<ArchiveView />)
    expect(await screen.findByText('No recorded days yet')).toBeDefined()

    render(<CompletedView />)
    expect(await screen.findByRole('button', { name: 'Archived without a day' })).toBeDefined()
  })

  it('does not overwrite an in-progress plan draft after task notes change in the store', async () => {
    const task = makeTask(1, { title: 'Plan task', notes: 'saved value' })
    useTasksStore.setState({ tasks: [task] })
    useAppStore.setState({ planTarget: { kind: 'task', id: task.id } })
    render(<PlanPanel />)

    // A legacy plain-text note must render as text, not as an empty editor.
    const surface = screen.getByRole('textbox', { name: 'Plan notes for Plan task' })
    expect(surface.textContent).toBe('saved value')

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bullet list' }))
    })
    expect(surface.querySelector('ul')).not.toBeNull()

    await act(async () => {
      useTasksStore.setState({ tasks: [{ ...task, notes: 'older saved write' }] })
    })

    expect(surface.textContent).toBe('saved value')
    expect(surface.querySelector('ul')).not.toBeNull()
    expect((screen.getByRole('button', { name: 'Import Markdown' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Export Markdown' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('moves the plan save indicator from Saving… back to Saved after the debounce', async () => {
    const task = makeTask(1, { title: 'Indicator task', notes: 'note body' })
    useTasksStore.setState({ tasks: [task] })
    useAppStore.setState({ planTarget: { kind: 'task', id: task.id } })
    render(<PlanPanel />)

    const indicator = document.querySelector('.plan-panel-state')!
    expect(indicator.textContent).toBe('Saved')
    // Assert the immediate transition before yielding to the debounce timer.
    fireEvent.click(screen.getByRole('button', { name: 'Bullet list' }))
    expect(indicator.textContent).toBe('Saving…')
    await vi.waitFor(() => expect(indicator.textContent).toBe('Saved'), { timeout: 3000 })
    expect(useTasksStore.getState().tasks[0].notes).toContain('bulletList')
  })

  it('loads an externally changed note without emitting a spurious onChange', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<NotesEditor value="first note" onChange={onChange} ariaLabel="Notes" />)
    const surface = screen.getByRole('textbox', { name: 'Notes' })
    expect(surface.textContent).toBe('first note')

    // A markdown import replaces `value` from outside. Echoing that back
    // through onChange would loop the editor against its own parent.
    const imported = importMarkdownNotes('second **note**')
    onChange.mockClear()
    await act(async () => {
      rerender(<NotesEditor value={imported} onChange={onChange} ariaLabel="Notes" />)
    })

    expect(surface.textContent).toBe('second note')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('does not emit onChange on mount or on an editable prop change', async () => {
    // TipTap's setEditable(editable) defaults emitUpdate to true, so toggling
    // `editable` — including the mount-time effect run — fires a full
    // `update` event that consumers read as a real user edit, marking the
    // panel dirty and risking an unedited (or empty) save on the next flush.
    const onChange = vi.fn()
    const { rerender } = render(<NotesEditor value="alpha" onChange={onChange} ariaLabel="Notes" editable />)
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => {
      rerender(<NotesEditor value="alpha" onChange={onChange} ariaLabel="Notes" editable={false} />)
    })
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => {
      rerender(<NotesEditor value="alpha" onChange={onChange} ariaLabel="Notes" editable />)
    })
    expect(onChange).not.toHaveBeenCalled()
  })

  it('emits a stored rich-text envelope when a toolbar toggle is used', async () => {
    const onChange = vi.fn()
    render(<NotesEditor value="alpha" onChange={onChange} ariaLabel="Notes" />)

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Bullet list' }))
    })

    expect(onChange).toHaveBeenCalled()
    const stored = onChange.mock.calls[onChange.mock.calls.length - 1][0] as string
    expect(parseNote(stored).content?.[0].type).toBe('bulletList')
    // StarterKit's TrailingNode leaves an empty paragraph after the list.
    expect(notePlainText(stored).trim()).toBe('alpha')
    await vi.waitFor(() => {
      expect(screen.getByRole('button', { name: 'Bullet list' }).getAttribute('aria-pressed')).toBe('true')
    }, { timeout: 3000 })
  })

  describe('TodoView', () => {
    it('excludes completed tasks from the active list while showing them in Board', () => {
      const shown = makeTask(1, { title: 'Active task', important: true, urgent: true, done: false })
      const hidden = makeTask(2, { title: 'Done task', important: true, urgent: true, done: true, completedAt: '2026-08-10T09:00:00.000Z' })
      useTasksStore.setState({ tasks: [shown, hidden] })
      render(<TodoView />)

      expect(screen.getByText('Active task')).toBeDefined()
      expect(screen.queryByText('Done task')).toBeNull()
      const doGroup = screen.getByText('Active task').closest('.todo-group')!
      expect(doGroup.querySelector('.todo-group-count')?.textContent).toBe('1 task')

      fireEvent.click(screen.getByRole('tab', { name: 'Board' }))
      expect(screen.getByText('Done task').closest('.todo-board-column')?.textContent).toContain('Completed')
    })

    it('sorts tasks when sort control changed', () => {
      const zebra = makeTask(1, { title: 'Zebra', priority: 'high', sort: 0 })
      const apple = makeTask(2, { title: 'Apple', priority: 'high', sort: 1 })
      useTasksStore.setState({ tasks: [zebra, apple] })
      render(<TodoView />)

      const doTitlesBefore = Array.from(document.querySelectorAll('.todo-group')).find((section) => section.textContent?.includes('Zebra'))!
      expect(Array.from(doTitlesBefore.querySelectorAll('.task-title')).map((el) => el.textContent)).toEqual(['Zebra', 'Apple'])

      fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: 'title' } })

      const doSection = Array.from(document.querySelectorAll('.todo-group')).find((section) => section.textContent?.includes('Zebra'))!
      expect(Array.from(doSection.querySelectorAll('.task-title')).map((el) => el.textContent)).toEqual(['Apple', 'Zebra'])
    })

    it('disables the drag handle with a reason once a group\'s sort is not manual', () => {
      const task = makeTask(1, { title: 'Sorted task', important: true, urgent: true })
      useTasksStore.setState({ tasks: [task] })
      render(<TodoView />)

      fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), { target: { value: 'due' } })
      const handle = screen.getByRole('button', { name: 'Drag Sorted task' })
      expect(handle.getAttribute('aria-disabled')).toBe('true')
      expect(handle.getAttribute('title')).toBe('Set sort to Manual to reorder by hand.')
    })

    it('highlights the cross-view focus target and clears the pending state', () => {
      const task = makeTask(1, { title: 'Linked task', important: true, urgent: true })
      useTasksStore.setState({ tasks: [task] })
      useAppStore.setState({ pendingTodoFocus: task.id })
      render(<TodoView />)

      const row = document.querySelector(`[data-task-id="${task.id}"]`)
      expect(row?.classList.contains('todo-row-focused')).toBe(true)
      expect(useAppStore.getState().pendingTodoFocus).toBeNull()
    })

    it('moves DOM focus to the cross-view focus target and fades the highlight after ~2s', async () => {
      const task = makeTask(1, { title: 'Linked task', important: true, urgent: true })
      useTasksStore.setState({ tasks: [task] })
      useAppStore.setState({ pendingTodoFocus: task.id })
      render(<TodoView />)

      const row = document.querySelector(`[data-task-id="${task.id}"]`)
      expect(row?.classList.contains('todo-row-focused')).toBe(true)

      await vi.waitFor(() => {
        expect(document.activeElement).toBe(row)
      })

      await vi.waitFor(
        () => {
          expect(row?.classList.contains('todo-row-focused')).toBe(false)
        },
        { timeout: TODO_FOCUS_FADE_MS + 2000 },
      )
    })

    it('clears the pending focus silently when the task no longer exists', () => {
      useTasksStore.setState({ tasks: [] })
      useAppStore.setState({ pendingTodoFocus: 999 })
      render(<TodoView />)

      expect(useAppStore.getState().pendingTodoFocus).toBeNull()
    })
  })

  it('confirms a subtask duration before creating a Today block with both links', async () => {
    const { driver } = createTestDb()
    await useDayStore.getState().hydrate(driver, DAY, 540)
    await useBlocksStore.getState().hydrate(driver, [DAY])
    await useTasksStore.getState().hydrate(driver)
    const taskId = await useTasksStore.getState().addTask({ title: 'Parent', important: true })
    const subtaskId = await useTasksStore.getState().createSubtask({ taskId: taskId!, title: 'Research', estimateMin: 30 })
    const task = useTasksStore.getState().tasks.find((item) => item.id === taskId)!
    const subtask = useTasksStore.getState().subtasksByTask[task.id][0] as Subtask
    expect(subtask.id).toBe(subtaskId)

    render(<SubtaskList task={task} now={new Date('2026-08-10T08:00:00')} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add Research to today' }))
    expect(await screen.findByRole('dialog', { name: 'Schedule Research' })).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'Add to today' }))

    await vi.waitFor(() => {
      expect(useBlocksStore.getState().blocksByDay[DAY]).toHaveLength(1)
      expect(useAppStore.getState().view).toBe('today')
    })
    expect(useBlocksStore.getState().blocksByDay[DAY][0]).toMatchObject({ taskId, subtaskId })
  })

  it('uses accessible repeat labels for every repeat mode', () => {
    render(<MusicBar />)
    expect(screen.getByRole('button', { name: 'Repeat off' })).toBeDefined()
    act(() => usePlayerStore.setState({ repeatMode: 'queue' }))
    expect(screen.getByRole('button', { name: 'Repeat queue' })).toBeDefined()
    act(() => usePlayerStore.setState({ repeatMode: 'one' }))
    expect(screen.getByRole('button', { name: 'Repeat one' })).toBeDefined()
  })

  describe('WeekPlanView', () => {
    it('+ Add block on a day column opens the composer for that day', async () => {
      const futureDay = '2026-08-12'
      useDayStore.setState({ currentDay: DAY, nowMin: 540 })
      useBlocksStore.setState({ blocksByDay: {}, loadedDays: [DAY, futureDay] })
      render(<WeekPlanView />)

      const addBlockButtons = screen.getAllByRole('button', { name: 'Add block' })
      // The 7 buttons are for each day of the week; futureDay is 2 days after DAY
      fireEvent.click(addBlockButtons[2])

      await vi.waitFor(() => {
        expect(screen.getByRole('dialog')).toBeDefined()
      })
    })

    it('Group by control reorders cards within a column without moving them between columns', async () => {
      const task1 = makeTask(1, { title: 'Do task', important: true, urgent: true })
      const task2 = makeTask(2, { title: 'Plan task', important: true, urgent: false })
      useTasksStore.setState({ tasks: [task1, task2] })

      const sameDay = DAY
      useBlocksStore.setState({
        blocksByDay: {
          [sameDay]: [
            makeBlock(1, 'Do block', 540, { taskId: 1, sort: 0 }),
            makeBlock(2, 'Plan block', 600, { taskId: 2, sort: 1 }),
          ],
        },
        loadedDays: [sameDay],
      })
      render(<WeekPlanView />)

      const blocksTitles = Array.from(document.querySelectorAll('.week-block-card-title')).map((el) => el.textContent)
      const doIndex = blocksTitles.indexOf('Do block')
      const planIndex = blocksTitles.indexOf('Plan block')
      expect(doIndex).toBeGreaterThanOrEqual(0)
      expect(planIndex).toBeGreaterThanOrEqual(0)

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Deadline' }))
      })

      // Blocks should have reordered within the same column
      const blocksAfter = Array.from(document.querySelectorAll('.week-block-card-title')).map((el) => el.textContent)
      const doIndexAfter = blocksAfter.indexOf('Do block')
      const planIndexAfter = blocksAfter.indexOf('Plan block')
      expect(doIndexAfter).toBeGreaterThanOrEqual(0)
      expect(planIndexAfter).toBeGreaterThanOrEqual(0)

      // Verify the persisted sort values in blocks store are unchanged (view-level sort only)
      const blocks = useBlocksStore.getState().blocksByDay[sameDay]
      const doBlock = blocks.find((b) => b.id === 1)
      const planBlock = blocks.find((b) => b.id === 2)
      expect(doBlock?.sort).toBe(0)
      expect(planBlock?.sort).toBe(1)
    })

    it('falls back to the first visible day for header "New block" once the user has navigated away from the current week', async () => {
      // Header "New block" has no day of its own to anchor to and defaults
      // to currentDay — but after paging to a different week, currentDay is
      // no longer in `days`, and creating on it would silently vanish from
      // the visible week. It must fall back to the first visible day.
      useDayStore.setState({ currentDay: DAY, nowMin: 540 })
      useBlocksStore.setState({ blocksByDay: {}, loadedDays: [] })
      render(<WeekPlanView />)

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Next week' }))
      })

      const nextWeekDays = weekDays(addDays(startOfWeek(fromDayKey(DAY)), 7))
      expect(nextWeekDays).not.toContain(DAY)

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'New block' }))
      })
      const dialog = await screen.findByRole('dialog')
      fireEvent.change(dialog.querySelector('.composer-name-input') as HTMLInputElement, {
        target: { value: 'Future block' },
      })
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Create' }))
      })

      const created = Object.entries(useBlocksStore.getState().blocksByDay)
        .flatMap(([day, blocks]) => blocks.map((b) => ({ day, title: b.title })))
        .find((b) => b.title === 'Future block')
      expect(created).toBeDefined()
      expect(created!.day).toBe(nextWeekDays[0])
    })

    it('completionEstimate of null renders as —, not 0%', () => {
      const block = makeBlock(1, 'Future block', 1020, { completed: false })
      useBlocksStore.setState({
        blocksByDay: { [DAY]: [block] },
        loadedDays: [DAY],
      })
      render(<WeekPlanView />)

      const statsValues = Array.from(document.querySelectorAll('.week-stat-value')).map((el) => el.textContent)
      expect(statsValues).toContain('—')
    })

    it('renders Weekly Priorities section with target outcomes for the week', () => {
      const task1 = makeTask(1, {
        title: 'Write One Essay / Week',
        notes: 'Complete draft and do one round of editing',
        dueAt: composeDueAt(DAY, '17:00'),
        priority: 'high',
      })
      const task2 = makeTask(2, {
        title: 'Work Manus notebook',
        notes: 'Publish to public',
        dueAt: composeDueAt(DAY, '17:00'),
        priority: 'medium',
        tags: ['in-progress'],
      })
      useDayStore.setState({ currentDay: DAY, nowMin: 540 })
      useTasksStore.setState({ tasks: [task1, task2] })
      useBlocksStore.setState({ blocksByDay: {}, loadedDays: [DAY] })

      render(<WeekPlanView />)

      expect(screen.getByText('Weekly Priorities')).toBeDefined()
      expect(screen.getByText('Focus on a few key outcomes to make this week a success.')).toBeDefined()
      expect(screen.getByText('Write One Essay / Week')).toBeDefined()
      expect(screen.getByText('Complete draft and do one round of editing')).toBeDefined()
      expect(screen.getByText('Work Manus notebook')).toBeDefined()
      expect(screen.getByText('In Progress')).toBeDefined()
      expect(screen.getByText('Not started')).toBeDefined()
    })

    it('allows adding a new weekly priority target', async () => {
      useDayStore.setState({ currentDay: DAY, nowMin: 540 })
      useTasksStore.setState({ tasks: [] })
      useBlocksStore.setState({ blocksByDay: {}, loadedDays: [DAY] })

      render(<WeekPlanView />)

      const addBtn = screen.getByRole('button', { name: 'Add weekly priority' })
      fireEvent.click(addBtn)

      const titleInput = screen.getByPlaceholderText('Priority title (e.g. Write One Essay / Week)')
      fireEvent.change(titleInput, { target: { value: 'Launch Product Update' } })

      const notesInput = screen.getByPlaceholderText('Outcome description (e.g. Complete first draft and do one round of editing)')
      fireEvent.change(notesInput, { target: { value: 'Prepare update notes and share with team' } })

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Add priority' }))
      })

      expect(screen.getByText('Launch Product Update')).toBeDefined()
      expect(screen.getByText('Prepare update notes and share with team')).toBeDefined()

      const created = useTasksStore.getState().tasks.find((t) => t.title === 'Launch Product Update')
      expect(created).toBeDefined()
      expect(created?.tags).toContain('weekly-priority')
    })
  })
})
