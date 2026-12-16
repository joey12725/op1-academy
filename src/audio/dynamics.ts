/**
 * T4 raises the signal into a linked stereo compressor. The output faders
 * have independent gains, unlike a balance or pan control. Time and shape
 * are teaching approximations. The guide illustrates a 1300 ms release.
 */
export const releaseMs = (dial: number) => Math.round(20 + 0.2 * dial * dial)
export type OutputLevels = { left: number; right: number; reduction: number }
const bounded = (x: number) => Math.max(0, Math.min(99, x))
const saturate = (x: number, knee: number) => {
  const a = Math.abs(x)
  if (a < knee) return x
  const room = 1 - knee
  return Math.sign(x) * (knee + room * Math.tanh((a - knee) / room))
}

/** Per-channel trim and drive are smoothed in the processor. There is no
 * lookahead, so changing the release never delays a played note. */
export class Dynamics {
  private attack: number
  private smoothing: number
  private fall = 0
  private left = 0
  private right = 0
  private nextL = 0
  private nextR = 0
  private amount = 0
  private nextAmount = 0
  private reduction = 1
  readonly meter: OutputLevels = { left: 0, right: 0, reduction: 0 }
  constructor(
    readonly rate: number,
    settings: readonly number[] = [80, 80, 0, 50],
  ) {
    this.attack = 1 - Math.exp(-1 / (rate * 0.0024))
    this.smoothing = 1 - Math.exp(-1 / (rate * 0.009))
    this.set(settings)
    this.left = this.nextL
    this.right = this.nextR
    this.amount = this.nextAmount
  }
  set(settings: readonly number[]) {
    const [l, r, drive, time] = settings.map(bounded)
    this.nextL = l / 100
    this.nextR = r / 100
    this.nextAmount = drive / 99
    // Recover 90 percent in the interval displayed on the panel.
    this.fall = 1 - Math.exp((-Math.LN10 * 1000) / (this.rate * releaseMs(time)))
  }
  render(a: Float32Array | undefined, b: Float32Array | undefined, l: Float32Array, r: Float32Array) {
    let peakL = 0,
      peakR = 0,
      most = 0
    const mono = b ?? a
    for (let i = 0; i < l.length; i++) {
      this.left += (this.nextL - this.left) * this.smoothing
      this.right += (this.nextR - this.right) * this.smoothing
      this.amount += (this.nextAmount - this.amount) * this.smoothing
      const d = this.amount
      const up = 1 + d * 4.7
      const x = a && Number.isFinite(a[i]) ? a[i] * this.left * up : 0
      const y = mono && Number.isFinite(mono[i]) ? mono[i] * this.right * up : 0
      const peak = Math.max(Math.abs(x), Math.abs(y))
      const ceiling = 0.86 - 0.55 * d
      const desired = peak <= ceiling ? 1 : Math.pow(ceiling / peak, 0.82)
      this.reduction += (desired - this.reduction) * (desired < this.reduction ? this.attack : this.fall)
      const knee = 0.87 - 0.65 * d * d
      l[i] = saturate(x * this.reduction, knee)
      r[i] = saturate(y * this.reduction, knee)
      peakL = Math.max(peakL, Math.abs(l[i]))
      peakR = Math.max(peakR, Math.abs(r[i]))
      most = Math.max(most, 1 - this.reduction)
    }
    this.meter.left = Math.max(this.meter.left, peakL)
    this.meter.right = Math.max(this.meter.right, peakR)
    this.meter.reduction = Math.max(this.meter.reduction, most)
  }
  resetMeter() {
    this.meter.left = this.meter.right = this.meter.reduction = 0
  }
}
