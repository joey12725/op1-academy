import { create } from 'zustand'
import { localOutput } from './inputBus'
import { simulationSamples, simulatedInput } from './simulatedInput'
import { mediaStore, read, write } from '../lib/storage'
import { decode, wave } from './files'
import { pcmRecorder } from './pcm'

export const lineLimit = 600
export type LoopData = { mono: Float32Array; rate: number }
type LineClip = { name: string; audio: Blob; duration: number }
type LineChoice = 'sim:kitchen' | 'sim:glass' | 'local'
type State = { choice: LineChoice; clip?: { name: string; duration: number }; revision: number }
const key = 'line-input.1'
const saved = read<Partial<State>>(key, {})
const initialClip = typeof saved.clip?.name === 'string' && saved.clip.duration > 0 ? saved.clip : undefined
export const useAux = create<State>(() => ({
  choice:
    saved.choice === 'local' && initialClip
      ? 'local'
      : saved.choice === 'sim:glass'
        ? 'sim:glass'
        : 'sim:kitchen',
  clip: initialClip,
  revision: 0,
}))
let buffer: { source: LoopData; revision: number } | undefined
export function lineName({ choice, clip }: State = useAux.getState()) {
  return choice === 'local' ? (clip?.name ?? 'Local loop') : simulatedInput(choice)!.name
}
function update(choice: LineChoice, clip?: State['clip'], data?: LoopData) {
  const revision = useAux.getState().revision + 1
  buffer = data ? { source: data, revision } : undefined
  useAux.setState({ choice, clip, revision })
  return write(key, { choice, clip })
}
export function chooseLine(choice: LineChoice) {
  const current = useAux.getState()
  if (choice === 'local' && !current.clip) throw Error('Load an audio file or capture tab audio first.')
  return update(choice, current.clip)
}
export async function forgetLoop() {
  const { choice } = useAux.getState()
  await mediaStore(key, null)
  return update(choice === 'local' ? 'sim:kitchen' : choice)
}
export function loopSlice(data: LoopData, range?: { start: number; end: number }) {
  const { mono, rate } = data
  if (!Number.isFinite(rate) || rate < 8000 || rate > 192000)
    throw Error('Choose a file with a standard audio sample rate.')
  const first = range ? Math.max(0, Math.round(range.start * rate)) : 0
  const last = range ? Math.min(mono.length, Math.round(range.end * rate)) : mono.length
  const samples = mono.subarray(first, last)
  if (samples.length > lineLimit * rate) throw Error('Pick up to ten minutes for the input loop.')
  if (samples.length < rate * 0.1 || !samples.some((x) => Math.abs(x) > 0.00005))
    throw Error('This selection is silent or too short. Play the source and try again.')
  return { mono: samples.slice(), rate }
}
export async function saveLoop(label: string, data: LoopData, range?: { start: number; end: number }) {
  const clip = loopSlice(data, range)
  const name = label.trim().slice(0, 72) || 'Local loop'
  const duration = clip.mono.length / clip.rate
  await mediaStore<LineClip>(key, { name, duration, audio: wave([clip.mono], clip.rate) })
  return update('local', { name, duration }, clip)
}
export async function lineData(c: AudioContext): Promise<LoopData> {
  const { choice, revision } = useAux.getState()
  if (buffer && buffer.revision === revision) return buffer.source
  let source: LoopData
  if (choice === 'local') {
    const clip = await mediaStore<LineClip>(key)
    if (!clip?.audio) throw Error('Load the line loop again in Settings → Sampler.')
    source = await decode(c, clip.audio)
  } else source = { mono: simulationSamples(choice, c.sampleRate), rate: c.sampleRate }
  if (useAux.getState().revision !== revision) throw Error('Line input changed. Try again.')
  buffer = { source, revision }
  return source
}
// The monitor and the key gate read the same continuously running signal.
// Arming, recording and moving the threshold never rewind the loop.
export async function openLine(c: AudioContext) {
  const { mono, rate } = await lineData(c)
  const node = c.createBufferSource()
  const sound = c.createBuffer(1, mono.length, rate)
  sound.getChannelData(0).set(mono)
  node.buffer = sound
  node.loop = true
  const out = localOutput(c, node)
  node.start()
  return {
    stream: out.stream,
    stop() {
      node.stop()
      node.disconnect()
      out.disconnect()
      out.stream.getTracks().forEach((t) => t.stop())
    },
  }
}

export async function recordTabLoop(c: AudioContext, stream: MediaStream) {
  // The browser requires a video track to grant tab sound. No image is read or stored.
  const input = c.createMediaStreamSource(stream)
  const tap = await pcmRecorder(c, [input], 1, lineLimit)
  tap.start()
  const start = c.currentTime
  return {
    get elapsed() {
      return c.currentTime - start
    },
    async stop() {
      try {
        return await tap.stop()
      } finally {
        stream.getTracks().forEach((t) => t.stop())
        input.disconnect()
      }
    },
  }
}
