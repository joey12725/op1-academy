import type { Voice } from '../lib/music'
export const engines = [
  'FM',
  'Cluster',
  'Dr Wave',
  'Digital',
  'String',
  'Pulse',
  'Phase',
  'D-Synth',
  'Voltage',
  'DNA',
  'Sampler',
] as const
export const drumEngines = ['Drum', 'D-Box'] as const
export const effects = ['Delay', 'Grid', 'Nitro', 'Phone', 'Punch', 'Spring', 'CWO'] as const
export const lfos = ['Element', 'Random', 'Tremolo', 'Value', 'Crank', 'Bender', 'MIDI'] as const
export const playModes = ['Poly', 'Mono', 'Legato', 'Unison'] as const
export type Engine = (typeof engines)[number] | (typeof drumEngines)[number]
export type Fx = (typeof effects)[number]
export type Lfo = (typeof lfos)[number]
export type Quad = [number, number, number, number]
export type Patch = {
  /** A teaching register for a two-octave physical fingering. */
  studyOctave?: number
  /** Imported sampler root and unrounded start/loop/end positions. */
  sampleRoot?: number
  sampleGain?: number
  sampleWindow?: Quad
  /** Original OS name before the user renames a copy. */
  factoryName?: string
  presetOctave?: number
  /** Academy drum role to original kit key in a personal lesson. */
  kitKeys?: number[]
  name: string
  engine: Engine
  params: Quad
  alt: Quad
  adsr: Quad
  effect: Fx
  fx: Quad
  fxOn: boolean
  lfo: Lfo
  mod: Quad
  modOn: boolean
  shape: number
  play: (typeof playModes)[number]
  glide: number
  slices: Slice[]
  source?: string
  box?: DrumVoice[]
  extraCC?: Quad[]
  flipBend?: boolean
  cycle?: number
  freeLfo?: boolean
}
export type Slice = {
  start: number
  end: number
  reverse: boolean
  gain: number
  pitch: number
  mode: number
}
export const knobNames: Record<Engine | Fx | Lfo, string[]> = {
  FM: ['FM amount', 'Frequency', 'Topology', 'Detune'],
  Cluster: ['Waves', 'Wave envelope', 'Spread', 'Unitor'],
  'Dr Wave': ['Wave type / length', 'Filter', 'Phase', 'Chorus'],
  Digital: ['Wave shaper', 'Octave', 'Detune / ring mod', 'Digitalness'],
  String: ['Tension', 'Impulse decay', 'Detune', 'Impulse type'],
  Pulse: ['Filter', 'Amplitude', 'Second pulse', 'Modulation'],
  Phase: ['Phase shift', 'Distortion', 'Filter', 'Tilt'],
  'D-Synth': ['Envelope mix', 'Waveform', 'Envelope', 'Cross mod'],
  Voltage: ['Ampere mod', 'Induction shaper', 'Phase filter', 'Voltage detune'],
  DNA: ['Filter', 'Wave number', 'Modifier', 'Noise'],
  Sampler: ['Start', 'Loop in', 'Loop out', 'End'],
  Drum: ['Pitch', 'In point', 'Out point', 'Play mode'],
  'D-Box': ['Pitch', 'Waveform', 'Envelope', 'Cross mod'],
  Delay: ['Size', 'Speed', 'Feedback', 'Mix'],
  Grid: ['X size', 'Y size', 'Z feedback', 'Mix'],
  Nitro: ['Frequency', 'Follow', 'Resonance', 'High pass'],
  Phone: ['Tone', 'Phonic', 'Baud', 'Telematic'],
  Punch: ['Frequency', 'Punch', 'Rounds', 'Power'],
  Spring: ['Tone', 'Turns', 'Damping', 'Send'],
  CWO: ['Frequency', 'Delay', 'Feedback', 'Sideband'],
  Element: ['Source', 'Amount', 'Destination', 'Parameter'],
  Random: ['Amount', 'Speed', 'Destination', 'Envelope'],
  Tremolo: ['Speed', 'Pitch', 'Volume', 'Envelope'],
  Value: ['Speed', 'Amount', 'Destination', 'Parameter'],
  Crank: ['Crank', 'Amount', 'Destination', ''],
  Bender: ['Destination', 'Parameter', 'Amount', 'Bend'],
  MIDI: ['CC 1', 'CC 2', 'CC 3', 'CC 4'],
}
export const fxDefaults: Record<Fx, Quad> = {
  Delay: [32, 50, 29, 23],
  Grid: [33, 55, 61, 29],
  Nitro: [70, 20, 24, 4],
  Phone: [55, 36, 23, 66],
  Punch: [65, 50, 27, 47],
  Spring: [65, 45, 46, 25],
  CWO: [12, 35, 24, 38],
}
export const lfoDefaults: Record<Lfo, Quad> = {
  Element: [0, 27, 0, 0],
  Random: [17, 24, 0, 0],
  Tremolo: [28, 51, 65, 5],
  Value: [23, 20, 0, 0],
  Crank: [50, 44, 0, 0],
  Bender: [33, 0, 30, 50],
  MIDI: [1, 77, 0, 0],
}
export function defaultMidiRoutes(): Quad[] {
  return [[...lfoDefaults.MIDI], [2, 77, 99, 0], [3, 77, 66, 0], [4, 77, 33, 99]]
}
export function newPatch(
  engine: Engine,
  name: string = engine,
  params: Quad = [45, 45, 43, 20],
  adsr: Quad = [2, 28, 55, 26],
  effect: Fx = 'Spring',
  fxOn = false,
): Patch {
  return {
    name,
    engine,
    params,
    alt: engine === 'Sampler' ? [0, 0, 0, 80] : [40, 28, 40, 75],
    adsr,
    effect,
    fx: [...fxDefaults[effect]],
    fxOn,
    lfo: 'Tremolo',
    mod: [...lfoDefaults.Tremolo],
    modOn: false,
    shape: 0,
    glide: 0,
    play: 'Poly',
    slices: Array.from({ length: 24 }, (_, i) => ({
      start: i / 24,
      end: (i + 1) / 24,
      reverse: false,
      gain: 0.84,
      pitch: 0,
      mode: 0,
    })),
  }
}
export const patches: Record<Voice, Patch[]> = {
  synth: [
    newPatch('FM', 'Glass keys', [22, 18, 12, 5], [1, 45, 29, 31], 'Spring', true),
    newPatch('String', 'Plucked wire', [49, 60, 10, 45], [0, 51, 48, 21], 'Delay', true),
    newPatch('Cluster', 'Blue hour', [65, 50, 34, 10], [32, 36, 68, 55], 'Grid', true),
    newPatch('Pulse', 'Pocket bass', [28, 78, 48, 12], [1, 23, 47, 16], 'Punch', true),
    newPatch('Dr Wave', 'Pixel pop', [19, 62, 31, 21], [2, 20, 59, 15]),
    newPatch('Digital', 'Daylight', [28, 50, 6, 22], [3, 45, 55, 24]),
    newPatch('Phase', 'Ripple', [41, 45, 65, 12], [10, 32, 48, 38], 'Delay', true),
    newPatch('Voltage', 'Flare', [38, 28, 56, 30], [2, 42, 52, 29]),
    newPatch('D-Synth', 'Twins', [46, 62, 34, 8]),
    newPatch('DNA', 'Radio rain', [58, 23, 62, 51]),
    newPatch('Sampler', 'My sample', [0, 0, 99, 99], [0, 8, 99, 10]),
    newPatch('FM', 'Mallet', [39, 37, 56, 14], [0, 26, 3, 27], 'Delay', true),
    newPatch('Cluster', 'Octave cloud', [82, 25, 66, 70], [52, 52, 78, 75], 'Spring', true),
    newPatch('Pulse', 'Reed', [57, 36, 12, 18], [13, 21, 72, 38], 'Nitro', true),
    newPatch('String', 'Felt', [36, 42, 31, 19], [0, 47, 48, 27]),
    newPatch('FM', 'Sub', [8, 0, 0, 0], [2, 20, 78, 20]),
  ],
  drum: ['Studio kit', 'D-Box', 'Attic', 'Breaks', 'Soft room', 'Galactic', 'Click kit', 'Low end'].map(
    (n, i) =>
      newPatch(
        i === 1 || i === 5 ? 'D-Box' : 'Drum',
        n,
        [50 - i * 2, 17 + i * 7, 35 + i * 4, 7 + i * 3],
        [50, 50, 50, 32],
        i === 5 ? 'Grid' : 'Spring',
        i === 4 || i === 5,
      ),
  ),
}
export const patchFor = (kind: Voice, i: number): Patch =>
  structuredClone(patches[kind][i] ?? patches[kind][0])
