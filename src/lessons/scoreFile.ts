import { accountHeaders } from '../lib/storage'
import { type MidiSong, parseMidi, midiLimit } from './midi'
import { parseScore } from './score'
import type { ScorePlan } from './types'

// A small per-tab cache means "Continue" works for a local file without
// sending anything to the server or silently keeping the full song on disk.
const recent = new Map<string, MidiSong>()

export function cachedScore(plan: ScorePlan) {
  return recent.get(plan.digest)
}

export async function openScore(file: ArrayBuffer, score: boolean, expected?: ScorePlan) {
  if (file.byteLength > midiLimit) throw Error('Use a MIDI or score file under 4 MB.')
  const hash = await crypto.subtle.digest('SHA-256', file)
  const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('')
  if (expected && digest !== expected.digest)
    throw Error('This is a different version. Choose the original file so the parts and bars line up.')
  const saved = recent.get(digest)
  if (saved) return saved
  const song = score ? parseScore(file) : parseMidi(file)
  song.digest = digest
  recent.set(digest, song)
  while (recent.size > 3) recent.delete(recent.keys().next().value!)
  return song
}

export async function loadScore(id: number, score: boolean, signal: AbortSignal, expected?: ScorePlan) {
  const response = await fetch(score ? '/api/score-file' : '/api/midi-file', {
    method: 'POST',
    signal,
    headers: { 'X-Academy': '1', ...accountHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ number: id }),
  })
  if (!response.ok) {
    const err = await response.json().catch(() => ({}))
    throw Error(err.error || 'Could not open the arrangement. Try another or choose your own MIDI.')
  }
  return openScore(await response.arrayBuffer(), score, expected)
}
