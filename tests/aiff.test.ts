import { test, expect } from 'vitest'
import { aiff, drumAIFF, patchName, printDrums, readPositions, samplePatch } from '../src/audio/aiff'
import { decodeAIFF } from '../src/audio/files'
import { newPatch, type Slice } from '../src/instrument/patches'
const hit: Slice = { start: 0, end: 1, pitch: 0, reverse: false, gain: 1, mode: 0 }
const sound = Float32Array.from([-0.9, -0.25, 0, 0.25, 0.48, 0.86])
const basic = Array.from({ length: 24 }, (_, i) => ({ ...hit, start: i / 24, end: (i + 1) / 24 }))

test('standard mono audio plays without patch metadata', async () => {
  const data = await aiff(sound).arrayBuffer()
  const { mono, rate } = decodeAIFF(data)
  expect(rate).toBe(44100)
  sound.forEach((v, i) => expect(mono[i]).toBeCloseTo(v, 4))
  expect(readPositions(data, 1)).toBeUndefined()
  expect(new DataView(data).getUint32(4)).toBe(data.byteLength - 8)
  expect(patchName('Tin lid #2 & jar!')).toBe('Tinlid2jar')
  expect(patchName('../')).toBe('NewSound')
})
test.each([1.5, 12])(
  'inclusive drum endpoints use the whole 12-second address space (duration %d)',
  async (seconds) => {
    const kit = new Float32Array(44100 * seconds).fill(0.3)
    const slices = basic.map(({ start, end }) => ({ start, end }))
    slices[3] = { start: 0.25, end: 0.9 }
    const data = await drumAIFF(kit, 'clicks', slices).arrayBuffer()
    expect(decodeAIFF(data).mono.length).toBe(kit.length)
    const metadata = JSON.parse(
      new TextDecoder().decode(data.slice(50, 46 + new DataView(data).getUint32(42))),
    )
    expect(metadata.type).toBe('drum')
    expect(metadata.start[12] / 2147483646).toBeCloseTo(seconds / 24, 6)
    expect(metadata.end[23] / 2147483646).toBeCloseTo((kit.length - 1) / 529200, 6)
    const loaded = readPositions(data, seconds)!
    expect(loaded).toHaveLength(24)
    loaded.forEach((s, i) => {
      expect(s.start).toBeCloseTo(slices[i].start, 4)
      expect(s.end).toBeCloseTo(slices[i].end, 4)
    })
  },
)
test('drum edits are rendered once for identical hits and fit the hardware window', async () => {
  const p = newPatch('Drum', 'hits')
  p.slices = Array.from({ length: 24 }, (_, i) =>
    i ? hit : { ...hit, pitch: 12, reverse: true, gain: 0.5 },
  )
  const data = await samplePatch(sound, p, true).arrayBuffer()
  const { mono } = decodeAIFF(data)
  expect(mono).toHaveLength(9)
  expect(mono[0]).toBeCloseTo(0.43, 4)
  expect(mono[1]).toBeCloseTo(0.125, 4)
  expect(mono[3]).toBeCloseTo(-0.9, 4)
  expect(readPositions(data, 9 / 44100)?.[23]).toEqual({ start: 1 / 3, end: 1 })
  expect(() => printDrums(new Float32Array(44100 * 7), [{ ...hit, pitch: -12 }])).toThrow(/12 seconds/)
  expect(() => drumAIFF(new Float32Array(44100 * 13), 'too long', basic)).toThrow()
  expect(() => drumAIFF(sound, 'too few', [])).toThrow()
})
test('synth export trims and reverses at the recorded pitch', async () => {
  const p = newPatch('Sampler', 'job', [33, 33, 99, 99])
  p.alt[0] = 99
  const data = await samplePatch(sound, p, false).arrayBuffer()
  const { mono } = decodeAIFF(data)
  expect(mono).toHaveLength(4)
  expect(mono[0]).toBeCloseTo(0.86, 4)
  expect(mono[3]).toBe(0)
  expect(readPositions(data, 4 / 44100)).toBeUndefined()
})
test('reject malformed audio and ignore untrusted slice metadata', async () => {
  const invalid = await aiff(sound, {
    type: 'drum',
    start: Array(24).fill(-1),
    end: Array(24).fill(99),
  }).arrayBuffer()
  expect(readPositions(invalid, 2)).toBeUndefined()
  expect(readPositions(invalid.slice(0, 60), 2)).toBeUndefined()
  const data = await aiff(sound).arrayBuffer()
  expect(() => decodeAIFF(data.slice(0, 1))).toThrow(/AIFF/)
  expect(() => decodeAIFF(data.slice(0, -4))).toThrow(/Incomplete/)
  new DataView(data).setUint32(42, 6)
  expect(() => decodeAIFF(data)).toThrow(/audio/)
})
import { readDrum, readSynth } from '../src/audio/aiff'
import { samplePath } from '../src/audio/readHead'
test.each([false, true])(
  'a pitched sampler patch keeps its reference, level and fine loop after trimming (reverse %s)',
  async (reverse) => {
    const p = newPatch('Sampler', 'swell', [11, 40, 40, 88])
    p.sampleWindow = [1 / 9, 0.40501, 0.40589, 8 / 9]
    p.sampleRoot = 72
    p.alt = [reverse ? 99 : 0, 0, 0, 72]
    p.sampleGain = 1.36
    const before = samplePath(p, 72)
    const data = await samplePatch(new Float32Array(44100 * 3), p, false).arrayBuffer()
    const { mono } = decodeAIFF(data)
    const after = readSynth(data, mono.length / 44100)
    expect(after).toBeDefined()
    const v = samplePath(Object.assign(newPatch('Sampler'), after), 72)
    expect(v.speed).toBeCloseTo(1, 5)
    expect(v.gain).toBeCloseTo(before.gain, 3)
    expect(v.start).toEqual(0)
    expect(v.end).toBeCloseTo(1, 6)
    expect(v.loopIn).toBeCloseTo((before.loopIn - before.start) / (before.end - before.start), 6)
    expect(v.loopOut).toBeCloseTo((before.loopOut - before.start) / (before.end - before.start), 6)
    expect((v.loopOut - v.loopIn) * mono.length).toBeCloseTo(116.424, 2)
  },
)
test('load just the supported drum controls and retain slices when optional fields are missing', async () => {
  const row = (a: number) => Array(24).fill(a)
  const fields = { type: 'drum', drum_version: 2, start: row(0), end: row(12345678) }
  const source = await aiff(sound, {
    ...fields,
    pitch: row(6208),
    volume: row(4096),
    reverse: row(20000),
    playmode: row(25000),
    fx_type: 'unknown',
  }).arrayBuffer()
  expect(readDrum(source, 6 / 44100)?.[0]).toEqual({
    start: 0,
    end: 1,
    pitch: 12,
    gain: 0.25,
    reverse: true,
    mode: 2,
  })
  const simple = await aiff(sound, { ...fields, playmode: [-1] }).arrayBuffer()
  expect(readDrum(simple, 6 / 44100)?.[4]).toEqual({
    start: 0,
    end: 1,
    pitch: 0,
    gain: 1,
    reverse: false,
    mode: 0,
  })
})
test('discard out-of-bounds and inverted synth metadata', async () => {
  const file = async (knobs: number[], base_freq: number) =>
    readSynth(await aiff(sound, { type: 'sampler', knobs, base_freq }).arrayBuffer(), 0.2)
  expect(await file([30000, 17000, 15000, 1024, 0, 0, 0, 0], 440)).toBeUndefined()
  expect(await file([0, 0, 0, 32767, 0, 0, 0, 0], -100)).toBeUndefined()
  expect(await file([-1, 0, 0, 32767, 0, 0, 0, 0], 440)).toBeUndefined()
})
