import { effect, sidebandHz } from '../src/audio/effects'
import { modulationState } from '../src/audio/modulation'
import { sound } from '../src/audio/sound'
import {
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
  const data = (await c.startRendering()).getChannelData(0)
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
  const samples = (await ctx.startRendering()).getChannelData(0)
  await suspend
  return {
    name: patch.engine + ' ' + note + ' ' + (patch.modOn ? patch.lfo : ''),
    level: Math.max(...samples),
    finite: samples.every(Number.isFinite),
  }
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
  return { voices, rack, upper: await tone('CWO', 99), lower: await tone('CWO', 0) }
}
