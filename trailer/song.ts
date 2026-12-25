// "Ring Road", an original piece written for this trailer. The picture reads
// the same score, so every key you see go down is a note you hear.
import { newPatch, type Patch, type Fx, type Quad } from '../src/instrument/patches'
import type { Hit, Voice } from '../src/lib/music'

export const bpm = 128
export const beat = 60 / bpm
export const bar = beat * 4
export const bars = 50
export const length = bars * bar + 2.4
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
  drums: { level: 0.66, duck: 0 },
  bass: { fx: 'Punch', values: [72, 32, 12, 30], level: 1.1, duck: 0.66 },
  arp: { fx: 'Delay', values: [36, 50, 40, 36], level: 0.92, duck: 0.35 },
  pad: { fx: 'Grid', values: [44, 62, 58, 44], level: 0.5, duck: 0.6 },
  lead: { fx: 'Delay', values: [40, 50, 34, 30], level: 0.84, duck: 0.2 },
  keys: { fx: 'Spring', values: [58, 52, 40, 52], level: 0.95, duck: 0 },
  air: { fx: 'Spring', values: [60, 60, 40, 40], level: 0.5, duck: 0.4 },
}

// B flat, C, D minor, F over A. The second half turns home through A minor.
const chords = [
  [58, 62, 65, 69],
  [60, 64, 67, 74],
  [57, 62, 65, 72],
  [57, 60, 65, 67],
  [58, 62, 65, 69],
  [60, 64, 67, 71 - 2],
  [57, 60, 64, 67],
  [57, 62, 65, 69],
]
const roots = [58, 60, 62, 57, 58, 60, 57, 62]
type Row = [bar: number, beat: number, note: number, length: number]
export const hook: Row[] = [
  [0, 0, 69, 0.7],
  [0, 0.75, 70, 0.7],
  [0, 1.5, 74, 1.3],
  [0, 3, 72, 0.45],
  [0, 3.5, 69, 0.45],
  [1, 0, 67, 1.4],
  [1, 2, 72, 0.7],
  [1, 2.75, 74, 0.7],
  [1, 3.5, 76, 0.5],
  [2, 0, 74, 2.4],
  [2, 3, 69, 0.45],
  [2, 3.5, 72, 0.45],
  [3, 0, 69, 1.4],
  [3, 1.5, 67, 0.45],
  [3, 2, 65, 0.9],
  [3, 3, 67, 0.9],
  [4, 0, 69, 0.7],
  [4, 0.75, 70, 0.7],
  [4, 1.5, 74, 1.3],
  [4, 3, 72, 0.45],
  [4, 3.5, 69, 0.45],
  [5, 0, 67, 0.7],
  [5, 0.75, 72, 0.7],
  [5, 1.5, 76, 1.4],
  [5, 3, 74, 0.45],
  [5, 3.5, 72, 0.45],
  [6, 0, 74, 0.7],
  [6, 0.75, 76, 0.7],
  [6, 1.5, 72, 0.45],
  [6, 2, 69, 1.8],
  [7, 0, 67, 0.7],
  [7, 0.75, 69, 0.7],
  [7, 1.5, 62, 2.4],
]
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

