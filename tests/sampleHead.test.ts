import { it, expect } from 'vitest'
import { samplePath, samplePoints, samplePosition } from '../src/audio/readHead'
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
import { screenSettings } from '../src/instrument/screenSettings'
import { blankScreen } from '../src/instrument/exampleScreen'
import { swapLayer } from '../src/instrument/dialLimits'
import { LastTurn } from '../src/instrument/dialTrace'
import { validVisual } from '../src/instrument/movie'
it('keeps exact last-key trims, gate, pitch and direction through Shift and a fine trim gesture', () => {
  const state = blankScreen('drum', 76, patchFor('drum', 0))
  Object.assign(state.slice, { pitch: 24, mode: 2, reverse: true, gain: 0.6 })
  const view = screenSettings(state)!.spec
  const movie = screenMovie(view)
  const result = movie.sample(4).state.slice
  expect(result).toMatchObject({ pitch: 24, end: 1, mode: 2, reverse: true, gain: 0.6 })
  expect(result.start).toBeCloseTo(23 / 24, 7)
  const shifted = swapLayer(view, movie.targets!)
  const alt = screenMovie(shifted)
  expect(alt.sample(4).state.slice).toEqual(result)
  state.shift = true
  const first = screenSettings(state)
  state.slice.start += 0.0001
  const last = screenSettings(state)
  const turns = new LastTurn()
  turns.add(1, 1000, first, last)
  const spec = turns.example()!.spec
  expect(validVisual(spec)).toEqual(spec)
  const move = screenMovie(spec)
  expect(move.sample(0).state.slice.start).toBeCloseTo(23 / 24, 7)
  expect(move.sample(4).state.slice.start).toBeCloseTo(23 / 24 + 0.0001, 7)
})
it('preserves full synth trim and narrow sustained region across shifted and unshifted views', () => {
  const state = blankScreen('synth', 72, patchFor('synth', 10))
  state.patch.params = [0, 58.02, 58.1, 96.53]
  state.patch.alt = [99, 0, 0, 73]
  state.shift = true
  const spec = screenSettings(state)!.spec
  for (const m of [screenMovie(spec), screenMovie(swapLayer(spec, spec.values!))]) {
    expect(m.sample(4).state.patch.params).toEqual(state.patch.params)
    expect(m.sample(4).state.patch.alt).toEqual(state.patch.alt)
  }
  expect(validVisual({ ...spec, otherPair: [NaN, 2] })).toBeUndefined()
  expect(validVisual({ ...spec, otherPair: [2, '3'] })).toBeUndefined()
  expect(validVisual({ ...spec, values: [0, 53.1, 58, 103] })).toBeUndefined()
  expect(validVisual({ screen: 'Levels', values: [0, 53.1, 58, 99] })).toBeUndefined()
})
import { sampleEdit, isolateHit } from '../src/instrument/sampleEdit'
import { newPatch } from '../src/instrument/patches'

