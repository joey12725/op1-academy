import { genres, makeGrid, type BeatGrid } from '../course/patterns'
import type { SessionOptions } from './transport'

const codes = ['kick', 'snare', 'hat', 'open', 'clap', 'rim', 'shaker'] as const
type Track = (typeof codes)[number]
type Drop = NonNullable<SessionOptions['drop']>
export type GrooveRequest = {
  genre: string
  bpm?: number
  rows?: Partial<Record<Track, string>>
  swing?: number
  drop?: Drop
}
export type BeatSource = { grid: BeatGrid; genre: number; tempo: number; drop: Drop }
export type BeatOffer = BeatSource & { label: string; before: BeatSource }
export function compactBeat(before: BeatSource) {
  return {
    style: genres[before.genre]?.name,
    bpm: before.tempo,
    swing: before.grid.swing,
    drop: before.drop,
    rows: Object.fromEntries(
      codes.map((k, i) => [k, before.grid.rows[i].map((on) => (on ? 'x' : '.')).join('')]),
    ),
  }
}
export function proposeBeat(request: GrooveRequest, label: string, original: BeatSource): BeatOffer {
  // Keep an actual snapshot of what was being discussed, even if the learner
  // moves a pad while the teacher is listening.
  const before = structuredClone(original)
  const own = request.genre === 'My beat'
  const genre = own
    ? before.genre
    : Math.max(
        0,
        genres.findIndex((g) => g.name === request.genre),
      )
  const grid = own ? structuredClone(before.grid) : makeGrid(genre)
  const tempo = Math.round(request.bpm ?? (own ? before.tempo : grid.tempo))
  grid.tempo = tempo
  grid.swing = request.swing ?? grid.swing
  for (const [i, name] of codes.entries()) {
    const row = request.rows?.[name]
    if (row && /^[.x]{16}$/.test(row)) grid.rows[i] = [...row].map((x) => x === 'x')
  }
  return { grid, genre, tempo, label, before, drop: request.drop ?? (own ? before.drop : 'off') }
}
