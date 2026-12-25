import { sound, seedNoise, gain } from '../src/audio/sound'
import { effect } from '../src/audio/effects'
import { MasterBus } from '../src/audio/master'
import { beat, length, notes, racks, type Stem } from './song'

const rate = 48000
const frames = Math.ceil(length * rate)
// Voices cost time for as long as their context runs, so print the dry part in
// short overlapping pieces. The insert effect then sees one continuous take.
async function dry(name: Stem) {
  const out = [new Float32Array(frames), new Float32Array(frames)]
  const own = notes.filter((n) => n.stem === name)
  const step = 8
  for (let from = 0; from * beat < length; from += step) {
    const list = own.filter((n) => n.beat >= from && n.beat < from + step)
    if (!list.length) continue
    const end = Math.max(...list.map((n) => (n.beat + n.length) * beat)) + (name === 'drums' ? 2.6 : 2.2)
    const start = Math.round(from * beat * rate)
    const c = new OfflineAudioContext(2, Math.ceil(end * rate) - start, rate)
    seedNoise(c, 7 + from)
    for (const n of list) {
      const at = n.beat * beat - start / rate
      sound(c, c.destination, n.patch, n.note + 12 * n.octave, n.velocity, Math.max(0, at)).stop(
        at + n.length * beat,
      )
    }
    const b = await c.startRendering()
    for (let ch = 0; ch < 2; ch++) {
      const data = b.getChannelData(ch)
      for (let i = 0; i < data.length && start + i < frames; i++) out[ch][start + i] += data[i]
    }
  }
  return out
}
export async function stem(name: Stem) {
  const data = await dry(name)
  const c = new OfflineAudioContext(2, frames, rate)
  const take = c.createBuffer(2, frames, rate)
  data.forEach((d, ch) => take.getChannelData(ch).set(d))
  const rack = racks[name]
  const fader = gain(c, c.destination, rack.level)
  // Make room for the kick on the parts that share its register.
  if (rack.duck)
    for (const k of notes.filter((n) => n.stem === 'drums' && n.note === 53)) {
      const t = k.beat * beat
      fader.gain.setTargetAtTime(rack.level * (1 - rack.duck), t, 0.006)
      fader.gain.setTargetAtTime(rack.level, t + 0.07, 0.075)
    }
  const source = c.createBufferSource()
  source.buffer = take
  source.connect(rack.fx ? effect(c, fader, rack.fx, rack.values!).input : fader)
  source.start()
  return c.startRendering()
}
export async function master(stems: AudioBuffer[]) {
  const c = new OfflineAudioContext(2, frames, rate)
  const bus = new MasterBus(c, [56, 56, 20, 26])
  await bus.ready
  bus.output.connect(c.destination)
  for (const b of stems) {
    const s = c.createBufferSource()
    s.buffer = b
    s.connect(bus.input)
    s.start()
  }
  return c.startRendering()
}
const pack = (b: AudioBuffer) => {
  const out = new Float32Array(b.length * 2)
  const [l, r] = [b.getChannelData(0), b.getChannelData(1)]
  for (let i = 0; i < b.length; i++) {
    out[2 * i] = l[i]
    out[2 * i + 1] = r[i]
  }
  return out
}
const post = (name: string, data: Float32Array) =>
  fetch('/film/save?name=' + name, { method: 'POST', body: data.buffer as ArrayBuffer })
Object.assign(window, {
  renderStem: async (name: Stem) => {
    await post(name + '.f32', pack(await stem(name)))
  },
  renderMaster: async (names: Stem[]) => {
    const c = new OfflineAudioContext(2, 1, rate)
    const stems = await Promise.all(
      names.map(async (n) => {
        const data = new Float32Array(await (await fetch('/film/read?name=' + n + '.f32')).arrayBuffer())
        const b = c.createBuffer(2, data.length / 2, rate)
        for (let ch = 0; ch < 2; ch++) {
          const to = b.getChannelData(ch)
          for (let i = 0; i < to.length; i++) to[i] = data[2 * i + ch]
        }
        return b
      }),
    )
    await post('mix.f32', pack(await master(stems)))
  },
  stems: Object.keys(racks),
  ready: true,
})
