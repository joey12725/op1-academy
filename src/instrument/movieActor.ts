import type { SceneState } from './model'
import type { Movie } from './movie'
import { LOW, mod, clamp, whites, colorFor } from '../lib/music'
import { currentNames } from './noteNames'
import { demonstrate } from './demonstration'
import { recipes } from '../course/recipes'
import { movieHands } from './movieContacts'

/** Draw from the action timeline. Scrubbing only queries the isolated
 * example and its gestures. It never invokes live button handlers. */
export function movieActor(
  movie: Movie,
  seconds: number,
  hands: boolean,
  notes: boolean,
  audioRate?: number,
): SceneState {
  const { contacts, plan } = movieHands(movie)
  const frame = movie.sample(seconds, audioRate)
  const m = frame.state
  const pose: SceneState = {
    preview: m,
    fixedFrame: hands,
    screenTime: seconds * 1000,
    gestures: hands ? plan.at(seconds) : [],
    lit: [],
    pressed: new Set(),
    marks: new Map(),
    pitch: 0.25,
    yaw: 0,
    zoom: 1,
  }
  const demo =
    frame.gesture ??
    (movie.step !== undefined && movie.guide
      ? demonstrate(recipes[movie.guide].moves[movie.step], seconds)
      : undefined)
  if (demo) {
    if (demo.lit.includes('line')) {
      pose.plug = demo.progress
      // The moving plug illustrates the external connection. A resting
      // hand from the input menu would cover it with an unrelated grip.
      pose.gestures = []
    }
    pose.dial = demo.dial
    pose.pressed = new Set(demo.pressed)
    pose.lit.push(...demo.lit)
  } else {
    const index = m.page === 'seq' && m.seq.name === 'Finger' && !frame.entry
    if (index)
      for (const [j, i] of whites.entries()) pose.marks.set(i, { label: String(j + 1), color: '#f7f7f5' })
    for (const c of contacts) {
      if (c.from > seconds + 0.24 || c.until < seconds - 0.2) continue
      pose.lit.push(c.key)
      if (c.turn) {
        if (!pose.dial || (seconds >= c.from && seconds < c.until))
          pose.dial = { id: c.key, angle: c.turn(clamp(seconds, c.from, c.until)) }
      } else if (seconds + 1e-7 >= c.from && seconds < c.until) pose.pressed.add(c.key)
    }
  }
  for (const key of pose.pressed)
    if (/^n\d+$/.test(key)) {
      const i = Number(key.slice(1))
      pose.marks.set(i, { label: '', ...pose.marks.get(i), color: colorFor(LOW + i, m.kind), active: true })
    }
  if (notes)
    for (let i = 0; i < 24; i++) {
      const pitch = LOW + i + 12 * (m.octave ?? 0)
      pose.marks.set(i, {
        color: whites.includes(mod(i, 24)) ? '#f7f7f5' : '#24252a',
        ...pose.marks.get(i),
        label: currentNames().noteName(pitch, !!m.octave),
      })
    }
  return pose
}
