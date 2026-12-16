import type { PersonalStudy } from './types'
import type { TakeMeta } from '../lib/progress'
import { activeLevel, renderRate, type Stem } from '../audio/arrange'

// An isolated performance must contain a complete pass, starting on a
// known downbeat. Don't double the song by layering it on a combined mix.
export function fullPasses(s: PersonalStudy, t: TakeMeta) {
  if (
    t.performance ||
    t.lesson !== s.id ||
    t.includesBacking ||
    t.downbeat === undefined ||
    t.band?.song?.offset ||
    t.band?.chordOffset ||
    !t.bpm
  )
    return 0
  if (!['Free take', 'Cues', 'By ear'].includes(t.guide)) return 0
  const seconds = (60 * s.target.beats) / t.bpm
  // Transport callbacks land on an animation frame, a little either side
  // of the bar line. Tolerate that once, never once for each pass.
  return Math.max(0, Math.floor((t.seconds - t.downbeat + 0.09) / seconds))
}
export function onePass(s: PersonalStudy, t: TakeMeta) {
  return fullPasses(s, t) > 0
}
export function recordedPass(
  s: PersonalStudy,
  t: TakeMeta,
  audio: Pick<Stem, 'mono' | 'rate'>,
  pass = 0,
): Stem {
  if (!Number.isInteger(pass) || pass < 0 || pass >= fullPasses(s, t))
    throw Error('Choose a complete pass with the backing left out.')
  const seconds = (60 * s.target.beats) / t.bpm
  return recordingLayer(audio, t.downbeat! + pass * seconds, seconds, 'You')
}

export function recordingLayer(
  audio: Pick<Stem, 'rate' | 'mono'>,
  offset: number,
  seconds: number,
  name: string,
): Stem {
  const count = Math.ceil(seconds * renderRate)
  const start = offset * audio.rate
  if (audio.mono.length < start + (seconds - 0.12) * audio.rate)
    throw Error('This take ends too soon. Record through the last bar.')
  const mono = new Float32Array(count)
  const fade = Math.round(renderRate * 0.003)
  for (let i = 0; i < count; i++) {
    const index = start + (i * audio.rate) / renderRate
    if (index < 0 || index >= audio.mono.length) continue
    const lo = Math.floor(index)
    const frac = index - lo
    mono[i] =
      (audio.mono[lo] * (1 - frac) + (audio.mono[lo + 1] ?? 0) * frac) *
      Math.min(1, i / fade, (count - 1 - i) / fade)
  }
  if (activeLevel(mono) < 0.001) throw Error('That pass is silent. Check the input or try another take.')
  return { mono, rate: renderRate, name }
}
// Preserve dynamics inside the phrase. Put the artist's part above the
// remaining tracks and use one peak limit across *all* combinations of mutes.
export function balanceStems(stems: Stem[]) {
  if (stems.length < 2) return stems
  const amounts = stems.map(({ mono, rate }, i) =>
    Math.min(
      3,
      (i === 0 ? 0.112 : 0.079 / Math.sqrt(stems.length - 1)) / Math.max(0.001, activeLevel(mono, rate)),
    ),
  )
  let peak = 0.92
  for (let i = 0; i < stems[0].mono.length; i++) {
    let sum = 0
    for (let n = 0; n < stems.length; n++) sum += Math.abs(stems[n].mono[i] ?? 0) * amounts[n]
    peak = Math.max(sum, peak)
  }
  return stems.map((stem, i) => ({ ...stem, gain: (amounts[i] * 0.92) / peak }))
}
