import type { Companion, Passage, LessonSource, ScorePlan } from './types'
import { type SongPart, type MidiSong, instrumentName, suggestedRole } from './midi'
import { type PartSettings, choices, drumRole, section, beatRound } from './passage'
import { type Patch, patchFor } from '../instrument/patches'
import { clamp } from '../lib/music'

type Hit = Companion['hits'][number]
export type BandVoice = { patch: Patch; hits: Hit[]; name: string; role: Companion['role'] }
export type SongBand = { voices: BandVoice[]; beats: number; level: number; offset?: number }
export type BandSettings = { lesson: string; parts: number[]; level: number; offset?: number }

// Include a sounding pad or bass tied across the left bar line. A drum
// struck in the previous bar should never be played again on beat one.
export function passageNotes(part: SongPart, from: number, until: number) {
  const notes: Hit[] = []
  for (const n of part.notes) {
    if (n.beat >= until) break
    if (n.beat < from && (part.drum || n.beat + n.length <= from + 0.01)) continue
    const start = Math.max(from, n.beat)
    const length = beatRound(Math.min(until, n.beat + n.length) - start)
    if (length <= 0 || beatRound(start - from) >= beatRound(until - from)) continue
    notes.push({
      note: n.note,
      beat: beatRound(start - from),
      length,
      velocity: Math.max(1, n.velocity) / 127,
    })
    if (notes.length > 192) return []
  }
  return notes
}
// Omit exact or octave-doubled copies by default. An octave unison is
// often a second synth on the same line. It would give the answer away.
function doubles(hits: Hit[], target: Hit[], drum: boolean) {
  if (!hits.length || !target.length) return false
  const same = target.filter((h) =>
    hits.some(
      (n) =>
        Math.abs(n.beat - h.beat) < 0.045 &&
        (drum ? drumRole(n.note) === drumRole(h.note) : (n.note - h.note) % 12 === 0),
    ),
  )
  return same.length / target.length >= 0.85 && (drum || same.length / hits.length >= 0.6)
}
export function bandOptions(song: MidiSong, pick: PartSettings, count = 2) {
  const { p, first, right } = section(song, pick)
  const line = passageNotes(p, first.beat, right)
  const available: Companion[] = []
  const suggested: Companion[] = []
  const possible: Companion[] = []
  const roles = p.drum ? ['Bass', 'Chords', 'Melody', 'Drums'] : ['Drums', 'Bass', 'Chords', 'Melody']
  const self = suggestedRole(p)
  let dense = 0
  song.parts.forEach((part, index) => {
    if (index === pick.track) return
    const hits = passageNotes(part, first.beat, right)
    if (!hits.length) {
      if (part.notes.some((n) => n.beat >= first.beat && n.beat < right)) dense++
      return
    }
    const item: Companion = {
      name: instrumentName(part).slice(0, 178).trim() || 'Instrument',
      role: suggestedRole(part),
      program: part.program,
      hits,
      part: index,
    }
    available.push(item)
    if (part.drum === p.drum && (doubles(hits, line, p.drum) || p.drum)) return
    possible.push(item)
  })
  for (const role of roles) {
    if (role === self) continue
    const part = possible
      .filter((p) => p.role === role)
      .sort((a, b) => Math.min(16, b.hits.length) - Math.min(16, a.hits.length))[0]
    if (
      part &&
      !suggested.some((s) => s.role !== 'Drums' && role !== 'Drums' && doubles(part.hits, s.hits, false))
    )
      suggested.push(part)
    if (suggested.length === count) break
  }
  return { available, suggested, dense }
}

