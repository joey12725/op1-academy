import { clamp } from '../lib/music'
import type { Patch } from '../instrument/patches'

import { lfoHz, modulationAmounts, modulationState, modulationValue, shapeValue } from './targets'
export {
  destinations,
  elementSources,
  shapeNames,
  lfoHz,
  modulationAmounts,
  modulationState,
} from './targets'

const lfoBuffers = new WeakMap<BaseAudioContext, AudioBuffer[]>()
function waveform(c: BaseAudioContext, index: number) {
  const buffers = lfoBuffers.get(c) ?? []
  if (buffers[index]) return buffers[index]
  const length = 2048
  const buf = c.createBuffer(1, length, c.sampleRate)
  const data = buf.getChannelData(0)
  let value = 0
  for (let i = 0; i < length; i++) {
    const f = i / length
    if (index === 5 && i % 32 === 0) value = Math.random() * 2 - 1
    data[i] = index === 5 ? value : shapeValue(index, f)
  }
  buffers[index] = buf
  lfoBuffers.set(c, buffers)
  return buf
}
type VoiceTargets = {
  out: GainNode
  at: number
  velocity: number
  detunes: { param: AudioParam }[]
  sources: AudioScheduledSourceNode[]
}

/** Per-voice modulation. The destinations are the simulator's audible
 * equivalents. We do not assume a proprietary engine's internal routing. */
export function modulateVoice(
  c: BaseAudioContext,
  patch: Patch,
  ctrl: ReturnType<typeof modulationState>,
  voice: VoiceTargets,
) {
  const { at, out, sources, detunes, velocity } = voice
  const type = patch.lfo
  const level = out.gain.value
  const routes = [patch.mod, ...(type === 'MIDI' ? (patch.extraCC ?? []) : [])]
  const startElement = Math.round(patch.mod[0] / 33)
  const updates: Array<(v: Patch) => void> = []
  let init = true
  const smooth = (p: AudioParam, v: number) => {
    if (init) p.setValueAtTime(v, at)
    else p.setTargetAtTime(v, Math.max(c.currentTime, at), 0.015)
  }
  routes.forEach((_, index) => {
    const depth = c.createGain()
    const matrix = Array.from({ length: 2 }, () => {
      const edge = c.createGain()
      edge.gain.value = 0
      depth.connect(edge)
      return edge
    })
    for (const { param } of detunes) matrix[0].connect(param)
    matrix[1].connect(out.gain)
    const row = (p: Patch) => (index === 0 ? p.mod : p.extraCC?.[index - 1])
    updates.push((p) => {
      const mod = row(p)
      const levels = p.lfo === type && mod ? modulationAmounts(p, mod) : [0, 0, 0, 0]
      smooth(matrix[0].gain, levels[0])
      smooth(matrix[1].gain, levels[1] * level)
    })
    if (type === 'Element' || type === 'MIDI' || type === 'Crank' || type === 'Bender') {
      const src = c.createConstantSource()
      if (type === 'Element' && startElement === 2) {
        src.offset.setValueAtTime(0, at)
        src.offset.linearRampToValueAtTime(1, at + 0.005 + (patch.adsr[0] / 99) ** 2 * 1.5)
        src.offset.setTargetAtTime(
          patch.adsr[2] / 99,
          at + 0.006 + (patch.adsr[0] / 99) ** 2 * 1.5,
          0.03 + (patch.adsr[1] / 99) ** 2,
        )
      } else {
        updates.push((p) => {
          if (type !== p.lfo) return
          const values = row(p)
          if (!values) return
          const value = modulationValue(p, values, ctrl, c.currentTime, at, velocity)
          smooth(src.offset, value)
        })
      }
      src.connect(depth)
      src.start(at)
      sources.push(src)
    } else {
      const osc = c.createBufferSource()
      osc.buffer = waveform(c, type === 'Random' ? 5 : clamp(patch.shape, 0, 4))
      osc.loop = true
      updates.push((p) =>
        smooth(
          osc.playbackRate,
          (lfoHz(p, ctrl.tempo) * 2048 * ctrl.rate) / c.sampleRate / (type === 'Random' ? 64 : 1),
        ),
      )
      if (type === 'Tremolo' || type === 'Random') {
        const envelope = patch.mod[3]
        if (envelope < 50) {
          depth.gain.setValueAtTime(0, at)
          depth.gain.linearRampToValueAtTime(1, at + 0.001 + (envelope / 50) ** 2 * 2)
        } else {
          depth.gain.setValueAtTime(1, at)
          depth.gain.setTargetAtTime(0, at + 0.012, 0.03 + ((99 - envelope) / 49) ** 2 * 2)
        }
      }
      const period = (type === 'Random' ? 64 : 1) / lfoHz(patch, ctrl.tempo)
      const offset =
        type === 'Random' ? Math.random() : patch.freeLfo ? (ctrl.timeline(at) / period) % 1 : 0
      osc.connect(depth)
      osc.start(at, osc.buffer.duration * offset)
      sources.push(osc)
    }
  })
  const update = (p: Patch) => updates.forEach((fn) => fn(p))
  update(patch)
  init = false
  return update
}
