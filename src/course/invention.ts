import type { Lesson } from './course'
import { type Hit, type Phrase } from '../lib/music'

export const firstRhythm = [60, 0, 60, 60, 0, 0, 60, 0]
export const melodyNotes = [60, 62, 64]
export function tapRhythm(beats: number[]) {
  const pattern = Array<number>(8).fill(0)
  for (const beat of beats) {
    if (beat < -0.2 || beat >= 4) continue
    pattern[Math.min(7, Math.max(0, Math.round(2 * beat)))] = 60
  }
  return pattern
}
export function writePitch(pattern: number[], i: number, stage: number) {
  return pattern.map((n, k) =>
    k !== i ? n : stage === 0 ? (n ? 0 : 60) : n ? melodyNotes[(melodyNotes.indexOf(n) + 1) % 3] : 0,
  )
}
export function melody(pattern: number[], ending?: number): Phrase {
  const hits: Hit[] = []
  const end = pattern.findLastIndex((n) => n > 0)
  pattern.forEach((n, i) => {
    if (!n) return
    const note = ending && i === end ? ending : n
    hits.push({ beat: i / 2, note, length: 0.42, hand: 'R', finger: melodyNotes.indexOf(note) + 1 })
  })
  return { hits, beats: 4, kind: 'synth' }
}
export function twoEndings(pattern: number[], last: number) {
  const question = melody(pattern, last === 60 ? 62 : 60),
    answer = melody(pattern, last)
  return {
    ...question,
    beats: 8,
    hits: [...question.hits, ...answer.hits.map((n) => ({ ...n, beat: n.beat + 4 }))],
  }
}
export function rhythmFromLine(phrase: Phrase) {
  const first = Math.floor((phrase.hits[0]?.beat ?? 0) / 4) * 4
  return tapRhythm(phrase.hits.map((h) => h.beat - first))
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
export function firstOccupiedBar(phrase: Phrase): Phrase | undefined {
  if (!phrase.hits.length) return
  const start = Math.floor(phrase.hits[0].beat / 4) * 4
  const hits = phrase.hits
    .filter((h) => h.beat >= start && h.beat < start + 4)
    .map((h) => ({ ...h, beat: h.beat - start, length: Math.min(h.length, start + 4 - h.beat) }))
  return { kind: phrase.kind, beats: 4, hits }
}
