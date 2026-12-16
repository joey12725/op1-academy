import { afterEach, expect, test, vi } from 'vitest'
import { liveStills } from '../src/lessons/tabFrames'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function burst(displayWidth: number, displayHeight: number, ready = true) {
  const frames = [0, 0.05, ...Array.from({ length: 14 }, (_, i) => (i + 1) / 5)].map((t) => ({
    displayWidth,
    displayHeight,
    timestamp: Math.round(t * 1e6),
    close: vi.fn(),
  }))
  const cancelled = vi.fn()
  vi.stubGlobal(
    'MediaStreamTrackProcessor',
    class {
      readable = new ReadableStream({
        start(controller) {
          for (const f of frames) controller.enqueue(f)
        },
        cancel: cancelled,
      })
    },
  )
  const images: { width: number; height: number; close: ReturnType<typeof vi.fn> }[] = []
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        readonly width: number,
        readonly height: number,
      ) {}
      getContext() {
        return { drawImage: vi.fn() }
      }
      transferToImageBitmap() {
        const image = { width: this.width, height: this.height, close: vi.fn() }
        images.push(image)
        return image
      }
    },
  )
  const post = vi.fn()
  const terminate = vi.fn()
  let reply: (seconds: number) => void
  vi.stubGlobal(
    'Worker',
    class {
      onmessage?: (message: { data: 'ready' | { seconds: number; url: string } }) => void
      constructor() {
        if (ready) queueMicrotask(() => this.onmessage?.({ data: 'ready' }))
        reply = (seconds) => this.onmessage?.({ data: { seconds, url: 'data:image/jpeg;base64,QUs=' } })
      }
      postMessage = post
      terminate = terminate
    },
  )
  const clock = { currentTime: 0 }
  const capture = liveStills({} as MediaStreamTrack, clock as AudioContext)!
  // The callback is late. The audio clock has already advanced by the
  // duration of the queued video when the first read resolves.
  clock.currentTime = 2.8
  return { capture, cancelled, terminate, post, frames, images, reply: reply! }
}

test('a stalled encoder never owns the original track frames, even on cancellation', async () => {
  const { capture, post, images, frames, cancelled, terminate } = burst(3840, 2160)
  try {
    await vi.waitFor(() => expect(frames.at(-1)!.close).toHaveBeenCalledOnce())
    // Skip the second frame for cadence and stop at the pixel budget.
    expect(post).toHaveBeenCalledTimes(2)
    expect(images).toHaveLength(2)
    for (const [i, image] of images.entries()) {
      expect(image).toMatchObject({ width: 1280, height: 720 })
      expect(post).toHaveBeenNthCalledWith(i + 1, { seconds: i * 0.2, image }, [image])
      expect(image.close).toHaveBeenCalledOnce()
    }
    for (const frame of frames) expect(frame.close).toHaveBeenCalledOnce()
  } finally {
    capture.stop()
  }
  expect(cancelled).toHaveBeenCalledOnce()
  expect(terminate).toHaveBeenCalledOnce()
})

test('a slow worker start keeps the first pictures instead of losing the beginning of the phrase', async () => {
  vi.useFakeTimers()
  const drawImage = vi.fn()
  vi.stubGlobal('document', {
    createElement: () => ({
      getContext: () => ({ drawImage }),
      toDataURL: () => 'data:image/jpeg;base64,QUs=',
    }),
  })
  const { capture, post, frames } = burst(480, 240, false)
  await vi.advanceTimersByTimeAsync(0)
  const stills = await capture.finish()
  expect(stills[0].seconds).toBe(0)
  expect(stills.at(-1)?.seconds).toBe(2.8)
  expect(drawImage).toHaveBeenCalledTimes(15)
  expect(post).not.toHaveBeenCalled()
  for (const frame of frames) expect(frame.close).toHaveBeenCalledOnce()
})

test('a burst of small frames keeps its opening and the timeout measures inactivity', async () => {
  vi.useFakeTimers()
  const { capture, post, frames, terminate, reply } = burst(480, 240)
  await vi.advanceTimersByTimeAsync(0)
  expect(post).toHaveBeenCalledTimes(12)
  for (const frame of frames) expect(frame.close).toHaveBeenCalledOnce()
  for (let i = 0; i < 12; i++) {
    await vi.advanceTimersByTimeAsync(300)
    reply(i / 5)
  }
  expect(terminate).not.toHaveBeenCalled()
  const stills = await capture.finish()
  expect(stills.map((s) => s.seconds)).toEqual(Array.from({ length: 12 }, (_, i) => i / 5))
  expect(terminate).toHaveBeenCalledOnce()
})

test('stopping releases the source first, then drains the recorded end without waiting indefinitely', async () => {
  vi.useFakeTimers()
  const { capture, cancelled, terminate, reply } = burst(480, 240)
  await vi.advanceTimersByTimeAsync(0)
  const result = capture.finish()
  expect(cancelled).toHaveBeenCalledOnce()
  for (let i = 0; i < 12; i++) {
    await vi.advanceTimersByTimeAsync(150)
    reply(i / 5)
  }
  expect((await result).at(-1)?.seconds).toBe(2.2)
  expect(terminate).toHaveBeenCalledOnce()
  const stalled = burst(480, 240)
  await vi.advanceTimersByTimeAsync(0)
  const partial = stalled.capture.finish()
  await vi.advanceTimersByTimeAsync(3000)
  expect(await partial).toEqual([])
  expect(stalled.terminate).toHaveBeenCalledOnce()
})
