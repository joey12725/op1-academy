import { clamp } from '../lib/music'
import type { Quad } from '../instrument/patches'

// The dual-engine panels show seven regions around the cross-mod knob. These
// are listening models of the transitions. The original coefficients and
// routings are undocumented. All rows blend at their edges on held notes.
const mixtures = [
  // pitch modulation, amplitude modulation, carrier, second tone
  [0, 0, 1, 0.77],
  [0.13, 0.12, 1, 0.72],
  [0.37, 0.63, 0.74, 0.53],
  [0.05, 1.22, 0.13, 0.25],
  [1.5, 0.14, 0.87, 0.47],
  [2.7, 0.54, 0.6, 0.13],
  [5, 0.76, 0.53, 0.35],
  [7.7, 1.25, 0.22, 0.16],
]
export function dualMix(orange: number) {
  const v = clamp(orange / 99) * 7
  const i = Math.min(6, Math.floor(v))
  const [pitch, amplitude, one, two] = mixtures[i].map((n, j) => n + (v - i) * (mixtures[i + 1][j] - n))
  return { pitch, amplitude, one, two, zone: Math.round(v) }
}
export function dualEnvelope(blue: number, row: number) {
  // Both AD contours can move together or in contrary motion.
  const pos = clamp(blue / 99) * 4
  const depth = row ? [1, 0, -1, 0, 1] : [1, 1, 1, 0, -1]
  const i = Math.min(3, Math.floor(pos))
  return depth[i] + (pos - i) * (depth[i + 1] - depth[i])
}
export function dualTiming(white: number) {
  const dial = clamp(white / 99)
  return {
    attack: 0.002 + Math.max(0, (dial - 0.63) / 0.37) ** 2 * 0.52,
    decay: 0.016 + Math.min(1, dial / 0.72) ** 2 * 0.75,
  }
}
const waves = new WeakMap<BaseAudioContext, Map<number, PeriodicWave>>()
function wave(c: BaseAudioContext, green: number) {
  let table = waves.get(c)
  if (!table) {
    table = new Map()
    waves.set(c, table)
  }
  const idx = clamp(Math.round(green), 0, 99)
  const old = table.get(idx)
  if (old) return old
  const v = idx / 99
  const imag = new Float32Array(65)
  for (let i = 1; i < imag.length; i++) {
    const sine = +(i === 1),
      square = (i % 2) / i,
      saw = 1 / i
    imag[i] = v < 0.5 ? sine + (square - sine) * (2 * v) : square + (saw - square) * (v * 2 - 1)
  }
  const result = c.createPeriodicWave(new Float32Array(imag.length), imag)
  table.set(idx, result)
  return result
}
const secondPitch = (hz: number, value: number) => {
  const semis = value < 25 ? (value - 25) * 3 - 12 : Math.round((value - 50) * 0.49)
  return hz * 2 ** (semis / 12)
}
type MakeOsc = (
  w: PeriodicWave,
  hz: number,
  amount: number,
  to: AudioNode,
) => { o: OscillatorNode; g: AudioParam }
export function synthPair(
  c: BaseAudioContext,
  bus: AudioNode,
  osc: MakeOsc,
  hz: number,
  at: number,
  main: Quad,
  alt: Quad,
) {
  const connect = (to: AudioNode, value: number) => {
    const node = c.createGain()
    node.gain.value = value
    node.connect(to)
    return node
  }
  const mix = dualMix(main[3])
  const mainLevel = connect(bus, mix.one)
  const sideLevel = connect(bus, mix.two)
  const subsonic = c.createBiquadFilter()
  subsonic.type = 'highpass'
  subsonic.frequency.value = 18
  subsonic.connect(sideLevel)
  const source = connect(subsonic, 1)
  const first = osc(wave(c, main[1]), hz, 1, mainLevel)
  const second = osc(wave(c, alt[1]), secondPitch(hz, alt[0]), 1, source)
  const send = (dest: AudioParam, g: number) => {
    const amount = c.createGain()
    amount.gain.value = g
    source.connect(amount)
    amount.connect(dest)
    return amount.gain
  }
  const fm = send(first.o.frequency, mix.pitch * hz)
  const am = send(mainLevel.gain, mix.amplitude)
  // Changes while a note is down start at the current position in the
  // contour. Changing a waveform or the filter must not retrigger a pluck.
  function shape(g: AudioParam, depth: number, white: number, now: number) {
    const { attack, decay } = dualTiming(white)
    const scale = (v: number) => 0.29 + depth * (v - 0.5) * 0.53
    const elapsed = now - at
    const height = elapsed < attack ? elapsed / attack : Math.exp(-(elapsed - attack) / decay)
    const current = scale(height)
    if (now > at) {
      if (typeof g.cancelAndHoldAtTime === 'function') g.cancelAndHoldAtTime(now)
      else g.cancelScheduledValues(now)
      g.setTargetAtTime(current, now, 0.007)
    } else g.setValueAtTime(current, at)
    const resume = now + (now > at ? 0.022 : 0)
    if (resume < at + attack) {
      if (now > at) g.setValueAtTime(current, resume)
      g.linearRampToValueAtTime(scale(1), at + attack)
    }
    g.setTargetAtTime(scale(0), Math.max(resume, at + attack), decay)
  }
  shape(first.g, dualEnvelope(main[0], 0), main[2], at)
  shape(second.g, dualEnvelope(main[0], 1), alt[2], at)
  let a = [...main],
    b = [...alt]
  return (v: Quad, w: Quad) => {
    const now = Math.max(at, c.currentTime)
    if (a[1] !== v[1]) first.o.setPeriodicWave(wave(c, v[1]))
    if (b[1] !== w[1]) second.o.setPeriodicWave(wave(c, w[1]))
    if (b[0] !== w[0]) second.o.frequency.setTargetAtTime(secondPitch(hz, w[0]), now, 0.012)
    if (a[0] !== v[0] || a[2] !== v[2]) shape(first.g, dualEnvelope(v[0], 0), v[2], now)
    if (a[0] !== v[0] || b[2] !== w[2]) shape(second.g, dualEnvelope(v[0], 1), w[2], now)
    if (a[3] !== v[3]) {
      const next = dualMix(v[3])
      fm.setTargetAtTime(next.pitch * hz, now, 0.012)
      am.setTargetAtTime(next.amplitude, now, 0.012)
      mainLevel.gain.setTargetAtTime(next.one, now, 0.012)
      sideLevel.gain.setTargetAtTime(next.two, now, 0.012)
    }
    a = [...v]
    b = [...w]
  }
}
