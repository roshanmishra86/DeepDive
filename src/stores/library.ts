import { create } from 'zustand'
import type { SqlDriver } from '../db/driver'
import type { PlayableItem, Track } from '../db/types'
import * as tracksRepo from '../db/repos/tracks'
import * as settingsRepo from '../db/repos/settings'
import { defaultCategory, displayNameFromPath } from '../lib/library'
import { BUILTIN_SEED_VERSION, BUILTIN_TRACKS, builtinPath } from '../lib/builtinTracks'
import { usePlayerStore } from './player'

/** Fade-in length when the "Fade in" session default is on (the mockup's 8 s). */
const FADE_IN_DEFAULT_SEC = 8

/**
 * Sound library store: the user's local audio files plus the two library
 * session defaults (fade-in and silence during rest) hydrated from the
 * `setting` table and persisted on toggle. Repeat behavior belongs solely to
 * the player store.
 *
 * Error contract (P2-A): every mutator catches its own persistence errors,
 * sets `error`, reverts any optimistic update, and RETURNS — it never
 * throws. Actions that gate a UI transition return `boolean` or `id | null`.
 *
 * This store and the player store import each other (the library stops
 * playback when the playing track is removed; the player reads the track
 * list and session defaults). Both only dereference the other inside action
 * bodies, so the circularity is safe.
 */
interface LibraryState {
  tracks: Track[]
  loading: boolean
  error: string | null
  /** Seconds of volume ramp when a track starts; 0 means fade-in is off. */
  fadeInSec: number
  silenceDuringRest: boolean

  hydrate: (driver: SqlDriver | null) => Promise<void>

  // Persists a new track from an absolute path, deriving its display name
  // from the filename. Re-registering an already-known path refreshes its
  // duration instead of duplicating the row. Returns the track id.
  registerTrack: (path: string, durationSec: number | null) => Promise<number | null>
  saveRemote: (item: PlayableItem) => Promise<number | null>

  // Deletes the track row (never the file). Stops playback first when the
  // removed track is the one currently loaded in the player.
  removeTrack: (id: number) => Promise<boolean>

  setCategory: (id: number, category: string) => Promise<boolean>
  setFadeIn: (enabled: boolean) => Promise<boolean>
  setSilenceDuringRest: (on: boolean) => Promise<boolean>
}

let persistenceDriver: SqlDriver | null = null

