import type { TakeMeta } from '../lib/progress'
import { clamp } from '../lib/music'
import type { PartRole } from './midi'
import { passage } from './types'
import { adapt, beatRound, choices } from './passage'

type Played = Pick<
  TakeMeta,
  'bpm' | 'notes' | 'kind' | 'downbeat' | 'latencyMs' | 'includesBacking' | 'studyOctave'
>
type Range = { start: number; end: number }

// Preserve the unquantized attacks from the take. A partial bar at either edge
// stays partial. In particular a late first note isn't moved onto beat one.
export function recordedPart(t: Played, range: Range, role: PartRole) {
  const drum = t.kind === 'drum'
  if (!['Sound', 'Arrangement'].includes(role) && drum !== (role === 'Drums'))
    throw Error('Choose ' + (drum ? 'Drums' : 'a pitched part') + ' to use these key presses.')
  const bpm = clamp(Math.round(t.bpm), 35, 220),
    quarter = 60 / t.bpm
  const offset = (t.latencyMs ?? 0) / 1000
  const notes = t.notes.filter((n) => !n.heldAtStart && n.time >= range.start && n.time < range.end)
  if (!notes.length) throw Error('No keys start in this excerpt.')
  // Exclude a count-in when all the played notes follow it. Never drop a pickup.
  const first = notes.reduce(
    (start, n) => Math.min(start, n.time - (n.origin === 'seq' ? 0 : offset)),
    range.end,
  )
  const downbeat = t.downbeat ?? range.start
  const before = downbeat + Math.floor((first - downbeat + 0.04) / (quarter * 4)) * quarter * 4
  const start = Math.max(range.start, Math.min(before, first + 0.04))
  const end = Math.min(range.end, start + 32 * quarter)
  if (notes.some((n) => n.time >= end) || notes.length > 96)
    throw Error('Choose a shorter excerpt with at most 32 beats and 96 key presses.')
  const beats = Math.min(32, Math.max(0.25, Math.ceil(((end - start) / quarter) * 4 - 0.002) / 4))
  const hits = notes
    .map((n) => {
      const beat = beatRound(
        clamp((n.time - start - (n.origin === 'seq' ? 0 : offset)) / quarter, 0, beats - 1 / 64),
      )
      return {
        note: n.note,
        beat,
        velocity: clamp(n.velocity, 0.01, 1),
        length: Math.min(beats - beat, Math.max(1 / 64, n.length / quarter)),
      }
    })
    .sort((a, b) => a.beat - b.beat || a.note - b.note)
  const changes = [
    'Played keys and timing from the selected take.' +
      (t.includesBacking ? ' The recording includes accompaniment. The key list does not.' : ''),
  ]
  if (bpm !== t.bpm) changes.push('Playback tempo rounded to ' + bpm + ' BPM.')
  const region = { from: start - range.start, to: end - range.start }
  if (!drum) {
    const octave = t.studyOctave ?? 0
    if (hits.every((h) => h.note >= 53 && h.note <= 76)) {
      const [patch, alternate] = choices(role)
      return {
        target: passage.parse({ kind: t.kind, beats, bpm, octave, patch, alternate, hits }),
        changes,
        region,
      }
    }
    const v = adapt({ role, hits: hits.map((h) => ({ ...h, note: h.note + octave * 12 })), beats, bpm })
    if (v.target.hits.length !== hits.length)
      throw Error('Choose a shorter passage without overlapping duplicate presses.')
    return { ...v, changes: [...changes, ...v.changes], region }
  }
  if (hits.some((n) => n.note < 53 || n.note > 76))
    throw Error('This includes keys outside the drum kit. Choose a different excerpt.')
  const [patch, alternate] = choices('Drums')
  // Captured drums are already in physical OP-1 key order, never GM numbers.
  return {
    target: passage.parse({ kind: t.kind, beats, bpm, octave: 0, patch, alternate, hits }),
    changes,
    region,
  }
}
