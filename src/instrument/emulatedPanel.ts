import { clamp, colorFor, LOW, mod, whites, type Voice } from '../lib/music'
import { currentNames } from './noteNames'
import { liveHands } from './demonstration'
import type { PracticeInput } from './entryPractice'
import type { SceneState } from './model'

// GPIO positions from op1emu's gui/ui.json (MIT). The surface calls the USB/COM key Album.
const banks = [
  [
    'help',
    'tempo',
    'synth',
    'drum',
    'tape',
    'mixer',
    't1',
    't2',
    't3',
    't4',
    'lift',
    'drop',
    'split',
    'n1',
    'n3',
    'n5',
  ],
  ['s4', 's5', 's6', 's7', 's8', 'seq', 'n10', 'n13', 'n15', 'n17', 'n20', 'n22', 'n7', 'n9', 'n11', 'n12'],
  [
    'n8',
    'rec',
    'play',
    'stop',
    'left',
    'right',
    'shift',
    'n0',
    'n2',
    'n4',
    'n6',
    'mic',
    'album',
    's1',
    's2',
    's3',
  ],
  ['n14', 'n16', 'n18', 'n19', 'n21', 'n23'],
]
export const panelPins = new Map<string, [number, number]>()
banks.forEach((ids, i) => ids.forEach((id, pin) => panelPins.set(id, [i + 3, pin])))
for (let k = 0; k < 4; k++) panelPins.set('k' + k, [2, 12 + k])
const pins = [8, 10, 4, 6]
const phases = [0, 2, 3, 1]
export type PanelMessage =
  | { type: 'key'; bank: number; pin: number; down: boolean; delay?: number }
  | { type: 'volume'; value: number }
  | { type: 'tilt'; x: number; y: number; z: number }

export class EmulatedPanel {
  held = new Map<string, string>()
  voice: Voice = 'synth'
  volume = 95
  angles = [0, 0, 0, 0, 0]
  private phase = [0, 0, 0, 0]
  private emit: (m: PanelMessage) => void
  constructor(emit: (m: PanelMessage) => void) {
    this.emit = emit
  }
  get pressed() {
    return new Set(this.held.values())
  }
  private edge(key: string, down: boolean) {
    const coords = panelPins.get(key)
    if (!coords) return
    if (down && (key === 'synth' || key === 'drum')) this.voice = key
    this.emit({ type: 'key', bank: coords[0], pin: coords[1], down })
  }
  hold = (key: string, down: boolean, source: string) => {
    const previous = this.held.get(source)
    if (previous && (!down || previous !== key)) {
      this.held.delete(source)
      if (!this.pressed.has(previous)) this.edge(previous, false)
    }
    if (down && panelPins.has(key)) {
      if (!this.pressed.has(key)) this.edge(key, true)
      this.held.set(source, key)
    }
  }
  restore() {
    if (!this.pressed.has('album')) this.edge('album', false)
    for (const key of this.pressed) this.edge(key, true)
    this.setVolume(this.volume)
  }
  release = () => {
    const pressed = this.pressed
    this.held.clear()
    for (const key of pressed) this.edge(key, false)
  }
  input = (event: PracticeInput) => {
    if ('reset' in event) this.release()
    else if ('dial' in event) this.turn(event.dial, event.delta)
    else this.hold(event.key, event.down, event.source)
  }
  setVolume = (value: number) => {
    this.volume = clamp(Math.round(value), 0, 255)
    this.angles[4] = ((this.volume - 128) / 128) * 2.5
    this.emit({ type: 'volume', value: this.volume })
  }
  turn = (index: number, delta: number) => {
    if (index === 4) return this.setVolume(this.volume + delta * 5)
    if (!Number.isInteger(index) || index < 0 || index > 3 || !Number.isFinite(delta)) return
    const steps = clamp(Math.round(delta), -64, 64)
    this.angles[index] += (steps * Math.PI) / 16
    for (let n = 0; n < Math.abs(steps); n++) {
      this.phase[index] = mod(this.phase[index] + Math.sign(steps), 4)
      const bits = phases[this.phase[index]]
      for (let b = 0; b < 2; b++)
        this.emit({ type: 'key', bank: 2, pin: pins[index] + b, down: !!(bits & (2 - b)), delay: n * 3 })
    }
  }
  tilt = (angle: number) => {
    const rad = (clamp(angle, -90, 90) * Math.PI) / 180
    this.emit({
      type: 'tilt',
      x: Math.round(512 * Math.sin(rad)),
      y: 0,
      z: Math.round(512 * Math.cos(rad)),
    })
  }
  pose(panel: HTMLCanvasElement, hands: boolean, notes: boolean): SceneState {
    const pressed = this.pressed
    const indices = Array.from(pressed)
      .filter((k) => /^n\d+$/.test(k))
      .map((k) => Number(k.slice(1)))
    const pose: SceneState = {
      panel,
      angles: this.angles,
      pressed,
      gestures: hands ? liveHands(indices) : [],
      marks: new Map(),
      lit: [],
      fixedFrame: true,
      pitch: 0.25,
      yaw: 0,
      zoom: 1,
    }
    for (let i = 0; i < 24; i++) {
      const active = pressed.has('n' + i)
      if (active || notes)
        pose.marks.set(i, {
          active,
          label: notes ? currentNames().noteName(LOW + i, false) : '',
          color: active ? colorFor(LOW + i, this.voice) : whites.includes(i) ? '#f7f7f5' : '#24252a',
        })
    }
    return pose
  }
}