export const useLibraryStore = create<LibraryState>()((set, get) => ({
  tracks: [],
  loading: false,
  error: null,
  fadeInSec: FADE_IN_DEFAULT_SEC,
  silenceDuringRest: true,

  hydrate: async (driver) => {
    persistenceDriver = driver
    set({ loading: true, error: null })
    if (!driver) {
      set({ loading: false })
      return
    }
    try {
      const [tracks, settings] = await Promise.all([
        tracksRepo.listTracks(driver),
        settingsRepo.getAllSettings(driver),
      ])
      const fade = Number.parseInt(settings.fadeInSec ?? '', 10)
      set({
        tracks,
        fadeInSec: Number.isFinite(fade) && fade >= 0 ? fade : FADE_IN_DEFAULT_SEC,
        silenceDuringRest: settings.silenceDuringRest !== '0',
        loading: false,
      })

      // Seed the bundled built-in tracks, guarded by a version setting so
      // this is idempotent AND so a user who deleted a built-in keeps it
      // deleted: once builtinSeedVersion reaches BUILTIN_SEED_VERSION, this
      // never inserts again until a future bump. addTrack's
      // ON CONFLICT(path) DO UPDATE only touches display_name, so it never
      // resurrects a category/duration the user edited on a re-seed either.
      // A seeding failure is caught on its own — it must not take down the
      // tracks/settings state the outer try already applied above.
      const seededVersion = Number.parseInt(settings.builtinSeedVersion ?? '', 10)
      if (!Number.isFinite(seededVersion) || seededVersion < BUILTIN_SEED_VERSION) {
        try {
          for (const t of BUILTIN_TRACKS) {
            await tracksRepo.addTrack(driver, {
              path: builtinPath(t.file),
              displayName: t.title,
              category: t.category,
              durationSec: t.durationSec,
            })
          }
          await settingsRepo.setSetting(
            driver,
            'builtinSeedVersion',
            String(BUILTIN_SEED_VERSION)
          )
          // Re-list rather than splicing locally, matching registerTrack's
          // contract: in-memory order always matches the repo's ORDER BY.
          const seededTracks = await tracksRepo.listTracks(driver)
          set({ tracks: seededTracks })
        } catch (err) {
          console.error('Failed to seed built-in tracks:', err)
          set({ error: String(err) })
        }
      }
    } catch (err) {
      console.error('Failed to hydrate library store:', err)
      set({ error: String(err), loading: false })
    }
  },

  registerTrack: async (path, durationSec) => {
    if (!persistenceDriver) {
      set({ error: 'Loading audio files requires the desktop app.' })
      return null
    }
    try {
      const existing = await tracksRepo.getTrackByPath(persistenceDriver, path)
      if (existing) {
        // Known path: refresh metadata rather than duplicating the row. A
        // failed duration probe (null) must not erase a duration that was
        // read successfully on an earlier load.
        if (durationSec !== null) {
          await tracksRepo.updateTrack(persistenceDriver, existing.id, { durationSec })
        }
        const tracks = await tracksRepo.listTracks(persistenceDriver)
        set({ tracks, error: null })
        return existing.id
      }
      const id = await tracksRepo.addTrack(persistenceDriver, {
        path,
        displayName: displayNameFromPath(path),
        category: defaultCategory(),
        durationSec,
      })
      // Re-list rather than splicing locally, so the in-memory order always
      // matches the repo's ORDER BY (one ordering, owned by the SQL).
      const tracks = await tracksRepo.listTracks(persistenceDriver)
      set({ tracks, error: null })
      return id
    } catch (err) {
      console.error('Failed to register track:', err)
      set({ error: String(err) })
      return null
    }
  },

  saveRemote: async (item) => {
    if (!persistenceDriver) { set({ error: 'Saving favourites requires the desktop app.' }); return null }
    try {
      const id = await tracksRepo.upsertRemoteTrack(persistenceDriver, item)
      set({ tracks: await tracksRepo.listTracks(persistenceDriver), error: null })
      return id
    } catch (err) {
      console.error('Failed to save remote track:', err)
      set({ error: String(err) })
      return null
    }
  },

  removeTrack: async (id) => {
    if (!persistenceDriver) {
      set({ error: 'Removing tracks requires the desktop app.' })
      return false
    }
    // Stop playback first when the removed track is the loaded one —
    // otherwise the player would keep pointing at a row that no longer
    // exists. Deferred cross-store access; see the module doc comment.
    const player = usePlayerStore.getState()
    const removing = get().tracks.find((track) => track.id === id)
    if (player.trackId === id) {
      if (removing?.sourceKind === 'radio' || removing?.sourceKind === 'archive') {
        usePlayerStore.setState((s) => ({
          trackId: null,
          currentItem: s.currentItem ? { ...s.currentItem, trackId: null } : null,
        }))
      } else {
        player.stop()
      }
    }
    // A queued entry pointing at a deleted row would be skipped silently by
    // the queue walker; drop it so the queue count stays honest.
    player.dequeue(id)
    try {
      await tracksRepo.deleteTrack(persistenceDriver, id)
      set({ tracks: get().tracks.filter((t) => t.id !== id), error: null })
      return true
    } catch (err) {
      console.error('Failed to remove track:', err)
      set({ error: String(err) })
      return false
    }
  },

  setCategory: async (id, category) => {
    // Same no-driver contract as registerTrack/removeTrack: track-data
    // mutations bail with an error rather than silently keeping an
    // in-memory-only change. (The session-default toggles below degrade to
    // in-memory instead, matching the app store's settings handling.)
    if (!persistenceDriver) {
      set({ error: 'Editing tracks requires the desktop app.' })
      return false
    }
    const prev = get().tracks
    set({ tracks: prev.map((t) => (t.id === id ? { ...t, category } : t)), error: null })
    try {
      await tracksRepo.updateTrack(persistenceDriver, id, { category })
      // Re-list: changing the category changes the ORDER BY position.
      const tracks = await tracksRepo.listTracks(persistenceDriver)
      set({ tracks })
      return true
    } catch (err) {
      console.error('Failed to set track category:', err)
      set({ tracks: prev, error: String(err) })
      return false
    }
  },

  setFadeIn: async (enabled) => {
    const prev = get().fadeInSec
    const nextSec = enabled ? FADE_IN_DEFAULT_SEC : 0
    set({ fadeInSec: nextSec, error: null })
    if (!persistenceDriver) return true
    try {
      await settingsRepo.setSetting(persistenceDriver, 'fadeInSec', String(nextSec))
      return true
    } catch (err) {
      console.error('Failed to persist fade-in setting:', err)
      set({ fadeInSec: prev, error: String(err) })
      return false
    }
  },

  setSilenceDuringRest: async (on) => {
    const prev = get().silenceDuringRest
    set({ silenceDuringRest: on, error: null })
    if (!persistenceDriver) return true
    try {
      await settingsRepo.setSetting(persistenceDriver, 'silenceDuringRest', on ? '1' : '0')
      return true
    } catch (err) {
      console.error('Failed to persist silence-during-rest setting:', err)
      set({ silenceDuringRest: prev, error: String(err) })
      return false
    }
  },

}))
