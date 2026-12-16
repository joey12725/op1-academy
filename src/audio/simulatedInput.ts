import { localOutput } from './inputBus'
import { foleySignal } from './crate'
import { midiToHz } from '../lib/music'

// Private device ids are never passed to getUserMedia or offered as a
// speaking microphone. Each open gets an independent, stoppable loop.
export const simulatedInputs = [
  {
    id: 'sim:kitchen',
    name: 'Kitchen kit',
    detail: 'A cupboard, bottle, tin lid and paper, half a second apart. Try chopping four hits.',
  },
  {
    id: 'sim:glass',
    name: 'Glass note',
    detail: 'A resonant C4 every two seconds. Hold a key for one second to catch the attack and decay.',
  },
  {
    id: 'sim:pulse',
    name: 'Pulse · 120 BPM',
    detail: 'Four clicks with a higher first beat. Use this to check levels, timing and loop points.',
  },
] as const
export const simulatedInput = (id?: string) => simulatedInputs.find((s) => s.id === id)
type Signal = (typeof simulatedInputs)[number]

export function simulationSamples(id: Signal['id'], rate: number) {
  const out = new Float32Array(2 * rate)
  // Leave a short quiet gap across the loop point for threshold practice.
  const lead = Math.round(rate * 0.055)
  if (id === 'sim:glass') {
    const pitch = midiToHz(60) * 2 * Math.PI
    for (let i = lead; i < out.length; i++) {
      const t = (i - lead) / rate
      const phase = pitch * t
      out[i] =
        Math.min(1, t * 1500, (out.length - 1 - i) / (rate * 0.02)) *
        (0.47 * Math.sin(phase) * Math.exp(-2.5 * t) +
          0.18 * Math.sin(phase * 2.001) * Math.exp(-4 * t) +
          0.13 * Math.sin(phase * 3.016) * Math.exp(-7 * t) +
          0.09 * Math.sin(phase * 6.89) * Math.exp(-19 * t))
    }
  } else {
    for (const [beat, object] of [4, 0, 1, 2].entries()) {
      const at = lead + Math.round((rate * beat) / 2)
      if (id === 'sim:kitchen') {
        const sound = foleySignal(object, rate)
        // Keep each object's first impact. The full cupboard and paper examples
        // have several secondary impacts that would create extra drum slices.
        const end = Math.min(sound.length, Math.round(rate * [0.135, 0.39, 0.41, 0.09][beat]))
        for (let i = 0; i < end; i++)
          out[at + i] = sound[i] * Math.min(1, (end - 1 - i) / (rate * 0.03)) * 0.78
      } else {
        const pitch = beat ? 660 : 990
        for (let i = 0; i < rate * 0.09; i++) {
          const t = i / rate
          out[at + i] = 0.57 * Math.sin(2 * Math.PI * pitch * t) * Math.exp(-95 * t) * Math.min(1, 1600 * t)
        }
      }
    }
  }
  return out
}
export function signalBuffer(c: AudioContext, signal: Signal) {
  const samples = simulationSamples(signal.id, c.sampleRate)
  const buffer = c.createBuffer(1, samples.length, c.sampleRate)
  buffer.getChannelData(0).set(samples)
  return buffer
}

const live = new WeakMap<
  MediaStream,
  {
    name: string
    trigger: () => void
    close: () => void
  }
>()

export function simulateInput(c: AudioContext, signal: Signal, waitForTrigger = false) {
  const node = c.createBufferSource()
  node.buffer = signalBuffer(c, signal)
  node.loop = true
  const out = localOutput(c, node)
  let started = false
  const trigger = () => {
    if (!started) {
      started = true
      node.start()
    }
  }
  const close = () => {
    if (!live.delete(out.stream)) return
    if (started) node.stop()
    node.disconnect()
    out.disconnect()
  }
  live.set(out.stream, { name: 'Simulated · ' + signal.name, trigger, close })
  out.stream.getAudioTracks()[0].addEventListener('ended', close, { once: true })
  if (!waitForTrigger) trigger()
  return out.stream
}
export const simulationName = (s?: MediaStream) => s && live.get(s)?.name
export const triggerSimulation = (s?: MediaStream) => s && live.get(s)?.trigger()
export const stopSimulation = (s: MediaStream) => live.get(s)?.close()
