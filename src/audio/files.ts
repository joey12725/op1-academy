import { clamp } from '../lib/music'
export function pcmHeader(size: number, channelCount: number, rate: number) {
  const bytes = new ArrayBuffer(44)
  const v = new DataView(bytes)
  const put = (pos: number, s: string) => [...s].forEach((c, i) => v.setUint8(pos + i, c.charCodeAt(0)))
  put(0, 'RIFF')
  v.setUint32(4, size + 36, true)
  put(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, channelCount, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * channelCount * 2, true)
  v.setUint16(32, 2 * channelCount, true)
  v.setUint16(34, 16, true)
  put(36, 'data')
  v.setUint32(40, size, true)
  return bytes
}
export function wave(channels: Float32Array[], rate: number) {
  const n = channels[0].length,
    size = n * channels.length * 2,
    bytes = new ArrayBuffer(size + 44)
  new Uint8Array(bytes).set(new Uint8Array(pcmHeader(size, channels.length, rate)))
  const v = new DataView(bytes)
  let o = 44
  for (let i = 0; i < n; i++)
    for (const data of channels) {
      v.setInt16(o, Math.round(clamp(data[i], -1, 1) * 32767), true)
      o += 2
    }
  return new Blob([bytes], { type: 'audio/wav' })
}
// Original OP-1 DISK exports are often AIFF. Decode the linear PCM directly where the browser cannot.
export function aiffHeader(file: ArrayBuffer) {
  const v = new DataView(file)
  const tag = (at: number) => String.fromCharCode(...new Uint8Array(file, at, 4))
  if (file.byteLength < 12 || tag(0) !== 'FORM' || !['AIFF', 'AIFC'].includes(tag(8)))
    throw new Error('Expected an AIFF file.')
  let channels = 0,
    frames = 0,
    bits = 0,
    rate = 0,
    offset = 0,
    soundEnd = 0,
    little = false
  for (let i = 12; i + 8 <= v.byteLength;) {
    const n = v.getUint32(i + 4)
    if (i + n + 8 > file.byteLength) throw new Error('Incomplete AIFF chunk.')
    if (tag(i) === 'COMM') {
      if (n < (tag(8) === 'AIFC' ? 22 : 18)) throw new Error('Incomplete AIFF format.')
      channels = v.getUint16(i + 8)
      frames = v.getUint32(i + 10)
      bits = v.getUint16(i + 14)
      rate = Math.round(v.getUint32(i + 18) * 2 ** (v.getUint16(i + 16) - 16383 - 31))
      if (tag(8) === 'AIFC') {
        if (!['NONE', 'sowt', 'twos'].includes(tag(i + 26))) throw new Error('Use uncompressed AIFF.')
        little = tag(i + 26) === 'sowt'
      }
    }
    if (tag(i) === 'SSND') {
      if (n < 8) throw new Error('Incomplete audio chunk.')
      offset = i + 16 + v.getUint32(i + 8)
      soundEnd = i + 8 + n
    }
    i += 8 + n + (n % 2)
  }
  if (
    !offset ||
    !frames ||
    ![8, 16, 24, 32].includes(bits) ||
    channels < 1 ||
    channels > 8 ||
    !Number.isFinite(rate) ||
    rate < 8000 ||
    rate > 192000 ||
    (frames * channels * bits) / 8 + offset > soundEnd
  )
    throw new Error('Unsupported AIFF header.')
  return { frames, channels, bits, rate, offset, little, stride: (bits / 8) * channels }
}

export type AiffHeader = ReturnType<typeof aiffHeader>

export function decodeAIFF(file: ArrayBuffer) {
  const info = aiffHeader(file)
  return { mono: decodeSamples(file, info, info.offset, info.frames), rate: info.rate }
}

