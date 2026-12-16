import { test, expect } from 'vitest'
import { scoreFile, soloLine } from './music-example'
import { parseMidi, rankedParts, secondsAt } from '../src/lessons/midi'
import { parseScore } from '../src/lessons/score'
import { adapt, arrangePart, positionText, schoolPatch, registerFor } from '../src/lessons/passage'
import { playableHands } from '../src/lib/handPlan'
import { inspectLine, heardPart } from '../src/lessons/hearing'
import { catalogLink, lessonRequest, roleFrom, youtubeLink, scoreFromVideo } from '../src/lessons/request'
import { simplifyPassage, checkedEdit, updateTarget } from '../src/lessons/edit'
import { makeLocal } from '../src/lessons/local'
import { type LessonSource, personalSchema } from '../src/lessons/types'
import { practiceLesson, useShelf } from '../src/lessons/shelf'
import { packageTakes, inspectBackup } from '../src/lib/backup'
import { getBook, setBook } from '../src/lib/progress'
const src: LessonSource = { kind: 'midi', title: 'New tune', changes: [] }
const song = parseMidi(scoreFile().buffer)
const first = { first: 0, grid: 0, bars: 2, reduction: 'full' as const }
test('tempo map, running status, drums, original pitches and actual seconds survive a two-bar pick', () => {
  expect(song.parts).toHaveLength(2)
  expect(rankedParts(song, 'Melody')).toEqual([0, 1])
  expect(rankedParts(song, 'Drums')[0]).toBe(1)
  expect(secondsAt(song.tempo, 5)).toBe(3)
  const { target: t, source: s } = arrangePart(song, { ...first, track: 0, role: 'Melody' }, src)
  expect(s.anchors).toEqual([0, 2])
  expect(s.reference?.notes.map((n) => n.note)).toEqual([81, 84, 88, 86])
  expect(s.changes.join(' ')).toContain('tempo varies')
  expect(t.hits.map((h) => h.note + t.octave * 12)).toEqual([81, 84, 88, 86])
  expect(t.hits[2].beat).toBeCloseTo(2 + 8 / 96, 4)
  expect(t.hits[3].beat).toEqual(4)
  expect(schoolPatch(t).studyOctave).toBe(t.octave)
  expect(positionText(t)).toContain('virtual keys are already set')
  expect(
    arrangePart(song, { ...first, track: 1, role: 'Drums', reduction: 'core' }, src).target.hits.map(
      (h) => h.note,
    ),
  ).toEqual([53, 55, 53, 55])
})
test('untrusted or partial files and tracks do not provide playable data', () => {
  const bytes = scoreFile()
  for (const n of [0, 5, 14, 16, 40, bytes.length - 1])
    expect(() => parseMidi(bytes.slice(0, n).buffer)).toThrow()
  for (const n of [0, 14, 48, bytes.length]) expect(() => parseScore(bytes.slice(0, n).buffer)).toThrow()
  expect(() => parseMidi(new ArrayBuffer(4 * 1024 * 1024 + 1))).toThrow()
  expect(() =>
    parseScore(new Uint8Array([10, 4, 8, 110, 16, 4, 18, 4, 8, 65, 16, 0, 18, 14]).buffer),
  ).toThrow()
})
test('reads the note grid of a public sequence without booting a remote player', () => {
  const s = parseScore(
    new Uint8Array([10, 4, 8, 120, 16, 4, 18, 6, 8, 68, 16, 4, 24, 1, 18, 8, 8, 70, 16, 8, 24, 4, 32, 6])
      .buffer,
  )
  expect(s.parts.map((p) => p.notes[0].note)).toEqual([68, 70])
  expect(s.parts[1].notes[0].beat).toBe(2)
  expect(s.seconds).toBe(1.5)
})
test('register changes move an entire melody together, never fold its notes independently', () => {
  for (let low = 0; low < 100; low += 3) {
    const r = registerFor([low, low + 10, low + 23])!
    expect(r.key(low)).toBeGreaterThanOrEqual(53)
    expect(r.key(low + 23) - r.key(low)).toBe(23)
    expect(r.key(low + 23)).toBeLessThanOrEqual(76)
  }
  expect(registerFor([35, 59])).toBeUndefined()
  expect(() =>
    adapt({
      bpm: 100,
      beats: 4,
      role: 'Melody',
      hits: [
        { note: 24, beat: 0, length: 1 },
        { note: 78, beat: 1, length: 1 },
      ],
    }),
  ).toThrow('two octaves')
})
test('a difficult hand crossing never erases the notes', () => {
  const hits = [
    [1, 74, 2],
    [2, 55, 4],
    [2, 57, 2],
    [3, 56, 4],
  ].map(([beat, note, length]) => ({ beat, note, length }))
  const out = playableHands({ beats: 8, kind: 'synth', hits })
  expect(out.hits.map((h) => h.note)).toEqual(hits.map((h) => h.note))
})
test('a fast run remains a single line, with the on-beat pitches preferred and omissions explained', () => {
  const spec = {
    role: 'Melody' as const,
    beats: 4,
    bpm: 115,
    hits: [60, 61, 62, 63, 64, 65, 66, 67].map((note, i) => ({ note, length: 0.22, beat: i / 4 })),
  }
  const fast = adapt(spec).target
  const slow = simplifyPassage(fast)
  const picked = adapt({ ...spec, grid: 2 })
  expect(slow.hits.map((n) => n.note)).toEqual([60, 62, 64, 66, 67])
  expect(picked.target.hits.map((n) => n.note)).toEqual(slow.hits.map((n) => n.note))
  expect(picked.changes.join(' ')).toContain('3 passing notes')
  expect(() => checkedEdit(fast, [...fast.hits, fast.hits[0]])).toThrow('already')
})
test('local pitch evidence respects the first attack, an intentional pickup and noisy material', () => {
  const sample = soloLine()
  const data = new Float32Array(6000 + sample.length)
  data.set(sample, 6000)
  const result = inspectLine(data, [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75])
  expect(result.clean).toBe(true)
  expect(result.observations.map((s) => s.pitch)).toEqual([60, 64, 67, 72, 67, 64, 62, 60])
  expect(heardPart(result.tones, 4.25, 120).hits[0].beat).toBe(0)
  expect(heardPart(result.tones, 4.25, 120, 0).hits[0].beat).toBeCloseTo(0.5)
  let x = 41
  const noise = Float32Array.from({ length: 24000 }, () => (x = Math.imul(x, 16807) | 0) / 2147483648)
  expect(inspectLine(noise, [0.3]).observations).toEqual([{ seconds: 0.3 }])
  expect(inspectLine(new Float32Array(24000)).clean).toBe(false)
})
test('chat routes a specific request without intercepting an ordinary teaching question', () => {
  expect(lessonRequest('I want to learn how to play Glass Train by Surprise')).toMatchObject({
    tab: 'song',
    title: 'Glass Train',
    artist: 'Surprise',
  })
  expect(lessonRequest('Teach me Clocks')).toMatchObject({ tab: 'song', title: 'Clocks' })
  expect(lessonRequest('Teach me the melody from Axel F')).toMatchObject({ tab: 'song', title: 'Axel F' })
  expect(lessonRequest('Find MIDI for the Glass Train by Surprise')).toMatchObject({
    tab: 'song',
    title: 'the Glass Train',
  })
  expect(lessonRequest('Make a lesson from this https://youtu.be/abcdefghijk?t=1m15s')).toMatchObject({
    tab: 'video',
    link: expect.stringContaining('t=75s'),
  })
  expect(lessonRequest('Make a lesson about writing a drum groove')).toMatchObject({
    tab: 'describe',
    role: 'Drums',
  })
  expect(lessonRequest('Show me how to play staccato')).toBeUndefined()
  expect(lessonRequest('Teach me that last part again')).toBeUndefined()
  expect(lessonRequest('How can I make this beat more surprising?')).toBeUndefined()
  expect(roleFrom('A bass lesson with a beat of silence before the drop')).toBe('Bass')
  expect(youtubeLink('https://youtube.com.attacker.test/watch?v=abcdefghijk')).toBeUndefined()
  expect(youtubeLink('https://www.youtube.com/shorts/abcdefghi12?start=42')?.at).toBe(42)
})
test('a locally edited note changes the instructions and a saved version survives a ZIP without reference media', async () => {
  const draft = arrangePart(song, { ...first, track: 1, role: 'Drums', reduction: 'core' }, src)
  const original = makeLocal({ question: '', role: 'Drums', prepared: draft })
  const change = updateTarget(original, {
    ...draft.target,
    hits: draft.target.hits.map((h, i) => (i ? h : { ...h, note: 57 })),
  })
  expect(change.outline.listen).toContain('Rim')
  expect(original.outline.listen).toContain('Kick')
  const id = 'my-' + crypto.randomUUID()
  const record = personalSchema.parse({
    ...change,
    schema: 1,
    id,
    family: id,
    version: 1,
    savedAt: Date.now(),
    audioRef: crypto.randomUUID(),
  })
  const l = practiceLesson(record)
  expect(l.phrase.hits[0].note).toBe(57)
  expect(l.phrase.hits).toHaveLength(draft.target.hits.length)
  const before = getBook()
  try {
    useShelf.setState({ studies: [record] })
    setBook({ lessonId: id, history: { [id]: { guided: 20 } }, drafts: { [id]: 'Keep the space.' } })
    const { book } = await inspectBackup(await packageTakes([]))
    expect(book.lessons?.[0].target).toEqual(record.target)
    expect(book.lessons?.[0]).not.toHaveProperty('audioRef')
    expect(book.journal.history[id].guided).toBe(20)
    expect(book.journal.lessonId).toBe(id)
  } finally {
    useShelf.setState({ studies: [] })
    setBook(before)
  }
})
import { recordedPart } from '../src/lessons/performance'
import { pulseGrid, clickPositions, silentBar } from '../src/lib/meter'
import { firstInBar } from '../src/lib/practice'
import { warmup } from '../src/course/course'
test('a keyed take keeps actual positions, register, latency and drum mapping. No pitched backing is counted', () => {
  const take = {
    bpm: 120,
    kind: 'synth' as const,
    includesBacking: true,
    downbeat: 0.23,
    latencyMs: 40,
    studyOctave: -1,
    notes: [
      { note: 61, time: 0.27, velocity: 0.9, length: 0.3 },
      { note: 55, time: 1.23, origin: 'seq' as const, velocity: 0.75, length: 0.2 },
      { note: 63, time: 2.29, velocity: 0.7, length: 0.1 },
    ],
  }
  const range = { start: 0, end: 3 }
  const saved = recordedPart(take, range, 'Bass')
  expect(saved.region.from).toBeCloseTo(0.23)
  expect(saved.target.hits.map((h) => h.beat)).toEqual([0, 2, 4.04])
  expect(saved.target.hits.map((h) => h.note)).toEqual([61, 55, 63])
  expect(saved.target.octave).toBe(-1)
  expect(saved.changes.join(' ')).toContain('accompaniment')
  const drums = recordedPart({ ...take, kind: 'drum' }, range, 'Drums')
  expect(drums.target.octave).toBe(0)
  expect(drums.target.hits.map((h) => h.note)).toEqual([61, 55, 63])
  expect(recordedPart(take, { start: 2, end: 3 }, 'Sound').target.hits.map((h) => h.note)).toEqual([63])
  expect(() => recordedPart(take, { start: 2.5, end: 3 }, 'Melody')).toThrow('No keys')
  expect(() => recordedPart(take, range, 'Drums')).toThrow('pitched')
})
test('an imported meter carries through the study, two warmups, click, count and fading cues', () => {
  const triple = { ...song, bars: [0, 3].map((beat) => ({ beat, length: 3, meter: '3/4' })) }
  const offer = arrangePart(triple, { ...first, track: 0, role: 'Melody' }, src)
  const lesson = practiceLesson({
    ...makeLocal({ role: 'Melody', prepared: offer, question: 'Teach this' }),
    id: crypto.randomUUID(),
    family: crypto.randomUUID(),
    schema: 1,
    version: 1,
    savedAt: 12345,
  })
  expect(lesson.phrase.meter).toBe('3/4')
  expect(lesson.phrase.beats).toBe(6)
  expect(warmup(lesson, 0).beats).toBe(3)
  const ghost = warmup(lesson, 1)
  expect(firstInBar(ghost).hits.map((h) => h.beat)).toEqual([0, 3, 6, 9])
  expect(ghost.hits.filter((h) => silentBar(h.beat, 3)).map((h) => h.beat)).toEqual([6, 7, 8])
  expect(clickPositions(6, 3, '3/4')).toEqual([-3, -2, -1, 0, 1, 2, 3, 4, 5])
  expect(clickPositions(6, 3, '6/8')).toEqual([-3, -1.5, 0, 1.5, 3, 4.5])
  expect(pulseGrid('7/8')).toMatchObject({ bar: 3.5, pulse: 0.5, count: 7 })
  triple.bars[1].meter = '6/8'
  expect(() => arrangePart(triple, { ...first, track: 0, role: 'Melody' }, src)).toThrow('meter change')
})
import { pickStills } from '../src/lessons/tabFrames'
import { stepSections, noteScreen } from '../src/lessons/local'
import { sameMusic } from '../src/lessons/shelf'
test('review frames stay inside the trim, in capture order, with time relative to the selected audio', () => {
  const shots = Array.from({ length: 81 }, (_, i) => ({ seconds: i / 5, url: 'frame' + i }))
  const kept = pickStills(shots, { start: 1.1, end: 5.7 }, [0.11, 0.45])
  expect(kept.length).toBe(10)
  for (const [i, shot] of kept.entries()) {
    const original = shots[+shot.url.slice(5)]
    expect(original.seconds).toBeGreaterThanOrEqual(1.1)
    expect(original.seconds).toBeLessThan(5.7)
    expect(shot.seconds).toBeCloseTo(original.seconds - 1.1)
    if (i > 0) expect(shot.seconds).toBeGreaterThan(kept[i - 1].seconds)
  }
})
test('a 3/4 sequencer view starts a new pattern after twelve steps and metadata edits keep the revision', () => {
  const offer = arrangePart(song, { ...first, track: 0, role: 'Melody' }, src)
  const work = makeLocal({ role: 'Melody', prepared: offer, question: 'Teach this' })
  const t = { ...work.target, meter: '3/4', beats: 6 }
  expect(stepSections(t).map((s) => s.offset)).toEqual([0, 3])
  expect(noteScreen(t, 0)?.length).toBe(12)
  expect(noteScreen(t, 1)?.hits?.[0].step).toBe(5)
  expect(sameMusic(work, { ...work, target: { ...work.target, bpm: 78, patch: 11 } })).toBe(true)
  expect(sameMusic(work, { ...work, target: t })).toBe(false)
})
test('a title search separates the YouTube listening point from the score and respects an artist named in chat', () => {
  expect(
    scoreFromVideo(
      'Surprise – Glass Train (Official Music Video) [HD]',
      'Help me play this video',
      'Drums',
      'abc12345678',
      74,
    ),
  ).toMatchObject({
    tab: 'song',
    artist: 'Surprise',
    title: 'Glass Train',
    bookmark: { video: 'abc12345678', at: 74 },
    role: 'Drums',
  })
  expect(
    scoreFromVideo(
      'Instrument test | Old channel',
      'Teach me Glass Train by Surprise https://youtu.be/abc12345678',
      'Bass',
      'abc12345678',
      13,
    ),
  ).toMatchObject({ artist: 'Surprise', title: 'Glass Train' })
  expect(scoreFromVideo('A Quiet Place (In My Mind)', '', 'Chords', 'abc12345678', 0).title).toBe(
    'A Quiet Place (In My Mind)',
  )
})
test('score link prompts recognize only catalog pages, remove tracking and preserve the requested role', () => {
  expect(lessonRequest('Teach me the bass in https://onlinesequencer.net/113?feature=x')).toMatchObject({
    tab: 'song',
    role: 'Bass',
    title: 'https://onlinesequencer.net/113',
  })
  expect(catalogLink('https://bitmidi.com/porch-light-mid#x')?.ref).toEqual({
    kind: 'bitmidi',
    page: 'porch-light-mid',
  })
  expect(catalogLink('https://onlinesequencer.net.other.invalid/113')).toBeUndefined()
  expect(catalogLink('https://bitmidi.com/uploads/3.mid')).toBeUndefined()
  expect(lessonRequest('Show me the melody of Clocks')).toMatchObject({ tab: 'song', title: 'Clocks' })
  expect(lessonRequest('Show me the melody of that riff')).toBeUndefined()
})
test('zooming into a one-second gesture uses more distinct local views without leaving the selection', () => {
  const shots = Array.from({ length: 36 }, (_, i) => ({ seconds: i / 6, url: 'frame-' + i }))
  const range = { start: 1, end: 2 }
  const close = pickStills(shots, range, [], true)
  expect(close).toHaveLength(6)
  expect(close.map((f) => f.url)).toEqual(shots.slice(6, 12).map((f) => f.url))
  expect(
    close.every((f, i) => f.seconds >= 0 && f.seconds < 1 && (!i || f.seconds > close[i - 1].seconds)),
  ).toBe(true)
})
test.each([
  [
    'Can you find the MIDI for Blue Monday by New Order and make me a lesson on the drums?',
    'Blue Monday',
    'New Order',
    'Drums',
  ],
  [
    'I want to learn the bass in Unchained Melody by The Righteous Brothers',
    'Unchained Melody',
    'The Righteous Brothers',
    'Bass',
  ],
  [
    'I want to learn how to play Everything In Its Right Place by Radiohead. Can we start with the chords?',
    'Everything In Its Right Place',
    'Radiohead',
    'Chords',
  ],
  ['Can you teach me Radiohead’s Creep, especially the bass?', 'Creep', 'Radiohead', 'Bass'],
  ['Teach me the intro to The Final Countdown on my OP‑1', 'The Final Countdown', '', 'Melody'],
  ['Make a lesson on Daft Punk - Around the World (drums)', 'Around the World', 'Daft Punk', 'Drums'],
  ['I want a lesson on "One" by Metallica for the original OP1', 'One', 'Metallica', 'Melody'],
  ['Could you teach me the drum beat from Billie Jean?', 'Billie Jean', '', 'Drums'],
])('fills in an editable catalog search and keeps the request — %s', (question, title, artist, role) => {
  expect(lessonRequest(question)).toEqual({ tab: 'song', question, title, artist, role })
})

