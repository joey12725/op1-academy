// Internet radio joins an MP3 or ADTS stream in progress. Synchronise on two
// consecutive headers before trusting a frame length. Network chunks can split
// a frame anywhere. Feed WebCodecs complete access units on their sample clock.
type Header = {
  codec: 'mp3' | 'mp4a.40.2'
  sampleRate: number
  numberOfChannels: number
  bytes: number
  samples: number
}
const aacRates = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350]
const mp3Rates = [44100, 48000, 32000]
const mpeg1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const mpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]

function header(b: Uint8Array, i: number): Header | undefined {
  if (b[i] !== 255) return
  const format = b[i + 1],
    info = b[i + 2]
  if ((format & 0xf6) === 0xf0) {
    const sampleRate = aacRates[(info >> 2) & 15]
    const numberOfChannels = ((info & 1) << 2) | (b[i + 3] >> 6)
    const bytes = ((b[i + 3] & 3) << 11) | (b[i + 4] << 3) | (b[i + 5] >> 5)
    if (!sampleRate || !numberOfChannels || numberOfChannels > 2 || bytes <= 7) return
    return { codec: 'mp4a.40.2', sampleRate, numberOfChannels, bytes, samples: 1024 * (1 + (b[i + 6] & 3)) }
  }
  if ((format & 0xe6) !== 0xe2) return
  const version = (format >> 3) & 3
  if (version === 1) return
  const rate = mp3Rates[(info >> 2) & 3]
  const kbps = (version === 3 ? mpeg1 : mpeg2)[info >> 4]
  if (!rate || !kbps) return
  const sampleRate = rate / (version === 3 ? 1 : version === 2 ? 2 : 4)
  const samples = version === 3 ? 1152 : 576
  const bytes = Math.floor((samples * 125 * kbps) / sampleRate) + ((info >> 1) & 1)
  return { codec: 'mp3', sampleRate, numberOfChannels: b[i + 3] >> 6 === 3 ? 1 : 2, bytes, samples }
}
export class RadioFrames {
  private tail = new Uint8Array()
  private format?: Header;
  *push(chunk: Uint8Array) {
    const bytes = new Uint8Array(this.tail.length + chunk.length)
    bytes.set(this.tail)
    bytes.set(chunk, this.tail.length)
    let i = 0
    while (i + 7 <= bytes.length) {
      const h = header(bytes, i)
      if (
        !h ||
        (this.format && (this.format.codec !== h.codec || this.format.sampleRate !== h.sampleRate))
      ) {
        i++
        continue
      }
      const end = i + h.bytes
      if (end > bytes.length) break
      if (!this.format) {
        if (end + 7 > bytes.length) break
        const next = header(bytes, end)
        if (!next || next.codec !== h.codec || next.sampleRate !== h.sampleRate) {
          i++
          continue
        }
        this.format = h
      }
      yield { header: h, data: bytes.subarray(i, end) }
      i = end
    }
    this.tail = bytes.slice(i)
  }
}
