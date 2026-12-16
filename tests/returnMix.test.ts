import { it, expect, describe } from 'vitest'
import { prepareReturn, referenceEdges, returnAudio, returnAdvice, heldAt } from '../src/audio/returnMix'
import { returnScreen } from '../src/instrument/returnScreen'
import { type LoopSource } from '../src/audio/arrange'

const rate = 12000
function example(n = 2): LoopSource {
  return {
    id: 'a',
    name: 'practice',
    bars: 1,
    seconds: 2,
    start: 0,
    stems: Array.from({ length: n }, (_, i) => ({
      name: 'part ' + i,
      rate,
      mono: new Float32Array(2 * rate).fill(0.1 + 0.05 * i),
    })),
  }
}
describe('perform a breakdown', () => {
  it('keeps just the chosen part, then returns at the same level', () => {
    const source = example()
    const m = prepareReturn(source, 1, -1, rate)
    expect(m.key).toBe('s7')
    const events = referenceEdges(m)
    const audio = returnAudio(m, events)
    const at = (b: number) => audio[Math.round(b * m.unit * rate)]
    expect(at(6)).toBeCloseTo(at(18))
    expect(at(10) / at(6)).toBeCloseTo(0.6)
    expect(heldAt(events, 7.9)).toBe(false)
    expect(heldAt(events, 8)).toBe(true)
    expect(heldAt(events, 16)).toBe(false)
    expect(audio.length).toBe(12 * rate)
    const render = returnScreen(m, source)
    expect(render(11, true, true).tape.volumes).toEqual([0, 80, 0, 0])
    expect(render(17, false, true).tape.volumes).toEqual([80, 80, 0, 0])
    expect(source.stems[0].mono[0]).toBeCloseTo(0.1)
  })
  it('a mixed-only Break keeps time, leaves a real gap and waits a beat for the tag', () => {
    const s = example(1)
    const mix = prepareReturn(s, 0, 1, rate)
    const audio = returnAudio(mix, referenceEdges(mix))
    const at = (b: number) => audio[Math.round(b * mix.unit * rate)]
    expect(mix.key).toBe('s4')
    expect(at(13)).toBeGreaterThan(0.05)
    expect(at(15)).toBeLessThan(0.00001)
    expect(at(17)).toBeCloseTo(at(13))
    expect(at(24.5)).toBe(0)
    expect(Math.max(...audio.slice(mix.tailAt, mix.tailAt + 500))).toBeGreaterThan(0.1)
    const render = returnScreen(mix, s)
    expect(render(15, true, true).tape.break).toBe(true)
    expect(render(17, false, true).tape.break).toBe(false)
  })
  it('renders what the player actually held, even across two short presses', () => {
    const mix = prepareReturn(example(1), -1, -1, rate)
    const edges = [
      { beat: 2, down: true },
      { beat: 3, down: false },
      { beat: 14, down: true },
      { beat: 15, down: false },
    ]
    const audio = returnAudio(mix, edges)
    const at = (b: number) => audio[Math.round(b * mix.unit * rate)]
    expect(at(2.5)).toBeLessThan(0.001)
    expect(at(14.5)).toBeLessThan(0.001)
    expect(at(15.5)).toBeGreaterThan(0.05)
    expect(returnAdvice(mix, edges)).toContain('before')
    expect(returnAdvice(mix, [{ beat: 5, down: true }])).toContain('through the ending')
    expect(returnAdvice(mix, [])).toContain('whole loop')
    expect(returnAdvice(mix, referenceEdges(mix))).toContain('close to')
  })
  it('never gains up a cancelling pair of loud stems or renders an invalid tempo', () => {
    const s = example()
    s.stems[0].mono.fill(-1.9)
    s.stems[1].mono.fill(2)
    const mix = prepareReturn(s, 1, -1, rate)
    expect(returnAudio(mix, referenceEdges(mix))[rate * 5]).toBeCloseTo(0.84)
    expect(() => prepareReturn({ ...s, seconds: 0 }, 0, 0)).toThrow(/bars/)
  })
})
it('removes only the chosen part for the full four bars of a recorded hook', () => {
  const source = example(3)
  Object.assign(source, { hook: { low: 50, recordedDrums: true }, bars: 4, seconds: 8 })
  for (const [i, stem] of source.stems.entries()) {
    stem.mono = new Float32Array(8 * rate).fill(0.1 + 0.05 * i)
    if (i === 0) stem.mono.fill(0.22, 6 * rate)
  }
  const m = prepareReturn(source, 2, -1, rate)
  expect(m).toMatchObject({ remove: true, start: 16, back: 32, beats: 48 })
  const edges = referenceEdges(m)
  const result = returnAudio(m, edges)
  expect(result.length).toBe(rate * 24)
  const at = (s: number) => result[Math.round(s * rate)]
  expect(at(7)).toBeGreaterThan(at(1))
  expect(at(7)).toBeCloseTo(at(23))
  expect(at(15) / at(7)).toBeCloseTo(0.37 / 0.57)
  const screen = returnScreen(m, source)
  expect(screen(29, true, true).tape.volumes).toEqual([80, 80, 0, 0])
  expect(screen(29, true, true).tape.position).toBeCloseTo(6.5)
  expect(returnAdvice(m, edges)).toContain('bar 9')
  expect(returnAdvice(m, [])).toContain('bar 9')
})
