import { pulseGrid } from '../lib/meter'
import { type Phrase } from '../lib/music'
import { median, type Score } from '../lib/scoring'
import type { StudyWork, LessonSource } from './types'
export function sectionNames(s: LessonSource) {
  const name = (start: number, length: number) =>
    length === 1 ? String(start) : start + '–' + (start + length - 1)
  if (!s.bar || !s.bars) return ''
  if (!s.join) return (s.bars === 1 ? 'Bar ' : 'Bars ') + name(s.bar, s.bars)
  return 'Bars ' + name(s.bar, s.join.barsA) + ' → ' + name(s.join.barB, s.bars - s.join.barsA)
}

export type PracticeSection = number | 'A' | 'B' | 'join'
export function sectionPlan(s?: StudyWork) {
  const join = s?.source.join
  if (!s || !join || !s.source.bars || join.barsA >= s.source.bars) return
  const { bar } = pulseGrid(s.target.meter)
  const beats = s.target.beats
  if (Math.abs(s.source.bars * bar - beats) > 1e-5) return
  const split = bar * join.barsA
  const a = s.target.hits.filter((h) => h.beat < split)
  const b = s.target.hits.filter((h) => h.beat >= split)
  if (!b.length) return
  // If either side opens or closes with a whole rest, keep counting.
  // Extend the join to the nearest entry so there is a note to land on.
  const from = Math.min(split - bar, Math.floor((a.at(-1)?.beat ?? split - bar) / bar) * bar)
  const to = Math.min(beats, Math.max(split + bar, (Math.floor(b[0].beat / bar) + 1) * bar))
  return { split, bar, beats, repeated: join.repeated, hasA: a.length > 0, from, to }
}
export type SectionPlan = NonNullable<ReturnType<typeof sectionPlan>>
export function sectionRange(which: PracticeSection, bar: number, p?: SectionPlan) {
  if (typeof which === 'number') return { from: which, beats: bar }
  if (!p) return { from: -1, beats: bar }
  if (which === 'A' && p.hasA) return { from: 0, beats: p.split }
  if (which === 'B') return { from: p.split, beats: p.beats - p.split }
  return { from: p.from, beats: p.to - p.from }
}
export function phraseWindow(base: Phrase, from: number, beats: number): Phrase {
  if (from < 0) return base
  return {
    ...base,
    beats,
    hits: base.hits
      .filter((h) => h.beat >= from && h.beat < from + beats)
      .map((h) => ({ ...h, beat: h.beat - from, length: Math.min(h.length, from + beats - h.beat) })),
  }
}

export function performanceBars(p: SectionPlan, bpm: number) {
  const pass = Math.round(p.beats / p.bar)
  const max = Math.min(32, Math.floor((116 * bpm) / (60 * p.bar)))
  return pass * Math.max(1, Math.floor(Math.min(16, max) / pass))
}

// Compare the nearest two attacks on either side. Group simultaneous
// pitches, so one chord doesn't count as six separate timing decisions.
export function transitionTip(phrase: Phrase, split: number, score: Score) {
  if (!score.matched || split <= 0 || split >= phrase.beats) return
  const groups = Array.from(new Set(phrase.hits.map((h) => h.beat)))
  const before = groups.filter((n) => n < split).slice(-2),
    after = groups.filter((n) => n >= split).slice(0, 2)
  if (!before.length || !after.length) return
  const timing = (beat: number) => {
    const errors = score.marks.flatMap((m) =>
      phrase.hits[m.index]?.beat === beat && m.error !== undefined ? [m.error] : [],
    )
    return errors.length ? [median(errors)] : []
  }
  const arrived = timing(after[0])
  if (!arrived.length)
    return 'The first note of B was missing. Try the join again, playing only the last note of A and the first of B.'
  const a = before.flatMap(timing),
    b = after.flatMap(timing)
  if (!a.length) return
  const delta = median(b) - median(a)
  if (Math.abs(delta) > score.window)
    return (
      'At the change, your timing moved ' +
      Math.round(Math.abs(delta)) +
      ' ms ' +
      (delta > 0 ? 'later' : 'earlier') +
      '. Count out loud through the join and try again.'
    )
  if (!score.extra && after.every((t) => timing(t).length) && Math.abs(arrived[0]) <= score.window)
    return 'You kept the pulse into B. Now play A into B once, all the way to the end.'
  return
}
