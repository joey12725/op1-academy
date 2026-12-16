import { describe, it, expect } from 'vitest'
import * as T from 'three'
import { recipes } from '../src/course/recipes'
import { demonstrate, stepMatched, liveHands } from '../src/instrument/demonstration'
import { byId } from '../src/instrument/layout'
import { solveFinger, closeGrip } from '../src/instrument/hands'
import { gestures } from '../src/instrument/fingering'

describe('Articulated hands', () => {
  it('allows extra clearance for two hands on adjacent drum keys without moving an encoder pinch', () => {
    const index = { hand: 'L' as const, key: 'n0', finger: 2, weight: 1, touch: 1 }
    const other = { ...index, hand: 'R' as const, key: 'n2' }
    expect(closeGrip([index])).toBe(0)
    expect(closeGrip([index, other])).toBeCloseTo(1)
    expect(closeGrip([index, { ...other, key: 'n16' }])).toBe(0)
    expect(closeGrip([index, { ...other, angle: 0 }])).toBe(0)
    expect(closeGrip([index, { ...other, weight: 0.1 }])).toBeLessThan(0.3)
  })
  it('preserves the three phalange lengths across a reach and a curl', () => {
    const start = new T.Vector3(0.018, 0.012, 0.02),
      lengths = [0.04, 0.027, 0.019]
    for (let i = 0; i <= 40; i++) {
      const target = new T.Vector3(i * 0.0008, -0.02, -0.011 - 0.0016 * i)
      const points = solveFinger(start, target, lengths)
      for (const [j, distance] of lengths.entries())
        expect(points[j].distanceTo(points[j + 1])).toBeCloseTo(distance, 7)
      if (target.distanceTo(start) < 0.085) expect(points[3].distanceTo(target)).toBeCloseTo(0, 7)
    }
  })
  it('keeps one finger on a sounding key throughout a substitution', () => {
    const hits = [{ beat: 0, length: 2, note: 64, hand: 'R' as const, finger: 3, swap: 1 }]
    for (let i = 0; i < 30; i++) {
      const touches = gestures({ hits, beat: 0.56 + i * 0.034, bpm: 78, mistake: false }).filter(
        (g) => g.touch > 0.8,
      )
      expect(touches.length).toBeGreaterThan(0)
      if (i === 14) expect(touches.map((g) => g.finger)).toEqual([3, 1])
    }
  })
  it('assigns different fingers to chord notes', () => {
    expect(liveHands([7, 11, 14]).map((g) => g.finger)).toEqual([1, 3, 5])
    expect(liveHands([1, 3, 7, 14, 19, 23]).map((g) => g.hand)).toEqual(['L', 'L', 'L', 'R', 'R', 'R'])
    expect(liveHands([4, 4])).toHaveLength(1)
  })
  it('animates the dial and holds Shift continuously while entering an Endless phrase', () => {
    const seq = recipes.endless.moves[3]
    for (const time of [1, 1.55, 1.72, 2.47, 2.93, 3.24, 4.13]) {
      expect(demonstrate(seq, time).pressed).toContain('shift')
    }
    const a = demonstrate(recipes.mix.moves[2], 0.7),
      b = demonstrate(recipes.mix.moves[2], 1.49)
    expect(a.dial?.angle).toBeLessThan(b.dial!.angle)
    expect(b.cues.map((c) => c.key)).toEqual(['shift', 'k1', 'k1'])
    expect(b.cues.map((c) => c.finger)).toEqual([1, 1, 2])
  })
  it('never assigns simultaneous targets to the same finger in a guide', () => {
    for (const recipe of Object.values(recipes))
      for (const move of recipe.moves) {
        for (let t = 0; t < move.grips.length * 2.22; t += 0.21) {
          const { cues } = demonstrate(move, t)
          expect(new Set(cues.map((c) => c.hand + c.finger)).size).toBe(cues.length)
          for (const c of cues) expect(byId.get(c.key)).toBeTruthy()
        }
      }
  })
  it('requires the right combination, actual encoder movement or a true choice', () => {
    const matches = (
      g: (typeof recipes.tape.moves)[number]['grips'][number],
      key: string,
      down: string[],
      amount?: number,
    ) => stepMatched(g, key, amount, new Set(down))
    const group = recipes.endless.moves[0].grips[0]
    expect(matches(group, 'shift', ['shift'])).toBe(false)
    expect(matches(group, 'seq', [])).toBe(false)
    expect(matches(group, 'seq', ['shift'])).toBe(true)
    expect(matches(recipes.tape.moves[1].grips[0], 't4', [])).toBe(true)
    expect(matches(recipes.welcome.moves[3].grips[0], 'volume', [])).toBe(false)
    expect(matches(recipes.welcome.moves[3].grips[0], 'volume', [], -2)).toBe(true)
  })
})
describe('Illustrated hardware steps', () => {
  it('constructs every walkthrough and dial page without changing the playable instrument', async () => {
    const { machine, screenDials } = await import('../src/instrument/machine')
    const { exampleScreen } = await import('../src/instrument/exampleScreen')
    const saved = structuredClone({ page: machine.page, settings: machine.settings, tape: machine.tape })
    for (const recipe of Object.values(recipes))
      for (const move of recipe.moves) {
        for (const seconds of [0.2, 1, 2.65, 4.33, 6.1]) {
          const frame = exampleScreen({ move, seconds, gesture: demonstrate(move, seconds) })!
          expect(frame, recipe.title).toBeDefined()
          expect(frame.tape).not.toBe(machine.tape)
          const { values } = screenDials(frame)
          expect(values.length, recipe.title).toBe(4)
          expect(
            values.some(
              (value) => value === undefined || (typeof value === 'number' && !Number.isFinite(value)),
            ),
            recipe.title,
          ).toBe(false)
        }
      }
    expect({ page: machine.page, settings: machine.settings, tape: machine.tape }).toEqual(saved)
  })
  it('snapshot recognition needs the full hold', () => {
    const grip = recipes.snapshot.moves[2].grips[0]
    expect(stepMatched(grip, 's1', undefined, new Set())).toBe(false)
    expect(stepMatched(grip, 's1', 5, new Set())).toBe(true)
  })
  it('rearticulates a failed finger transfer without changing the original score', async () => {
    const { notes, contrast } = await import('../src/course/patterns')
    const source = notes('E:31 - F:2')
    const output = contrast(source)
    expect(output.hits.map((h) => h.note)).toEqual([64, 64, 65])
    expect(output.hits[0].length).toBeLessThan(output.hits[1].beat)
    expect(output.hits[1].finger).toBe(1)
    expect(source.hits[0].swap).toBe(1)
    const chord = contrast(notes('C:1+E:3+G:5 -'))
    expect(chord.hits.map((h) => h.finger)).toEqual([1, 3, 5])
    expect(chord.hits[0].beat).toBeLessThan(chord.hits[1].beat)
    expect(chord.hits[1].beat).toBeLessThan(chord.hits[2].beat)
  })
})
import { course } from '../src/course/course'
import { playableHands } from '../src/lib/handPlan'
import { genres, gridPhrase, makeGrid } from '../src/course/patterns'
import type { Hit, Phrase } from '../src/lib/music'
describe('Fingering for music without a score', () => {
  function verify(hits: Hit[], title: string) {
    for (const h of hits) {
      expect(h.hand, title).toBeOneOf(['L', 'R'])
      expect(h.finger, title).toBeOneOf([1, 2, 3, 4, 5])
      const held = hits.filter((n) => n.beat <= h.beat && n.beat + n.length > h.beat + 0.01)
      expect(new Set(held.map((n) => n.hand + String(n.finger))).size, title).toBe(held.length)
    }
  }
  it('preserves all authored fingerings and never assigns two held notes to one finger', () => {
    for (const { title, phrase } of course) {
      const guided = playableHands(phrase)
      verify(guided.hits, title)
      expect(guided, title).toBe(phrase)
    }
  })
  it('leaves the right hand free for hats and uses both hands for the octave lesson', () => {
    const [k, h, s] = course[1].phrase.hits
    expect([k.hand, s.hand, h.hand]).toEqual(['L', 'L', 'R'])
    const octave = course.find((c) => c.title === 'An octave of space')!.phrase
    expect(octave.hits.slice(0, 2).map((h) => h.hand)).toEqual(['L', 'R'])
  })
  it('can handle simultaneous attacks on every drum row and changing templates', () => {
    genres.forEach(({ name }, i) => verify(gridPhrase(makeGrid(i)).hits, name))
    const grid = makeGrid(0)
    grid.rows.forEach((row) => row.fill(true))
    verify(gridPhrase(grid).hits, 'seven drums')
  })
  function notes(input: number[][]): Phrase {
    return {
      beats: 8,
      kind: 'synth',
      hits: input.map(([note, beat = 0, length = 0.8]) => ({ note, beat, length })),
    }
  }
  it('plans a real chord and a passing note over a held bass with separate hands', () => {
    const c = notes([[60], [64], [67]])
    expect(playableHands(c).hits.map((h) => h.finger)).toEqual([1, 3, 5])
    expect(c.hits[0].finger).toBeUndefined()
    expect(playableHands(c)).toBe(playableHands(c))
    const tune = notes([[53, 0, 4], [70], [72, 1], [71, 2], [70, 3]])
    const result = playableHands(tune)
    verify(result.hits, 'sustain')
    expect(result.hits.map((h) => h.hand)).toEqual(['L', 'R', 'R', 'R', 'R'])
  })
  it('fits a five-note run and corrects conflicting fingers without retiming it', () => {
    const run = notes([[60], [62, 1], [64, 2], [65, 3], [67, 4]])
    expect(playableHands(run).hits.map((h) => h.finger)).toEqual([1, 2, 3, 4, 5])
    const chord = notes([[60], [64], [67]])
    chord.hits.forEach((n) => {
      n.hand = 'R'
      n.finger = 2
    })
    const revised = playableHands(chord)
    verify(revised.hits, 'generated chord')
    expect(revised.hits.map((h) => h.beat)).toEqual([0, 0, 0])
  })
})
it('keeps resting wrists on their own sides across a wide melody and preserves the positions in the join', () => {
  const tune = [53, 60, 65, 76, 72, 67, 60, 65, 67, 63, 60, 60, 65, 67, 70, 65]
  const input: Phrase = {
    kind: 'synth',
    beats: 16,
    hits: tune.map((note, beat) => ({ beat, note, length: 0.75 })),
  }
  const line = playableHands(input).hits
  expect(line.map((n) => n.note)).toEqual(tune)
  expect(line[3].hand).toBe('R')
  expect(line[0].hand).toBe('L')
  expect(Math.max(...line.filter((h) => h.hand === 'L').map((h) => h.note))).toBeLessThan(
    Math.min(...line.filter((h) => h.hand === 'R').map((h) => h.note)),
  )
  for (let beat = 4; beat < 12; beat += 0.05) {
    const cues = gestures({ hits: line, beat, bpm: 110, mistake: false })
    const left = cues.filter((g) => g.hand === 'L').map((g) => Number(g.key.slice(1)))
    const right = cues.filter((g) => g.hand === 'R').map((g) => Number(g.key.slice(1)))
    expect(Math.max(...left)).toBeLessThan(Math.min(...right))
  }
})
