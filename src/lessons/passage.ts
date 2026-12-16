import { localPreset } from './stock'
import { LOW, HIGH, noteName, clamp } from '../lib/music'
import { fitOctave } from '../instrument/register'
import { patchFor, patches } from '../instrument/patches'
import {
  instrumentName,
  bpmAt,
  secondsAt,
  type MidiSong,
  type SongNote,
  type SongPart,
  type PartRole,
} from './midi'
import { passage, type LessonSource, type Passage } from './types'

export const drumRole = (gm: number) => {
  if (gm === 35 || gm === 36) return 53
  if (gm === 38 || gm === 40) return 55
  if (gm === 39) return 58
  if (gm === 37 || gm === 75) return 57
  if (gm === 42 || gm === 44) return 61
  if (gm === 46) return 63
  if ([41, 43, 45].includes(gm)) return 60
  if ([47, 48, 50].includes(gm)) return 62
  if ([49, 52, 55, 57].includes(gm)) return 68
  if ([51, 53, 59].includes(gm)) return 66
  if (gm === 54) return 59
  if (gm === 56) return 65
  if ([69, 70, 82].includes(gm)) return 67
  return 64
}
export function choices(role: PartRole, program?: number): [number, number] {
  if (role === 'Drums') return [0, 1]
  if (role === 'Bass') return [3, 15]
  if (role === 'Chords') return [2, 5]
  if (program !== undefined) {
    if (program <= 6) return [14, 0]
    if (program < 16) return [11, 1]
    if (program >= 24 && program < 32) return [1, 8]
    if ((program >= 40 && program < 56) || (program >= 88 && program < 96)) return [2, 6]
    if (program >= 56 && program < 80) return [13, 6]
    if (program === 81) return [7, 5]
    if (program >= 80 && program < 88) return [4, 7]
  }
  return [0, 5]
}
export const patchChoice = (p: Passage) =>
  patches[p.kind]
    .map((item, i) => ({ index: i, name: item.name, engine: item.engine }))
    .filter((v) => v.engine !== 'Sampler')
