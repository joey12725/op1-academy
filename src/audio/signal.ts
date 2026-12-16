import { renderOffline } from './offline'
import { motionTimes } from '../lib/motion.mjs'
import { clamp } from '../lib/music'
import { engine } from './engine'
import { decode, wave } from './files'
import type { Take } from './record'

export function analyze(mono: Float32Array, rate: number) {
  const block = Math.max(64, Math.round(rate * 0.01)),
    level: number[] = []
  let peak = 0,
    sum = 0,
    clipped = 0
  for (let i = 0; i < mono.length; i += block) {
    let energy = 0
    for (let j = i; j < Math.min(mono.length, i + block); j++) {
      const amplitude = Math.abs(mono[j])
      peak = Math.max(peak, amplitude)
      if (amplitude > 0.995) clipped++
      energy += amplitude ** 2
    }
    level.push(Math.sqrt(energy / block))
    sum += energy
  }
  const rms = Math.sqrt(sum / Math.max(1, mono.length))
  let prev = -100
  const onsets: number[] = []
  for (let i = 1; i < level.length; i++) {
    const avg = level.slice(Math.max(i - 10, 0), i).reduce((a, b) => a + b, 0) / Math.min(i, 10)
    if (
      level[i] > Math.max(0.008, avg * 1.63, rms * 0.45) &&
      level[i] > (level[i - 1] + 0.002) * 1.28 &&
      i - prev >= 7
    ) {
      onsets.push(Math.round(((i * block) / rate) * 1000))
      prev = i
    }
  }
  const db = (v: number) => Math.round(20 * Math.log10(Math.max(0.00001, v)))
  return {
    peakDb: db(peak),
    rmsDb: db(rms),
    clipPercent: Math.round((clipped * 10000) / mono.length) / 100,
    onsetMs: onsets.slice(0, 240),
  }
}
export const dataURL = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(new Error('Could not read the recording.'))
    reader.readAsDataURL(blob)
  })
export type CameraFrame = { seconds: number; url: string }
export type FrameCrop = { x: number; y: number; width: number; height: number }
export function cropStill(input: CanvasImageSource, width: number, height: number, crop?: FrameCrop) {
  const cnv = document.createElement('canvas'),
    c = cnv.getContext('2d')!
  const area = crop ?? { x: 0, y: 0, width: 1, height: 1 }
  const w = width * area.width,
    h = height * area.height
  const ratio = Math.min(1, 768 / w, 576 / h)
  cnv.width = Math.max(1, Math.round(w * ratio))
  cnv.height = Math.max(1, Math.round(h * ratio))
  c.drawImage(input, width * area.x, height * area.y, w, h, 0, 0, cnv.width, cnv.height)
  // Leave space for the whole approved clip and both movement windows
  // in one request, even when camera noise is hard to compress.
  for (const quality of [0.8, 0.67, 0.55]) {
    const url = cnv.toDataURL('image/jpeg', quality)
    if (url.length <= 375000) return url
  }
  return cnv.toDataURL('image/jpeg', 0.38)
}
export function still(video: HTMLVideoElement, seconds: number, crop?: FrameCrop): CameraFrame {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2 || video.seeking)
    throw new Error('Wait for the replay to load and pause where you want to look.')
  return {
    seconds: Math.round(seconds * 1000) / 1000,
    url: cropStill(video, video.videoWidth, video.videoHeight, crop),
  }
}
/** Short, evenly spaced views around one gesture. Keep the paused instant
 * in the selection near either end. Timestamps are relative to the excerpt. */
