import { clamp } from '../lib/music'
import { choreograph } from './fingering'
import { dialIndex, type Contact } from './gripPlan'
import { filmFrame, type ScreenFilm } from './screenFilm'

/** The OLED is sampled, but a turn should not snap from one sampled angle
 * to the next. Let the fingers and knob follow the same short trailing ramp. */
export function recordedAngle(film: ScreenFilm, t: number, slot: number) {
  let sum = 0
  for (let i = 0; i < 6; i++) sum += filmFrame(film, t - i * 0.012).motion?.angles[slot] ?? 0
  return sum / 6
}

/** A sustained note is one gesture across frames, even when another finger
 * comes in. Gripping and then turning a knob is also one contact. */
export function sampledContacts(film: ScreenFilm): Contact[] {
  const spans: Contact[] = []
  const held = new Map<string, Contact>()
  for (const [i, f] of film.frames.entries()) {
    const m = f.motion
    if (!m) continue
    const ids = new Set(m.down)
    if (m.dial) ids.add(m.dial)
    for (const id of held.keys()) if (!ids.has(id)) held.delete(id)
    for (const key of ids) {
      let item = held.get(key)
      if (!item) {
        item = { key, from: f.at, until: f.at }
        held.set(key, item)
        spans.push(item)
      }
      if (m.dial === key && !item.turn) {
        const slot = dialIndex(key)
        const start = film.frames[i - 1]?.motion?.angles[slot] ?? m.angles[slot] ?? 0
        item.turn = (t) => clamp(recordedAngle(film, t, slot) - start, -0.79, 0.79)
      }
      item.until = film.frames[i + 1]?.at ?? film.duration
    }
  }
  return spans
}

const plans = new WeakMap<ScreenFilm, ReturnType<typeof choreograph>>()
export function movePlan(film: ScreenFilm) {
  let plan = plans.get(film)
  if (!plan) {
    plan = choreograph(sampledContacts(film))
    plans.set(film, plan)
  }
  return plan
}
export function moveHands(film: ScreenFilm, t: number) {
  return movePlan(film).at(t)
}
