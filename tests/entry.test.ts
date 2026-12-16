import { describe, it, expect } from 'vitest'
import { sequenceKeys } from '../src/instrument/machine'
import { previewTime } from '../src/instrument/entryMovie'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
import { screenScore } from '../src/instrument/screenScore'
import { newSeq, putStep, seqTick } from '../src/instrument/sequencers'

describe('sequencer entry movies', () => {
  it('does not transpose stored Pattern notes from its own editor', () => {
    const s = newSeq('Pattern', 'drum')
    putStep(s, 53)
    const test = (page: string) => seqTick(s, 0, sequenceKeys(s.name, page, [62])).notes
    expect(test('seq')).toEqual([53])
    for (const page of ['synth', 'drum', 'tape', 'mixer']) expect(test(page)).toEqual([55])
    expect(sequenceKeys('Endless', 'seq', [64])).toEqual([64])
  })
  it('enters a chord, extends the held keys twice and adds a rest before playing the result', () => {
    const v = {
      screen: 'Endless',
      enter: true,
      voice: 'synth' as const,
      length: 3,
      lengths: [3, 1, 1],
      hits: [
        { step: 1, note: 60 },
        { step: 1, note: 64 },
        { step: 3, note: 67 },
      ],
    }
    const clip = screenMovie(v)
    expect(clip.entry!.map((e) => e.kind)).toEqual(['keys', 'rest', 'keys', 'release'])
    const [first, rest, last, release] = clip.entry!
    const pose = (t: number) => movieActor(clip, t, true, false)
    expect(clip.sample(0).state.seq.steps[0]).toEqual([])
    expect(pose(first.contact + 0.07).pressed).toEqual(new Set(['shift', 'n7', 'n11']))
    expect(clip.sample(first.contact + 0.01).state.seq.steps[0][0].length).toBe(1)
    for (const i of [1, 2]) {
      const t = first.contact + i * 0.62 + 0.03
      expect(clip.sample(t).state.seq.steps[0][0].length).toBe(i + 1)
      expect(pose(t).pressed).toEqual(new Set(['shift', 'right', 'n7', 'n11']))
    }
    expect(pose(previewTime(rest)).pressed).toEqual(new Set(['shift', 'right']))
    expect(pose(last.at + 0.03).pressed).toEqual(new Set(['shift']))
    expect(clip.sample(previewTime(release)).state.seq.steps[0]).toEqual([
      { notes: [60, 64], length: 3 },
      { notes: [], length: 1 },
      { notes: [67], length: 1 },
    ])
    expect(clip.sample(clip.playAt!).state.running).toBe(true)
    expect(clip.sample(0).state.seq.steps[0]).toEqual([])
    const score = screenScore(clip)
    expect(score.slice(0, 3).map((e) => [e.at, e.note])).toEqual([
      [first.contact, 60],
      [first.contact, 64],
      [last.contact, 67],
    ])
    const notes = (enter: boolean) =>
      screenScore(screenMovie({ ...v, enter }))
        .filter((e) => e.at >= (enter ? clip.playAt! : 0))
        .map((e) => [e.note, e.gate])
    expect(notes(true)).toEqual(notes(false))
  })
  it('lifts shift when moving over a gap, keeping the earlier kick when rewound', () => {
    const clip = screenMovie({
      screen: 'Pattern',
      enter: true,
      hits: [
        { step: 1, note: 53 },
        { step: 5, note: 55 },
      ],
    })
    const [, blue, hit, release] = clip.entry!
    expect(blue.kind).toBe('move')
    expect(movieActor(clip, previewTime(blue), true, false).dial?.id).toBe('k0')
    expect(clip.sample(hit.at - 0.01).state).toMatchObject({ shift: false, seq: { cursor: 4 } })
    expect(clip.sample(previewTime(release)).state.seq.steps[0][4].notes).toEqual([55])
    const before = clip.sample(previewTime(blue)).state
    expect(before.seq.steps[0][4].notes).toEqual([])
    expect(before.seq.steps[0][0].notes).toEqual([53])
  })
  it('keeps the two Finger grids independent when scrubbing in either direction', () => {
    const clip = screenMovie({
      screen: 'Finger',
      enter: true,
      length: 4,
      hits: [{ step: 1, note: 53 }],
      second: { length: 12, swing: 63, hits: [{ step: 8, note: 61 }] },
    })
    expect(clip.sample(clip.playAt! - 0.2).state.seq).toMatchObject({ finger: 1, swing: 63, size: 12 })
    expect(clip.sample(clip.playAt! - 0.2).state.seq.steps[1][7].notes).toEqual([61])
    const second = clip.entry!.find((e) => e.bank === 1)!
    const onBank = clip.sample(previewTime(second)).state
    expect(Array.from(onBank.keys.values())).toEqual([55])
    expect(onBank.seq.steps[0][0].notes).toEqual([53])
    expect(onBank.seq.steps[1][7].notes).toEqual([])
    expect(clip.sample(0).state.seq.steps[0][0].notes).toEqual([])
    expect(clip.sample(clip.playAt! + 0.1).state.seq.finger).toBe(0)
  })
  it('allows the entry flag on editors only and shows green tempo links at the actual tempo', () => {
    expect(validVisual({ screen: 'Sketch', enter: true })).toEqual({ screen: 'Sketch' })
    for (let clock = 0; clock <= 6; clock++) {
      const demo = screenMovie({ screen: 'Tempo', clock, bpm: 121 })
      const frame = demo.sample(demo.duration * 0.77)
      expect(frame.dial).toBe(1)
      expect(frame.state.settings).toMatchObject({ clock, tempo: 121 })
    }
  })
})
