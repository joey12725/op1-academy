import { describe, it, expect } from 'vitest'
import { estimatePulse, pulseAdvice } from '../src/lib/audioTiming'
import { analyze, excerptMeta } from '../src/audio/signal'
import type { TakeMeta } from '../src/lib/progress'

const beats = Array.from({ length: 16 }, (_, i) => i)
const guide = { beats, zero: 0.2, bpm: 80, ghost: true }
const times = beats.map((b) => 200 + b * 750)
describe('Timing from audio attacks', () => {
  it('makes no key or pitch claim and is robust to constant input latency', () => {
    const data = new Float32Array(44100 * 13)
    for (const t of times) {
      const onset = Math.round(44.1 * (t + 80))
      for (let i = 0; i < 2700; i++) data[onset + i] = Math.sin(0.185 * i) * Math.exp(-i / 900)
    }
    const result = estimatePulse(guide, analyze(data, 44100).onsetMs)!
    expect(result.count).toBe(16)
    expect(result.spread).toBeLessThan(12)
    expect(result.returnShift).toBeCloseTo(0)
    expect(result).not.toHaveProperty('matched')
  })
  it('can identify a late return, while allowing a missing attack', () => {
    const attacks = times.map((v, i) => v + 55 + (i >= 12 ? 88 : 0)).filter((_, i) => i !== 3)
    const result = estimatePulse(guide, attacks)!
    expect(result.returnShift).toBe(88)
    expect(pulseAdvice(result)).toContain('later')
    expect(result.deviation[3]).toBeNull()
  })
  it('avoids scoring silence, weak evidence and ambiguous attacks', () => {
    expect(estimatePulse(guide, [])).toBeUndefined()
    expect(estimatePulse(guide, [420, 870])).toBeUndefined()
    expect(
      estimatePulse(
        guide,
        times.flatMap((t) => [t, t + 221]),
      ),
    ).toBeUndefined()
    expect(estimatePulse({ ...guide, beats: [0, 0.04, 0.08] }, [10, 25, 44])).toBeUndefined()
    expect(estimatePulse({ ...guide, beats: [0, 0, 0, 1, 2] }, [200, 950, 1700])?.count).toBe(3)
  })
})
describe('Review boundaries', () => {
  const meta = {
    seconds: 140,
    practice: guide,
    notes: [0, 12.1, 13, 14.85, 15, 30].map((time) => ({ time, note: 60, length: 0.3, velocity: 0.5 })),
  } as TakeMeta
  it('rebases notes, trims held notes and discards other content', () => {
    const cropped = excerptMeta(meta, { start: 12.25, end: 15 })
    expect(cropped.notes).toHaveLength(3)
    expect(cropped.notes[0]).toMatchObject({ time: 0, heldAtStart: true })
    expect(cropped.notes[2].length).toBeCloseTo(0.15)
    expect(cropped.practice).toBeUndefined()
    expect(meta.notes).toHaveLength(6)
  })
  it('rejects reversed, out-of-bounds or oversized ranges', () => {
    for (const [start, end] of [
      [-1, 0],
      [4, 2],
      [NaN, 10],
      [0, 130],
      [120, 141],
    ])
      expect(() => excerptMeta(meta, { start, end })).toThrow()
  })
})
import { focusTimes } from '../src/audio/signal'
it('centers a movement on the paused time, inside the excerpt even near its ends', () => {
  for (const at of [0.03, 0.1, 2, 7.82, 7.89]) {
    const stamps = focusTimes(at, 7.9)
    expect(stamps).toHaveLength(9)
    expect(stamps).toContain(at)
    expect(stamps[0]).toBeGreaterThanOrEqual(0.02)
    expect(stamps[8]).toBeLessThanOrEqual(7.9)
    expect(stamps[8] - stamps[0]).toBeCloseTo(0.8)
  }
  expect(focusTimes(0, 0.04).every((t) => t >= 0.02 && t <= 0.04)).toBe(true)
})
