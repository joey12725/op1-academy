import { clamp } from '../lib/music'
import { encoderColors } from './displayProtocol.mjs'
import type { ScreenSpec } from './movie'

export type DialPoint = [number, number]
export const traceLimit = 64
export const traceSpanMs = 6000
export const traceLead = 0.27
export const settingFraction = (spec?: ScreenSpec) => (spec?.bypass ? 0.46 : spec?.trace ? 0.97 : 0.78)

// Keep the endpoints and corners, reducing intermediate points on near-straight
// runs first. A return to the starting value is a gesture too.
export function compressTrace(points: DialPoint[]) {
  const out = points.map(([time, value]): DialPoint => [time, value])
  while (out.length > traceLimit) {
    let min = Infinity,
      remove = 1
    for (let i = 1; i < out.length - 1; i++) {
      const [a, x] = out[i - 1],
        [b, y] = out[i],
        [c, z] = out[i + 1]
      const corner = (x - y) * (z - y) > 0 ? 1e6 : 0
      const pause = Math.max(b - a, c - b) > 190 ? 2000 : 0
      const score = corner + pause + Math.abs((y - x) * (c - a) - (z - x) * (b - a)) + (c - a) * 0.02
      if (score < min) {
        remove = i
        min = score
      }
    }
    out.splice(remove, 1)
  }
  return out
}
export function traceAt(points: DialPoint[], seconds: number, duration: number) {
  const span = points.at(-1)![0]
  const ms = (seconds - traceLead) * 1000 * Math.max(1, span / (1000 * (duration - traceLead - 0.32)))
  if (ms <= 0) return points[0][1]
  for (let i = 1; i < points.length; i++) {
    const [end, y] = points[i]
    if (ms > end) continue
    const [prev, x] = points[i - 1]
    const width = end - prev
    return x + (y - x) * clamp(1 - (end - ms) / width)
  }
  return points.at(-1)![1]
}

type Settings = { spec: ScreenSpec; detail: string }
type DialSettings = Settings & { spec: ScreenSpec & { values: NonNullable<ScreenSpec['values']> } }
const isDial = (frame?: Settings): frame is DialSettings => !!frame?.spec.values
const signature = (spec: ScreenSpec) =>
  [spec.screen, spec.voice, spec.shift, spec.engine, spec.effect, spec.track, spec.key].join('|')
/** Last gesture only. Keep a short in-memory trace of a supported parameter.
 * No source audio, photos, names, absolute times or file handles. */
export class LastTurn {
  private record?: {
    points: DialPoint[]
    since: number
    time: number
    index: number
    initial: string
    spec: ScreenSpec
  }
  clear() {
    this.record = undefined
  }
  add(index: number, time: number, before?: Settings, after?: Settings) {
    if (!isDial(before) || !isDial(after) || signature(before.spec) !== signature(after.spec)) return
    const from = before.spec.values[index],
      to = after.spec.values[index]
    if (from === to || !Number.isFinite(from) || !Number.isFinite(to) || !encoderColors[index]) return
    const previous = this.record
    const initial = signature(before.spec)
    if (
      previous &&
      previous.initial === initial &&
      previous.index === index &&
      time >= previous.time &&
      time - previous.time < 1200 &&
      from === previous.points.at(-1)![1]
    ) {
      const points = previous.points,
        since = previous.since
      const dt = Math.max(Math.round(time - since), points.at(-1)![0] + 1)
      if (dt - points.at(-1)![0] > 190) points.push([dt - 90, from])
      points.push([dt, to])
      while (points.length > 2 && dt - points[0][0] > traceSpanMs) points.shift()
      const offset = points[0][0]
      if (offset) {
        points.forEach((p) => (p[0] -= offset))
        previous.since += offset
      }
      if (points.length > traceLimit * 2) previous.points = compressTrace(points)
      previous.spec = after.spec
      previous.time = time
    } else {
      this.record = {
        points: [
          [0, from],
          [90, to],
        ],
        initial,
        index,
        since: time - 90,
        time,
        spec: after.spec,
      }
    }
  }
  example(): Settings | undefined {
    const previous = this.record
    if (!previous) return
    const { index, points, spec } = previous
    const turn = encoderColors[index]
    const trace = compressTrace(points).map(([x, v]): DialPoint => [x, v])
    return {
      spec: { ...spec, from: trace[0][1], turn, trace },
      detail:
        'Your ' +
        turn +
        ' dial on ' +
        spec.screen +
        '. The move uses practice audio. No recording or MIDI device information is attached.',
    }
  }
}
export const recentTurn = new LastTurn()
/** A single attack before and after a fast turn can hide the whole
 * change. For per-hit controls, re-articulate near local peaks as well.
 * These are practice notes, never a reconstruction of the player's notes. */
export function traceStrikes(points: DialPoint[], duration: number) {
  const strikes = [0]
  const add = (at: number) => {
    const prior = strikes.at(-1)!
    if (at - prior >= 0.19 && at < duration - 0.14) strikes.push(at)
  }
  for (let i = 1; i < points.length; i++) {
    const [ms, v] = points[i],
      next = points[i + 1]
    const t = traceLead + ms / 1000
    const difference = v - points[i - 1][1]
    if (!next || (difference && (next[1] - v) * difference <= 0) || t - strikes.at(-1)! > 0.85) add(t)
  }
  for (let t = strikes.at(-1)! + 1.25; t < duration - 0.5; t += 1.25) add(t)
  return strikes.map((at, i) => ({ at, gate: Math.min(1.02, (strikes[i + 1] ?? duration) - at - 0.06) }))
}
