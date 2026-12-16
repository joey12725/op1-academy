import { expect, test } from 'vitest'
import { loopSlice } from '../src/audio/auxiliary'
import { SampleCapture } from '../src/audio/sampling'
import { lfoHz, modulationAmounts } from '../src/audio/modulation'
import { newPatch } from '../src/instrument/patches'
test('sampler waits for a hit, keeps its attack and stops on the sample limit', () => {
  const rec = new SampleCapture(1000, 1)
  rec.settings(75, 90)
  expect(rec.push(new Float32Array(475))).toBe(false)
  expect(rec.started).toBe(false)
  rec.push(Float32Array.from([0.03, 0.1, 0.9, -0.1]))
  expect(rec.cursor).toBe(10)
  expect(rec.data[6]).toBeCloseTo(0.03)
  expect(rec.data[8]).toBeCloseTo(0.9)
  rec.settings(99, 90)
  expect(rec.push(new Float32Array(1000).fill(-0.96))).toBe(true)
  expect(rec.data.at(-1)).toBe(-1)
  expect(rec.cursor).toBe(1000)
})
test('the sample trigger times out without overwriting the destination', () => {
  const rec = new SampleCapture(100, 1)
  rec.settings(75, 50)
  expect(rec.push(new Float32Array(1000))).toBe(true)
  expect(rec.timeout).toBe(true)
  expect(rec.cursor).toBe(0)
})

test('clocked modulation and bender use the chosen controls', () => {
  const p = newPatch('FM')
  p.cycle = 0.5
  p.modOn = true
  expect(lfoHz(p, 90)).toBe(3)
  expect(modulationAmounts(p, [5, 50, 50, 0])).toEqual([0, 0, 0, 0])
  p.lfo = 'Bender'
  expect(modulationAmounts(p, [33, 99, 0, 50])).toEqual([0, 0, 0, 0])
  expect(modulationAmounts(p, [33, 99, 99, 50])[1]).toBeCloseTo(0.83)
})

test('line loops use only the selected audio and reject a silent browser tab', () => {
  const data = { rate: 8000, mono: new Float32Array(24000) }
  data.mono.fill(0.2, 8000, 16000)
  const cut = loopSlice(data, { start: 1, end: 2 })
  expect(cut.mono).toHaveLength(8000)
  expect(cut.mono.every((v) => v > 0.1)).toBe(true)
  expect(() => loopSlice(data, { start: 0, end: 1 })).toThrow(/silent/)
  expect(() => loopSlice(data, { start: 1, end: 1.01 })).toThrow(/short/)
})
