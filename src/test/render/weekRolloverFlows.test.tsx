// @vitest-environment happy-dom
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { DayBlock, Task } from '../../db/types'
import { createTestDb } from '../nodeDriver'
import { useTasksStore } from '../../stores/tasks'
import { useBlocksStore } from '../../stores/blocks'
import { useDayStore } from '../../stores/day'
import { WeekPlanView } from '../../components/views/WeekPlanView'

const DAY = '2026-08-10'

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

describe('WeekPlan Import/Export and Rollover flows', () => {
  beforeEach(() => {
    localStorage.clear()
    useTasksStore.setState({ tasks: [] })
    useBlocksStore.setState({ blocksByDay: {}, loadedDays: [DAY] })
    useDayStore.setState({ currentDay: DAY, nowMin: 540 })
  })

  it('allows importing tasks from TODO into Weekly Priorities via Import from TODO button', async () => {
    const todoTask = makeTask(1, { title: 'Todo Backlog Item', dueAt: null, done: false })
    useTasksStore.setState({ tasks: [todoTask] })

    render(<WeekPlanView />)

    const importBtn = screen.getByRole('button', { name: 'Import from TODO' })
    expect(importBtn).toBeDefined()
    fireEvent.click(importBtn)

    // The import modal should open and display the backlog item
    expect(screen.getByRole('dialog', { name: 'Import from TODO' })).toBeDefined()
    expect(screen.getByText('Todo Backlog Item')).toBeDefined()

    // Select the task and import
    fireEvent.click(screen.getByText('Todo Backlog Item'))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Import (1)' }))
    })

    // The task in store should now have weekly-priority tag and a due date set for this week
    const updated = useTasksStore.getState().tasks.find((t) => t.id === 1)
    expect(updated?.tags).toContain('weekly-priority')
    expect(updated?.dueAt).toContain(DAY)

    // It should now be visible in weekly priorities
    expect(screen.getByText('Todo Backlog Item')).toBeDefined()
  })

  it('allows exporting tasks from Weekly Priorities back to TODO', async () => {
    const priorityTask = makeTask(1, {
      title: 'Weekly Item To Export',
      dueAt: `${DAY}T17:00:00.000Z`,
      done: false,
      tags: ['weekly-priority'],
    })
    useTasksStore.setState({ tasks: [priorityTask] })

    render(<WeekPlanView />)

    expect(screen.getByText('Weekly Item To Export')).toBeDefined()

    const exportBtn = screen.getByRole('button', { name: 'Export to TODO' })
    expect(exportBtn).toBeDefined()
    fireEvent.click(exportBtn)

    // Export modal should open
    expect(screen.getByRole('dialog', { name: 'Export to TODO' })).toBeDefined()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export to TODO (1)' }))
    })

    // Task in store should now have dueAt = null and weekly-priority tag removed
    const updated = useTasksStore.getState().tasks.find((t) => t.id === 1)
    expect(updated?.tags).not.toContain('weekly-priority')
    expect(updated?.dueAt).toBeNull()
  })

  it('prompts user with alert dialogue at start of week for previous week unfinished work and moves it to current week upon confirmation', async () => {
    const prevFriday = '2026-08-07'
    const oldBlock = makeBlock(99, 'Old unfinished block', 540, { day: prevFriday, completed: false })
    const oldTask = makeTask(100, {
      title: 'Old weekly priority',
      dueAt: `${prevFriday}T17:00:00.000Z`,
      done: false,
      tags: ['weekly-priority'],
    })

    useTasksStore.setState({ tasks: [oldTask] })
    useBlocksStore.setState({
      blocksByDay: { [prevFriday]: [oldBlock] },
      loadedDays: [prevFriday, DAY],
    })

    render(<WeekPlanView />)

    // Alert dialogue should appear
    expect(screen.getByText('Unfinished Work from Previous Week')).toBeDefined()
    expect(screen.getByText('Should previous week unfinished work be imported to the current week?')).toBeDefined()
    expect(screen.getByText('Old unfinished block')).toBeDefined()
    expect(screen.getByText('Old weekly priority')).toBeDefined()

    // Confirm import
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Import to Current Week' }))
    })

    // Dialog should close
    expect(screen.queryByText('Unfinished Work from Previous Week')).toBeNull()

    // Block should now be moved to current week Monday (DAY)
    const currentDayBlocks = useBlocksStore.getState().blocksByDay[DAY] ?? []
    expect(currentDayBlocks.some((b) => b.id === 99)).toBe(true)

    // Task dueAt should be updated to current week Monday (DAY)
    const updatedTask = useTasksStore.getState().tasks.find((t) => t.id === 100)
    expect(updatedTask?.dueAt).toContain(DAY)
  })

  it('dismisses rollover alert dialogue when clicking Don\'t Import and allows manual import', async () => {
    const prevFriday = '2026-08-07'
    const oldBlock = makeBlock(99, 'Old unfinished block', 540, { day: prevFriday, completed: false })

    useTasksStore.setState({ tasks: [] })
    useBlocksStore.setState({
      blocksByDay: { [prevFriday]: [oldBlock] },
      loadedDays: [prevFriday, DAY],
    })

    render(<WeekPlanView />)

    expect(screen.getByText('Unfinished Work from Previous Week')).toBeDefined()

    // Click Don't Import
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: "Don't Import" }))
    })

    // Dialog should close
    expect(screen.queryByText('Unfinished Work from Previous Week')).toBeNull()

    // Header should show button to manually trigger rollover
    const manualBtn = screen.getByRole('button', { name: 'Import previous week unfinished work' })
    expect(manualBtn).toBeDefined()

    // Click manual button re-opens dialogue
    await act(async () => {
      fireEvent.click(manualBtn)
    })

    expect(screen.getByText('Unfinished Work from Previous Week')).toBeDefined()
  })

  it('reorders priorities only among peers and leaves other TODO tasks in place', async () => {
    const { driver } = createTestDb()
    await useTasksStore.getState().hydrate(driver)
    const add = (title: string, patch: Partial<Task> = {}) =>
      useTasksStore.getState().addTask({ title, priority: 'high', ...patch })
    const weekly = { dueAt: '2026-08-12T12:00:00.000Z' }
    await add('Backlog 1')
    await add('Weekly A', weekly)
    await add('Backlog 2')
    await add('Weekly B', weekly)
    await add('Weekly low', { ...weekly, priority: 'low' })
    const savedOrder = async () =>
      (await driver.select<{ title: string }>('SELECT title FROM task ORDER BY sort, id')).map((row) => row.title)
    expect(await savedOrder()).toEqual(['Backlog 1', 'Weekly A', 'Backlog 2', 'Weekly B', 'Weekly low'])

    render(<WeekPlanView />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit priorities' }))
    const buttons = (name: string) => screen.getAllByRole('button', { name }) as HTMLButtonElement[]
    // Weekly B cannot move below a lower-priority task: that click would do nothing.
    expect(buttons('Move up').map((b) => b.disabled)).toEqual([true, false, true])
    expect(buttons('Move down').map((b) => b.disabled)).toEqual([false, true, true])

    await act(async () => {
      fireEvent.click(buttons('Move up')[1])
    })
    expect(await savedOrder()).toEqual(['Backlog 1', 'Weekly B', 'Weekly A', 'Backlog 2', 'Weekly low'])
    await useTasksStore.getState().hydrate(null)
  })
})
