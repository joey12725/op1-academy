import { clamp, HIGH, keyIndex, LOW, type Voice } from '../lib/music'

/** The display protocol names a physical F–E key and, separately, the
 * synth octave. The sequencer and sound engine store absolute pitches.
 * In particular C3 and C5 must never alias when a clip is shared. */
export type KeyHit = { step: number; note: number; octave?: number }

export function fitOctave(notes: number[], preferred = 0): number | undefined {
  let lo = -4,
    hi = 4
  for (const note of notes) {
    if (!Number.isInteger(note)) return
    lo = Math.max(lo, Math.ceil((note - HIGH) / 12))
    hi = Math.min(hi, Math.floor((note - LOW) / 12))
  }
  if (hi >= lo) return clamp(preferred, lo, hi) || 0
}

export const registerName = (n: number) => 'Octave ' + (n > 0 ? '+' : '') + n
export const pitchOf = (hit: Pick<KeyHit, 'note' | 'octave'>, octave = 0) =>
  hit.note + 12 * (hit.octave ?? octave)

export function keyHits(notes: number[], step: number, kind: Voice, octave = 0): KeyHit[] {
  if (kind === 'drum') return notes.map((n) => ({ step, note: LOW + keyIndex(n) }))
  const shared = fitOctave(notes, octave)
  return notes.map((n) => {
    // A line imported over MIDI can exceed a single physical hand span.
    // Keep its pitches for listening even if a held grip is impossible.
    const offset = shared ?? fitOctave([n], octave) ?? octave
    return { step, note: n - 12 * offset, ...(offset !== octave ? { octave: offset } : {}) }
  })
}
/** Move a whole example, including both Finger banks and any explicit
 * octave changes. Disable unreachable choices instead of clipping notes. */
export function transposeExample(spec: import('./movie').ScreenSpec, octave: number) {
  const delta = octave - (spec.octave ?? 0)
  if (!Number.isInteger(octave) || Math.abs(octave) > 4) return
  const shift = (h: KeyHit) => (h.octave === undefined ? h : { ...h, octave: h.octave + delta })
  const hits = spec.hits?.map(shift)
  const second = spec.second ? { ...spec.second, hits: spec.second.hits.map(shift) } : undefined
  if ([...(hits ?? []), ...(second?.hits ?? [])].some((h) => Math.abs(h.octave ?? octave) > 4)) return
  return { ...spec, octave, hits, second }
}
