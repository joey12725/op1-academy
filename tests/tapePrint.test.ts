import { describe, it, expect } from 'vitest'
import { arrange, makeSection, moves, type LoopSource, type Section } from '../src/audio/arrange'
import { printSections, planPrint } from '../src/audio/printSections'
import { remainingTape } from '../src/audio/tapeLayout'
import { Tape, extractTrack } from '../src/audio/tape'

const rate = 12000
const source: LoopSource = {
  name: 'Glass and paper',
  bars: 1,
  seconds: 2.34,
  start: 0.12,
  id: 'practice',
  stems: Array.from({ length: 4 }, (_, i) => ({
    name: 'Part ' + i,
    rate,
    offset: i * 0.012,
    gain: 0.9,
    mono: Float32Array.from({ length: rate * 3 }, (_, k) => 0.08 * Math.sin(0.012 * k * (i + 1))),
  })),
}
const sections: Section[] = [
  makeSection('Groove', 1),
  { ...makeSection('Leave', 1), mute: [0, 1] },
  makeSection('Return', 1),
]
const layout = (t: Tape) => remainingTape(t.state, t.rate)
describe('making an arrangement playable on a spare area of Tape', () => {
  it('checks the current brackets on the audio thread when a learner taps a section', () => {
    const t = new Tape(rate)
    t.control({ print: printSections(source, sections, layout(t), 'first') })
    const leave = t.state.form!.parts[1]
    const destination = { start: leave.start, end: leave.end }
    t.control({ loopMove: destination })
    expect(t.state.queued).toBeUndefined()
    t.control({ set: { playing: true } })
    t.control({ loopMove: destination })
    expect(t.state.queued).toEqual(destination)
    t.control({ loopMove: { start: 0, end: leave.start } })
    expect(t.state.queued).toBeUndefined()
    t.control({ set: { outPoint: leave.end } })
    t.control({ loopMove: destination })
    expect(t.state.queued).toBeUndefined()
  })
  it('preserves all nine edits and stem offsets with a shared gain and exact sample boundaries', () => {
    const t = new Tape(rate)
    const song = Object.keys(moves).map((move, i) => ({
      ...makeSection(move, 1),
      move: move as Section['move'],
      mute: [i % 4],
    }))
    const plan = printSections(source, song, layout(t), 'all')
    t.control({ print: plan })
    const mix = arrange(source, song, rate)
    const { start, end } = { start: t.state.inPoint, end: t.state.outPoint }
    const layers = source.stems.map((_, i) => extractTrack(t.snapshot(), i, start, end))
    expect(layers[0].length).toBe(mix.length)
    let diff = 0
    for (let i = 0; i < mix.length; i++)
      diff = Math.max(diff, Math.abs(mix[i] - layers.reduce((n, l) => n + l[i], 0)))
    expect(diff).toBeLessThan(1e-6)
    expect(t.state.form?.parts.at(-1)?.end).toBeCloseTo(source.seconds * song.length)
  })
  it('aligns the new material to a bar, leaves holes on muted tracks and undoes the whole print in one edit', () => {
    const t = new Tape(rate)
    const clip = Float32Array.from({ length: rate * 3 }, () => 0.125)
    t.control({ import: clip, sampleRate: rate })
    const print = printSections(source, sections, layout(t), 'first')
    t.control({ print })
    const s = t.state
    expect(s.inPoint).toBeCloseTo(2 * source.seconds)
    expect(s.outPoint - s.inPoint).toBeCloseTo(source.seconds)
    expect(s.form?.parts[1].tracks).toEqual([2, 3])
    expect(s.regions.map((row) => row.length)).toEqual([3, 2, 3, 3])
    expect(t.read(0, rate * 2)).toBe(0.125)
    expect(t.read(0, Math.round(rate * (s.outPoint + 0.2)))).toBe(0)
    t.control({ edit: 'undo' })
    expect(t.state.form).toBeUndefined()
    expect(t.state.regions.flat()).toHaveLength(1)
    expect(t.read(0, rate * 2)).toBe(0.125)
    expect(t.read(1, Math.round(rate * (s.inPoint + 0.2)))).toBe(0)
  })
  it('refuses a stale plan if someone recorded into the reserved space, with no partial writes', () => {
    const t = new Tape(rate)
    const print = printSections(source, sections, layout(t), 'first')
    t.control({ import: new Float32Array(rate).fill(0.4), sampleRate: rate })
    t.control({ print })
    expect(t.state.message).toContain('fit')
    expect(t.read(0, 5)).toBeCloseTo(0.4)
    expect(t.state.regions.flat()).toHaveLength(1)
    expect(t.data[2].size).toBe(0)
    expect(() => planPrint(source, sections, { ...layout(t), end: 358 })).toThrow('remain')
  })
  it('holds a complete six-minute recording on one track, with a silent ending represented in the plan', () => {
    const t = new Tape(2000)
    const one = { ...source, seconds: 3, stems: [source.stems[0]] }
    const print = printSections(
      one,
      [makeSection('Full', 119), { ...makeSection('Stop', 1), move: 'rest' }],
      layout(t),
      'all',
    )
    t.control({ print })
    expect(t.state.outPoint).toBeCloseTo(360)
    expect(t.state.form?.tracks).toHaveLength(1)
    expect(t.state.regions[0][0].end).toBeCloseTo(357)
    expect(layout(t).end).toBe(360)
    expect(t.state.regions[1]).toEqual([])
  })
})
it('prints an on-beat hook, a missing beat layer and one open pass for a live ending', async () => {
  const { recordingLayer } = await import('../src/lessons/layers')
  const { initialPlan, renderRate, tempoOf } = await import('../src/audio/arrange')
  const { endingStart, withLiveEnding } = await import('../src/studio/workshop')
  const duration = 8,
    pre = 0.21
  const transient = (pad: number) => {
    const mono = new Float32Array((duration + pad) * renderRate)
    mono.fill(0.27, Math.round((pad + 0.005) * renderRate), Math.round((pad + 0.1) * renderRate))
    return { mono, rate: renderRate }
  }
  const hook = recordingLayer(transient(pre), pre, duration, 'My hook')
  const beat = { name: 'My beat', ...transient(0) }
  const bass = { ...beat, name: 'Low D' }
  const loop: LoopSource = {
    id: 'hook',
    name: 'Noisy keys',
    bars: 4,
    start: 0,
    seconds: duration,
    stems: [hook, bass, beat],
    hook: { low: 50, recordedDrums: true },
  }
  expect(tempoOf(loop)).toBe(120)
  expect(hook.mono.findIndex((x) => x > 0.1)).toBe(beat.mono.findIndex((x) => x > 0.1))
  const p = initialPlan(4)
  p.sections[1].mute = [2]
  const next = withLiveEnding(p, 4)
  expect(p.sections).toHaveLength(3)
  expect(endingStart(next.sections)).toBe(13)
  expect(next.cues[3]).toEqual({ bar: 13, text: 'Play the hook with a new ending' })
  const t = new Tape(rate)
  const print = printSections(loop, next.sections, layout(t), 'all')
  t.control({ print })
  expect(t.state.form?.parts.map((v) => v.tracks)).toEqual([
    [0, 1, 2],
    [0, 1],
    [0, 1, 2],
    [1, 2],
  ])
  expect(t.state.outPoint - t.state.inPoint).toBeCloseTo(32)
  expect(t.state.regions.map((r) => r.length)).toEqual([3, 4, 3, 0])
  expect(withLiveEnding(next, 4)).toBe(next)
})
