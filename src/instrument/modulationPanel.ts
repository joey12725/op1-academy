import { parameter, routeGroup, midiRows } from '../audio/targets'
import { mod } from '../lib/music'
import type { DisplayState } from './machine'
import type { Lfo, Patch } from './patches'
import { sheet, type Layers } from './panelLayers'
import { blue, green, white, red, grey, led, tau, dot, plot, text, type Vertex, type Pen } from './oled'

const plates: Record<Lfo, string> = {
  Value: 'singlelfo',
  Tremolo: 'duallfo',
  Element: 'reroutelfo',
  Random: 'rndlfo',
  Bender: 'bendlfo',
  Crank: 'cranklfo',
  MIDI: 'midilfo',
}
function speed(a: Layers, p: Patch, phase: number, dual = false) {
  const x = dual ? 53 : 39.5,
    y = dual ? 77 : 74.5
  a.paint('blueanim')
  if (p.cycle) text(a.c, p.cycle, x, y, 17, blue, 'center', 42)
  else {
    // Like the speed marks in the manual, the speed setting is visible
    // between notes. A moving marker follows the oscillator itself.
    const angle = (p.mod[0] / 99 - 0.5) * Math.PI * 1.65
    const dial = a.items('speedb')
    for (const i of dial.slice(0, -1)) a.paint(i)
    a.turn(dial.at(-1), x, y, angle + Math.PI)
    dot(a.c, x + Math.sin(phase) * 21, y - Math.cos(phase) * 21, 1.45, blue)
  }
}
function destination(m: DisplayState, useFree = false) {
  const drum = m.kind === 'drum'
  const key = [drum ? 'drum' : 'synth', 'other', 'fx', drum ? 'dynaenv' : 'adsr'][routeGroup(m.patch)]
  if (useFree && key !== 'other' && m.patch.freeLfo) return key + 'f'
  if (key === 'synth' && ['Value', 'Random', 'Element'].includes(m.patch.lfo)) return 'synth_1_'
  return key
}
function slotRing(a: Layers, p: Patch) {
  a.paint('redanim')
  a.paint('redbase')
  a.paint('reda')
  a.paint('redb')
  const angle = Math.PI - (parameter(p).slot * tau) / 8
  dot(a.c, 279 + 19.5 * Math.cos(angle), 74.5 + 19.5 * Math.sin(angle), 6.45, 'transparent', white, 1.5)
}
function value(a: Layers, m: DisplayState, phase: number) {
  const p = m.patch,
    c = a.c,
    element = p.lfo === 'Element'
  c.translate(0, element ? 0 : 7)
  a.paint('static')
  if (element) {
    a.paint('blueanim')
    a.paint(['gforce', 'input', 'adsrin', 'otherin'][Math.round(p.mod[0] / 33)], blue)
    for (const i of [8, 9, 10, 11, 12, 17, 19, 29]) a.paint(i)
  } else {
    speed(a, p, phase)
    for (const i of [8, 9, 10, 14, 15, 16, 17, 19, 20]) a.paint(i)
  }
  a.paint('greenanim')
  text(c, Math.round(p.mod[1]), 111, 74.5, 16, green, 'center', 24)
  a.paint('whiteanim')
  const key = destination(m, true)
  if (key === 'other' && !element) {
    const other = sheet(c, 'reroutelfo')
    if (other) other.paint('other', grey)
    else text(c, 'P V', 192, 74, 10, grey, 'center')
  } else a.paint(key)
  slotRing(a, p)
}

function tremolo(a: Layers, m: DisplayState, phase: number) {
  const c = a.c,
    p = m.patch
  a.paint('static')
  speed(a, p, phase, true)
  for (const part of ['vib', 'trem0', 'trem1', 'trem2', 'redanim', 'redanimshift']) a.paint(part)
  text(c, p.mod[1] - 50, 152, 38, 16, green, 'center', 26)
  text(c, p.mod[2] - 50, 152, 112, 16, white, 'center', 26)
  const e = p.mod[3] / 99
  const left = 22 + Math.max(0, e - 0.5) * 64,
    right = 22 + Math.max(0, 0.5 - e) * 64
  plot(
    c,
    [
      [249.5, left],
      [284.5, right],
    ],
    red,
    1.5,
  )
  a.shift('envstart', 0, left - 22)
  a.shift('envend', 0, right - 22)
  a.paint(['sin', 'saw', 'exp', 'sqr', 'blip'][p.shape])
  dot(c, 249 + mod(phase / tau, 1) * 35, 135, 1.6, red)
}

