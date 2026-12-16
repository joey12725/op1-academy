import { test, expect } from 'vitest'
import { ensembleFile } from './music-example'
import { parseMidi } from '../src/lessons/midi'
import { bandOptions, songBand, bandEvents, savedSong } from '../src/lessons/band'
import { arrangePart } from '../src/lessons/passage'
import { sourceSchema, type PersonalStudy } from '../src/lessons/types'
import { addBand, placeBand, recordedBand } from '../src/lessons/remix'
import { balanceStems, recordedPass, onePass, fullPasses } from '../src/lessons/layers'
import { arrange, initialPlan, renderRate } from '../src/audio/arrange'
import type { TakeMeta } from '../src/lib/progress'

const song = parseMidi(ensembleFile().buffer)
const pick = { track: 0, first: 0, bars: 2, role: 'Melody' as const, reduction: 'full' as const, grid: 0 }
const { source, target } = arrangePart(song, pick, { kind: 'midi', title: 'Turn', changes: [] })
const { available, suggested } = bandOptions(song, pick)
test('all pitched parts follow the same semitone shift, without changing the drum kit or giving away a doubled tune', () => {
  expect(target.transpose).toBe(3)
  expect(target.bpm).toBe(150)
  expect(target.beats).toBe(8)
  expect(available).toHaveLength(4)
  expect(suggested.map((p) => p.role)).toEqual(['Drums', 'Bass'])
  expect(sourceSchema.parse({ ...source, companions: suggested }).companions).toEqual(suggested)
  const voices = songBand({ ...target, octave: -1 }, [...suggested, available[2]])!.voices
  expect(voices[0].hits.map((h) => h.note)).toEqual([53, 55, 53, 55, 61, 53, 55, 53])
  expect(voices[1].hits.map((h) => h.note)).toEqual([41, 41, 48, 41, 46, 46, 48, 41])
  expect(voices[2].hits[0].note).toBe(65)
  expect(suggested[1].hits[0].note).toBe(38)
  expect(bandOptions(song, { ...pick, track: 1, role: 'Drums' }).suggested.map((p) => p.role)).toEqual([
    'Bass',
    'Chords',
  ])
})
test('saved song parts are small, bounded and unique even if a replacement file is malformed', () => {
  expect(sourceSchema.safeParse({ ...source, companions: available }).success).toBe(false)
  expect(sourceSchema.safeParse({ ...source, companions: [suggested[1], suggested[1]] }).success).toBe(
    false,
  )
  expect(
    sourceSchema.safeParse({
      ...source,
      companions: [{ ...available[0], hits: Array(200).fill(available[0].hits[0]) }],
    }).success,
  ).toBe(false)
  const rest = structuredClone(song)
  rest.parts[1].notes = rest.parts[1].notes.slice(0, 4)
  rest.parts[2].notes = [{ note: 41, beat: 2, length: 3, velocity: 90 }]
  expect(bandOptions(rest, { ...pick, first: 1, bars: 1 }).available.map((v) => v.part)).toEqual([2, 3, 4])
  expect(bandOptions(rest, { ...pick, first: 1, bars: 1 }).available[0].hits[0]).toMatchObject({
    note: 41,
    beat: 0,
    length: 1,
  })
})
test('a bar-two rehearsal plays only that bar and a longer take loops the pattern in the learner’s meter', () => {
  const band = songBand(target, suggested, { lesson: 'x', offset: 4, level: 0.55, parts: [1, 2] })!
  expect(bandEvents(band, 4).map((h) => h.note)).toEqual([61, 46, 53, 46, 55, 48, 53, 41])
  const short = songBand({ ...target, beats: 3, meter: '3/4' }, suggested, {
    lesson: 'x',
    level: 0.5,
    parts: [1],
  })!
  expect(bandEvents(short, 7).map((h) => h.note)).toEqual([53, 55, 53, 53, 55, 53, 53])
  expect(bandEvents(short, 7).map((h) => h.beat)).toEqual([0, 1, 2, 3, 4, 5, 6])
  expect(songBand(target, suggested, { lesson: 'x', level: 0.5, parts: [] })).toBeUndefined()
})
test('a take replaces only the lead, dropping the count-in and backing, keeping common levels across mutes', () => {
  const s = { id: 'test', target } as PersonalStudy
  const t = { lesson: s.id, guide: 'Free take', seconds: 5, bpm: 120, downbeat: 0.5 } as TakeMeta
  expect(onePass(s, t)).toBe(true)
  expect(onePass(s, { ...t, includesBacking: true })).toBe(false)
  expect(onePass(s, { ...t, seconds: 3 })).toBe(false)
  const raw = new Float32Array(48000 * 5).fill(-1).fill(0.35, 24000, 216000)
  const you = recordedPass(s, t, { mono: raw, rate: 48000 })
  expect(you.mono).toHaveLength(4 * renderRate)
  expect(you.mono[1000]).toBeCloseTo(0.35)
  const stems = balanceStems([
    you,
    { ...you, name: 'Drums' },
    { ...you, name: 'Bass' },
    { ...you, name: 'Chords' },
  ])
  const loop = { id: 'x', name: 'Mix', stems, bars: 2, seconds: 4, start: 0 }
  const plan = initialPlan(2)
  plan.sections[1].mute = [1]
  const mix = arrange(loop, plan.sections)
  const gaps = 4 * renderRate
  expect(mix[1000]).toBeCloseTo(mix[1000 + gaps * 2])
  expect(mix[1000] - mix[1000 + gaps]).toBeCloseTo(0.35 * stems[1].gain!)
  expect(mix[1000 + gaps]).toBeGreaterThanOrEqual(0.34 * stems[0].gain!)
  expect(mix[1000]).toBeLessThan(1)
})
test('a second locally taught part plays against the same transposed melody after a reload', () => {
  const study = {
    id: 'test',
    target,
    source: { ...source, companions: [...suggested, available[2]], bar: 5 },
  } as PersonalStudy
  const next = savedSong(study, 0)!
  expect(next.saved.role).toBe('Drums')
  expect(next.saved.base).toBe(4)
  expect(next.song.parts).toHaveLength(4)
  expect(next.song.parts[3].notes.map((h) => h.note)).toEqual([53, 60, 65, 76, 72, 67, 60, 65])
  expect(next.song.parts[1].notes[0].note).toBe(41)
  const drum = arrangePart(next.song, { ...pick, track: 0, role: 'Drums' }, next.source)
  expect(drum.target.transpose).toBe(0)
  expect(drum.target.hits.map((h) => h.note)).toEqual([53, 55, 53, 55, 61, 53, 55, 53])
  expect(drum.target.bpm).toBe(target.bpm)
})
test('a sixteen-bar recording preserves a different last ending, without inventing an unfinished pass', () => {
  const lesson = { id: 'test', target } as PersonalStudy
  const meta = {
    lesson: lesson.id,
    guide: 'Free take',
    seconds: 16.47,
    bpm: 120,
    downbeat: 0.5,
  } as TakeMeta
  expect(fullPasses(lesson, meta)).toBe(4)
  expect(fullPasses(lesson, { ...meta, seconds: 16 })).toBe(3)
  expect(fullPasses(lesson, { ...meta, downbeat: -0.02, seconds: 15.96 })).toBe(4)
  expect(
    fullPasses(lesson, {
      ...meta,
      band: { backing: 'off', genre: 0, song: { parts: [1], lesson: 'test', level: 0.33, offset: 4 } },
    }),
  ).toBe(0)
  const audio = { mono: new Float32Array(16500).fill(0.1).fill(-0.5, 12500), rate: 1000 }
  expect(recordedPass(lesson, meta, audio, 0).mono[1200]).toBeCloseTo(0.1)
  expect(recordedPass(lesson, meta, audio, 3).mono[1200]).toBeCloseTo(-0.5)
  for (const pass of [-1, 4, 1.5]) expect(() => recordedPass(lesson, meta, audio, pass)).toThrow(/pass/)
})
test('mixing respects the recorded parts, volume and offset even in an archived version', () => {
  const record = { id: 'test', target, archived: true, source: { companions: suggested } } as PersonalStudy
  const song = { lesson: 'test', level: 0.3, offset: 4, parts: [1] }
  const meta = {
    lesson: 'test',
    guide: 'By ear',
    bpm: 98,
    downbeat: 0,
    seconds: 3,
    band: { song },
  } as TakeMeta
  const mix = recordedBand(meta, record)!
  expect(mix.voices).toHaveLength(1)
  expect(mix.level).toBe(0.3)
  expect(mix.offset).toBe(4)
  expect(recordedBand({ ...meta, includesBacking: true }, record)).toBeUndefined()
  expect(recordedBand({ ...meta, lesson: 'other' }, record)).toBeUndefined()
  expect(
    recordedBand({ ...meta, band: { ...meta.band!, song: { ...song, parts: [1, 99] } } }, record),
  ).toBeUndefined()
})
test('a fractional loop period never accumulates drift, releases overlap and negative downbeats are cropped', () => {
  const data = new Float32Array(700)
  data[0] = 1
  data[33] = 0.3
  data[610] = 0.4
  const mono = placeBand(data, 30000, 1000, 0.6104, -0.033)
  expect(mono[0]).toBeCloseTo(0.3)
  expect(mono[577]).toBeCloseTo(1.4)
  expect(mono[3]).toBe(0)
  expect(mono[Math.round(48 * 610.4 - 33)]).toBeCloseTo(1.4)
  expect(mono[48 * 610 - 33]).toBe(0)
  const a = new Float32Array([0, 1]),
    b = new Float32Array([-0.2, 0])
  addBand([a, b], new Float32Array([0, 1]))
  expect(a[1]).toBeCloseTo(0.98)
  expect(b[0]).toBeCloseTo(-0.098)
  expect(b[1]).toBeCloseTo(0.49)
})