// Decode a complete file or just the frames selected from a six-minute tape track.
export function decodeSamples(file: ArrayBuffer, info: AiffHeader, offset: number, frames: number) {
  const { bits, channels, little, stride } = info
  const v = new DataView(file)
  if (offset < 0 || frames < 0 || offset + frames * stride > v.byteLength)
    throw new Error('The audio selection is incomplete.')
  const mono = new Float32Array(frames)
  if (bits === 16 && channels === 1) {
    for (let j = 0; j < frames; j++) mono[j] = v.getInt16(offset + 2 * j, little) / 32768
    return mono
  }
  for (let j = 0; j < frames; j++)
    for (let k = 0; k < channels; k++) {
      let value = 0
      for (let s = 0; s < bits / 8; s++)
        value = value * 256 + v.getUint8(offset + (little ? bits / 8 - s - 1 : s))
      offset += bits / 8
      mono[j] += (value >= 2 ** (bits - 1) ? value - 2 ** bits : value) / 2 ** (bits - 1) / channels
    }
  return mono
}
// Read uncompressed PCM directly, including our own WAV takes. This
// preserves the original frame clock and doesn't depend on a platform
// decoder for large Album imports. Defer other encodings to the browser.
function pcmLayout(file: ArrayBuffer) {
  const v = new DataView(file)
  const tag = (i: number) => String.fromCharCode(...new Uint8Array(file, i, 4))
  if (v.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return
  let fmt = 0,
    offset = 0,
    bytes = 0
  for (let i = 12; i + 8 <= v.byteLength;) {
    const id = tag(i),
      size = v.getUint32(i + 4, true)
    if (size > v.byteLength - i - 8) throw Error('The WAV file is incomplete.')
    if (id === 'fmt ' && size >= 16) fmt = i + 8
    if (id === 'data' && size) {
      offset = i + 8
      bytes = size
    }
    if (fmt && offset) break
    i += 8 + size + (size & 1)
  }
  if (!fmt || !offset || v.getUint16(fmt, true) !== 1) return
  const channels = v.getUint16(fmt + 2, true),
    rate = v.getUint32(fmt + 4, true),
    stride = v.getUint16(fmt + 12, true),
    bits = v.getUint16(fmt + 14, true)
  if (![16, 24, 32].includes(bits)) return
  if (
    channels < 1 ||
    channels > 8 ||
    rate < 8000 ||
    rate > 192000 ||
    stride !== (channels * bits) / 8 ||
    bytes % stride !== 0
  )
    throw Error('Unsupported PCM layout in this WAV.')
  const frames = bytes / stride
  return { channels, rate, frames, offset, bits, stride, little: true }
}
export function decodePcmWave(file: ArrayBuffer) {
  const info = pcmLayout(file)
  if (!info) return
  return { mono: decodeSamples(file, info, info.offset, info.frames), rate: info.rate }
}

// Listening, A/B comparisons and a take used as a backing loop need all
// channels. Leave resampling to the real-time AudioBufferSourceNode.
export async function playbackBuffer(c: BaseAudioContext, file: ArrayBuffer) {
  const info = pcmLayout(file)
  if (!info) return c.decodeAudioData(file)
  const { frames, channels, rate, bits, stride, offset } = info
  const out = c.createBuffer(channels, frames, rate)
  const v = new DataView(file)
  for (let ch = 0; ch < channels; ch++) {
    const samples = out.getChannelData(ch)
    for (let i = 0, at = offset + (ch * bits) / 8; i < frames; i++, at += stride) {
      samples[i] =
        bits === 16
          ? v.getInt16(at, true) / 32768
          : bits === 32
            ? v.getInt32(at, true) / 2147483648
            : ((v.getInt8(at + 2) << 16) | v.getUint16(at, true)) / 8388608
    }
  }
  return out
}
export async function decode(c: BaseAudioContext, file: Blob) {
  const data = await file.arrayBuffer()
  if (new TextDecoder().decode(data.slice(0, 4)) === 'FORM') return decodeAIFF(data)
  const pcm = decodePcmWave(data)
  if (pcm) return pcm
  const b = await c.decodeAudioData(data)
  const mono = b.getChannelData(0).slice()
  for (let ch = 1; ch < b.numberOfChannels; ch++) {
    const right = b.getChannelData(ch)
    for (let i = 0; i < mono.length; i++) mono[i] += right[i]
  }
  if (b.numberOfChannels > 1) for (let i = 0; i < mono.length; i++) mono[i] /= b.numberOfChannels
  return { mono, rate: b.sampleRate }
}
export function saveMidi(
  notes: { note: number; time: number; length: number; velocity: number }[],
  bpm: number,
  drums = false,
) {
  const division = 480,
    tick = (seconds: number) => Math.round(((seconds * bpm) / 60) * division)
  const bytes = (n: number, len: number) =>
    Array.from({ length: len }, (_, i) => (n >> ((len - i - 1) * 8)) & 255)
  const vlq = (n: number) => {
    const b = [n & 127]
    while ((n >>= 7)) b.unshift((n & 127) | 128)
    return b
  }
  const track = [0, 255, 81, 3, ...bytes(Math.round(60000000 / bpm), 3)]
  let pos = 0
  const events = notes
    .flatMap((n) => [
      { tick: Math.max(0, tick(n.time)), note: n.note, v: clamp(Math.round(n.velocity * 127), 1, 127) },
      { tick: Math.max(0, tick(n.time)) + Math.max(1, tick(n.length)), note: n.note, v: 0 },
    ])
    .sort((a, b) => a.tick - b.tick || a.v - b.v)
  for (const event of events) {
    track.push(
      ...vlq(event.tick - pos),
      (event.v === 0 ? 128 : 144) + (drums ? 9 : 0),
      clamp(event.note, 0, 127),
      event.v,
    )
    pos = event.tick
  }
  track.push(0, 255, 47, 0)
  return new Blob(
    [
      new Uint8Array([
        77,
        84,
        104,
        100,
        0,
        0,
        0,
        6,
        0,
        0,
        0,
        1,
        ...bytes(division, 2),
        77,
        84,
        114,
        107,
        ...bytes(track.length, 4),
        ...track,
      ]),
    ],
    { type: 'audio/midi' },
  )
}
