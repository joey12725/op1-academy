import { describe, it, expect } from 'vitest'
import { backtrack, drawSketch, sketchPoints, sketchLines } from '../src/instrument/sketch'
import { editSeq, newSeq, seqTick, selectFinger } from '../src/instrument/sequencers'
import { screenScore } from '../src/instrument/screenScore'
import { validVisual, screenMovie } from '../src/instrument/movie'
import { blankScreen } from '../src/instrument/exampleScreen'
import { screenSettings } from '../src/instrument/screenSettings'
import { patchFor } from '../src/instrument/patches'

describe('freehand Sketch', () => {
  it('lifts the pen, crosses a previous line and retraces just the new stroke', () => {
    const s = newSeq('Sketch', 'synth')
    drawSketch(s, 0, 60, true)
    drawSketch(s, 6, 66)
    const first = structuredClone(s.ink)
    drawSketch(s, 0, 66, true)
    drawSketch(s, 6, 60)
    expect(sketchLines(sketchPoints(s))).toHaveLength(2)
    const tick = seqTick(s, 0, [])
    expect(tick.notes).toEqual([60, 66])
    expect(tick.pitchPaths?.map((c) => c.at(-1))).toEqual([600, -600])
    expect(seqTick(s, 1, []).notes).toEqual([])
    backtrack(s, 7)
    expect(s.ink).toEqual(first)
    expect(s.xy).toEqual([6, 66])
    expect(seqTick(s, 0, []).notes).toEqual([60])
  })
  it('draws in both directions without bridging the white or orange movements', () => {
    const s = newSeq('Sketch', 'synth')
    editSeq(s, 0, 4, false)
    editSeq(s, 1, 3, false)
    editSeq(s, 0, -3, false)
    const touch = s.ink?.length
    editSeq(s, 2, 11, false)
    editSeq(s, 3, 12, false)
    expect(s.ink).toHaveLength(touch!)
    editSeq(s, 0, 1, false)
    expect(sketchLines(s.ink!).map((v) => v.start)).toEqual([0, 1, 12])
    expect(s.steps[0][8].notes).toHaveLength(0)
    expect(s.ink!.at(-1)?.[1]).toBe(65)
  })
  it('drums only retrigger when reaching another key or starting a new line', () => {
    const s = newSeq('Sketch', 'drum')
    drawSketch(s, 0, 54, true)
    drawSketch(s, 3, 54)
    drawSketch(s, 5, 56)
    expect([0, 1, 2, 3, 4, 5].map((i) => seqTick(s, i, []).notes)).toEqual([[54], [], [], [], [55], [56]])
  })
  it('preserves two strokes in the illustrated and audible version', () => {
    const m = blankScreen('synth', 60, patchFor('synth', 0), 'Sketch')
    m.page = 'seq'
    drawSketch(m.seq, 0, 60, true)
    drawSketch(m.seq, 20, 69)
    drawSketch(m.seq, 0, 69, true)
    drawSketch(m.seq, 20, 60)
    const { spec } = screenSettings(m)!
    expect(spec.ink).toHaveLength(42)
    expect(screenScore(screenMovie(spec)).map((n) => n.glide?.at(-1))).toEqual([900, -900])
    expect(validVisual({ screen: 'Sketch', ink: [[1, 99, 0]] })).toBeUndefined()
    expect(validVisual({ screen: 'Sketch', ink: [[1, 60, 'blob']] })).toBeUndefined()
  })
})
describe('use virtual settings', () => {
  it('never copies a user sound or file references into a demonstration', () => {
    const m = blankScreen('drum', 53, patchFor('drum', 0))
    m.patch.name = 'PRIVATE'
    m.patch.source = 'secret.wav'
    const show = screenSettings(m)!
    expect(show.spec.screen).toBe('Drum')
    expect(JSON.stringify(show)).not.toMatch(/PRIVATE|secret|wav/)
  })
  it('takes the selected Finger pattern and its neighbour, including their different clocks', () => {
    const m = blankScreen('synth', 60, patchFor('synth', 0), 'Finger')
    m.page = 'seq'
    const s = m.seq
    selectFinger(s, 6)
    s.swing = 64
    s.size = 7
    selectFinger(s, 5)
    s.swing = 56
    s.size = 14
    const spec = screenSettings(m)!.spec
    expect(spec).toMatchObject({ voice: 'synth', length: 14, swing: 56, second: { length: 7, swing: 64 } })
    const second = screenMovie(spec).sample((4 * 60) / m.tempo).state.seq
    expect(second.size).toBe(7)
    expect(second.swing).toBe(64)
    expect(s.finger).toBe(5)
  })
  it('does not drop the last 96 steps of an Endless phrase or its first tie', () => {
    const m = blankScreen('synth', 60, patchFor('synth', 0), 'Endless')
    m.page = 'seq'
    m.seq.steps[0] = Array.from({ length: 128 }, (_, i) => ({
      notes: [i === 127 ? 67 : 60],
      length: i === 0 ? 3 : 1,
    }))
    const spec = screenSettings(m)!.spec
    expect(spec.length).toBe(128)
    const score = screenScore(screenMovie(spec))
    expect(score[1].at).toBeCloseTo((1.5 * 60) / m.tempo)
    expect(score.at(-1)?.note).toBe(67)
  })
})
