import { dualEnvelope, dualMix } from '../audio/dual'
import { clamp, keyIndex } from '../lib/music'
import type { DisplayState } from './machine'
import { sheet } from './panelLayers'
import {
  badge,
  black,
  blue,
  box,
  dim,
  dot,
  draw,
  green,
  grey,
  plot,
  red,
  text,
  violet,
  white,
  type Pen,
  type Vertex,
} from './oled'

function at(x: number, y: number, v: number, r: number, span = 5.25): Vertex {
  const theta = (v - 0.5) * span
  return [x + r * Math.sin(theta), y - r * Math.cos(theta)]
}

function plate(c: Pen, drum: boolean) {
  for (const y of [3, 75]) {
    box(c, 4, y, 182, 69, dim, 1.25)
    for (const x of [65, 119])
      plot(
        c,
        [
          [x, y + 2],
          [x, y + 67],
        ],
        dim,
        1.3,
      )
    for (let j = 0; j <= 11; j++)
      for (const x of [89, 102])
        plot(
          c,
          [
            [x, y + 12 + j * 4.6],
            [x + 5, y + 12 + j * 4.6],
          ],
          grey,
          1,
        )
    if (y === 3 && !drum) continue
    for (let j = 0; j < 15; j++)
      plot(c, [at(35, y + 37, j / 14, 15), at(35, y + 37, j / 14, 19)], grey, 1.1)
  }
  box(c, 190, 3, 126, 109, dim, 1.3)
  text(c, 'MODE', 204, 10, 6, white, 'left', 22, 1.1)
  text(c, 'FILTER', 310, 10, 6, white, 'right', 26, 1.1)
  for (let j = 0; j <= 24; j++) {
    const n = j / 24
    plot(c, [at(254, 69, n, 31, 4.2), at(254, 69, n, 38, 4.2)], grey, 1.2)
    if (j % 4 === 0) badge(c, String(1 + j / 4), ...at(254, 69, n, 52, 4.2), 13, 12, red)
  }
  text(c, 0, 254, 103, 7, grey, 'center')
  box(c, 190, 115, drum ? 74 : 126, 30, dim, 1.25)
  if (drum)
    for (let j = 0; j < 24; j++)
      box(c, 268 + (j % 6) * 8.4, 116 + Math.floor(j / 6) * 7.35, 6, 5, '#8a5133', 1)
}
function pointer(c: Pen, x: number, y: number, v: number, col: string) {
  dot(c, x, y, 11, black, col, 1.2)
  plot(c, [at(x, y, v, 3), at(x, y, v, 10)], col, 1.7)
}
export function drawDual(c: Pen, m: DisplayState, time: number) {
  const drum = m.patch.engine === 'D-Box'
  const first = drum ? m.dbox.main : m.patch.params
  const second = drum ? m.dbox.second : m.patch.alt
  const panel = sheet(c, drum ? 'dbox' : 'dsynth')
  const active = +m.shift
  c.save()
  c.translate(16, 16)
  c.scale(0.9, 0.9)
  if (panel) panel.paint('static')
  else plate(c, drum)
  for (const [i, row] of [first, second].entries()) {
    const offset = i * 72
    const tone = drum ? green : i ? blue : violet
    const [a, b, d] = row.map((n) => n / 99)
    c.save()
    if (i !== active) c.globalAlpha = 0.39
    if (panel) {
      if (i) panel.paint('w2_1_', white)
      else panel.paint('w1_1_')
      if (drum && i === 1) for (const group of [23, 24, 25]) panel.paint(group)
      if (!drum) panel.paint(i ? 'g468' : 'g349')
    } else {
      text(c, i + 1, 10, 11 + offset, 9, tone)
      text(c, 'DECAY', 126, 12 + offset, 5.8, grey, 'left', 22, 1)
      text(c, 'LONG', 180, 12 + offset, 5.8, grey, 'right', 20, 1)
      text(c, 'SHORT', 126, 65 + offset, 5.8, grey, 'left', 23, 1)
      text(c, 'ATTACK', 181, 65 + offset, 5.8, grey, 'right', 24, 1)
    }
    const value = Math.round((a - 0.5) * 66)
    if (!i)
      text(c, (value > 0 ? '+' : '') + value, drum ? 50 : 61, 11, 8.7, drum ? blue : violet, 'right', 31)
    if (!i && !drum) {
      for (let j = 0; j < 2; j++) {
        const strength = dualEnvelope(row[0], j)
        const base = 33 + (j ? 10 : -6)
        plot(
          c,
          [
            [14, base],
            [23, base],
            [34, base - 10 * strength],
            [45, base],
            [55, base],
          ],
          j ? blue : violet,
          1.55,
        )
      }
    } else pointer(c, 35, 40 + offset, a, blue)
    c.translate(0, offset)
    if (panel) {
      for (let symbol = 0; symbol < 3; symbol++) panel.shift('o' + (i + 1) + 'w' + symbol, 0, -offset, tone)
    } else draw(c, 'M74 64q2-5 4-1t4-1 M74 41v-5h4v5h4v-5 M74 16v-5l8 5', tone, 1.2)
    box(c, 90, 60 - b * 51, 16, 7, tone, 1.5, black)
    plot(
      c,
      [
        [94, 63.5 - b * 51],
        [102, 63.5 - b * 51],
      ],
      tone,
      1.4,
    )
    for (let j = 0; j < 4; j++) dot(c, 130, 46 - j * 6, 1.65, d >= (j + 1) / 4 ? white : dim)
    pointer(c, 153, 39, d, white)
    c.restore()
  }
  const mix = dualMix(first[3])
  const outer = first[3] / 99,
    inner = second[3] / 99
  const x = 254,
    y = 69
  dot(c, x, y, 27.5, black, m.shift ? dim : white, 1.4)
  dot(c, x, y, 14, black, m.shift ? white : dim, 1.45)
  dot(c, 198, 10, 2, m.shift ? dim : blue)
  dot(c, 282, 10, 2, m.shift ? blue : dim)
  for (const [n, v] of [outer, inner].entries()) {
    const r = n ? 13 : 27
    plot(c, [at(x, y, v, r - 8), at(x, y, v, r)], active === n ? red : '#743144', 1.8)
  }
  if (drum) {
    const k = keyIndex(m.current)
    box(c, 268 + (k % 6) * 8.4, 116 + Math.floor(k / 6) * 7.35, 6, 5, red, 1, red)
  }
  const width = drum ? 68 : 120
  const f = 2 + mix.zone * 0.25
  const phase = time * (m.keys.size ? 5 : 0.5)
  plot(
    c,
    Array.from({ length: 36 }, (_, j): Vertex => {
      const t = j / 35
      const mod = Math.sin(phase + t * 13 + second[1] * 0.03)
      const wave = Math.sin(f * t * 6.28 + phase + mod * mix.pitch) * (0.64 + mix.amplitude * mod * 0.36)
      const amp = drum ? Math.exp(-Math.abs(t - 0.31) * 14) : 1
      return [193 + width * t, 130 + 11 * clamp(wave * amp, -1, 1)]
    }),
    drum ? green : violet,
    1.55,
  )
  c.restore()
}
