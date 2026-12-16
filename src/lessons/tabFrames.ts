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
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })!
  const frames: CameraFrame[] = []
  const start = c.currentTime
  let base: number | undefined,
    offset = Infinity,
    total = 0,
    stopped = false
  const stop = () => {
    if (!stopped) {
      stopped = true
      void reader.cancel().catch(() => {})
    }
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
          // Delivery can pause during tab permission or a slow render. Preserve
          // intervals from the video track and use the least delayed observation
          // to anchor them to the recording clock, even when frame one was late.
          offset = Math.min(offset, c.currentTime - start - seconds)
          if (seconds < 0 || seconds - (frames.at(-1)?.seconds ?? -1) < 0.155) continue
          if (tail) {
            // Keep one frame of clock tolerance. The exact audio bounds are
            // applied once the worklet has delivered its final partial block.
            while (frames.length && (frames[0].seconds < seconds - tail - 0.2 || total > 31 * 1024 * 1024))
              total -= frames.shift()!.url.length
          } else if (c.currentTime - start > 25.25 || frames.length >= 160 || total > 32 * 1024 * 1024)
            break
          const scale = Math.min(1, 1280 / value.displayWidth, 960 / value.displayHeight)
          canvas.width = Math.max(1, Math.round(value.displayWidth * scale))
          canvas.height = Math.max(1, Math.round(value.displayHeight * scale))
          ctx.drawImage(value, 0, 0, canvas.width, canvas.height)
          const url = canvas.toDataURL('image/jpeg', 0.78)
          if (url.startsWith('data:image/jpeg;') && url.length < 980000) {
            total += url.length
            frames.push({ seconds, url })
          }
        } finally {
          value.close()
        }
      }
    } catch {
      // A user may stop sharing at any time. The recorded sound can still be used.
    } finally {
      stop()
      reader.releaseLock()
    }
  }
  void collect()
  return { stop }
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
