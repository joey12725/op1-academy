import { it, describe, expect } from 'vitest'
import { draftPattern, changeStep, updateBank, savePattern } from '../src/instrument/exampleDraft'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
import { screenScore } from '../src/instrument/screenScore'
import { fingerDisplayState } from '../src/instrument/fingerScreen'
import { emptyStep } from '../src/instrument/sequencers'

describe('local screen editing', () => {
  it('leaves the source alone and restores notes outside the temporary Pattern window', () => {
    const text = {
      screen: 'Pattern',
      length: 16,
      hits: [
        { step: 1, note: 53 },
        { step: 10, note: 55 },
      ],
    }
    const original = draftPattern(text)
    const cropped = updateBank(original, 0, { start: 8, size: 8 })
    expect(savePattern(cropped)).toMatchObject({ start: 9, length: 8, hits: [{ step: 10, note: 55 }] })
    const smaller = changeStep(cropped, 0, 9, emptyStep)
    const restored = savePattern(updateBank(smaller, 0, { start: 0, size: 16 }))
    expect(restored.hits).toEqual([{ step: 1, note: 53 }])
    expect(savePattern(original)).toMatchObject(text)
    expect(text.hits).toHaveLength(2)
  })
  it('keeps Finger timings independent, including a second bank longer than one bar', () => {
    const draft = draftPattern({
      screen: 'Finger',
      voice: 'drum',
      hits: [],
      length: 2,
      second: { hits: [], length: 1, swing: 55 },
    })
    const longer = updateBank(draft, 1, { size: 32, swing: 71 })
    const hit = changeStep(longer, 1, 31, () => ({ length: 8, notes: [55, 58, 58] }))
    const v = savePattern(hit)
    expect(v).toMatchObject({
      screen: 'Finger',
      swing: 50,
      length: 2,
      hits: [],
      second: {
        length: 32,
        swing: 71,
        hits: [
          { step: 32, note: 55 },
          { step: 32, note: 58 },
        ],
      },
    })
    const solo = screenMovie({ ...v, solo: 2, bpm: 60 })
    expect(solo.duration).toBe(8)
    expect(screenScore(solo).map((e) => [e.at, e.note])).toEqual([
      [7.855, 55],
      [7.855, 58],
    ])
    expect(movieActor(solo, 1, false, false).pressed).toEqual(new Set(['n2']))
  })
  it('uses the same gesture lengths for keys, animation, sound and late entry', () => {
    const clicks = Array.from({ length: 16 }, (_, i) => ({ note: 53, step: i + 1 }))
    const clip = screenMovie({
      screen: 'Finger',
      bpm: 60,
      mode: 'fill in',
      hits: clicks,
      second: { length: 16, swing: 50, hits: clicks.map((h) => ({ ...h, note: 55 })) },
      phases: [16, 4, 12],
    })
    const pressed = (time: number) => movieActor(clip, time, true, false).pressed
    expect(pressed(2)).toEqual(new Set(['n0']))
    expect(pressed(4.5)).toEqual(new Set(['n0', 'n2']))
    expect(pressed(5.2)).toEqual(new Set(['n0']))
    expect(fingerDisplayState(clip.sample(4.5).state).playing).toEqual([1])
    expect(
      screenScore(clip)
        .filter((s) => s.note === 55)
        .map((s) => s.at),
    ).toEqual([4, 4.25, 4.5, 4.75])
    expect(screenMovie({ ...clip.request!, phases: [12, 4, 4] }).duration).toBe(5)
    for (const phases of [
      [-1, 0, 4],
      [65, 1, 2],
      [1, 1],
      [1, 1.1, 5],
      ['1', 1, 2],
    ])
      expect(validVisual({ screen: 'Finger', phases })).toBeUndefined()
    expect(validVisual({ screen: 'Finger', solo: 3 })).toBeUndefined()
  })
  it('preserves 128 Endless entries, with chords, a rest, and a held last note', () => {
    const extended = updateBank(draftPattern({ screen: 'Endless', enter: true }), 0, { size: 128 })
    const chord = changeStep(extended, 0, 127, () => ({ notes: [60, 64, 67], length: 6 }))
    const changed = changeStep(chord, 0, 1, () => ({ notes: [], length: 7 }))
    const result = savePattern(changed)
    expect(result.lengths).toHaveLength(128)
    expect(result.lengths?.[1]).toBe(1)
    expect(result.lengths?.at(-1)).toBe(6)
    expect(screenMovie(result).entry?.at(-2)).toMatchObject({
      step: 127,
      kind: 'keys',
      notes: [60, 64, 67],
      extra: 5,
    })
  })
  it('never silently swaps to a fallback screen when the event limit is hit', () => {
    let full = draftPattern({ screen: 'Pattern', hits: [] })
    for (let i = 0; i < 4; i++)
      full = changeStep(full, 0, i, () => ({
        notes: Array.from({ length: 24 }, (_, i) => i + 53),
        length: 1,
      }))
    expect(changeStep(full, 0, 6, () => ({ notes: [60], length: 1 }))).toBe(full)
    expect(savePattern(full).hits).toHaveLength(96)
  })
})
it('keeps key press order for Trig and adds to the last key in Once', () => {
  const chord = {
    screen: 'Arpeggio',
    bpm: 60,
    hits: [67, 60, 64].map((note, i) => ({ step: i + 1, note })),
  }
  const trig = screenMovie({ ...chord, trigger: 4 })
  expect(trig.pulses!.slice(0, 5).map((p) => p.event.notes)).toEqual([[67], [60], [64], [], [67]])
  const once = screenMovie({ ...chord, trigger: 1, arpType: 1 })
  expect(once.pulses!.slice(0, 5).map((p) => p.event.notes)).toEqual([[60], [64], [67], [76], [52]])
})
