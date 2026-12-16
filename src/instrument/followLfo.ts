import {
  modulationState,
  midiRows,
  routeGroup,
  parameter,
  soundingPatch,
  type Modulation,
} from '../audio/targets'
import type { Patch } from './patches'
import type { DisplayState } from './machine'
import { keyIndex, mod } from '../lib/music'

// The example's note, tilt and CCs are synthesized here. They have no
// connection to attached devices and never touch the instrument's inputs.
export function practiceInput(ctrl: Modulation, p: Patch, t: number) {
  const ph = (t * Math.PI * 2) / 1.6
  ctrl.tilt = Math.sin(ph)
  ctrl.input = 0.45 - 0.45 * Math.cos(ph)
  if (p.lfo === 'MIDI')
    midiRows(p).forEach(([cc], i) => {
      ctrl.cc[cc] = 0.5 - 0.5 * Math.cos(ph + i * 0.6)
    })
}
export function followPanel(p: Patch, dial: number = 0) {
  if (!p.modOn || p.lfo === 'Tremolo') return
  const row = p.lfo === 'MIDI' ? (midiRows(p)[dial] ?? p.mod) : p.mod
  const group = routeGroup(p, row)
  if (group === 1) return
  const tab = group === 0 ? 0 : group === 3 ? 1 : 2
  const target = parameter(p, row)
  const label = tab === 0 ? p.engine : tab === 1 ? 'Envelope' : p.effect
  const title = 'T' + (tab + 1) + ' · ' + label
  return {
    tab,
    title,
    shift: !!(target.slot % 2) && p.lfo !== 'Random',
    dial: Math.floor(target.slot / 2),
    detail: p.lfo === 'Random' ? 'All controls' : target.label,
  }
}
export function followLfo(m: DisplayState, seconds: number, ctrl = modulationState()) {
  const view = followPanel(m.patch, m.activeDial)
  if (!view) return
  ctrl.tempo = m.tempo
  practiceInput(ctrl, m.patch, seconds)
  const at = seconds - mod(seconds + 1e-7, 1.6)
  const patch = soundingPatch(m.patch, ctrl, seconds, at, m.current, 0.74)
  const idx = keyIndex(m.current)
  const display: DisplayState = {
    ...m,
    tab: view.tab,
    shift: view.shift,
    activeDial: view.dial,
    patch,
    dbox: patch.box?.[idx] ?? m.dbox,
    slice: patch.slices[idx],
  }
  return { display, label: view.title + ' · ' + (view.tab === 2 && !patch.fxOn ? 'Bypassed' : view.detail) }
}
