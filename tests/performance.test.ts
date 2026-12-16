import { test, expect } from 'vitest'
import { ensembleFile } from './music-example'
import { openScore } from '../src/lessons/scoreFile'
import { arrangePart } from '../src/lessons/passage'
import { bandOptions } from '../src/lessons/band'
import { makeLocal } from '../src/lessons/local'
import { connectPassages } from '../src/lessons/connect'
import { personalSchema, type PersonalStudy, type StudyWork } from '../src/lessons/types'

const score = await openScore(ensembleFile(true, true).buffer, false)
function record(work: StudyWork) {
  const id = 'my-' + crypto.randomUUID()
  return personalSchema.parse({ ...work, id, family: id, schema: 1, version: 1, savedAt: 1 })
}
function setup() {
  const song = structuredClone(score)
  const [, drums, bass, pad] = song.parts
  drums.notes = drums.notes.filter((n) => n.beat >= 16)
  bass.notes = bass.notes.filter((n) => n.beat < 16 || n.beat >= 32)
  pad.role = 'Chords'
  pad.notes = [
    { beat: 0, length: 24, note: 64, velocity: 80 },
    { beat: 24, length: 16, note: 65, velocity: 80 },
  ]
  const pick = { track: 0, first: 0, bars: 2, role: 'Melody' as const, reduction: 'top' as const, grid: 4 }
  const draft = arrangePart(song, pick, { kind: 'midi', title: 'Window', changes: [] })
  draft.source.companions = bandOptions(song, pick).available.filter((p) => p.part === 2 || p.part === 3)
  const first = record(makeLocal({ role: 'Melody', question: '', prepared: draft }))
  first.target.hits[0].note = 61
  const add = (from: PersonalStudy, bar: number, short = false) =>
    record(connectPassages(from, song, bar, 2, short))
  return { song, first, add }
}
function visits() {
  const { first, add } = setup()
  const rows = [first]
  for (const bar of [3, 5, 7, 9, 11]) rows.push(add(rows.at(-1)!, bar))
  return rows
}
test('a late drummer can enter, a silent bass can return and a deliberate solo stays solo', () => {
  const { first, add } = setup()
  const verse = add(first, 3)
  const drop = add(verse, 5)
  expect(drop.source.companions!.find((p) => p.role === 'Drums')!.hits[0].beat).toBe(16)
  const quiet = add(drop, 7, true)
  expect(quiet.source.companions!.some((p) => p.role === 'Bass')).toBe(false)
  expect(quiet.source.scorePlan!.players).toContain(2)
  const back = add(quiet, 9)
  expect(back.source.companions!.find((p) => p.role === 'Bass')!.hits[0].beat).toBe(16)
  first.source.companions = undefined
  first.source.scorePlan!.fixedBand = true
  expect(add(first, 5).source.companions).toBeUndefined()
})
test('the twelfth bar is taught in a rolling window and keeps the tie at the new section', () => {
  const s = visits().at(-1)!
  expect(s.source).toMatchObject({ bar: 7, bars: 6 })
  expect(s.source.companions!.find((p) => p.role === 'Chords')!.hits).toHaveLength(1)
  expect(s.source.companions!.find((p) => p.role === 'Chords')!.hits[0]).toMatchObject({
    note: 65,
    beat: 0,
    length: 16,
  })
})
import { songRun, changeCue } from '../src/lessons/songRun'

