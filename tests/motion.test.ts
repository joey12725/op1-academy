import { describe, it, expect } from 'vitest'
import { motionTimes, motionWindow } from '../src/lib/motion.mjs'
describe('motion in an approved excerpt', () => {
  it('slides the two-second window along either edge and keeps seeks bounded', () => {
    expect(motionWindow(0, 10)).toEqual({ start: 0, end: 2 })
    expect(motionWindow(10, 10)).toEqual({ start: 8, end: 10 })
    expect(motionWindow(4.25, 10)).toEqual({ start: 3.25, end: 5.25 })
    for (const seconds of [0.05, 0.31, 1.34, 2, 2.14, 90, 120])
      for (const t of [0, seconds / 2, seconds]) {
        const stamps = motionTimes(t, seconds, Math.max(0.05, seconds - 0.07))
        const w = motionWindow(t, seconds)
        expect(stamps.length).toBeGreaterThanOrEqual(1)
        expect(stamps.length).toBeLessThanOrEqual(18)
        expect(stamps.every((s, i) => s >= w.start && s < w.end && (!i || s > stamps[i - 1]))).toBe(true)
      }
  })
  it('rejects untrusted centers, unavailable media and excessive duration', () => {
    for (const t of [-0.01, NaN, Infinity, 3.1]) expect(() => motionWindow(t, 3)).toThrow()
    for (const duration of [0, -1, Infinity, 121]) expect(() => motionWindow(0, duration)).toThrow()
    expect(() => motionTimes(9, 10, 1)).toThrow()
  })
})
