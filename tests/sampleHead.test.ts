import { it, expect } from 'vitest'
import { samplePath, samplePosition } from '../src/audio/readHead'
import { patchFor } from '../src/instrument/patches'
import { screenMovie } from '../src/instrument/movie'
import { screenScore } from '../src/instrument/screenScore'
import { peakReader } from '../src/audio/samplePeaks'
import { starterKey } from '../src/audio/starter'

it('a drum one shot ends at its trimmed boundary, and the loop repeats at the shifted pitch', () => {
  const patch = patchFor('drum', 0)
  Object.assign(patch.slices[0], { start: 0.2, end: 0.7, pitch: -12 })
  const path = samplePath(patch, 53)
  expect(samplePosition(path, 0, 2)).toBeCloseTo(0.2)
  expect(samplePosition(path, 1, 2)).toBeCloseTo(0.45)
  expect(samplePosition(path, 2, 2)).toBeUndefined()
  Object.assign(patch.slices[0], { reverse: true, mode: 2 })
  const backwards = samplePath(patch, 53)
  expect(samplePosition(backwards, 0, 2)).toBeCloseTo(0.7)
  expect(samplePosition(backwards, 2.5, 2)).toBeCloseTo(0.575)
  expect(samplePosition(path, 0, 2)).toBeCloseTo(0.2)
})
it('a pitched sample traverses the attack once, then wraps between green and white in either direction', () => {
  const patch = patchFor('synth', 10)
  patch.params = [9.9, 29.7, 49.5, 89.1]
  const path = samplePath(patch, 72)
  expect(samplePosition(path, 0.025, 1)).toBeCloseTo(0.15)
  expect(samplePosition(path, 0.225, 1)).toBeCloseTo(0.35)
  patch.alt[0] = 99
  const rev = samplePath(patch, 60)
  expect(samplePosition(rev, 0.05, 1)).toBeCloseTo(0.85)
  expect(samplePosition(rev, 0.65, 1)).toBeCloseTo(0.45)
})
it('both screen and voice use the controls as they were at the last strike, even while scrubbing', () => {
  for (const screen of ['Drum', 'Sampler']) {
    const movie = screenMovie({ screen, turn: 'blue' })
    const events = screenScore(movie)
    for (const t of [4.2, 1.12, 2.2, 0.01]) {
      const h = events.findLast((ev) => ev.at <= t)!
      const read = movie.sample(t).state.sampleRead!
      expect(read.path).toEqual(samplePath(h.patch, h.note))
      expect(read.elapsed).toBeCloseTo(t - h.at)
    }
  }
})
it('keeps custom recordings separate from built-in audio and never re-renders a kit for a slice edit', () => {
  const kit = patchFor('drum', 0)
  const id = starterKey(kit)
  expect(id).not.toBe(starterKey(patchFor('drum', 2)))
  kit.slices[3].pitch = 4
  kit.slices[0].reverse = true
  expect(starterKey(kit)).toBe(id)
  kit.source = 'custom'
  expect(starterKey(kit)).toBe('')
  expect(starterKey(patchFor('drum', 1))).toBe('')
})
it('the next drum cannot leak into the previous waveform end marker', () => {
  const raw = new Float32Array(44100)
  raw[22049] = -0.164
  raw[22050] = 1
  const peak = peakReader(raw)
  for (const start of [0, 0.449, 0.499, 0.49997]) expect(peak(start, 0.5)).toBeCloseTo(0.164)
  expect(peak(0.5, 0.51)).toBe(1)
  expect(peak(0.6, 1)).toBe(0)
})
