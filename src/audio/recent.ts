import type { TakeMeta } from '../lib/progress'

export const bufferSeconds = 64
export type SliceRequest = { bpm: number; bars: 1 | 2 | 4 | 8; downbeat?: number }
/** The backing has an audio-clock downbeat. Free playing has no known
 * downbeat, so return a duration in bars ending at the instant of capture. */
export function recentWindow(start: number, end: number, { bpm, bars, downbeat }: SliceRequest) {
  if (!Number.isFinite(start + end + bpm) || end <= start || bpm < 35 || bpm > 260) return
  const bar = 240 / bpm
  if (downbeat !== undefined) {
    const last = downbeat + Math.floor((end - downbeat) / bar) * bar
    const count = Math.min(bars, Math.floor((last - Math.max(start, downbeat)) / bar + 1e-5))
    if (count > 0) return { start: last - count * bar, end: last, aligned: true }
  }
  return { start: Math.max(start, end - bars * bar), end, aligned: false }
}
export class AudioRing {
  private data: Float32Array
  private length = 0
  private end = 0
  constructor(
    readonly rate: number,
    capacity = bufferSeconds,
  ) {
    this.data = new Float32Array(Math.round(rate * capacity))
  }
  push(block: Float32Array, at: number) {
    const size = this.data.length
    if (this.length && at !== this.end) {
      const gap = at - this.end
      // Under load an output callback can skip several render quanta.
      // Keep the clock and prior events. Only pad frames actually missed.
      if (gap > 0 && gap <= Math.min(size, this.rate * 0.5)) {
        const cursor = this.end % size
        this.data.fill(0, cursor, Math.min(size, cursor + gap))
        if (cursor + gap > size) this.data.fill(0, 0, cursor + gap - size)
        this.length = Math.min(size, this.length + gap)
      } else if (gap < 0 && -gap < block.length) {
        // Adjacent callbacks can also report an overlapping start frame.
        block = block.subarray(-gap)
        at = this.end
      } else if (gap === -block.length && at > 0) {
        return
      } else this.length = 0
    }
    const from = Math.max(0, block.length - size)
    const i = (at + from) % size
    const first = Math.min(block.length - from, size - i)
    this.data.set(block.subarray(from, from + first), i)
    if (first < block.length - from) this.data.set(block.subarray(from + first), 0)
    this.length = Math.min(size, this.length + block.length)
    this.end = at + block.length
  }
  get duration() {
    return this.length / this.rate
  }
  recent(options: SliceRequest) {
    const interval = recentWindow((this.end - this.length) / this.rate, this.end / this.rate, options)
    if (!interval) return
    const start = Math.round(interval.start * this.rate),
      stop = Math.round(interval.end * this.rate)
    const result = new Float32Array(stop - start),
      i = start % this.data.length
    const first = Math.min(this.data.length - i, result.length)
    result.set(this.data.subarray(i, i + first))
    if (first < result.length) result.set(this.data.subarray(0, result.length - first), first)
    return { start: start / this.rate, end: stop / this.rate, aligned: interval.aligned, pcm: result }
  }
}
type Hit = TakeMeta['notes'][number]
export function capturedHits(notes: Hit[], start: number, end: number): Hit[] {
  return notes.flatMap((note) => {
    const begin = Math.max(note.time, start)
    const stop = Math.min(end, note.time + note.length)
    return stop <= begin
      ? []
      : [
          {
            ...note,
            time: begin - start,
            length: stop - begin,
            ...(note.time < start ? { heldAtStart: true } : {}),
          },
        ]
  })
}
