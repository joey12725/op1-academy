import { remainingTape } from './tapeLayout'
import { Tape, TapeCommands, type TapeMessage } from './tape'

declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, ctor: typeof AudioWorkletProcessor): void
class TapeProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'record', defaultValue: 0, automationRate: 'k-rate' }]
  }
  recorder = new Tape(sampleRate)
  commands = new TapeCommands(this.recorder)
  count = 0
  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<TapeMessage>) => {
      const tape = this.recorder
      if (data.layout) {
        this.port.postMessage({ layout: remainingTape(tape.state, tape.rate) })
        return
      }
      if (!this.commands.receive(data)) return
      const state = tape.report()
      this.port.postMessage({
        state,
        ...(data.append || data.print ? { appendResult: state.message } : {}),
      })
      if (data.export) this.port.postMessage({ reel: tape.snapshot() })
      if (data.readMemory) {
        const clip = tape.memory(data.readMemory)
        this.port.postMessage({ clip: clip ?? null }, clip?.type === 'audio' ? [clip.mono.buffer] : [])
      }
      if (!tape.state.recording && tape.dirty) {
        this.port.postMessage({ dirty: true })
        tape.dirty = false
      }
    }
  }
  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: { record: Float32Array }) {
    const [l, r] = outputs[0]
    if (this.commands.trigger(parameters.record[0]))
      this.port.postMessage({ state: this.recorder.report() })
    if (!this.recorder.state.playing) return true
    this.recorder.render(inputs[0]?.[0], l, r, sampleRate)
    this.count += l.length
    if (this.count > sampleRate / 24 || !this.recorder.state.playing) {
      this.count = 0
      this.port.postMessage({ state: this.recorder.report() })
      if (!this.recorder.state.playing && this.recorder.dirty) {
        this.port.postMessage({ dirty: true })
        this.recorder.dirty = false
      }
    }
    return true
  }
}
registerProcessor('academy-tape', TapeProcessor)
