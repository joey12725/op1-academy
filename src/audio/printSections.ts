import { arrange, durationOf, tempoOf, type LoopSource, type Section } from './arrange'
import {
  blockSize,
  printStart,
  printError,
  type TapeForm,
  type PrintedTape,
  type TapeLayout,
} from './tapeLayout'

/** Apply the same edit to each stem separately. A mute leaves blank
 * tape. The edit boundary is the same sample for all four tracks. */
export function planPrint(s: LoopSource, sections: Section[], layout: TapeLayout): TapeForm {
  const bpm = tempoOf(s)
  if (!Number.isFinite(bpm) || bpm < 35 || bpm > 260)
    throw new Error('Check the bar count in Listen. Virtual Tape needs a tempo from 35 to 260 BPM.')
  if (s.stems.length < 1 || s.stems.length > 4 || !sections.length)
    throw new Error('Choose one to four parts and at least one section.')
  if (layout.moving) throw new Error('Stop virtual Tape before adding the sketch.')
  const bar = 240 / bpm
  const offset = printStart(layout, bar)
  const total = durationOf(s, sections)
  if (!Number.isFinite(total) || total <= 0 || offset + total > layout.duration + 0.000001)
    throw new Error(
      'This sketch needs ' +
        Math.ceil(total) +
        ' s. About ' +
        Math.floor(Math.max(0, layout.duration - offset)) +
        ' s remain after the last recording. Shorten the sketch first.',
    )
  let bars = 0
  const parts = sections.map(({ name, bars: count, move, mute }, i) => {
    const start = offset + bar * bars
    bars += count
    const end = offset + bar * bars
    return {
      name: name.trim().slice(0, 48) || 'Part ' + (i + 1),
      bars: count,
      start,
      end,
      tracks: move === 'rest' ? [] : s.stems.flatMap((_, idx) => (mute.includes(idx) ? [] : [idx])),
    }
  })
  return { name: s.name.slice(0, 64), tracks: s.stems.map((t) => t.name.slice(0, 40)), bpm, parts }
}

export function printSections(
  s: LoopSource,
  sections: Section[],
  layout: TapeLayout,
  loop: PrintedTape['loop'],
): PrintedTape {
  const form = planPrint(s, sections, layout)
  const rate = layout.rate
  const at = Math.round(form.parts[0].start * rate)
  const sum = new Float32Array(Math.round(rate * durationOf(s, sections)))
  let peak = 0
  const tracks = s.stems.map((stem, t) => {
    const data = arrange(
      { ...s, stems: [stem] },
      sections.map((v) => ({ ...v, mute: v.mute.includes(t) ? [0] : [] })),
      rate,
      false,
    )
    const blocks = new Map<number, Float32Array>()
    let chunk: Float32Array | undefined
    for (let i = 0; i < data.length; i++) {
      const index = (i + at) % blockSize
      if (!index) chunk = undefined
      const sample = data[i]
      if (!sample) continue
      if (!chunk) {
        chunk = new Float32Array(blockSize)
        blocks.set(Math.floor((i + at) / blockSize), chunk)
      }
      chunk[index] = sample
      sum[i] += sample
      peak = Math.max(peak, Math.abs(sample))
    }
    return blocks
  })
  for (const sample of sum) peak = Math.max(peak, Math.abs(sample))
  if (!Number.isFinite(peak) || peak < 1e-7)
    throw new Error('The sketch is silent. Turn on at least one part before adding it.')
  if (peak > 0.96) {
    // One gain preserves the listener's intended changes in dynamics.
    const gain = 0.96 / peak
    for (const track of tracks)
      for (const block of track.values()) for (let i = 0; i < block.length; i++) block[i] *= gain
  }
  const result = { form, rate, tracks, loop }
  const problem = printError(result, layout)
  if (problem) throw new Error(problem)
  return result
}
