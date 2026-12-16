import type { Fx, Quad } from './patches'
import { sheet, type Layers } from './panelLayers'
import { clamp, mod } from '../lib/music'
import { blue, green, grey, red, white, plot, text, type Pen } from './oled'

const plates: Partial<Record<Fx, string>> = { Nitro: 'ftwo', Punch: 'mllp', CWO: 'bode', Phone: 'ptch' }

export function effectPanel(c: Pen, name: Fx, values: Quad, t: number, level: number) {
  const id = plates[name]
  if (!id) return false
  const a = sheet(c, id)
  if (!a) return false
  const [freq, second, third, fourth] = values
  const signal = clamp(level)
  c.save()
  switch (name) {
    case 'Nitro':
      c.translate(0, 9)
      road(a, values, t, signal)
      break
    case 'CWO':
      c.translate(0, 2)
      cow(a, values, t, signal)
      break
    case 'Phone': {
      c.translate(0, 1)
      a.paint('static')
      for (let i = 2; i <= 7; i++) a.paint(i)
      const pulse = Math.cos(t * (3 + third / 12))
      a.shift('chip', 0, -signal * pulse * 1.8)
      a.shift('pot', 0, -freq * 0.022)
      a.shift('mic', 0, -signal * Math.sin(t * (2 + second * 0.025)) * 3)
      a.shift('speaker', 0, -signal * pulse * fourth * 0.036)
      const noise = a.items('noise')
      for (const [i, n] of noise.entries())
        if ((i + Math.floor(t * 6)) % noise.length <= Math.ceil(noise.length * signal)) a.paint(n)
      a.turn('blue', 40, 60.6, (freq * Math.PI) / 99)
      a.paint('bluebase')
      label(a, second, 40.5, 123, grey)
      label(a, third, 279, 54, grey)
      label(a, fourth, 279, 123, grey)
      break
    }
    case 'Punch': {
      c.translate(0, 2)
      a.paint('static')
      const jab =
        Math.max(0, Math.sin(t * (3.5 + 0.07 * third))) ** 10 *
        (0.24 + 0.0076 * fourth) *
        (0.58 + 0.42 * signal)
      const lift = -jab * 4 + signal * 1.3 * Math.sin(t * (5 + 0.02 * second))
      for (let i = 0; i < 10 * clamp(signal + jab); i++) a.paint('g' + i)
      a.paint('lbody')
      a.shift('ubody', 0, lift)
      a.shift('head', -1.7 * jab, lift)
      a.shift('lglove', -2 * jab, lift * 0.6)
      a.shift('rglove', 10 * jab, lift - jab * 17)
      if (jab > 0.11 || signal > 0.4) a.shift('pow', -1.7 * jab, lift)
      for (const i of [9, 10, 11, 12, 15]) a.paint(i)
      a.turn('blue', 41, 63, (freq * Math.PI) / 99)
      a.paint('bluebase')
      label(a, second, 40.5, 122, green)
      label(a, third, 271.5, 53, white)
      label(a, fourth, 271.5, 122, red)
      break
    }
  }
  c.restore()
  return true
}
function label(a: Layers, v: number, x: number, y: number, ink: string) {
  text(a.c, String(Math.round(v)).padStart(2, '0'), x, y, 39.5, ink, 'center', 49, 1.55)
}
function road(a: Layers, v: Quad, t: number, signal: number) {
  const [low, follow, res, high] = v
  // Two interleaved sets of sixteen rows. Bring each new row in at
  // the horizon. Leave the panel and the two needles fixed to the dash.
  a.paint('static')
  a.paint('town')
  const phase = mod(t * (4 + follow * 0.08), 16)
  const redRows = a.items(1),
    blueRows = a.items(2)
  for (const [i, r] of blueRows.entries()) {
    a.paint(redRows[i])
    const row = mod(i - phase, 16)
    const extent = signal * (0.54 + 0.44 * Math.cos(row * 0.4)) + 0.002 * follow
    a.paint(r, { alpha: 0.36 + 0.63 * extent })
    const pixels = a.items(r)
    for (const [j, p] of pixels.entries()) {
      const brightness = Math.cos((i / 15 + phase / 8) * Math.PI * 2 + j * 0.8)
      if (brightness > 0.42 - signal * 0.32) a.paint(p, { alpha: 0.53 + 0.46 * signal, stroke: green })
    }
  }
  for (const i of [3, 6, 7, 10, 11, 13, 14]) a.paint(i)
  a.turn(4, 39, 67, (Math.PI * low) / 99)
  a.paint(5)
  a.turn(8, 274, 67, (Math.PI * high) / 99)
  a.paint(9)
  a.turn('ffmeter', 70, 132, (follow - 49.5) * 0.016)
  a.paint('ffbase')
  // Preserve the anchor of the gear lever on its boot as it tips.
  for (let i = 0; i < 3; i++) a.paint('g' + i)
  for (let i = 3; i < 6; i++) a.turn('g' + i, 158, 124, (res - 49.5) * 0.008)
}
function cow(a: Layers, v: Quad, t: number, signal: number) {
  const [frequency, delay, feedback, side] = v
  const phase = t * (1.8 + 0.09 * frequency)
  const body = a.items('cwo')
  for (const [i, path] of body.entries()) {
    if (i < 11 || i > 22) a.turn(path, 104, 40, 0.04 * signal * Math.sin(t * 3))
    else if (i === 19 || i === 20 || i === 22) a.turn(path, 237, 62, 0.06 * signal * Math.sin(t * 4.8))
    else a.paint(path)
  }
  const detail = a.items('static')
  for (const [i, p] of detail.entries()) {
    if (i === 12 || i === 21 || i === 23) continue
    a.paint(p)
  }
  a.turn(13, 29, 38, (Math.PI * frequency) / 99)
  a.paint(14)
  for (let i = 0; i < 7; i++) a.paint('b' + i, { alpha: 0.25 + 0.75 * mod(t * 2 - i / 7, 1) })
  const wire = [blue, green, red, white]
  for (let i = 0; i < 14; i++) a.paint('m' + i, wire[(i + Math.floor(phase)) % 4])
  a.turn('ggroup', 148.5, 78.5, phase * (0.4 + delay / 60))
  a.paint(28)
  for (let j = 0; j < 10; j++) if (j < side / 9.9) a.paint('r' + j)
  for (let j = 0; j < 6; j++) if (j < side / 16.5) a.paint('rr' + j)
  a.paint(2)
  const c = a.c
  for (let i = 0; i <= 12; i++) a.shift('xx' + i, mod(i * 23 - t * (4 + frequency / 8), 248), 0)
  const spread = 3 + delay * 0.034
  for (let i = 0; i < 4; i++) {
    const dx = (i - 1.5) * spread
    plot(
      c,
      [
        [82 + dx, 84],
        [82 + dx * 0.28, 96],
      ],
      green,
      1.45,
    )
    plot(
      c,
      [
        [82 + dx * 0.28, 100],
        [82 + dx, 112],
      ],
      green,
      1.45,
    )
  }
  plot(
    c,
    [
      [73, 98],
      [91, 98],
    ],
    blue,
    1.6,
  )
  text(c, String(Math.round(delay)).padStart(2, '0'), 29, 80.5, 27, green, 'center', 33, 1.55)
  text(c, String(Math.round(feedback)).padStart(2, '0'), 29, 133.5, 27, white, 'center', 33, 1.55)
}
