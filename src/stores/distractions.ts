import { create } from 'zustand'
import type { SqlDriver } from '../db/driver'
import type { Distraction } from '../db/types'
import * as notesRepo from '../db/repos/notes'

interface DistractionsState {
  day: string | null
  items: Distraction[]
  hydrate: (driver: SqlDriver | null, day: string) => Promise<void>
  park: (text: string) => Promise<void>
  remove: (id: number) => Promise<void>
}

let persistenceDriver: SqlDriver | null = null
let nextLocalId = -1

export const useDistractionsStore = create<DistractionsState>()((set, get) => ({
  day: null,
  items: [],

  hydrate: async (driver, day) => {
    persistenceDriver = driver
    if (!driver) {
      set((s) => (s.day === day ? s : { day, items: [] }))
      return
    }
    try {
      const items = await notesRepo.listDistractions(driver, day)
      set({ day, items })
    } catch (err) {
      console.error('Failed to hydrate distractions:', err)
      set({ day })
    }
  },

  park: async (rawText) => {
    const text = rawText.trim()
    if (!text) return
    const day = get().day ?? ''
    const createdAt = new Date().toISOString()
    const localId = nextLocalId--
    const optimistic: Distraction = {
      id: localId,
      day,
      text,
      createdAt,
      resolved: false,
    }
    set((s) => ({ items: [...s.items, optimistic] }))

    if (!persistenceDriver || !day) return
    try {
      const realId = await notesRepo.addDistraction(persistenceDriver, { day, text, createdAt })
      set((s) => ({
        items: s.items.map((item) => (item.id === localId ? { ...item, id: realId } : item)),
      }))
    } catch (err) {
      console.error('Failed to persist distraction:', err)
      set((s) => ({ items: s.items.filter((item) => item.id !== localId) }))
    }
  },

  remove: async (id) => {
    const previous = get().items
    set({ items: previous.filter((item) => item.id !== id) })
    if (!persistenceDriver || id < 0) return
    try {
      await notesRepo.deleteDistraction(persistenceDriver, id)
    } catch (err) {
      console.error('Failed to delete distraction:', err)
      set({ items: previous })
    }
  },
}))