test('play twelve bars in order with the edited opening, held pad, rest and returning bass', () => {
  const rows = visits()
  const copy = structuredClone(rows)
  const run = songRun(rows.at(-1)!, rows)!
  expect(rows).toEqual(copy)
  expect(run.target.hits).toHaveLength(48)
  expect(run.target.hits[0].note).toBe(61)
  expect(run.target.hits.map((h) => h.beat)).toEqual(Array.from({ length: 48 }, (_, i) => i))
  expect(run.target.beats).toBe(48)
  expect(run.sections.map((s) => s.source)).toEqual([1, 3, 5, 7, 9, 11])
  expect(run.parts.find((p) => p.role === 'Chords')!.hits.map((h) => [h.beat, h.length])).toEqual([
    [0, 24],
    [24, 16],
  ])
  expect(changeCue(run.parts, 16, 4)).toBe('Drums come in')
  expect(changeCue(run.parts, 32, 4)).toBe('Bass comes in')
  expect(run.parts.find((p) => p.role === 'Drums')!.hits[0].beat).toBe(16)
  expect(run.parts.find((p) => p.role === 'Bass')!.hits.map((h) => h.beat)).toEqual([
    ...Array.from({ length: 16 }, (_, i) => i),
    ...Array.from({ length: 16 }, (_, i) => 32 + i),
  ])
  expect(run.jumped).toBe(false)
})
import { runSchema, versionFrom, runBand } from '../src/lessons/runBand'
import { bandEvents } from '../src/lessons/band'
import { placeBand, recordedBand } from '../src/lessons/remix'
import { fullPasses } from '../src/lessons/layers'
import type { TakeMeta } from '../src/lib/progress'
test('a later start plays just that section through the end, with a held chord but no extra drum attacks', () => {
  const rows = visits(),
    run = songRun(rows.at(-1)!, rows)!
  const fromBarNine = versionFrom(run, 4, [1, 2, 3], 0.6)
  expect(runSchema.parse(fromBarNine).beats).toBe(16)
  expect(fromBarNine.sections.map((s) => s.at)).toEqual([0, 8])
  const band = runBand(fromBarNine)!
  expect(band.voices.find((p) => p.role === 'Chords')!.hits).toMatchObject([{ beat: 0, length: 8 }])
  expect(bandEvents(band, 16).every((h) => h.beat < 16)).toBe(true)
  expect(runBand(versionFrom(run, 1, [], 0.6))).toBeUndefined()
  expect(runBand(versionFrom(run, 1, [1, 2, 3], 0))).toBeUndefined()
})
test('a dry recording owns its band, cannot loop its ending in the mix or be treated like a short loop in Arrange', () => {
  const rows = visits(),
    last = rows.at(-1)!,
    run = songRun(last, rows)!
  const performance = runSchema.parse(versionFrom(run, 0, [1, 2, 3], 0.48, 2))
  const take = {
    performance,
    lesson: last.id,
    downbeat: 0,
    bpm: 95,
    seconds: 32,
    guide: 'Free take',
  } as TakeMeta
  expect(fullPasses(last, take)).toBe(0)
  const recorded = recordedBand(take)!
  expect(recorded.level).toBe(0.48)
  expect(recorded.beats).toBe(48)
  const snap = structuredClone(recorded)
  for (const row of rows) row.source.companions = undefined
  expect(recordedBand(take, last)).toEqual(snap)
  expect(recordedBand({ ...take, includesBacking: true }, last)).toBeUndefined()
  const wave = placeBand(Float32Array.of(1, 0.5), 10, 10, 0.2, 0, true)
  expect(wave).toEqual(Float32Array.of(1, 0.5, 0, 0, 0, 0, 0, 0, 0, 0))
  expect(runSchema.safeParse({ ...performance, beats: 47 }).success).toBe(false)
  expect(runSchema.safeParse({ ...performance, gap: performance.sections.length }).success).toBe(false)
})
test('jumps keep the student order. A different track, a circular history or a new register does not get spliced in', () => {
  const { first, add } = setup()
  const middle = add(first, 7),
    end = add(middle, 3)
  const rows = [first, middle, end]
  const run = songRun(end, rows)!
  expect(run.sections.map((v) => v.source)).toEqual([1, 7, 3])
  expect(run.jumped).toBe(true)
  first.source.scorePlan!.track = 2
  expect(songRun(middle, rows)).toBeUndefined()
  first.source.scorePlan!.track = 0
  middle.target.octave++
  expect(songRun(end, rows)).toBeUndefined()
  middle.target.octave--
  end.source.join!.previous = end.id
  expect(songRun(end, rows)).toBeUndefined()
})
test('a compatible edit to an archived window can update a NEW run, without erasing newer changes in the overlap', () => {
  const rows = visits()
  const earlier = rows[3]
  earlier.archived = true
  const edit = structuredClone(earlier)
  edit.id = 'my-' + crypto.randomUUID()
  edit.archived = false
  edit.version++
  edit.target.hits[0].note = 63
  edit.target.hits[25].note = 53
  const run = songRun(rows.at(-1)!, [...rows, edit])!
  expect(run.target.hits[0].note).toBe(63)
  expect(run.target.hits[25].note).toBe(rows.at(-1)!.target.hits[1].note)
  edit.target.octave++
  expect(songRun(rows.at(-1)!, [...rows, edit])!.target.hits[0].note).toBe(61)
})
import { songGroups } from '../src/lessons/songRun'
test('earlier exercises are tucked under the latest window. A branch, new part or unrelated song stays reachable', () => {
  const list = visits().reverse()
  const groups = songGroups(list)
  expect(groups).toHaveLength(1)
  expect(groups[0].current).toBe(list[0])
  expect(groups[0].prior).toEqual(list.slice(1))
  const branch = record(list[0])
  const separate = record(list[1])
  separate.source.scorePlan!.track = 3
  const shown = songGroups([separate, branch, ...list])
  expect(shown.map((x) => x.current)).toEqual([separate, branch, list[0]])
  expect(shown.flatMap((x) => [x.current, ...x.prior])).toHaveLength(list.length + 2)
})
import { bothTakes, returnPair, joinPairAudio, preferredLoop } from '../src/lessons/returnPair'
import { recoverControls } from '../src/lessons/runBand'
test('compare around the missing part against the same arrangement and never recommend a long performance as a loop', () => {
  const rows = visits(),
    last = rows.at(-1)!,
    run = songRun(last, rows)!
  const make = (gap?: number) =>
    ({
      id: crypto.randomUUID(),
      lesson: last.id,
      performance: versionFrom(run, 0, [1, 2, 3], 0.62, gap),
      seconds: 24.12,
      bpm: 120,
      downbeat: 0.13,
    }) as TakeMeta
  const a = make(),
    b = make(2)
  const window = { start: 6, end: 14, bars: 2, source: 5, prior: true, band: true }
  expect(returnPair(a, b)).toEqual(window)
  expect(returnPair(b, a)).toEqual(window)
  expect(returnPair(a, make(0))).toMatchObject({ start: 0, end: 6, prior: false })
  expect(returnPair(a, { ...b, seconds: 10 })).toBeUndefined()
  expect(returnPair(a, { ...b, bpm: 100 })).toBeUndefined()
  expect(returnPair(a, make())).toBeUndefined()
  expect(bothTakes([b], last.id)).toBeUndefined()
  expect(bothTakes([b, make(1), a], last.id)).toEqual([b, a])
  const jam = { id: crypto.randomUUID(), lesson: 'jam' } as TakeMeta
  expect(preferredLoop([{ ...a, keeper: true }, jam, b])).toEqual(jam)
  expect(preferredLoop([a, b])).toBeUndefined()
  a.performance!.parts[0].hits[0][0]++
  expect(returnPair(a, b)).toBeUndefined()
})
test('both returns share one backing and one gain even if the first performance clips', () => {
  const live = Float32Array.of(1, 0, 0.3, 0)
  const rest = Float32Array.of(0.1, 0, 0, 0)
  const bed = Float32Array.of(0.9, 0.25, 0.16, 0.11)
  joinPairAudio([[live], [rest]], bed)
  expect(live[0]).toBeCloseTo(0.98)
  expect(live[1]).toBe(rest[1])
  expect(live[3]).toBe(rest[3])
  expect(rest[2]).toBeCloseTo((0.16 * 0.98) / 1.9)
  expect(bed[1]).toBe(0.25)
})
test('resume a performance from the take and preserve the mix, start, click and absolute gap', () => {
  const rows = visits(),
    run = songRun(rows.at(-1)!, rows)!
  const stored = runSchema.parse({
    ...versionFrom(run, 1, [1, 2], 0.45, 3),
    selected: [1, 2],
    click: false,
  })
  expect(recoverControls(run, stored)).toEqual({
    from: 1,
    click: false,
    leave: 3,
    mix: { level: 0.45, parts: [1, 2], muted: false },
  })
  expect(recoverControls(run, versionFrom(run, 0, [1], 0.58))?.mix.parts).toEqual([1])
  expect(recoverControls(run, { ...stored, transpose: stored.transpose + 1 })).toBeUndefined()
  stored.sections[0].source++
  expect(recoverControls(run, stored)).toBeUndefined()
})
import { playableEdition } from '../src/lessons/songRun'
test('replay uses a compatible correction of the last lesson, never another key or track', () => {
  const rows = visits()
  const last = rows.at(-1)!
  const take = versionFrom(songRun(last, rows)!, 0, [1, 2, 3], 0.58, 2)
  const edit = structuredClone(last)
  edit.id = 'my-' + crypto.randomUUID()
  edit.target.hits[0].note++
  last.archived = true
  rows.unshift(edit)
  expect(playableEdition(last.id, rows)).toBe(edit)
  expect(recoverControls(songRun(edit, rows)!, take)).toMatchObject({ from: 0, leave: 2 })
  edit.target.octave++
  expect(playableEdition(last.id, rows)).toBeUndefined()
  edit.target.octave--
  edit.source.scorePlan!.track = 2
  expect(playableEdition(last.id, rows)).toBeUndefined()
})
