import { fmShape } from '../audio/fm'
import { sheet } from './panelLayers'
import type { DisplayState } from './machine'
import { led, plot, text, type Pen, type Vertex } from './oled'

// Anchor points for the four operator labels on the nine diagrams, from
// B to the orange operator. The paths stay in the owner's local library.
const centers: Vertex[][] = [
  [
    [233, 105],
    [185, 81],
    [138, 57],
    [90, 33],
  ],
  [
    [220, 100],
    [172, 77],
    [105, 67],
    [152, 43],
  ],
  [
    [214, 93],
    [147, 79],
    [195, 56],
    [100, 56],
  ],
  [
    [206, 93],
    [139, 83],
    [186, 59],
    [111, 45],
  ],
  [
    [169, 102],
    [217, 79],
    [145, 63],
    [98, 39],
  ],
  [
    [108, 92],
    [204, 92],
    [156, 68],
    [204, 45],
  ],
  [
    [161, 94],
    [209, 70],
    [114, 70],
    [161, 46],
  ],
  [
    [120, 96],
    [167, 73],
    [215, 49],
    [120, 49],
  ],
  [
    [91, 104],
    [138, 80],
    [186, 56],
    [233, 32],
  ],
]
function cube(c: Pen, x: number, y: number, color: string) {
  plot(
    c,
    [
      [x - 28, y - 14],
      [x, y - 28],
      [x + 28, y - 14],
      [x + 28, y + 20],
      [x, y + 34],
      [x - 28, y + 20],
      [x - 28, y - 14],
    ],
    color,
    1.5,
  )
  plot(
    c,
    [
      [x - 28, y - 14],
      [x, y],
      [x + 28, y - 14],
    ],
    color,
    1.4,
  )
  plot(
    c,
    [
      [x - 28, y + 20],
      [x, y + 7],
      [x + 28, y + 20],
    ],
    color,
    1.4,
  )
  plot(
    c,
    [
      [x, y - 28],
      [x, y + 34],
    ],
    color,
    1.4,
  )
}
export function fmPanel(c: Pen, m: DisplayState) {
  const a = sheet(c, 'fm')
  const { layout, labels, amount, detune } = fmShape(m.patch.params)
  const slots = centers[layout].map(([x, y], i) => [x + [4, -7, 12, -14][i] * detune, y + 9] as Vertex)
  for (const [i, [x, y]] of slots.entries()) {
    const light = Math.round(37 + amount * 109)
    const color =
      i === 0 ? '#165194' : m.activeDial === i ? led[i] : 'rgb(19,' + light + ',' + (light + 38) + ')'
    if (a) a.shift('op' + layout + i, x - centers[layout][i][0], 9, color)
    else cube(c, x, y, color)
  }
  for (const [i, [x, y]] of slots.entries()) {
    const name = labels[i]
    const height = name.length > 2 ? 15 : 20
    text(c, name, x, y + 2, height, '#07080a', 'center', 38, 5)
    text(c, name, x, y + 2, height, led[i], 'center', 38, 1.5)
  }
}
