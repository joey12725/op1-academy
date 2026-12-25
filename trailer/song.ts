// The score comes from a MIDI file that you supply as trailer/.work/song.mid,
// with tracks named Lead, Voice, Bass and Drums. It is read here and never
// stored in the repository. The picture reads the same score, so every key you
// see go down is a note you hear.
import { newPatch, type Patch, type Fx, type Quad } from '../src/instrument/patches'
import { bpmAt, parseMidi, type SongNote } from '../src/lessons/midi'
import type { Hit, Voice } from '../src/lib/music'

const file = await fetch('/film/read?name=song.mid')
if (!file.ok) throw Error('Put a MIDI arrangement at trailer/.work/song.mid')
const midi = parseMidi(await file.arrayBuffer())
const track = (name: string) => {
  const p = midi.parts.find((p) => p.name.toLowerCase().startsWith(name))
  if (!p) throw Error('song.mid has no track named ' + name + ', only ' + midi.parts.map((p) => p.name))
  return p.notes
}
const source = { lead: track('lead'), voice: track('voice'), bass: track('bass'), drums: track('drums') }

// Screens and settings accept a whole number.
export const bpm = Math.round(bpmAt(midi.tempo, 0))
export const beat = 60 / bpm
export const bar = beat * 4
export const bars = 91
export const length = bars * bar + 1.2
export type Stem = 'drums' | 'bass' | 'arp' | 'pad' | 'lead' | 'keys' | 'air'
export type Note = Hit & { stem: Stem; octave: number; velocity: number; patch: Patch }

const synth = (
  engine: Patch['engine'],
  name: string,
  params: Quad,
  adsr: Quad,
  play: Patch['play'] = 'Poly',
) => {
  const p = newPatch(engine, name, params, adsr)
  p.play = play
  return p
}
export const sounds = {
  keys: synth('FM', 'Dashboard', [24, 17, 12, 8], [1, 44, 22, 38]),
  arp: synth('Dr Wave', 'Cat eyes', [30, 40, 26, 30], [1, 24, 16, 16]),
  bass: synth('Pulse', 'Underpass', [36, 80, 58, 26], [1, 26, 48, 9]),
  pad: synth('Cluster', 'Sodium', [70, 34, 40, 14], [44, 40, 80, 58]),
  lead: synth('Voltage', 'Long exposure', [30, 14, 73, 34], [3, 34, 74, 30]),
  air: synth('DNA', 'Rain on glass', [40, 60, 6, 99], [70, 40, 95, 40]),
  kit: newPatch('Drum', 'Studio kit', [50, 26, 34, 20], [50, 50, 50, 32]),
}
export const racks: Record<Stem, { fx?: Fx; values?: Quad; level: number; duck: number }> = {
  drums: { level: 0.76, duck: 0 },
  bass: { fx: 'Punch', values: [72, 32, 12, 30], level: 0.82, duck: 0.6 },
  arp: { fx: 'Delay', values: [36, 50, 40, 36], level: 0.92, duck: 0.35 },
  pad: { fx: 'Grid', values: [44, 62, 58, 44], level: 0.5, duck: 0.6 },
  lead: { fx: 'Delay', values: [40, 50, 34, 30], level: 1.02, duck: 0.12 },
  keys: { fx: 'Spring', values: [58, 52, 40, 52], level: 0.95, duck: 0 },
  air: { fx: 'Spring', values: [60, 60, 40, 40], level: 0.5, duck: 0.4 },
}

export const notes: Note[] = []
const add = (
  stem: Stem,
  at: number,
  note: number,
  length: number,
  velocity: number,
  octave = 0,
  patch = sounds[stem === 'drums' ? 'kit' : (stem as 'arp')],
) => notes.push({ stem, beat: at, note, length, velocity, octave, patch })
const turned = (p: Patch, dial: number, value: number) => {
  const next = structuredClone(p)
  next.params[dial] = Math.round(value)
  return next
}
const mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))

