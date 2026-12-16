import type { Lesson } from './course'
import { type Hit, type Phrase } from '../lib/music'

export const firstRhythm = [60, 0, 60, 60, 0, 0, 60, 0]
export const melodyNotes = [60, 62, 64]
export function tapRhythm(beats: number[], first = 60) {
  const pattern = Array<number>(8).fill(0)
  for (const beat of beats) {
    if (beat < -0.2 || beat >= 4) continue
    pattern[Math.min(7, Math.max(0, Math.round(2 * beat)))] = first
  }
  return pattern
}
export function writePitch(pattern: number[], i: number, stage: number, keys = melodyNotes) {
  return pattern.map((n, k) =>
    k !== i ? n : stage === 0 ? (n ? 0 : keys[0]) : n ? keys[(keys.indexOf(n) + 1) % keys.length] : 0,
  )
}
export function melody(pattern: number[], ending?: number): Phrase {
  const hits: Hit[] = []
  const end = pattern.findLastIndex((n) => n > 0)
  pattern.forEach((n, i) => {
    if (!n) return
    const note = ending !== undefined && i === end ? ending : n
    if (note) hits.push({ beat: i / 2, note, length: 0.42 })
  })
  return { hits, beats: 4, kind: 'synth' }
}
export function twoEndings(pattern: number[], last: number, first = last === 60 ? 62 : 60) {
  const question = melody(pattern, first),
    answer = melody(pattern, last)
  return {
    ...question,
    beats: 8,
    hits: [...question.hits, ...answer.hits.map((n) => ({ ...n, beat: n.beat + 4 }))],
  }
}
export function rhythmFromLine(phrase: Phrase, root = 60) {
  const first = Math.floor((phrase.hits[0]?.beat ?? 0) / 4) * 4
  return tapRhythm(
    phrase.hits.map((h) => h.beat - first),
    root,
  )
}

export function ideaKeys(id: string) {
  if (id === 'p4-3') return [60, 64, 67, 62]
  if (id === 'p4-5') return [60, 62, 64, 67, 69]
  if (id === 'p4-6') return [60, 64, 67, 63]
  if (id === 'p4-4') return [55, 57, 59]
  return melodyNotes
}
export function savedIdea(raw: unknown, keys: number[]) {
  const fallback = {
    cells: firstRhythm.map((n) => (n ? keys[0] : 0)),
    stage: 0,
    ending: undefined as number | undefined,
    heard: [] as number[],
  }
  if (!raw || typeof raw !== 'object') return fallback
  const { cells, stage, ending, heard } = raw as typeof fallback
  const allowed = (n: number) => n === 0 || keys.includes(n)
  if (
    !Array.isArray(cells) ||
    cells.length !== 8 ||
    !cells.every(allowed) ||
    !Array.isArray(heard) ||
    heard.length > keys.length + 1 ||
    !heard.every(allowed) ||
    ![0, 1, 2, 3].includes(stage) ||
    (ending !== undefined && !allowed(ending))
  )
    return fallback
  return { cells, stage, ending, heard }
}
export function exampleSteps(lesson: Lesson) {
  const division =
    lesson.recipe === 'pattern' ? 4 : lesson.recipe === 'endless' ? (lesson.id === 'p3-3' ? 2 : 1) : 0
  if (!division || lesson.phrase.beats * division > 16) return
  const steps = Array.from({ length: lesson.phrase.beats * division }, () => [] as number[])
  for (const h of lesson.phrase.hits) steps[Math.round(h.beat * division)]?.push(h.note)
  return { steps, division }
}
export function echoPhrase(kind: Phrase['kind'], random = Math.random): Phrase {
  const pick = <T>(a: T[]) => a[Math.floor(random() * a.length)]
  if (kind === 'synth') {
    const timing = pick([
      [0, 1, 2],
      [0, 1, 2, 3],
      [0, 0.5, 2, 3],
      [0, 1.5, 2],
      [0, 1, 1.5, 3],
      [0, 1, 2.5, 3],
    ])
    const tones = [60, 62, 64, 67]
    const start = pick(tones)
    const second = pick(tones.filter((v) => v !== start))
    const last = pick([start, 60, 62, 64])
    const hits = timing.map((beat, i): Hit => {
      const note = i === 0 ? start : i === 1 ? second : i === timing.length - 1 ? last : pick(tones)
      return {
        note,
        beat,
        length: Math.min(0.76, (timing[i + 1] ?? 4) - beat - 0.08),
        hand: 'R',
        finger: [1, 2, 3, 5][tones.indexOf(note)],
      }
    })
    return { beats: 4, hits, kind }
  }
  const sounds = [53, 0, 55, 0, 53, 0, 55, 0]
  sounds[pick([1, 3, 5])] = pick([53, 61])
  sounds[4] = pick([53, 53, 0])
  sounds[7] = pick([0, 61, 53])
  return {
    beats: 4,
    kind,
    hits: sounds.flatMap((note, i): Hit[] =>
      note
        ? [{ note, beat: i / 2, length: 0.22, hand: note === 53 ? 'L' : 'R', finger: note === 61 ? 3 : 2 }]
        : [],
    ),
  }
}
// Timing and pitch memory are independent. A single-line echo can have
// every pitch in the right order while the player is still finding the beat.
export function echoedPitches(phrase: Phrase, played: { note: number }[]) {
  if (
    !played.length ||
    phrase.kind !== 'synth' ||
    phrase.hits.some((h, i, a) => i > 0 && h.beat === a[i - 1].beat)
  )
    return
  return phrase.hits.length === played.length && phrase.hits.every((h, i) => played[i].note === h.note)
}
export function firstOccupiedBar(phrase: Phrase): Phrase | undefined {
  if (!phrase.hits.length) return
  const start = Math.floor(phrase.hits[0].beat / 4) * 4
  const hits = phrase.hits
    .filter((h) => h.beat >= start && h.beat < start + 4)
    .map((h) => ({ ...h, beat: h.beat - start, length: Math.min(h.length, start + 4 - h.beat) }))
  return { kind: phrase.kind, beats: 4, hits }
}
// Bring a real bar into the eight places in Endless, with one pitch per
// half-beat. Give the nearest attack priority, even in an accidental chord.
export function hookGrid(phrase: Phrase, keys: number[]) {
  if (phrase.kind !== 'synth' || !phrase.hits.length) return
  const bar = Math.floor(phrase.hits[0].beat / 4)
  const cells = Array<number>(8).fill(0),
    distance = Array<number>(8).fill(Infinity)
  let input = 0
  for (const hit of phrase.hits) {
    const beat = hit.beat - bar * 4
    if (beat < 0 || beat >= 4) continue
    input++
    const key = keys.find((n) => (n - hit.note) % 12 === 0)
    if (!key) continue
    const index = Math.min(7, Math.round(beat * 2)),
      error = Math.abs(beat - index / 2)
    if (error < distance[index]) {
      cells[index] = key
      distance[index] = error
    }
  }
  const count = cells.filter(Boolean).length
  if (!count) return
  return { cells, bar: bar + 1, omitted: input - count }
}
