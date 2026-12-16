import { arrange, makeSection, renderRate, tempoOf, type LoopSource } from './arrange'
import { foleySignal } from './crate'
import { clamp } from '../lib/music'

// Rehearse the return without borrowing the user's four tape buffers or changing M1.
export type ButtonEdge = { beat: number; down: boolean }
export type ReturnMix = {
  fixed: Float32Array
  movable: Float32Array
  ending: Float32Array
  section: string
  remove: boolean
  track: number
  parts: number
  unit: number
  start: number
  back: number
  key: 's4' | 's7'
  tailAt: number
  beats: number
  rate: number
}
export const fadeSeconds = 0.004
export const mixLabel = (mix: ReturnMix) => (mix.key === 's4' ? '4 · Break' : '7 · M1')
export function prepareReturn(s: LoopSource, keep: number, tag: number, rate = renderRate): ReturnMix {
  const bpm = tempoOf(s)
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 260)
    throw new Error('Check how many bars the recording contains in Listen, then try the transition again.')
  const parts = s.stems.length
  if (!parts) throw new Error('Choose a loop with audio first.')
  const layered = parts > 1
  const track = layered ? clamp(keep, 0, parts - 1) : -1
  const section = layered ? s.stems[track].name : 'A gap'
  const unit = 60 / bpm
  // A hook's identity includes its held fourth-bar ending. Keep the
  // shorter exercise for generic loops and the mixed Break lesson.
  const remove = layered && !!s.hook
  const span = remove ? clamp(s.bars, 1, 4) * 4 : 8
  const beats = span * 3
  const bars = Array.from({ length: 3 }, () => makeSection('Practice', span / 4))
  // Use one common scale for both buses. Pulling a fader must not raise the remaining signal.
  const full = arrange(s, bars, rate, false)
  const fixed = layered
    ? arrange(
        { ...s, stems: remove ? s.stems.filter((_, i) => i !== track) : [s.stems[track]] },
        bars,
        rate,
        false,
      )
    : new Float32Array(full.length)
  let peak = 0.68
  for (let i = 0; i < full.length; i++) peak = Math.max(peak, Math.abs(full[i]), Math.abs(fixed[i]))
  const gain = 0.84 / peak
  for (let i = 0; i < full.length; i++) {
    full[i] = (full[i] - fixed[i]) * gain
    fixed[i] *= gain
  }
  const ending = tag >= 0 ? foleySignal(tag, rate) : new Float32Array(0)
  const tailAt = Math.round((beats + 1) * unit * rate)
  return {
    fixed,
    movable: full,
    ending,
    track,
    parts,
    section,
    unit,
    remove,
    start: layered ? span : span * 2 - 2,
    back: span * 2,
    key: layered ? 's7' : 's4',
    tailAt,
    beats,
    rate,
  }
}
export const referenceEdges = (m: ReturnMix): ButtonEdge[] => [
  { beat: m.start, down: true },
  { beat: m.back, down: false },
]
export function heldAt(edges: ButtonEdge[], beat: number) {
  return edges.findLast((e) => e.beat <= beat)?.down ?? false
}
export function returnAudio(m: ReturnMix, edges: ButtonEdge[]) {
  const data = new Float32Array(m.ending.length ? m.tailAt + m.ending.length : m.fixed.length)
  const k = 1 - Math.exp(-1 / (m.rate * fadeSeconds))
  let gain = 1,
    next = 0,
    target = 1
  for (let i = 0; i < m.fixed.length; i++) {
    while (next < edges.length && edges[next].beat * m.unit * m.rate <= i)
      target = edges[next++].down ? 0 : 1
    data[i] = m.fixed[i] + m.movable[i] * gain
    gain += (target - gain) * k
  }
  for (let i = 0; i < m.ending.length; i++) data[m.tailAt + i] = m.ending[i] * 0.78
  return data
}

export function returnAdvice(m: ReturnMix, edges: ButtonEdge[]) {
  const back = m.back / 4 + 1
  const n = edges.findIndex((e) => e.down)
  if (n < 0)
    return (
      'The whole loop kept playing. Try holding ' + mixLabel(m) + ' until the start of bar ' + back + '.'
    )
  const press = edges[n].beat
  const release = edges.slice(n + 1).find((e) => !e.down)?.beat
  if (release === undefined || release >= m.beats)
    return (
      'You held the change through the ending. Let go on the first beat of bar ' +
      back +
      ' to bring the groove back.'
    )
  const delta = release - m.back,
    amount = Math.abs(delta)
  if (amount < 0.16)
    return Math.abs(press - m.start) < 0.25
      ? 'The return landed close to the first beat of bar ' + back + '. Try the same move without watching.'
      : 'You brought it back near the start of bar ' +
          back +
          '. Keep that return and try changing how long the break lasts.'
  const when =
    amount < 0.37
      ? 'a quarter beat'
      : amount < 0.73
        ? 'half a beat'
        : amount < 1.3
          ? 'one beat'
          : Math.round(amount * 2) / 2 + ' beats'
  return (
    'Your first return came about ' +
    when +
    ' ' +
    (delta < 0 ? 'before' : 'after') +
    ' bar ' +
    back +
    '. Listen again. Do you like the surprise, or would you try it right on one?'
  )
}
