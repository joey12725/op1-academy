import { pulseGrid } from '../lib/meter'
export { sectionNames } from './sections'
import { bandOptions, passageNotes } from './band'
import { makeLocal } from './local'
import {
  secondsAt,
  instrumentName,
  suggestedRole,
  type MidiSong,
  type SongPart,
  type PartRole,
} from './midi'
import { arrangePart, beatRound, scoreReference, type PartSettings } from './passage'
import {
  type Companion,
  type Passage,
  type PersonalStudy,
  type StudyWork,
  type LessonSource,
} from './types'

// Grow a continuous passage until the exercise is full. A deliberate
// jump has no single range in the score, so continue from its last part.
export function handoff(s: PersonalStudy, lastOnly = false) {
  const { target, source } = s
  const { scorePlan: plan, bar, bars, join } = source
  if (!plan || !bar || !bars || plan.total < 2) return
  const pulse = pulseGrid(target.meter).bar
  if (Math.abs(bars * pulse - target.beats) > 0.00001) return
  const aCount = bars - (join?.barsA ?? 0)
  const aEnd = (join?.barB ?? bar) + aCount
  const limit = Math.floor(32 / pulse)
  const contiguous = !join || join.barB === bar + join.barsA
  const keep =
    contiguous && !lastOnly && bars < limit ? bars : Math.min(aCount, Math.max(1, Math.min(4, limit - 2)))
  if (aCount < 1 || limit <= keep || aEnd > plan.total + 1) return
  return {
    plan,
    pulse,
    first: aEnd - keep,
    barsA: keep,
    next: aEnd,
    last: plan.total,
    maxB: Math.min(4, limit - keep),
    offset: beatRound(target.beats - keep * pulse),
    split: beatRound(keep * pulse),
  }
}

type Span = NonNullable<ReturnType<typeof handoff>>
export function entryBar(song: MidiSong, at: number, h: Span) {
  const part = song.parts[h.plan.track]
  const bar = song.bars[at - 1]
  if (!part || !bar) return
  const note = part.notes.find((n) => n.beat >= bar.beat)
  if (note) return song.bars.findLastIndex((b) => b.beat <= note.beat) + 1
}

