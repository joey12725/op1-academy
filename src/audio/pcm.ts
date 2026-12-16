import { PcmChunks } from './pcmChunks'
import { pcmHeader } from './files'
import pcmURL from './pcm.worklet.ts?worker&url'

export type AudioRecorder = { start: () => void; stop: () => Promise<Blob> }
const modules = new WeakMap<AudioContext, Promise<void>>()
export async function pcmRecorder(
  c: AudioContext,
  sources: AudioNode[],
  channels = 2,
  keepSeconds?: number,
): Promise<AudioRecorder & { readonly offset: number }> {
  if (!c.audioWorklet)
    throw new Error('Recording WAV needs AudioWorklet. Open OP1 Academy on localhost or HTTPS.')
  if (!modules.has(c))
    modules.set(
      c,
      c.audioWorklet.addModule(pcmURL).catch((error) => {
        modules.delete(c)
        throw error
      }),
    )
  await modules.get(c)
  const tap = new AudioWorkletNode(c, 'op1-pcm', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    channelCountMode: 'explicit',
    channelCount: channels,
    processorOptions: { channels },
    outputChannelCount: [1],
  })
  const chunks = new PcmChunks(c.sampleRate, channels, keepSeconds)
  let active = false,
    closed = false,
    stopping = false
  let fail: () => void
  let timer: ReturnType<typeof setTimeout>
  const dispose = () => {
    closed = true
    clearTimeout(timer)
    for (const src of sources)
      try {
        src.disconnect(tap)
      } catch {
        /* already disconnected */
      }
    tap.disconnect()
    tap.port.close()
  }
  const finish = new Promise<Blob>((resolve, reject) => {
    fail = () => {
      if (closed) return
      dispose()
      reject(new Error('Audio capture stopped unexpectedly. Check the audio device and retry.'))
    }
    tap.onprocessorerror = fail
    tap.port.onmessage = ({ data }: { data: ArrayBuffer | null }) => {
      if (closed) return
      if (data) {
        chunks.add(data)
      } else {
        dispose()
        const { size, parts } = chunks
        resolve(
          size
            ? new Blob([pcmHeader(size, channels, c.sampleRate), ...parts], { type: 'audio/wav' })
            : new Blob([]),
        )
      }
    }
  })
  // Keep an asynchronous hardware failure from becoming an unhandled rejection
  // before the UI has asked to stop. The caller still receives the rejection.
  void finish.catch(() => {})
  try {
    for (const src of sources) src.connect(tap)
    tap.connect(c.destination)
  } catch (error) {
    dispose()
    throw error
  }
  return {
    get offset() {
      return chunks.offset
    },
    start() {
      if (closed) throw new Error('This recorder has closed. Open the audio input again.')
      active = true
      tap.parameters.get('capture')!.value = 1
    },
    stop() {
      if (!active && !closed) {
        dispose()
        return Promise.resolve(new Blob([]))
      }
      if (!closed && !stopping) {
        stopping = true
        tap.parameters.get('capture')!.value = 0
        tap.port.postMessage('stop')
        timer = setTimeout(fail, 3000)
      }
      return finish
    },
  }
}
