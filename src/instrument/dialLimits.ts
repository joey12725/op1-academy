import { clockAxis } from './toolClock'
import { clamp } from '../lib/music'
import type { Quad } from './patches'
import type { ScreenSpec } from './movie'

/** Fine trim must survive an animation. Rounding a 12 s clip to entire
 * percentage points could silently add or remove a 120 ms hi-hat. */
export function isSampler(spec: ScreenSpec) {
  return spec.screen === 'Drum' || spec.screen === 'Sampler'
}
export function dialStep(spec: ScreenSpec, i: number) {
  if (toggleDial(spec, i)) return 99
  if (spec.screen === 'FM' && i === 1) return 99 / 511
  if (!isSampler(spec)) return 1
  if (spec.screen === 'Drum' && i === 3 && !spec.shift) return 1
  return 0.01
}
export function otherLayer(spec: ScreenSpec): [number, number] {
  if (spec.screen === 'Sampler' && spec.shift) {
    const [left, right] = spec.otherPair ?? [8, 88]
    return [clamp(left, 0, 98.9), clamp(right, clamp(left, 0, 98.9) + 0.1, 99)]
  }
  if (spec.otherPair) return spec.otherPair
  if (spec.screen === 'Drum') return spec.shift ? [50, 0] : [0, 55.44]
  return [0, 80]
}
export function swapLayer(spec: ScreenSpec, values: Quad): ScreenSpec {
  if (spec.screen === 'D-Box' || spec.screen === 'D-Synth')
    return {
      ...spec,
      shift: !spec.shift,
      from: undefined,
      trace: undefined,
      values: spec.otherRow,
      otherRow: values,
    }
  const [l, r] = otherLayer(spec)
  return {
    ...spec,
    shift: !spec.shift,
    from: undefined,
    trace: undefined,
    otherPair: [values[0], values[3]],
    values: [l, values[1], values[2], r],
  }
}
export function dialLimits(spec: ScreenSpec, i: number, values: readonly number[]): [number, number] {
  const name = spec.screen
  if (name === 'Clock') return clockAxis(i, values[0])
  if (name === 'Play mode' && i === 0) return [0, 3]
  if (spec.shift && ['Tremolo', 'Value'].includes(name) && i === 3) return [0, 4]
  if (name === 'Drum') {
    if (i === 3 && !spec.shift) return [0, 2]
    if (i === 0 && !spec.shift) return [0, 100]
    if (i === 1) return [0, clamp(values[2] - 0.01, 0, 99.99)]
    if (i === 2) return [clamp(values[1] + 0.01, 0.01, 100), 100]
  }
  if (name === 'Sampler') {
    if (i === 1) return [spec.shift ? otherLayer(spec)[0] : values[0], values[2]]
    if (i === 2) return [values[1], spec.shift ? otherLayer(spec)[1] : values[3]]
    if (!spec.shift && i === 0) return [0, Math.min(values[1], values[3] - 0.1)]
    if (!spec.shift && i === 3) return [Math.max(values[2], values[0] + 0.1), 99]
  }
  return [0, 99]
}
export const toggleDial = (s: ScreenSpec, i: number) =>
  !!s.shift && ((s.screen === 'Bender' && i === 3) || (['Drum', 'Sampler'].includes(s.screen) && i === 0))
export function dialValue(spec: ScreenSpec, i: number, values: readonly number[], x: number) {
  if (toggleDial(spec, i)) return x >= 50 ? 99 : 0
  const [lo, hi] = dialLimits(spec, i, values)
  return clamp(
    (spec.screen === 'FM' && i === 1) ||
      (isSampler(spec) && !(spec.screen === 'Drum' && i === 3 && !spec.shift))
      ? +x.toFixed(6)
      : Math.round(x),
    lo,
    hi,
  )
}

export function dialTargets(spec: ScreenSpec, target: readonly number[]): Quad {
  const a = target.map((n, i) =>
    clamp(
      (spec.screen === 'FM' && i === 1) || isSampler(spec) ? n : Math.round(n),
      0,
      spec.screen === 'Drum' ? 100 : 99,
    ),
  ) as Quad
  if (spec.screen === 'Drum') {
    a[1] = Math.min(a[1], 99.99)
    a[2] = Math.max(a[1] + 0.01, a[2])
  }
  if (spec.screen === 'Sampler') {
    if (!spec.shift) {
      a[3] = Math.max(0.1, a[3])
      a[0] = Math.min(a[0], a[3] - 0.1)
    }
    a[1] = clamp(a[1], spec.shift ? otherLayer(spec)[0] : a[0], spec.shift ? otherLayer(spec)[1] : a[3])
    a[2] = clamp(a[2], a[1], spec.shift ? otherLayer(spec)[1] : a[3])
  }
  return a.map((value, i) => dialValue(spec, i, a, value)) as Quad
}
export function otherPosition(spec: ScreenSpec, i: number, values: readonly number[]) {
  const value = values[i]
  const [lo, hi] = dialLimits(spec, i, values)
  const far = value - lo > hi - value ? lo : hi
  if (toggleDial(spec, i)) return value === 0 ? 99 : 0
  if (
    (spec.screen === 'Spring' || (spec.effect === 'Spring' && spec.screen === 'Master effect')) &&
    i === 3 &&
    value > 0
  )
    return 0
  if (spec.screen === 'FM' && i === 1) return value + (Math.sign(far - value) * 8 * 99) / 511
  const trim = isSampler(spec) && (i === 1 || i === 2)
  const travel = trim && spec.shift ? 0.5 : trim && spec.screen === 'Drum' ? 12 : 35
  const span = Math.min(travel, Math.abs(far - value))
  return value + Math.sign(far - value) * span
}
