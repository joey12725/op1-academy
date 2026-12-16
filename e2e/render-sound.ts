import { renderOffline, offlineContext, usesOfflineReader } from '../src/audio/offline'
import { effect, sidebandHz } from '../src/audio/effects'
import { modulationState } from '../src/audio/modulation'
import { prepareStarter, starterSample } from '../src/audio/starter'
import { sound } from '../src/audio/sound'
import {
  boxVoice,
  effects,
  engines,
  fxDefaults,
  lfos,
  lfoDefaults,
  newPatch,
  patchFor,
  type Patch,
  type Fx,
} from '../src/instrument/patches'

const rate = 48000
function bin(data: Float32Array, frequency: number) {
  let real = 0,
    imag = 0
  for (let i = 4800; i < 24000; i++) {
    real += Math.cos((i * 2 * Math.PI * frequency) / rate) * data[i]
    imag += Math.sin((i * 2 * Math.PI * frequency) / rate) * data[i]
  }
  return Math.hypot(real, imag) / 9600
}
async function tone(name: Fx, value?: number) {
  const c = new OfflineAudioContext(2, rate, rate)
  const src = c.createOscillator()
  src.frequency.value = 1200
  const rack = effect(c, c.destination, name, value !== undefined ? [49.5, 6, 0, value] : fxDefaults[name])
  const level = c.createGain()
  level.gain.value = 0.2
  src.connect(level)
  level.connect(rack.input)
  src.start()
  src.stop(0.6)
  const data = (await renderOffline(c)).getChannelData(0)
  const delta = sidebandHz(0.5)
  rack.dispose()
  return {
    name,
    tone: bin(data, 1200),
    up: bin(data, 1200 + delta),
    down: bin(data, 1200 - delta),
    finite: data.every(Number.isFinite),
    tail: Math.max(...data.slice(35000)),
  }
}
async function play(patch: Patch, note = 60) {
  const ctx = new OfflineAudioContext(1, rate / 2, rate)
  const mod = modulationState()
  const buf = ctx.createBuffer(1, rate / 3, rate)
  const signal = buf.getChannelData(0)
  for (let i = 0; i < signal.length; i++) signal[i] = 0.65 * Math.sin(i * 0.063)
  const synth = sound(ctx, ctx.destination, patch, note, 0.7, 0, buf, undefined, mod)
  synth.stop(0.36)
  const suspend = ctx.suspend(0.08).then(async () => {
    mod.cc[1] = 0.8
    patch.params[0] = 56
    patch.mod[3] = 75
    synth.update(patch)
    await ctx.resume()
  })
  const samples = (await renderOffline(ctx)).getChannelData(0)
  await suspend
  return {
    name: patch.engine + ' ' + note + ' ' + (patch.modOn ? patch.lfo : ''),
    level: Math.max(...samples),
    finite: samples.every(Number.isFinite),
  }
}

