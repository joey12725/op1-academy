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
import { echoedPitches } from '../src/course/invention'
import { loadPhrase, newSeq, seqTick, sequenceForPhrase } from '../src/instrument/sequencers'
test('save short hooks as eight steps per bar with correct duration, leaving sixteenths and drums alone', () => {
  for (const p of [melody(firstRhythm), twoEndings(firstRhythm, 60)]) {
    const spec = sequenceForPhrase(p)
    expect(spec).toEqual({ name: 'Endless', division: 2 })
    const s = newSeq(spec.name, 'synth')
    loadPhrase(s, p.hits, p.beats, spec.division)
    expect(s.rate).toBe(4)
    expect(s.steps[0]).toHaveLength(2 * p.beats)
    expect(seqTick(s, 0, [60])).toMatchObject({ notes: [60], beats: 0.5, gates: [0.42] })
    expect(seqTick(s, 1, [60]).notes).toEqual([])
    expect(seqTick(s, 2, [64]).notes).toEqual([64])
  }
  const fast = melody(firstRhythm)
  fast.hits[1].beat = 1.25
  expect(sequenceForPhrase(fast)).toEqual({ name: 'Endless', division: 4 })
  expect(sequenceForPhrase(echoPhrase('drum'))).toEqual({ name: 'Pattern', division: 4 })
})
test('recognizes the correct pitch order independently of a late rhythm and avoids guessing from silence', () => {
  const p = melody([57, 0, 60, 62, 0, 0, 57, 0])
  const late = p.hits.map((h) => ({ note: h.note, at: h.beat * 1000 + 340 }))
  expect(echoedPitches(p, late)).toBe(true)
  expect(echoedPitches(p, [...late, { note: 57 }])).toBe(false)
  expect(echoedPitches(p, [])).toBeUndefined()
  expect(echoedPitches(p, late.reverse())).toBe(false)
  expect(echoedPitches(echoPhrase('drum'), late)).toBeUndefined()
})
import {
  homeBand,
  homeComparison,
  homeSets,
  homeReflection,
  lastEnding,
  matchingPitch,
} from '../src/course/homes'
import { recordedBand } from '../src/lessons/remix'
import { bandEvents } from '../src/lessons/band'
import { savedIdea } from '../src/course/invention'
import type { TakeMeta } from '../src/lib/progress'
import { makeGrid } from '../src/course/patterns'

test('a pitched idea keeps every retained pitch when editing rhythm and leaves the original ending untouched', () => {
  const keys = homeSets[0].keys
  const cells = [57, 0, 60, 62, 0, 0, 62, 0]
  const pattern = writePitch(cells, 1, 0, keys)
  expect(pattern).toEqual([57, 57, 60, 62, 0, 0, 62, 0])
  const raw = { cells: pattern, stage: 3, heard: [0, 57], ending: 0 }
  expect(savedIdea(raw, keys)).toEqual(raw)
  expect(savedIdea(raw, homeSets[1].keys).stage).toBe(0)
  const answer = twoEndings(pattern, 0, 62)
  expect(answer.hits.map((h) => h.note)).toEqual([57, 57, 60, 62, 62, 57, 57, 60, 62])
  expect(answer.hits.at(-1)?.beat).toBe(5.5)
  expect(answer.hits.every((n) => n.finger === undefined)).toBe(true)
})

