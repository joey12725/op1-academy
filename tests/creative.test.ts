import { expect, test } from 'vitest'
import { chordAt, harmony } from '../src/course/harmony'
import { lessonById } from '../src/course/course'
import {
  exampleSteps,
  firstRhythm,
  melody,
  rhythmFromLine,
  tapRhythm,
  twoEndings,
  writePitch,
} from '../src/course/invention'
import { echoPhrase, firstOccupiedBar } from '../src/course/invention'
import { newPiece, challenges, earTask } from '../src/course/pieces'
test('Pattern and Endless targets match the steps in the lessons', () => {
  const beat = exampleSteps(lessonById('p1-3'))!
  expect(beat.steps.flatMap((v, i) => v.map((n) => [i + 1, n]))).toEqual([
    [1, 53],
    [5, 55],
    [9, 53],
    [13, 55],
  ])
  expect(exampleSteps(lessonById('p3-3'))).toEqual({
    division: 2,
    steps: [[60], [], [64], [67], [], [64], [62], []],
  })
})
test('C Am F G follows the exact target voicing, handles a pickup and loops in two bars', () => {
  const progression = harmony(8)
  expect(progression.map((h) => [h.note, h.beat])).toEqual(
    lessonById('p4-8').phrase.hits.map((h) => [h.note, h.beat]),
  )
  expect(harmony(4, 4).map((h) => h.note)).toEqual([60, 65, 69, 59, 62, 67])
  expect(harmony(16).length).toBe(24)
  expect(chordAt(8)).toBe(0)
})
test('when choosing an ending only the last pitch moves', () => {
  const rhythm = tapRhythm([-0.4, -0.08, 1, 1.1, 1.54, 3.1, 4.25])
  expect(rhythm).toEqual(firstRhythm)
  const moved = writePitch(writePitch(rhythm, 2, 1), 3, 1)
  const original = melody(moved)
  expect(rhythmFromLine(original)).toEqual(firstRhythm)
  const both = twoEndings(moved, 60)
  expect(both.hits.map((h) => h.note)).toEqual([60, 62, 62, 62, 60, 62, 62, 60])
  expect(both.hits.map((h) => h.beat)).toEqual([0, 1, 1.5, 3, 4, 5, 5.5, 7])
})
test('echo exercises vary within a reachable five-finger shape or three-drum kit', () => {
  for (const kind of ['synth', 'drum'] as const) {
    const variety = new Set<string>()
    for (let i = 0; i < 300; i++) {
      const sample = echoPhrase(kind)
      variety.add(JSON.stringify(sample.hits))
      expect(
        sample.hits.every(
          (h) =>
            h.beat >= 0 &&
            h.beat + h.length <= 4 &&
            (kind === 'synth' ? [60, 62, 64, 67] : [53, 55, 61]).includes(h.note),
        ),
      ).toBe(true)
    }
    expect(variety.size).toBeGreaterThan(12)
    expect(
      firstOccupiedBar({
        kind,
        beats: 16,
        hits: [
          { note: 60, beat: 5, length: 5 },
          { note: 61, beat: 10, length: 0.2 },
        ],
      })?.hits,
    ).toEqual([{ note: 60, beat: 1, length: 3 }])
  }
})
test('independent pieces raise one demand at a time and reuse a personal note', () => {
  const plan = newPiece(1, 'Find a different ending')
  expect(plan.constraint).toBe(1)
  expect(plan.goal).toBe('Find a different ending')
  expect(newPiece(challenges.length).constraint).toBe(0)
  expect(earTask(lessonById('p4-1'))).toBe(0)
  expect(earTask(lessonById('p4-8'))).toBe(2)
})
import { sectionTimes } from '../src/audio/compare'
test('comparison windows clamp to the selected music and stay under two minutes including the gap', () => {
  expect(sectionTimes([210, 600], [320, 8], 120)).toEqual([
    { label: 'A', start: 0, end: 59, sourceOffset: 151 },
    { label: 'B', start: 60, end: 119, sourceOffset: 8 },
  ])
  expect(sectionTimes([1.5, 5], [30, -2], 10)).toEqual([
    { label: 'A', start: 0, end: 1.5, sourceOffset: 0 },
    { label: 'B', start: 2.5, end: 7.5, sourceOffset: 0 },
  ])
})
