import { SampleCapture } from './sampling'

declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
type Options = { processorOptions: { limit: number } }
declare function registerProcessor(
  name: string,
  ctor: new (options: Options) => AudioWorkletProcessor,
): void
class SamplerProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return ['capture', 'gain', 'threshold'].map((name) => ({
      name,
      defaultValue: 0,
      automationRate: 'k-rate',
    }))
  }
  take?: SampleCapture
  metered = 0
  gain = -1
  threshold = -1
  constructor(options: Options) {
    super()
    this.take = new SampleCapture(sampleRate, options.processorOptions.limit)
    this.port.onmessage = ({ data }) => {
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
  process(input: Float32Array[][], _output: Float32Array[][], parameters: Record<string, Float32Array>) {
    const take = this.take,
      block = input[0]?.[0]
    if (!take) return false
    if (!parameters.capture[0] || !block) return true
    if (parameters.gain[0] !== this.gain || parameters.threshold[0] !== this.threshold) {
      this.gain = parameters.gain[0]
      this.threshold = parameters.threshold[0]
      take.settings(this.gain, this.threshold)
    }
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
