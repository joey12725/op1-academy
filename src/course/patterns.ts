import { drumFingers } from '../lib/handPlan'
import { clamp, LOW, type Hit, type Phrase, type Hand } from '../lib/music'
export const drumCodes: Record<string, number> = {
  K: 53,
  k: 54,
  S: 55,
  s: 56,
  R: 57,
  C: 58,
  T: 59,
  L: 60,
  H: 61,
  U: 62,
  O: 63,
  P: 64,
  B: 65,
  D: 66,
  X: 67,
  A: 68,
  F: 69,
  V: 70,
  W: 71,
}
export const roles = ['Kick', 'Snare', 'Closed hat', 'Open hat', 'Clap', 'Rim', 'Shaker']
export const roleNotes = [53, 55, 61, 63, 58, 57, 67]
export type Style = {
  name: string
  tempo: number
  swing: number
  feel: string
  kick: number[]
  snare: number[]
  hats: number[]
  open: number[]
  extra?: number[]
  bass: number[]
}
const even = [0, 2, 4, 6, 8, 10, 12, 14],
  off = [2, 6, 10, 14],
  four = [0, 4, 8, 12]
export const genres: Style[] = [
  {
    name: 'Pocket',
    tempo: 80,
    swing: 50,
    feel: 'Low on one and three. Sharp on two and four. Leave room after the last hit.',
    kick: [0, 8],
    snare: [4, 12],
    hats: even,
    open: [],
    bass: [0, 7, 10],
  },
  {
    name: 'Boom bap',
    tempo: 88,
    swing: 57,
    feel: 'A steady backbeat with a late little kick before beat three. Let the hats lean back.',
    kick: [0, 7, 10],
    snare: [4, 12],
    hats: even,
    open: [14],
    bass: [0, 6, 10, 15],
  },
  {
    name: 'House',
    tempo: 124,
    swing: 51,
    feel: 'Place a kick under every count. Open hats answer between counts. The kick keeps going under the snare.',
    kick: four,
    snare: [4, 12],
    hats: [0, 4, 8, 12],
    open: off,
    bass: off,
  },
  {
    name: 'Half-time',
    tempo: 140,
    swing: 50,
    feel: 'Keep the fast count. One snare on beat three makes the same tempo feel half as fast.',
    kick: [0, 7, 11],
    snare: [8],
    hats: even,
    open: [14],
    bass: [0, 6, 11],
  },
  {
    name: 'Trap',
    tempo: 142,
    swing: 50,
    feel: 'A spacious snare on three leaves room for bursts of fast hats. Keep the kick sparse.',
    kick: [0, 3, 10, 14],
    snare: [8],
    hats: [0, 2, 4, 5, 6, 7, 8, 10, 12, 14, 15],
    open: [],
    bass: [0, 3, 10, 14],
  },
  {
    name: 'UK garage',
    tempo: 130,
    swing: 61,
    feel: 'Unevenly spaced kicks and swung sixteenths bounce around a steady two and four.',
    kick: [0, 6, 11],
    snare: [4, 12],
    hats: [2, 5, 7, 10, 13, 15],
    open: [8],
    extra: [3, 14],
    bass: [0, 3, 9, 11],
  },
  {
    name: 'Drum & bass',
    tempo: 170,
    swing: 50,
    feel: 'Feel the snare at half speed. Put the second kick between three and four instead of on three.',
    kick: [0, 10],
    snare: [4, 12],
    hats: even,
    open: [6, 14],
    extra: [3, 9],
    bass: [0, 6, 10],
  },
  {
    name: 'Techno',
    tempo: 132,
    swing: 50,
    feel: 'Keep four kicks even and let small percussion changes become the movement.',
    kick: four,
    snare: [12],
    hats: [1, 3, 5, 7, 9, 11, 13, 15],
    open: off,
    extra: [3, 6, 9],
    bass: [1, 5, 9, 13],
  },
  {
    name: 'Dembow',
    tempo: 94,
    swing: 50,
    feel: 'Count straight kicks. Let the high answer fall a sixteenth before two and four, then on the next “and”.',
    kick: four,
    snare: [3, 6, 11, 14],
    hats: even,
    open: [],
    bass: [0, 4, 7, 10, 12],
  },
  {
    name: 'Broken beat',
    tempo: 108,
    swing: 54,
    feel: 'Move the back half of the bar. Answer the short kick pair with a rimshot.',
    kick: [0, 2, 7, 9, 14],
    snare: [4, 12],
    hats: [0, 3, 6, 8, 11, 14],
    open: [15],
    extra: [5, 10],
    bass: [0, 7, 9, 14],
  },
  {
    name: 'Lo-fi',
    tempo: 74,
    swing: 60,
    feel: 'Pass the hat accent between soft and loud. A swing setting delays alternate sixteenths.',
    kick: [0, 7, 8],
    snare: [4, 12],
    hats: [0, 2, 3, 6, 8, 10, 11, 14],
    open: [],
    extra: [15],
    bass: [0, 6, 10],
  },
  {
    name: 'Disco',
    tempo: 116,
    swing: 50,
    feel: 'Four steady kicks and short hats on the gaps. Try an octave leap in the bass.',
    kick: four,
    snare: [4, 12],
    hats: even,
    open: off,
    extra: [3, 7, 11, 15],
    bass: [0, 2, 6, 8, 10, 14],
  },
]
export type BeatGrid = { notes: number[]; rows: boolean[][]; swing: number; name: string; tempo: number }
export function makeGrid(index: number): BeatGrid {
  const g = genres[index] ?? genres[0]
  return {
    name: g.name,
    swing: g.swing,
    tempo: g.tempo,
    notes: [...roleNotes],
    rows: [g.kick, g.snare, g.hats.filter((i) => !g.open.includes(i)), g.open, [], g.extra ?? [], []].map(
      (row) => Array.from({ length: 16 }, (_, i) => row.includes(i)),
    ),
  }
}
export function gridPhrase(grid: BeatGrid): Phrase {
  const hits: Hit[] = []
  grid.rows.forEach((row, k) =>
    row.forEach((on, i) => {
      if (on)
        hits.push({
          beat: i / 4 + (i % 2 ? (grid.swing - 50) / 200 : 0),
          note: grid.notes[k],
          length: 0.2,
          velocity: k === 2 ? (i % 4 === 0 ? 0.55 : 0.37) : k >= 3 ? 0.61 : 0.84,
        })
    }),
  )
  return { kind: 'drum', beats: 4, hits: drumFingers(hits.sort((a, b) => a.beat - b.beat)) }
}
export function bassHits(index: number, root = 36): Hit[] {
  const genre = genres[index] ?? genres[0]
  return genre.bass.map((n, i) => ({
    beat: n / 4,
    note: root + (i === 1 ? 7 : i === 3 ? 12 : 0),
    length: 0.34,
    velocity: 0.59,
  }))
}
export function drums(line: string, unit = 0.5): Phrase {
  const slots = line.trim().split(/\s+/)
  const hits = slots.flatMap((s, i) =>
    [...s]
      .filter((n) => n !== '.')
      .map((n): Hit => {
        const note = drumCodes[n]
        if (!note) throw new Error('Unknown drum ' + n)
        return { beat: i * unit, length: unit * 0.55, note, velocity: note > 59 ? 0.6 : 0.84 }
      }),
  )
  return { kind: 'drum', beats: slots.length * unit, hits: drumFingers(hits) }
}
export function notes(line: string, unit = 1, hand: Hand = 'R'): Phrase {
  const pitches: Record<string, number> = { C: 60, D: 62, E: 64, F: 65, G: 67, A: 69, B: 71 }
  const slots = line.trim().split(/\s+/)
  const hits = slots.flatMap((token, j) =>
    token === '.' || token === '-'
      ? []
      : token.split('+').map((str): Hit => {
          const m = str.match(/^([A-G])([#b]?)([345]?)(?::([1-5])([1-5])?)?([LR])?$/)
          if (!m) throw new Error('Unknown note ' + str)
          const [, name, sharp, oct, f, swap, h] = m
          let len = 1
          while (slots[j + len] === '-') len++
          return {
            note:
              pitches[name] + (sharp === '#' ? 1 : sharp === 'b' ? -1 : 0) + ((Number(oct) || 4) - 4) * 12,
            beat: j * unit,
            length: unit * (len - 0.16),
            hand: (h as Hand) || hand,
            finger: f ? Number(f) : undefined,
            swap: swap ? Number(swap) : undefined,
          }
        }),
  )
  return { kind: 'synth', beats: slots.length * unit, hits }
}
export function repeat(phrase: Phrase, count: number): Phrase {
  return {
    ...phrase,
    beats: phrase.beats * count,
    hits: Array.from({ length: count }, (_, i) =>
      phrase.hits.map((h) => ({ ...h, beat: h.beat + i * phrase.beats })),
    ).flat(),
  }
}
export function simplify(phrase: Phrase, mode: 'pulse' | 'first' | 'half') {
  const first = phrase.hits[0]
  const hits =
    mode === 'pulse'
      ? phrase.hits.filter((h) => h.note === first.note)
      : mode === 'first'
        ? [first]
        : phrase.hits.filter((_, i) => i % 2 === 0)
  return { ...phrase, hits }
}
export function contrastType(p: Phrase) {
  if (p.kind === 'drum') return 'late'
  if (p.hits.some((h) => h.swap)) return 'retrigger'
  if (new Set(p.hits.map((h) => h.beat)).size !== p.hits.length) return 'stagger'
  return 'reach'
}
export function contrastHint(p: Phrase) {
  switch (contrastType(p)) {
    case 'late':
      return p.hits.some((h) => h.note === 55)
        ? 'The snare lands late. Listen for the gap between the count and the hit.'
        : 'Listen for the hit that waits too long after the click. Try it on the count.'
    case 'retrigger':
      return 'Hear that second attack? The first finger lifted too soon. Try moving the new finger onto the key before letting go.'
    case 'stagger':
      return 'Hear the notes arrive one at a time. Compare that roll with all fingers landing together. Which sound did you mean to play?'
    case 'reach':
      return 'Watch how far the index finger travels between notes. Try sharing the work so the notes can connect.'
  }
}
/** Change one audible feature. Keep the reference pitches, pulse and other parts intact. */
export function contrast(phrase: Phrase): Phrase {
  const { hits, beats } = phrase
  const fit = (h: Hit, delay: number) => {
    const beat = Math.max(h.beat, Math.min(h.beat + delay, beats - 0.06))
    return { ...h, beat, length: Math.min(h.length, beats - beat) }
  }
  const sort = (notes: Hit[]) => ({ ...phrase, hits: notes.sort((a, b) => a.beat - b.beat) })
  switch (contrastType(phrase)) {
    case 'late': {
      const snare = hits.some((h) => h.note === 55)
      return sort(
        hits.map((h, i) => ((snare ? h.note === 55 : i % 2 === 1 || hits.length === 1) ? fit(h, 0.23) : h)),
      )
    }
    case 'retrigger':
      return sort(
        hits.flatMap((h) =>
          !h.swap
            ? [h]
            : [
                { ...h, swap: undefined, length: h.length * 0.38 },
                {
                  ...h,
                  swap: undefined,
                  finger: h.swap,
                  beat: h.beat + h.length * 0.54,
                  length: h.length * 0.46,
                },
              ],
        ),
      )
    case 'stagger':
      return sort(
        hits.map((h) => {
          const group = hits.filter((n) => n.beat === h.beat).sort((a, b) => a.note - b.note)
          const index = group.indexOf(h)
          const shifted = fit(h, index * Math.min(0.115, (h.length * 0.62) / group.length))
          return { ...shifted, length: h.length - (shifted.beat - h.beat) }
        }),
      )
    case 'reach':
      return { ...phrase, hits: hits.map((h) => ({ ...h, length: Math.min(0.23, h.length), finger: 2 })) }
  }
}
export const phraseFromTake = (
  take: {
    bpm: number
    kind: 'synth' | 'drum'
    downbeat?: number
    latencyMs?: number
    notes: {
      note: number
      time: number
      length: number
      velocity: number
      heldAtStart?: boolean
      origin?: string
    }[]
  },
  limit = 16,
): Phrase => {
  // The dry recording starts just before the downbeat. Use the same time
  // origin as the player's counted take and keep deliberate rests.
  const unit = take.bpm / 60
  const hits = take.notes
    .flatMap((n) => {
      if (n.heldAtStart || n.note < LOW || n.note > LOW + 23) return []
      const offset = n.origin === 'seq' ? 0 : (take.latencyMs ?? 0) / 1000
      const seconds = n.time - (take.downbeat ?? 0) - offset
      const beat = Math.max(0, seconds) * unit
      if (seconds < -0.12 || beat >= limit) return []
      return [
        {
          note: n.note,
          beat,
          length: Math.min(limit - beat, clamp(n.length * unit, 0.08, 4)),
          velocity: n.velocity,
        },
      ]
    })
    .sort((a, b) => a.beat - b.beat)
  return {
    kind: take.kind,
    hits,
    beats: Math.max(4, Math.ceil(Math.max(0, ...hits.map((h) => h.beat + 0.001)) / 4) * 4),
  }
}
