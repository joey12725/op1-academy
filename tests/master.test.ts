import { describe, it, expect } from 'vitest'
import { Dynamics, releaseMs } from '../src/audio/dynamics'
import { screenMovie } from '../src/instrument/movie'
import { screenDials } from '../src/instrument/machine'

const rate = 48000
const run = (stage: Dynamics, amount: number, time = 0.04, right?: number) => {
  const a = new Float32Array(Math.floor(rate * time)).fill(amount)
  const b = right === undefined ? undefined : new Float32Array(a.length).fill(right)
  const l = new Float32Array(a.length),
    r = new Float32Array(a.length)
  stage.render(a, b, l, r)
  return [l.at(-1)!, r.at(-1)!]
}
describe('stereo master', () => {
  it('trims left and right independently, without moving audio between channels', () => {
    const stage = new Dynamics(rate, [75, 25, 0, 0])
    expect(run(stage, 0.2, 0.1, -0.2)).toEqual([expect.closeTo(0.15), expect.closeTo(-0.05)])
    expect(stage.meter).toEqual({ left: expect.closeTo(0.15), right: expect.closeTo(0.05), reduction: 0 })
    stage.resetMeter()
    expect(run(stage, 0.3, 0.05, 0)[1]).toBe(0)
    expect(stage.meter.right).toBe(0)
    stage.set([0, 50, 0, 80])
    const [l, r] = run(stage, 0.15, 0.21, 0.16)
    expect(l).toBeCloseTo(0, 8)
    expect(r).toBeCloseTo(0.08, 5)
    const mono = new Dynamics(rate, [50, 50, 0, 20])
    expect(run(mono, 0.4)).toEqual([expect.closeTo(0.2), expect.closeTo(0.2)])
  })
  it('shows the release heard after a hit and keeps linked channels in proportion', () => {
    const response = (time: number) => {
      const stage = new Dynamics(rate, [80, 80, 80, time])
      run(stage, 0.96, 0.13, 0)
      expect(stage.meter.reduction).toBeGreaterThan(0.75)
      const [l, r] = run(stage, 0.02, 0.17, 0.01)
      expect(l).toBeCloseTo(2 * r, 4)
      return l
    }
    expect(response(0)).toBeGreaterThan(response(80) * 1.85)
    expect(releaseMs(80)).toBe(1300)
    const movie = screenMovie({ screen: 'Drive', turn: 'orange', values: [20, 45, 76, 80] })
    expect(screenDials(movie.sample(movie.duration * 0.85).state).values[3]).toBe('1300 ms')
  })
  it('makes the same relative change to both output settings when Shift is down', () => {
    const m = screenMovie({
      screen: 'Drive',
      turn: 'green',
      shift: true,
      from: 32,
      values: [55, 70, 15, 80],
    })
    expect(m.sample(0).state.settings.mix.master).toEqual([17, 32, 15, 80])
    expect(m.sample(m.duration * 0.8).state.settings.mix.master).toEqual([55, 70, 15, 80])
    expect(m.sample(0).state.settings.mix.master).toEqual([17, 32, 15, 80])
  })
  it('stays finite and bounded on a hot input, then returns to silence', () => {
    const m = new Dynamics(rate, [99, 99, 99, 99])
    run(m, 50)
    expect(m.meter.left).toBeLessThanOrEqual(1)
    expect(m.meter.right).toBeGreaterThan(0.9)
    m.resetMeter()
    expect(run(m, Number.NaN)).toEqual([0, 0])
    expect(m.meter.left).toBe(0)
  })
})
