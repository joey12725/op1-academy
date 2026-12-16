import { test, expect } from 'vitest'
import { AudioRing, capturedHits, recentWindow } from '../src/audio/recent'
test('the end of an idea is the last complete downbeat when the backing runs', () => {
  expect(recentWindow(1, 33, { bpm: 80, bars: 4, downbeat: 2 })).toEqual({
    start: 20,
    end: 32,
    aligned: true,
  })
  expect(recentWindow(24, 33, { bpm: 80, bars: 4, downbeat: 2 })).toEqual({
    start: 26,
    end: 32,
    aligned: true,
  })
  expect(recentWindow(0, 2, { bpm: 80, bars: 4, downbeat: 1 })).toEqual({
    start: 0,
    end: 2,
    aligned: false,
  })
  expect(recentWindow(0, 22, { bpm: 80, bars: 4 })).toEqual({ start: 10, end: 22, aligned: false })
  expect(recentWindow(0, 0, { bpm: 80, bars: 4 })).toBeUndefined()
})
test('ring playback is chronological and never crosses a recording gap', () => {
  const ring = new AudioRing(4, 2)
  const settings = { bars: 2 as const, bpm: 120 }
  for (let i = 0; i < 13; i++) ring.push(Float32Array.of(i), i)
  expect(ring.duration).toBe(2)
  expect([...ring.recent(settings)!.pcm]).toEqual([5, 6, 7, 8, 9, 10, 11, 12])
  ring.push(Float32Array.of(20, 21), 20)
  expect([...ring.recent(settings)!.pcm]).toEqual([20, 21])
  ring.push(Float32Array.of(22, 23, 24, 25, 26, 27, 28, 29, 30, 31), 22)
  expect([...ring.recent(settings)!.pcm]).toEqual([24, 25, 26, 27, 28, 29, 30, 31])
  expect(ring.recent({ ...settings, downbeat: 6 })?.aligned).toBe(true)
})
test('notes sustained across the beginning are clipped without inventing an attack', () => {
  const hit = { note: 71, time: 1, velocity: 0.8, length: 2 }
  expect(
    capturedHits(
      [{ ...hit, time: 0 }, hit, { ...hit, time: 4, length: Infinity }, { ...hit, time: 5 }],
      2,
      5,
    ),
  ).toEqual([
    { ...hit, time: 0, length: 1, heldAtStart: true },
    { ...hit, time: 2, length: 1 },
  ])
})