export function bandVoice(p: Companion, target: Passage | Pick<Passage, 'beats' | 'transpose'>): BandVoice {
  const drum = p.role === 'Drums'
  const patch = patchFor(drum ? 'drum' : 'synth', choices(p.role, p.program)[0])
  patch.play = 'Poly'
  patch.fxOn = false
  // All pitches share the lesson's ONE semitone shift. The focused
  // octave only places its notes on the 24 physical keys.
  const hits = p.hits.flatMap((h) => {
    const note = drum ? drumRole(h.note) : h.note + target.transpose
    if (note < 0 || note > 127 || h.beat >= target.beats) return []
    return [{ ...h, note, length: Math.min(h.length, drum ? 0.22 : 32, target.beats - h.beat) }]
  })
  return { hits, patch, name: p.name, role: p.role }
}
export function songBand(
  target: Passage | Pick<Passage, 'beats' | 'transpose'>,
  parts: Companion[],
  settings?: BandSettings,
): SongBand | undefined {
  if (!parts.length || settings?.level === 0) return
  const voices = parts
    .filter((p) => !settings || settings.parts.includes(p.part))
    .map((p) => bandVoice(p, target))
    .filter((v) => v.hits.length)
  if (!voices.length) return
  return {
    voices,
    beats: target.beats,
    level: clamp(settings?.level ?? 0.58, 0, 1),
    offset: settings?.offset,
  }
}
export function bandGain(band: SongBand) {
  return band.level / Math.sqrt(band.voices.length)
}
// The same generator drives the lead-in, looping listening example,
// single-bar rehearsals and longer takes. Never derive the pulse from
// elapsed wall-clock time or let the other parts enter the scoring list.
export function bandEvents(band: SongBand, duration: number) {
  const events: (Hit & { patch: Patch })[] = []
  const gain = bandGain(band)
  const offset = (band.offset ?? 0) % band.beats
  if (band.beats < 0.25 || duration <= 0) return events
  for (let start = -offset; start < duration; start += band.beats) {
    for (const voice of band.voices) {
      for (const h of voice.hits) {
        const time = start + h.beat
        const beat = Math.max(0, time)
        const length = Math.min(time + h.length, duration) - beat
        if ((time < 0 && voice.role === 'Drums') || length <= 0 || beat >= duration) continue
        events.push({ note: h.note, beat, length, patch: voice.patch, velocity: gain * h.velocity })
      }
    }
    if (events.length > 48000) break
  }
  return events.sort((a, b) => a.beat - b.beat)
}
// The student's current version of the lead and the selected backing
// fit in the lesson. Re-open those few bars without re-fetching a file.
export function savedSong(record: import('./types').PersonalStudy, track: number) {
  const { source, target } = record
  const other = source.companions
  if (!other?.[track] || !source.bars || source.bars > 32) return
  const focused = other[track]
  const drum = target.kind === 'drum'
  const lineRole: Companion['role'] = drum
    ? 'Drums'
    : record.role === 'Bass' || record.role === 'Chords'
      ? record.role
      : 'Melody'
  const hits = target.hits.map((h) => {
    const pitch = h.sourcePitch
    const kit = Array.from({ length: 48 }, (_, i) => i + 35).find((n) => drumRole(n) === h.note)
    return {
      beat: h.beat,
      length: h.length,
      velocity: h.velocity ?? 0.82,
      note: drum
        ? pitch !== undefined && drumRole(pitch) === h.note
          ? pitch
          : (kit ?? 37)
        : h.note + target.octave * 12,
    }
  })
  const lead: Companion = {
    role: lineRole,
    name: (source.part?.split(' · ')[0] || lineRole).slice(0, 84),
    hits,
    program: source.program ?? 0,
    part: source.scorePlan?.track ?? other.length,
  }
  const parts: SongPart[] = [...other, lead].map((p, i) => {
    const notes = p.hits
      .map((h) => ({
        ...h,
        note: h.note + (p === lead || p.role === 'Drums' ? 0 : target.transpose),
        velocity: Math.max(1, Math.round(127 * h.velocity)),
      }))
      .filter((n) => n.note >= 0 && n.note <= 127)
    return {
      notes,
      track: i + 1,
      channel: p.role === 'Drums' ? 10 : i + 1,
      name: p.name.split(' · ')[0].slice(0, 84),
      program: p.program,
      drum: p.role === 'Drums',
      mean: notes.reduce((sum, n) => sum + n.note, 0) / Math.max(1, notes.length),
      poly: p.role === 'Chords' ? 1 : 0,
      role: p.role,
      bends: false,
      sustain: false,
    }
  })
  if (parts.some((p) => !p.notes.length)) return
  const bar = target.beats / source.bars
  const song: MidiSong = {
    parts,
    bars: Array.from({ length: source.bars }, (_, i) => ({
      beat: i * bar,
      length: bar,
      meter: target.meter ?? '4/4',
    })),
    tempo: [{ beat: 0, micros: 60000000 / target.bpm, time: 0 }],
    seconds: (target.beats * 60) / target.bpm,
    ppq: 960,
  }
  return {
    song,
    source: {
      kind: source.kind,
      title: source.title,
      artist: source.artist,
      catalog: source.catalog,
      changes: [],
    },
    saved: {
      track,
      role: focused.role,
      base: Math.max(0, (source.bar ?? 1) - 1),
      start: source.start ?? 0,
      original: source.scorePlan
        ? {
            plan: source.scorePlan,
            tracks: [...other, lead].map((p) => p.part),
            offset: source.scorePlan.offset + target.transpose,
            join: source.join,
          }
        : undefined,
    },
  }
}
// Saved bars can be a compact subset in a different key and order.
// Convert those local part numbers back to the original score's addresses.
export type OriginalParts = {
  plan: ScorePlan
  tracks: number[]
  offset: number
  join?: LessonSource['join']
}
export function recoverAddress(
  value: { target: Passage; source: LessonSource },
  from: OriginalParts,
  pick: PartSettings,
) {
  const { source, target } = value
  const plan = from.plan
  const track = from.tracks[pick.track]
  if (track === undefined) return
  source.companions = source.companions?.map((p) => ({ ...p, part: from.tracks[p.part] }))
  source.scorePlan = {
    ...plan,
    track,
    grid: pick.grid === 2 || pick.grid === 3 || pick.grid === 4 ? pick.grid : 0,
    reduction: pick.reduction,
    offset: from.offset,
    players: source.companions?.map((p) => p.part),
    fixedBand: undefined,
    keys: target.kind === 'drum' ? 0 : from.offset + target.transpose - 12 * target.octave,
  }
  const join = from.join
  if (join) {
    if (pick.first >= join.barsA) source.bar = join.barB + pick.first - join.barsA
    else if (pick.first + pick.bars > join.barsA) {
      // This is a new part. Keep a jump in the score, never the first part's history.
      const barsA = join.barsA - pick.first
      if (join.barB !== (source.bar ?? 1) + barsA) source.join = { barsA, barB: join.barB, repeated: false }
    }
  }
}
export const bandNames = (parts: Companion[]) =>
  new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(
    parts.map((p) => p.role.toLowerCase()),
  )
