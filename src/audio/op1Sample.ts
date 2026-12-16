import { clamp } from '../lib/music'
import type { Patch, Quad, Slice } from '../instrument/patches'

// The file uses a fixed six-second address space even when the sound
// is much shorter. The two sustain positions have a second fine word.
const full = 6 * 44100,
  unit = 32768
function dial(value: number | undefined, fallback = 0) {
  return Number.isInteger(value) && value! >= 0 && value! < unit ? value! : fallback
}
export function synthSettings(knobs: number[], base: number, frames: number) {
  if (
    !Number.isFinite(frames) ||
    frames <= 0 ||
    frames > full + 1 ||
    !Number.isFinite(base) ||
    base < 8 ||
    base > 16000 ||
    knobs.length < 4 ||
    knobs.slice(0, 4).some((v) => dial(v, -1) < 0)
  )
    return
  const edge = (i: number) => {
    const fine = i === 1 || i === 2 ? dial(knobs[i + 4]) / unit : 0
    const a = knobs[i] + fine
    return a >= unit - 1 ? 1 : clamp((a * full) / (unit * frames))
  }
  const start = edge(0),
    end = edge(3)
  if (end <= start) return
  const left = clamp(edge(1), start, end),
    right = clamp(edge(2), left, end)
  const sampleWindow: Quad = [start, left, right, end]
  const sampleRoot = 69 + 12 * Math.log2(base / 440)
  // Preserve the file's level as the trim for Academy's orange dial.
  const sampleGain = Math.min(5, (dial(knobs[7], 8192) / 8192) ** 2)
  return {
    sampleWindow,
    sampleRoot,
    sampleGain,
    params: sampleWindow.map((a) => Math.round(a * 99)) as Quad,
    alt: [0, 0, 0, 80] as Quad,
  }
}
export function synthKnobs(length: number, loopIn: number, loopOut: number, gain: number) {
  const loop = loopOut > loopIn
  // Positions refer to the printed, trimmed and possibly reversed audio.
  const words = (frame: number) => {
    const x = clamp(Math.round((frame * unit * unit) / full), 0, unit * unit - 1)
    return [Math.floor(x / unit), x % unit]
  }
  const [a, af] = words(loop ? loopIn : 0),
    [b, bf] = words(loop ? loopOut : 0)
  return [
    0,
    a,
    b,
    Math.min(unit - 1, Math.ceil((length * unit) / full)),
    12000,
    af,
    bf,
    Math.round(clamp(Math.sqrt(gain) * 8192, 0, unit - 1)),
  ]
}
export function synthLevel(p: Patch) {
  return p.sampleGain === undefined ? p.alt[3] / 99 : (p.sampleGain * p.alt[3]) / 80
}
// Copy only the supported per-key numeric fields. OG kit files typically
// have drum_version 2, with whole-semitone pitch quantization.
export function drumSettings(
  version: number,
  pitch: number,
  volume: number,
  reverse: number,
  mode: number,
): Pick<Slice, 'pitch' | 'gain' | 'reverse' | 'mode'> {
  const semis = Number.isInteger(pitch) && pitch >= -32768 && pitch < 32768 ? pitch / 512 : 0
  return {
    pitch: clamp(version < 3 ? Math.floor(semis) : semis, -24, 24),
    gain: Math.min(2, (dial(volume, 8192) / 8192) ** 2),
    reverse: dial(reverse) >= 16384,
    mode: dial(mode) >= 21888 ? 2 : dial(mode) >= 11008 ? 1 : 0,
  }
}
