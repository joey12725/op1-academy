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
  const left = drum ? s.start : p.params[0] / 99
  const right = drum ? s.end : p.params[3] / 99
  const start = reverse ? 1 - right : left
  const end = reverse ? 1 - left : right
  let loopIn = start,
    loopOut = start
  if (drum) {
    if (s.mode === 2) loopOut = end
  } else {
    const l = p.params[1] / 99,
      r = p.params[2] / 99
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
    speed: 2 ** ((drum ? s.pitch : note - 60) / 12),
    gain: drum ? s.gain : p.alt[3] / 99,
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