import { pocketRoute } from '../src/audio/sync'
async function syncProbe() {
  const c = new OfflineAudioContext(4, 24000, 24000)
  const out = c.createChannelMerger(4)
  out.connect(c.destination)
  const split = c.createChannelSplitter(2)
  split.connect(out, 0, 0)
  split.connect(out, 1, 1)
  const master = c.createGain()
  master.connect(split)
  // Additional output pair stands in for the recorder on the original master.
  const before = c.createChannelSplitter(2)
  master.connect(before)
  before.connect(out, 0, 2)
  before.connect(out, 1, 3)
  const stereo = c.createChannelMerger(2)
  stereo.connect(master)
  for (let i = 0; i < 2; i++) {
    const source = c.createConstantSource()
    source.offset.value = (i + 1) * 0.1
    source.connect(stereo, 0, i)
    source.start(0)
  }
  const route = pocketRoute(c, master, split)
  for (let tick = 0; tick < 4; tick++) route.tick(tick / 4)
  const clip = await renderOffline(c)
  const left = clip.getChannelData(0)
  const edges = left.reduce((cnt, v, i) => cnt + Number(v > 0.1 && (!i || left[i - 1] <= 0.1)), 0)
  route.close()
  return { edges, channels: [0, 1, 2, 3].map((n) => clip.getChannelData(n)[5000]) }
}
export async function renderProbes() {
  const voices = []
  for (let i = 0; i < engines.length; i++) voices.push(await play(patchFor('synth', i)))
  for (const kit of ['Drum', 'D-Box'] as const) {
    for (let i = 53; i <= 76; i++)
      voices.push(await play(newPatch(kit, kit, undefined, [98, 98, 98, 9]), i))
  }
  for (const lfo of lfos) {
    const p = patchFor('synth', 0)
    p.lfo = lfo
    p.modOn = true
    p.mod = [...lfoDefaults[lfo]]
    if (lfo === 'MIDI')
      p.extraCC = [
        [5, 32, 99, 40],
        [6, 56, 0, 90],
        [7, 42, 33, 0],
      ]
    voices.push(await play(p))
  }
  const rack = []
  for (const name of effects) rack.push(await tone(name))
  return {
    drums: await drumProbe(),
    overlap: await legatoProbe(),
    routing: await destinationProbe(),
    timbre: await sweepProbes(),
    sync: await syncProbe(),
    voices,
    rack,
    upper: await tone('CWO', 99),
    lower: await tone('CWO', 0),
  }
}
/** Compare dry responses with the *same* pseudo-random excitation. A
 * new noise buffer per render must not look like a working control. */
