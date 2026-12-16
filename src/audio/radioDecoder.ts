import { RadioFrames } from './radioFrames'

export async function decodable(codec: 'MP3' | 'AAC' | 'OGG') {
  if (codec === 'OGG' || typeof AudioDecoder === 'undefined') return false
  try {
    const config = await AudioDecoder.isConfigSupported({
      codec: codec === 'MP3' ? 'mp3' : 'mp4a.40.2',
      sampleRate: 44100,
      numberOfChannels: 2,
    })
    return !!config.supported
  } catch {
    return false
  }
}

// Schedule small batches on the instrument clock. Limiting both the encoded
// queue and scheduled time keeps long broadcasts bounded and easy to stop.
export async function playBroadcast(c: AudioContext, bus: AudioNode, url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal, headers: { 'X-Academy': '1' }, redirect: 'error' })
  if (!response.ok || !response.body) throw Error('Station unavailable')
  const reader = response.body.getReader()
  const pending = new Set<AudioBufferSourceNode>()
  let at = 0,
    timestamp = 0,
    failure = false
  let batch: AudioBuffer | undefined,
    offset = 0
  function output(frame: AudioData) {
    try {
      if (signal.aborted || failure) return
      const size = frame.numberOfFrames
      if (!size || frame.numberOfChannels > 2 || size > 8192) throw Error('Unsupported audio format')
      if (
        !batch ||
        batch.sampleRate !== frame.sampleRate ||
        batch.numberOfChannels !== frame.numberOfChannels ||
        offset + size > batch.length
      ) {
        batch = c.createBuffer(frame.numberOfChannels, size * 4, frame.sampleRate)
        offset = 0
      }
      for (let ch = 0; ch < frame.numberOfChannels; ch++)
        frame.copyTo(batch.getChannelData(ch).subarray(offset, offset + size), {
          planeIndex: ch,
          format: 'f32-planar',
        })
      offset += size
      if (offset < batch.length) return
      const source = c.createBufferSource()
      source.buffer = batch
      source.connect(bus)
      pending.add(source)
      source.onended = () => {
        pending.delete(source)
        source.disconnect()
      }
      if (at < c.currentTime) at = c.currentTime + 0.16
      source.start(at)
      at += batch.duration
      batch = undefined
    } catch {
      failure = true
      void reader.cancel().catch(() => {})
    } finally {
      frame.close()
    }
  }
  const decoder = new AudioDecoder({
    output,
    error: () => {
      failure = true
      void reader.cancel().catch(() => {})
    },
  })
  const frames = new RadioFrames()
  try {
    while (!signal.aborted && !failure) {
      const { done, value } = await reader.read()
      if (done) break
      for (const { header, data } of frames.push(value)) {
        if (decoder.state === 'unconfigured') decoder.configure(header)
        while (at - c.currentTime > 1.2 || decoder.decodeQueueSize > 16) {
          if (failure || signal.aborted) return
          await new Promise((resolve) => setTimeout(resolve, 35))
        }
        if (signal.aborted || failure) return
        decoder.decode(new EncodedAudioChunk({ type: 'key', data, timestamp: Math.round(timestamp) }))
        timestamp += (header.samples * 1000000) / header.sampleRate
      }
    }
  } finally {
    if (decoder.state !== 'closed') decoder.close()
    for (const node of pending) {
      node.stop()
      node.disconnect()
    }
    await reader.cancel().catch(() => {})
  }
}
