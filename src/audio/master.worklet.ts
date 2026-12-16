import { Dynamics } from './dynamics'
declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof AudioWorkletProcessor): void

class MasterProcessor extends AudioWorkletProcessor {
  stage: Dynamics
  frames = 0
  active = true
  wasQuiet = false
  constructor(options?: AudioWorkletNodeOptions) {
    super()
    this.stage = new Dynamics(sampleRate, options?.processorOptions?.settings)
    this.port.onmessage = ({ data }) => {
      if (data === null) this.active = false
      else this.stage.set(data)
    }
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][]) {
    if (!this.active) return false
    const [left, right] = outputs[0]
    const [a, b] = inputs[0]
    this.stage.render(a, b, left, right)
    this.frames += left.length
    if (this.frames >= sampleRate / 25) {
      this.frames = 0
      const levels = this.stage.meter
      const quiet = levels.left + levels.right < 0.00001 && levels.reduction < 0.0001
      if (!quiet || !this.wasQuiet)
        this.port.postMessage(quiet ? { left: 0, right: 0, reduction: 0 } : levels)
      this.wasQuiet = quiet
      this.stage.resetMeter()
    }
    return true
  }
}
registerProcessor('academy-master', MasterProcessor)
