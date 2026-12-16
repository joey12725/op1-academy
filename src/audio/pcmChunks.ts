/** PCM16 blocks are owned by the recorder after the worklet transfers them.
 * With a finite window, discard complete blocks immediately and trim the first
 * block at the exact frame boundary. The offset also indexes the video track. */
export class PcmChunks {
  readonly parts: ArrayBuffer[] = []
  size = 0
  private readonly limit: number
  private readonly bytesPerSecond: number
  private discarded = 0
  constructor(rate: number, channels: number, seconds = Infinity) {
    this.bytesPerSecond = rate * channels * 2
    this.limit = Math.max(1, Math.round(seconds * rate)) * channels * 2
  }
  add(data: ArrayBuffer) {
    if (!data.byteLength) return
    this.parts.push(data)
    this.size += data.byteLength
    while (this.size > this.limit) {
      const remove = Math.min(this.size - this.limit, this.parts[0].byteLength)
      if (remove === this.parts[0].byteLength) this.parts.shift()
      else this.parts[0] = this.parts[0].slice(remove)
      this.size -= remove
      this.discarded += remove
    }
  }
  get offset() {
    return this.discarded / this.bytesPerSecond
  }
}
