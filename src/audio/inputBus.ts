// Keep MediaStreams for track lifetime, previews and MediaRecorder. When the
// source already lives in this graph, tap it directly. A destination → source
// round trip adds latency and can produce a silent, apparently live track in WebKit.
const buses = new WeakMap<MediaStream, AudioNode>()

export function localOutput(c: AudioContext, signal: AudioNode) {
  const out = c.createMediaStreamDestination()
  signal.connect(out)
  buses.set(out.stream, signal)
  return out
}

export function inputBus(c: AudioContext, stream: MediaStream): AudioNode {
  const signal = buses.get(stream)
  return signal?.context === c ? signal : c.createMediaStreamSource(stream)
}

export function disconnectInput(input: AudioNode, destination: AudioNode) {
  // A meter and recorder can both be listening. Removing one must leave the
  // other (and the instrument's monitor) playing.
  try {
    input.disconnect(destination)
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'InvalidAccessError')) throw e
  }
}
