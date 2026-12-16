const readers = new WeakMap<BaseAudioContext, Map<AudioBuffer, number>>()
function webKit() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  return /AppleWebKit/.test(ua) && !/(?:Chrome|Chromium)\//.test(ua)
}
// WebKit's GC visitor and AudioBufferSourceNode renderer contend for a
// nonblocking lock. An offline render may lose one or more 128-frame
// blocks, even at constant pitch. Keep the cursor on the audio thread.
export async function offlineContext(channels: number, length: number, rate: number) {
  const context = new OfflineAudioContext(channels, length, rate)
  if (webKit() && context.audioWorklet)
    try {
      await context.audioWorklet.addModule('/offline-pcm.js')
      readers.set(context, new Map())
    } catch {
      /* Native rendering is still available in older browsers. */
    }
  return context
}
export function usesOfflineReader(context: BaseAudioContext) {
  return readers.has(context)
}
export async function renderOffline(context: OfflineAudioContext) {
  if (webKit() && !readers.has(context)) await new Promise<void>((resolve) => setTimeout(resolve, 16))
  return context.startRendering()
}
export function offlineBuffer(
  c: BaseAudioContext,
  buffer: AudioBuffer,
  dest: AudioNode,
  options: {
    at: number
    start: number
    end: number
    rate: number
    loop: boolean
    loopIn: number
    loopOut: number
  },
) {
  const index = readers.get(c)
  if (!index) return
  const cached = index.get(buffer)
  const id = cached ?? index.size
  const data =
    cached === undefined
      ? Array.from({ length: buffer.numberOfChannels }, (_, ch) => buffer.getChannelData(ch))
      : undefined
  const node = new AudioWorkletNode(c, 'academy-offline-pcm', {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [buffer.numberOfChannels],
    processorOptions: { ...options, id, data, sourceRate: buffer.sampleRate },
    parameterData: { playbackRate: options.rate },
  })
  index.set(buffer, id)
  node.connect(dest)
  const end = node.parameters.get('endTime')!
  return {
    playbackRate: node.parameters.get('playbackRate')!,
    detune: node.parameters.get('detune')!,
    stop: (time: number) => {
      end.value = time
    },
  }
}
