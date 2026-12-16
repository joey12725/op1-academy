import { samplePath } from './readHead'
import { synthSettings, synthKnobs, drumSettings } from './op1Sample'
import { renderOffline } from './offline'
import { clamp } from '../lib/music'
import type { Patch, Slice } from '../instrument/patches'

// Original OP-1, mono 16-bit PCM. The drum engine addresses the full 12-second
// memory even when the AIFF contains only a short recording.
const rate = 44100
const maxPoint = 2147483646
const frames = 12 * rate
export const patchName = (name: string) => name.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 10) || 'NewSound'
export type DrumPositions = { start: number; end: number }[]
const text = (v: DataView, o: number, n: number) => String.fromCharCode(...new Uint8Array(v.buffer, o, n))
const vector = (a: unknown, n: number) =>
  Array.isArray(a) && a.length === n && a.every(Number.isFinite) ? (a as number[]) : undefined

/** Bound the optional JSON before parsing. Do not merge file-supplied objects into a patch. */
function settings(data: ArrayBuffer, seconds: number): Record<string, unknown> | undefined {
  const view = new DataView(data)
  if (
    data.byteLength < 38 ||
    text(view, 0, 4) !== 'FORM' ||
    !['AIFF', 'AIFC'].includes(text(view, 8, 4)) ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    seconds > 12.001
  )
    return
  for (let i = 12; i + 8 <= data.byteLength;) {
    const len = view.getUint32(i + 4),
      end = i + 8 + len
    if (end > data.byteLength) break
    if (text(view, i, 4) === 'APPL' && len >= 6 && len < 32768 && text(view, i + 8, 4) === 'op-1') {
      try {
        const json = new TextDecoder().decode(new Uint8Array(data, i + 12, len - 4))
        const obj = JSON.parse(json.slice(0, json.lastIndexOf('}') + 1))
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
      } catch {
        return
      }
    }
    i = end + (len % 2)
  }
}

function positions(obj: Record<string, unknown>, seconds: number) {
  const starts = vector(obj.start, 24),
    ends = vector(obj.end, 24),
    total = Math.round(seconds * rate)
  if (
    obj.type !== 'drum' ||
    !starts ||
    !ends ||
    !total ||
    starts.some(
      (s, i) =>
        !Number.isInteger(s) ||
        s < 0 ||
        s > maxPoint + 1 ||
        !Number.isInteger(ends[i]) ||
        ends[i] < s ||
        ends[i] > maxPoint + 1,
    )
  )
    return
  const convert = (at: number) => Math.round((at * frames) / maxPoint)
  return starts.map((s, i) => {
    const lo = clamp(convert(s), 0, total - 1)
    const hi = clamp(convert(ends[i]) + 1, lo + 1, total)
    return { start: lo / total, end: hi / total }
  })
}

export function readPositions(data: ArrayBuffer, seconds: number): DrumPositions | undefined {
  const obj = settings(data, seconds)
  return obj && positions(obj, seconds)
}
export function readDrum(data: ArrayBuffer, seconds: number): Slice[] | undefined {
  const obj = settings(data, seconds)
  if (!obj) return
  const slices = positions(obj, seconds)
  if (!slices) return
  const row = (key: string) => vector(obj[key], 24) ?? []
  const pitch = row('pitch'),
    volume = row('volume'),
    reverse = row('reverse'),
    mode = row('playmode')
  return slices.map((s, i) => ({
    ...s,
    ...drumSettings(obj.drum_version === 3 ? 3 : 2, pitch[i], volume[i], reverse[i], mode[i]),
  }))
}
export function readSynth(data: ArrayBuffer, seconds: number) {
  const obj = settings(data, seconds)
  if (obj?.type !== 'sampler') return
  const knobs = vector(obj.knobs, 8)
  if (!knobs) return
  return synthSettings(
    knobs,
    typeof obj.base_freq === 'number' ? obj.base_freq : 440 * 2 ** (-9 / 12),
    Math.round(seconds * rate),
  )
}

export function aiff(mono: Float32Array, patch?: Record<string, unknown>) {
  if (!mono.length || mono.length > rate * 360)
    throw Error('Choose from one sample to six minutes of audio.')
  const json = patch ? new TextEncoder().encode(JSON.stringify(patch)) : undefined
  const payload = json ? 4 + json.length + (json.length % 2) : 0
  const sound = 38 + (payload ? 8 + payload : 0)
  const bytes = new ArrayBuffer(sound + 16 + mono.length * 2),
    v = new DataView(bytes)
  const mark = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  mark(0, 'FORM')
  v.setUint32(4, bytes.byteLength - 8)
  mark(8, 'AIFF')
  mark(12, 'COMM')
  v.setUint32(16, 18)
  v.setUint16(20, 1)
  v.setUint32(22, mono.length)
  v.setUint16(26, 16)
  // 80-bit extended float, 44100 = 1.3458251953125 * 2^15
  v.setUint16(28, 0x400e)
  v.setUint16(30, 0xac44)
  if (json) {
    mark(38, 'APPL')
    v.setUint32(42, payload)
    mark(46, 'op-1')
    new Uint8Array(bytes, 50, json.length).set(json)
    if (json.length % 2) v.setUint8(50 + json.length, 10)
  }
  mark(sound, 'SSND')
  v.setUint32(sound + 4, mono.length * 2 + 8)
  for (let i = 0; i < mono.length; i++)
    v.setInt16(sound + 16 + i * 2, Math.round(clamp(mono[i], -1, 1) * 32767))
  return new Blob([bytes], { type: 'audio/aiff' })
}