export function schoolPatch(p: Passage, which = p.patch) {
  const patch = (which === p.patch && localPreset(p)) || patchFor(p.kind, which)
  if (p.kind === 'synth') patch.studyOctave = p.octave
  return patch
}
export function registerFor(numbers: number[]) {
  if (!numbers.length) return
  const low = Math.min(...numbers),
    high = Math.max(...numbers)
  if (high - low > HIGH - LOW) return
  // Look for a single keyboard position. If the range straddles both ends,
  // move the ENTIRE phrase together by the fewest possible semitones.
  for (let amount = 0; amount <= 36; amount++) {
    for (const transpose of amount ? [amount, -amount] : [0]) {
      const octave = fitOctave([low + transpose, high + transpose])
      if (octave !== undefined)
        return { octave, transpose, key: (n: number) => n + transpose - octave * 12 }
    }
  }
}
export const beatRound = (n: number) => Math.round(n * 100000) / 100000
import { meterPattern, pulseGrid } from '../lib/meter'
import { snap } from './grid'
type RawHit = { note: number; beat: number; length: number; velocity?: number }
type Adapt = {
  role: PartRole
  beats: number
  hits: RawHit[]
  bpm: number
  program?: number
  grid?: number
  line?: 'top' | 'low'
  core?: boolean
  fromScore?: boolean
}
export function adapt({ role, beats, hits, bpm, program, grid = 0, line, core, fromScore }: Adapt) {
  const drum = role === 'Drums'
  const changes: string[] = []
  if (beats < 0.25 || beats > 32) throw Error('Choose a passage of up to 32 beats.')
  if (!hits.length) throw Error('No notes start in these bars. Pick a different bar or part.')
  const sorted = hits
    .slice()
    .sort((a, b) => a.beat - b.beat || (line === 'top' ? b.note - a.note : a.note - b.note))
  let clean: RawHit[] = []
  const unique = new Set<string>()
  for (const h of sorted) {
    if (h.beat < 0 || h.beat >= beats || !Number.isInteger(h.note) || h.note < 0 || h.note > 127) continue
    if (drum && core && ![53, 55, 58].includes(drumRole(h.note))) continue
    if (!drum && line && clean.length && h.beat - clean.at(-1)!.beat < 0.06) continue
    const key = (drum ? drumRole(h.note) : h.note) + '/' + h.beat
    if (unique.has(key)) continue
    clean.push(h)
    unique.add(key)
  }
  if (!clean.length) throw Error('No matching notes. Try all drums, a different part or a new bar.')
  if (drum)
    changes.push(core ? 'Kick, snare and clap only.' : 'Drum voices use the closest Academy kit keys.')
  else if (line && clean.length < hits.length)
    changes.push(line === 'top' ? 'Top line of the chords only.' : 'Lowest line of the chords only.')
  const slots = grid ? snap(clean, beats, grid, drum, !!line) : undefined
  if (slots) {
    const removed = clean.length - slots.length
    if (removed)
      changes.push(removed + (removed === 1 ? ' passing note left out.' : ' passing notes left out.'))
    clean = slots.map((s) => s.note)
  }
  if (clean.length > 96) throw Error('That part has over 96 hits. Try fewer bars or a simpler line.')
  const times: number[] = []
  for (const h of clean) {
    while (times.length && times[0] <= h.beat + 0.01) times.shift()
    times.push(line ? h.beat + 0.01 : h.beat + (drum ? Math.min(h.length, 0.125) : h.length))
    times.sort((a, b) => a - b)
    if (times.length > 6)
      throw Error('That passage needs more than six voices. Choose a single line or a different passage.')
  }
  const reg = drum ? { key: drumRole, octave: 0, transpose: 0 } : registerFor(clean.map((h) => h.note))
  if (!reg)
    throw Error(
      'This spans more than the two octaves on your OP-1. Try one bar or the top line. No individual notes have been moved.',
    )
  if (reg.transpose)
    changes.push(
      'Transposed the whole line ' +
        (reg.transpose > 0 ? 'up ' : 'down ') +
        Math.abs(reg.transpose) +
        ' semitones to fit the keys.',
    )
  if (grid)
    changes.push(
      'Note starts snapped to ' + (grid === 4 ? 'sixteenths' : grid === 3 ? 'triplets' : 'eighths') + '.',
    )
  const [patch, alternate] = choices(role, program)
  const mapped: Passage['hits'] = []
  const occupied = new Set<string>()
  for (const [i, h] of clean.entries()) {
    const beat = beatRound(grid ? slots![i].beat : Math.min(h.beat, beats - 0.015625))
    if (beat < 0) continue
    const note = reg.key(h.note)
    if (occupied.has(beat + '/' + note)) continue
    occupied.add(beat + '/' + note)
    if (line && !drum && mapped.at(-1)?.beat === beat) continue
    const next = line && !drum ? clean[i + 1]?.beat : undefined
    const length = Math.min(
      beatRound(
        Math.max(
          0.015625,
          Math.min(
            h.length,
            drum ? 0.22 : 32,
            slots?.[i].limit ?? (next !== undefined ? next - h.beat : 32),
          ),
        ),
      ),
      beats - beat,
    )
    mapped.push({
      note,
      beat,
      length,
      velocity: clamp(h.velocity ?? 0.82, 0.01, 1),
      ...(fromScore ? { sourceBeat: beatRound(h.beat), sourcePitch: h.note } : {}),
    })
  }
  if (
    mapped.some(
      (h, i) =>
        mapped.slice(0, i).filter((n) => n.beat + Math.min(n.length, drum ? 0.125 : 32) > h.beat + 0.01)
          .length >= 6,
    )
  )
    throw Error(
      'The timing grid puts more than six voices together. Choose original timing or a simpler part.',
    )
  return {
    target: passage.parse({
      kind: drum ? 'drum' : 'synth',
      beats,
      hits: mapped,
      bpm: clamp(Math.round(bpm), 35, 220),
      patch,
      alternate,
      octave: reg.octave,
      transpose: reg.transpose,
    }),
    changes,
  }
}
export type PartSettings = {
  track: number
  first: number
  bars: number
  role: PartRole
  reduction: 'top' | 'low' | 'full' | 'core'
  grid: number
}
export function firstBar(song: MidiSong, p: SongPart) {
  const first = p.notes[0].beat
  return Math.max(
    0,
    song.bars.findLastIndex((b) => b.beat <= first + 0.01),
  )
}
export function notesIn(p: SongPart, left: number, right: number): SongNote[] {
  let a = 0,
    b = p.notes.length
  while (a < b) {
    const mid = Math.floor((a + b) / 2)
    if (p.notes[mid].beat < left) a = mid + 1
    else b = mid
  }
  const hits: SongNote[] = []
  while (a < p.notes.length && p.notes[a].beat < right) {
    const note = p.notes[a++]
    hits.push({ ...note, beat: note.beat - left })
  }
  return hits
}
export function section(song: MidiSong, pick: PartSettings) {
  const p = song.parts[pick.track]
  const bars = song.bars.slice(pick.first, pick.first + pick.bars)
  if (!p || !bars.length) throw Error('Pick a bar from this part.')
  const first = bars[0]
  const last = bars.at(-1)!
  const right = last.beat + last.length
  return {
    p,
    bars,
    first,
    right,
    hits: notesIn(p, first.beat, right),
    beats: beatRound(right - first.beat),
  }
}
export function scoreReference(song: MidiSong, p: SongPart, left: number, right: number) {
  const hits = notesIn(p, left, right)
  const start = secondsAt(song.tempo, left)
  const end = secondsAt(song.tempo, right)
  return hits.length && hits.length <= 192 && end - start <= 180
    ? {
        drum: p.drum,
        seconds: end - start,
        notes: hits.map((n) => {
          const onset = secondsAt(song.tempo, left + n.beat)
          return {
            note: n.note,
            at: Math.max(0, onset - start),
            gate: Math.max(0.01, Math.min(end, secondsAt(song.tempo, left + n.beat + n.length)) - onset),
            level: n.velocity / 127,
          }
        }),
      }
    : undefined
}

