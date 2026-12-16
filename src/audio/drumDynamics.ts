import { clamp } from '../lib/music'
import type { Quad } from '../instrument/patches'

// Approximation of the original's transient shaper. The OP-1 guide §6.4
// names the four controls. The timing and polarity here are informed by
// Punji's 1 kHz measurements (op-forums.com/t/drum-sampler-envelope/3237/9).
// White acts on the body of a hit while the key is *down*.
const signed = (n: number) => clamp((n - 50) / (n < 50 ? 50 : 49), -1, 1)
export function drumResponse(values: Quad) {
  const [a, g, w, r] = values
  const attack = signed(a),
    level = signed(g),
    body = signed(w),
    region = clamp(r / 99)
  return {
    attack,
    level,
    body,
    region,
    overall: 2 ** level,
    peak: 2 ** (attack * (attack < 0 ? 3.6 : 2)),
    late: 2 ** (body * (body < 0 ? 2.85 : 1) * (1 - 0.75 * region)),
    seconds: 0.02 + 0.04 * region,
  }
}
type Shape = ReturnType<typeof drumResponse>
export function hitGain(s: Shape, seconds: number) {
  if (seconds <= 0) return 1
  const t = seconds / s.seconds
  if (t >= 1.82) return s.late
  if (t >= 1) {
    const f = (t - 1) / 0.82
    return 1 + (s.late - 1) * f * f * (3 - 2 * f)
  }
  // Briefly emphasize or soften the front, then recover the reference level.
  // A cut settles later than a boost in the hardware traces.
  const turning = s.attack < 0 ? 0.66 : 0.35
  const u = t < turning ? t / turning : (1 - t) / (1 - turning)
  return 1 + (s.peak - 1) * u * (2 - u)
}

export function shapeDrum(param: AudioParam, s: Shape, at: number) {
  param.setValueAtTime(0.0001, at)
  param.linearRampToValueAtTime(hitGain(s, 0.00065), at + 0.00065)
  if (s.attack || s.body) {
    for (let i = 1; i <= 24; i++) {
      const t = (s.seconds * i) / 12
      param.linearRampToValueAtTime(hitGain(s, t), at + t)
    }
  }
}
