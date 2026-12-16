import { inputBus, disconnectInput } from './inputBus'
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
  const input = inputBus(c, stream)
  const node = new AudioWorkletNode(c, 'op1-sampler', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    channelCount: 1,
    channelCountMode: 'explicit',
    outputChannelCount: [1],
    processorOptions: { limit },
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
    disconnectInput(input, node)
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
  // Start and release on the audio clock. Under load a port message can
  // arrive after the sound that the key press was supposed to capture.
  const gate = node.parameters.get('capture')!
  const set = (gain: number, threshold: number) => {
    node.parameters.get('gain')!.value = gain
    node.parameters.get('threshold')!.value = threshold
  }
  return {
    start: (gain: number, threshold: number) => {
      timeout()
      set(gain, threshold)
      gate.value = 1
    },
    set,
    stop: () => {
      gate.value = 0
      node.port.postMessage({ end: true })
    },
    cancel,
  }
}
