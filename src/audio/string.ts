import type { Quad } from '../instrument/patches'
import { clamp } from '../lib/music'

/** A teaching model of the original String controls. The screen and
 * sound share one impulse family, ring time and detune. The loop period
 * is pitch corrected so changing tension needn't teach the wrong key. */
export function stringKnobs([blue, green, white, orange]: Quad) {
  const tension = clamp(blue / 99),
    decay = clamp(green / 99),
    detune = clamp(white / 99),
    type = clamp(orange / 99)
  return {
    tension,
    decay,
    detune,
    type,
    cents: detune * 24,
    seconds: 0.18 + decay * 3.8,
    cutoff: 2.3 + 29 * tension * tension,
  }
}

export function impulseShape(phase: number, type: number) {
  const u = phase - Math.floor(phase)
  const s = Math.sin(2 * Math.PI * u)
  const pulse = Math.sign(s)
  const ramp = 2 * u - 1
  const body = Math.exp(-4.5 * u) * Math.sin(8 * Math.PI * u)
  const pick = type * 3
  return pick < 1
    ? s + (pulse - s) * pick
    : pick < 2
      ? pulse + (ramp - pulse) * (pick - 1)
      : ramp + (body - ramp) * (pick - 2)
}

/** One period of excitation followed by a damped bidirectional average.
 * Symmetric filtering avoids the half-sample pitch offset of a one-sided
 * Karplus–Strong loop. Remove DC before recirculating the excitation. */
export function ringString(dst: Float32Array, sampleRate: number, hz: number, params: Quad) {
  const { seconds, type, tension } = stringKnobs(params)
  const n = clamp(Math.round(sampleRate / hz), 4, dst.length)
  let seed = 1739
  let previous = 0,
    sum = 0
  const soften = 0.91 - tension * 0.85,
    noise = 0.04 + 0.72 * type ** 3
  for (let i = 0; i < n; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const random = seed / 2147483648 - 1
    const attack = impulseShape(i / n, type) * (1 - noise) + random * noise
    previous = dst[i] = soften * previous + (1 - soften) * attack
    sum += previous
  }
  let peak = 0
  for (let i = 0; i < n; i++) {
    dst[i] -= sum / n
    peak = Math.max(peak, Math.abs(dst[i]))
  }
  const scale = 0.91 / Math.max(0.23, peak)
  for (let i = 0; i < n; i++) dst[i] *= scale
  const loss = Math.exp((-4.8 * n) / (sampleRate * seconds))
  const damp = 0.04 + 0.2 * (1 - tension)
  for (let i = n; i < dst.length; i += n) {
    for (let j = 0; j < n && i + j < dst.length; j++) {
      const center = i - n + j
      const left = j ? center - 1 : i - 1,
        right = j === n - 1 ? i - n : center + 1
      dst[i + j] = (dst[center] * (1 - 2 * damp) + damp * (dst[left] + dst[right])) * loss
    }
  }
  return n
}
