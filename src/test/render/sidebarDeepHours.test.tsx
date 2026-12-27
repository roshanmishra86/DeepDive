// @vitest-environment happy-dom
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

import { it, expect, vi } from 'vitest'
import { render, act } from '@testing-library/react'
import { createTestDb } from '../nodeDriver'
import type { SqlDriver } from '../../db/driver'
import * as blocksRepo from '../../db/repos/blocks'
import { useBlocksStore } from '../../stores/blocks'
import { useDayStore } from '../../stores/day'
import { Sidebar } from '../../components/chrome/Sidebar'

const dbMock = vi.hoisted(() => ({ driver: null as SqlDriver | null }))
vi.mock('../../db/index', () => ({ openDatabase: async () => dbMock.driver }))

const MONDAY = '2026-08-03'
const DAY = '2026-08-04'

it('deep hours follow completion live without querying on focus ticks', async () => {
  const { driver } = createTestDb()
  dbMock.driver = driver
  // Monday is only in the database; Tuesday (today) is loaded in the store.
  const mondayBlock = await blocksRepo.createBlock(driver, {
    day: MONDAY, title: 'Yesterday', kind: 'deep', startMin: 540, durationMin: 60, sort: 0,
  })
  await blocksRepo.setBlockCompleted(driver, mondayBlock, true)
  useDayStore.setState({ currentDay: DAY, nowMin: 540 })
  useBlocksStore.setState({ blocksByDay: {}, loadedDays: [] })
  await useBlocksStore.getState().hydrate(driver, [DAY])
  const id = await useBlocksStore.getState().addBlock(DAY, {
    title: 'Focus', kind: 'deep', durationMin: 120, startMin: 540,
  })

  const { getByTestId } = render(<Sidebar />)
  const hours = () => getByTestId('deep-hours').textContent
  await vi.waitFor(() => expect(hours()).toBe('1.0 h'))

  const select = vi.spyOn(driver, 'select')
  for (let i = 0; i < 5; i++) {
    await act(async () => useBlocksStore.getState().incrementLoggedSec(DAY, id!, 1))
  }
  expect(select).not.toHaveBeenCalled()

  await act(async () => useBlocksStore.getState().toggleCompleted(DAY, id!))
  expect(hours()).toBe('3.0 h')
})
