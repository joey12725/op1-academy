import { patchFor, type Patch } from '../instrument/patches'
import { gridPhrase, type BeatGrid } from './patterns'
import type { SongBand, BandVoice } from '../lessons/band'
import type { TakeMeta } from '../lib/progress'
import { mod, noteName, type Phrase } from '../lib/music'

export const homeSets = [
  { keys: [57, 60, 62], bass: [45, 50], scale: 'A minor pentatonic' },
  { keys: [64, 67, 69], bass: [52, 57], scale: 'E minor pentatonic' },
]
export type HomeSet = (typeof homeSets)[number]
export const homeName = (pitch: number) => noteName(pitch, false)
export const matchingPitch = (pressed: number, low: number) => mod(pressed - low, 12) === 0

// A short question before showing any notes. A silent space at the end
// leaves time to sing it back without having to catch a moving light.
export const homeQuestion = (set: HomeSet): Phrase => ({
  kind: 'synth',
  beats: 4,
  hits: set.keys.map((note, i) => ({ note, beat: i, length: i === 2 ? 0.8 : 0.55 })),
})

// One pulse and the same drums per bar. Keep the notes in browser audio
// so that matching a note can't switch the physical OP-1 out of synth mode.
export function homeBand(lows: number[], grid?: BeatGrid, kit?: Patch): SongBand {
  const patch = patchFor('synth', 3)
  patch.adsr = [1, 24, 60, 12]
  patch.fxOn = false
  patch.play = 'Poly'
  const bass: BandVoice = {
    patch,
    name: 'Low note',
    role: 'Bass',
    hits: lows.map((note, i) => ({ note, beat: i * 4, length: 3.7, velocity: 0.84 })),
  }
  const voices = [bass]
  const drums = grid && gridPhrase(grid)
  if (drums?.hits.length)
    voices.push({
      name: 'Drums',
      role: 'Drums',
      patch: kit ?? patchFor('drum', 0),
      hits: lows.flatMap((_, i) =>
        drums.hits.map((h) => ({
          note: h.note,
          beat: h.beat + i * 4,
          length: h.length,
          velocity: (h.velocity ?? 1) * 0.78,
        })),
      ),
    })
  return { voices, beats: lows.length * 4, level: 0.53 * Math.sqrt(voices.length) }
}

// A single part should keep exactly the same level as in the full group.
export function hookDrums(grid?: BeatGrid, kit?: Patch): SongBand | undefined {
  const band = homeBand([45, 45, 45, 45], grid, kit)
  const drums = band.voices.find((v) => v.role === 'Drums')
  return drums ? { ...band, voices: [drums], level: band.level / Math.sqrt(band.voices.length) } : undefined
}

export function homeComparison(take: TakeMeta, set: HomeSet) {
  if (
    !take.band?.home ||
    !set.bass.includes(take.band.home) ||
    !take.bpm ||
    take.includesBacking ||
    take.downbeat === undefined
  )
    return
  const seconds = (16 * 60) / take.bpm
  const from = Math.max(0, take.downbeat)
  if (take.seconds < from + seconds - 0.12) return
  return {
    lows: set.bass.flatMap((n) => [n, n, n, n]),
    clips: [0, 16].map((beat) => ({ beat, from, to: from + seconds })),
    bpm: take.bpm,
    grid: take.drumStem ? undefined : take.band.grid,
  }
}
export function lastEnding(take: TakeMeta) {
  const zero = (take.downbeat ?? 0) + (take.latencyMs ?? 0) / 1000
  const tail = take.notes
    .filter(
      (h) =>
        !h.heldAtStart &&
        h.origin !== 'seq' &&
        h.time >= zero - 0.16 &&
        h.time < zero + (16 * 60) / take.bpm,
    )
    .at(-1)
  return tail?.note
}

export function homeReflection(set: HomeSet, ending?: number, choice?: string) {
  const [one, middle, two] = set.keys.map(homeName)
  const heard = !choice
    ? ''
    : choice === 'About the same'
      ? 'You heard a similar ending both times. '
      : 'You heard it settle over ' + choice.replace(/^Low /, 'low ') + '. '
  const key = ending === undefined ? -1 : set.keys.findIndex((n) => matchingPitch(ending, n))
  const detail =
    key < 0
      ? 'Matching the bass is one way to make an ending feel settled. '
      : 'Your last key was ' +
        homeName(ending!) +
        '. ' +
        [
          'It matches low ' +
            one +
            '. Over low ' +
            two +
            ' it can still sound steady, with less of a full stop.',
          'It can sound settled over low ' + one + ' and hang in the air over low ' + two + '.',
          'It matches low ' +
            two +
            '. Over low ' +
            one +
            ' it can sound like there’s another note to come.',
        ][key] +
        ' '
  return (
    heard +
    detail +
    'Over low ' +
    two +
    ', try landing on ' +
    two +
    ' or leaving it hanging on ' +
    middle +
    '.'
  )
}