// Sections, in bars.
export const at = {
  open: 0,
  reveal: 4,
  drop: 8,
  ask: 16,
  beat: 20,
  bass: 24,
  listen: 28,
  build: 34,
  final: 38,
  end: 46,
}
function melody(from: number, count: number, stem: 'lead' | 'keys', octave: number, level: number) {
  for (const [b, q, note, len] of hook)
    if (b < count) add(stem, (from + b) * 4 + q, note, len, level * (q % 1 ? 0.9 : 1), octave)
}
function pad(from: number, count: number, level: number) {
  for (let b = 0; b < count; b++)
    for (const n of chords[(from + b) % 8]) add('pad', (from + b) * 4, n, 3.96, level, 0)
}
function arp(from: number, count: number, filter: [number, number], level: number) {
  const order = [0, 2, 1, 3, 2, 1, 3, 2]
  for (let b = 0; b < count; b++)
    for (let i = 0; i < 16; i++) {
      if (i % 8 === 7) continue
      const chord = chords[(from + b) % 8]
      const p = turned(sounds.arp, 1, mix(...filter, (b + i / 16) / count))
      add(
        'arp',
        (from + b) * 4 + i / 4,
        chord[order[i % 8]],
        0.2,
        level * (i % 4 ? 0.7 : 1),
        i % 8 > 3 ? 2 : 1,
        p,
      )
    }
}
function bass(from: number, count: number, filter: [number, number], level = 0.95) {
  for (let b = 0; b < count; b++)
    for (let i = 0; i < 8; i++) {
      const root = roots[(from + b) % 8]
      const p = turned(sounds.bass, 0, mix(...filter, (b + i / 8) / count))
      const up = i === 3 || i === 6
      add(
        'bass',
        (from + b) * 4 + i / 2,
        root,
        i % 2 ? 0.38 : 0.3,
        level * (i % 2 ? 1 : 0.78),
        up ? -1 : -2,
        p,
      )
    }
}
type Kit = { kick?: boolean; snare?: boolean; hat?: boolean; open?: boolean; fill?: boolean }
function drums(from: number, count: number, kit: Kit, level = 1) {
  for (let b = 0; b < count; b++) {
    const start = (from + b) * 4
    const fill = kit.fill && b === count - 1
    if (kit.kick) for (const q of [0, 1, 2, 3]) if (!fill || q < 2) add('drums', start + q, 53, 0.2, level)
    if (kit.snare)
      for (const q of [1, 3])
        if (!fill || q < 2) {
          add('drums', start + q, 55, 0.2, 0.92 * level)
          add('drums', start + q, 58, 0.2, 0.5 * level)
        }
    if (kit.hat)
      for (let i = 0; i < 16; i++) {
        if (kit.open && i % 4 === 2) add('drums', start + i / 4, 63, 0.15, 0.42 * level)
        else if (i % 2 || i % 4 === 0) add('drums', start + i / 4, 61, 0.1, (i % 4 ? 0.24 : 0.36) * level)
      }
    if (fill)
      for (const [q, n, v] of [
        [2, 62, 0.8],
        [2.25, 62, 0.6],
        [2.5, 60, 0.85],
        [2.75, 60, 0.65],
        [3, 70, 0.8],
        [3.25, 55, 0.7],
        [3.5, 55, 0.85],
        [3.75, 55, 1],
      ])
        add('drums', start + q, n, 0.2, v * level)
  }
}
const crash = (b: number, v = 0.55) => add('drums', b * 4, 68, 1, v)
const air = (from: number, count: number, level: number, to = 99) => {
  const p = structuredClone(sounds.air)
  p.adsr[0] = Math.min(99, Math.round(99 * Math.sqrt((count * bar) / 1.5 / 1.1)))
  p.params[0] = to
  add('air', from * 4, 65, count * 4 - 0.1, level, 0, p)
}

// 0 One note, then the shape of the tune.
for (const [q, n, len, v] of [
  [0.5, 69, 3, 0.75],
  [4, 69, 0.8, 0.6],
  [4.75, 70, 0.8, 0.6],
  [5.5, 74, 2.4, 0.72],
  [8, 67, 1.6, 0.6],
  [10, 72, 0.8, 0.62],
  [10.75, 74, 0.8, 0.66],
  [11.5, 76, 2.6, 0.78],
  [15, 72, 0.9, 0.5],
])
  add('keys', q, n, len, v * 0.8)
