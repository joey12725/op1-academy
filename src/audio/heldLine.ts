import type { Patch } from '../instrument/patches'
import type { Sound } from './sound'

type Key = { id: string; note: number; velocity: number }
type Emit = (id: string, note: number, velocity: number) => Sound
type LiveVoice = { key: Key; voice: Sound }

/** A single line can have several fingers held down. Physical key ownership
 * stays separate from the oscillator so lifting a silent key is harmless. */
export class HeldLine {
  private keys: Key[] = []
  private live?: LiveVoice
  private patch?: Patch
  private mode?: Patch['play']
  private emit: Emit
  constructor(emit: Emit) {
    this.emit = emit
  }
  get pitch() {
    return this.live?.key.note
  }
  get current() {
    return this.live?.voice
  }

  private play(next: Key, time: number) {
    const previous = this.live,
      p = this.patch!
    if (previous && previous.voice.ends > time && this.mode === 'Legato') {
      previous.voice.slide((next.note - previous.voice.note) * 100, time, p.glide * 0.006)
      previous.key = next
    } else {
      previous?.voice.stop(time, true)
      this.live = { key: next, voice: this.emit(next.id, next.note, next.velocity) }
    }
  }
  select(p: Patch, time: number) {
    if (this.patch && (p !== this.patch || p.play !== this.mode)) this.clear(time)
    this.patch = p
    this.mode = p.play
  }
  down(p: Patch, id: string, note: number, velocity: number, time: number) {
    this.select(p, time)
    if (this.keys.some((key) => key.id === id)) return
    const next = { id, note, velocity }
    this.keys.push(next)
    this.play(next, time)
  }
  up(id: string, time: number) {
    const index = this.keys.findIndex((key) => key.id === id)
    if (index < 0) return false
    this.keys.splice(index, 1)
    if (this.live?.key.id === id) {
      const fallback = this.keys.at(-1)
      if (fallback) this.play(fallback, time)
      else {
        this.live.voice.stop(time)
        this.live = undefined
      }
    }
    return true
  }
  clear(time: number, prefix = '') {
    if (prefix && !this.keys.some((k) => k.id.startsWith(prefix))) return
    this.keys = []
    this.live?.voice.stop(time, true)
    this.live = undefined
  }
}
