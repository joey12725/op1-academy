import type { HardwareDemo, HardwareScene } from '../instrument/hardwareDemo'
import { screenScore, canHear, hasDeckAudio } from '../instrument/screenScore'
import type { Movie } from '../instrument/movie'
import { playScreen, type ScreenPlayback } from './screenPlayer'
import { engine } from './engine'
import { clamp } from '../lib/music'

// Sequence entry, backing from earlier takes and recording share one audio
// queue. Rendering a frame (or missing one) must never trigger a note.
const scores = new WeakMap<HardwareDemo, import('../instrument/screenScore').ScreenNote[]>()
export function showScore(demo: HardwareDemo) {
  const cached = scores.get(demo)
  if (cached) return cached
  const score = [...demo.backing]
  for (const { movie, from } of demo.scenes) {
    if (movie.targets || hasDeckAudio(movie) || !canHear(movie)) continue
    for (const hit of screenScore(movie))
      score.push({ ...hit, at: from + hit.at, buffer: hit.buffer ?? movie.sampleAudio })
  }
  score.sort((a, b) => a.at - b.at)
  scores.set(demo, score)
  return score
}
export function startShow(demo: HardwareDemo, at: number, speed: number, audible: boolean) {
  const { duration } = demo
  if (!audible) {
    const began = performance.now()
    return { time: () => clamp(at + (performance.now() - began) * speed * 0.001, 0, duration), stop() {} }
  }
  const ctx = engine.start()
  const whole: Movie = {
    duration,
    title: 'Hands',
    setup: '',
    sample: (t) => {
      const a = demo.at(t)
      return a.movie.sample(a.time)
    },
    performance: showScore(demo),
  }
  let detail: ScreenPlayback | undefined
  let active: HardwareScene | undefined
  const clock = playScreen(whole, speed, at / duration, true)
  const start = ctx.currentTime
  function time() {
    const t = clock
      ? clock.position() * duration
      : clamp(at + (ctx.currentTime - start) * speed, 0, duration)
    const { cue, movie, time } = demo.at(t)
    if (active !== cue.scene) {
      detail?.stop()
      detail = undefined
      active = cue.scene
      // The control scene already knows how to modulate a sustained voice
      // and how to move a Tape head. It never starts a second music queue.
      if ((movie.targets || hasDeckAudio(movie)) && canHear(movie))
        detail = playScreen(movie, speed, time / movie.duration, true)
    }
    return t
  }
  return {
    time,
    stop() {
      clock?.stop()
      detail?.stop()
    },
  }
}
