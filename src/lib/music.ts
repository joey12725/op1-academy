import { fingering } from './fingers'
export const LOW = 53 // F3. All graphics and exercises share this physical key index.
export const HIGH = LOW + 23
export const whites = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19, 21, 23]
export const blacks = [1, 3, 5, 8, 10, 13, 15, 17, 20, 22]
export const pitchClasses = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']
export const drumMap = [
  'Kick',
  'Alt kick',
  'Snare',
  'Alt snare',
  'Rim',
  'Clap',
  'Tambourine',
  'Tom',
  'Closed hat',
  'High tom',
  'Open hat',
  'Claves',
  'Cowbell',
  'Ride',
  'Shaker',
  'Crash',
  'Snap',
  'Low conga',
  'High conga',
  'Bass 1',
  'Bass 2',
  'Bass 3',
  'Bass 4',
  'Bass 5',
]
// A compact, piano-like two-row layout centered on middle C.
export const shortcutKeys = [
  'Z',
  '2',
  'X',
  '3',
  'C',
  '4',
  'V',
  'A',
  'W',
  'S',
  'E',
  'D',
  'F',
  'T',
  'G',
  'Y',
  'H',
  'U',
  'J',
  'K',
  'O',
  'L',
  'P',
  ';',
]
export const mod = (n: number, m: number) => ((n % m) + m) % m
export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x))
export const midiToHz = (n: number) => 440 * 2 ** ((n - 69) / 12)
export const noteName = (n: number, octave = true) =>
  pitchClasses[mod(n, 12)] + (octave ? Math.floor(n / 12) - 1 : '')
export const label = (note: number, kind: Voice, octave = false) =>
  kind === 'drum' ? drumMap[mod(note - LOW, 24)] : noteName(note, octave)
export const drumShort = [
  'K',
  'K2',
  'S',
  'S2',
  'Rim',
  'Clap',
  'Tamb',
  'Tom',
  'HH',
  'Tom2',
  'OH',
  'Clv',
  'Bell',
  'Ride',
  'Shk',
  'Csh',
  'Snap',
  'Lo',
  'Hi',
  'B1',
  'B2',
  'B3',
  'B4',
  'B5',
]
export const shortLabel = (note: number, kind: Voice) =>
  kind === 'drum' ? drumShort[mod(note - LOW, 24)] : noteName(note, false)
export const keyIndex = (n: number) => mod(n - LOW, 24)
export const inRange = (n: number) => n >= LOW && n <= HIGH
export const keyX = (index: number) => {
  const i = whites.indexOf(index)
  return i < 0 ? whites.filter((n) => n < index).length + 3 : 3.5 + i
}
export const colors = ['#1985ee', '#16bd78', '#f2f2ee', '#ff6124']
export const noteColors = ['#368df6', '#21b38b', '#ff8853', '#a07bec', '#f7bc3e', '#ed779d', '#3bafcc']
export const colorFor = (n: number, kind: Voice) =>
  kind === 'drum'
    ? n === 53
      ? '#fb7041'
      : n === 55
        ? '#3388f6'
        : n === 61
          ? '#23bb83'
          : '#987cf4'
    : noteColors[mod(whites.filter((i) => i <= keyIndex(n)).length - 5, 7)]
export type Voice = 'synth' | 'drum'
export type Hand = 'R' | 'L'
export type Hit = {
  note: number
  beat: number
  length: number
  velocity?: number
  finger?: number
  hand?: Hand
  swap?: number
}
export type Played = { note: number; at: number; duration?: number; velocity: number }
export type Phrase = { hits: Hit[]; beats: number; kind: Voice; meter?: string }
export const timeText = (seconds: number) =>
  [Math.floor(Math.abs(seconds) / 60), Math.floor(Math.abs(seconds) % 60)]
    .map((x) => String(x).padStart(2, '0'))
    .join(':')
export const scales: Record<string, number[]> = {
  Major: [0, 2, 4, 5, 7, 9, 11, 12],
  'Natural minor': [0, 2, 3, 5, 7, 8, 10, 12],
  'Major pentatonic': [0, 2, 4, 7, 9, 12],
  'Minor pentatonic': [0, 3, 5, 7, 10, 12],
  Blues: [0, 3, 5, 6, 7, 10, 12],
  'Harmonic minor': [0, 2, 3, 5, 7, 8, 11, 12],
  Dorian: [0, 2, 3, 5, 7, 9, 10, 12],
  Mixolydian: [0, 2, 4, 5, 7, 9, 10, 12],
  Lydian: [0, 2, 4, 6, 7, 9, 11, 12],
  Phrygian: [0, 1, 3, 5, 7, 8, 10, 12],
  Locrian: [0, 1, 3, 5, 6, 8, 10, 12],
  'Whole tone': [0, 2, 4, 6, 8, 10, 12],
  Chromatic: Array.from({ length: 13 }, (_, i) => i),
}
export const chords: Record<string, number[]> = {
  Major: [0, 4, 7],
  Minor: [0, 3, 7],
  Diminished: [0, 3, 6],
  Augmented: [0, 4, 8],
  Sus2: [0, 2, 7],
  Sus4: [0, 5, 7],
  'Major 7': [0, 4, 7, 11],
  'Minor 7': [0, 3, 7, 10],
  'Dominant 7': [0, 4, 7, 10],
  'Add 9': [0, 4, 7, 14],
}
export function scalePhrase(root: number, type: string, hand: Hand): Phrase {
  const steps = scales[type]
  const fingers = fingering(root, steps, hand, type)
  const notes = [...steps, ...steps.slice(0, -1).reverse()]
  return {
    kind: 'synth',
    beats: Math.ceil(notes.length / 4) * 4,
    hits: notes.map((step, beat) => ({
      beat,
      note: root + step,
      hand,
      finger: fingers[steps.indexOf(step)],
      length: 0.83,
    })),
  }
}
export function invert(notes: number[], count: number) {
  const out = [...notes]
  for (let i = 0; i < count; i++) out.push(out.shift()! + 12)
  while (out.at(-1)! > HIGH && out[0] >= LOW + 12) for (let i = 0; i < out.length; i++) out[i] -= 12
  return out
}
export const fingerName = (n?: number) => ['', 'thumb', 'index', 'middle', 'ring', 'little finger'][n ?? 0]
export const beatString = (n: number) => {
  const frac = mod(n, 1)
  return (
    Math.floor(n) +
    1 +
    (frac === 0 ? '' : frac === 0.5 ? ' &' : frac === 0.25 ? ' e' : frac === 0.75 ? ' a' : ' +')
  )
}