// Sections of the film, in bars. Each one plays some bars of the file.
export const at = {
  open: 0,
  reveal: 6,
  drop: 12,
  learn: 20,
  beat: 26,
  bass: 31,
  hook: 35,
  song: 40,
  show: 50,
  listen: 58,
  build: 68,
  final: 76,
  end: 84,
}
/** Notes of the file from bar `src`, moved to bar `from` of the film. */
function* cut(list: SongNote[], from: number, src: number, count: number) {
  for (const n of list) {
    const q = n.beat - src * 4
    if (q < -0.01 || q >= count * 4 - 0.01) continue
    yield { q, at: from * 4 + q, note: n.note, length: Math.min(n.length, count * 4 - q) }
  }
}
function melody(from: number, src: number, count: number, stem: 'lead' | 'keys', level: number) {
  for (const list of [source.lead, source.voice])
    for (const n of cut(list, from, src, count))
      // The panel has two octaves. Show the line on it, an octave button up.
      add(stem, n.at, n.note - 12, n.length * 0.92, level * (n.at % 1 ? 0.9 : 1), 1)
}
// The file has no chords. Stack thirds on its bass note, in its own scale.
const scale = [0, 2, 3, 5, 7, 8, 10]
function chordAt(q: number) {
  const root = source.bass.findLast((n) => n.length >= 1 && n.beat <= q + 0.01) ?? source.bass[0]
  const i = Math.max(0, scale.indexOf(root.note % 12))
  return [0, 2, 4].map((k) => {
    const pc = scale[(i + k) % 7]
    return pc < 5 ? 60 + pc : 48 + pc
  })
}
function pad(from: number, src: number, count: number, level: number) {
  for (let b = 0; b < count; b += 2)
    for (const n of chordAt((src + b) * 4))
      add('pad', (from + b) * 4, n, Math.min(2, count - b) * 4 - 0.1, level)
}
/** Chord tones in eighths, with the filter opening over the section. */
function arp(from: number, src: number, count: number, filter: [number, number], level: number) {
  const order = [0, 1, 2, 1]
  for (let i = 0; i < count * 8; i++) {
    const c = chordAt(src * 4 + i / 2)
    const p = turned(sounds.arp, 0, mix(filter[0], filter[1], i / (count * 8)))
    add('arp', from * 4 + i / 2, c[order[i % 4]], 0.4, level * (i % 4 ? 0.7 : 1), i % 8 > 3 ? 1 : 0, p)
  }
}
function bass(from: number, src: number, count: number, filter: [number, number], level = 0.95) {
  for (const n of cut(source.bass, from, src, count)) {
    const p = turned(sounds.bass, 0, mix(...filter, n.q / (count * 4)))
    // Restrike long notes on every bar, so the part keeps moving.
    for (let k = 0; k < n.length; k += 4)
      add('bass', n.at + k, n.note + 24, Math.min(4, n.length - k) * 0.94, level, -2, p)
  }
}
const kit: Record<number, [key: number, level: number]> = {
  36: [53, 1],
  38: [55, 0.92],
  42: [61, 0.34],
  49: [68, 0.55],
}
function drums(from: number, src: number, count: number, use = [36, 38, 42, 49], level = 1) {
  for (const n of cut(source.drums, from, src, count)) {
    if (!use.includes(n.note) || !kit[n.note]) continue
    const [key, v] = kit[n.note]
    add('drums', n.at, key, 0.2, v * level * (n.q % 1 ? 0.8 : 1))
    if (key === 55) add('drums', n.at, 58, 0.2, 0.5 * level)
  }
}
/** Sixteenth steps of one drum in a bar of the file, for the Pattern screen. */
export const steps = (note: number, b = 16) => [
  kit[note][0],
  ...[...cut(source.drums, 0, b, 1)].filter((n) => n.note === note).map((n) => Math.round(n.q * 4) + 1),
]
export const chord = chordAt(0)
const crash = (b: number, v = 0.55) => add('drums', b * 4, 68, 1, v)
const air = (from: number, count: number, level: number) => {
  const p = structuredClone(sounds.air)
  p.adsr[0] = Math.min(99, Math.round(99 * Math.sqrt((count * bar) / 1.5 / 1.1)))
  p.params[0] = 99
  add('air', from * 4, 65, count * 4 - 0.1, level, 0, p)
}
function roll(from: number, count: number, level: number) {
  for (let i = 0; i < count * 8 - 1; i++)
    add('drums', from * 4 + i / 2, 55, 0.1, level * (0.3 + (0.6 * i) / (count * 8)))
}

