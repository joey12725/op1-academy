import { LOW, clamp, type Hit, type Hand } from '../lib/music'
import { playableHands } from '../lib/handPlan'
import { gestures, type Gesture } from './fingering'
import { byId } from './layout'
import type { ScreenFilm } from './screenFilm'

type Span = { id: string; start: number; end: number; angle?: number; hand?: Hand }
const plans = new WeakMap<ScreenFilm, ReturnType<typeof build>>()
function build(film: ScreenFilm) {
  const spans: Span[] = []
  const held = new Map<string, Span>()
  for (const [i, f] of film.frames.entries()) {
    const m = f.motion
    if (!m) continue
    const ids = new Set(m.down)
    if (m.dial) ids.add(m.dial)
    for (const id of held.keys()) if (!ids.has(id)) held.delete(id)
    for (const id of ids) {
      let item = held.get(id)
      if (!item) {
        const slot = id === 'volume' ? 4 : Number(id.slice(1))
        item = {
          id,
          start: f.at,
          end: f.at,
          angle: m.dial === id ? (film.frames[i - 1]?.motion?.angles[slot] ?? m.angles[slot]) : undefined,
        }
        held.set(id, item)
        spans.push(item)
      }
      item.end = film.frames[i + 1]?.at ?? film.duration
    }
  }
  const keys = spans.filter((s) => !s.id.startsWith('n'))
  // Reserve the left hand for a latched modifier and the right for a
  // simultaneous encoder. A note is a span, not a new grip on every frame.
  const hitSpans = spans.filter((s) => s.id.startsWith('n'))
  const raw = hitSpans.map((s): Hit => {
    const concurrent = keys.filter((k) => k.start < s.end && k.end > s.start)
    const hand = concurrent.some((k) => k.id === 'shift')
      ? 'R'
      : concurrent.some((k) => k.angle != null)
        ? 'L'
        : undefined
    return { note: LOW + Number(s.id.slice(1)), beat: s.start, length: s.end - s.start, hand }
  })
  const hits = playableHands({ kind: 'synth', beats: film.duration, hits: raw }).hits
  for (const item of keys) {
    const prefer = (byId.get(item.id)?.x ?? 10) < 8 ? 'L' : 'R'
    const occupied = new Set<Hand>()
    for (const h of hits)
      if (h.hand && h.beat < item.end && h.beat + h.length > item.start) occupied.add(h.hand)
    for (const other of keys)
      if (other.hand && other.start < item.end && other.end > item.start) occupied.add(other.hand)
    const other = prefer === 'L' ? 'R' : 'L'
    if (!occupied.has(prefer)) item.hand = prefer
    else if (!occupied.has(other)) item.hand = other
  }
  return { hits, keys }
}
export function moveHands(film: ScreenFilm, t: number, angles: number[]): Gesture[] {
  let prepared = plans.get(film)
  if (!prepared) {
    prepared = build(film)
    plans.set(film, prepared)
  }
  const result = gestures({ hits: prepared.hits, beat: t, bpm: 60, mistake: false })
  for (const k of prepared.keys) {
    if (!k.hand || t < k.start - 0.26 || t >= k.end + 0.17) continue
    const i = k.id === 'volume' ? 4 : Number(k.id.slice(1))
    const angle = k.angle == null ? undefined : clamp(angles[i] - k.angle, -1.06, 1.06)
    const weight = clamp((t - k.start + 0.26) / 0.26) * clamp((k.end + 0.17 - t) / 0.17)
    const touch = clamp((t - k.start + 0.06) / 0.06) * clamp((k.end + 0.06 - t) / 0.06)
    for (let n = result.length - 1; n >= 0; n--) {
      const g = result[n]
      if (g.hand === k.hand && g.rest) result.splice(n, 1)
    }
    result.push({ hand: k.hand, key: k.id, finger: k.id === 'shift' ? 5 : 2, angle, weight, touch })
  }
  return result
}
