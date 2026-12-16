import { engine } from './engine'
import { diskStem, type DiskPart, type Span } from './disk'
import { quietForMusic } from '../lib/teacher'

/** All four voices start on the same audio clock. Mutes never restart the loop. */
export class DiskPreview {
  private token = 0
  private voices: { source: AudioBufferSourceNode; gain: GainNode; started: boolean }[] = []
  private frame = 0
  private scale = 1
  private enabled: boolean[] = []
  stop() {
    this.token++
    for (const v of this.voices) {
      if (v.started) v.source.stop()
      v.source.disconnect()
      v.gain.disconnect()
    }
    this.voices = []
    cancelAnimationFrame(this.frame)
    quietForMusic('disk', false)
  }
  levels(enabled: boolean[], initial = false) {
    this.enabled = enabled
    // Keep the other parts at the same level as you mute or restore one voice.
    if (initial) this.scale = 1 / Math.max(1, this.voices.length)
    this.voices.forEach(({ gain }, i) => {
      const value = enabled[i] ? this.scale : 0
      if (initial) gain.gain.value = value
      else gain.gain.setTargetAtTime(value, gain.context.currentTime, 0.009)
    })
  }
  async play(parts: DiskPart[], span: Span, enabled: boolean[], position: (seconds: number) => void) {
    this.stop()
    const ticket = this.token
    quietForMusic('disk', true)
    const ctx = engine.start()
    this.enabled = enabled
    try {
      for (const part of parts) {
        const { mono, rate } = await diskStem(part, span)
        if (ticket !== this.token) return
        const buffer = ctx.createBuffer(1, mono.length, rate)
        buffer.getChannelData(0).set(mono)
        const source = ctx.createBufferSource(),
          gain = ctx.createGain()
        source.buffer = buffer
        source.loop = true
        source.connect(gain).connect(engine.listeningBus)
        this.voices.push({ source, gain, started: false })
      }
      if (ticket !== this.token) return
      this.levels(this.enabled, true)
      const start = ctx.currentTime + 0.045
      const duration = span.end - span.start
      for (const v of this.voices) {
        v.source.start(start)
        v.started = true
      }
      const paint = () => {
        position(span.start + (Math.max(0, ctx.currentTime - start) % duration))
        this.frame = requestAnimationFrame(paint)
      }
      paint()
    } catch (e) {
      if (ticket !== this.token) return
      this.stop()
      throw e
    }
  }
}