type Hit = Passage['hits'][number]
const close = (a: number, b: number) => Math.abs(a - b) < 0.00002
const moved = (h: Hit, by: number): Hit => ({
  ...h,
  beat: beatRound(h.beat + by),
  ...(h.sourceBeat === undefined ? {} : { sourceBeat: beatRound(Math.max(0, h.sourceBeat + by)) }),
})
function reaches(h: { beat: number; length: number }, end: number) {
  return close(h.beat + h.length, end)
}
function playersFor(s: PersonalStudy, song: MidiSong, span: Span, choice: PartSettings) {
  const { plan } = span
  const players: Companion[] = [...(s.source.companions ?? [])]
  for (const i of plan.players ?? []) {
    const track = song.parts[i]
    if (!track || i === plan.track || players.length === 3 || players.some((p) => p.part === i)) continue
    players.push({
      part: i,
      role: suggestedRole(track),
      name: instrumentName(track).slice(0, 178).trim() || 'Instrument',
      program: track.program,
      hits: [],
    })
  }
  if (players.length < 3 && !plan.fixedBand) {
    // Only add an instrument entering in B. Never rewrite the sound of
    // the known section, add doubles, or undo a student's explicit mix.
    const first = song.bars[span.first - 1].beat
    for (const p of bandOptions(song, choice, 3).suggested) {
      if (players.length === 3) break
      if (players.some((q) => q.part === p.part || q.role === p.role)) continue
      if (passageNotes(song.parts[p.part], first, first + span.split).length) continue
      players.push({ ...p, hits: [] })
    }
  }
  return players
}
function joinedBand(
  players: Companion[],
  song: MidiSong,
  span: Span,
  start: number,
  end: number,
  adjacent: boolean,
) {
  const { plan, offset, split } = span
  return players.flatMap((p) => {
    const part = song.parts[p.part]
    if (!part || part.drum !== (p.role === 'Drums'))
      throw Error('The saved backing no longer matches this score.')
    const hits: Companion['hits'] = p.hits.flatMap((n) => {
      const beat = Math.max(0, n.beat - offset),
        length = beatRound(n.beat + n.length - offset - beat)
      if (length <= 0 || (n.beat < offset && part.drum)) return []
      return [{ ...n, beat: beatRound(beat), length }]
    })
    const next = passageNotes(part, start, end)
    if (!next.length && part.notes.some((n) => n.beat >= start && n.beat < end))
      throw Error(p.name + ' is very busy. Try a shorter second section.')
    // The score tells us whether a note is a tie or a fresh attack. Two
    // consecutive hits on the same pitch must stay two separate hits.
    const crossing =
      adjacent && !part.drum
        ? part.notes.filter((n) => n.beat < start && n.beat + n.length > start + 0.01)
        : []
    for (const n of next) {
      const pitch = part.drum ? n.note : n.note + plan.offset
      if (pitch < 0 || pitch > 127) throw Error('A backing note falls outside the playable pitch range.')
      if (n.beat === 0) {
        const i = crossing.findIndex(
          (t) => t.note === n.note && close(Math.min(t.beat + t.length, end) - start, n.length),
        )
        if (i >= 0) {
          crossing.splice(i, 1)
          const prior = hits.findLast((t) => t.note === pitch && reaches(t, split))
          if (prior) {
            prior.length = beatRound(prior.length + n.length)
            continue
          }
        }
      }
      hits.push({ ...n, note: pitch, beat: beatRound(n.beat + split) })
    }
    if (hits.length > 192)
      throw Error('Too many notes to keep ' + p.name + ' in both sections. Choose a shorter section.')
    return hits.length ? [{ ...p, hits }] : []
  })
}

function sustain(line: Hit[], next: Hit[], part: SongPart, span: Span, at: number, beats: number) {
  const { plan, split } = span
  if (part.drum) return
  for (const h of line) {
    if (
      !reaches(h, split) ||
      h.sourceBeat === undefined ||
      h.sourcePitch === undefined ||
      h.note !== h.sourcePitch + plan.keys
    )
      continue
    const n = part.notes.find(
      (n) =>
        n.note === h.sourcePitch && close(n.beat, at - split + h.sourceBeat!) && n.beat + n.length > at,
    )
    if (!n) continue
    const stop = next.find((t) => t.note === h.note || plan.reduction !== 'full')?.beat ?? beats
    h.length = beatRound(Math.min(beats, stop, split + n.beat + n.length - at) - h.beat)
  }
}

function repeats(a: Hit[], b: Hit[], split: number) {
  return (
    a.length === b.length &&
    a.every(
      (n, i) =>
        n.note === b[i].note &&
        Math.abs(n.beat + split - b[i].beat) < 0.03 &&
        Math.abs(n.length - b[i].length) < 0.06,
    )
  )
}

