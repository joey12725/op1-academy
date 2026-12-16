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
import { moveHands, sampledContacts } from '../src/instrument/moveHands'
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
    moveHands(film, t)
      .filter((g) => g.touch > 0.9)
      .map((g) => [g.key, g.hand, g.finger])
  const [first] = touched(0.8)
  expect(first[0]).toBe('n0')
  expect(touched(1.35)).toContainEqual(first)
  expect(touched(1.35)).toHaveLength(2)
  expect(touched(1.7)).toEqual([first])
  expect(touched(2.6)).toEqual([
    ['shift', 'L', 1],
    ['k3', 'R', 2],
  ])
})

it('keeps the panel edges of two fast taps and an overlapping Shift, turn and keyboard phrase after 8 seconds', () => {
  const panel = new ScreenRecorder('virtual', () => 'data:image/jpeg;base64,/9j/')
  const record = (t: number, down: string[], angle?: number) => {
    expect(panel.push(t, true)).toBe(true)
    panel.frames.at(-1)!.motion = {
      page: 'String',
      voice: 'synth',
      down,
      glow: [],
      angles: [angle ?? 0, 0, 0, 0],
      dial: angle !== undefined ? 'k0' : undefined,
      direction: 1,
      lineIn: false,
      octave: 0,
    }
  }
  record(0, [])
  record(9, ['n5'])
  record(9.015, [])
  record(9.032, ['n5'])
  record(9.051, [])
  record(11, ['shift'])
  record(11.1, ['shift', 'n12'], 0.53)
  record(11.7, ['shift', 'n12'], 0.91)
  record(11.95, [])
  record(179.9, [])
  expect(panel.push(180)).toBe(false)
  const movie = panel.finish(185)
  expect(movie.duration).toBe(180)
  const contacts = sampledContacts(movie)
  expect(contacts.filter((c) => c.key === 'n5').map((c) => [c.from, c.until])).toEqual([
    [9, 9.015],
    [9.032, 9.051],
  ])
  const touches = moveHands(movie, 11.5).filter((c) => c.touch > 0.95)
  expect(touches.map((t) => t.key)).toEqual(expect.arrayContaining(['shift', 'k0', 'n12']))
  expect(touches.filter((t) => t.key === 'k0').map((t) => t.finger)).toEqual([1, 2])
})
it('covers three minutes of regular virtual panel sampling and does not change the camera limit', () => {
  const virtual = new ScreenRecorder('virtual', () => 'data:image/jpeg;base64,' + 'A'.repeat(18000))
  for (let i = 0; i < 180 * 16; i++) expect(virtual.push(i / 16)).toBe(true)
  const film = virtual.finish(180)
  expect(film.duration).toBe(180)
  expect(film.frames).toHaveLength(2880)
  const camera = new ScreenRecorder('camera', () => 'data:image/jpeg;base64,/9j/')
  expect(camera.push(9)).toBe(false)
})

it('keeps both fingers on a dial from grip through release and eases the sampled turn', () => {
  const film: ScreenFilm = {
    origin: 'virtual',
    duration: 1,
    frames: [0, 0.2, 0.4, 0.6, 0.8].map((at, i) => ({
      at,
      url: '',
      motion: {
        page: 'String',
        voice: 'synth',
        down: i >= 1 && i <= 3 ? ['k0'] : [],
        glow: [],
        angles: [i >= 2 ? 0.6 : 0],
        lineIn: false,
        octave: 0,
        dial: i === 2 ? 'k0' : undefined,
      },
    })),
  }
  const turns = sampledContacts(film)
  expect(turns).toHaveLength(1)
  const [dial] = turns
  expect([dial.from, dial.until]).toEqual([0.2, 0.8])
  expect(dial.turn!(0.3)).toBe(0)
  expect(dial.turn!(0.43)).toBeCloseTo(0.3)
  expect(dial.turn!(0.7)).toBeCloseTo(0.6)
  for (const t of [0.3, 0.45, 0.7])
    expect(
      moveHands(film, t)
        .filter((g) => g.key === 'k0' && g.touch > 0.9)
        .map((g) => g.finger),
    ).toEqual([1, 2])
})
