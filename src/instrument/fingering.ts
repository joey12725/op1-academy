import { clamp, keyIndex, type Hand, type Hit } from '../lib/music'
import { byId } from './layout'
import { assignGrips, type Contact, type Placement } from './gripPlan'

type Anchor = { key: string; finger: number; weight: number; pinch?: boolean }
export type Motion = {
  anchors: Anchor[]
  tuck: number
  rotation: number
  arc: number
  away: number
}
export type Gesture = {
  hand: Hand
  finger: number
  key: string
  weight: number
  touch: number
  error?: boolean
  rest?: boolean
  motion?: Motion
  angle?: number
  // A relaxed finger can prepare its next key before the current one lifts.
  travel?: { key: string; fraction: number; arc: number; angle?: number }
}
export type HandCue = { hits: Hit[]; beat: number; bpm: number; mistake: boolean }
export const ease = (v: number) => {
  const x = clamp(v)
  return x * x * x * (x * (x * 6 - 15) + 10)
}
const flatX = [-2.65, -1.33, 0, 1.27, 2.55]
const at = (p: Placement) => byId.get(p.key)!
const palmX = (p: Placement) => at(p).x - (p.turn ? -1.96 : flatX[p.finger - 1]) * (p.hand === 'R' ? 1 : -1)
type Shape = {
  anchors: Anchor[]
  from: number
  until: number
  min: number
  max: number
  x: number
  back: number
  front: number
  pinch: boolean
}
type Cross = { from: number; until: number; sign: number }
function prepare(events: Placement[], mistake: boolean) {
  const shapes: Shape[] = []
  const crosses: Cross[] = []
  const fingers: Placement[][] = Array.from({ length: 5 }, () => [])
  let prev: Placement | undefined
  const add = (p: Placement) => {
    fingers[p.finger - 1].push(p)
    const x = palmX(p),
      z = at(p).y
    const old = shapes.at(-1)
    // Within a comfortable group the knuckles stay put, even between
    // short attacks. The black row takes a little more finger extension.
    const anchor = { key: p.key, finger: p.finger, weight: 1, pinch: !!p.turn }
    const near =
      old &&
      !mistake &&
      p.from - old.until < 1.6 &&
      old.pinch === !!p.turn &&
      Math.max(old.max, x) - Math.min(old.min, x) <= 2.22 &&
      Math.max(old.front, z) - Math.min(old.back, z) <= 1.68
    if (old && (near || (p.from < old.until - 0.001 && !p.swap && !prev?.swap))) {
      old.until = Math.max(old.until, p.until)
      old.min = Math.min(x, old.min)
      old.max = Math.max(x, old.max)
      old.front = Math.max(z, old.front)
      old.back = Math.min(z, old.back)
      if (!old.anchors.some((a) => a.key === anchor.key && a.finger === anchor.finger)) {
        old.x += (x - old.x) / (old.anchors.length + 1)
        old.anchors.push(anchor)
      }
    } else
      shapes.push({
        from: p.from,
        until: p.until,
        min: x,
        max: x,
        x,
        front: z,
        back: z,
        pinch: !!p.turn,
        anchors: [anchor],
      })
  }
  for (const p of events) {
    const swap = !mistake && p.swap
    if (swap) {
      const length = p.until - p.from
      const mid = p.from + length * 0.51,
        overlap = Math.min(0.11, length * 0.09)
      add({ ...p, until: mid + overlap })
      add({ ...p, from: mid - overlap, finger: swap })
      if (swap === 1 || p.finger === 1) crosses.push({ from: mid - 0.31, until: mid + 0.34, sign: 0 })
    } else if (p.turn) {
      add(p)
      fingers[1].push({ ...p, finger: 2 })
    } else add(p)
    if (prev && p.from > prev.from && !mistake && !prev.turn && !p.turn) {
      const f = prev.swap ?? prev.finger
      const delta = (at(p).x - at(prev).x) * (p.hand === 'L' ? -1 : 1)
      if ((p.finger === 1 && f >= 2 && delta > 0) || (f === 1 && p.finger >= 2 && delta < 0)) {
        const mid = (prev.until + p.from) / 2
        crosses.push({ from: mid - 0.47, until: mid + 0.4, sign: p.finger === 1 ? 1 : -1 })
      }
    }
    prev = p
  }
  // Note-offs in supplied phrases can coincide with the next attack.
  // Clear a little room for the pad to leave and land again. Only the
  // finger moves early. Never shorten the audible gate or a modifier.
  for (const line of fingers) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1],
        b = line[i]
      if (!a.key.startsWith('n') || a.swap || a.turn || b.turn) continue
      const clearance = Math.min((b.from - a.from) * 0.38, a.key === b.key ? 0.092 : 0.128)
      if (clearance > 0 && b.from - a.until < clearance) line[i - 1] = { ...a, until: b.from - clearance }
    }
  }
  return { shapes, crosses, fingers }
}
type Preparation = ReturnType<typeof prepare>
const arc = (v: number) => Math.sin(Math.PI * v)
function shapeAt(plan: Preparation, seconds: number, withdraw: boolean): Motion | undefined {
  const { shapes, crosses } = plan
  const first = shapes[0],
    final = shapes.at(-1)
  if (!first || !final) return
  let away = 0
  // Compute the entire transition even on the far side of its attack.
  const arrival = (i: number) =>
    i === 0
      ? -Infinity
      : Math.min(
          shapes[i].from + Math.min(0.16, (shapes[i].until - shapes[i].from) * 0.43),
          shapes[i].until,
        )
  const index = shapes.findLastIndex((_, i) => arrival(i) <= seconds)
  const a = shapes[Math.max(0, index)],
    b = shapes[index + 1]
  const before = a.until
  if (withdraw) {
    // Rest just below the keys through long gaps. Withdraw only a free
    // hand, so a held modifier never disappears during the next move.
    const distance =
      seconds < first.from
        ? first.from - seconds
        : Math.min((b?.from ?? Infinity) - seconds, seconds - before)
    away = ease((distance - 0.41) / 0.47)
    if (away >= 1) return
  }
  let blend = 0,
    lift = 0
  if (b && index >= 0) {
    const distance = Math.hypot(b.x - a.x, (a.front + a.back - b.front - b.back) / 2)
    const width = clamp(0.35 + distance * 0.046, 0.36, 0.82)
    const gap = b.from - a.until
    const middle = gap > width ? (a.until + b.from) / 2 : (a.until + b.from) / 2 - 0.038
    const from = Math.max(arrival(index), a.from, middle - width / 2)
    const until = Math.min(arrival(index + 1), middle + width / 2)
    blend = ease((seconds - from) / Math.max(0.001, until - from))
    lift = arc(blend) * clamp((distance - 0.8) * 0.17)
    if (gap > 1.75 && withdraw) {
      // Don't cross back on screen during a long rest.
      blend = seconds < middle ? 0 : 1
      lift = 0
    }
  }
  const anchors: Anchor[] = []
  for (const [shape, amount] of [
    [a, 1 - blend],
    [b, blend],
  ] as const) {
    if (!shape || amount <= 0) continue
    for (const anchor of shape.anchors) anchors.push({ ...anchor, weight: amount / shape.anchors.length })
  }
  let tuck = 0,
    rotation = 0
  for (const c of crosses) {
    if (seconds <= c.from || seconds >= c.until) continue
    const phase = (seconds - c.from) / (c.until - c.from)
    const amount = ease(phase / 0.44) * ease((1 - phase) / 0.46)
    if (amount > tuck) {
      tuck = amount
      rotation = c.sign * tuck
    }
  }
  return { anchors, tuck, rotation, arc: lift, away }
}

