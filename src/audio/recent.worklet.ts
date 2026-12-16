import { AudioRing } from './recent'

declare const sampleRate: number
declare const currentFrame: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof AudioWorkletProcessor): void
class Retrospective extends AudioWorkletProcessor {
  buffer = new AudioRing(sampleRate)
  interval = 0
  active = true
  constructor() {
    super()
    this.port.onmessage = ({ data }) => {
      if (data.stop) {
        this.active = false
        return
      }
      const clip = this.buffer.recent(data)
      if (!clip) this.port.postMessage({ error: true })
      else this.port.postMessage({ clip }, [clip.pcm.buffer])
    }
  }
  process(input: Float32Array[][]) {
    if (!this.active) return false
    const block = input[0]?.[0]
    if (block) {
      this.buffer.push(block, currentFrame)
      this.interval += block.length
      if (this.interval > sampleRate * 0.25) {
        this.interval = 0
        this.port.postMessage({ duration: this.buffer.duration })
      }
    }
    return true
  }
}
registerProcessor('op1-jam-memory', Retrospective)
