import { describe, expect, it } from 'vitest'
import { arpStaff } from '../src/instrument/sequenceScreen'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
import { screenScore } from '../src/instrument/screenScore'
import {
  crankTicks,
  seqTick,
  editSeq,
  newSeq,
  moveBalls,
  rotationSpeed,
  seqValues,
} from '../src/instrument/sequencers'

describe('the staff and the arpeggiator share a clock', () => {
  it('distinguishes a skipped pitch from a paused one across bar lines', () => {
    const arp = newSeq('Arpeggio', 'synth')
    arp.pattern = 1
    const keys = [60, 64, 67]
    expect(arpStaff(arp, keys, 0, 7)).toEqual([60, undefined, 64, undefined, 67, undefined, 60])
    arp.skip = true
    expect(arpStaff(arp, keys, 0, 7)).toEqual([60, undefined, 67, undefined, 64, undefined, 60])
  })
  it('matches playback across repeated short loops on a fast division', () => {
    for (const skip of [true, false]) {
      const movie = screenMovie({
        screen: 'Arpeggio',
        bpm: 168,
        rate: 1,
        rhythm: 5,
        skip,
        trigger: 1,
        arpType: 2,
      })
      for (const [i, pulse] of movie.pulses!.entries()) {
        const m = movie.sample(pulse.at + 1e-6).state
        expect(Math.floor(m.fingerTick!)).toBe(i)
        expect(arpStaff(m.seq, [...m.keys.values()], i, 1)[0]).toEqual(pulse.event.notes[0])
      }
    }
  })
})

describe('manual sequencing', () => {
  it('retains the automatic speed while blue is cranking', () => {
    for (const name of ['Endless', 'Tombola'] as const) {
      const s = newSeq(name, 'synth')
      const initial = [s.rate, ...s.physics]
      editSeq(s, 0, 1, true)
      editSeq(s, 0, 8, false)
      expect(s.manual).toBe(true)
      expect([s.rate, ...s.physics]).toEqual(initial)
      editSeq(s, 0, -1, true)
      editSeq(s, 0, 1, false)
      expect([s.rate, ...s.physics]).not.toEqual(initial)
    }
  })
  it('winds back through the first step and preserves rests in both directions', () => {
    const s = newSeq('Endless', 'synth')
    s.steps[0] = [60, 62, 64, 65].map((n) => ({ length: 1, notes: [n] }))
    s.pattern = 1
    expect([...crankTicks(undefined, 3), ...crankTicks(2, -4)].map((n) => seqTick(s, n, []).notes)).toEqual(
      [[60], [], [64], [], [60], [], [64]],
    )
    expect(crankTicks(undefined, -1)).toEqual([-1])
  })
})

describe('Tombola motion', () => {
  const spec = validVisual({ screen: 'Tombola', values: [67, 56, 100, 72], turn: 'white', from: 0 })!
  it('seeks back to exactly the same rebounds, settings, gestures and escape', () => {
    const m = screenMovie(spec)
    const snapshot = (t: number) => {
      const { state: s, dial, cue } = m.sample(t)
      return structuredClone({ angle: s.angle, balls: s.seq.balls, physics: s.seq.physics, dial, cue })
    }
    expect(snapshot(0).physics).toEqual([67, 56, 0, 72])
    const mid = snapshot(2.55)
    expect(mid.balls.length).toBeGreaterThan(0)
    expect(mid.dial).toBe(2)
    expect(mid.physics[2]).toBeGreaterThan(0)
    expect(movieActor(m, 2.55, true, false).dial?.id).toBe('k2')
    const tail = snapshot(5.99)
    expect(tail.balls).toHaveLength(0)
    expect(tail.physics[2]).toBe(100)
    expect(snapshot(2.55)).toEqual(mid)
    expect(movieActor(m, 0.36, true, false).pressed.has('n11')).toBe(true)
    expect(snapshot(5.99)).toEqual(tail)
  })
  it('makes harder impacts louder and stops sounding when emptied', () => {
    const scene = screenMovie(spec)
    const hits = screenScore(scene)
    expect(hits.length).toBeGreaterThan(3)
    expect(new Set(hits.map((h) => h.strength)).size).toBeGreaterThan(2)
    expect(hits.at(-1)!.at).toBeLessThan(4.5)
    expect(hits).toEqual(screenScore(scene))
    for (const hit of hits) {
      const s = scene.sample(hit.at + 0.0001).state.seq
      expect(s.balls.find((b) => b.note === hit.note)?.force).toEqual(hit.strength)
    }
  })
  it('never catches a note again when the opening closes', () => {
    const s = newSeq('Tombola', 'synth')
    s.physics = [50, 0, 100, 80]
    s.balls = [{ x: 0, y: -0.81, vx: 0, vy: -2, note: 60, flash: 0 }]
    const hit = () => {
      throw new Error('escaped note sounded')
    }
    moveBalls(s, 0, 0.02, hit)
    expect(s.balls[0].escaped).toBe(true)
    s.physics[2] = 0
    for (let i = 0; i < 50; i++) moveBalls(s, 0, 0.01, hit)
    expect(s.balls).toHaveLength(0)
    expect(rotationSpeed(50)).toBe(0)
    expect(rotationSpeed(67)).toBe(34)
    expect(seqValues(s, false)[0]).toBe(0)
  })
})
