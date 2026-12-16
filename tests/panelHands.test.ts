import { describe, it, expect } from 'vitest'
import { chatFingering, playableHands } from '../src/lib/handPlan'
import { choreograph, gestures } from '../src/instrument/fingering'
import { handPose } from '../src/instrument/handPose'
import { closeGrip } from '../src/instrument/hands'
import { handLength, mmPerUnit, rigScale } from '../src/instrument/dimensions'
import { screenMovie } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
import { movieHands } from '../src/instrument/movieContacts'
import { screenPath } from '../src/instrument/screenPath'
import type { Phrase } from '../src/lib/music'

const melody = (notes: number[]): Phrase => ({
  kind: 'synth',
  beats: notes.length,
  hits: notes.map((note, beat) => ({ note, beat, length: 1, velocity: 0.61 })),
})
const at = (key: string, from: number, until: number) => ({ key, from, until })
describe('Compact OP-1 fingering', () => {
  it('replans a saved Astra example without losing its timing or imposing an index-led technique lesson', () => {
    const source = melody([61, 61, 59, 61])
    for (const h of source.hits) {
      h.finger = h.note === 61 ? 1 : 2
      h.hand = 'R'
    }
    const best = playableHands(chatFingering(source))
    expect(best.hits.map((h) => h.finger)).toEqual([2, 2, 1, 2])
    expect(best.hits.every((h) => h.hand === 'R')).toBe(true)
    expect(chatFingering(best)).toEqual(melody([61, 61, 59, 61]))
    expect(playableHands(chatFingering(source, true))).toBe(source)
    expect(source.hits[0].finger).toBe(1)
    source.hits[2].swap = 3
    expect(chatFingering(source)).toBe(source)
  })
  it('leads with the index when possible but keeps enough fingers free for a longer run', () => {
    for (const pitches of [
      [60, 62, 60],
      [60, 60, 64, 67, 60],
      [54, 57, 54],
      [57, 57, 59, 57],
    ])
      expect(playableHands(melody(pitches)).hits[0]).toMatchObject({ hand: 'R', finger: 2 })
    expect(playableHands(melody([60, 62, 64, 65, 67])).hits.map((h) => h.finger)).toEqual([1, 2, 3, 4, 5])
    const hits = playableHands(melody([61, 61, 59])).hits
    const touch = (beat: number) =>
      gestures({ hits, beat, bpm: 60, mistake: false }).find((g) => g.finger === 2)!.touch
    expect(touch(0.6)).toBe(1)
    expect(touch(0.955)).toBeLessThan(0.1)
    expect(touch(1)).toBe(1)
    expect(hits[0].length).toBe(1)
    const spaced = playableHands(melody([61, 61, 59, 61])).hits.map((h) => ({ ...h, length: 0.72 }))
    const three = gestures({ hits: spaced, beat: 2, bpm: 96, mistake: false })
    expect(three.filter((g) => g.touch > 0.8).map((g) => g.finger)).toEqual([1])
  })
  for (const style of ['female', 'male'] as const)
    it('calibrates ' + style + ' scale and keeps a five-note shape under one wrist', () => {
      const size = { style, handScale: 100 }
      expect(mmPerUnit).toBeCloseTo(15.34, 1)
      expect(rigScale(size) * mmPerUnit * (style === 'male' ? 0.189 : 0.192)).toBeCloseTo(handLength(size))
      const p = choreograph(
        [60, 62, 64, 65, 67].map((n, i) => at('n' + (n - 53), i * 0.37, i * 0.37 + 0.25)),
      )
      const start = handPose('R', p.at(0), size)!.center
      for (let i = -0.18; i < 1.7; i += 1 / 100) {
        const cues = p.at(i)
        expect(cues.every((g) => g.hand === 'R')).toBe(true)
        const frame = handPose('R', cues, size)!
        expect(frame.center.distanceTo(start)).toBeLessThan(0.5)
        for (const tip of frame.tips)
          if (tip.g?.touch === 1)
            expect(tip.position.distanceTo(frame.center.clone().add(tip.root))).toBeLessThan(
              tip.reach + 0.003,
            )
      }
    })
})
describe('Playing the panel', () => {
  it('prepares a finger before the attack, uses a left-handed transport grip, and does not lose the third control', () => {
    const p = choreograph([at('rec', 1, 1.72), at('play', 1.2, 1.63), at('n7', 1.32, 1.97)])
    expect(p.conflicts).toEqual([])
    expect(p.at(1.15)).toContainEqual(
      expect.objectContaining({ hand: 'R', key: 'n7', finger: 2, touch: 0 }),
    )
    expect(p.at(1.44).map((g) => [g.key, g.hand, g.finger])).toEqual([
      ['play', 'L', 2],
      ['rec', 'L', 3],
      ['n7', 'R', 2],
    ])
    const cues = p.at(1.44)
    const centers = (['L', 'R'] as const).map(
      (h) => handPose(h, cues, { style: 'male', handScale: 100 }, closeGrip(cues))!.center,
    )
    expect(centers[1].x - centers[0].x).toBeGreaterThan(5.5)
  })
  it('auditions the actual note with one hand while the other pinches and turns the blue encoder', () => {
    const movie = screenMovie({ screen: 'FM', key: 60, turn: 'blue', values: [70, 50, 40, 30], from: 0 })
    const pose = movieActor(movie, 0.77, true, true)
    expect(pose.pressed).toContain('n7')
    const down = pose.gestures.filter((g) => g.touch > 0.95)
    expect(down.filter((g) => g.key === 'k0').map((g) => [g.hand, g.finger])).toEqual([
      ['R', 1],
      ['R', 2],
    ])
    expect(down.find((g) => g.key === 'n7')?.hand).toBe('L')
    expect(movieActor(movie, 2, true, true).dial!.angle).toBeGreaterThan(pose.dial!.angle)
    expect(movieActor(movie, 0.77, true, true).gestures).toEqual(pose.gestures)
  })
  it('retains Shift while moving the blue dial and holding a note, and exposes impossible simultaneous grips', () => {
    const plan = choreograph([
      at('shift', 0, 2),
      { ...at('k0', 0.3, 1.5), turn: (t) => t - 0.6 },
      at('n7', 0.5, 1.27),
    ])
    expect(plan.conflicts).toHaveLength(0)
    expect(
      plan
        .at(1)
        .filter((g) => g.touch === 1)
        .map((g) => g.key)
        .sort(),
    ).toEqual(['k0', 'k0', 'n7', 'shift'])
    expect(
      choreograph(['k0', 'k1', 'k3'].map((key) => ({ ...at(key, 0, 1), turn: () => 0 }))).conflicts,
    ).toHaveLength(1)
  })
  it('uses the same modifier on menu paths, entry and replay and never fingers sequencer output', () => {
    for (const m of [
      screenPath({ screen: 'FM' }),
      screenPath({ screen: 'Pattern' }),
      screenMovie({ screen: 'Endless', enter: true, hits: [{ step: 1, note: 60 }], length: 2 }),
    ]) {
      const plan = movieHands(m).plan
      expect(plan.conflicts).toHaveLength(0)
      expect(plan.placed.find((c) => c.key === 'shift')).toMatchObject({ hand: 'L', finger: 1 })
    }
    const m = screenMovie({ screen: 'Finger', voice: 'drum' })
    expect(movieHands(m).contacts.map((c) => c.key)).toEqual(['n0', 'n2'])
    expect(movieHands(m).plan.placed.every((c) => c.hand === 'R')).toBe(true)
  })
})
