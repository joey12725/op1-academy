import { test, expect } from 'vitest'
import { ensembleFile } from './music-example'
import { arrangePart } from '../src/lessons/passage'
import { openScore, cachedScore } from '../src/lessons/scoreFile'
import { savedSong, bandOptions, recoverAddress, songBand, bandEvents } from '../src/lessons/band'
import { personalSchema, studyTempo, type PersonalStudy } from '../src/lessons/types'
import { makeLocal } from '../src/lessons/local'
import { handoff, connectPassages, entryBar, sectionNames } from '../src/lessons/connect'

const file = ensembleFile(true).buffer
const raw = await openScore(file, false)
const pick = { track: 0, first: 0, bars: 2, role: 'Melody' as const, reduction: 'top' as const, grid: 4 }
const id = 'my-' + crypto.randomUUID()
function prepare(song = raw) {
  const prepared = arrangePart(song, pick, { kind: 'midi', title: 'Porchlight', changes: [] })
  prepared.source.companions = bandOptions(song, pick).available.slice(0, 3)
  const work = makeLocal({ role: 'Melody', question: '', prepared })
  return personalSchema.parse({ ...work, id, family: id, schema: 1, version: 1, savedAt: 1 })
}
test('a short lesson stores its exact score address and never a second full copy of the song', async () => {
  const s = prepare(),
    plan = s.source.scorePlan!
  expect(plan).toMatchObject({ track: 0, total: 8, grid: 4, reduction: 'top', keys: 3, offset: 0 })
  expect(cachedScore(plan)).toBe(raw)
  expect(JSON.stringify(s)).not.toContain('Double')
  await expect(openScore(ensembleFile().buffer, false, plan)).rejects.toThrow('different version')
  expect(await openScore(file, false, plan)).toBe(raw)
})
test('the original edits, patch, register and tempo survive. The band changes notes in B and the view can roll forward again', () => {
  const song = structuredClone(raw)
  song.tempo.push({ beat: 8, micros: 600000, time: 3.2 })
  const s = prepare(song)
  s.target.bpm = 93
  s.source.changes.push('Practice tempo changed.')
  s.target.hits[0].note = 56
  s.target.octave = -1
  s.target.patch = 4
  const copy = structuredClone(s)
  const pair = connectPassages(s, song, 3, 2)
  expect(s).toEqual(copy)
  expect(studyTempo(pair)).toBe(93)
  expect(pair.target).toMatchObject({ beats: 16, transpose: 3, bpm: 93, octave: -1, patch: 4 })
  expect(pair.target.hits.slice(0, 8)).toEqual(s.target.hits)
  expect(pair.target.hits[8]).toMatchObject({ note: 67, sourcePitch: 64, beat: 8 })
  expect(pair.source.reference!.seconds).toBeCloseTo(8)
  expect(pair.source.companions).toHaveLength(3)
  expect(pair.source.companions![1].hits[8]).toMatchObject({ beat: 8, note: 38 })
  expect(pair.source.join).toMatchObject({ barsA: 2, barB: 3, previous: s.id, repeated: false })
  const next = personalSchema.parse({ ...s, ...pair, id: 'my-' + crypto.randomUUID() })
  expect(handoff(next)).toMatchObject({ first: 1, next: 5, offset: 0, split: 16 })
  expect(handoff(next, true)).toMatchObject({ first: 3, next: 5, offset: 8, split: 8 })
  const third = connectPassages(next, song, 5, 2)
  expect(third.source.join?.repeated).toBe(true)
  expect(sectionNames(third.source)).toBe('Bars 1–4 → 5–6')
  expect(third.target.hits[0]).toMatchObject({ beat: 0, note: 56 })
  const fourth = connectPassages({ ...next, ...third }, song, 7, 2)
  expect(sectionNames(fourth.source)).toBe('Bars 1–6 → 7–8')
  expect(fourth.target.beats).toBe(32)
  expect(fourth.target.hits.slice(0, 8)).toEqual(s.target.hits)
  expect(fourth.target.hits.map((h) => h.beat)).toEqual(Array.from({ length: 32 }, (_, i) => i))
  const tail = connectPassages(next, song, 5, 2, true)
  expect(sectionNames(tail.source)).toBe('Bars 3–4 → 5–6')
  expect(tail.target.hits[0].note).toBe(67)
})
test('a true tie rings across the transition. A fresh attack on the same note remains a separate event', () => {
  const song = structuredClone(raw)
  for (const p of [song.parts[0], song.parts[2]]) {
    p.notes[7].length = 1.5
    p.notes[8].beat = 8.5
    p.notes[8].length = 0.5
  }
  song.parts[3].notes[7].length = 1
  song.parts[3].notes[8].note = song.parts[3].notes[7].note
  const s = prepare(song)
  const joined = connectPassages(s, song, 3, 2)
  expect(joined.target.hits[7].length).toBe(1.5)
  expect(joined.source.companions![1].hits[7].length).toBe(1.5)
  expect(joined.source.companions![1].hits[8].beat).toBe(8.5)
  expect(joined.source.companions![2].hits[8].beat).toBe(8)
  expect(joined.source.companions![2].hits.length).toBe(16)
  const band = songBand(joined.target, joined.source.companions!, {
    lesson: id,
    parts: [2],
    level: 1,
    offset: 4,
  })!
  const loop = bandEvents(band, 8)
  expect(loop).toHaveLength(8)
  expect(loop[3]).toMatchObject({ beat: 3, length: 1.5 })
  expect(loop[4]).toMatchObject({ beat: 4.5, note: 41 })
})
test('rest, non-adjacent jump, older scores, incompatible range and meter are handled honestly', () => {
  const song = structuredClone(raw)
  const s = prepare(song)
  const jump = connectPassages(s, song, 6, 2)
  expect(jump.source.reference).toBeUndefined()
  expect(jump.source.changes[0]).toContain('your arrangement')
  expect(sectionNames(jump.source)).toBe('Bars 1–2 → 6–7')
  song.parts[0].notes[8].note = 77
  expect(() => connectPassages(s, song, 3, 2)).toThrow('24 keys')
  song.parts[0].notes.splice(8, 8)
  expect(entryBar(song, 3, handoff(s)!)).toBe(5)
  expect(() => connectPassages(s, song, 3, 2)).toThrow('bar 5')
  const withRest = connectPassages(s, song, 4, 2)
  expect(withRest.target.hits[8].beat).toBe(12)
  song.bars[4].meter = '3/4'
  expect(() => connectPassages(s, song, 4, 2)).toThrow('time signature')
  expect(handoff({ ...s, source: { ...s.source, scorePlan: undefined } })).toBeUndefined()
  expect(handoff({ ...s, source: { kind: 'request', title: 'An idea', changes: [] } })).toBeUndefined()
})
test('a derived lesson on drums can still find the correct bass and lead in the original key', () => {
  const s = prepare()
  const derived = savedSong(s, 0)!
  const part = { ...pick, role: 'Drums' as const, reduction: 'full' as const }
  const draft = arrangePart(derived.song, part, derived.source)
  draft.source.companions = bandOptions(derived.song, part).available
  recoverAddress(draft, derived.saved.original!, part)
  expect(draft.source.scorePlan).toMatchObject({ offset: 3, track: 1, keys: 0 })
  expect(draft.source.companions.map((p) => p.part)).toEqual([2, 3, 0])
  const joined = connectPassages({ ...s, ...draft, role: 'Drums' } as PersonalStudy, raw, 3, 2)
  expect(joined.source.companions![2].hits[8].note).toBe(67)
  expect(joined.source.companions![0].hits[8].note).toBe(41)
  expect(joined.target.kind).toBe('drum')
})
import {
  performanceBars,
  sectionPlan,
  sectionRange,
  phraseWindow,
  transitionTip,
} from '../src/lessons/sections'
import { assess } from '../src/lib/scoring'
test('A, B, the transition and the full run have distinct ranges and only the whole phrase retains identity', () => {
  const s = prepare()
  const work = connectPassages(s, raw, 3, 2)
  const p = sectionPlan({ ...s, ...work })!
  expect(sectionRange('A', 4, p)).toEqual({ from: 0, beats: 8 })
  expect(sectionRange('B', 4, p)).toEqual({ from: 8, beats: 8 })
  expect(sectionRange('join', 4, p)).toEqual({ from: 4, beats: 8 })
  const join = phraseWindow(work.target, 4, 8)
  expect(join.hits.map((n) => n.note)).toEqual([72, 67, 60, 65, 67, 63, 60, 60])
  expect(join).not.toBe(work.target)
  expect(phraseWindow(work.target, -1, 4)).toBe(work.target)
  expect(performanceBars(p, 108)).toBe(16)
  const play = (delay = 0) =>
    join.hits.map((h) => ({ note: h.note, at: h.beat * 500 + (h.beat >= 4 ? delay : 0), velocity: 1 }))
  expect(transitionTip(join, 4, assess(join, play(143), 120))).toContain('143 ms later')
  expect(transitionTip(join, 4, assess(join, play(-131), 120))).toContain('131 ms earlier')
  expect(
    transitionTip(
      join,
      4,
      assess(
        join,
        play().filter((_, i) => i !== 4),
        120,
      ),
    ),
  ).toContain('first note')
  expect(transitionTip(join, 4, assess(join, play(), 120))).toContain('kept the pulse')
  expect(transitionTip(join, 4, assess(join, [], 120))).toBeUndefined()
})
test('the join keeps a silent bar and counts all the way to the next attack', () => {
  const song = structuredClone(raw)
  song.parts[0].notes.splice(8, 4)
  const s = prepare(song)
  const p = sectionPlan({ ...s, ...connectPassages(s, song, 3, 2) })!
  expect(sectionRange('join', 4, p)).toEqual({ from: 4, beats: 12 })
})
import { passClock } from '../src/lib/practice'
test('the join counts one empty bar between passes and stops immediately after the last attack window', () => {
  const phase = (beat: number) => passClock(beat, 8, 4, 4)
  expect(phase(-2)).toEqual({ pass: 0, position: -2, finished: false })
  expect(phase(7.5)).toEqual({ pass: 0, position: 7.5, finished: false })
  expect(phase(8)).toEqual({ pass: 1, position: -4, finished: false })
  expect(phase(11.5)).toEqual({ pass: 1, position: -0.5, finished: false })
  expect(phase(12)).toEqual({ pass: 1, position: 0, finished: false })
  expect(phase(43.9).pass).toBe(3)
  expect(phase(44).finished).toBe(true)
  expect(passClock(8, 8, 0, Infinity)).toEqual({ pass: 1, position: 0, finished: false })
})
test('a compact drum roll uses the same simultaneous-voice limit when two sections meet', () => {
  const song = structuredClone(raw)
  const hit = song.parts[1].notes[0]
  const roll = [36, 38, 42, 45, 49, 46, 37].map((note, i) => ({
    ...hit,
    note,
    beat: i * 0.032,
    length: 0.22,
  }))
  song.parts[1].notes.splice(0, 1, ...roll)
  const prepared = arrangePart(
    song,
    { ...pick, track: 1, role: 'Drums', grid: 0, reduction: 'full' },
    { kind: 'midi', title: 'Drums', changes: [] },
  )
  const joined = connectPassages({ ...prepare(), ...prepared, role: 'Drums' }, song, 3, 2)
  expect(joined.target.hits.filter((h) => h.beat < 1)).toHaveLength(7)
})
import { songRun } from '../src/lessons/songRun'

