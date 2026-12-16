import { describe, it, expect } from 'vitest'
import { LastTurn, compressTrace, traceAt, type DialPoint } from '../src/instrument/dialTrace'
import { screenMovie, validVisual, type ScreenSpec } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
const settings = (n: number) => ({
  spec: { screen: 'Spring', values: [30, 20, 16, n] } as ScreenSpec,
  detail: 'This is private',
})
describe('Dial gestures in local screen examples', () => {
  it('captures a pause and a reversal even with identical start and end positions', () => {
    const r = new LastTurn()
    r.add(3, 100, settings(25), settings(60))
    r.add(3, 940, settings(60), settings(25))
    const example = r.example()!
    const spec = validVisual(example.spec)!
    expect(spec).toEqual({
      screen: 'Spring',
      turn: 'orange',
      from: 25,
      values: [30, 20, 16, 25],
      trace: [
        [0, 25],
        [90, 60],
        [840, 60],
        [930, 25],
      ],
    })
    const m = screenMovie(spec)
    expect(m.sample(0).state.patch.fx[3]).toBe(25)
    expect(m.sample(0.67).state.patch.fx[3]).toBe(60)
    expect(movieActor(m, 0.67, true, false).dial?.angle).toBeGreaterThan(0.5)
    expect(m.sample(1.6).state.patch.fx[3]).toBe(25)
    expect(m.sample(0.62).state.patch.fx[3]).toBe(60)
    r.add(3, 1050, settings(25), settings(27))
    expect(spec.trace).toHaveLength(4)
    r.clear()
    expect(r.example()).toBeUndefined()
  })
  it('bounds the raw history and preserves a tight corner in a long sweep', () => {
    const source: DialPoint[] = Array.from({ length: 701 }, (_, i) => [
      i * 7,
      Math.round((350 - Math.abs(i - 350)) / 4),
    ])
    const reduced = compressTrace(source)
    expect(reduced.length).toBeLessThanOrEqual(64)
    expect(traceAt(reduced, 2.72, 6)).toBeCloseTo(88, 0)
    const r = new LastTurn()
    for (let i = 1; i < 1200; i++) r.add(3, i * 9, settings((i - 1) % 70), settings(i % 70))
    const trace = validVisual(r.example()!.spec)!.trace!
    expect(trace.at(-1)![0]).toBeLessThanOrEqual(6000)
    expect(trace[0][0]).toBe(0)
  })
  it('discards unsupported timing, invalid values, stale endpoints and mismatched turns', () => {
    const r = new LastTurn()
    r.add(3, 100, settings(25), settings(60))
    const example = r.example()!.spec
    for (const trace of [
      [
        [1, 25],
        [40, 60],
      ],
      [
        [0, 25],
        [80, 60],
        [80, 60],
      ],
      [
        [0, 25],
        [100, 90],
      ],
      [
        [0, 0],
        [1, 60],
      ],
      [
        [0, 25],
        [9999, 60],
      ],
      [
        [0, 25],
        [1, -1],
        [2, 60],
      ],
    ]) {
      expect(validVisual({ ...example, trace })).toBeUndefined()
    }
    expect(validVisual({ ...example, turn: 'blue' })).toBeUndefined()
  })
})
import { screenScore } from '../src/instrument/screenScore'
it('sounds the middle of a brief pitch movement and animates those same practice hits', () => {
  const movie = screenMovie({
    screen: 'Drum',
    from: 50,
    turn: 'blue',
    values: [50, 0, 22, 0],
    trace: [
      [0, 50],
      [200, 75],
      [450, 50],
    ],
  })
  const score = screenScore(movie)
  expect(score.slice(0, 3).map((s) => s.patch.slices[0].pitch)).toEqual([0, 12, 0])
  for (const hit of score) {
    expect(hit.gate).toBeGreaterThan(0)
    expect(movie.sample(hit.at + 0.005).state.keys.size).toBe(1)
  }
})