pad(2, 2, 0.45)
// 4 The panel wakes up.
arp(at.reveal, 4, [12, 58], 0.8)
pad(at.reveal, 4, 0.7)
air(at.reveal + 2, 2, 0.5)
add('drums', at.reveal * 4, 53, 0.3, 0.8)
add('drums', at.reveal * 4 + 8, 53, 0.3, 0.8)
drums(at.reveal + 3, 1, { fill: true }, 0.8)
// 8 First full statement.
melody(at.drop, 8, 'lead', 1, 0.92)
arp(at.drop, 8, [52, 60], 0.62)
pad(at.drop, 8, 0.72)
bass(at.drop, 8, [56, 62])
drums(at.drop, 7, { kick: true, snare: true, hat: true, open: true })
drums(at.drop + 7, 1, { kick: true, snare: true, hat: true, open: true, fill: true })
crash(at.drop)
crash(at.drop + 4, 0.35)
// 16 A question.
crash(at.ask, 0.4)
pad(at.ask, 4, 0.55)
arp(at.ask, 4, [30, 14], 0.45)
for (const [b, n] of [
  [0, 69],
  [1, 67],
  [2, 74],
  [3, 69],
])
  add('keys', (at.ask + b) * 4, n, 3, 0.5)
// 20 One layer at a time.
drums(at.beat, 1, { kick: true })
drums(at.beat + 1, 1, { kick: true, snare: true })
drums(at.beat + 2, 1, { kick: true, snare: true, hat: true })
drums(at.beat + 3, 1, { kick: true, snare: true, hat: true, open: true })
// 24 Bass, opening the filter as the blue encoder turns.
drums(at.bass, 4, { kick: true, snare: true, hat: true, open: true, fill: true }, 0.95)
bass(at.bass, 4, [20, 74])
arp(at.bass + 2, 2, [20, 48], 0.5)
// 28 Astra listens. The room gets quiet.
crash(at.listen, 0.4)
pad(at.listen, 6, 0.75)
melody(at.listen, 6, 'keys', 0, 0.68)
// 34 Every machine at once.
arp(at.build, 4, [18, 82], 0.8)
bass(at.build, 3, [28, 40], 0.7)
drums(at.build, 2, { kick: true, hat: true }, 0.8)
for (let i = 0; i < 24; i++) {
  const q = i < 8 ? i / 2 : 4 + (i - 8) / 4
  if (q < 7.5) add('drums', (at.build + 2) * 4 + q, 55, 0.1, 0.3 + 0.55 * (q / 8))
}
pad(at.build, 4, 0.6)
air(at.build, 4, 0.8)
// 38 Home.
melody(at.final, 8, 'lead', 1, 1)
melody(at.final, 8, 'keys', 1, 0.42)
arp(at.final, 8, [56, 74], 0.72)
pad(at.final, 8, 0.85)
bass(at.final, 8, [58, 70], 1)
drums(at.final, 4, { kick: true, snare: true, hat: true, open: true, fill: true })
drums(at.final + 4, 4, { kick: true, snare: true, hat: true, open: true, fill: true })
crash(at.final, 0.65)
crash(at.final + 4, 0.45)
// 46 Leave the first note hanging.
crash(at.end, 0.5)
add('drums', at.end * 4, 53, 0.3, 1)
add('bass', at.end * 4, 58, 3.5, 0.8, -2, turned(sounds.bass, 0, 40))
for (const n of chords[0]) add('pad', at.end * 4, n, 11, 0.7)
arp(at.end, 2, [50, 8], 0.5)
for (const [q, n, len] of [
  [0, 69, 0.8],
  [0.75, 70, 0.8],
  [1.5, 74, 4],
  [8, 69, 5],
])
  add('keys', at.end * 4 + q, n, len, 0.62)
notes.sort((a, b) => a.beat - b.beat)

export const part = (stem: Stem, from: number, until: number) =>
  notes.filter((n) => n.stem === stem && n.beat >= from * 4 && n.beat < until * 4)
export const kindOf = (stem: Stem): Voice => (stem === 'drums' ? 'drum' : 'synth')
