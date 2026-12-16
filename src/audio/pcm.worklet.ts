export {}
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(
  name: string,
  ctor: new (options: { processorOptions: { channels: number } }) => AudioWorkletProcessor,
): void
const sample = (v: number) => Math.round(Math.min(1, Math.max(-1, v)) * 32767)
class PcmTap extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'capture', defaultValue: 0, automationRate: 'k-rate' }]
  }
  channels: number
  closed = false
  block = new DataView(new ArrayBuffer(16384))
  bytes = 0
  constructor(options: { processorOptions: { channels: number } }) {
    super()
    this.channels = options.processorOptions.channels
    this.port.onmessage = ({ data }) => {
      if (data === 'stop') {
        if (this.bytes) this.flush()
        this.closed = true
        this.port.postMessage(null)
      }
    }
  }
  flush() {
    const buffer =
      this.bytes === this.block.byteLength ? this.block.buffer : this.block.buffer.slice(0, this.bytes)
    this.port.postMessage(buffer, [buffer])
    this.block = new DataView(new ArrayBuffer(16384))
    this.bytes = 0
  }
  process(input: Float32Array[][], _out: Float32Array[][], parameters: { capture: Float32Array }) {
    if (this.closed) return false
    if (!parameters.capture[0]) return true
    const [left, right = left] = input[0]
    const n = left?.length ?? _out[0][0].length
    for (let i = 0; i < n; i++) {
      this.block.setInt16(this.bytes, sample(left?.[i] ?? 0), true)
      if (this.channels === 2) this.block.setInt16(this.bytes + 2, sample(right?.[i] ?? 0), true)
      this.bytes += this.channels * 2
      if (this.bytes === this.block.byteLength) this.flush()
    }
    return true
  }
}
registerProcessor('op1-pcm', PcmTap)
