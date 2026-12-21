import { create } from 'zustand'
import { api } from './api'
import { accountHeaders, download, mediaStore, read, scoped, selectStorage, write } from './storage'
import { z } from './schema'
import { changes } from './video'
import { journalSchema } from './journalSchema'
import { personalSchema, type PersonalStudy } from '../lessons/types'

const preferences = z
  .object({
    lossless: z.boolean(),
    cleanup: z.boolean(),
    handHints: z.boolean(),
    reduceMotion: z.boolean(),
    volume: z.number().min(0).max(1),
    autoFade: z.boolean(),
  })
  .partial()
const journal = journalSchema.extend({
  stage: z.int().min(0).max(3),
  warm: z.int().min(0).max(1),
  intro: z.boolean(),
  lastSession: z.string(),
  starred: z.array(z.string()),
  preferences,
})
const view = z
  .object({
    place: z.string(),
    style: z.enum(['female', 'male']),
    skin: z.string().regex(/^#[0-9a-f]{6}$/i),
    opacity: z.number(),
    handScale: z.number(),
    numbers: z.boolean(),
    tips: z.boolean(),
    notes: z.boolean(),
    accidentals: z.enum(['sharp', 'flat']),
    octaves: z.boolean(),
    clearLabels: z.boolean(),
    shadow: z.boolean(),
    calibrated: z.boolean(),
  })
  .partial()
const message = z.object({
  role: z.enum(['student', 'coach']),
  text: z.string(),
  source: z.string().optional(),
  tone: z.string().optional(),
  studyId: z.string().optional(),
  references: z.array(z.string()).optional(),
  showHands: z.boolean().optional(),
  showIssue: z.string().optional(),
  action: z.record(z.string(), z.unknown()).optional(),
  visual: z.record(z.string(), z.unknown()).optional(),
  hardware: z.record(z.string(), z.unknown()).optional(),
  nextScreens: z.array(z.record(z.string(), z.unknown())).optional(),
  example: z.record(z.string(), z.unknown()).optional(),
  movement: z.record(z.string(), z.unknown()).optional(),
})
const video = z.object({
  id: z.string(),
  title: z.string(),
  by: z.string(),
  tag: z.string(),
  question: z.string(),
  challenge: z.string(),
  start: z.number().optional(),
  end: z.number().optional(),
})
export const snapshotSchema = z.object({
  version: z.literal(1),
  journal,
  view,
  dialogue: z.record(z.string(), z.array(message)),
  lessons: z.array(personalSchema.omit({ audioRef: true })),
  videoMoves: z.array(
    z.object({
      key: z.string(),
      title: z.string(),
      video,
      clipId: z.string().optional(),
      change: z.enum(Object.keys(changes)),
      time: z.number(),
      signal: z.string(),
      date: z.number(),
    }),
  ),
  videos: z.array(video).default([]),
})
type Snapshot = z.infer<typeof snapshotSchema>
type User = { uid: string; email: string }
type Profile = { ready: boolean; user?: User; data?: Snapshot; revision?: string | null }
type Account = {
  ready: boolean
  user?: User
  state: 'local' | 'saving' | 'saved' | 'conflict' | 'paused' | 'expired'
  issue?: string
  offerGuest?: boolean
}
export const useAccount = create<Account>(() => ({ ready: false, state: 'local' }))
const set = useAccount.setState
const notebook = 'notebook.2',
  shelf = 'lessons.index'
const keys = [notebook, shelf, 'dialogue', 'view', 'videoMoves', 'videos.personal']
let revision: string | null = null
let timer: number | undefined
let running: Promise<void> | undefined
let baseline = ''
let guest: Snapshot | undefined
let generation = 0
let journalValue = ''
const pending = 'sync.pending',
  savedRevision = 'sync.revision'
const sessionEvent = 'op1.academy.session-event'
async function snapshot() {
  return snapshotSchema.parse({
    version: 1,
    journal: read(notebook, {}),
    dialogue: read('dialogue', {}),
    view: read('view', {}),
    lessons: (await mediaStore(shelf)) ?? [],
    videoMoves: read('videoMoves', []),
    videos: read('videos.personal', []),
  })
}
export async function exportProgress() {
  download(
    new Blob([JSON.stringify(await snapshot())], { type: 'application/json' }),
    'op1-academy-progress.json',
  )
}
function store(name: string, value: unknown) {
  if (!write(name, value)) throw Error('Browser storage is full.')
}
async function apply(data: Snapshot) {
  const current = read<{ preferences?: object; workTime?: object; lastVisit?: number }>(notebook, {})
  const lessons = (await mediaStore<PersonalStudy[]>(shelf)) ?? []
  const media = new Map(lessons.map((s) => [s.id, s.audioRef]))
  const fields: Record<string, unknown> = {
    [notebook]: {
      ...data.journal,
      lastVisit: current.lastVisit ?? 0,
      workTime: current.workTime ?? {},
      preferences: { ...current.preferences, ...data.journal.preferences },
    },
    dialogue: data.dialogue,
    view: data.view,
    videoMoves: data.videoMoves,
    'videos.personal': data.videos,
  }
  const previous = Object.keys(fields).map((k) => [k, read(k, null)] as const)
  try {
    for (const [name, value] of Object.entries(fields)) store(name, value)
    await mediaStore(
      shelf,
      data.lessons.map((s) => ({ ...s, audioRef: media.get(s.id) })),
    )
  } catch (e) {
    for (const [key, value] of previous) {
      if (value === null) localStorage.removeItem(scoped('op1.academy') + '.' + key)
      else write(key, value)
    }
    throw e
  }
}
function fingerprint(data: Snapshot) {
  return JSON.stringify({
    ...data,
    journal: { ...data.journal, activity: Math.floor(data.journal.activity / 60) },
  })
}
async function send(data: Snapshot, expected: string | null) {
  const response = await fetch('/api/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Academy': '1', ...accountHeaders() },
    body: JSON.stringify({ revision: expected, data }),
    signal: AbortSignal.timeout(20000),
  })
  if (response.status === 409) {
    set({ state: 'conflict', issue: 'Another device saved a different copy.' })
    return false
  }
  if (response.status === 401) {
    set({ state: 'expired', issue: 'Sign in again to sync this device.' })
    return false
  }
  if (!response.ok)
    throw Error(
      response.status === 413
        ? 'The account copy is too large. Export a backup.'
        : 'Sync paused. Check your connection and retry.',
    )
  revision = (await response.json()).revision
  store(savedRevision, revision)
  baseline = fingerprint(data)
  return true
}
function schedule(name: string) {
  if (!keys.includes(name)) return
  if (name === notebook) {
    const data = read<Record<string, unknown>>(notebook, {})
    // Ignore the one-second lesson clock. Account activity is checkpointed each minute.
    const value = JSON.stringify({
      ...data,
      activity: Math.floor(Number(data.activity) / 60),
      lastVisit: 0,
      workTime: 0,
      takes: 0,
    })
    if (value === journalValue) return
    journalValue = value
  }
  generation++
  if (!write(pending, true)) {
    set({ state: 'paused', issue: 'Browser storage is full. Export your work before clearing space.' })
    return
  }
  if (['conflict', 'expired', 'paused'].includes(useAccount.getState().state)) return
  set({ state: 'saving' })
  clearTimeout(timer)
  timer = window.setTimeout(() => void sync(), 1300)
}
export async function sync() {
  while (running) await running
  if (
    !read(pending, false) ||
    !useAccount.getState().user ||
    ['conflict', 'expired'].includes(useAccount.getState().state)
  )
    return
  clearTimeout(timer)
  running = (async () => {
    try {
      set({ state: 'saving', issue: undefined })
      const attempt = generation
      const data = await snapshot()
      if (fingerprint(data) !== baseline && !(await send(data, revision))) return
      if (attempt === generation) {
        store(pending, false)
        set({ state: 'saved' })
      }
    } catch {
      set({
        state: 'paused',
        issue: 'Could not sync this copy. Your changes are on this device. Retry or export a backup.',
      })
    }
  })()
  await running
  running = undefined
}
export async function bootstrap() {
  const url = new URL(location.href)
  const result = url.searchParams.get('account')
  if (result) {
    url.searchParams.delete('account')
    history.replaceState(null, '', url)
  }
  try {
    const profile = await api<Profile>('profile', undefined, AbortSignal.timeout(12000))
    const { ready, user } = profile
    set({
      ready,
      issue:
        result && result !== 'connected' ? 'Google sign-in didn’t finish. Please try again.' : undefined,
    })
    if (!user) return
    if (result === 'connected') {
      localStorage.setItem(sessionEvent, crypto.randomUUID())
      if (!profile.data && read(notebook, null)) {
        guest = await snapshot().catch(() => undefined)
        if (
          guest &&
          (guest.journal.intro === false ||
            guest.journal.warm > 0 ||
            guest.journal.stage > 0 ||
            Object.keys(guest.view).length ||
            guest.lessons.length ||
            Object.keys(guest.dialogue).length ||
            Object.keys(guest.journal.history).length)
        )
          set({ offerGuest: true })
      }
    }
    selectStorage(user.uid)
    const remote = profile.revision ?? null
    revision = read(savedRevision, null)
    let dirty = read(pending, false)
    const data = profile.data ? snapshotSchema.parse(profile.data) : undefined
    if (data) baseline = fingerprint(data)
    // Closing the tab can cancel the response after a successful write.
    if (data && dirty && remote !== revision && fingerprint(await snapshot()) === baseline) {
      dirty = false
      store(pending, false)
    }
    if (!dirty) {
      if (data && (remote !== revision || !read(notebook, null))) await apply(data)
      revision = remote
      store(savedRevision, revision)
    }
    const conflict = dirty && remote !== revision
    set({
      user,
      state: conflict ? 'conflict' : 'saved',
      issue: conflict ? 'Another device saved a different copy.' : undefined,
    })
    selectStorage(user.uid, schedule)
    if (dirty && !conflict) schedule(shelf)
    window.addEventListener('online', () => void sync())
    window.addEventListener('storage', (event) => {
      if (event.key === sessionEvent) {
        location.reload()
      }
      if (
        event.key === scoped('op1.academy') + '.' + savedRevision &&
        event.newValue !== JSON.stringify(revision)
      )
        set({ state: 'conflict', issue: 'Another tab saved changes. Reload to use them.' })
    })
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void sync()
    })
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) location.reload()
    })
  } catch {
    selectStorage('')
    set({
      user: undefined,
      state: 'local',
      issue: 'Could not load your account. Reload to retry. You’re practising as a guest.',
    })
  }
}
export async function signOut() {
  await sync()
  if (
    read(pending, false) &&
    !window.confirm('Unsynced changes will stay on this device until you sign in again. Sign out now?')
  )
    return
  await api('logout', {})
  localStorage.setItem(sessionEvent, crypto.randomUUID())
  location.replace('/')
}
export async function chooseCopy(choice: 'device' | 'cloud' | 'guest' | File) {
  await sync()
  const remote = await api<Profile>('profile')
  if (remote.user?.uid !== useAccount.getState().user?.uid || !remote.user) throw Error('Sign in again.')
  if (choice === 'cloud') {
    if (!remote.data) throw Error('There is no saved copy yet.')
    if (!confirm('Replace your local progress and chats with the saved account copy?')) return
    store(pending, false)
    store(savedRevision, null)
  } else {
    let data = choice === 'guest' ? guest : choice === 'device' ? await snapshot() : undefined
    if (choice instanceof File) {
      if (choice.size > 3800000) throw Error('This file is too large.')
      const parsed = snapshotSchema.safeParse(JSON.parse(await choice.text()))
      if (!parsed.success) throw Error('Select a progress export from Academy.')
      data = parsed.data
    }
    if (!data) throw Error('No progress found.')
    if (
      !confirm(
        'Replace your account progress, lessons and chats with this copy? Your API keys and recordings will stay as they are.',
      )
    )
      return
    clearTimeout(timer)
    if (!(await send(data, remote.revision ?? null))) return
    store(pending, false)
    store(savedRevision, null)
  }
  location.reload()
}
