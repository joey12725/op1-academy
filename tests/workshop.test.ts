import { describe, it, expect } from 'vitest'
import {
  activeLevel,
  arrange,
  barCount,
  curvePoints,
  demoSource,
  durationOf,
  initialPlan,
  makeSection,
  matchLevel,
  moves,
  tempoOf,
  type LoopSource,
} from '../src/audio/arrange'
import {
  alignCues,
  applyBorrowedMove,
  blank,
  changeMission,
  cueBars,
  plannedCue,
  setBars,
  sourceKey,
  tappedBars,
} from '../src/studio/workshop'
import { boxVoice, patchFor } from '../src/instrument/patches'
import {
  fingerPerformance,
  newSeq,
  loadPhrase,
  seqTick,
  putStep,
  seqArrow,
  seqBank,
  editSeq,
  moveBalls,
  arpOrder,
} from '../src/instrument/sequencers'
import { notes } from '../src/course/patterns'
function loop(): LoopSource {
  return {
    id: 'file:x',
    name: 'Cup and voice',
    start: 0,
    seconds: 2,
    bars: 1,
    stems: [
      { name: 'Cup', rate: 8000, mono: new Float32Array(16000).fill(0.25) },
      { name: 'Voice', rate: 16000, mono: new Float32Array(32000).fill(0.5) },
    ],
  }
}
describe('From a loop to a song', () => {
  it('counts downbeats, ignores a single outlier and puts the last cue on the end line', () => {
    expect(tappedBars([0, 3010, 6220, 9220, 12220], 12)).toBe(4)
    expect(tappedBars([0, 5], 12)).toBeUndefined()
    const s = demoSource(),
      p = initialPlan(s.bars)
    expect(tempoOf(s)).toBe(80)
    expect(durationOf(s, p.sections)).toBe(36)
    expect(cueBars(p.sections)).toEqual([1, 5, 9, 13])
    const sections = p.sections.map((v, i) => ({ ...v, bars: [2, 8, 4][i] }))
    const cues = alignCues(p, sections)
    expect(cues.map((c) => c.bar)).toEqual([1, 3, 11, 15])
    cues[2].text = 'Bring the kick back'
    expect(plannedCue({ ...p, cues }, 6)?.bar).toBe(11)
  })
  it('retains the listening prediction, human cue and edits after correcting bar count', () => {
    const d = blank(loop())
    d.plan.prediction = 'I think the kick will feel bigger'
    d.plan.cues[1].text = 'Take out my voice'
    d.plan.sections[1].mute = [1]
    const fix = setBars(d, 4)
    expect(fix.plan.prediction).toBe(d.plan.prediction)
    expect(fix.plan.cues[1]).toEqual({ bar: 5, text: d.plan.cues[1].text })
    expect(fix.plan.sections[1].mute).toEqual([1])
  })
  it('returns the same source identity when renamed, saved or re-imported', () => {
    const s = loop()
    expect(sourceKey(s)).toBe(sourceKey({ ...loop(), id: 'file:y', name: 'A new name' }))
    expect(sourceKey(s)).toBe(sourceKey({ ...s, id: 'project:1', origin: sourceKey(s) }))
    const changed = loop()
    changed.stems[0].mono.fill(0.2)
    expect(sourceKey(s)).not.toBe(sourceKey(changed))
  })
  it('resets visible instructions for a cold attempt and keeps earlier work intact', () => {
    const d = blank(loop())
    d.plan.sections[1].energy = 8
    d.plan.sections[1].move = 'rest'
    d.plan.aim = 'Wait until the last beat'
    d.plan.cues[1].text = 'Hold 4'
    const test = changeMission(d, 5)
    expect(test.plan).toMatchObject({
      mission: 5,
      waiting: true,
      hidden: true,
      aim: '',
      location: 'hardware',
    })
    expect(test.plan.cues.every((c) => !c.text)).toBe(true)
    expect(test.plan.sections.some((v) => v.energy || v.move !== 'full')).toBe(false)
    expect(d.plan.cues[1].text).toBe('Hold 4')
  })
  it('changes only the middle section for a borrowed idea', () => {
    const d = initialPlan(4)
    const sketch = applyBorrowedMove(d.sections, 'Busier')
    expect(sketch.map((s) => s.move)).toEqual(['full', 'repeat', 'full'])
    expect(d.sections[1].move).toBe('full')
  })
  it('mutes individual stems only in the requested section and returns in time', () => {
    const s = loop(),
      p = initialPlan(s.bars)
    p.sections[1].mute = [1]
    const audio = arrange(s, p.sections, 8000)
    expect(audio).toHaveLength(6 * 8000)
    expect([audio[7999], audio[23999], audio[39999]]).toEqual([0.75, 0.25, 0.75])
  })
  it('a two-beat gap removes the end of the section, not the entire groove', () => {
    const s = loop(),
      b = { ...makeSection('Leave', 1), move: 'gap' as const, amount: 2 }
    const audio = arrange(s, [b], 8000)
    expect(audio[7990]).toBeGreaterThan(0.1)
    expect(audio.subarray(8000).every((v) => !v)).toBe(true)
  })
  it('renders every treatment with the requested duration and no clipped samples', () => {
    const s = loop()
    s.stems[1].gain = 5
    const sections = Object.keys(moves).map((move) => ({
      ...makeSection(move, 1),
      move: move as keyof typeof moves,
    }))
    const audio = arrange(s, sections, 8000)
    expect(audio.length).toBe(barCount(sections) * 16000)
    expect(audio.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.961)).toBe(true)
    expect(() => arrange(s, [makeSection('Long', 181)])).toThrow(/six minutes/)
  })
  it('matches active levels for A/B without flattening the dynamics', () => {
    const a = new Float32Array(6400).fill(0.5)
    const b = new Float32Array(6400).fill(0.1, 0, 3200)
    const gain = matchLevel(a, b)
    expect(gain[0]).toBeCloseTo(0.2)
    expect(gain[1]).toBe(1)
    expect(activeLevel(b)).toBeCloseTo(0.1)
    expect(matchLevel(a, new Float32Array(0))).toEqual([1, 1])
  })
  it('uses only listener ratings with widths proportional to duration', () => {
    const s = [{ ...makeSection('A', 2), energy: 0, tension: 10 }, makeSection('B', 6)]
    expect(curvePoints(s, 'energy')).toEqual([
      { x: 0.125, i: 0, y: 0 },
      { x: 0.625, i: 1, y: undefined },
    ])
    expect(curvePoints(s, 'tension')[0].y).toBe(10)
  })
})
describe('Instruments and sequencers', () => {
  it('keeps independent drum voices on all 24 keys', () => {
    const p = patchFor('drum', 1)
    const other = boxVoice(p, 2).main[0]
    boxVoice(p, 0).main[0] = 0
    expect(boxVoice(p, 2).main[0]).toBe(other)
    for (let i = 0; i < 24; i++)
      expect([...boxVoice(p, i).main, ...boxVoice(p, i).second].every((n) => n >= 0 && n <= 99)).toBe(true)
  })
  it('supports chords, rests, held steps and transposition in Endless', () => {
    const s = newSeq('Endless', 'synth')
    putStep(s, 60)
    putStep(s, 64, true)
    seqArrow(s, 1, true, true)
    seqArrow(s, 1, true, false)
    putStep(s, 67)
    expect(seqTick(s, 0, [62])).toMatchObject({ notes: [62, 66], beats: 1 })
    expect(seqTick(s, 1, [62]).notes).toEqual([])
    expect(seqTick(s, 2, [62]).notes).toEqual([69])
    seqArrow(s, -1, true, false)
    expect(seqBank(s)).toHaveLength(2)
  })
  it('uses sixteen slots, keeps bar duration under swing, and rotates Pattern', () => {
    const s = newSeq('Pattern', 'synth')
    const line = notes('C+E+G . . . D . E .', 0.5)
    loadPhrase(s, line.hits, line.beats)
    editSeq(s, 1, 12, false)
    const events = Array.from({ length: 16 }, (_, i) => seqTick(s, i, []))
    expect(events[0].notes).toEqual([60, 64, 67])
    expect(events[0].beats).toBeGreaterThan(events[1].beats)
    expect(events.reduce((n, s) => n + s.beats, 0)).toBeCloseTo(4)
    editSeq(s, 1, 1, true)
    expect(seqTick(s, 1, []).notes).toEqual([60, 64, 67])
  })
  it('joins two Finger patterns and switches to a fill', () => {
    const s = newSeq('Finger', 'drum')
    s.steps[0][0].notes = [53]
    s.steps[1][0].notes = [55]
    expect(seqTick(s, 0, [53, 55]).notes).toEqual([53, 55])
    s.direction = 2
    expect(seqTick(s, 0, [53, 55]).notes).toEqual([55])
  })
  it('draws and erases a Sketch across the sequencer', () => {
    const s = newSeq('Sketch', 'synth')
    editSeq(s, 0, 3, false)
    expect(s.steps[0].slice(0, 4).map((step) => step.notes)).toEqual([[60], [60], [60], [60]])
    editSeq(s, 0, -1, true)
    expect(s.steps[0][3].notes).toEqual([])
  })
  it('orders the held arpeggio, then uses its rhythm mask', () => {
    const s = newSeq('Arpeggio', 'synth')
    expect(arpOrder([64, 60, 67], s)).toEqual([60, 64, 67])
    s.pattern = 1
    expect([0, 1, 2, 3].map((i) => seqTick(s, i, [64, 60, 67]).notes)).toEqual([[60], [], [64], []])
  })
  it('moves a ball under gravity and emits collision hits in Tombola', () => {
    const s = newSeq('Tombola', 'synth')
    s.balls = [{ x: 0, y: 0, vx: 0.1, vy: 0, note: 64, flash: 0 }]
    let angle = 0
    const hits: number[] = []
    for (let i = 0; i < 450; i++) angle = moveBalls(s, angle, 1 / 120, (n) => hits.push(n))
    expect(hits.length).toBeGreaterThan(1)
    expect(hits.every((n) => n === 64)).toBe(true)
  })
})
it('preserves independent gate times when a chord goes to the sequencer', () => {
  for (const name of ['Endless', 'Pattern'] as const) {
    const s = newSeq(name, 'synth')
    loadPhrase(
      s,
      [
        { note: 60, beat: 0, length: 2.5 },
        { note: 64, beat: 0, length: 0.5 },
        { note: 67, beat: 1, length: 1.5 },
      ],
      4,
    )
    expect(seqTick(s, 0, [62])).toMatchObject({ notes: [62, 66], gates: [2.5, 0.5], beats: 0.25 })
    expect(seqTick(s, 4, [])).toMatchObject({ notes: [67], gates: [1.5] })
    expect(seqTick(s, 16, []).notes).toEqual([60, 64])
  }
})
it('separates the four pattern triggers from the many drum hits without mutating Finger memory', () => {
  const s = newSeq('Finger', 'drum')
  s.swing = 59
  const before = JSON.stringify(s)
  const { keys, sound } = fingerPerformance(s, 'drum', [0, 1, 0, 2])
  expect(keys.hits.map((h) => h.note)).toEqual([53, 55, 53, 57])
  expect(sound.hits.length).toBeGreaterThan(16)
  expect(sound.hits.at(-1)?.beat).toBeLessThan(16)
  expect(JSON.stringify(s)).toEqual(before)
})
import { addAnswer, withoutLayer } from '../src/studio/workshop'
it('puts a new idea only in the chosen section and keeps it silent in version A', () => {
  const s = demoSource()
  const sketch = blank({ ...s, stems: s.stems.slice(0, 2) })
  sketch.plan.sections[1].mute = [0]
  const original = arrange(sketch.source, sketch.plan.sections, 2000)
  const next = addAnswer(sketch, s.stems[2], 2)
  expect(sketch.source.stems).toHaveLength(2)
  expect(next.source.stems).toHaveLength(3)
  expect(next.plan.sections.map((s) => s.mute)).toEqual([[2], [0, 2], []])
  expect(next.version!.map((s) => s.mute)).toEqual([[2], [0, 2], [2]])
  expect(Buffer.from(arrange(next.source, next.version!, 2000).buffer)).toEqual(
    Buffer.from(original.buffer),
  )
  expect(arrange(next.source, next.plan.sections, 2000).some((value, i) => value !== original[i])).toBe(
    true,
  )
  const smaller = withoutLayer(next, 0)
  expect(smaller.plan.sections.map((s) => s.mute)).toEqual([[1], [1], []])
  expect(smaller.version!.map((s) => s.mute)).toEqual([[1], [1], [1]])
})
