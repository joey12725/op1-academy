import type { PerformanceEvent } from '../instrument/machine'
import { label, clamp, type Voice } from './music'
type Key = {
  mode: Voice
  note: number
  start: number
  end?: number
  velocity: number
  origin: PerformanceEvent['origin']
}
const round = (s: number) => Math.round(s * 1000) / 1000
/** Only instrument events. Never observe keyboard input in text fields or
 * capture from the microphone. No persistence or submission on its own. */
export class KeyHistory {
  private events: Key[] = []
  private held = new Map<string, Key>()
  clear() {
    this.events = []
    this.held.clear()
  }
  push = (e: PerformanceEvent) => {
    if (!e.down) {
      const held = this.held.get(e.id)
      if (held) {
        held.end = e.at
        this.held.delete(e.id)
      }
      return
    }
    const hit: Key = { mode: e.kind, note: e.note, start: e.at, velocity: e.velocity, origin: e.origin }
    if (e.duration !== undefined) hit.end = e.at + e.duration * 1000
    else this.held.set(e.id, hit)
    this.events.push(hit)
    if (this.events.length > 256) this.events.shift()
    this.trim(e.at)
  }
  trim(at: number) {
    this.events = this.events.filter((h) => h.start >= at - 60_000)
    for (const [id, k] of this.held) if (k.start < at - 60_000) this.held.delete(id)
  }
  snapshot(now: number, bpm: number) {
    this.trim(now)
    const latest = this.events.findLast((e) => e.start <= now)
    if (!latest) return
    const recent = this.events
      .filter((h) => h.start <= now && h.start > latest.start - (4 * 240000) / bpm)
      .slice(-160)
    const start = recent[0].start
    return {
      bpm,
      notes: recent.map((h) => ({
        note: h.note,
        voice: h.mode,
        label: label(h.note, h.mode, true),
        origin: h.origin,
        velocity: round(h.velocity),
        time: round((h.start - start) / 1000),
        length: round(clamp((Math.min(h.end ?? now, now) - h.start) / 1000, 0.01, 60)),
      })),
    }
  }
}
export const recentKeys = new KeyHistory()
export type KeyClip = NonNullable<ReturnType<KeyHistory['snapshot']>>
