import { describe, expect, it } from 'vitest'
import {
  alignExample,
  clipLength,
  displayHz,
  exampleTime,
  filmFrame,
  ScreenRecorder,
  togglePair,
  type Pair,
} from '../src/instrument/screenFilm'

describe('short display recordings', () => {
  const jpeg = 'data:image/jpeg;base64,/9j/'
  it('keeps exact captured instants even across a stall and caps the duration and frame rate', () => {
    let counter = 0
    const shot = new ScreenRecorder('camera', () => jpeg + counter++)
    for (const t of [0, 0.02, 0.06, 0.07, 0.1, 0.123, 0.3, 0.29, 0.36, 1.81, 7.99, 8]) shot.push(t)
    const clip = shot.finish(9)
    expect(clip.duration).toBe(clipLength)
    expect(clip.frames.map((f) => f.at)).toEqual([0, 0.06, 0.123, 0.3, 0.36, 1.81, 7.99])
    expect(filmFrame(clip, 0.359).at).toBe(0.3)
    expect(filmFrame(clip, 0.36).url).toBe(jpeg + 4)
    expect(filmFrame(clip, 1.8).at).toBe(0.36)
    expect(filmFrame(clip, clipLength).at).toBe(7.99)
    expect(counter).toBe(clip.frames.length)
    const fast = new ScreenRecorder('file', () => jpeg)
    for (let i = 0; i < 8000; i++) fast.push(i / 1000)
    expect(fast.frames.length).toBeLessThanOrEqual(displayHz * clipLength)
  })
  it('rejects snapshots and caps the data stored for noisy sources', () => {
    const clip = new ScreenRecorder('guest', () => jpeg + 'a'.repeat(110000))
    clip.push(0)
    expect(() => clip.finish(1)).toThrow(/longer/)
    for (let i = 1; i < 80; i++) clip.push(i * 0.1)
    expect(clip.finish(8).frames.length).toBeLessThan(56)
    expect(() => new ScreenRecorder('camera', () => 'data:,').push(0)).toThrow()
  })
  it('locks the chosen phase when the example speed changes and wraps in both directions', () => {
    for (const rate of [0.25, 0.5, 1, 2]) {
      const offset = alignExample(3.51, 7.81, 0.44, rate)
      expect(exampleTime(3.51, 7.81, offset, rate)).toBeCloseTo(0.44)
      expect(exampleTime(3.51, 7.81 - 1 / rate, offset, rate)).toBeCloseTo(2.95)
    }
  })
  it('holds a chosen pair intact, sorts by the recording clock and drops a mark with a second tap', () => {
    const pick = (at: number): Pair => ({
      at,
      seconds: 4 - at,
      target: jpeg + at,
      crop: jpeg + 'crop' + at,
    })
    let list: Pair[] = []
    for (const i of [4, 2, 3, 1, 0, 5, 6]) list = togglePair(list, pick(i))
    expect(list.map((p) => p.at)).toEqual([0, 1, 2, 3, 4, 5])
    expect(list[2]).toEqual(pick(2))
    list = togglePair(list, { ...pick(2), seconds: 3.1 })
    expect(list.map((p) => p.at)).toEqual([0, 1, 3, 4, 5])
  })
})
import { moveHands } from '../src/instrument/moveHands'
import type { ScreenFilm } from '../src/instrument/screenFilm'
it('holds one finger on the first white key when the second Finger pattern joins and leaves', () => {
  const film: ScreenFilm = {
    origin: 'virtual',
    duration: 3,
    frames: [[], ['n0'], ['n0', 'n2'], ['n0'], [], ['shift', 'k3']].map((down, i) => ({
      at: i * 0.5,
      url: '',
      motion: { page: 'Finger', voice: 'drum', down, glow: [], angles: [], lineIn: false, octave: 0 },
    })),
  }
  const touched = (t: number) =>
    moveHands(film, t, [0, 0, 0, 0])
      .filter((g) => g.touch > 0.9)
      .map((g) => [g.key, g.hand, g.finger])
  const [first] = touched(0.8)
  expect(first[0]).toBe('n0')
  expect(touched(1.35)).toContainEqual(first)
  expect(touched(1.35)).toHaveLength(2)
  expect(touched(1.7)).toEqual([first])
  expect(touched(2.6)).toEqual([
    ['shift', 'L', 5],
    ['k3', 'R', 2],
  ])
})