export async function resample44100(raw: Float32Array, sourceRate: number) {
  if (sourceRate === rate) return raw
  const length = Math.round((raw.length * rate) / sourceRate)
  if (!length) throw Error('Choose a longer recording.')
  const context = new OfflineAudioContext(1, length, rate)
  const buffer = context.createBuffer(1, raw.length, sourceRate)
  buffer.getChannelData(0).set(raw)
  const src = context.createBufferSource()
  src.buffer = buffer
  src.connect(context.destination)
  src.start()
  return (await renderOffline(context)).getChannelData(0)
}
function common(name: string) {
  return {
    name: patchName(name),
    octave: 0,
    fx_active: false,
    fx_type: 'delay',
    fx_params: Array(8).fill(8000),
    lfo_active: false,
    lfo_type: 'tremolo',
    lfo_params: [16000, 16000, 16000, 16000, 0, 0, 0, 0],
  }
}
export function drumAIFF(pcm: Float32Array, name: string, slices: DrumPositions) {
  if (slices.length !== 24 || pcm.length > frames)
    throw Error('An original OP-1 kit needs 24 keys and at most 12 seconds.')
  const point = (n: number) => Math.floor((n * maxPoint) / frames)
  const pairs = slices.map(({ start, end }) => {
    if (!Number.isFinite(start + end) || start < 0 || end > 1 || start >= end)
      throw Error('Check the slice boundaries before exporting.')
    const first = Math.min(pcm.length - 1, Math.round(start * pcm.length))
    const last = Math.max(first, Math.round(end * pcm.length) - 1)
    return [point(first), point(last)]
  })
  return aiff(pcm, {
    ...common(name),
    type: 'drum',
    drum_version: 2,
    dyna_env: [0, 8192, 0, 8192, 0, 0, 0, 0],
    start: pairs.map((p) => p[0]),
    end: pairs.map((p) => p[1]),
    pitch: Array(24).fill(0),
    volume: Array(24).fill(8192),
    playmode: Array(24).fill(8192),
    reverse: Array(24).fill(8192),
  })
}

/** Print pitch, direction and gain into single hits. Share identical regions to save memory. */
export function printDrums(mono: Float32Array, slices: Slice[]) {
  const out = new Float32Array(frames),
    cache = new Map<string, { first: number; last: number }>()
  let cursor = 0
  const regions = slices.map((s) => {
    const start = clamp(Math.round(s.start * mono.length), 0, mono.length - 1)
    const end = clamp(Math.round(s.end * mono.length), start + 1, mono.length)
    const key = [start, end, s.pitch, s.reverse, s.gain].join('/')
    const cached = cache.get(key)
    if (cached) return cached
    const speed = 2 ** (s.pitch / 12)
    const count = Math.max(1, Math.round((end - start) / speed))
    if (cursor + count > frames)
      throw Error(
        'The edited hits need more than 12 seconds. Shorten a tail or choose the original slice positions.',
      )
    const first = cursor
    for (let i = 0; i < count; i++) {
      const seek = clamp(s.reverse ? end - 1 - i * speed : start + i * speed, start, end - 1)
      const a = Math.floor(seek),
        b = Math.min(a + 1, end - 1)
      out[cursor++] = (mono[a] + (mono[b] - mono[a]) * (seek - a)) * s.gain
    }
    const region = { first, last: cursor }
    cache.set(key, region)
    return region
  })
  let peak = 1
  for (let i = 0; i < cursor; i++) peak = Math.max(peak, Math.abs(out[i]))
  if (peak > 1) for (let i = 0; i < cursor; i++) out[i] /= peak
  return {
    pcm: out.slice(0, cursor),
    slices: regions.map(({ first, last }) => ({ start: first / cursor, end: last / cursor })),
  }
}
export function samplePatch(mono: Float32Array, p: Patch, print: boolean) {
  if (p.engine === 'Drum') {
    const kit = print ? printDrums(mono, p.slices) : { pcm: mono, slices: p.slices }
    return drumAIFF(kit.pcm, p.name, kit.slices)
  }
  if (p.engine !== 'Sampler' || mono.length > rate * 6)
    throw Error('Use a synth sample of up to six seconds.')
  const path = samplePath(p, 60)
  const offset = Math.floor(path.start * mono.length + 1e-8)
  const end = Math.ceil(path.end * mono.length - 1e-8)
  const audio = path.reverse
    ? mono.slice(mono.length - end, mono.length - offset).reverse()
    : mono.slice(offset, end)
  const knobs = synthKnobs(
    audio.length,
    path.loopIn * mono.length - offset,
    path.loopOut * mono.length - offset,
    path.gain,
  )
  return aiff(audio, {
    ...common(p.name),
    type: 'sampler',
    synth_version: 1,
    base_freq: 440 * 2 ** (((p.sampleRoot ?? 60) - 69) / 12),
    adsr: [128, 4096, 32767, 5120, 4000, 64, 4000, 4000],
    knobs,
  })
}
