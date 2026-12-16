import { describe, it, expect } from 'vitest'
import {
  tapeBar,
  speedChange,
  turnClock,
  beatMatch,
  externalClock,
  nudge,
  linkClock,
  pulseCount,
} from '../src/instrument/clock'
import { screenMovie } from '../src/instrument/movie'

describe('Tempo links on the original', () => {
  it('uses green for master/follower and Shift for the subdivision', () => {
    expect([0, 1, 2, 3, 4, 5, 6].map((mode) => turnClock(mode, 1, false))).toEqual([1, 2, 3, 5, 6, 5, 6])
    expect(turnClock(3, 1, true)).toBe(4)
    expect(turnClock(6, -1, true)).toBe(5)
    expect(turnClock(4, -1, false)).toBe(2)
    expect([0, 1, 2, 3, 4, 5, 6].map(pulseCount)).toEqual([0, 0, 0, 2, 4, 2, 4])
    expect([0, 1, 2, 3, 4, 5, 6].filter(beatMatch)).toEqual([1, 3, 4])
    expect([0, 1, 2, 3, 4, 5, 6].filter(externalClock)).toEqual([2, 5, 6])
    expect(linkClock(6, 'out')).toBe(4)
    expect(linkClock(1, 'in')).toBe(2)
    expect(linkClock(5, 'off')).toBe(0)
  })
  it('measures bars in tape seconds through both independent and linked speed changes', () => {
    const base = { bpm: 120, speed: 1 }
    expect(tapeBar(120, 0.5)).toBe(1)
    expect(tapeBar(120, 2)).toBe(4)
    expect(speedChange(base, 2, 0)).toEqual({ bpm: 120, speed: 2 })
    expect(speedChange(base, 2, 2)).toEqual({ bpm: 120, speed: 2 })
    for (const speed of [0.5, 0.75, 1, 1.25, 2]) {
      const linked = speedChange(base, speed, 1)
      expect(tapeBar(linked.bpm, linked.speed)).toBe(2)
      expect(tapeBar(linked.bpm, linked.speed) / 16).toBe(tapeBar(120, 1) / 16)
    }
  })
  it('moves one twenty-fourth of a beat without changing the tempo', () => {
    expect(nudge(1, 1, 120, 1)).toBeCloseTo(1 + 1 / 48)
    expect(nudge(1, -1, 60, 0.5)).toBeCloseTo(1 - 1 / 48)
    expect(screenMovie({ screen: 'Tempo', clock: 6, bpm: 150 }).sample(4).state.settings).toMatchObject({
      clock: 6,
      tempo: 150,
    })
  })
})
import { adjacentBar } from '../src/audio/loopQueue'
it('snaps bar arrows to the grid from a partial bar', () => {
  expect(adjacentBar(2.81, -1, 2, 360)).toBe(2)
  expect(adjacentBar(2.81, 1, 2, 360)).toBe(4)
  expect(adjacentBar(2.00001, -1, 2, 360)).toBe(0)
  expect(adjacentBar(1.99999, 1, 2, 360)).toBe(4)
  expect(adjacentBar(359, 1, 3, 360)).toBe(360)
})
