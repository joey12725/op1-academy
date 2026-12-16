import { clamp } from '../lib/music'

export const thresholdDb = (control: number) => (control === 0 ? -Infinity : -60 + (60 * control) / 100)

/** Trigger on the first sample above the threshold. Keep a little of the
 * attack so the threshold doesn't cut the front off a consonant or tap. */
export class SampleCapture {
  readonly data: Float32Array
  readonly preRoll: Float32Array
  cursor = 0
  scanned = 0
  started = false
  timeout = false
  gain = 1
  threshold = 0
  peak = 0
  constructor(
    public rate: number,
    seconds: number,
  ) {
    this.data = new Float32Array(Math.ceil(rate * seconds))
    this.preRoll = new Float32Array(Math.ceil(rate * 0.008))
  }
  settings(gain: number, threshold: number) {
    this.threshold = 10 ** (thresholdDb(threshold) / 20)
    this.gain = gain / 75
  }
  push(block: Float32Array) {
    for (let i = 0; i < block.length; i++) {
      const v = clamp(block[i] * this.gain, -1, 1)
      this.peak = Math.max(this.peak, Math.abs(v))
      if (!this.started) {
        if (Math.abs(v) < this.threshold) {
          this.preRoll[this.scanned++ % this.preRoll.length] = v
          if (this.scanned >= this.rate * 10) {
            this.timeout = true
            return true
          }
          continue
        }
        this.started = true
        for (let j = Math.max(0, this.scanned - this.preRoll.length); j < this.scanned; j++)
          this.data[this.cursor++] = this.preRoll[j % this.preRoll.length]
      }
      this.data[this.cursor++] = v
      if (this.cursor >= this.data.length) return true
    }
    return false
  }
}
