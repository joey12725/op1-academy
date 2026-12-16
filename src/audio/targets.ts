import { clamp, keyIndex, mod } from '../lib/music'
import { boxPreset, knobNames, type Patch, type Quad } from '../instrument/patches'

// The four icons on the original's destination stack. The code on the
// patch is the dial position, independent of which engine is loaded.
export const destinations = ['Engine', 'Pitch & volume', 'Effect', 'Envelope']
export const encoderNames = ['Blue', 'Green', 'White', 'Orange']
export const elementSources = ['Tilt', 'Input', 'Envelope', 'Level']
export const shapeNames = ['Sine', 'Saw', 'Exp', 'Square', 'Blip']
export const modulationState = () => ({
  cc: new Float32Array(128),
  tilt: 0,
  input: 0,
  tempo: 80,
  rate: 1,
  timeline: (seconds: number) => seconds,
})
export type Modulation = ReturnType<typeof modulationState>
export function lfoHz(p: Patch, bpm: number) {
  if (p.cycle && ['Tremolo', 'Value'].includes(p.lfo)) return bpm / (60 * p.cycle)
  return 0.07 + (p.mod[p.lfo === 'Random' ? 1 : 0] / 99) ** 2 * 22
}
export const routeGroup = (p: Patch, row = p.mod) => Math.round(row[p.lfo === 'Bender' ? 0 : 2] / 33)
export type Parameter = { name: string; slot: number; position: number; label: string }
export function parameters(p: Patch, group = routeGroup(p)): Parameter[] {
  const drum = p.engine === 'Drum' || p.engine === 'D-Box'
  const normal =
    group === 1
      ? ['Pitch', 'Volume']
      : group === 2
        ? knobNames[p.effect]
        : group === 3
          ? drum
            ? ['Attack', 'Mid', 'Release', 'Region']
            : ['Attack', 'Decay', 'Sustain', 'Release']
          : knobNames[p.engine]
  const shifted =
    group !== 0
      ? undefined
      : p.engine === 'D-Synth' || p.engine === 'D-Box'
        ? ['Pitch 2', 'Wave 2', 'Env 2', 'Cutoff']
        : p.engine === 'Sampler' || p.engine === 'Drum'
          ? ['Reverse', 'Fine in', 'Fine out', 'Gain']
          : undefined
  // Even wheel positions are the basic controls, odd positions are dimmed.
  const count = shifted ? 8 : normal.length
  return Array.from({ length: count }, (_, i) => {
    const slot = group === 1 ? 2 + i * 2 : shifted ? i : i * 2
    const dial = Math.floor(slot / 2)
    const name = shifted && i % 2 ? shifted[dial] : normal[shifted ? dial : i]
    return {
      name,
      slot,
      position: Math.round((i * 99) / (count - 1)),
      label: (slot % 2 ? 'Shift + ' : '') + encoderNames[dial] + ' · ' + name,
    }
  })
}
export function parameterIndex(p: Patch, row = p.mod, choices = parameters(p, routeGroup(p, row))) {
  return clamp(
    Math.round((row[p.lfo === 'Bender' ? 1 : 3] * (choices.length - 1)) / 99),
    0,
    choices.length - 1,
  )
}
export function parameter(p: Patch, row = p.mod) {
  const choices = parameters(p, routeGroup(p, row))
  return choices[parameterIndex(p, row, choices)]
}

