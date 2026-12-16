import { wave } from './files'
import source from './sampling.worklet.ts?worker&url'

const loaded = new WeakMap<AudioContext, Promise<void>>()
export type SampleProgress = { peak: number; seconds: number; started: boolean }
export async function sampleInput(
  c: AudioContext,
  stream: MediaStream,
  limit: number,
  meter: (p: SampleProgress) => void,
  finish: (b: Blob | Error) => void,
) {
  if (!c.audioWorklet)
    throw Error('Recording a sample needs localhost or HTTPS. You can load an audio file instead.')
  if (!loaded.has(c))
    loaded.set(
      c,
      c.audioWorklet.addModule(source).catch((e) => {
        loaded.delete(c)
        throw e
      }),
    )
  await loaded.get(c)
  const input = c.createMediaStreamSource(stream)
  const node = new AudioWorkletNode(c, 'op1-sampler', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
  })
  // Silent output keeps the processor running without echoing a microphone.
  input.connect(node)
  node.connect(c.destination)
  let closed = false
  const cancel = () => {
    if (closed) return
    closed = true
    clearTimeout(timer)
    node.port.close()
    input.disconnect()
    node.disconnect()
  }
  const done = (audio: Blob | Error) => {
    if (closed) return
    cancel()
    finish(audio)
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = () =>
    (timer = setTimeout(
      () => done(new Error('No input arrived. Try a different input or a lower threshold.')),
      (limit + 12) * 1000,
    ))
  node.onprocessorerror = () =>
    done(new Error('Sample capture stopped. Choose a different source and try again.'))
  node.port.onmessage = ({ data }) => {
    if (closed) return
    if (data.pcm)
      done(
        data.pcm.length
          ? wave([data.pcm], c.sampleRate)
          : new Error('No sound crossed the threshold. Turn white down or make a louder sound.'),
      )
    else meter(data)
  }
  return {
    start: (gain: number, threshold: number) => {
      timeout()
      node.port.postMessage({ start: limit, controls: [gain, threshold] })
    },
    set: (gain: number, threshold: number) => node.port.postMessage({ controls: [gain, threshold] }),
    stop: () => node.port.postMessage({ end: true }),
    cancel,
  }
}
