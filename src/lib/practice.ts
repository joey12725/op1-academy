import { pulseGrid } from './meter'
import { type Phrase } from './music'

export type Hints = 'full' | 'one' | 'ear'
export function prompts(hidden: boolean, first: boolean, fade: boolean, pass: number): Hints {
  if (hidden || (fade && pass >= 3)) return 'ear'
  if (first || (fade && pass === 2)) return 'one'
  return 'full'
}
export function firstInBar(phrase: Phrase) {
  const { bar: size } = pulseGrid(phrase.meter)
  const first = new Map<number, number>()
  for (const h of phrase.hits) {
    const bar = Math.floor(h.beat / size)
    first.set(bar, Math.min(first.get(bar) ?? Infinity, h.beat))
  }
  return { ...phrase, hits: phrase.hits.filter((h) => h.beat === first.get(Math.floor(h.beat / size))) }
}
// A player can anticipate the first note of the next loop before the playhead wraps.
// Keep it with that loop, unless the current bar has a closer matching pickup.
export function forNextPass(phrase: Phrase, note: number, at: number, bpm: number) {
  const ms = 60000 / bpm
  const next = phrase.beats * ms
  if (at < next - Math.min(220, ms * 0.48)) return false
  if (at >= next) return true
  let first = Infinity,
    last = -Infinity
  for (const h of phrase.hits)
    if (h.note === note) {
      first = Math.min(first, h.beat * ms)
      last = Math.max(last, h.beat * ms)
    }
  return Math.abs(next + first - at) < Math.abs(at - last)
}
// Looping a transition is a drill. Count the learner back in instead of
// teaching the backwards jump as a second transition. The reset is outside
// the scored phrase and there is no count at the very end.
export function passClock(beat: number, beats: number, rest: number, passes: number) {
  const stride = beats + rest
  const pass = Math.max(0, Math.floor((beat + rest) / stride))
  return { pass, position: beat - pass * stride, finished: beat >= passes * stride - rest }
}
