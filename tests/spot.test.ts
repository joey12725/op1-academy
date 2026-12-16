import { expect, test } from 'vitest'
import { soloLine } from './music-example'
import { inspectLine } from '../src/lessons/hearing'
import { oneDifference } from '../src/lessons/spot'
import type { Passage } from '../src/lessons/types'

const keys = [60, 64, 67, 72, 67, 64, 62, 60]
const study: Passage = {
  kind: 'synth',
  beats: 8,
  bpm: 82,
  patch: 0,
  alternate: 1,
  octave: 0,
  transpose: 3,
  hits: keys.map((note, beat) => ({ beat, note: note + 3, length: 0.65 })),
}
const heard = inspectLine(soloLine(keys))
test('one local suggestion fits the pitch shift, tempo and clip offset without changing the lesson', () => {
  const t = structuredClone(study)
  t.hits[2].note = 68
  const result = oneDifference(t, heard, 1.25, 5.25)!
  expect(result).toMatchObject({ index: 2, change: 'pitch' })
  expect(result.proposed.hits[2].note).toBe(70)
  expect(t.hits[2].note).toBe(68)
  expect(result.region.from).toBeCloseTo(1.71, 1)
  expect(result.region.to).toBeCloseTo(3.22, 1)
  expect(result.before.hits.map((n) => n.note)).toEqual([67, 68, 75])
  expect(result.after.hits.map((n) => n.note)).toEqual([67, 70, 75])
  expect(result.after.hits.map((n) => n.beat)).toEqual([0, 1, 2])
  expect(oneDifference(result.proposed, heard, 1.25, 5.25)).toBeUndefined()
})
test('a note can be auditioned in its gap, with its surrounding notes intact', () => {
  const t = structuredClone(study)
  t.hits.splice(3, 1)
  const edit = oneDifference(t, heard, 0, 4)!
  expect(edit.change).toBe('add')
  expect(edit.before.hits.map((n) => n.beat)).toEqual([0, 2])
  expect(edit.after.hits.map((n) => n.beat)).toEqual([0, 1, 2])
  expect(edit.proposed.hits[3]).toMatchObject({ beat: 3, note: 75 })
  expect(edit.proposed.hits[4]).toEqual(study.hits[4])
  const broken = structuredClone(study)
  broken.hits[1].length = 0.3
  broken.hits.splice(2, 0, { beat: 1.5, note: 68, length: 0.25 })
  const remove = oneDifference(broken, heard, 0, 4)!
  expect(remove.change).toBe('omit')
  expect(remove.after.hits.map((n) => n.note)).toEqual([67, 70])
  expect(remove.before.hits.map((n) => n.note)).toEqual([67, 68, 70])
})
test('reject weak evidence, alternate timings, clipped attacks, unplayable replacements, two wrong pitches and chords', () => {
  const t = structuredClone(study)
  t.hits[1].note--
  const check = () => oneDifference(t, heard, 0, 4)
  expect(oneDifference(t, { ...heard, clean: false }, 0, 4)).toBeUndefined()
  expect(oneDifference({ ...t, kind: 'drum' }, heard, 0, 4)).toBeUndefined()
  t.hits[4].beat += 0.25
  expect(check()).toBeUndefined()
  t.hits[4].beat -= 0.25
  t.hits[2].note++
  expect(check()).toBeUndefined()
  t.hits[2].note--
  t.hits[4].beat = 3
  expect(check()).toBeUndefined()
  expect(oneDifference({ ...study, hits: study.hits.slice(1) }, heard, 0, 4)).toBeUndefined()
  const wide = keys.slice()
  wide[3] = 79
  expect(oneDifference(study, inspectLine(soloLine(wide)), 0, 4)).toBeUndefined()
})
test('an identical pitch in an adjacent slot cannot be confidently added or removed', () => {
  const repeated = keys.slice()
  repeated.splice(2, 0, 64)
  expect(oneDifference(study, inspectLine(soloLine(repeated)), 0, 4.5)).toBeUndefined()
})
