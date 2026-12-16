import { describe, it, expect } from 'vitest'
import { screenNames, readVisual } from '../src/instrument/displayProtocol.mjs'
import { dialQuestion } from '../src/instrument/dialPractice'
import { screenMovie, guideIds, validVisual } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
import { machine } from '../src/instrument/machine'
import { recipes } from '../src/course/recipes'
import { newSeq, selectFinger, fingerLayers, fingerTiming, seqTick } from '../src/instrument/sequencers'
import { fingerPosition } from '../src/instrument/fingerScreen'

describe('an OP-1 screen in chat', () => {
  it('taps the same drum through the T2 sweep and keeps release-time coaching on Synth', () => {
    const m = screenMovie({
      screen: 'Envelope',
      voice: 'drum',
      turn: 'white',
      from: 90,
      values: [55, 50, 18, 20],
    })
    expect(m.guide).toBe('drumEnvelope')
    const hits = screenScore(m)
    expect(hits.length).toBe(8)
    expect(hits[0].patch.adsr[2]).toBe(90)
    expect(hits.at(-1)?.patch.adsr[2]).toBe(18)
    for (const { at, note } of hits) {
      expect(m.sample(at + 0.05).state.keys.size).toBe(1)
      expect(m.sample(at + 0.3).state.keys.size).toBe(0)
      expect(note).toBe(53)
    }
    expect(dialQuestion('Envelope', 3, 'drum')).toContain('first part')
    expect(dialQuestion('Envelope', 3, 'synth')).toContain('let go')
  })
  it('accepts named screens, never arbitrary assets or executable actions', () => {
    expect(validVisual({ screen: 'd.synth', evil: 1, url: 'fake', values: [5, 6, 7, 8] })).toEqual({
      screen: 'D-Synth',
      values: [5, 6, 7, 8],
    })
    expect(validVisual({ screen: 'Finger', mode: 'Fill-in' })).toMatchObject({ mode: 'fill in' })
    expect(validVisual({ recipe: 'tape', step: 2 })).toEqual({ recipe: 'tape', screen: 'Guide', step: 2 })
    expect(validVisual({ recipe: '__proto__', url: 'javascript:alert(1)' })).toBeUndefined()
    expect(readVisual({ screen: 'constructor' })).toBeUndefined()
    for (const bad of [
      { mode: 'cycle' },
      { screen: 'Pattern', length: 17 },
      { values: [0, 0, 0, 101] },
      { length: 2, hits: [{ step: 3, note: 60 }] },
      { hits: [{ step: 0, note: 53 }] },
      { hits: [{ step: 1, note: 80 }] },
      { bpm: null },
    ]) {
      expect(validVisual({ screen: 'Finger', ...bad })).toBeUndefined()
    }
  })
  it('renders every screen and guide step without touching live settings, sound, keys or tape', () => {
    const current = () =>
      JSON.stringify([
        machine.settings,
        machine.tape,
        machine.page,
        machine.seq,
        machine.patch,
        [...machine.keys],
      ])
    const before = current()
    const plans = [
      ...screenNames.map((screen) => ({ screen })),
      ...guideIds.flatMap((id) =>
        recipes[id].moves.map((_, i) => ({ screen: 'Guide', recipe: id, step: i + 1 })),
      ),
    ]
    expect(plans.length).toBeGreaterThan(200)
    for (const request of plans) {
      const movie = screenMovie(request)
      expect(movie.duration).toBeGreaterThan(0)
      for (const fraction of [0, 0.26, 0.97, 0.4]) {
        const t = movie.duration * fraction
        const frame = movie.sample(t)
        expect(frame.cue).toBeTruthy()
        const tape = frame.state.tape
        expect(tape.regions[tape.track], JSON.stringify(request)).toBeDefined()
        const pose = movieActor(movie, t, true, true)
        expect(pose.preview).not.toBe(machine)
        expect(pose.marks.size).toBe(24)
        expect(pose.screenTime).toBeCloseTo(1000 * t)
      }
    }
    expect(current()).toBe(before)
  })
  it('holds the actual encoder value, supports backwards scrubbing and isolates simultaneous examples', () => {
    const a = screenMovie({ screen: 'Envelope', values: [21, 35, 65, 28], turn: 'blue', from: 0 })
    const b = screenMovie({ screen: 'Envelope', values: [91, 2, 22, 40] })
    const peak = a.sample(a.duration * 0.78)
    expect(peak.state.patch.adsr).toEqual([21, 35, 65, 28])
    expect(peak.cue).toContain('Attack')
    expect(b.sample(b.duration * 0.89).state.patch.adsr[0]).toBe(91)
    expect(peak.state.patch.adsr[0]).toBe(21)
    expect(a.sample(0).state.patch.adsr[0]).toBe(0)
    expect(a.targets).toEqual([21, 35, 65, 28])
    const pan = screenMovie({ screen: 'Pan', values: [0, 50, 80, 20] })
    expect(pan.sample(4).state.tape.pans).toEqual([-1, 0, 0.6, -0.6])
    expect(
      screenMovie({ screen: 'Play mode', turn: 'blue', values: [2, 26, 0, 0] }).sample(4).state.patch.play,
    ).toBe('Legato')
  })
  it('translates a one-based beat into its exact hits, rests and moving cursor', () => {
    const a = screenMovie({
      screen: 'Pattern',
      voice: 'drum',
      bpm: 120,
      hits: [
        { step: 1, note: 53 },
        { step: 1, note: 60 },
        { step: 5, note: 55 },
        { step: 9, note: 53 },
        { step: 13, note: 55 },
      ],
    })
    for (const [i, notes] of [
      [0, [53, 60]],
      [1, []],
      [4, [55]],
      [8, [53]],
      [12, [55]],
      [15, []],
      [16, [53, 60]],
    ] as const) {
      const state = a.sample((i + 0.05) / 8).state
      expect(state.seqIndex).toBe(i % 16)
      expect([...state.keys.values()]).toEqual(notes)
    }
  })
  it.each(['join', 'replace', 'fill in'])(
    'synchronizes the two players, held keys and release in %s',
    (mode) => {
      const a = screenMovie({ screen: 'Finger', voice: 'drum', bpm: 60, mode })
      const active = (time: number) => {
        const { state: m } = a.sample(time)
        return fingerLayers(m.seq, m.fingerTriggers ?? []).playing
      }
      expect(active(1)).toEqual([0])
      expect(active(4)).toEqual(mode === 'join' ? [0, 1] : mode === 'replace' ? [0] : [1])
      expect(movieActor(a, 4, true, false).pressed).toEqual(new Set(['n0', 'n2']))
      expect(active(7)).toEqual(mode === 'replace' ? [1] : [0])
      const pose = movieActor(a, 7, false, true)
      expect(pose.gestures).toHaveLength(0)
      expect(pose.pressed).toEqual(new Set([mode === 'replace' ? 'n2' : 'n0']))
      expect(pose.marks.get(0)?.label).toBe('F')
      expect(active(1)).toEqual([0])
    },
  )
  it('keeps a distinct swing clock and loop size for each Finger pattern', () => {
    const s = newSeq('Finger', 'drum')
    s.size = 3
    s.swing = 60
    selectFinger(s, 1)
    s.size = 4
    s.swing = 50
    expect(fingerTiming(s, 0)).toEqual({ size: 3, swing: 60 })
    for (const [bank, n] of [
      [0, 53],
      [1, 55],
    ])
      for (const step of s.steps[bank]) step.notes = [n]
    const tick = seqTick(s, 3, [53, 55])
    expect(tick.beats).toBe(0.25)
    expect(tick.offsets).toEqual([0.05, 0])
    expect(fingerPosition(s, 0, 3.1).step).toBe(2)
    expect(fingerPosition(s, 1, 3.1).step).toBe(3)
    expect(fingerPosition(s, 0, 3.21).step).toBe(0)
    selectFinger(s, 0)
    expect(s.size).toBe(3)
    expect(s.swing).toBe(60)
  })
})
import { canHear, hasDeckAudio, screenScore } from '../src/instrument/screenScore'
import { demoTracks } from '../src/audio/screenDeck'
import { tapeBeat } from '../src/instrument/movie'
describe('listen to screen demonstrations', () => {
  it('gives every audible voice and sequence a finite score', () => {
    for (const screen of screenNames) {
      const movie = screenMovie({ screen })
      if (!canHear(movie) || hasDeckAudio(movie)) continue
      const score = screenScore(movie)
      expect(score.length, screen).toBeGreaterThan(0)
      for (const { note, at, gate } of score) {
        expect(note).toBeGreaterThan(0)
        expect(at).toBeLessThan(movie.duration)
        expect(gate).toBeGreaterThan(0)
      }
    }
  })
  it('uses the swung attacks and releases of the drawn pattern', () => {
    const pattern = screenMovie({
      screen: 'Pattern',
      bpm: 60,
      swing: 60,
      hits: [
        { step: 1, note: 53 },
        { step: 2, note: 60 },
        { step: 5, note: 55 },
      ],
    })
    expect(screenScore(pattern).map((n) => n.at)).toEqual([0, 0.3, 1])
    for (const { at, note } of screenScore(pattern))
      expect([...pattern.sample(at + 0.0001).state.keys.values()]).toContain(note)
    const answer = (mode: string) =>
      screenScore(
        screenMovie({
          screen: 'Finger',
          voice: 'synth',
          mode,
          bpm: 60,
          hits: [
            { step: 13, note: 75 },
            { step: 9, note: 75 },
          ],
        }),
      )
        .filter((n) => n.note === 75)
        .map((n) => n.at)
    expect(answer('join')).toEqual([2, 3, 6, 7])
    expect(answer('replace')).toEqual([2, 3])
    expect(answer('fill in')).toEqual([2, 6, 7])
  })
  it('keeps the tape rolling under Chop and stops it on a free Break', () => {
    expect(tapeBeat('Chop', 4.125)).toBe(4.125)
    expect(tapeBeat('Chop', 4.125, true)).toBe(3.125)
    expect(tapeBeat('Reverse', 4)).toBe(2)
    expect(tapeBeat('Reverse', 6)).toBe(2)
    expect(tapeBeat('Break', 4)).toBe(3)
    const m = screenMovie({ screen: 'Break', bpm: 60 })
    const { tracks, rate } = demoTracks(m, 60, 0)
    expect(tracks.every((a) => a.subarray(3 * rate, 5 * rate).every((n) => n === 0))).toBe(true)
    expect(tracks[0].subarray(5 * rate, 6 * rate).some((v) => v > 0.05)).toBe(true)
  })
})
it('winds up the spring, taps T3 on the next one and rewinds cleanly', () => {
  const movie = screenMovie(
    validVisual({
      screen: 'Master effect',
      effect: 'Spring',
      values: [62, 46, 73, 77],
      from: 0,
      bypass: true,
      bpm: 90,
    })!,
  )
  const bar = (4 * 60) / 90
  expect(movie.duration).toBeCloseTo(2 * bar)
  expect(movie.sample(0).state.settings.mix.fx[3]).toBe(0)
  expect(movieActor(movie, 1, true, false).dial?.id).toBe('k3')
  expect(movie.sample(bar - 0.01).state.settings.mix.fx[3]).toBe(77)
  expect(movie.sample(bar - 0.01).state.settings.mix.fxOn).toBe(true)
  const down = movieActor(movie, bar, true, false)
  expect(down.pressed.has('t3')).toBe(true)
  expect(down.preview?.settings.mix.fxOn).toBe(false)
  expect(movie.sample(0.1).state.settings.mix.fxOn).toBe(true)
  expect(validVisual({ screen: 'Finger', bypass: true })).not.toHaveProperty('bypass')
})
