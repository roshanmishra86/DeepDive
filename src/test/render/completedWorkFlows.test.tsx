// @vitest-environment jsdom
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import { beforeEach, describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import type { Task, Subtask } from '../../db/types'
import { useTasksStore } from '../../stores/tasks'
import { useAppStore } from '../../stores/app'
import { CompletedView } from '../../components/views/CompletedView'
import { Sidebar } from '../../components/chrome/Sidebar'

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
  createdAt: '2026-10-01T08:00:00Z',
  archived: false,
  sort: id,
  completedAt: null,
  archivedAt: null,
  ...patch,
})

describe('Completed Work screen flows', () => {
  beforeEach(() => {
    localStorage.clear()
    useAppStore.setState({ view: 'completed' })
    useTasksStore.setState({
      tasks: [],
      archivedTasks: [],
      subtasksByTask: {},
    })
  })

  it('renders sidebar navigation item for Completed Work screen', () => {
    render(<Sidebar />)
    const navItem = screen.getByTestId('nav-completed')
    expect(navItem).toBeDefined()
    expect(navItem.textContent).toContain('Completed')
  })

  it('renders one list view of completed tasks with completion date and task information', async () => {
    const completedTask = makeTask(1, {
      title: 'Review pull request',
      notes: 'Check security and test coverage',
      done: true,
      priority: 'high',
      dueAt: new Date(Date.now() + 86_400_000).toISOString(),
      estimateMin: 45,
      tags: ['backend', 'review'],
      energy: 'high',
      completedAt: new Date().toISOString(),
    })

    const subtasks: Subtask[] = [
      { id: 11, taskId: 1, title: 'Check linter', estimateMin: 15, done: true, sort: 0, createdAt: '', dueAt: null },
      { id: 12, taskId: 1, title: 'Check unit tests', estimateMin: 30, done: true, sort: 1, createdAt: '', dueAt: null },
    ]

    useTasksStore.setState({
      tasks: [completedTask],
      subtasksByTask: { 1: subtasks },
    })

    await act(async () => { render(<CompletedView />) })

    // Heading and count
    expect(screen.getByRole('heading', { name: 'Completed Work' })).toBeDefined()
    expect(screen.getByText('1 task')).toBeDefined()

    // Task title and completion date
    expect(screen.getByText('Review pull request')).toBeDefined()
    expect(screen.getByText(/Completed Today at/)).toBeDefined()

    // Information about the task: Priority, due date, estimate, tags, energy, subtasks
    expect(screen.getByText('High')).toBeDefined()
    expect(screen.getByText(/Due/)).toBeDefined()
    expect(screen.getByText('45 m')).toBeDefined()
    expect(screen.getAllByText('#backend').length).toBeGreaterThan(0)
    expect(screen.getAllByText('#review').length).toBeGreaterThan(0)
    expect(screen.getByText('high energy')).toBeDefined()
    expect(screen.getByText('2/2 subtasks')).toBeDefined()
  })

  it('allows restoring a completed task back to active work', async () => {
    const completedTask = makeTask(1, {
      title: 'Task to restore',
      done: true,
      completedAt: '2026-10-05T10:00:00Z',
    })

    useTasksStore.setState({ tasks: [completedTask] })

    render(<CompletedView />)

    expect(screen.getByText('Task to restore')).toBeDefined()

    const restoreBtn = screen.getByRole('button', { name: 'Restore Task to restore' })
    await act(async () => {
      fireEvent.click(restoreBtn)
    })

    // Notice appears
    expect(screen.getByText(/Restored "Task to restore" back to active work/)).toBeDefined()

    // Task in store is now marked not done
    const updated = useTasksStore.getState().tasks.find((t) => t.id === 1)
    expect(updated?.done).toBe(false)
    expect(updated?.completedAt).toBeNull()
  })

  it('allows restoring an archived task back to active work', async () => {
    const archivedTask = makeTask(2, {
      title: 'Archived task to restore',
      done: true,
      archived: true,
      archivedAt: '2026-10-04T10:00:00Z',
    })

    useTasksStore.setState({ archivedTasks: [archivedTask] })

    render(<CompletedView />)

    expect(screen.getByText('Archived task to restore')).toBeDefined()

    const restoreBtn = screen.getByRole('button', { name: 'Restore Archived task to restore' })
    await act(async () => {
      fireEvent.click(restoreBtn)
    })

    // Notice appears
    expect(screen.getByText(/Restored "Archived task to restore" back to active work/)).toBeDefined()

    // Task in store is now active and incomplete
    expect(useTasksStore.getState().archivedTasks).toHaveLength(0)
    const active = useTasksStore.getState().tasks.find((t) => t.id === 2)
    expect(active?.done).toBe(false)
    expect(active?.archived).toBe(false)
  })

  it('allows permanently deleting a completed task with confirmation', async () => {
    const completedTask = makeTask(1, {
      title: 'Task to delete',
      done: true,
      completedAt: '2026-10-05T10:00:00Z',
    })

    useTasksStore.setState({ tasks: [completedTask] })

    render(<CompletedView />)

    const deleteBtn = screen.getByRole('button', { name: 'Delete Task to delete' })
    fireEvent.click(deleteBtn)

    // Confirmation modal appears
    expect(screen.getByText('Delete "Task to delete"?')).toBeDefined()

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete task' }))
    })

    // Task is removed from store
    expect(useTasksStore.getState().tasks.find((t) => t.id === 1)).toBeUndefined()
  })

  it('filters completed tasks via search input', () => {
    const task1 = makeTask(1, { title: 'Fix database bug', done: true, completedAt: '2026-10-05T10:00:00Z' })
    const task2 = makeTask(2, { title: 'Update documentation', done: true, completedAt: '2026-10-05T11:00:00Z' })

    useTasksStore.setState({ tasks: [task1, task2] })

    render(<CompletedView />)

    expect(screen.getByText('Fix database bug')).toBeDefined()
    expect(screen.getByText('Update documentation')).toBeDefined()

    const searchInput = screen.getByLabelText('Search completed work')
    fireEvent.change(searchInput, { target: { value: 'database' } })

    expect(screen.getByText('Fix database bug')).toBeDefined()
    expect(screen.queryByText('Update documentation')).toBeNull()
  })
})
