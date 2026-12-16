import { synthLevel } from './op1Sample'
import { clamp, keyIndex, mod } from '../lib/music'
import type { Patch } from '../instrument/patches'

/** End points are fractions of the PCM buffer in its *playback* direction.
 * Capture the positions at note-on, independent of subsequent trim edits. */
export type SamplePath = {
  start: number
  end: number
  loopIn: number
  loopOut: number
  speed: number
  reverse: boolean
  gain: number
  oneShot: boolean
}
export function samplePath(p: Patch, note: number): SamplePath {
  const drum = p.engine === 'Drum'
  const s = p.slices[keyIndex(note)]
  const reverse = drum ? s.reverse : p.alt[0] > 49
  // Short factory loops can be narrower than one virtual dial step.
  const edge = (i: number) => {
    const precise = p.sampleWindow?.[i]
    return precise !== undefined && Math.round(precise * 99) === p.params[i] ? precise : p.params[i] / 99
  }
  const left = drum ? s.start : edge(0)
  const right = drum ? s.end : edge(3)
  const start = reverse ? 1 - right : left
  const end = reverse ? 1 - left : right
  let loopIn = start,
    loopOut = start
  if (drum) {
    if (s.mode === 2) loopOut = end
  } else {
    const l = edge(1),
      r = edge(2)
    if (r > l && (l > 0 || r < 1)) {
      loopIn = clamp(reverse ? 1 - r : l, start, end)
      loopOut = clamp(reverse ? 1 - l : r, loopIn, end)
    }
  }
  return {
    start,
    end,
    loopIn,
    loopOut,
    reverse,
    speed: 2 ** ((drum ? s.pitch : note + 12 * (p.studyOctave ?? 0) - (p.sampleRoot ?? 60)) / 12),
    gain: drum ? s.gain : synthLevel(p),
    oneShot: drum && s.mode === 0,
  }
}
export function samplePosition(path: SamplePath, seconds: number, duration: number) {
  if (seconds < 0 || duration <= 0 || !Number.isFinite(seconds)) return undefined
  const { start, end, loopIn, loopOut, reverse, speed } = path
  let pos = start + (seconds * speed) / duration
  if (loopOut > loopIn && pos >= loopOut) pos = loopIn + mod(pos - loopIn, loopOut - loopIn)
  if (pos >= end) return undefined
  return reverse ? 1 - pos : pos
}
