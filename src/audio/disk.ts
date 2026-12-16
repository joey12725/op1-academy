import { aiffHeader, decodeSamples, type AiffHeader } from './files'
import type { Stem } from './arrange'
import { clamp } from '../lib/music'

type Item = { file: File; name: string; track?: number }
export type DiskGroup = {
  kind: 'tape' | 'album' | 'drum' | 'synth' | 'sound'
  name: string
  items: Item[]
}
export type Envelope = { info: AiffHeader; seconds: number; peaks: Float32Array; first: number }
export type DiskPart = Item & Envelope
export type Span = { start: number; end: number }
export const peakRate = 200

/** Include only OP-1 audio from the selected copy. Never combine different backups. */
export function diskGroups(files: File[]): DiskGroup[] {
  const tapes = new Map<string, DiskGroup>()
  const roots = new Set<string>()
  const others: DiskGroup[] = []
  for (const file of files) {
    const path = (file.webkitRelativePath || file.name).replaceAll('\\', '/').split('/')
    if (!/\.aif[fc]?$/i.test(file.name) || path.some((x) => x.startsWith('.') || x === '__MACOSX')) continue
    const folder = path.slice(0, -1)
    const name = file.name.replace(/\.aif[fc]?$/i, '')
    const tape = name.match(/^track_([1-4])$/i)
    if (tape && (!folder.length || /^tape$/i.test(folder.at(-1)!))) {
      const key = folder.slice(0, -1).join('/')
      roots.add(key)
      const track = +tape[1]
      const group = tapes.get(key) ?? { kind: 'tape', name: 'Tape', items: [] as Item[] }
      if (group.items.some((t) => t.track === track))
        throw new Error(
          'Two copies of track ' + track + '. Choose the Tape files from one backup at a time.',
        )
      group.items.push({ file, track, name: 'Tape ' + track })
      group.items.sort((a, b) => a.track! - b.track!)
      tapes.set(key, group)
      continue
    }
    const side = name.match(/^side[_ -]?([ab])$/i)
    if (side && (!folder.length || /^album$/i.test(folder.at(-1)!))) {
      const title = 'Album · side ' + side[1].toUpperCase()
      roots.add(folder.slice(0, -1).join('/'))
      if (others.some((x) => x.kind === 'album' && x.name === title))
        throw new Error('Two copies of the same Album side. Choose one recording at a time.')
      others.push({ kind: 'album', name: title, items: [{ name: title, file }] })
      continue
    }
    const kind = folder.some((f) => /^drums?$/i.test(f))
      ? 'drum'
      : folder.some((f) => /^synth$/i.test(f))
        ? 'synth'
        : folder.length
          ? undefined
          : 'sound'
    if (kind) others.push({ kind, name, items: [{ file, name }] })
  }
  if (roots.size > 1)
    throw new Error('There are several backups here. Open just one OP-1 folder, or only its Tape folder.')
  const order = ['album', 'drum', 'synth', 'sound']
  const groups = [
    ...tapes.values(),
    ...others.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name)),
  ]
  if (!groups.length)
    throw new Error(
      'No OP-1 audio here. Select a Disk backup with a tape or album folder, or choose the .aif files directly.',
    )
  return groups
}

/** Scan one file at a time off the audio and UI threads. Retain 200 peaks/s, not the six-minute PCM. */
export async function inspectDiskPart(file: Blob): Promise<Envelope> {
  if (file.size > 100e6) throw new Error('Choose original OP-1 AIFFs under 100 MB per track.')
  const bytes = await file.arrayBuffer()
  const info = aiffHeader(bytes)
  const { rate, frames } = info
  const seconds = frames / rate
  if (seconds > 360.05 || seconds < 0.01 || frames > 18e6)
    throw new Error('Expected up to six minutes of audio from the original OP-1.')
  const peaks = new Float32Array(Math.ceil(seconds * peakRate))
  const block = Math.floor(rate * 2)
  for (let i = 0; i < frames; i += block) {
    const data = decodeSamples(bytes, info, info.offset + i * info.stride, Math.min(frames - i, block))
    for (let j = 0; j < data.length; j++) {
      const bin = Math.floor(((i + j) * peakRate) / rate)
      const v = Math.abs(data[j])
      if (v > peaks[bin]) peaks[bin] = v
    }
  }
  let max = 0
  for (const v of peaks) max = Math.max(max, v)
  const first = peaks.findIndex((v) => v >= Math.max(1 / 32768, max * 0.012)) / peakRate
  return { info, seconds, peaks, first }
}

// Locate possible starts after quiet stretches. Never infer a downbeat or tempo from amplitude.
export function soundIslands(parts: DiskPart[], gap = 1.5) {
  const seconds = Math.max(0, ...parts.map((x) => x.seconds))
  const peaks = new Float32Array(Math.ceil(seconds * peakRate))
  for (const p of parts) {
    let max = 0
    for (const v of p.peaks) max = Math.max(v, max)
    if (!max) continue
    for (let i = 0; i < p.peaks.length; i++) peaks[i] = Math.max(peaks[i], p.peaks[i] / max)
  }
  const found: Span[] = []
  for (let i = 0; i < peaks.length; i++) {
    if (peaks[i] < 0.012) continue
    const last = found.at(-1)
    const t = i / peakRate
    const end = Math.min(seconds, t + 1 / peakRate)
    if (!last || t - last.end >= gap) found.push({ start: t, end })
    else last.end = end
  }
  return found
}

export function diskRange(start: number, seconds: number, duration: number): Span {
  const length = clamp(seconds, Math.min(duration, 0.01), duration)
  start = clamp(start, 0, duration - length)
  return { start, end: start + length }
}

export async function diskStem(part: DiskPart, range: Span): Promise<Stem> {
  const { rate, frames, stride, offset } = part.info
  const a = Math.round(range.start * rate)
  const n = Math.round((range.end - range.start) * rate)
  if (
    !Number.isSafeInteger(n) ||
    n < 1 ||
    n > Math.ceil(rate * 360.05) ||
    !Number.isSafeInteger(a) ||
    a < 0
  )
    throw new Error('Choose a valid part of the recording.')
  const size = clamp(frames - a, 0, n)
  const data = await part.file.slice(offset + a * stride, offset + (a + size) * stride).arrayBuffer()
  const samples = decodeSamples(data, part.info, 0, size)
  const mono = size === n ? samples : new Float32Array(n)
  if (size !== n) mono.set(samples)
  return { name: part.name, rate, mono }
}

export async function diskStems(parts: DiskPart[], span: Span) {
  const stems: Stem[] = []
  for (const part of parts) stems.push(await diskStem(part, span))
  return stems
}

/** A mono study mix with a constant, conservative gain, preserving the balance between tracks. */
export function diskMix(stems: Stem[]) {
  if (!stems.length) throw new Error('Enable at least one track.')
  const { rate, mono: first } = stems[0]
  if (stems.length === 1) return { rate, mono: first }
  const mono = new Float32Array(first.length)
  for (const s of stems) {
    for (let i = 0; i < mono.length; i++)
      mono[i] += (s.mono[Math.round((i * s.rate) / rate)] ?? 0) / stems.length
  }
  return { mono, rate }
}