test.each([3, 5])(
  'switching from connected melody bars to drums starts a fresh history at bar %i',
  (bar) => {
    const lesson = prepare()
    const make = (value: unknown) => {
      const key = 'my-' + crypto.randomUUID()
      return personalSchema.parse({
        ...(value as PersonalStudy),
        id: key,
        family: key,
        schema: 1,
        version: 1,
        savedAt: 2,
      })
    }
    const connected = make(connectPassages(lesson, raw, bar, 2))
    const derived = savedSong(connected, 0)!
    const part = { ...pick, bars: 4, role: 'Drums' as const, reduction: 'full' as const }
    const prepared = arrangePart(derived.song, part, derived.source)
    prepared.source.companions = bandOptions(derived.song, part).available
    recoverAddress(prepared, derived.saved.original!, part)
    const drums = make(makeLocal({ role: 'Drums', question: '', prepared }))
    if (bar === 3) expect(drums.source.join).toBeUndefined()
    else {
      expect(drums.source.join).toMatchObject({ barsA: 2, barB: 5 })
      expect(drums.source.join?.previous).toBeUndefined()
    }
    const more = make(connectPassages(drums, raw, bar + 2, 2))
    const run = songRun(more, [lesson, connected, drums, more])!
    expect(run.earlierChange).toBeUndefined()
    expect(run.sections.map((x) => x.source)).toEqual(bar === 3 ? [1, 5] : [1, 5, 7])
    expect(run.target.beats).toBe(24)
  },
)
