import { it, expect, describe } from 'vitest'
import {
  keysForTrade,
  openingBar,
  tappedTempo,
  tradePhrase,
  tradeRequest,
  variations,
} from '../src/course/trade'
import type { Phrase } from '../src/lib/music'

const synth: Phrase = {
  beats: 4,
  kind: 'synth',
  hits: [
    { note: 60, beat: 0, length: 0.5 },
    { note: 64, beat: 1.03, length: 0.4 },
    { note: 62, beat: 2.91, length: 0.6 },
  ],
}
const kit: Phrase = {
  beats: 4,
  kind: 'drum',
  hits: [
    { note: 53, beat: 0, length: 0.2 },
    { note: 55, beat: 1, length: 0.2 },
    { note: 61, beat: 1.45, length: 0.1 },
    { note: 53, beat: 2, length: 0.25 },
    { note: 55, beat: 3, length: 0.2 },
  ],
}
const take = {
  seconds: 6,
  kind: 'synth' as const,
  notes: synth.hits.map((h) => ({
    note: h.note,
    time: 2.16 + h.beat * 0.5,
    length: h.length * 0.5,
    velocity: 0.7,
  })),
  bpm: 120,
  latencyMs: 60,
  downbeat: 0.1,
  band: { backing: 'chords' as const, genre: 2 },
}
describe('trade two bars', () => {
  it('uses the selected downbeat, corrects the measured delay and keeps the gesture', () => {
    const bar = openingBar(take, 120, 2.1)
    expect(bar.bar.hits).toHaveLength(3)
    bar.bar.hits.forEach((hit, i) => expect(hit.beat).toBeCloseTo(synth.hits[i].beat, 7))
    expect(bar.band?.chordOffset).toBe(4)
    expect(tradeRequest(bar, false).evidence).toBe('keys')
    const v = variations(bar.bar).find((v) => v.change === 'ending')!.phrase
    const pair = tradePhrase(bar, v, true)
    expect(pair.beats).toBe(16)
    expect(pair.hits.slice(0, 3)).toEqual(bar.bar.hits)
    expect(pair.hits.filter((h) => h.beat >= 8)).toHaveLength(0)
    expect(pair.hits.at(-1)!.note).toBe(60)
    expect(pair.hits.at(-1)!.beat).toBeCloseTo(6.91)
    expect(take.notes.at(-1)!.note).toBe(62)
  })
  it('makes space in an auxiliary drum part before removing a kick or snare', () => {
    const v = variations(kit)[0]
    expect(v.change).toBe('space')
    expect(v.phrase.hits.map((h) => h.note)).toEqual([53, 55, 53, 55])
    const chord = {
      ...synth,
      hits: [
        { note: 60, beat: 3.8, length: 0.2 },
        { note: 64, beat: 3.81, length: 0.19 },
      ],
    }
    const shifted = variations(chord)[0].phrase.hits
    expect(shifted[0].beat).toBeCloseTo(3.3)
    expect(shifted[1].beat).toBeCloseTo(3.31)
  })
  it('never attributes a different bar or pitches to audio-only material', () => {
    const t = openingBar(take, 120, 0)
    expect(t.bar.hits).toHaveLength(0)
    expect(tradeRequest(t, true)).toMatchObject({
      evidence: 'audio',
      opening: undefined,
      choices: undefined,
    })
    expect(() => tradeRequest(t, false)).toThrow(/no key presses/)
    expect(() => tradePhrase(t, kit)).toThrow()
    expect(() => tradePhrase(t, { ...synth, beats: 8 })).toThrow()
    expect(() => openingBar(take, 120, 7)).toThrow()
  })
  it('keeps a current gesture in range when recent keys contain mixed parts', () => {
    const src = keysForTrade({
      bpm: 120,
      notes: [
        { time: 0, note: 53, origin: 'midi', voice: 'drum', velocity: 0.8, label: 'Kick', length: 0.1 },
        { time: 2, note: 60, origin: 'keys', voice: 'synth', length: 0.2, velocity: 1, label: 'C4' },
      ],
    })
    expect(openingBar(src, 120, 0).bar.hits).toMatchObject([{ note: 60, beat: 0 }])
    expect(tappedTempo([100, 600, 1200, 1700, 5000])).toBe(120)
    expect(tappedTempo([0, 450])).toBeUndefined()
  })
})
