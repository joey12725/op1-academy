import { clamp } from './music'

// Original OP-1, in CTRL. This is not a map of the Field, or a protocol
// for changing patches, Tape or other state on a physical instrument.
export const panelCC: Readonly<Record<string, number>> = {
  help: 5,
  tempo: 6,
  synth: 7,
  drum: 8,
  tape: 9,
  mixer: 10,
  t1: 11,
  t2: 12,
  t3: 13,
  t4: 14,
  lift: 15,
  drop: 16,
  split: 17,
  s1: 21,
  s2: 22,
  s3: 23,
  s4: 24,
  s5: 25,
  seq: 26,
  rec: 38,
  play: 39,
  stop: 40,
  left: 41,
  right: 42,
  shift: 43,
  mic: 48,
  album: 49,
  s6: 50,
  s7: 51,
  s8: 52,
  k0: 64,
  k1: 65,
  k2: 66,
  k3: 67,
}
const panelByCC = new Map(Object.entries(panelCC).map(([key, cc]) => [cc, key]))
export const ccButton = (cc: number) => panelByCC.get(cc)
export const isEncoder = (cc: number) => cc >= 1 && cc <= 4
export const relativeValue = (v: number) => (v < 64 ? v : v - 128)
export type RemoteStyle = 'off' | 'relative' | 'absolute'
export type RemoteAction = { id: string; down: boolean } | { index: number; delta: number }
/** Remember edges, not levels. An unplug can interrupt a Shift grip, and
 * a controller can repeat a value while a button stays held. */
export class PanelReceiver {
  readonly pressed = new Set<string>()
  readonly last = new Map<number, number>()
  read(style: RemoteStyle, cc: number, v: number): RemoteAction | undefined {
    if (style === 'off' || v < 0 || v > 127 || !Number.isInteger(v)) return
    if (isEncoder(cc)) {
      const previous = this.last.get(cc)
      this.last.set(cc, v)
      const delta = style === 'relative' ? relativeValue(v) : v - (previous ?? v)
      if (delta) return { index: cc - 1, delta }
      return
    }
    const id = ccButton(cc),
      down = v >= 64
    if (!id || this.pressed.has(id) === down) return
    if (down) this.pressed.add(id)
    else this.pressed.delete(id)
    return { id, down }
  }
  reset() {
    const held = Array.from(this.pressed).reverse()
    this.pressed.clear()
    this.last.clear()
    return held
  }
}

export function newController() {
  return {
    relative: false,
    octaveKeys: true,
    charging: true,
    channel: 1,
    values: [64, 64, 64, 64],
    lastCC: -1,
    value: 0,
  }
}
export type Controller = ReturnType<typeof newController>
export function knobMessages(state: Controller, index: number, d: number) {
  if (index < 0 || index > 3 || !d) return []
  state.values[index] = clamp(state.values[index] + d, 0, 127)
  state.lastCC = index + 1
  state.value = state.relative ? (d > 0 ? 1 : 127) : state.values[index]
  return state.relative ? (Array(Math.min(127, Math.abs(d))).fill(state.value) as number[]) : [state.value]
}

export function setController(state: Controller, index: number, d: number) {
  if (index === 0) state.relative = d > 0
  if (index === 1) state.channel = clamp(state.channel + d, 1, 16)
  if (index === 2) state.octaveKeys = d < 0
}