export function arrangePart(song: MidiSong, pick: PartSettings, src: LessonSource) {
  const { p, bars, first, right, hits, beats } = section(song, pick)
  const bpm = bpmAt(song.tempo, first.beat)
  const { target, changes } = adapt({
    role: p.drum ? 'Drums' : pick.role,
    bpm,
    beats,
    hits: hits.map((n) => ({ ...n, velocity: n.velocity / 127 })),
    program: p.program,
    fromScore: true,
    line: pick.reduction === 'low' || pick.reduction === 'top' ? pick.reduction : undefined,
    core: pick.reduction === 'core',
    grid: pick.grid,
  })
  const start = secondsAt(song.tempo, first.beat)
  const end = secondsAt(song.tempo, right)
  if (song.tempo.some((t) => t.beat > first.beat && t.beat < right))
    changes.push('The source tempo varies. Practice uses one steady tempo.')
  if (p.bends || p.sustain)
    changes.push('Practice uses note lengths without the original pedal or pitch movements.')
  if (bpm < 35 || bpm > 220) changes.push('Tempo adjusted for practice.')
  if (src.kind === 'score') changes.push('Public score. Effects and automation may sound different.')
  if (!meterPattern.test(first.meter) || pulseGrid(first.meter).bar < 0.25)
    throw Error('This meter is outside the practice lane. Choose another passage.')
  if (
    bars.some((b) => b.meter !== first.meter || Math.abs(b.length - pulseGrid(first.meter).bar) > 0.00001)
  )
    throw Error('Choose whole bars with one time signature. This passage crosses a meter change.')
  if (first.meter !== '4/4') {
    target.meter = first.meter
    changes.push(
      first.meter +
        ' time. Count ' +
        pulseGrid(first.meter).count +
        ' pulses per bar. The tempo is in quarter notes.',
    )
  }
  const source: LessonSource = {
    ...src,
    ...(song.digest
      ? {
          scorePlan: {
            digest: song.digest,
            track: pick.track,
            total: song.bars.length,
            reduction: pick.reduction,
            grid: pick.grid === 2 || pick.grid === 3 || pick.grid === 4 ? pick.grid : 0,
            keys: target.kind === 'drum' ? 0 : target.transpose - 12 * target.octave,
            offset: 0,
          },
        }
      : {}),
    bpm: +bpm.toFixed(2),
    meter: first.meter,
    program: p.program,
    part:
      instrumentName(p) +
      ' · ' +
      (src.kind === 'score' ? 'Part ' + p.track : 'Track ' + p.track + ' / channel ' + p.channel),
    bar: pick.first + 1,
    bars: bars.length,
    start,
    end,
    anchors: bars.map((b) => secondsAt(song.tempo, b.beat)),
    reference: scoreReference(song, p, first.beat, right),
    changes,
  }
  return { source, target }
}
export function positionText(t: Passage, spell = noteName) {
  if (t.kind === 'drum') return 'Use your mapped drum keys.'
  const range = t.hits.map((h) => h.note)
  const oct = t.octave
  const place = oct
    ? 'On your OP-1, start at the middle octave and tap ' +
      (oct < 0 ? '←' : '→') +
      ' ' +
      Math.abs(oct) +
      (Math.abs(oct) === 1 ? ' time.' : ' times.')
    : 'Use the middle octave on your OP-1.'
  return (
    place +
    ' The virtual keys are already set. Play ' +
    spell(Math.min(...range)) +
    '–' +
    spell(Math.max(...range)) +
    ' as labelled here.'
  )
}