function handAt(plan: Preparation, seconds: number, mistake = false, withdraw = false) {
  const motion = shapeAt(plan, seconds, withdraw)
  if (!motion) return []
  const cues: Gesture[] = []
  for (const digit of plan.fingers) {
    const i = digit.findLastIndex((p) => p.from <= seconds)
    const prev = digit[i],
      next = digit[i + 1]
    if (!prev && !next) continue
    let travel: Gesture['travel']
    let p = prev ?? next
    const gap = prev && next ? next.from - prev.until : Infinity
    if (prev && next && seconds >= prev.until && gap < 1.22) {
      // Move the tip on an arc between two targets. Even a repeated
      // key needs a real lift, including at half or quarter speed.
      const fraction = ease((seconds - prev.until) / Math.max(gap, 0.002))
      travel = { key: next.key, fraction, arc: arc(fraction), angle: next.turn?.(next.from) }
    } else if (prev && next && seconds - prev.until > next.from - seconds) p = next
    const before = p.from - seconds,
      after = seconds - p.until
    const main = travel && travel.fraction >= 0.5 ? next : p
    const hover = Math.max(0, main.from - seconds, seconds - main.until)
    const weight = travel ? 1 : 1 - ease((hover - 0.16) / 0.33)
    if (weight <= 0) continue
    // The pad lifts quickly even when there is a whole beat between two
    // hits by this finger. Its sideways travel can use the rest of the gap.
    const touch = travel
      ? 1 - ease(hover / Math.max(0.001, Math.min(0.097, gap * 0.44)))
      : ease(1 - before / 0.102) * ease(1 - after / 0.109)
    cues.push({
      hand: p.hand,
      key: p.key,
      finger: p.finger,
      weight,
      touch,
      motion,
      travel,
      error: mistake,
      rest: hover > 0.135 || (travel && travel.arc > 0.4),
      angle: p.turn?.(clamp(seconds, p.from, p.until)),
    })
  }
  if (!cues.length && motion.anchors.length) {
    const a = motion.anchors.reduce((a, b) => (a.weight >= b.weight ? a : b))
    const hand = plan.fingers[a.finger - 1][0].hand
    cues.push({
      hand,
      finger: a.finger,
      key: a.key,
      weight: 0.001,
      touch: 0,
      rest: true,
      motion,
      error: mistake,
    })
  }
  return cues.sort((a, b) =>
    a.key === b.key && !a.angle && !b.angle
      ? (plan.fingers[a.finger - 1].find((v) => v.key === a.key)?.from ?? 0) -
        (plan.fingers[b.finger - 1].find((v) => v.key === b.key)?.from ?? 0)
      : 0,
  )
}