export function connectPassages(
  s: PersonalStudy,
  song: MidiSong,
  barB: number,
  barsB: number,
  lastOnly = false,
): StudyWork {
  const span = handoff(s, lastOnly)
  if (!span) throw Error('Choose a lesson with complete bars from a score.')
  const { plan, first, next, pulse, split, offset, barsA } = span
  const part = song.parts[plan.track]
  if (
    !part ||
    song.digest !== plan.digest ||
    song.bars.length !== plan.total ||
    part.drum !== (s.target.kind === 'drum')
  )
    throw Error('Choose the same version and instrument you used to learn this part.')
  if (
    !Number.isInteger(barB) ||
    !Number.isInteger(barsB) ||
    barB < 1 ||
    barsB < 1 ||
    barB + barsB - 1 > plan.total ||
    barsB > span.maxB
  )
    throw Error('Choose a second section inside this score.')
  if (first === barB && barsA === barsB)
    throw Error('Choose a different group of bars to play after this one.')
  const role: PartRole = part.drum
    ? 'Drums'
    : s.role === 'Sound' || s.role === 'Arrangement'
      ? 'Melody'
      : s.role
  const choice: PartSettings = {
    track: plan.track,
    role,
    grid: plan.grid,
    reduction: plan.reduction,
    first: barB - 1,
    bars: barsB,
  }
  const bars = song.bars.slice(barB - 1, barB - 1 + barsB)
  if (bars.some((b) => b.meter !== (s.target.meter ?? '4/4') || !close(b.length, pulse)))
    throw Error('The time signature changes here. Choose bars in the same meter or make a separate lesson.')
  const start = bars[0].beat,
    end = bars.at(-1)!.beat + bars.at(-1)!.length
  const nextHit = entryBar(song, barB, span)
  if (!nextHit || nextHit >= barB + barsB)
    throw Error(
      'Your part rests here. ' +
        (nextHit
          ? 'It comes back in bar ' + nextHit + '. Start one bar earlier to count yourself in.'
          : 'Choose an earlier bar to play a return.'),
    )
  const b = arrangePart(song, choice, { kind: s.source.kind, title: s.source.title, changes: [] })
  const beats = beatRound(split + b.target.beats)
  // Use the learner's edited notes for A. Never quantize them a second time.
  const aHits = s.target.hits.filter((h) => h.beat >= offset).map((h) => moved(h, -offset))
  const bHits = b.target.hits.map((n) => {
    const h = moved(n, split)
    if (!part.drum) {
      h.note = n.sourcePitch! + plan.keys
      if (h.note < 53 || h.note > 76)
        throw Error(
          'These notes would move your hand outside the 24 keys at this octave. Try a shorter section or learn it separately. Your first part stays put.',
        )
    }
    return h
  })
  if (aHits.length + bHits.length > 96) throw Error('More than 96 notes together. Try fewer bars in B.')
  const adjacent = next === barB
  if (adjacent) sustain(aHits, bHits, part, span, start, beats)
  const hits = [...aHits, ...bHits]
  if (
    hits.some(
      (n, i) =>
        hits.slice(0, i).filter((t) => t.beat + Math.min(t.length, part.drum ? 0.125 : 32) > n.beat + 0.01)
          .length >= 6,
    )
  )
    throw Error('A held note needs an extra voice. Try a simpler section.')
  const target: Passage = { ...s.target, hits, beats }
  const players = playersFor(s, song, span, choice)
  const band = joinedBand(players, song, span, start, end, adjacent)
  const repeated =
    barsA >= barsB &&
    repeats(
      aHits.filter((h) => h.beat >= split - b.target.beats),
      bHits,
      b.target.beats,
    )
  const base = song.bars[first - 1].beat
  const time = (at: number) => secondsAt(song.tempo, at)
  const source: LessonSource = {
    kind: s.source.kind,
    title: s.source.title,
    artist: s.source.artist,
    catalog: s.source.catalog,
    part: s.source.part,
    program: s.source.program,
    meter: s.source.meter,
    scorePlan: { ...plan, players: players.map((p) => p.part) },
    bar: first,
    bars: barsA + barsB,
    join: { previous: s.id, barsA, barB, repeated },
    companions: band?.length ? band : undefined,
    ...(adjacent
      ? {
          start: time(base),
          end: time(end),
          anchors: song.bars.slice(first - 1, first - 1 + barsA + barsB).map((b) => time(b.beat)),
          reference: scoreReference(song, part, base, end),
        }
      : {}),
    changes: [
      adjacent
        ? 'The notes in A keep your edits. The score preview plays the original notes.'
        : 'A and B come from different places in the score. This jump is your arrangement.',
      'Both parts use your original sound, keyboard position and ' + target.bpm + ' BPM.',
      ...s.source.changes.filter((c) => c === 'Practice tempo changed.'),
      ...b.source.changes.filter((c) => !c.startsWith('Transposed the whole')),
    ],
  }
  return makeLocal({ role, question: '', prepared: { source, target } })
}