test('technique questions stay in chat and a quoted sample belongs to a creative lesson', () => {
  for (const question of [
    'How do I play triplets?',
    'Teach me a song with three notes',
    'Teach me the piano',
    'How can I play it faster?',
    'How do I play in 7/8?',
  ])
    expect(lessonRequest(question), question).toBeUndefined()
  for (const question of [
    'Can I have a lesson where I sample the "psssh" in a can opening?',
    'Make a lesson on “the money beat”',
    'Make that into a lesson',
    'Give me a lesson on arpeggios',
  ])
    expect(lessonRequest(question), question).toMatchObject({ tab: 'describe', question })
})
import { frameGaps } from '../src/lessons/tabFrames'
test('a warning uses the camera collection, including the start and end of the trim', () => {
  const shots = Array.from({ length: 21 }, (_, i) => ({ seconds: 2 + i * 0.2, url: 'still' }))
  expect(frameGaps(shots, { start: 2, end: 6 })).toBeUndefined()
  expect(frameGaps(shots, { start: 1, end: 5 })).toContain('1.0 seconds of pictures at 0.0 s')
  expect(frameGaps(shots, { start: 3.5, end: 6.6 })).toContain('0.6 seconds of pictures at 2.5 s')
  expect(
    frameGaps(
      shots.filter((f) => f.seconds < 3.1 || f.seconds > 4.2),
      { start: 2, end: 6 },
    ),
  ).toContain('1.4 seconds of pictures at 1.0 s')
  expect(frameGaps(shots, { start: 1, end: 2 })).toContain('No video')
})