function player(placed: Placement[], mistake = false, withdraw = true) {
  const plans = (['L', 'R'] as Hand[]).map((hand) =>
    prepare(
      placed.filter((p) => p.hand === hand),
      mistake,
    ),
  )
  return (seconds: number) => plans.flatMap((p) => handAt(p, seconds, mistake, withdraw))
}
export function choreograph(events: Contact[]) {
  const plan = assignGrips(events)
  return { ...plan, at: player(plan.placed) }
}

const cache = new WeakMap<Hit[], { bpm: number; mistake: boolean; at: ReturnType<typeof player> }>()
/** Authored technique exercises already specify hands, including deliberate
 * counterexamples. Use the same reach and anticipation as panel gestures. */
export function gestures({ hits, beat, bpm, mistake }: HandCue): Gesture[] {
  let performance = cache.get(hits)
  const step = 60 / bpm
  if (!performance || performance.bpm !== bpm || performance.mistake !== mistake) {
    const placed = hits.map((h) => ({
      key: 'n' + keyIndex(h.note),
      hand: h.hand ?? 'R',
      finger: h.finger ?? 2,
      from: step * h.beat,
      until: step * (h.beat + Math.max(0.03, h.length)),
      swap: h.swap,
    }))
    performance = { bpm, mistake, at: player(placed, mistake, false) }
    cache.set(hits, performance)
  }
  return performance.at(beat * step)
}
