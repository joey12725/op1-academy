import { playScreenDeck } from './screenDeck'
import { hasDeckAudio, screenScore } from '../instrument/screenScore'
import type { Movie } from '../instrument/movie'
import type { Patch } from '../instrument/patches'
import { engine } from './engine'
import { sound, gain, type Sound } from './sound'
import { effect } from './effects'
import { modulationState } from './modulation'
import { exampleRate, exampleSignal } from './crate'
import { mod } from '../lib/music'

export type ScreenPlayback = { stop: () => void; position: () => number }

// The monitor bus is downstream of the recorder. A loop never goes to
// virtual tape, MIDI, the student's selected patch or a take's audio.
export function playScreen(movie: Movie, speed: number, fraction: number): ScreenPlayback | undefined {
  if (hasDeckAudio(movie))
    return playScreenDeck(movie, engine.start(), engine.listeningBus, speed, fraction)
  const score = screenScore(movie)
  if (!score.length) return
  const c = engine.start()
  const safe = c.createDynamicsCompressor()
  safe.threshold.value = -13
  safe.ratio.value = 8
  safe.connect(engine.listeningBus)
  const bus = gain(c, safe, 0.55)
  const effects = new Map<Patch, ReturnType<typeof effect>>()
  const modulator = modulationState()
  let active: Sound[] = []
  let buffer: AudioBuffer | undefined
  if (movie.title === 'Drum' || movie.title === 'Sampler') {
    const signal = exampleSignal()
    buffer = c.createBuffer(1, signal.length, exampleRate)
    buffer.getChannelData(0).set(signal)
  }
  const from = c.currentTime + 0.025
  const offset = fraction * movie.duration
  const position = () =>
    mod(offset + Math.max(0, c.currentTime - from) * speed, movie.duration) / movie.duration
  let lap = 0,
    index = score.findIndex((hit) => hit.at >= offset - 0.00001)
  if (index === -1) {
    index = 0
    lap++
  }
  let ended = false
  const schedule = () => {
    const now = c.currentTime
    if (ended || c.state === 'closed') return
    // Skip missed beats after OS suspension or an overloaded tab.
    const elapsed = (now - from) * speed + offset
    if (elapsed > (lap + 1) * movie.duration) {
      lap = Math.floor(elapsed / movie.duration)
      index = 0
    }
    active = active.filter((voice) => voice.ends > now)
    for (;;) {
      const hit = score[index]
      const when = from + (lap * movie.duration + hit.at - offset) / speed
      if (when > now + 0.105) return
      if (when >= now - 0.032) {
        const p = hit.patch
        if (p.fxOn && !effects.has(p)) effects.set(p, effect(c, bus, p.effect, p.fx))
        if (active.length > 36) active.shift()?.stop(now, true)
        const at = Math.max(now, when)
        const voice = sound(
          c,
          effects.get(p)?.input ?? bus,
          p,
          hit.note,
          hit.strength,
          at,
          buffer,
          undefined,
          modulator,
        )
        if (hit.glide?.length) voice.glide(hit.glide, hit.gate / speed / hit.glide.length)
        voice.stop(at + hit.gate / speed)
        active.push(voice)
      }
      index++
      if (index === score.length) {
        index = 0
        lap++
      }
    }
  }
  const stop = () => {
    if (ended) return
    ended = true
    clearInterval(timer)
    bus.gain.setTargetAtTime(0, c.currentTime, 0.004)
    for (const v of active) v.stop(c.currentTime, true)
    setTimeout(() => {
      effects.forEach((e) => e.dispose())
      bus.disconnect()
      safe.disconnect()
    }, 40)
  }
  const timer = setInterval(schedule, 24)
  try {
    schedule()
  } catch (e) {
    stop()
    throw e
  }
  return { position, stop }
}
