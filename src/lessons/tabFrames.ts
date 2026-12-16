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
    last = -1
  // A busy tab can deliver the first few callbacks in a burst. Keep up to
  // two seconds of small previews within the same pixel budget as two large
  // ones. The encoder returns results in submission order.
  const queued: number[] = []
  const pixelBudget = 2 * 1280 * 960
  let pixels = 0
  let worker: Worker | undefined, timer: ReturnType<typeof setTimeout> | undefined
  let ready = false
  let drained: (() => void) | undefined
  let canvas: HTMLCanvasElement | undefined
  let stage: OffscreenCanvas | undefined

  function useFallback() {
    clearTimeout(timer)
    worker?.terminate()
    worker = undefined
    queued.length = pixels = 0
    drained?.()
  }
  function watchEncoder() {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(useFallback, 1800)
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
      worker.onmessage = ({ data }: MessageEvent<CameraFrame | 'ready'>) => {
        if (!worker) return
        if (data === 'ready') {
          ready = true
          return
        }
        if (!data.url) {
          useFallback()
          return
        }
        store(data)
        pixels -= queued.shift() ?? 0
        if (!queued.length) {
          clearTimeout(timer)
          drained?.()
        } else watchEncoder()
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
    if (queued.length)
      await new Promise<void>((resolve) => {
        drained = resolve
        clearTimeout(timer)
        // Sharing has stopped. Allow a short burst of already captured
        // pictures to finish encoding, especially the end of a rolling clip.
        timer = setTimeout(resolve, Math.min(2800, 550 + queued.length * 250))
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
          if (seconds < 0 || seconds - last < 0.155 || queued.length >= 12) continue
          if (!tail && (c.currentTime - start > 25.25 || frames.length >= 160)) break
          const { width, height } = previewDimensions(value)
          if (pixels + width * height > pixelBudget) continue
          last = seconds
          if (worker && ready) {
            try {
              // Keep the track's VideoFrame on this thread. Closing a tab or
              // timing out a busy encoder must never strand a camera buffer in
              // a worker queue. Only transfer the bounded preview surface.
              if (!stage || stage.width !== width || stage.height !== height)
                stage = new OffscreenCanvas(width, height)
              const ctx = stage.getContext('2d', { alpha: false })
              if (!ctx) throw Error()
              ctx.drawImage(value, 0, 0, width, height)
              const image = stage.transferToImageBitmap()
              try {
                worker.postMessage({ seconds, image }, [image])
              } finally {
                image.close()
              }
              queued.push(width * height)
              pixels += width * height
              if (queued.length === 1) watchEncoder()
              continue
            } catch {
              useFallback()
              stage = undefined
            }
          }
          // Capture right away, even if the worker is still starting. The
          // same path works on browsers without transferable bitmaps.
          canvas ??= document.createElement('canvas')
          if (canvas.width !== width) canvas.width = width
          if (canvas.height !== height) canvas.height = height
          const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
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
