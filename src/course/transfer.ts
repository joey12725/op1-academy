import { harmony } from './harmony'
import { bassHits, repeat } from './patterns'
import type { Phrase } from '../lib/music'
import { hardwareNote, type MidiPrefs } from '../lib/midi'

export type TapePart = 'drums' | 'bass' | 'chords'
export function partPhrase(part: TapePart, bars: number, drums: Phrase, genre: number): Phrase {
  if (part === 'drums') return repeat(drums, bars)
  if (part === 'bass') return repeat({ kind: 'synth', beats: 4, hits: bassHits(genre) }, bars)
  return { kind: 'synth', beats: bars * 4, hits: harmony(bars * 4) }
}
export function mappedKeys(phrase: Phrase, prefs: MidiPrefs) {
  const notes = [...new Set(phrase.hits.map((h) => h.note))].sort((a, b) => a - b)
  const mapped = notes.map((note) => hardwareNote(note, prefs, phrase.kind))
  return notes.map((note, index) => ({
    note,
    output: mapped[index],
    collision: mapped.indexOf(mapped[index]) !== mapped.lastIndexOf(mapped[index]),
  }))
}
