import { label, mod, noteName, pitchClasses, shortLabel, type Voice } from '../lib/music'
import { useVisual, type Visuals } from './preferences'

// Spell physical keys consistently. The MIDI pitch, drum mapping and the
// original OP-1's own display are independent of this reading preference.
const flatClasses = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
const flatName = (n: number, octave = true) =>
  flatClasses[mod(n, 12)] + (octave ? Math.floor(n / 12) - 1 : '')
const sharp = { noteName, label, shortLabel }
const flat = {
  noteName: flatName,
  label: (n: number, kind: Voice, octave = false) =>
    kind === 'drum' ? label(n, kind) : flatName(n, octave),
  shortLabel: (n: number, kind: Voice) => (kind === 'drum' ? shortLabel(n, kind) : flatName(n, false)),
}
export const namesFor = ({ accidentals }: Pick<Visuals, 'accidentals'>) =>
  accidentals === 'flat' ? flat : sharp
export const useNoteNames = () => useVisual(namesFor)
export const currentNames = () => namesFor(useVisual.getState())

// Match a written accidental, never the first letters of a word. C#4, D♭
// and "E flat" all appear in teacher answers. Keep words like "About" intact.
export function otherKey(text: string, spelling: Visuals['accidentals']) {
  const labels = spelling === 'sharp' ? pitchClasses : flatClasses
  const others = spelling === 'sharp' ? flatClasses : pitchClasses
  for (const match of text.matchAll(
    /\b([A-G])([#♯♭b]|[ -]?(?:flat|sharp))(?=-?\d\b|maj|min|\b|$|[^\w])/g,
  )) {
    const sign = ['b', '♭', ' flat', '-flat', 'flat'].includes(match[2]) ? '♭' : '♯'
    const index = others.indexOf(match[1] + sign)
    if (index !== -1) return { written: others[index], shown: labels[index], index }
  }
}
