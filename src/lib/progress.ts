import { create } from 'zustand'
import { scoped, read, write, mediaStore, updateMediaIndex } from './storage'
import { corePath, course, path, personalPath, type Lesson } from '../course/course'
import type { Voice } from './music'
import type { TimingGuide } from './audioTiming'
import type { Piece, PiecePlan } from '../course/pieces'
import { songGroups } from '../lessons/songRun'
import type { Score } from './scoring'

export type Evidence = {
  revisit?: {
    at: number
    note: string
    reminder: boolean
    again: boolean
    evidence?: 'recording' | 'self'
    takeId?: string
  }
  transfer?: number
  guided?: number
  ear?: number
  created?: number
  recall?: number
  last?: number
  finished?: number
  attempts?: number
  bestSpread?: number
  confidence?: 'again' | 'ready'
  reflection?: string
}
export type Accompaniment = {
  ownKit?: boolean
  home?: number
  song?: import('../lessons/band').BandSettings
  backing: 'off' | 'drums' | 'bass' | 'both' | 'chords'
  genre: number
  chordOffset?: number
  grid?: import('../course/patterns').BeatGrid
}
export type TakeMeta = {
  /** An isolated, four-bar rendering of the learner's drum kit is stored alongside the dry take. */
  drumStem?: true
  performance?: import('../lessons/runBand').SavedRun
  studyOctave?: number
  includesBacking?: boolean
  band?: Accompaniment
  latencyMs?: number
  downbeat?: number
  practice?: TimingGuide
  id: string
  name: string
  date: number
  seconds: number
  bpm: number
  lesson: string
  kind: Voice
  notes: {
    note: number
    time: number
    length: number
    velocity: number
    heldAtStart?: boolean
    origin?: 'midi' | 'keys' | 'seq'
  }[]
  source: string
  device: string
  intent: string
  guide: string
  arrangement?: string
  keeper?: boolean
  type: string
  kit: number[]
  patch: string
  project?: number
}
export type Prefs = {
  moveSound: boolean
  lossless: boolean
  audioId: string
  micId: string
  cameraId: string
  voice: boolean
  cleanup: boolean
  handHints: boolean
  reduceMotion: boolean
  volume: number
  autoFade: boolean
}
type Journal = {
  piece?: PiecePlan
  pieces: Piece[]
  lessonId: string
  stage: number
  warm: number
  history: Record<string, Evidence>
  takes: TakeMeta[]
  activity: number
  lastVisit: number
  intro: boolean
  preferences: Prefs
  starred: string[]
  ear: { asked: number; right: number }
  workTime: Record<string, number>
  lastSession: string
  drafts: Record<string, string>
  practices: number
}
const initial: Journal = {
  pieces: [],
  lessonId: course[0].id,
  stage: 0,
  warm: 0,
  history: {},
  takes: [],
  activity: 0,
  lastVisit: 0,
  intro: true,
  preferences: {
    moveSound: false,
    lossless: true,
    audioId: '',
    micId: '',
    cameraId: '',
    voice: false,
    cleanup: true,
    handHints: false,
    reduceMotion: false,
    volume: 0.85,
    autoFade: true,
  },
  starred: [],
  ear: { asked: 0, right: 0 },
  workTime: {},
  lastSession: '',
  drafts: {},
  practices: 0,
}
const restored = read('notebook.2', initial)
export const newVisit = Date.now() - (restored.lastVisit || 0) > 30 * 60_000
if (newVisit) restored.workTime = {}
export const useBook = create<Journal>(() => ({
  ...initial,
  ...restored,
  preferences: { ...initial.preferences, ...restored.preferences },
}))
const takeIndex = 'recordings.index'
let ready = false
let updates: BroadcastChannel | undefined
let warned = false
useBook.subscribe((v) => {
  if (!write('notebook.2', ready ? { ...v, takes: [] } : v) && !warned && typeof window !== 'undefined') {
    warned = true
    window.dispatchEvent(new Event('journal-write-failed'))
  }
})
export async function restoreTakes() {
  const takes = await updateMediaIndex<TakeMeta>(takeIndex, restored.takes ?? [], (list) => list)
  ready = true
  useBook.setState({ takes })
  if (typeof BroadcastChannel !== 'undefined') {
    updates = new BroadcastChannel(scoped('op1.academy.recordings'))
    updates.onmessage = async () => {
      const latest = await mediaStore<TakeMeta[]>(takeIndex).catch(() => undefined)
      if (latest) useBook.setState({ takes: latest })
    }
  }
}
export async function commitTakes(edit: (items: TakeMeta[], store: IDBObjectStore) => TakeMeta[]) {
  const takes = await updateMediaIndex<TakeMeta>(takeIndex, useBook.getState().takes, edit)
  ready = true
  useBook.setState({ takes })
  updates?.postMessage('changed')
  return takes
}
export const getBook = useBook.getState
export const setBook = useBook.setState
export const prefs = (patch: Partial<Prefs>) =>
  setBook((s) => ({ preferences: { ...s.preferences, ...patch } }))
