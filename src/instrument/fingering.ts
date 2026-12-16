import { clamp, keyIndex, type Hand, type Hit } from '../lib/music'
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
}
export type HandCue = { hits: Hit[]; beat: number; bpm: number; mistake: boolean }
const ease = (v: number) => {
  const x = clamp(v)
  return x * x * x * (x * (x * 6 - 15) + 10)
}

/** Prepare before an attack. During a substitution both fingers touch the key before the first lifts. */
export function gestures({ hits, beat, bpm, mistake }: HandCue): Gesture[] {
  const out: Gesture[] = []
  const lead = clamp(bpm * 0.005, 0.28, 1.06)
  for (const hand of ['L', 'R'] as Hand[]) {
    const notes = hits.filter((h) => (h.hand ?? 'R') === hand)
    if (!notes.length) continue
    const motion = approach(notes, beat, bpm, mistake)
    const next = notes.find((h) => h.beat > beat)
    const last = notes.findLast((h) => h.beat <= beat)
    for (const h of notes) {
      const t = beat - h.beat
      const length = Math.max(0.09, h.length)
      if (t < -lead || t > length + lead) continue
      const release = Math.min(0.2, lead * 0.55)
      const weight = ease((t + lead) / lead) * ease((length + release - t) / release)
      const touch = ease((t + lead * 0.3) / (lead * 0.3)) * ease((length + 0.05 - t) / 0.13)
      const key = 'n' + keyIndex(h.note),
        finger = h.finger ?? 2
      const slide = length * 0.51,
        duration = Math.min(0.19, length * 0.23)
      const swap = h.swap && !mistake
      const pressure = swap ? 1 - ease((t - slide) / duration) : 1
      out.push({
        hand,
        motion,
        key,
        finger,
        weight: weight * pressure,
        touch: touch * pressure,
        error: mistake,
      })
      if (swap)
        out.push({
          hand,
          motion,
          key,
          finger: h.swap!,
          weight: weight * ease((t - slide + duration * 1.8) / (duration * 1.8)),
          touch: touch * ease((t - slide + duration) / duration),
        })
    }
    // Keep the palm over the phrase during rests. This also previews a long jump.
    const strongest = out.filter((g) => g.hand === hand).reduce((v, g) => Math.max(g.weight, v), 0)
    if (strongest < 0.92) {
      const mix =
        last && next
          ? ease((beat - last.beat - last.length) / Math.max(0.12, next.beat - last.beat - last.length))
          : next
            ? 1
            : 0
      for (const [note, amount] of [
        [last, 1 - mix],
        [next, mix],
      ] as const) {
        if (!note || !amount) continue
        out.push({
          hand,
          motion,
          key: 'n' + keyIndex(note.note),
          finger: note.finger ?? 2,
          weight: amount * (1 - strongest),
          touch: 0,
          rest: true,
          error: mistake,
        })
      }
    }
  }
  return out
}
type Anchor = { key: string; finger: number; weight: number }
type Motion = { anchors: Anchor[]; tuck: number; rotation: number; arc: number }
function approach(notes: Hit[], beat: number, bpm: number, mistake: boolean): Motion {
  const anchors: Anchor[] = []
  const reach = clamp(bpm / 78, 0.72, 1.6)
  let tuck = 0,
    rotation = 0,
    arc = 0
  const push = (note: Hit, finger: number, amount: number) => {
    if (amount > 0.001) anchors.push({ key: 'n' + keyIndex(note.note), finger, weight: amount })
  }
  for (const [i, note] of notes.entries()) {
    const finger = note.finger ?? 2
    // Ease the wrist across a thumb turn over several notes. A fingertip
    // follows its own shorter path to the key, independently of the wrist.
    const dist = beat - note.beat
    const d = dist < 0 ? -dist : Math.max(0, dist - Math.max(0, note.length - 0.32))
    const weight = Math.exp(-0.5 * (d / (0.59 * reach)) ** 2)
    if (note.swap && !mistake) {
      const x = ease((dist / note.length - 0.11) / 0.76)
      push(note, finger, weight * (1 - x))
      push(note, note.swap, weight * x)
      if (note.swap === 1 || finger === 1) tuck = Math.max(tuck, Math.sin(x * Math.PI))
    } else push(note, finger, weight)
    const prev = notes[i - 1]
    if (!prev || note.beat <= prev.beat) continue
    const f = prev.swap ?? prev.finger ?? 2
    const delta = (note.note - prev.note) * (note.hand === 'L' ? -1 : 1)
    const cross = (finger === 1 && f >= 2 && delta > 0) || (f === 1 && finger >= 2 && delta < 0)
    if (cross && !mistake) {
      const left = prev.beat + prev.length * 0.69
      const right = note.beat + 0.07
      const amount =
        ease((beat - left + 0.84 * reach) / (0.99 * reach)) *
        ease((right + 0.67 * reach - beat) / (0.74 * reach))
      if (amount > tuck) {
        tuck = amount
        rotation = (finger === 1 ? 1 : -1) * amount
      }
    }
    if (Math.abs(delta) >= 5 || cross) {
      const first = prev.beat + Math.min(prev.length, 0.5 * (note.beat - prev.beat))
      const t = clamp((beat - first) / Math.max(0.05, note.beat - first))
      arc = Math.max(arc, Math.sin(t * Math.PI) * Math.min(1, 0.26 + Math.abs(delta) * 0.065))
    }
  }
  return { anchors, tuck, rotation, arc }
}
