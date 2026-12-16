import type { Region, TapeState } from './tape'

export const blockSize = 16384
export type TapePart = { name: string; start: number; end: number; bars: number; tracks: number[] }
export type TapeForm = { name: string; tracks: string[]; parts: TapePart[]; bpm: number }
export type TapeLayout = { end: number; duration: number; rate: number; moving: boolean }
export type PrintedTape = {
  form: TapeForm
  rate: number
  tracks: Map<number, Float32Array>[]
  loop: 'first' | 'all'
}

export function remainingTape(s: TapeState, rate: number): TapeLayout {
  return {
    end: Math.max(0, s.form?.parts.at(-1)?.end ?? 0, ...s.regions.flat().map((r) => r.end)),
    duration: s.duration,
    moving: s.playing || s.recording || s.bouncing,
    rate,
  }
}

export function printStart(layout: TapeLayout, bar: number) {
  if (!layout.end) return 0
  // Keep every prior block intact. A bar line after the last occupied
  // block also gives the learner space between the old and new recordings.
  const after = Math.max(
    layout.end + 0.05,
    (Math.ceil((layout.end * layout.rate) / blockSize) * blockSize) / layout.rate,
  )
  return Math.ceil(after / bar) * bar
}

export function printError(print: PrintedTape, layout: TapeLayout) {
  if (layout.moving) return 'Stop virtual Tape before adding the sketch.'
  const { form, tracks, rate } = print
  const first = form.parts[0],
    last = form.parts.at(-1)
  if (
    rate !== layout.rate ||
    !first ||
    !last ||
    !tracks.length ||
    tracks.length > 4 ||
    tracks.length !== form.tracks.length ||
    !Number.isFinite(form.bpm) ||
    form.bpm <= 0 ||
    form.parts.length > 128
  )
    return 'Check the tracks and tempo before adding this sketch.'
  if (
    first.start < printStart(layout, 240 / form.bpm) - 0.5 / rate ||
    last.end > layout.duration + 0.001 / rate
  )
    return 'The whole sketch must fit after the last recording. Shorten a section or choose fewer bars.'
  for (const [i, part] of form.parts.entries()) {
    if (
      !Number.isFinite(part.start) ||
      !Number.isFinite(part.end) ||
      part.end <= part.start ||
      (i > 0 && part.start !== form.parts[i - 1].end) ||
      !part.tracks.every((n) => Number.isInteger(n) && n >= 0 && n < tracks.length)
    )
      return 'Check the length of each section.'
  }
  const low = Math.floor(Math.round(first.start * rate) / blockSize)
  const high = Math.ceil(Math.round(last.end * rate) / blockSize)
  for (const track of tracks)
    for (const [n, chunk] of track) {
      if (!Number.isInteger(n) || n < low || n >= high || chunk.length !== blockSize)
        return 'The tracks do not line up with this tape.'
    }
  return ''
}

export function printedRegions(parts: TapePart[], track: number): Region[] {
  return parts.filter((p) => p.tracks.includes(track)).map(({ start, end }) => ({ start, end }))
}
export function printBuffers(print: PrintedTape) {
  return print.tracks.flatMap((track) => Array.from(track.values(), (v) => v.buffer as ArrayBuffer))
}
