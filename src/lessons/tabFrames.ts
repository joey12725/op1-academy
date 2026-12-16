import { previewDimensions } from './frameSize'
import type { CameraFrame, ReviewRange } from '../audio/signal'

// A tab capture offers a live WebRTC track. WebM recorded from this track
// is often not frame-accurately seekable. Keep a short, local series of JPEG
// previews with their media timestamps. Never retain the whole tab video.
type Frames = new (input: { track: MediaStreamTrack; maxBufferSize: number }) => {
  readable: ReadableStream<VideoFrame>
}

export function liveStills(track: MediaStreamTrack, c: AudioContext, tail?: number) {
  const Processor = (globalThis as typeof globalThis & { MediaStreamTrackProcessor?: Frames })
    .MediaStreamTrackProcessor
  if (!Processor) return
  let reader: ReadableStreamDefaultReader<VideoFrame>
  try {
    reader = new Processor({ track, maxBufferSize: 1 }).readable.getReader()
  } catch {
    return
  }
  const frames: CameraFrame[] = []
  let base: number | undefined,
    offset = Infinity,
    total = 0,
    stopped = false,
    pending = 0,
    last = -1
  let worker: Worker | undefined, timer: ReturnType<typeof setTimeout> | undefined
  let drained: (() => void) | undefined
  let canvas: HTMLCanvasElement | undefined

  function useFallback() {
    clearTimeout(timer)
    worker?.terminate()
    worker = undefined
    pending = 0
    drained?.()
  }
  function store({ seconds, url }: CameraFrame) {
    if (!url.startsWith('data:image/jpeg;') || url.length >= 980000) return
    if (tail) {
      // Leave one frame of clock tolerance. The exact audio bounds are
      // applied after the worklet delivers its final partial block.
      while (
        frames.length &&
        (frames[0].seconds < seconds - tail - 0.2 || total + url.length > 32 * 1024 * 1024)
      )
        total -= frames.shift()!.url.length
    } else if (frames.length >= 160 || total + url.length > 32 * 1024 * 1024) return
    total += url.length
    frames.push({ seconds, url })
  }
  if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
    try {
      worker = new Worker(new URL('./tab.worker.ts', import.meta.url), { type: 'module' })
      worker.onerror = worker.onmessageerror = useFallback
      worker.onmessage = ({ data }: MessageEvent<CameraFrame>) => {
        if (!worker) return
        if (!data.url) {
          useFallback()
          return
        }
        store(data)
        pending--
        if (pending === 0) {
          clearTimeout(timer)
          drained?.()
        }
      }
    } catch {
      useFallback()
    }
  }

  const start = c.currentTime
  const cancel = () => {
    if (stopped) return
    stopped = true
    void reader.cancel().catch(() => {})
  }
  const stop = () => {
    cancel()
    useFallback()
  }
  const finish = async () => {
    cancel()
    if (pending)
      await new Promise<void>((resolve) => {
        drained = resolve
        clearTimeout(timer)
        timer = setTimeout(resolve, 550)
      })
    useFallback()
    return frames
      .map((f) => ({ ...f, seconds: Math.round((f.seconds + offset) * 1000) / 1000 }))
      .filter((f) => f.seconds >= 0)
  }

  const collect = async () => {
    try {
      while (!stopped) {
        const { done, value } = await reader.read()
        if (done) break
        try {
          if (stopped) break
          base ??= value.timestamp
          const seconds = (value.timestamp - base) / 1e6
          // Anchor video to the least delayed observation of the recording
          // clock, before any transfer, resizing or encoding latency.
          offset = Math.min(offset, c.currentTime - start - seconds)
          if (seconds < 0 || seconds - last < 0.155 || pending >= 2) continue
          if (!tail && (c.currentTime - start > 25.25 || frames.length >= 160)) break
          last = seconds
          if (worker) {
            try {
              worker.postMessage({ seconds, frame: value }, [value])
              pending++
              if (pending === 1) timer = setTimeout(useFallback, 1800)
              continue
            } catch {
              useFallback()
            }
          }
          // Some browsers expose a track processor but cannot transfer
          // VideoFrame objects to workers. Use a single reusable canvas.
          canvas ??= document.createElement('canvas')
          const { width, height } = previewDimensions(value)
          if (canvas.width !== width) canvas.width = width
          if (canvas.height !== height) canvas.height = height
          const ctx = canvas.getContext('2d', { alpha: false })!
          ctx.drawImage(value, 0, 0, width, height)
          store({ seconds, url: canvas.toDataURL('image/jpeg', 0.78) })
        } finally {
          value.close()
        }
      }
    } catch {
      // A user may stop sharing at any time. The recorded sound can still be used.
    } finally {
      cancel()
      reader.releaseLock()
    }
  }
  void collect()
  return { stop, finish }
}

export function frameGaps(frames: CameraFrame[], range: ReviewRange) {
  const inside = frames.filter((f) => f.seconds >= range.start && f.seconds < range.end)
  if (!inside.length)
    return 'No video frames landed in the selection. Try another section or use the audio.'
  let gap = 0,
    where = 0,
    prior = range.start
  for (const stamp of [...inside.map((f) => f.seconds), range.end]) {
    if (stamp - prior > gap) {
      gap = stamp - prior
      where = prior - range.start
    }
    prior = stamp
  }
  if (gap < 0.51 && inside.length >= Math.floor((range.end - range.start) * 3)) return
  const message =
    gap >= 0.51
      ? 'The tab skipped ' +
        gap.toFixed(1) +
        ' seconds of pictures at ' +
        where.toFixed(1) +
        ' s in this excerpt.'
      : 'The tab captured only ' + inside.length + (inside.length === 1 ? ' frame.' : ' frames.')
  return (
    message +
    ' Fast movements may be missing. Use the audio for timing, or import the video for a closer look.'
  )
}

export function pickStills(frames: CameraFrame[], range: ReviewRange, attacks: number[], close = false) {
  const length = range.end - range.start
  const allowed = frames.filter((f) => f.seconds >= range.start && f.seconds < range.end)
  if (close && allowed.length <= 10)
    return allowed.map((f) => ({
      url: f.url,
      seconds: Math.round((f.seconds - range.start) * 1000) / 1000,
    }))
  const count = Math.min(
    10,
    Math.max(close ? Math.min(8, allowed.length) : 1, Math.ceil(length * 2)),
    allowed.length,
  )
  const selected: CameraFrame[] = []
  for (let i = 0; i < count; i++) {
    const start = (i * length) / count,
      end = ((i + 1) * length) / count
    const at = (start + end) / 2
    const hits = attacks.filter((t) => Math.abs(at - t) < 0.14 && t >= start && t < end)
    const goal = hits.sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0] ?? at
    const within = allowed.filter((f) => f.seconds - range.start >= start && f.seconds - range.start < end)
    const near = within.sort(
      (a, b) => Math.abs(a.seconds - range.start - goal) - Math.abs(b.seconds - range.start - goal),
    )[0]
    if (near)
      selected.push({ url: near.url, seconds: Math.round((near.seconds - range.start) * 1000) / 1000 })
  }
  return selected
}
