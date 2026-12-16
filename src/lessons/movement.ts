import { motionWindow } from '../lib/motion.mjs'
import {
  cropStill,
  extractFrames,
  type CameraFrame,
  type FrameCrop,
  type ReviewRange,
} from '../audio/signal'
import type { LocalMedia } from './media'

export type CloseLook = { center: number; from: number; to: number; frames: CameraFrame[] }
export type Inspector = (center: number, signal: AbortSignal) => Promise<CloseLook>

// A reader can never reach back to a live stream. It closes over exactly
// the file/ring buffer, crop and time bounds the learner has reviewed.
export function movementReader(
  media: LocalMedia,
  range: ReviewRange,
  duration: number,
  crop?: FrameCrop,
): Inspector {
  const limit = Math.min(30, range.end - range.start, duration)
  return async (center, signal) => {
    signal.throwIfAborted()
    const { start, end } = motionWindow(center, limit)
    const frames: CameraFrame[] = []
    if (media.liveFrames) {
      for (const frame of media.liveFrames) {
        const relative = frame.seconds - range.start
        const seconds = Math.round(relative * 1000) / 1000
        if (
          relative < start ||
          relative >= end ||
          seconds >= end ||
          seconds <= (frames.at(-1)?.seconds ?? -1)
        )
          continue
        signal.throwIfAborted()
        const view = new Image()
        view.src = frame.url
        await view.decode()
        signal.throwIfAborted()
        frames.push({ seconds, url: cropStill(view, view.naturalWidth, view.naturalHeight, crop) })
        if (frames.length >= 18) break
      }
    } else if (media.video) {
      frames.push(...(await extractFrames(media.video, limit, [], range.start, signal, center, true, crop)))
    }
    signal.throwIfAborted()
    return { center, from: start, to: end, frames }
  }
}
type LookRequest = { inspect: { ticket: string; center: number } }
export async function inspectClipMovement<T>(
  reader: Inspector,
  invoke: (watch: { ticket?: string; reads: CameraFrame[][] }) => Promise<T | LookRequest>,
  signal: AbortSignal,
  update?: (center: number, count: number) => void,
) {
  const looks: CloseLook[] = []
  const announced = new Set<string>()
  let ticket: string | undefined
  for (let n = 0; n <= 2; n++) {
    signal.throwIfAborted()
    const result = await invoke({ ticket, reads: looks.map((x) => x.frames) })
    signal.throwIfAborted()
    if (!result || typeof result !== 'object' || !('inspect' in result))
      return { result: result as T, looks }
    const next = result.inspect
    if (
      n === 2 ||
      !next ||
      typeof next.ticket !== 'string' ||
      announced.has(next.ticket) ||
      !Number.isFinite(next.center)
    )
      throw Error('Astra did not finish the movement review. Try the selected frames only.')
    ticket = next.ticket
    announced.add(ticket)
    update?.(next.center, n + 1)
    const look = await reader(next.center, signal)
    signal.throwIfAborted()
    looks.push(look)
  }
  throw Error('Try a shorter movement.')
}