// The riff alone, on the electric piano.
melody(at.open, 0, 6, 'keys', 0.55)
pad(at.open + 2, 2, 4, 0.45)
// The panel wakes up.
arp(at.reveal, 2, 6, [12, 58], 0.8)
pad(at.reveal, 2, 6, 0.7)
bass(at.reveal + 2, 4, 4, [20, 40], 0.7)
air(at.reveal + 4, 2, 0.5)
drums(at.reveal + 4, 6, 1, [36], 0.8)
roll(at.reveal + 5, 1, 0.8)
// The riff with everything.
melody(at.drop, 0, 8, 'lead', 0.95)
arp(at.drop, 0, 8, [52, 60], 0.5)
pad(at.drop, 0, 8, 0.72)
bass(at.drop, 0, 8, [56, 62])
drums(at.drop, 0, 8)
crash(at.drop)
crash(at.drop + 4, 0.35)
// The first lesson, over the verse.
crash(at.learn, 0.4)
melody(at.learn, 8, 6, 'keys', 0.4)
pad(at.learn, 8, 6, 0.6)
arp(at.learn, 8, 6, [30, 14], 0.35)
// Six projects. Each one adds its own part: the beat, one drum at a time,
drums(at.beat, 16, 2, [36])
drums(at.beat + 2, 18, 1, [36, 38])
drums(at.beat + 3, 19, 2)
drums(at.bass, 16, 6)
// a bass that opens as the blue encoder turns,
bass(at.bass, 20, 4, [18, 66])
arp(at.bass + 2, 22, 2, [16, 30], 0.4)
// a hook,
melody(at.hook, 0, 5, 'keys', 0.7)
melody(at.hook + 3, 3, 2, 'lead', 0.85)
bass(at.hook, 0, 2, [66, 40])
arp(at.hook, 0, 5, [30, 70], 0.55)
pad(at.hook, 0, 5, 0.55)
// one bar with the floor taken away, and the drop.
roll(at.hook + 2, 1, 0.8)
air(at.hook + 1, 2, 0.6)
drums(at.hook + 3, 3, 2)
bass(at.hook + 3, 2, 1, [66, 68])
bass(at.hook + 4, 4, 1, [68, 70])
crash(at.hook + 3, 0.55)
// Any song: back to the tune and the room it sits in.
crash(at.song, 0.35)
melody(at.song, 8, 10, 'keys', 0.5)
pad(at.song, 8, 10, 0.65)
arp(at.song + 4, 12, 6, [12, 34], 0.35)
// Astra shows how. The beat comes back, but stays under the voice.
drums(at.show, 16, 6, [36, 42], 0.75)
drums(at.show + 6, 16, 2, [36, 42], 0.75)
bass(at.show, 16, 8, [22, 34], 0.7)
arp(at.show, 16, 8, [26, 46], 0.45)
pad(at.show, 16, 8, 0.6)
// Now you play. The room gets quiet.
crash(at.listen, 0.4)
pad(at.listen, 8, 10, 0.75)
melody(at.listen, 8, 10, 'keys', 0.68)
// Every machine at once, then the file's own break before the chorus.
arp(at.build, 16, 8, [18, 82], 0.75)
pad(at.build, 16, 8, 0.6)
bass(at.build, 16, 7, [28, 44], 0.75)
drums(at.build, 16, 8, undefined, 0.85)
roll(at.build + 6, 2, 0.8)
air(at.build + 2, 6, 0.8)
// Chorus.
melody(at.final, 24, 8, 'lead', 1)
melody(at.final, 24, 8, 'keys', 0.4)
arp(at.final, 24, 8, [56, 74], 0.55)
pad(at.final, 24, 8, 0.85)
bass(at.final, 24, 8, [58, 70], 1)
drums(at.final, 24, 8)
crash(at.final, 0.6)
// Leave the riff hanging.
crash(at.end, 0.5)
add('drums', at.end * 4, 53, 0.3, 1)
bass(at.end, 0, 1, [40, 40], 0.8)
pad(at.end, 0, 2, 0.7)
melody(at.end, 0, 4, 'keys', 0.5)
pad(at.end + 2, 2, 4, 0.55)
notes.sort((a, b) => a.beat - b.beat)

export const part = (stem: Stem, from: number, until: number) =>
  notes.filter((n) => n.stem === stem && n.beat >= from * 4 && n.beat < until * 4)
export const kindOf = (stem: Stem): Voice => (stem === 'drums' ? 'drum' : 'synth')
