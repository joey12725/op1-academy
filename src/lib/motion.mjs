/**
 * Keep the second look inside the approved excerpt. All times are local to
 * the excerpt until the browser seeks the recording. The model can supply
 * only a center in seconds, never a URL, file ID or frame count.
 * @param {number} center
 * @param {number} duration
 */
export function motionWindow(center, duration) {
  if (
    !Number.isFinite(duration) ||
    duration < 0.05 ||
    duration > 120.001 ||
    !Number.isFinite(center) ||
    center < 0 ||
    center > duration
  )
    throw new RangeError('Choose a moment inside the selected clip.')
  const start = Math.max(0, Math.min(center - 1, duration - 2))
  return { start, end: Math.min(duration, start + 2) }
}

/** @param {number} center @param {number} duration @param {number} seekLimit */
export function motionTimes(center, duration, seekLimit) {
  const window = motionWindow(center, duration)
  const start = Math.max(window.start, 0.02)
  const end = Math.min(window.end - 0.001, seekLimit, duration - 0.001)
  if (!(end > start)) throw new Error('The video ends before this movement. Try a shorter excerpt.')
  // Use at most 18 views. Avoid duplicate seeks for very short gestures.
  const n = Math.min(18, Math.max(1, Math.ceil((end - start) * 12)))
  return Array.from({ length: n }, (_, i) => start + ((i + 0.5) / n) * (end - start))
}