test('the same four dry bars over two bass notes have unchanged timing, pulse and drums', () => {
  const set = homeSets[0],
    grid = makeGrid(2)
  const take = {
    downbeat: 0.21,
    seconds: 12.24,
    bpm: 80,
    latencyMs: 40,
    notes: [
      { time: 0.23, note: 57 },
      { time: 9, note: 62 },
      { time: 10, note: 57, origin: 'seq' },
    ],
    band: { home: 45, genre: 0, grid, backing: 'drums' },
  } as TakeMeta
  const result = homeComparison(take, set)!
  expect(result.clips).toEqual([
    { beat: 0, from: 0.21, to: 12.21 },
    { beat: 16, from: 0.21, to: 12.21 },
  ])
  const band = homeBand(result.lows, grid)
  expect(band.voices[0].hits.map((h) => h.note)).toEqual([45, 45, 45, 45, 50, 50, 50, 50])
  const drums = band.voices[1].hits
  expect(drums.slice(0, drums.length / 2)).toEqual(
    drums.slice(drums.length / 2).map((h) => ({ ...h, beat: h.beat - 16 })),
  )
  const replay = recordedBand(take)!
  const values = (b: typeof band) =>
    bandEvents(b, 16).map(({ note, beat, velocity }) => [note, beat, velocity])
  expect(values(replay)).toEqual(values(band))
  expect(lastEnding(take)).toBe(62)
  expect(homeReflection(set, lastEnding(take))).toContain('Your last key was D')
  expect(matchingPitch(62, 50)).toBe(true)
  expect(matchingPitch(60, 50)).toBe(false)
  expect(homeComparison(take, homeSets[1])).toBeUndefined()
  expect(homeComparison({ ...take, seconds: 10 }, set)).toBeUndefined()
  expect(homeComparison({ ...take, includesBacking: true }, set)).toBeUndefined()
  expect(homeComparison({ ...take, downbeat: undefined }, set)).toBeUndefined()
})
import { phraseFromTake } from '../src/course/patterns'
test('hearing your keys back removes the recording lead and input delay once, without moving the sequencer', () => {
  const n = { length: 0.25, note: 57, velocity: 0.8 }
  const p = phraseFromTake({
    kind: 'synth',
    bpm: 120,
    downbeat: 0.21,
    latencyMs: 40,
    notes: [
      { ...n, time: 0, heldAtStart: true },
      { ...n, time: 0.08 },
      { ...n, time: 0.24 },
      { ...n, time: 0.75 },
      { ...n, time: 1.21, origin: 'seq' },
      { ...n, time: 1.77 },
    ],
  })
  expect(p.hits.map((x) => x.beat)).toEqual([0, 1, 2, 3.04])
})
import { hookGrid } from '../src/course/invention'
test('the first bar travels from the dry take to the half-beat grid with the original pitches and rests', () => {
  const set = homeSets[0]
  const notes = [57, 60, 62, 57].map((note, i) => ({
    note,
    time: 0.21 + [0, 1, 1.5, 3][i] * 0.75,
    velocity: 0.64,
    length: 0.3,
  }))
  const phrase = phraseFromTake({ bpm: 80, kind: 'synth', downbeat: 0.21, notes })
  expect(hookGrid(phrase, set.keys)).toEqual({ bar: 1, cells: [57, 0, 60, 62, 0, 0, 57, 0], omitted: 0 })
  phrase.hits.unshift({ note: 57, beat: 0.97, length: 0.1 }, { note: 61, beat: 2, length: 0.2 })
  expect(hookGrid(phrase, set.keys)).toEqual({ bar: 1, cells: [57, 0, 60, 62, 0, 0, 57, 0], omitted: 2 })
  expect(hookGrid({ ...phrase, hits: [] }, set.keys)).toBeUndefined()
  expect(homeReflection(set, 60, 'Low D')).toContain('You heard it settle over low D')
  expect(homeReflection(homeSets[1], 67, 'About the same')).toContain('hang in the air over low A')
})
test('the first C replays a non-C Endless phrase at the entered pitch on the original OP-1', () => {
  const h = twoEndings([57, 0, 60, 62, 0, 0, 62, 0], 57, 62)
  const s = newSeq('Endless', 'synth')
  loadPhrase(s, h.hits, h.beats, 2)
  expect(seqTick(s, 0, [60]).notes).toEqual([57])
  expect(seqTick(s, 2, [60]).notes).toEqual([60])
  expect(seqTick(s, 0, [62]).notes).toEqual([59])
})