export function midiRows(p: Patch) {
  return [p.mod, ...(p.extraCC ?? [])]
}
export function midiOptions(p: Patch) {
  return [0, 3, 2, 1].flatMap((group) => parameters(p, group).map((item) => ({ group, ...item })))
}
export function midiPositions(p: Patch): Quad {
  const choices = midiOptions(p)
  const rows = midiRows(p)
  return [0, 1, 2, 3].map((i) => {
    const row = rows[i]
    if (!row) return 0
    const group = routeGroup(p, row),
      selected = parameter(p, row)
    const j = choices.findIndex((item) => item.group === group && item.slot === selected.slot)
    return Math.round((99 * j) / (choices.length - 1))
  }) as Quad
}
export function setMidiPosition(p: Patch, i: number, value: number) {
  const choices = midiOptions(p)
  const row = midiRows(p)[i]
  if (!row) return
  const choice = choices[clamp(Math.round((value / 99) * (choices.length - 1)), 0, choices.length - 1)]
  row[2] = choice.group * 33
  row[3] = choice.position
}
export function turnTarget(p: Patch, i: number, d: number) {
  if (p.lfo === 'MIDI') {
    const size = midiOptions(p).length - 1
    setMidiPosition(p, i, (99 * (Math.round((midiPositions(p)[i] * size) / 99) + d)) / size)
  } else if (
    (p.lfo === 'Element' && i === 0) ||
    (p.lfo === 'Bender' ? i === 0 : i === 2 && p.lfo !== 'Tremolo')
  ) {
    p.mod[i] = clamp(Math.round(p.mod[i] / 33) + d, 0, 3) * 33
  } else if (p.lfo === 'Bender' ? i === 1 : i === 3 && (p.lfo === 'Element' || p.lfo === 'Value')) {
    const options = parameters(p)
    p.mod[i] = options[clamp(parameterIndex(p) + d, 0, options.length - 1)].position
  } else if (p.lfo === 'Crank' && i === 0) p.mod[0] = mod(p.mod[0] + d, 100)
  else if (p.lfo === 'Crank' && i === 3) return
  else p.mod[i] = clamp(p.mod[i] + d, 0, 99)
}