export function focusTimes(at: number, end: number) {
  const center = clamp(at, 0.02, end)
  const spacing = Math.min(0.1, Math.max(0.001, (end - 0.02) / 8))
  const before = Math.min(8, Math.floor((center - 0.02 + 0.0001) / spacing))
  const after = Math.min(8, Math.floor((end - center + 0.0001) / spacing))
  const first = Math.min(before, Math.max(4, 8 - after))
  const count = Math.min(9, first + 1 + after)
  return Array.from({ length: count }, (_, i) => clamp(center + (i - first) * spacing, 0.02, end))
}
export async function extractFrames(
  blob: Blob,
  seconds: number,
  hits: number[],
  offset = 0,
  signal?: AbortSignal,
  focus?: number,
  motion = false,
  crop?: FrameCrop,
) {
  const video = document.createElement('video')
  const once = (name: string) =>
    new Promise<void>((resolve, reject) => {
      function cleanup() {
        clearTimeout(timer)
        video.removeEventListener(name, ok)
        video.removeEventListener('error', bad)
      }
      function ok() {
        cleanup()
        resolve()
      }
      function bad() {
        cleanup()
        reject(new Error('The browser could not read camera frames. Try a new take or review audio only.'))
      }
      const timer = setTimeout(bad, 5200)
      video.addEventListener(name, ok)
      video.addEventListener('error', bad)
    })
  const url = URL.createObjectURL(blob)
  try {
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    const ready = once('loadeddata')
    video.src = url
    await ready
    signal?.throwIfAborted()
    const end = Math.max(
      0.05,
      Math.min(
        seconds - 0.07,
        Number.isFinite(video.duration) ? video.duration - offset - 0.05 : seconds - 0.07,
      ),
    )
    const times =
      focus === undefined
        ? Array.from({ length: Math.min(10, Math.max(3, Math.ceil(end * 2))) }, (_, i) => i)
        : motion
          ? motionTimes(focus, seconds, end)
          : focusTimes(focus, end)
    const frames: CameraFrame[] = []
    for (let i = 0; i < times.length; i++) {
      signal?.throwIfAborted()
      const t = ((i + 0.35) / times.length) * end
      const nearest = hits
        .filter((v) => Math.abs(v - t) < Math.min(0.14, (end / times.length) * 0.4))
        .sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0]
      const stamp = focus === undefined ? clamp(nearest ?? t, 0.02, end) : times[i]
      const waited = once('seeked')
      video.currentTime = offset + stamp
      await waited
      signal?.throwIfAborted()
      frames.push(still(video, stamp, crop))
    }
    return frames
  } finally {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
}
export type ReviewRange = { start: number; end: number }
export const reviewLimit = 120

/** Include sustained notes overlapping the excerpt but never unrelated note events. */
export function excerptMeta(meta: Take['meta'], range?: ReviewRange) {
  if (!range) return meta
  const { start, end } = range
  if (
    !Number.isFinite(start + end) ||
    start < 0 ||
    end - start < 0.05 ||
    end - start > reviewLimit + 0.001 ||
    end > meta.seconds + 0.001
  )
    throw Error('Select up to two minutes of this take.')
  const notes = meta.notes.flatMap((n) => {
    const t = Math.max(start, n.time),
      stop = Math.min(end, n.time + n.length)
    return stop <= t
      ? []
      : [{ ...n, time: t - start, length: stop - t, ...(n.time < start ? { heldAtStart: true } : {}) }]
  })
  return {
    ...meta,
    practice: undefined,
    notes,
    seconds: end - start,
    excerptStart: start,
    originalSeconds: meta.seconds,
  }
}

export async function mediaForReview(t: Take, range?: ReviewRange, chosen?: CameraFrame[]) {
  const c = engine.start()
  const meta = excerptMeta(t.meta, range)
  if (meta.seconds > reviewLimit + 0.001)
    throw new Error('Select up to two minutes to share. Nothing was sent.')
  const { mono: raw, rate } = await decode(c, t.audio)
  const mono = range ? raw.subarray(Math.ceil(rate * range.start), Math.floor(rate * range.end)) : raw
  if (!mono.length || mono.length / rate > reviewLimit + 0.2)
    throw new Error('Choose an excerpt within the recording. Nothing was sent.')
  const stats = analyze(mono, rate)
  if (stats.peakDb < -63 && !t.video)
    throw new Error(
      'This recording is nearly silent. Check your audio input or try the virtual OP-1. Nothing was sent.',
    )
  const frames = t.video ? chosen : undefined
  if (
    t.video &&
    (!frames?.length ||
      frames.length > 10 ||
      frames.some((f) => f.seconds < 0 || f.seconds > meta.seconds + 0.001))
  )
    throw new Error('Choose frames from the current excerpt before sending.')
  // Preserve the played audio. Speech transcription is used only for the separate talk button.
  const ctx = new OfflineAudioContext(1, Math.ceil((mono.length * 24000) / rate), 24000)
  const b = ctx.createBuffer(1, mono.length, rate)
  b.getChannelData(0).set(mono)
  const source = ctx.createBufferSource()
  source.buffer = b
  source.connect(ctx.destination)
  source.start()
  const rendered = await renderOffline(ctx)
  const audio = wave([rendered.getChannelData(0)], 24000)
  return {
    audio: (await dataURL(audio)).replace(/^data:audio\/([^;,]+);.*?base64,/, 'data:audio/$1;base64,'),
    frames,
    stats,
  }
}
