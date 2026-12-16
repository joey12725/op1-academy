import { clamp } from '../lib/music'
import { engines, drumEngines, effects, lfos, playModes, newPatch, type Patch, type Quad } from './patches'

// Only the pinned original OS 246 factory database is accepted by the worker.
// Do not spread a file object into app state. Normalize its fixed-point
// controls into Academy's dial ranges. DSP curves remain approximations.
type Source = {
  name: string
  type: string
  octave: number
  knobs: number[]
  adsr: number[]
  fx_type: string
  fx_params: number[]
  fx_active: boolean
  lfo_type: string
  lfo_params: number[]
  lfo_active: boolean
  dyna_env: number[]
  dbox_data: number[][]
  start: number[]
  end: number[]
  pitch: number[]
  volume: number[]
  playmode: number[]
  reverse: number[]
  base_freq: number
}
export type SampleData = { mono: Float32Array; rate: 44100 }
export type FactorySound = { patch: Patch; sample?: SampleData }
export const factoryPrefix = 'factory246:'
export const factoryLabel = (name: string) => /^[a-z0-9 -]{1,13}$/.test(name)
const simple = (name: string) => name.toLowerCase().replace(/[ -]/g, '')
const all = [...engines, ...drumEngines]
function scaled(value: number, span = 32767) {
  if (!Number.isFinite(value)) throw Error('Missing sound control.')
  return Math.round(clamp(span < 0 ? 0.5 + (0.5 * value) / -span : value / span) * 99)
}
function row(raw: number[], scale: Partial<Quad> = [], start = 0): Quad {
  return [0, 1, 2, 3].map((i) => scaled(raw[start + i], scale[i])) as Quad
}
const mainScale: Partial<Record<Patch['engine'], Partial<Quad>>> = {
  Cluster: [32767, 32767, 32767, 2048],
  Digital: [32767, 32767, -32767],
  DNA: [-32767, 16384],
  'Dr Wave': [32767, 16384, 16384],
  FM: [32767, 32767, 18432],
  Pulse: [32767, 16384, 16384, -16384],
  String: [16384, 32767, 16384, 16448],
}
const effectScale: Partial<Record<Patch['effect'], Partial<Quad>>> = {
  Delay: [16384, 32767, 16384],
  Nitro: [16384, -32767, 32767, 16448],
  Grid: [16384, 16384],
  Spring: [16448, 16448, 16384],
  Punch: [16384],
}
const modScale: Partial<Record<Patch['lfo'], Partial<Quad>>> = {
  Value: [16384, -32767, 12288, 16384],
  Tremolo: [32767, -32767, -32767],
  Random: [32767, 32767, 12288],
  Element: [8192, -32767, 8192, 16384],
  Bender: [16384, 8192, -32767, -16384],
  Crank: [16384, 32767, 8192, 16384],
}
function sampleData(bytes: Uint8Array, seconds: number): SampleData {
  if (!bytes.length || bytes.length % 2 || bytes.length > 88200 * seconds)
    throw Error('Unexpected factory audio size.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  const mono = new Float32Array(bytes.length / 2)
  for (let i = 0; i < mono.length; i++) mono[i] = view.getInt16(i * 2, true) / 32768
  return { mono, rate: 44100 }
}
export function factoryPatch(data: unknown, files: Map<string, Uint8Array>): FactorySound {
  const x = data as Source
  const engine = all.find((e) => simple(e) === x.type)
  const effect = effects.find((e) => simple(e) === x.fx_type)
  const lfo = lfos.find((e) => simple(e) === (x.lfo_type === 'bend' ? 'bender' : x.lfo_type))
  if (!engine || !effect || !lfo || !factoryLabel(x.name)) throw Error('Unknown factory preset.')
  const p = newPatch(engine, x.name)
  p.factoryName = x.name
  p.presetOctave = clamp(x.octave, -4, 4)
  p.effect = effect
  p.fxOn = !!x.fx_active
  p.fx = row(x.fx_params, effectScale[effect])
  p.lfo = lfo
  p.modOn = !!x.lfo_active
  p.mod = row(x.lfo_params, modScale[lfo])
  const drum = engine === 'Drum' || engine === 'D-Box'
  if (drum) {
    const env = x.dyna_env
    p.adsr = [scaled(env[0], -32767), scaled(env[1], 16384), scaled(env[2], -32767), scaled(env[3])]
  } else {
    p.adsr = row(x.adsr, [16384, 16384, 32767, 16384])
    p.play = playModes[clamp(Math.floor(x.adsr[4] / 4096), 0, 3)]
    p.glide = scaled(x.adsr[5], 16384)
    p.params = row(x.knobs, mainScale[engine])
    if (engine === 'D-Synth') p.alt = row(x.knobs, [], 4)
  }
  if (engine === 'D-Box') {
    if (x.dbox_data.length !== 24) throw Error('Incomplete drum synth.')
    p.box = x.dbox_data.map((n) => ({ main: row(n, [-32767]), second: row(n, [], 4) }))
    p.params = [...p.box[0].main]
    p.alt = [...p.box[0].second]
  }
  if (engine !== 'Drum' && engine !== 'Sampler') return { patch: p }
  const raw = files.get('content/audio/factory_' + (drum ? 'drum' : 'synth') + '/' + x.name + '.raw')
  if (!raw) throw Error('Missing factory recording.')
  const sample = sampleData(raw, drum ? 12 : 6)
  p.source = factoryPrefix + x.name
  const frames = sample.mono.length
  if (drum) {
    // OS drum points address the full twelve-second recording space even
    // when the included PCM buffer is much shorter.
    const pos = (n: number) => Math.round((n / 2147483646) * 529200)
    p.slices = p.slices.map((_, i) => {
      const start = clamp(pos(x.start[i]), 0, frames - 1)
      const end = clamp(pos(x.end[i]) + 1, start + 1, frames)
      return {
        start: start / frames,
        end: end / frames,
        reverse: x.reverse[i] > 8192,
        mode: clamp(Math.round((x.playmode[i] - 8192) / 1024), 0, 2),
        pitch: clamp(x.pitch[i] / 776, -24, 24),
        gain: clamp(x.volume[i] / 8192, 0, 2),
      }
    })
  } else {
    p.sampleRoot = 69 + 12 * Math.log2(x.base_freq / 440)
    if (!Number.isFinite(p.sampleRoot)) throw Error('Unknown sample pitch.')
    p.sampleWindow = x.knobs.slice(0, 4).map((v) => clamp(((v / 32767) * 264600) / frames)) as Quad
    p.params = p.sampleWindow.map((n) => Math.round(n * 99)) as Quad
    p.alt = [0, 0, 0, 80]
  }
  return { patch: p, sample }
}
