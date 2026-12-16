import { SampleCapture } from './sampling'

declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof AudioWorkletProcessor): void
class SamplerProcessor extends AudioWorkletProcessor {
  take?: SampleCapture
  metered = 0
  constructor() {
    super()
    this.port.onmessage = ({ data }) => {
      if (data.start) this.take = new SampleCapture(sampleRate, data.start)
      if (data.controls) this.take?.settings(data.controls[0], data.controls[1])
      if (data.end) this.finish()
    }
  }
  finish() {
    const take = this.take
    if (!take) return
    this.take = undefined
    const pcm = take.data.slice(0, take.cursor)
    this.port.postMessage({ pcm }, [pcm.buffer])
  }
  process(input: Float32Array[][]) {
    const take = this.take,
      block = input[0]?.[0]
    if (!take || !block) return true
    if (take.push(block)) {
      this.finish()
      return false
    }
    this.metered += block.length
    if (this.metered > sampleRate / 20) {
      this.metered = 0
      this.port.postMessage({ seconds: take.cursor / sampleRate, peak: take.peak, started: take.started })
      take.peak = 0
    }
    return true
  }
}
registerProcessor('op1-sampler', SamplerProcessor)
