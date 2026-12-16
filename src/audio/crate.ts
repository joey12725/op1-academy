import { wave } from './files'
import { clamp } from '../lib/music'
import { analyze } from './signal'
import type { Slice } from '../instrument/patches'
let example: Float32Array | undefined
// The example OLED and the demo voice share one generated sample. It
// never reads a recording or microphone input from the learner.
export const exampleRate = 24000
export const exampleSignal = () => (example ??= foleySignal(3, exampleRate))
export const objects = ['Bottle pop', 'Tin lid', 'Paper rip', 'Spring', 'Cupboard', 'Rain stick']
// Short original foley studies. Each impact uses a fresh attack and resonant body.
export function foley(index: number, rate = 44100) {
  return wave([foleySignal(index, rate)], rate)
}
export function foleySignal(index: number, rate = 44100) {
  const mono = new Float32Array(Math.round(rate * [0.45, 1.8, 1.1, 1.6, 0.72, 1.45][index]))
  let seed = 8967
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  const tone = (start: number, freq: number, fall: number, gain: number, change = 0, speed = 1) => {
    for (let i = Math.round(start * rate); i < mono.length; i++) {
      const t = i / rate - start
      const phase = 2 * Math.PI * (freq * t + (change * (1 - Math.exp(-speed * t))) / speed)
      mono[i] += Math.sin(phase) * Math.exp(-fall * t) * gain * Math.min(1, Math.max(t * 3300, 0))
    }
  }
  const burst = (start: number, fall: number, gain: number, high = true) => {
    let prev = 0
    for (let i = Math.round(start * rate); i < mono.length; i++) {
      const t = i / rate - start,
        x = rand()
      mono[i] += (high ? x - prev : x * 0.17 + prev * 0.83) * gain * Math.exp(-fall * t)
      prev = high ? x : x * 0.17 + prev * 0.83
    }
  }
  if (index === 0) {
    burst(0, 140, 0.31)
    tone(0.004, 710, 22, 0.79, -550, 28)
    tone(0, 120, 30, 0.38, 33, 80)
  }
  if (index === 1) {
    burst(0, 95, 0.32)
    ;[613, 928, 1638, 2399, 2823, 3871, 4982].forEach((v, i) =>
      tone(0, v, 3 + i * 0.93, 0.31 / (1 + i * 0.27), 7, 6),
    )
  }
  if (index === 2)
    for (let i = 0; i < 67; i++)
      burst(i * 0.012 + Math.abs(rand()) * 0.009, 85 + 18 * rand(), 0.11 + rand() * 0.085)
  if (index === 3)
    for (let i = 0; i < 9; i++) {
      tone(0.13 * i, 313 - i * 9, 20, 0.52 / (1 + i * 0.27), -174 + 10 * i, 23)
      burst(0.13 * i, 70, 0.12 / (i + 1))
    }
  if (index === 4)
    for (const t of [0, 0.147, 0.22]) {
      const a = t ? 0.27 : 0.9
      burst(t, 46, a, false)
      tone(t, 83, 21, a * 0.55, 66, 53)
      tone(t, 510, 47, 0.32 * a)
    }
  if (index === 5)
    for (let i = 0; i < 146; i++) {
      const t = Math.abs(rand()) * 1.31
      burst(t, 346, 0.17 * Math.sin(t * 2.37))
      tone(t, 5800 + rand() * 1000, 279, 0.08)
    }
  let max = 0.01
  for (const x of mono) max = Math.max(max, Math.abs(x))
  for (let i = 0; i < mono.length; i++) mono[i] *= 0.91 / max
  return mono
}
export function splitSample(
  data: Float32Array,
  rate: number,
  mode: 'hits' | 'equal' | 'whole',
  count = 8,
): Slice[] {
  const starts = analyze(data, rate).onsetMs.map((n) => (n * 0.001 * rate) / data.length)
  let first = data.findIndex((v) => Math.abs(v) > 0.03)
  if (first < 0) first = 0
  const offset = clamp((first - rate * 0.006) / data.length, 0, 0.99)
  const points =
    mode === 'whole'
      ? [0]
      : mode === 'equal'
        ? Array.from({ length: count }, (_, i) => i / count)
        : [offset]
  if (mode === 'hits')
    for (const x of starts)
      if (x - points.at(-1)! > (0.092 * rate) / data.length && points.length < 24 && x < 0.99)
        points.push(x)
  return Array.from({ length: 24 }, (_, i) => {
    const k = i % points.length
    return { start: points[k], end: points[k + 1] ?? 1, reverse: false, gain: 0.9, pitch: 0, mode: 0 }
  })
}
