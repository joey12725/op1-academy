import type { Hit } from '../lib/music'

// Two beats each. Voicings stay near one another so a single changing voice is audible.
export const changes = [
  { name: 'C', root: 60, notes: [60, 64, 67] },
  { name: 'A minor', root: 57, notes: [60, 64, 69] },
  { name: 'F', root: 53, notes: [60, 65, 69] },
  { name: 'G', root: 55, notes: [59, 62, 67] },
]
export function chordAt(beat: number) {
  return Math.floor(Math.max(0, beat) / 2) % changes.length
}
export function harmony(duration: number, offset = 0): Hit[] {
  const hits: Hit[] = []
  for (let beat = 0; beat < duration; beat += 2) {
    for (const note of changes[chordAt(beat + offset)].notes)
      hits.push({ note, beat, length: Math.min(1.84, duration - beat), velocity: 0.41 })
  }
  return hits
}
