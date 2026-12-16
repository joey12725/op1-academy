import { match, median } from './scoring'
import { clamp } from './music'
export type TimingGuide = { beats: number[]; ghost: boolean; bar?: number; zero: number; bpm: number }
export type PulseTiming = {
  count: number
  spread: number
  drift: number
  returnShift?: number
  deviation: (number | null)[]
}

export function returnAfterSilence(beats: number[], offsets: (number | null)[], bar = 4) {
  const before = offsets.flatMap((x, i) => (x !== null && beats[i] >= bar && beats[i] < 2 * bar ? [x] : []))
  const after = offsets.flatMap((x, i) =>
    x !== null && beats[i] >= 3 * bar && beats[i] < 3.5 * bar ? [x] : [],
  )
  return before.length >= 2 && after.length ? Math.round(median(after) - median(before)) : undefined
}

/** Acoustic attacks are uncertain, particularly through a room mic. Align relative spacing
 * only. This never assigns pitches, grants skill credit or changes the MIDI calibration. */
export function estimatePulse(g: TimingGuide, onsetMs: number[]): PulseTiming | undefined {
  const beats = [...new Set(g.beats)].sort((a, b) => a - b)
  const targets = beats.map((beat) => 1000 * g.zero + (beat * 60000) / g.bpm)
  if (
    targets.length < 3 ||
    onsetMs.length < 3 ||
    onsetMs.length > targets.length * 1.65 ||
    targets.length > 128
  )
    return
  const minGap = Math.min(...targets.slice(1).map((v, i) => v - targets[i]))
  if (minGap < 116) return
  const radius = clamp(minGap * 0.42, 52, 185)
  // A USB input, room mic and browser can each add a constant delay. Choose a
  // single offset for the entire pass without bending individual beats to fit.
  const possible = Math.min(160, minGap * 0.43)
  let best = Infinity,
    chosen: [number, number][] = []
  for (let offset = -possible; offset <= possible; offset += 10) {
    const pairs = match(
      targets.map((x) => x + offset),
      onsetMs,
      radius,
    )
    const cost =
      pairs.reduce((v, [i, j]) => v + Math.abs(onsetMs[j] - targets[i] - offset), 0.14 * Math.abs(offset)) +
      (targets.length - pairs.length) * radius * 1.38
    if (cost < best) {
      best = cost
      chosen = pairs
    }
  }
  if (
    chosen.length < Math.max(3, Math.ceil(0.65 * targets.length)) ||
    chosen.length < onsetMs.length * 0.65
  )
    return
  const off: (number | null)[] = targets.map(() => null)
  for (const [i, j] of chosen) off[i] = onsetMs[j] - targets[i]
  const found = off.filter((n): n is number => n !== null),
    center = median(found),
    half = Math.floor(found.length / 2)
  const spread = median(found.map((n) => Math.abs(n - center)))
  if (spread > radius * 0.72) return
  const deviation = off.map((n) => (n === null ? null : Math.round(n - center)))
  return {
    count: found.length,
    spread: Math.round(spread),
    drift: Math.round(median(found.slice(-half)) - median(found.slice(0, half))),
    deviation,
    returnShift: g.ghost ? returnAfterSilence(beats, deviation, g.bar) : undefined,
  }
}
export function pulseAdvice(t: PulseTiming) {
  if (t.returnShift !== undefined && Math.abs(t.returnShift) > 55)
    return (
      'After the quiet bar the beat came back about ' +
      Math.abs(t.returnShift) +
      ' ms ' +
      (t.returnShift < 0 ? 'earlier' : 'later') +
      ' than before. Try whispering the count through the silence.'
    )
  if (t.count >= 4 && Math.abs(t.drift) > 65)
    return (
      'The second half moved ' +
      (t.drift < 0 ? 'ahead' : 'back') +
      ' by about ' +
      Math.abs(t.drift) +
      ' ms. Try tapping your foot while you play just the main beats.'
    )
  if (t.spread > 40)
    return 'Some gaps are wider than others. Try half as many hits and listen to the spaces.'
  return t.returnShift !== undefined
    ? 'You met the returning beat within about ' +
        Math.max(10, Math.ceil(Math.abs(t.returnShift) / 10) * 10) +
        ' ms of your earlier pulse. Try one more quiet bar.'
    : 'The recorded attacks are evenly spaced against the guide. Try the rhythm with a different sound.'
}
