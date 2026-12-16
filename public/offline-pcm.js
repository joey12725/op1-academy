// This worklet only runs for offline rendering on WebKit. Unlike the native
// buffer reader its playback cursor is owned entirely by the audio thread.
// Each offline context gets its own scope. Reuse the PCM across kit voices.
const buffers = new Map()
class OfflinePCM extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'detune', defaultValue: 0, automationRate: 'k-rate' },
      { name: 'playbackRate', defaultValue: 1, automationRate: 'k-rate' },
      { name: 'endTime', defaultValue: 3600, automationRate: 'k-rate' },
    ]
  }
  constructor(options) {
    super()
    const o = options.processorOptions
    if (o.data) buffers.set(o.id, o.data)
    this.data = buffers.get(o.id)
    this.sourceRate = o.sourceRate
    this.first = Math.round(o.at * sampleRate)
    this.next = this.first
    this.cursor = o.start * o.sourceRate
    this.end = Math.min(this.data[0].length, Math.round(o.end * o.sourceRate))
    this.back = Math.round(o.loopIn * o.sourceRate)
    this.limit = o.loop ? Math.min(this.end, Math.round(o.loopOut * o.sourceRate)) : this.end
    this.loop = o.loop && this.limit > this.back
  }
  process(_, outputs, params) {
    const out = outputs[0]
    const count = out[0].length
    const last = Math.min(count, Math.round(params.endTime[0] * sampleRate) - currentFrame)
    if (last <= 0) return false
    if (currentFrame + count <= this.first) return true
    const step = params.playbackRate[0] * 2 ** (params.detune[0] / 1200) * this.sourceRate / sampleRate
    // Recover absolute time even if WebKit pulls the first block late.
    if (currentFrame > this.next) this.cursor += (currentFrame - this.next) * step
    this.next = currentFrame + last
    for (let i = Math.max(0, this.first - currentFrame); i < last; i++) {
      if (this.cursor >= this.limit) {
        if (!this.loop) return false
        this.cursor = this.back + (this.cursor - this.back) % (this.limit - this.back)
      }
      const a = Math.floor(this.cursor)
      const b = a + 1 < this.limit ? a + 1 : this.loop ? this.back : a
      for (let channel = 0; channel < this.data.length; channel++) {
        const pcm = this.data[channel]
        out[channel][i] = pcm[a] + (this.cursor - a) * (pcm[b] - pcm[a])
      }
      this.cursor += step
    }
    return last === count
  }
}
registerProcessor('academy-offline-pcm', OfflinePCM)