async function dry(p: Patch) {
  const c = new OfflineAudioContext(1, rate, rate)
  const random = Math.random
  let seed = 4
  try {
    Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    sound(c, c.destination, p, p.engine === 'D-Box' ? 53 : 60, 0.8, 0).stop(0.93)
  } finally {
    Math.random = random
  }
  return (await renderOffline(c)).getChannelData(0)
}
const power = (d: Float32Array) => Math.sqrt(d.reduce((a, b) => a + b * b, 0) / d.length)
export async function fmProbes() {
  const base = await dry(newPatch('FM', 'Base only', [0, 0, 0, 0], [1, 4, 98, 7]))
  const c4 = 261.625565
  const frames = []
  for (let i = 0; i < 9; i++) {
    const voice = newPatch('FM', 'Rack', [68, 71, 12 * i, 20], [1, 4, 98, 7])
    frames.push(await dry(voice))
  }
  let closest = 1
  for (const [i, frame] of frames.entries())
    for (const other of frames.slice(i + 1))
      closest = Math.min(closest, power(frame.map((sample, n) => sample - other[n])))
  return {
    fundamental: bin(base, c4),
    second: bin(base, c4 * 2),
    closest,
    levels: frames.map(power),
    finite: frames.every((frame) => frame.every(Number.isFinite)),
  }
}
export async function dualProbes() {
  const results = []
  for (const engine of ['D-Synth', 'D-Box'] as const) {
    const render = (i: number, v: number) => {
      const p = newPatch(
        engine,
        'Listen',
        [40, 22, 32, 51],
        engine === 'D-Box' ? [50, 50, 50, 50] : [1, 10, 94, 18],
      )
      const pair = engine === 'D-Box' ? boxVoice(p, 0) : { main: p.params, second: p.alt }
      ;(i < 4 ? pair.main : pair.second)[i % 4] = v
      return dry(p)
    }
    for (let i = 0; i < 8; i++) {
      const a = await render(i, 0),
        b = await render(i, 99)
      const peak = (f: Float32Array) => f.reduce((val, s) => Math.max(val, Math.abs(s)), 0)
      results.push({
        engine,
        dial: i + 1,
        change: power(a.map((s, j) => s - b[j])),
        peak: Math.max(peak(a), peak(b)),
      })
    }
  }
  return results
}
export async function dnaProbe() {
  const voice = (green: number, white: number) =>
    dry(newPatch('DNA', 'Codes', [60, green, white, 0], [1, 10, 85, 18]))
  const a = await voice(23, 62)
  const difference = (other: Float32Array) => power(a.map((s, i) => s - other[i]))
  return {
    repeated: difference(await voice(23, 62)),
    near: difference(await voice(24, 62)),
    modifier: difference(await voice(23, 10)),
  }
}
async function sweepProbes() {
  const sweeps = []
  for (const name of [...engines, 'D-Box' as const]) {
    if (name === 'Sampler') continue
    const patch = () =>
      name === 'D-Box'
        ? newPatch(name, 'Kick', undefined, [98, 98, 98, 9])
        : patchFor('synth', engines.indexOf(name))
    for (let i = 0; i < 4; i++) {
      const render = async (value: number) => {
        const p = patch()
        const controls = name === 'D-Box' ? boxVoice(p, 0).main : p.params
        controls[i] = value
        return dry(p)
      }
      const left = await render(0),
        right = await render(99)
      sweeps.push({ name, index: i, change: power(left.map((sample, n) => sample - right[n])) })
    }
  }
  const wire = async (green: number, white: number, orange: number) =>
    dry(newPatch('String', 'Test', [60, green, white, orange], [0, 10, 99, 24]))
  const full = await wire(85, 0, 0),
    short = await wire(0, 0, 0)
  const cents = await wire(85, 99, 0),
    edgy = await wire(85, 0, 65)
  const c4 = 261.625565
  return {
    sweeps,
    pitch: bin(full, c4),
    flat: bin(full, c4 - 10),
    sharp: bin(full, c4 + 10),
    lowSplit: bin(cents, c4 * 2 ** (-12 / 1200)),
    highSplit: bin(cents, c4 * 2 ** (12 / 1200)),
    short: power(short.slice(25000, 33000)),
    tail: power(full.slice(25000, 33000)),
    change: power(full.slice(0, 1920).map((v, i) => v - edgy[i])),
  }
}
async function destinationProbe() {
  const c = new OfflineAudioContext(2, rate, rate)
  const merger = c.createChannelMerger(2)
  merger.connect(c.destination)
  // Split a sustained middle C across two independent voices. Only the
  // right-hand voice gets the blue-filter route from the virtual tilt.
  const p = newPatch('Pulse', 'held', [14, 64, 21, 12], [0, 0, 99, 10])
  const input = modulationState()
  p.lfo = 'Element'
  p.mod = [0, 98, 0, 0]
  const clean = structuredClone(p)
  const voices = [clean, p].map((patch, i) => {
    const dest = c.createGain()
    dest.connect(merger, 0, i)
    return sound(c, dest, patch, 60, 0.8, 0, undefined, undefined, input)
  })
  const suspend = [0.15, 0.6].map((t, i) =>
    c.suspend(t).then(async () => {
      input.tilt = 0.9
      p.modOn = i === 0
      voices[1].update(p)
      await c.resume()
    }),
  )
  const b = await renderOffline(c)
  await Promise.all(suspend)
  const x = b.getChannelData(0),
    y = b.getChannelData(1)
  const difference = (start: number, stop: number) => {
    let sum = 0
    for (let i = Math.floor(rate * start); i < rate * stop; i++) sum += (x[i] - y[i]) ** 2
    return Math.sqrt(sum / (rate * (stop - start)))
  }
  return { initial: difference(0.03, 0.13), active: difference(0.3, 0.55), bypass: difference(0.84, 0.98) }
}
async function legatoProbe() {
  const context = new OfflineAudioContext(1, rate * 2, rate)
  const patch = patchFor('synth', 0)
  patch.engine = 'FM'
  patch.params = [0, 0, 0, 0]
  patch.adsr = [0, 0, 99, 5]
  patch.play = 'Legato'
  patch.modOn = false
  const voice = sound(context, context.destination, patch, 60, 0.8, 0)
  voice.slide(700, 0.52, 0.04)
  voice.slide(0, 1.1, 0.04)
  voice.stop(1.65)
  const data = (await renderOffline(context)).getChannelData(0)
  const ratio = (start: number, f: number, other: number) => {
    const window = data.subarray(Math.floor(start * rate))
    return bin(window, f) / Math.max(1e-6, bin(window, other))
  }
  const unison = await dry({ ...patch, play: 'Unison' })
  const poly = await dry({ ...patch, play: 'Poly' })
  return {
    first: ratio(0, 261.63, 392),
    fifth: ratio(0.55, 392, 261.63),
    returned: ratio(1.1, 261.63, 392),
    quiet: power(data.subarray(1.8 * rate)),
    unison: power(unison),
    difference: power(poly.map((n, i) => n - unison[i])),
  }
}
async function drumProbe() {
  async function measure(values: Patch['adsr']) {
    const ctx = new OfflineAudioContext(1, rate / 4, rate)
    const p = patchFor('drum', 0)
    p.adsr = values
    p.slices[0] = { start: 0, end: 1, gain: 0.5, mode: 2, pitch: 0, reverse: false }
    const b = ctx.createBuffer(1, rate / 10, rate)
    const signal = b.getChannelData(0)
    for (let i = 0; i < signal.length; i++) signal[i] = 0.4 * Math.sin((2 * Math.PI * 1000 * i) / rate)
    const s = sound(ctx, ctx.destination, p, 53, 0.8, 0, b)
    s.stop(0.17)
    const wave = (await renderOffline(ctx)).getChannelData(0)
    return [7, 21, 44, 125, 195].map((at) => power(wave.subarray((at - 1) * 48, (at + 1) * 48)))
  }
  return {
    neutral: await measure([50, 50, 50, 0]),
    quieter: await measure([50, 0, 50, 0]),
    punch: await measure([99, 50, 50, 0]),
    long: await measure([99, 50, 50, 99]),
    cut: await measure([50, 50, 0, 0]),
  }
}
export async function kitProbes() {
  const kits: [boolean, number, number, number][] = []
  for (const i of [0, 2, 3, 4, 6, 7]) {
    const p = patchFor('drum', i)
    const [a, b] = await Promise.all([prepareStarter(p), prepareStarter(p)])
    const data = a!.getChannelData(0)
    const levels = p.slices.map((s) =>
      power(data.subarray(Math.round(data.length * s.start), Math.round(data.length * s.end))),
    )
    kits.push([a === b && b === starterSample(p), a!.duration, Math.min(...levels), Math.max(...levels)])
  }
  const sampler = patchFor('synth', 10)
  const spring = await prepareStarter(sampler)
  const offsets = []
  let reader = false
  for (const reverse of [false, true]) {
    const c = await offlineContext(1, rate, rate)
    reader = usesOfflineReader(c)
    const buf = c.createBuffer(1, rate, rate)
    const d = buf.getChannelData(0)
    // A single-sample click at 2x can fall entirely between read positions,
    // especially after reversal flips an even frame index to an odd one.
    const center = Math.round(0.27 * rate)
    for (let i = -4; i <= 4; i++) d[center + i] = 0.8 * Math.cos((i * Math.PI) / 8) ** 2
    const p = patchFor('drum', 0)
    Object.assign(p.slices[0], { start: 0.15, end: 0.85, mode: 2, reverse, pitch: 12 })
    const s = sound(c, c.destination, p, 53, 1, 0, buf)
    const out = (await renderOffline(c)).getChannelData(0)
    let last = -1
    for (let i = 0; i < out.length; i++)
      if (Math.abs(out[i]) > 0.03 && i - last > 0.01 * rate) {
        offsets.push(Math.abs(s.position!(i / rate)! - 0.27))
        last = i
      }
  }
  return { kits, offsets, reader, spring: spring!.duration }
}