function random(a: Layers, m: DisplayState, phase: number) {
  const p = m.patch,
    c = a.c
  c.translate(-7, 5)
  for (const i of ['static', 'blueanim', 'graphstart', 'graphend', 'whiteanim', 'redanim', 9, 17])
    a.paint(i)
  text(c, p.mod[0], 34, 75, 17, blue, 'center', 22)
  const position = (57 * p.mod[1]) / 99
  plot(
    c,
    [
      [94, 35],
      [94 + position, 35],
    ],
    green,
  )
  a.shift('greendot', 94 + position, 35)
  const points: Vertex[] = [[87, 75]]
  const step = Math.floor(phase / tau)
  for (let i = 0; i < 6; i++) {
    const y = 75 + Math.round(Math.sin((i + step) * 82.14) * 2) * 3.8
    points.push([94 + i * 9.6, y], [102 + i * 9.6, y])
  }
  plot(c, [...points, [157, 75]], green, 1.5)
  const target = destination(m)
  if (target === 'other') sheet(c, 'reroutelfo')?.shift('other', 12, -41, green)
  else a.paint(target, green)
  const e = p.mod[3] / 99
  const u = Math.max(0, 0.5 - e) * 52,
    v = Math.max(0, e - 0.5) * 52
  plot(
    c,
    [
      [191, 98 + u],
      [219, 98 + v],
    ],
    red,
  )
  a.shift('envstart', 0, u)
  a.shift('envend', 0, v)
}

function midi(a: Layers, m: DisplayState) {
  const c = a.c,
    p = m.patch,
    routes = midiRows(p)
  const centers = [42.9, 121, 199.5, 278.9]
  // The remaining static strokes spell CC1–CC4. Rebuild those in the same font
  // for non-default controllers without leaving the old characters underneath.
  for (const child of a.items('static').slice(0, 4)) a.paint(child)
  for (let i = 0; i < 4; i++) {
    const row = routes[i],
      cc = row?.[0] ?? i + 1
    c.save()
    if (!row) c.globalAlpha *= 0.42
    // Draw the actual controller numbers, including non-default routings.
    const x = centers[i]
    a.paint(33 + i)
    text(c, 'CC' + cc, x, 109, 18, led[i], 'center', 50)
    const number = row ? routeGroup(p, row) : 0
    const drum = m.kind === 'drum'
    const j = [drum ? 2 : 1, 5, 0, drum ? 4 : 3][number]
    a.paint(1 + 6 * i + j, led[i])
    const angle = ((row ? parameter(p, row).slot : 0) * Math.PI) / 7
    a.turn('pin' + i, x, 44.5, angle)
    a.paint('base' + i)
    a.paint(37 + i)
    a.paint(41 + i, led[i])
    c.restore()
  }
}

export function modulationPanel(c: Pen, m: DisplayState, phase: number) {
  const p = m.patch,
    values = p.mod
  const a = sheet(c, plates[p.lfo])
  if (!a) return false
  c.save()
  switch (p.lfo) {
    case 'Crank': {
      const angle = (tau * values[0]) / 100
      a.paint('rubber', blue)
      a.paint(1)
      a.turn('wheel', 186, 81, angle * 0.48)
      a.paint(destination(m))
      a.turn('crank', 81, 80.5, angle)
      text(c, values[1], 271, 79, 17, green, 'center', 24)
      break
    }
    case 'Bender': {
      a.paint('dots')
      a.turn(2, 89.5, 79.5, (-parameter(p).slot * tau) / 8)
      a.paint(destination(m))
      a.paint('static')
      a.paint(p.flipBend ? 'upper_stop' : 'lower_stop')
      a.turn('bend', 203.2, 79.5, (values[3] - 50) * 0.006 * (p.flipBend ? -1 : 1))
      text(c, values[2], 294, 21, 20, white, 'center', 26)
      break
    }
    case 'MIDI':
      midi(a, m)
      break
    case 'Tremolo':
      tremolo(a, m, phase)
      break
    case 'Random':
      random(a, m, phase)
      break
    default:
      value(a, m, phase)
  }
  c.restore()
  return true
}
