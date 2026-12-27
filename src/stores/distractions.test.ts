import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useDistractionsStore } from './distractions'
import { createTestDb } from '../test/nodeDriver'
import type { SqlDriver } from '../db/driver'

const DAY = '2026-08-12'

describe('useDistractionsStore', () => {
  let driver: SqlDriver

  beforeEach(() => {
    driver = createTestDb().driver
    useDistractionsStore.setState({ day: null, items: [] })
  })

  afterEach(async () => {
    await useDistractionsStore.getState().hydrate(null, DAY)
  })

  it('persists parked distractions to SQLite and survives re-hydration', async () => {
    await useDistractionsStore.getState().hydrate(driver, DAY)
    await useDistractionsStore.getState().park('Check email later')

    const items = useDistractionsStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0].id).toBeGreaterThan(0)
    expect(items[0].text).toBe('Check email later')

    useDistractionsStore.setState({ day: null, items: [] })
    await useDistractionsStore.getState().hydrate(driver, DAY)
    expect(useDistractionsStore.getState().items.map((i) => i.text)).toEqual(['Check email later'])
  })

  it('removes a distraction from state and SQLite', async () => {
    await useDistractionsStore.getState().hydrate(driver, DAY)
    await useDistractionsStore.getState().park('Buy coffee')
    const id = useDistractionsStore.getState().items[0].id

    await useDistractionsStore.getState().remove(id)
    expect(useDistractionsStore.getState().items).toHaveLength(0)

    await useDistractionsStore.getState().hydrate(driver, DAY)
    expect(useDistractionsStore.getState().items).toHaveLength(0)
  })

  it('removing an entry while its insert is in flight leaves no row behind', async () => {
    await useDistractionsStore.getState().hydrate(driver, DAY)
    const saving = useDistractionsStore.getState().park('Changed my mind')
    await useDistractionsStore.getState().remove(useDistractionsStore.getState().items[0].id)
    await saving

    await useDistractionsStore.getState().hydrate(driver, DAY)
    expect(useDistractionsStore.getState().items).toHaveLength(0)
  })

  it('retains items in memory when driver is null', async () => {
    await useDistractionsStore.getState().hydrate(null, DAY)
    await useDistractionsStore.getState().park('Offline thought')
    expect(useDistractionsStore.getState().items).toHaveLength(1)
    expect(useDistractionsStore.getState().items[0].id).toBeLessThan(0)
  })
})
