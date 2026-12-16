import worklet from './master.worklet.ts?worker&url'
import { releaseMs, type OutputLevels } from './dynamics'

const loading = new WeakMap<BaseAudioContext, Promise<void>>()
function register(c: BaseAudioContext) {
  let p = loading.get(c)
  if (!p) {
    p = c.audioWorklet.addModule(worklet)
    loading.set(c, p)
  }
  return p
}

/** Native stereo fallback during startup and for browsers that lack an
 * AudioWorklet. Once ready the same processor serves Tape, Album, the
 * keyboard and the miniature's isolated demo stems. */
export class MasterBus {
  readonly input: GainNode
  readonly output: GainNode
  readonly ready: Promise<boolean>
  levels?: OutputLevels
  private work?: AudioWorkletNode
  private left: GainNode
  private right: GainNode
  private native: DynamicsCompressorNode
  private settings: number[] = []
  private closed = false
  constructor(
    private c: BaseAudioContext,
    initial: readonly number[],
  ) {
    this.input = c.createGain()
    this.input.channelCount = 2
    this.input.channelCountMode = 'explicit'
    this.output = c.createGain()
    const separate = c.createChannelSplitter(2),
      join = c.createChannelMerger(2)
    this.left = c.createGain()
    this.right = c.createGain()
    this.native = c.createDynamicsCompressor()
    this.native.knee.value = 8
    this.native.ratio.value = 7
    this.native.attack.value = 0.003
    this.input.connect(separate)
    separate.connect(this.left, 0)
    separate.connect(this.right, 1)
    this.left.connect(join, 0, 0)
    this.right.connect(join, 0, 1)
    join.connect(this.native)
    this.native.connect(this.output)
    this.set(initial)
    this.ready = this.attach(separate)
  }
  private async attach(fallback: ChannelSplitterNode) {
    const c = this.c
    if (!c.audioWorklet || typeof AudioWorkletNode === 'undefined') return false
    try {
      await register(c)
      if (this.closed || c.state === 'closed') return false
      const work = new AudioWorkletNode(c, 'academy-master', {
        channelCount: 2,
        channelCountMode: 'explicit',
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { settings: this.settings },
      })
      work.port.onmessage = ({ data }) => {
        this.levels = data
      }
      work.onprocessorerror = () => {
        if (this.closed || this.work !== work) return
        this.input.disconnect(work)
        work.disconnect()
        work.port.close()
        this.work = undefined
        this.levels = undefined
        this.native.connect(this.output)
        this.input.connect(fallback)
        this.setNative(this.settings, true)
      }
      this.input.connect(work)
      work.connect(this.output)
      this.input.disconnect(fallback)
      this.native.disconnect()
      this.work = work
      return true
    } catch {
      return false
    }
  }
  private setNative([left, right, amount, release]: readonly number[], initial: boolean) {
    const ramp = (p: AudioParam, n: number) => {
      if (initial) p.value = n
      else p.setTargetAtTime(n, this.c.currentTime, 0.016)
    }
    const drive = 1 + amount / 28
    ramp(this.left.gain, (left * drive) / 100)
    ramp(this.right.gain, (right * drive) / 100)
    ramp(this.native.threshold, -4 - amount * 0.13)
    ramp(this.native.release, Math.min(1, releaseMs(release) / 1000))
  }
  set(next: readonly number[]) {
    if (this.closed || next.every((v, i) => v === this.settings[i])) return
    if (this.work) this.work.port.postMessage(next)
    else this.setNative(next, !this.settings.length)
    this.settings = [...next]
  }
  dispose() {
    if (this.closed) return
    this.closed = true
    this.input.disconnect()
    this.output.disconnect()
    this.native.disconnect()
    this.work?.disconnect()
    this.work?.port.postMessage(null)
    this.work?.port.close()
    this.work = undefined
  }
}
