import { waveIdentity } from '../audio/dna'
import { sheet, type Layers } from './panelLayers'
import { dot, grey, plot, type Pen } from './oled'
import type { Quad } from './patches'

// Bounds in the drawing sheet's local coordinate system. Each symbol
// has to be centred separately before it can be mirrored.
const offsets = [
  [33, 124],
  [39, 120],
  [41, 116],
  [41, 114],
  [40, 114],
  [41, 114],
  [40, 114],
  [40, 114],
  [39, 116],
  [40, 116],
  [41, 115],
  [41, 115],
  [40, 117],
  [42, 119],
  [40, 115],
  [41, 116],
  [39, 115],
  [39, 115],
  [39, 116],
  [39, 116],
  [39, 116],
  [40, 113],
  [38, 116],
  [38, 115],
  [46, 121],
  [40, 117],
]

function shape(
  c: Pen,
  p: Layers | undefined,
  n: number,
  x: number,
  y: number,
  size: number,
  angle: number,
) {
  c.save()
  c.translate(x, y)
  c.rotate(angle)
  c.scale(size / 57, size / 57)
  if (p) {
    const name = 's' + n + ([0, 2, 3].includes(n) ? '_1_' : [9, 17].includes(n) ? '_2_' : '')
    const [cx, cy] = offsets[n]
    p.shift(name, -cx, -cy, grey)
  } else {
    const num = 1 + (n % 4)
    for (let j = 0; j < num; j++) {
      const r = 28 - 6 * j
      switch (Math.floor(n / 4) % 4) {
        case 0:
          dot(c, 0, 0, r, 'transparent', grey, 1.3)
          break
        case 1:
          plot(
            c,
            [
              [-r, 0],
              [0, -r],
              [r, 0],
              [0, r],
              [-r, 0],
            ],
            grey,
            1.4,
          )
          break
        case 2:
          plot(
            c,
            [
              [-r, -28],
              [r, 28],
              [-r, 28],
              [r, -28],
            ],
            grey,
            1.4,
          )
          break
        case 3:
          plot(
            c,
            [
              [-28, -r],
              [-r, 0],
              [0, r],
              [r, 0],
              [28, -r],
            ],
            grey,
            1.4,
          )
      }
    }
  }
  c.restore()
}
export function dnaPanel(c: Pen, v: Quad, phase: number) {
  const [blue, green, white, orange] = v
  const {
    motifs: [left, middle, right],
  } = waveIdentity(green)
  const a = blue / 99,
    d = white / 99,
    e = orange / 99
  const p = sheet(c, 'id')
  for (const sign of [-1, 1]) {
    c.save()
    c.translate(160, 80)
    c.scale(sign, 1)
    const wobble = e * Math.sin(phase * 1.8 + middle) * 0.08
    if (!left) {
      for (let j = 0; j < 4; j++) {
        const y = 44
        const r = 44 - j * 10 + (a - 0.58) * 12
        for (const s of [1, -1]) {
          plot(
            c,
            [
              [r, s * y],
              [0, s * (y - r * (0.93 + wobble))],
            ],
            grey,
            1.5,
          )
        }
      }
      const w = 12 + 14 * d + middle * 0.18
      plot(
        c,
        [
          [64, -45],
          [129, 20],
          [96, 46],
          [63, 16],
          [126, -45],
        ],
        grey,
        1.65,
      )
      for (const y of [-11, 7]) {
        plot(
          c,
          [
            [96, y - w],
            [96 + w, y],
            [96, y + w],
            [96 - w, y],
            [96, y - w],
          ],
          grey,
          1.45,
        )
      }
    } else {
      shape(c, p, left, 95, 0, 60 + 20 * a, wobble + (d - 0.5) * 0.67)
      shape(c, p, right, 95, 0, 23 + 31 * d, -wobble * 2)
      if (sign === 1) shape(c, p, middle, 0, 0, 57 + 25 * d, Math.PI * 0.25 * (middle % 4) + wobble)
    }
    c.restore()
  }
}
