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
  silence = new Float32Array(128)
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
  process(input: Float32Array[][], output: Float32Array[][]) {
    if (!this.active) return false
    // An unconnected render quantum is silence on a continuous clock.
    // Skipping it would reset the ring and throw away earlier notes.
    const quantum = output[0]?.[0]?.length ?? 128
    if (this.silence.length !== quantum) this.silence = new Float32Array(quantum)
    const block = input[0]?.[0] ?? this.silence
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
