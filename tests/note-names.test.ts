import { expect, test } from 'vitest'
import { namesFor, otherKey } from '../src/instrument/noteNames'
import { scalePhrase } from '../src/lib/music'
const sharp = namesFor({ accidentals: 'sharp' })
const flat = namesFor({ accidentals: 'flat' })
test('every chromatic key gets one consistent spelling on its key, in the lane and in the editor', () => {
  for (let key = 53; key <= 76; key++) {
    for (const names of [sharp, flat]) {
      expect(names.shortLabel(key, 'synth')).toBe(names.noteName(key, false))
      expect(names.label(key, 'synth', true)).toBe(names.noteName(key))
      expect(names.label(key, 'drum')).toBe(sharp.label(key, 'drum'))
      expect(names.shortLabel(key, 'drum')).toBe(sharp.shortLabel(key, 'drum'))
    }
  }
  const notes = scalePhrase(53, 'Major', 'R')
    .hits.slice(0, 8)
    .map((h) => h.note)
  expect(notes.map((n) => flat.noteName(n, false))).toEqual(['F', 'G', 'A', 'B♭', 'C', 'D', 'E', 'F'])
  expect(sharp.noteName(56)).toBe('G♯3')
  expect(flat.noteName(56)).toBe('A♭3')
})
test('teach the equivalent name when the coach and keys disagree', () => {
  for (const text of [
    'Play F, C, A♭, G.',
    'Ab3 at the end',
    'Sing A-flat.',
    'Use A flat first.',
    'Hear Abmaj7.',
  ]) {
    expect(otherKey(text, 'sharp'), text).toMatchObject({ shown: 'G♯', written: 'A♭' })
    expect(otherKey(text, 'flat')).toBeUndefined()
  }
  expect(otherKey('Try C#4.', 'flat')).toMatchObject({ shown: 'D♭', written: 'C♯' })
  expect(otherKey('C–E flat–G', 'sharp')?.shown).toBe('D♯')
  for (const text of [
    'Above',
    'Ableton',
    'ABC',
    'Click A before C',
    'A and B',
    'The Fader',
    'CWO',
    'C#4',
    'Ebony',
  ])
    expect(otherKey(text, 'sharp'), text).toBeUndefined()
})
