import { playScreenDeck } from './screenDeck'
import { hasDeckAudio, screenScore } from '../instrument/screenScore'
import { screenMovie, type Movie } from '../instrument/movie'
import type { Patch } from '../instrument/patches'
import { engine } from './engine'
import { sound, gain, type Sound } from './sound'
import { effect } from './effects'
import { modulationState, soundingPatch } from './targets'
import { practiceInput } from '../instrument/followLfo'
import { exampleRate, exampleSignal } from './crate'
import { mod, keyIndex } from '../lib/music'

export type ScreenPlayback = {
  levels?: () => import('./dynamics').OutputLevels | undefined
  stop: () => void
  position: () => number
  // Same scene and beat grid, one control changed. Keep the running audio clock.
  adjust?: (next: Movie, bypass?: boolean) => void
}

// The monitor bus is downstream of the recorder. A loop never goes to
// virtual tape, MIDI, the student's selected patch or a take's audio.
export function playScreen(
  movie: Movie,
  speed: number,
  fraction: number,
  once = false,
): ScreenPlayback | undefined {
  if (hasDeckAudio(movie))
    return playScreenDeck(movie, engine.start(), engine.listeningBus, speed, fraction)
  let score = screenScore(movie)
  if (!score.length) return
  const c = engine.start()
  const safe = c.createDynamicsCompressor()
  safe.threshold.value = -13
  safe.ratio.value = 8
  safe.connect(engine.listeningBus)
  const bus = gain(c, safe, 0.55)
  const effects = new Map<string, ReturnType<typeof effect>>()
  // Re-sample the demonstrated control on the audio clock. Give it a
  // private clock so the lookahead cannot move the player's OLED.
  let sweep = movie.targets && movie.request ? screenMovie(movie.request, movie.startingPatch) : undefined
  const modulator = modulationState()
  modulator.tempo = movie.request?.bpm ?? 88
  let previousFx = ''
  let active: { voice: Sound; patch: Patch }[] = []
  let buffer = movie.sampleAudio
  if (
    !buffer &&
    (movie.startingPatch?.engine === 'Sampler' ||
      movie.title === 'Drum' ||
      movie.title === 'Sampler' ||
      ['Drum', 'Sampler'].includes(movie.request?.engine ?? ''))
  ) {
    const signal = exampleSignal()
    buffer = c.createBuffer(1, signal.length, exampleRate)
    buffer.getChannelData(0).set(signal)
  }
  // The GPU may have to compile both hands and upload their skeletons on
  // opening. Queue the first bar on the audio thread before that can
  // interrupt the main thread. The small, editable OLED loop stays live.
  const lookahead = !once ? 0.105 : movie.performance ? 1.25 : 0.47
  const from = c.currentTime + (once ? 0.05 : 0.025)
  const offset = fraction * movie.duration
  modulator.rate = speed
  modulator.timeline = (t) => mod(offset + Math.max(0, t - from) * speed + 1e-8, movie.duration)
  const position = () =>
    once
      ? Math.min(1, (offset + Math.max(0, c.currentTime - from) * speed) / movie.duration)
      : modulator.timeline(c.currentTime) / movie.duration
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
    active = active.filter((item) => item.voice.ends > now)
    if (sweep) {
      const t = position() * sweep.duration
      const { patch, dbox, current: key } = sweep.sample(t).state
      if (patch.modOn) practiceInput(modulator, patch, t)
      const fx = soundingPatch(patch, modulator, t, t - mod(t + 1e-7, 1.6), key, 0.74).fx
      if (patch.fxOn && previousFx !== fx.join()) {
        const unit = effects.get(patch.effect)
        if (unit) {
          unit.change(fx)
          previousFx = fx.join()
        }
      }
      for (const current of active) {
        if (current.voice.at > now) continue
        // Keep each voice's attack and gate. Only move timbre, FX or LFO.
        const target = current.patch
        target.params = patch.params
        target.alt = patch.alt
        target.mod = patch.mod
        target.extraCC = patch.extraCC
        target.shape = patch.shape
        target.flipBend = patch.flipBend
        if (target.engine === 'D-Box' && target.box) target.box[keyIndex(current.voice.note)] = dbox
        current.voice.update(target)
      }
    }
    for (;;) {
      if (once && lap) return
      const hit = score[index]
      const when = from + (lap * movie.duration + hit.at - offset) / speed
      if (when > now + (once && movie.performance && elapsed - offset < 0.12 ? 3.25 : lookahead)) return
      const tied =
        hit.legato &&
        active.findLast(({ voice }) => voice.note === hit.fromNote && voice.ends > when && voice.at < when)
      if (tied && hit.fromNote !== undefined && when >= now - 0.032) {
        tied.voice.slide((hit.note - hit.fromNote) * 100, Math.max(when, now), hit.patch.glide * 0.006)
      } else if (when >= now - 0.032) {
        const p = sweep ? structuredClone(hit.patch) : hit.patch
        const unitId = movie.performance ? [hit.track ?? 'live', p.effect, ...p.fx].join('.') : p.effect
        if (p.fxOn && !effects.has(unitId)) effects.set(unitId, effect(c, bus, p.effect, p.fx))
        if (active.length > 36 && !once) active.shift()?.voice.stop(now, true)
        // Do not steal an already sounding note for a future attack.
        if (once && active.length > 144) active.shift()?.voice.stop(when, true)
        const at = Math.max(now, when)
        const voice = sound(
          c,
          p.fxOn ? effects.get(unitId)!.input : bus,
          p,
          hit.note,
          hit.strength,
          at,
          hit.buffer ?? buffer,
          hit.fromNote,
          modulator,
        )
        if (hit.glide?.length) voice.glide(hit.glide, hit.gate / speed / hit.glide.length)
        voice.stop(at + hit.gate / speed)
        active.push({ voice, patch: p })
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
    for (const { voice } of active) voice.stop(c.currentTime, true)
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
  const adjust = (next: Movie) => {
    if (
      ended ||
      !sweep ||
      !next.targets ||
      !next.request ||
      next.title !== movie.title ||
      next.duration !== movie.duration
    )
      return
    const notes = screenScore(next)
    if (notes.length !== score.length || notes.some((v, i) => v.at !== score[i].at)) return
    score = notes
    sweep = screenMovie(next.request, next.startingPatch)
  }
  return { position, stop, adjust }
}
