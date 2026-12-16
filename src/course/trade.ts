import type { TakeMeta, Accompaniment } from '../lib/progress'
import { clamp, inRange, label, type Phrase, type Hit, type Voice } from '../lib/music'
import type { KeyClip } from '../lib/keyHistory'

export type Turn = {
  bpm: number
  start: number
  end: number
  kind: Voice
  bar: Phrase
  band?: Accompaniment
  includesBacking?: boolean
}
export type TradeReply = { change?: Change; answer?: Phrase }
export type Change = 'space' | 'ending' | 'echo' | 'shift'
export type Variation = { change: Change; cue: string; phrase: Phrase }
export type RequestForAnswer = {
  kind: Voice
  bpm: number
  beats: 4
  evidence: 'keys' | 'keys and audio' | 'audio'
  includesBacking?: boolean
  opening?: Hit[]
  choices?: { change: Change; cue: string }[]
}

type Note = TakeMeta['notes'][number]
type Source = Pick<
  TakeMeta,
  'kind' | 'notes' | 'bpm' | 'seconds' | 'band' | 'downbeat' | 'includesBacking' | 'latencyMs'
>
export function keysForTrade(clip: KeyClip): Source {
  const kind = clip.notes.at(-1)?.voice ?? 'synth'
  const notes = clip.notes.filter((n) => n.voice === kind)
  const offset = notes[0]?.time ?? 0
  return {
    kind,
    notes: notes.map((n) => ({ ...n, time: n.time - offset })),
    bpm: clip.bpm,
    seconds: Math.max(240 / clip.bpm, ...notes.map((n) => n.time - offset + n.length)),
    downbeat: 0,
    includesBacking: false,
  }
}

// A single opening bar anchored to the learner's chosen downbeat. Preserve
// microtiming and simultaneous notes. Do not fold off-keyboard notes onto
// different keys or invent pitches from a waveform.
export function openingBar(source: Source, bpm: number, start: number, kind = source.kind): Turn {
  if (
    !Number.isFinite(bpm + start + source.seconds) ||
    bpm < 35 ||
    bpm > 260 ||
    start < 0 ||
    start >= source.seconds
  )
    throw Error('Choose the tempo and first beat inside this recording.')
  const sec = 60 / bpm
  const end = Math.min(source.seconds, start + 4 * sec)
  const offset = (source.latencyMs ?? 0) / 1000
  const toHit = (n: Note): Hit[] => {
    const raw = n.time - start - (n.origin === 'seq' ? 0 : offset)
    const beat = Math.max(0, raw) / sec
    if (!inRange(n.note) || raw < -0.08 || beat >= 4 || n.time < start || n.time >= end) return []
    return [
      {
        note: n.note,
        beat,
        length: Math.min(4 - beat, (end - n.time) / sec, Math.max(0.035, n.length / sec)),
        velocity: clamp(n.velocity, 0.05, 1),
      },
    ]
  }
  const hits = kind === source.kind ? source.notes.flatMap(toHit).sort((a, b) => a.beat - b.beat) : []
  const elapsed = Math.round((start - (source.downbeat ?? 0)) / sec)
  const band = source.band && {
    ...source.band,
    ...(source.band.song
      ? { song: { ...source.band.song, offset: Math.max(0, (source.band.song.offset ?? 0) + elapsed) } }
      : {}),
    chordOffset: Math.max(0, (source.band.chordOffset ?? 0) + elapsed),
  }
  return {
    bpm,
    start,
    end,
    kind,
    bar: { beats: 4, kind, hits },
    includesBacking: source.includesBacking,
    band,
  }
}

