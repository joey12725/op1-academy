import { clamp } from '../lib/music'
import type { Quad } from '../instrument/patches'

// Four operators, indexed by the colour of the ratio on the screen.
// -1 is a carrier. Other entries are the operator it modulates. Keeping
// edges descending makes it safe to crossfade layouts on a held note.
// The intermediate routes and depths are an independent approximation.
export const fmRouting: readonly Quad[] = [
  [-1, 0, 1, 2],
  [-1, 0, 1, 1],
  [-1, 0, 0, 1],
  [-1, 0, 0, 0],
  [-1, -1, 1, 2],
  [-1, -1, 0, 1],
  [-1, -1, 0, 0],
  [-1, -1, -1, 1],
  [-1, -1, -1, -1],
]
const cycles = [
  ['1/64', '3/32', '1/8', '5/16', '1/2', '5/8', '1', '2'],
  ['2', '1.5', '1', '1/2', '3/4', '1/4', '5/32', '1/32'],
  ['1/16', '2', '5/8', '4', '1.75', '7/16', '3.5', '1'],
]
const ratios = cycles.map((row) =>
  row.map((label) => {
    const [n, d = 1] = label.split('/').map(Number)
    return { label, ratio: n / d }
  }),
)

export const ratioIndex = (green: number) => clamp(Math.round((green * 511) / 99), 0, 511)
export const fmPosition = (index: number) => +((clamp(Math.round(index), 0, 511) * 99) / 511).toFixed(6)
export const fmLayout = (white: number) => clamp(Math.floor((white * 9) / 100), 0, 8)
export function fmShape(v: Quad) {
  const index = ratioIndex(v[1]),
    layout = fmLayout(v[2])
  const labels = ['B'],
    frequencies = [1]
  for (let i = 0; i < 3; i++) {
    const row = ratios[i][(index >> (6 - i * 3)) & 7]
    labels.push(row.label)
    frequencies.push(row.ratio)
  }
  const x = clamp(v[0] / 99),
    detune = (v[3] / 99) ** 1.65
  const to = fmRouting[layout]
  const carrier = [1, x * 0.58, x * 0.45, x * 0.37].map((g, i) => (to[i] < 0 ? g : 0))
  const norm = 0.94 / Math.hypot(...carrier)
  return {
    layout,
    labels,
    frequencies,
    to,
    cents: [2.5, -6, 16, -24].map((n) => n * detune),
    carrier: carrier.map((g) => g * norm),
    index: x * (0.35 + 6.5 * x * x),
    amount: x,
    detune,
  }
}
type Node = {
  o: OscillatorNode
  g: AudioParam
}
type Start = (type: 'sine', frequency: number, amount: number, dest: AudioNode, detune: number) => Node

export function fmVoice(
  c: BaseAudioContext,
  bus: AudioNode,
  start: Start,
  hz: number,
  v: Quad,
  at: number,
) {
  const shape = fmShape(v)
  const frequency = (n: number) => clamp(hz * n, 0.01, c.sampleRate * 0.45)
  // Leave all four oscillators running. A dial change slews gains rather
  // than cutting the note or restarting any operator's phase.
  const operators = shape.frequencies.map((ratio, i) =>
    start('sine', frequency(ratio), shape.carrier[i], bus, shape.cents[i]),
  )
  const sends: { from: number; to: number; amount: AudioParam }[] = []
  const gainFor = (s: ReturnType<typeof fmShape>, i: number, j: number) => {
    if (s.to[i] !== j) return 0
    return Math.min(c.sampleRate * 0.23, frequency(s.frequencies[i]) * s.index * (1 - i * 0.11))
  }
  for (const [i, op] of operators.entries()) {
    for (let j = 0; j < i; j++) {
      const node = c.createGain(),
        value = gainFor(shape, i, j)
      node.gain.setValueAtTime(value, at)
      if (value) node.gain.setTargetAtTime(value * 0.66, at, 0.08 + i * 0.033)
      op.o.connect(node)
      node.connect(operators[j].o.frequency)
      sends.push({ from: i, to: j, amount: node.gain })
    }
  }
  let last = shape
  return (params: Quad) => {
    const s = fmShape(params)
    const now = Math.max(c.currentTime, at)
    for (const [i, { o, g }] of operators.entries()) {
      if (last.frequencies[i] !== s.frequencies[i])
        o.frequency.setTargetAtTime(frequency(s.frequencies[i]), now, 0.012)
      if (last.cents[i] !== s.cents[i]) o.detune.setTargetAtTime(s.cents[i], now, 0.012)
      if (last.carrier[i] !== s.carrier[i]) g.setTargetAtTime(s.carrier[i], now, 0.012)
    }
    for (const { from, to, amount } of sends) {
      const previous = gainFor(last, from, to),
        next = gainFor(s, from, to)
      if (next !== previous) amount.setTargetAtTime(next * 0.66, now, 0.012)
    }
    last = s
  }
}