function randomStep(step: number, lane: number) {
  // A stable, independent sequence per encoder. Display and sound must
  // agree even when the OLED is running at a slower frame rate.
  let n = Math.imul(step + 1, 0x9e3779b1) ^ Math.imul(lane + 1, 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return (n ^ (n >>> 16)) / 2147483648
}
export function shapeValue(index: number, f: number) {
  switch (index) {
    case 1:
      return 2 * f - 1
    case 2:
      return Math.exp(-6 * f) * 2 - 1
    case 3:
      return f < 0.5 ? 1 : -1
    case 4:
      return f < 0.08 ? 1 : 0
    default:
      return Math.sin(f * Math.PI * 2)
  }
}
export function modulationValue(
  p: Patch,
  row: Quad,
  ctrl: Modulation,
  now: number,
  at: number,
  velocity: number,
  lane = 0,
) {
  const [a, , , e] = row
  const elapsed = Math.max(0, now - at)
  const cycles = (p.freeLfo ? now : elapsed) * lfoHz(p, ctrl.tempo)
  switch (p.lfo) {
    case 'MIDI':
      return ctrl.cc[clamp(Math.round(a), 0, 127)]
    case 'Bender':
      return clamp((e - 50) / 49, -1, 1) * (p.flipBend ? -1 : 1)
    case 'Crank':
      return Math.sin(((a - 50) * Math.PI) / 50)
    case 'Element': {
      switch (Math.round(a / 33)) {
        case 0:
          return ctrl.tilt
        case 1:
          return ctrl.input
        case 2: {
          const attack = 0.005 + (p.adsr[0] / 99) ** 2 * 1.5
          const sustain = p.adsr[2] / 99
          return elapsed <= attack
            ? elapsed / attack
            : sustain + (1 - sustain) * Math.exp(-(elapsed - attack) / (0.03 + (p.adsr[1] / 99) ** 2))
        }
        default:
          return velocity
      }
    }
    case 'Random': {
      const envelope =
        e < 50
          ? clamp(elapsed / (0.001 + (e / 50) ** 2 * 2))
          : Math.exp(-Math.max(0, elapsed - 0.012) / (0.03 + ((99 - e) / 49) ** 2 * 2))
      return randomStep(Math.floor(cycles), lane) * envelope
    }
    default:
      return shapeValue(p.shape, mod(cycles, 1))
  }
}
export function depth(row: Quad, p: Patch) {
  return row[p.lfo === 'Random' ? 0 : p.lfo === 'Bender' ? 2 : 1] / 99
}

export function modulationAmounts(p: Patch, row: Quad) {
  if (!p.modOn) return [0, 0, 0, 0]
  if (p.lfo === 'Tremolo') return [(row[1] - 50) * 1.7, (row[2] - 50) * 0.018, 0, 0]
  if (routeGroup(p, row) !== 1) return [0, 0, 0, 0]
  const all = p.lfo === 'Random'
  const pitch = parameter(p, row).slot === 2
  const amount = depth(row, p)
  return [pitch || all ? amount * 700 : 0, !pitch || all ? amount * 0.83 : 0, 0, 0]
}

export function needsControlClock(p: Patch) {
  return (
    p.modOn &&
    (p.lfo === 'Value' || p.lfo === 'Random' || (p.lfo === 'Element' && Math.round(p.mod[0] / 33) === 2)) &&
    routeGroup(p) !== 1
  )
}

// Control-rate routes operate on a temporary view, never the saved patch.
// A fresh attack samples envelope and slice boundaries once. Continuous
// destinations (filter, waveform mix, effects) are resampled while held.
export function soundingPatch(
  p: Patch,
  ctrl: Modulation,
  now: number,
  at: number,
  note: number,
  velocity: number,
) {
  if (!p.modOn || p.lfo === 'Tremolo') return p
  if (p.lfo !== 'MIDI' && routeGroup(p) === 1) return p
  const result = { ...p }
  const idx = keyIndex(note)
  const move = (group: number, slot: number, delta: number) => {
    if (!delta) return
    const i = Math.floor(slot / 2),
      shift = !!(slot % 2)
    const change = (v: Quad, n = delta) => {
      v[i] = clamp(v[i] + n, 0, 99)
    }
    if (group === 3) {
      if (result.adsr === p.adsr) result.adsr = [...p.adsr]
      change(result.adsr)
    } else if (group === 2) {
      if (result.fx === p.fx) result.fx = [...p.fx]
      change(result.fx)
    } else if (p.engine === 'D-Box') {
      if (result.box === p.box) {
        result.box = p.box?.slice() ?? Array.from({ length: 24 }, (_, i) => boxPreset(i))
        const box = result.box[idx]
        result.box[idx] = { main: [...box.main], second: [...box.second] }
      }
      const box = result.box![idx]
      change(shift ? box.second : box.main)
    } else if (p.engine === 'Drum') {
      if (result.slices === p.slices) {
        result.slices = p.slices.slice()
        result.slices[idx] = { ...p.slices[idx] }
      }
      const s = result.slices[idx]
      if (i === 0) {
        if (shift) s.reverse = delta > 0
        else s.pitch = clamp(s.pitch + delta * 0.48, -24, 24)
      } else if (i === 1) s.start = clamp(s.start + delta * (shift ? 0.0001 : 0.01), 0, s.end - 0.001)
      else if (i === 2) s.end = clamp(s.end + delta * (shift ? 0.0001 : 0.01), s.start + 0.001, 1)
      else if (shift) s.gain = clamp(s.gain + delta * 0.015, 0, 1.5)
      else s.mode = clamp(Math.round(s.mode + delta * 0.02), 0, 2)
    } else if (shift && !(p.engine === 'Sampler' && (i === 1 || i === 2))) {
      if (result.alt === p.alt) result.alt = [...p.alt]
      change(result.alt)
    } else {
      if (result.params === p.params) result.params = [...p.params]
      change(result.params, shift ? delta * 0.01 : delta)
    }
  }
  for (const row of p.lfo === 'MIDI' ? midiRows(p) : [p.mod]) {
    const group = routeGroup(p, row)
    if (group === 1) continue
    const choices = p.lfo === 'Random' ? parameters(p, group) : [parameter(p, row)]
    for (const { slot } of choices) {
      // Random mustn't spontaneously switch drum playback modes or reverse
      // a slice, but its continuous controls can all move together.
      if (
        p.lfo === 'Random' &&
        group === 0 &&
        ((p.engine === 'Drum' && (slot === 1 || slot === 6)) || (p.engine === 'Sampler' && slot === 1))
      )
        continue
      const v = modulationValue(p, row, ctrl, now, at, velocity, slot)
      move(group, slot, v * depth(row, p) * 50)
    }
  }
  if (p.engine === 'Sampler' && result.params !== p.params) {
    const a = result.params
    a[3] = Math.max(0.1, a[3])
    a[0] = clamp(a[0], 0, a[3] - 0.1)
    a[1] = clamp(a[1], a[0], a[3])
    a[2] = clamp(a[2], a[1], a[3])
  }
  return result
}