it('isolates one attack while retaining the settings under Shift, then edits only one key', () => {
  const file = {} as AudioBuffer,
    other = {} as AudioBuffer
  const patch = patchFor('drum', 0)
  const orig = structuredClone(patch)
  const spec = isolateHit(
    { screen: 'Drum', key: 55, shift: true, values: [99, 1, 86, 33], otherPair: [75, 2] },
    [140, 1200, 1800],
    1,
    2,
  )!
  expect(spec.values?.[1]).toBeCloseTo(59.8)
  expect(spec.values?.[2]).toBeCloseTo(89.7)
  expect(sampleEdit(spec, file, patch, other)).toBeUndefined()
  const edit = sampleEdit(spec, file, patch, file)!
  expect(edit.key).toBe(55)
  expect(edit.apply?.()).toBe(true)
  expect(patch.slices[2]).toEqual({
    start: 0.598,
    end: 0.897,
    pitch: 12,
    gain: 0.5,
    reverse: true,
    mode: 2,
  })
  expect(sampleEdit(spec, file, patch, file)?.apply).toBeUndefined()
  const undo = sampleEdit(spec, file, patch, file)?.undo
  expect(undo?.()).toBe(true)
  expect(patch).toEqual(orig)
  expect(undo?.()).toBe(false)
  expect(edit.apply?.()).toBe(true)
  const stale = sampleEdit(spec, file, patch, file)?.undo
  patch.slices[2].gain = 0.4
  expect(stale?.()).toBe(false)
  expect(sampleEdit(spec, file, patch, file)?.undo).toBeUndefined()
})
it('moves pitched trim, collapses loop to hit start, and protects subsequent edits', () => {
  const file = {} as AudioBuffer
  const p = newPatch('Sampler', 'Glass', [0, 2, 97, 99])
  const spec = isolateHit(
    { screen: 'Sampler', key: 60, values: [0, 0, 0, 99], otherPair: [99, 65] },
    [140, 1200],
    1,
    2,
  )!
  const edit = sampleEdit(spec, file, p, file)!
  p.params[2] = 95
  expect(edit.apply?.()).toBe(false)
  expect(sampleEdit(spec, file, p, file)?.apply?.()).toBe(true)
  expect(p.params.slice(0, 3)).toEqual([59.202, 59.202, 59.202])
  expect(p.params[3]).toBe(99)
  expect(p.alt).toEqual([99, 0, 0, 65])
  p.fx[0] += 1
  expect(sampleEdit(spec, file, p, file)?.undo?.()).toBe(true)
  expect(p.params).toEqual([0, 2, 95, 99])
  expect(p.alt).toEqual([0, 0, 0, 80])
})
it('slowing a playing illustration spaces out hits without slowing the audio cursor', () => {
  const m = screenMovie({ screen: 'Drum', turn: 'blue' })
  const silent = m.sample(1.9).state.sampleRead!
  const spoken = m.sample(1.9, 0.25).state.sampleRead!
  expect(silent.elapsed).toBeCloseTo(0.3)
  expect(spoken.elapsed).toBeCloseTo(1.2)
  expect(spoken.gate).toBeCloseTo(silent.gate * 4)
  expect(spoken.path).toEqual(silent.path)
})
it('shows the exact playback edges when both ends of a factory loop share one dial position', () => {
  const p = patchFor('synth', 0)
  p.engine = 'Sampler'
  p.sampleWindow = [0.001, 0.101, 0.103, 0.997]
  p.params = [0, 10, 10, 99]
  p.alt[0] = 0
  expect(samplePoints(p)).toEqual(p.sampleWindow)
  expect(samplePath(p, 60)).toMatchObject({ start: 0.001, loopIn: 0.101, loopOut: 0.103, end: 0.997 })
  p.params[1] = 9.79
  expect(samplePoints(p)).toEqual([0.001, 9.79 / 99, 0.103, 0.997])
  expect(samplePath(p, 60).loopIn).toBe(9.79 / 99)
})
it('keeps both oscillator rows and the right drum key when sharing, turning and swapping a dual engine', () => {
  for (const drum of [false, true]) {
    const state = blankScreen(drum ? 'drum' : 'synth', 71, patchFor(drum ? 'drum' : 'synth', drum ? 1 : 0))
    state.patch.engine = drum ? 'D-Box' : 'D-Synth'
    const rows = { main: [18, 65, 82, 32], second: [36, 19, 26, 80] }
    Object.assign(drum ? state.dbox : state.patch, drum ? rows : { params: rows.main, alt: rows.second })
    for (const shift of [true, false]) {
      state.shift = shift
      const { spec } = screenSettings(state)!
      expect(spec.key).toBe(71)
      expect(spec.otherRow).toEqual(shift ? rows.main : rows.second)
      expect(validVisual({ ...spec, otherRow: [1, 2, 3, 100] })).toBeUndefined()
      const swapped = swapLayer(spec, spec.values!)
      expect(swapped.values).toEqual(spec.otherRow)
      for (const f of [spec, swapped]) {
        const m = screenMovie(f).sample(4).state
        expect(m.current).toBe(71)
        expect(drum ? m.dbox.main : m.patch.params).toEqual(rows.main)
        expect(drum ? m.dbox.second : m.patch.alt).toEqual(rows.second)
      }
    }
  }
})
