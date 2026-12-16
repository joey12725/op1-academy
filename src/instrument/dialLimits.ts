import { clamp } from '../lib/music'
import type { Quad } from './patches'
import type { ScreenSpec } from './movie'

/** A movie stores the four displayed controls as integers, even for menus
 * with just a few positions. Keep the player, sliders and rehearsal in sync. */
export function dialLimits(spec: ScreenSpec, i: number, values: readonly number[]): [number, number] {
  const name = spec.screen
  if (name === 'Play mode' && i === 0) return [0, 3]
  if (spec.shift && ['Tremolo', 'Value'].includes(name) && i === 3) return [0, 4]
  if (name === 'Drum') {
    if (i === 3 && !spec.shift) return [0, 2]
    if (i === 1) return [0, clamp(values[2] - 1, 0, 98)]
    if (i === 2) return [clamp(values[1] + 1, 1, 99), 99]
  }
  if (name === 'Sampler') {
    if (i === 1) return [spec.shift ? 8 : values[0], values[2]]
    if (i === 2) return [values[1], spec.shift ? 88 : values[3]]
    if (!spec.shift && i === 0) return [0, Math.min(values[1], values[3] - 1)]
    if (!spec.shift && i === 3) return [Math.max(values[2], values[0] + 1), 99]
  }
  return [0, 99]
}
export const toggleDial = (s: ScreenSpec, i: number) =>
  !!s.shift && ((s.screen === 'Bender' && i === 3) || (['Drum', 'Sampler'].includes(s.screen) && i === 0))
export function dialValue(spec: ScreenSpec, i: number, values: readonly number[], x: number) {
  if (toggleDial(spec, i)) return x >= 50 ? 99 : 0
  const [lo, hi] = dialLimits(spec, i, values)
  return clamp(Math.round(x), lo, hi)
}

export function dialTargets(spec: ScreenSpec, target: readonly number[]): Quad {
  const a = target.map((n) => clamp(Math.round(n), 0, 99)) as Quad
  if (spec.screen === 'Drum') {
    a[1] = Math.min(a[1], 98)
    a[2] = Math.max(a[1] + 1, a[2])
  }
  if (spec.screen === 'Sampler') {
    if (!spec.shift) {
      a[3] = Math.max(1, a[3])
      a[0] = Math.min(a[0], a[3] - 1)
    }
    a[1] = clamp(a[1], spec.shift ? 8 : a[0], spec.shift ? 88 : a[3])
    a[2] = clamp(a[2], a[1], spec.shift ? 88 : a[3])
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
  const span = Math.min(35, Math.abs(far - value))
  return value + Math.sign(far - value) * span
}