export function variations(bar: Phrase): Variation[] {
  const hits = bar.hits
  if (!hits.length) return []
  const options: Variation[] = []
  const add = (change: Change, cue: string, list: Hit[]) => {
    options.push({ change, cue, phrase: { ...bar, hits: [...list].sort((a, b) => a.beat - b.beat) } })
  }
  const last = hits.at(-1)!
  const lastGroup = hits.filter((h) => last.beat - h.beat < 0.055)
  const others = hits.slice(0, hits.length - lastGroup.length)
  const aux = bar.kind === 'drum' ? hits.findLast((h) => h.note !== 53 && h.note !== 55) : undefined
  if (aux && hits.length > 1) {
    add(
      'space',
      'Keep the pulse. Leave the last ' + label(aux.note, 'drum').toLowerCase() + ' out.',
      hits.filter((h) => h !== aux),
    )
  } else if (others.length) {
    add('space', 'Keep the opening. Replace the last attack with silence.', others)
  }
  if (bar.kind === 'synth' && lastGroup.length === 1 && others.length) {
    const dest = others.find((n) => n.note !== last.note)?.note
    if (dest !== undefined)
      add(
        'ending',
        'Keep the rhythm. End on ' +
          label(dest, 'synth') +
          ' instead of ' +
          label(last.note, 'synth') +
          '.',
        [...others, { ...last, note: dest }],
      )
  }
  const anchor = aux ?? last
  // Prefer an echo in a space, never double an existing hit or move a chord out of shape.
  const spot = [3.5, 3, 2.5, 2, 1.5, 1, 0.5].find(
    (at) =>
      at >= anchor.beat + 0.24 &&
      !hits.some(
        (h) =>
          Math.abs(h.beat - at) < 0.18 ||
          (bar.kind === 'synth' && h.beat < at && h.beat + h.length > at - 0.05),
      ),
  )
  if (spot !== undefined)
    add('echo', 'Keep the pattern. Repeat one sound in the gap.', [
      ...hits,
      { ...anchor, beat: spot, length: Math.min(anchor.length, 0.36, 4 - spot) },
    ])
  const d = last.beat < 3.42 ? 0.5 : -0.5
  if (
    lastGroup[0].beat + d >= 0 &&
    (!others.length || lastGroup[0].beat + d > others.at(-1)!.beat + 0.12)
  ) {
    add(
      'shift',
      'Use the same notes. Move the last attack half a beat ' + (d > 0 ? 'later.' : 'earlier.'),
      [
        ...others,
        ...lastGroup.map((h) => ({ ...h, beat: h.beat + d, length: Math.min(h.length, 4 - h.beat - d) })),
      ],
    )
  }
  return options
}

export function tradeRequest(turn: Turn, audio: boolean): RequestForAnswer {
  const withKeys = !!turn.bar.hits.length
  if (!withKeys && !audio)
    throw Error('This bar has no key presses. Choose a different bar or use audio review.')
  if (turn.bar.hits.length > 96) throw Error('Choose a bar with fewer key presses.')
  return {
    evidence: withKeys ? (audio ? 'keys and audio' : 'keys') : 'audio',
    bpm: turn.bpm,
    kind: turn.kind,
    beats: 4,
    includesBacking: turn.includesBacking,
    opening: withKeys ? turn.bar.hits : undefined,
    choices: withKeys ? variations(turn.bar).map(({ change, cue }) => ({ change, cue })) : undefined,
  }
}

export function tradePhrase(turn: Turn, answer: Phrase | undefined, room = false): Phrase {
  if (
    answer &&
    (answer.beats !== 4 ||
      answer.kind !== turn.kind ||
      !answer.hits.length ||
      answer.hits.some((h) => h.beat < 0 || h.beat >= 4 || !inRange(h.note)))
  )
    throw Error('The answer needs to fit one bar on your keyboard.')
  return {
    kind: turn.kind,
    beats: room ? 16 : 8,
    hits: [
      ...turn.bar.hits,
      ...(answer?.hits ?? []).map((h) => ({
        ...h,
        beat: h.beat + 4,
        length: Math.min(h.length, 4 - h.beat),
      })),
    ],
  }
}

/** Ignore one very long pause and use median spacing so one uneven tap is harmless. */
export function tappedTempo(stamps: number[]) {
  const intervals = stamps
    .slice(1)
    .map((at, i) => at - stamps[i])
    .filter((d) => d > 220 && d <= 1800)
    .sort((a, b) => a - b)
  if (intervals.length < 2) return
  const middle =
    (intervals[Math.floor(intervals.length / 2)] + intervals[Math.floor((intervals.length - 1) / 2)]) / 2
  return clamp(Math.round(60000 / middle), 35, 260)
}