export const defaultBank = (kind: Voice) => Array.from({ length: 8 }, (_, i) => patchFor(kind, i))
// D-Box is a kit of two-oscillator patches. The selected key owns both rows.
export type DrumVoice = { main: Quad; second: Quad }
export function boxPreset(index: number): DrumVoice {
  const base = [
    49, 63, 167, 222, 515, 277, 801, 112, 615, 183, 540, 884, 543, 770, 905, 525, 1077, 290, 401, 65, 73,
    82, 98, 110,
  ]
  const noisy = [2, 3, 5, 6, 8, 10, 13, 14, 15, 16].includes(index)
  const kick = index < 2
  const key = (hz: number) => Math.max(0, Math.min(99, Math.round(Math.log2(hz / 29) * 18)))
  const env = [
    52, 36, 25, 32, 13, 34, 25, 39, 11, 27, 48, 13, 37, 67, 18, 84, 23, 38, 41, 69, 63, 53, 61, 58,
  ][index]
  const main: Quad = [
    key(base[index]),
    noisy && index > 4 ? 99 : kick ? 0 : index % 2 ? 32 : 21,
    env,
    kick ? 6 : noisy ? 14 : 21,
  ]
  const second: Quad = [
    key(noisy ? 950 : base[index] * (kick ? 2.2 : 1.51)),
    noisy ? 99 : kick ? 28 : 51,
    noisy ? env + 6 : 17,
    noisy && index > 4 ? 89 : 71,
  ]
  return { main, second }
}
export function boxVoice(p: Patch, idx: number) {
  p.box ??= Array.from({ length: 24 }, (_, i) => boxPreset(i))
  return p.box[idx]
}
// The sound browser has a blue engine column and a green patch column.
// Keep referring to the flat bank index so existing sounds keep their slot.
export function presetGroups(kind: Voice, bank = patches[kind]) {
  const order =
    bank === patches[kind]
      ? kind === 'drum'
        ? drumEngines
        : engines
      : Array.from(new Set(bank.map((p) => p.engine)))
  return order
    .map((engine) => ({
      engine,
      indices: bank.flatMap((patch, i) => (patch.engine === engine ? [i] : [])),
    }))
    .filter((group) => group.indices.length)
}
export function movePreset(
  kind: Voice,
  current: number,
  encoder: number,
  delta: number,
  library = patches[kind],
) {
  const groups = presetGroups(kind, library)
  const index = Math.max(
    0,
    groups.findIndex((g) => g.indices.includes(current)),
  )
  const bank = groups[index].indices
  const bound = (i: number, n: number) => Math.max(0, Math.min(n - 1, i))
  if (encoder === 0) {
    const next = bound(index + delta, groups.length)
    return next === index ? current : groups[next].indices[0]
  }
  if (encoder === 1) return bank[bound(bank.indexOf(current) + delta, bank.length)]
  return current
}
