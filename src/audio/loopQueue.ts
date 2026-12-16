import { clamp, mod } from '../lib/music'
import type { TapeState } from './tape'

export type LoopMove = -1 | 1 | 'jump' | 'cancel' | LoopWindow
export type LoopWindow = { start: number; end: number }

/** A Shift-arrow press during playback moves a pair of brackets by
 * a whole loop. The audio thread applies the move at the wrap, even if
 * it falls in the middle of a processing block. */
export function queueLoop(s: TapeState, move: LoopMove): Partial<TapeState> {
  if (move === 'cancel' || !s.loop || !s.playing || s.manual || s.bouncing || s.singlePass)
    return { queued: undefined }
  const length = s.outPoint - s.inPoint
  if (length < 0.00999) return { queued: undefined }
  if (typeof move === 'object') {
    // A UI tap can arrive after Stop, a seek, or a change of brackets.
    const { start, end } = move
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end > s.duration + 1e-6 ||
      Math.abs(end - start - length) > 1e-6 ||
      s.recording
    )
      return {}
    return { queued: Math.abs(s.inPoint - start) < 1e-6 ? undefined : { start, end } }
  }
  if (move === 'jump') {
    if (!s.queued) return {}
    const { start, end } = s.queued
    // At a boundary, defer to render's wrap so the worklet can account
    // for the fractional overshoot even when playback is backwards.
    if (s.position < s.inPoint || s.position >= s.outPoint) return {}
    return {
      inPoint: start,
      outPoint: end,
      position: start + mod(s.position - s.inPoint, length),
      queued: undefined,
    }
  }
  const from = s.queued?.start ?? s.inPoint
  const start = from + move * length
  if (start < -1e-6 || start + length > s.duration + 1e-6) return {}
  if (Math.abs(start - s.inPoint) < 1e-6) return { queued: undefined }
  return { queued: { start: Math.max(0, start), end: Math.min(s.duration, start + length) } }
}

export function clearsQueue(change: Partial<TapeState>) {
  return (
    change.playing === false ||
    change.loop !== undefined ||
    change.inPoint !== undefined ||
    change.outPoint !== undefined ||
    change.position !== undefined ||
    change.manual === true
  )
}

/** Bar jumps from the middle of a measure land on a bar line. Allow a
 * small tolerance for round trips through sample positions. */
export function adjacentBar(position: number, direction: number, bar: number, duration: number) {
  if (!Number.isFinite(bar) || bar <= 0) return position
  const unit = position / bar
  const at = Math.abs(unit - Math.round(unit)) < 0.0001 ? Math.round(unit) : unit
  return clamp((direction > 0 ? Math.floor(at) + 1 : Math.ceil(at) - 1) * bar, 0, duration)
}
