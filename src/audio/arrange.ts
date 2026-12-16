import { clamp, mod } from '../lib/music'
export const renderRate = 32000
export type Stem = { name: string; mono: Float32Array; rate: number; offset?: number; gain?: number }
export type LoopSource = {
  id: string
  origin?: string
  hook?: { low: number; recordedDrums: boolean }
  name: string
  stems: Stem[]
  bars: number
  seconds: number
  start: number
}
export const moves = {
  full: 'Play through',
  gap: 'Leave a gap',
  repeat: 'Repeat the last slice',
  intro: 'Loop one fragment',
  reverse: 'Reverse the last beat',
  dark: 'Darken the sound',
  thin: 'Thin the low end',
  rest: 'Rest for a section',
  tail: 'Leave an echo tail',
} as const
export type Section = {
  id: string
  name: string
  bars: number
  move: keyof typeof moves
  amount: number
  mute: number[]
  liveEnding?: true
  energy?: number
  tension?: number
  note?: string
}
export type Plan = {
  coldSource?: string
  waiting?: boolean
  lastPerformance?: string
  sections: Section[]
  aim: string
  prediction: string
  reflection: string
  next: string
  mission: number
  cues: { bar: number; text: string }[]
  hidden: boolean
  attempts: {
    at: number
    source: string
    hinted: boolean
    note: string
    takeId?: string
    mission?: number
    turn?: string
    action?: string
  }[]
  peeked?: boolean
  turn?: string
  action?: string
  rating?: string
  location?: 'hardware' | 'tape' | 'sketch'
}
export const makeSection = (name: string, bars: number): Section => ({
  name,
  bars,
  move: 'full',
  amount: 1,
  mute: [],
  id: crypto.randomUUID(),
})
export function initialPlan(bars: number): Plan {
  return {
    sections: [makeSection('Groove', bars), makeSection('Leave', bars), makeSection('Return', bars)],
    prediction: '',
    aim: '',
    reflection: '',
    next: '',
    mission: 0,
    cues: [
      { bar: 1, text: '' },
      { bar: bars + 1, text: '' },
      { bar: bars * 2 + 1, text: '' },
      { bar: bars * 3 + 1, text: '' },
    ],
    hidden: false,
    attempts: [],
  }
}
export const barCount = (sections: Section[]) => sections.reduce((n, s) => n + s.bars, 0)
export const sourceLength = (stems: Stem[]) => Math.max(0, ...stems.map((s) => s.mono.length / s.rate))
export const tempoOf = (source: LoopSource) => (240 * source.bars) / source.seconds
export const durationOf = (s: LoopSource, sections: Section[]) => (s.seconds * barCount(sections)) / s.bars
export function inferBars(duration: number, bpm: number) {
  return clamp(Math.round((duration * bpm) / 240), 1, 32)
}
// Nothing in the sound analysis decides how intense a section feels. These values are listener reports.
export function curvePoints(sections: Section[], metric: 'energy' | 'tension') {
  let bar = 0
  const count = barCount(sections)
  return sections.map((s, i) => {
    const point = { i, x: (bar + s.bars / 2) / count, y: s[metric] }
    bar += s.bars
    return point
  })
}
export function sliceAt(data: Float32Array, position: number) {
  if (position < 0 || position >= data.length) return 0
  const at = Math.floor(position)
  return data[at] + ((data[at + 1] ?? data[at]) - data[at]) * (position - at)
}
function echoTail(data: Float32Array, from: number, to: number, delay: number) {
  const size = to - from
  const offset = to - Math.floor(Math.min(delay * 2, size * 0.65))
  for (let i = offset; i < to; i++) {
    const d = i - offset
    data[i] = d < delay * 0.12 ? data[i] * (1 - d / (delay * 0.12)) : 0
    if (i - delay >= from) data[i] += data[i - delay] * 0.46
  }
}
/** Render in one pass, with one fixed master gain across sections and short anti-click ramps at edit points. */
export function arrange(source: LoopSource, sections: Section[], rate = renderRate, normalize = true) {
  const duration = durationOf(source, sections)
  if (!Number.isFinite(duration) || duration <= 0 || duration > 360.001)
    throw new Error('Keep the sketch within six minutes. Shorten a section or trim the loop.')
  const dst = new Float32Array(Math.round(rate * duration))
  const barSeconds = source.seconds / source.bars
  const beat = (barSeconds * rate) / 4
  const loop = source.seconds * rate
  let bars = 0,
    peak = 0
  const fade = Math.max(1, Math.round(rate * 0.002))
  for (const section of sections) {
    const from = Math.round(bars * barSeconds * rate)
    bars += section.bars
    const to = Math.round(bars * barSeconds * rate)
    const n = to - from
    const active = source.stems.filter((_, i) => !section.mute.includes(i))
    const size = Math.min(n, Math.max(1, Math.round(section.amount * beat)))
    let low = 0
    const smooth = 1 - Math.exp((-2 * Math.PI * (section.move === 'thin' ? 305 : 720)) / rate)
    const gap = section.move === 'gap' ? size : 0
    const last = n - gap
    const edit = Math.max(0, n - Math.round(beat))
    for (let j = 0; j < last; j++) {
      let cursor = j
      let mask = 1
      if (section.move === 'rest') break
      if (section.move === 'reverse' && j >= edit) cursor = n - 1 - (j - edit)
      if (section.move === 'intro') cursor = j % size
      if (section.move === 'repeat' && j >= n - size * 2)
        cursor = (n - 2 * size >= 0 ? n - 2 * size : 0) + mod(j - n, size)
      const pos = cursor % loop
      let signal = 0
      for (const stem of active) {
        const t = source.start + pos / rate - (stem.offset ?? 0)
        signal += sliceAt(stem.mono, t * stem.rate) * (stem.gain ?? 1)
      }
      if (section.move === 'dark' || section.move === 'thin') {
        low += (signal - low) * smooth
        signal = section.move === 'dark' ? low : signal - low
      }
      if (section.move === 'reverse') mask = Math.min(mask, Math.abs(j - edit) / fade)
      if (section.move === 'repeat' && j >= n - size * 2)
        mask = Math.min(mask, mod(j - n, size) / fade, (size - mod(j - n, size)) / fade)
      if (section.move === 'intro') mask = Math.min(mask, cursor / fade, (size - cursor) / fade)
      mask = Math.min(mask, (j + 1) / fade, (last - j) / fade, (pos + 1) / fade, (loop - pos) / fade)
      dst[from + j] = signal * mask
    }
    if (section.move === 'tail') echoTail(dst, from, to, Math.max(1, Math.floor(beat * 0.75)))
    for (let i = from; i < to; i++) peak = Math.max(peak, Math.abs(dst[i]))
  }
  const gain = normalize ? 0.96 / Math.max(0.96, peak) : 1
  if (gain < 1) for (let i = 0; i < dst.length; i++) dst[i] *= gain
  return dst
}
// Compare versions at similar active levels. Exclude silence to preserve gaps, and never normalize individual sections.
export function activeLevel(data: Float32Array, rate = renderRate) {
  const block = Math.max(1, Math.round(rate * 0.05))
  let sum = 0,
    frames = 0
  for (let i = 0; i < data.length; i += block) {
    let energy = 0
    const end = Math.min(i + block, data.length)
    for (let j = i; j < end; j++) energy += data[j] ** 2
    if (energy / (end - i) > 1e-6) {
      sum += energy
      frames += end - i
    }
  }
  return Math.sqrt(sum / Math.max(1, frames))
}
export function matchLevel(a: Float32Array, b: Float32Array) {
  const x = activeLevel(a),
    y = activeLevel(b)
  const lowest = Math.min(x, y)
  if (!lowest) return [1, 1]
  return [lowest / x, lowest / y]
}
export function demoSource(bpm = 80): LoopSource {
  const rate = renderRate,
    beatSeconds = 60 / clamp(bpm, 35, 260),
    seconds = 16 * beatSeconds,
    bars = 4
  const stems = ['Kick & snare', 'Hats', 'Low notes', 'Question'].map((name) => ({
    name,
    rate,
    mono: new Float32Array(Math.ceil(rate * seconds)),
  }))
  let seed = 613
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    return seed / 2147483648
  }
  const sound = (part: number, beat: number, duration: number, gen: (t: number) => number) => {
    const at = Math.round(beat * beatSeconds * rate)
    for (let i = 0; i < duration * rate && at + i < rate * seconds; i++)
      stems[part].mono[at + i] += gen(i / rate) * clamp((duration - i / rate) * 100)
  }
  for (let i = 0; i < 16; i++) {
    if (i % 2 === 0)
      sound(
        0,
        i,
        0.44,
        (t) => 0.48 * Math.sin(2 * Math.PI * (53 * t + 2.5 * (1 - Math.exp(-48 * t)))) * Math.exp(-10 * t),
      )
    else
      sound(
        0,
        i,
        0.26,
        (t) => (0.22 * noise() + 0.12 * Math.sin(2 * Math.PI * 184 * t)) * Math.exp(-20 * t),
      )
    for (const offset of [0, 0.5]) {
      let prev = 0
      sound(1, i + offset, 0.113, (t) => {
        const v = noise(),
          h = v - prev
        prev = v
        return (offset ? 0.093 : 0.06) * h * Math.exp(-42 * t)
      })
    }
    if (i % 4 === 0 || i % 4 === 2) {
      const hz = i % 4 === 0 ? 65.4 : i < 12 ? 98 : 87.3
      sound(
        2,
        i,
        0.94,
        (t) =>
          0.22 *
          (Math.sin(2 * Math.PI * t * hz) + 0.6 * Math.sin(4 * Math.PI * t * hz)) *
          Math.exp(-2 * t) *
          clamp(t * 250),
      )
    }
    if (i % 4 < 3) {
      const hz = [261.63, 311.13, 392][i % 4]
      sound(
        3,
        i + 0.5,
        0.64,
        (t) =>
          0.127 *
          (Math.sin(2 * Math.PI * t * hz) + 0.25 * Math.sin(6 * Math.PI * t * hz)) *
          Math.exp(-6 * t) *
          clamp(t * 320),
      )
    }
  }
  return { name: 'Pocket study', id: 'demo', stems, bars, seconds, start: 0 }
}
