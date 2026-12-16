import { clamp } from '../lib/music'
import { choreograph } from './fingering'
import { dialIndex, type Contact } from './gripPlan'
import { filmFrame, type ScreenFilm } from './screenFilm'

/** Camera and legacy virtual clips only have samples. A sustained note is
 * a single gesture across the frames, even when another finger comes in. */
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
      if (!item || !!item.turn !== (m.dial === key)) {
        item = { key, from: f.at, until: f.at }
        if (m.dial === key) {
          const slot = dialIndex(key)
          const start = film.frames[i - 1]?.motion?.angles[slot] ?? m.angles[slot] ?? 0
          item.turn = (t) => clamp((filmFrame(film, t).motion?.angles[slot] ?? start) - start, -0.79, 0.79)
        }
        held.set(key, item)
        spans.push(item)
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
