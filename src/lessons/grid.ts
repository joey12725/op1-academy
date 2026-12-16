import { clamp } from '../lib/music'
type Onset = { beat: number; note: number; length: number }
// Select one source event per grid slot on a single line. If a passing
// note and the next downbeat collide, the event nearer the grid wins.
// A chord remains a group. Drums quantize each sound separately.
export function snap<T extends Onset>(
  notes: T[],
  beats: number,
  grid: number,
  drums: boolean,
  line = false,
) {
  const voices = new Map<number, Map<number, T>>()
  const single = !drums && (line || notes.every((h, i) => !i || h.beat > notes[i - 1].beat + 0.045))
  for (const h of notes) {
    const slot = clamp(Math.round(h.beat * grid) / grid, 0, Math.max(0, beats - 1 / grid))
    const key = single ? -1 : h.note
    const group = voices.get(slot) ?? new Map<number, T>()
    const previous = group.get(key)
    if (!previous || Math.abs(previous.beat - slot) > Math.abs(h.beat - slot)) group.set(key, h)
    voices.set(slot, group)
  }
  const entries = Array.from(voices).sort((a, b) => a[0] - b[0])
  return entries.flatMap(([beat, group], i) =>
    [...group.values()].map((note) => ({
      beat,
      note,
      limit: single ? (entries[i + 1]?.[0] ?? beats) - beat : beats - beat,
    })),
  )
}
