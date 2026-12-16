import type { Movie, ScreenSpec } from './movie'
import { isSampler } from './dialLimits'

// Deliberately outside the wire format and persistence. Only an explicit
// choice can associate a local buffer with one particular copy of a step.
// An incoming example can never use an ID to look up a recording.
const sounds = new WeakMap<ScreenSpec, AudioBuffer>()
export const localSound = (spec?: ScreenSpec) => (spec ? sounds.get(spec) : undefined)
export function rememberSound(target: ScreenSpec, buf?: AudioBuffer) {
  if (
    buf &&
    isSampler(target) &&
    buf.duration > 0 &&
    buf.duration <= (target.screen === 'Drum' ? 12 : 6) + 0.0001
  )
    sounds.set(target, buf)
  return target
}
export function withLocalSound(movie: Movie, buf?: AudioBuffer): Movie {
  if (!buf || !movie.request || !isSampler(movie.request)) return movie
  return {
    ...movie,
    sampleAudio: buf,
    sample(t, rate) {
      const frame = movie.sample(t, rate)
      return { ...frame, state: { ...frame.state, sampleAudio: buf } }
    },
  }
}