export const progress = (id: string, update: Partial<Evidence>) =>
  setBook((s) => ({ history: { ...s.history, [id]: { ...s.history[id], ...update, last: Date.now() } } }))
export function chooseLesson(l: Lesson, stage = 0) {
  setBook({ lessonId: l.id, stage, warm: 0, intro: false })
}
export function logAttempt(id: string, score: Score, hidden: boolean, original = true, cold = false) {
  const old = getBook().history[id] ?? {},
    previous = Math.max(old.guided ?? 0, old.ear ?? 0, old.recall ?? 0)
  const ok =
    score.total > 0 &&
    score.steady >= score.total * 0.78 &&
    score.extra <= Math.ceil(score.total * 0.15) &&
    original
  const now = Date.now()
  const remembered = !!(ok && hidden && cold && previous && now - previous >= 2 * 86400000)
  progress(id, {
    attempts: (old.attempts ?? 0) + 1,
    ...(ok ? (hidden ? { ear: now, ...(remembered ? { recall: now } : {}) } : { guided: now }) : {}),
    ...(score.matched >= 4 && original
      ? { bestSpread: Math.min(score.spread, old.bestSpread ?? Infinity) }
      : {}),
  })
  return remembered
}
export const nextLesson = (id: string) => {
  const state = getBook(),
    current = path.findIndex((l) => l.id === id)
  const ring = [...path.slice(current + 1), ...path.slice(0, current + 1)]
  return ring.find((l) => !state.history[l.id]?.finished) ?? path[(current + 1) % path.length]
}
export const recallLesson = (book: Journal, now = Date.now()) => {
  const groups = songGroups(personalPath.flatMap((l) => (l.personal ? [l.personal] : [])))
  const returns = new Set<string>()
  for (const { current, prior } of groups) {
    const lastStudied = [current, ...prior].find((s) => {
      const h = book.history[s.id]
      return h && (h.guided || h.ear || h.created || h.finished || h.transfer)
    })
    if (lastStudied) returns.add(lastStudied.id)
    for (const s of prior) {
      const h = book.history[s.id]
      if (h?.revisit?.again ?? h?.confidence === 'again') returns.add(s.id)
    }
  }
  const due = [...course, ...personalPath.filter((l) => returns.has(l.id))].flatMap((l) => {
    const e = book.history[l.id]
    if (!e || !(e.guided || e.ear || e.created || e.finished || e.transfer)) return []
    const last = Math.max(
      e.last ?? 0,
      e.revisit?.at ?? 0,
      e.recall ?? 0,
      e.created ?? 0,
      e.finished ?? 0,
      e.guided ?? 0,
      e.ear ?? 0,
    )
    const retry = e.revisit?.again ?? e.confidence === 'again'
    const days = retry || (l.personal && e.revisit?.evidence === 'self') ? 2 : e.recall || e.revisit ? 7 : 2
    const age = now - last
    return age >= days * 86400000 ? [{ l, priority: age / days }] : []
  })
  return due.sort((a, b) => b.priority - a.priority)[0]?.l
}
export const earned = (book: Journal) =>
  [
    ['First sound', book.takes.length > 0],
    ['By ear', Object.values(book.history).some((h) => h.ear)],
    ['Sound hunter', book.takes.some((t) => t.project === 1)],
    ['Second take', book.takes.some((t) => book.takes.filter((k) => t.lesson === k.lesson).length > 1)],
    ['Good return', Object.values(book.history).some((h) => h.recall)],
    ['Deep listener', book.ear.right >= 10],
    ['Six projects', corePath.every((l) => book.history[l.id]?.finished)],
  ] as const
