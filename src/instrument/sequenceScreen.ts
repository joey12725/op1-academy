import { sketchPoints, sketchLines } from './sketch'
import type { DisplayState } from './machine'
import { clamp, keyIndex, mod } from '../lib/music'
import { arpOrder, masks, rateNames, speedNames, triggerNames, type SeqState } from './sequencers'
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
  line,
  plot,
  red,
  teal,
  text,
  white,
  type Pen,
  type Vertex,
} from './oled'

function arrow(c: Pen, x: number, y: number, direction: number, color: string) {
  c.save()
  c.translate(x, y)
  if (direction === 2) draw(c, 'M-14 4h22l-4 4m4-4-4-4M14-4H-8l4 4m-4-4 4-4', color)
  else if (direction === 1) draw(c, 'M7 6V-6H-2C-10-6 -10 1 -2 1H7M-2 1L-8 7', color, 1.8)
  else draw(c, 'M-8 0H8L3-5M8 0L3 5', color, 1.6)
  c.restore()
}

function eraser(c: Pen, x: number, y: number, color: string) {
  c.save()
  c.translate(x, y)
  draw(c, 'M0 0h10v7H0ZM0 0l7-7h10l-7 7M17-7v6l-7 8', color, 1.5)
  c.restore()
}

function pattern(c: Pen, m: DisplayState) {
  const s = m.seq
  const x = 56,
    y = 20,
    dx = 11.6,
    dy = 8.7
  // The 16 columns span a little over half the display, with the right
  // margin reserved for swing and HOLD. The blue dots mark the four beats.
  const source = s.steps[0]
  const active = m.seqIndex >= 0 ? m.seqIndex : s.cursor
  const keys = source.flatMap((step) => step.notes.map(keyIndex))
  const bottomNote = Math.min(...keys, 23),
    topNote = Math.max(...keys, 0)
  const low =
    topNote - bottomNote <= 13 ? clamp(topNote - 13, 0, 10) : clamp(keyIndex(m.current) - 6, 0, 10)
  const bottom = y + 13 * dy
  for (let j = 0; j <= 16; j++) {
    const color = j === s.start + s.size ? green : j === s.start ? grey : j % 4 ? line : dim
    plot(
      c,
      [
        [x + j * dx, y],
        [x + j * dx, bottom],
      ],
      color,
      j % 4 ? 0.92 : 1.25,
    )
  }
  for (let i = 0; i <= 13; i++)
    plot(
      c,
      [
        [x, y + i * dy],
        [x + dx * 16, y + i * dy],
      ],
      dim,
      0.9,
    )
  for (const [j, step] of source.entries()) {
    const at = x + j * dx
    const enabled = j >= s.start && j < s.start + s.size
    if (j % 4 === 0) dot(c, at, bottom, 2.65, blue)
    if (j === active || (m.detached && j === s.cursor))
      plot(
        c,
        [
          [at, y],
          [at, bottom],
        ],
        j === active ? white : blue,
        1.6,
      )
    for (const note of step.notes) {
      const n = keyIndex(note) - low
      if (n < 0 || n > 13) {
        const py = n < 0 ? bottom + 8 : y - 8
        plot(
          c,
          [
            [at - 2.5, py],
            [at, py + (n < 0 ? 2 : -2)],
            [at + 2.5, py],
          ],
          green,
          1.4,
        )
        continue
      }
      dot(c, at, bottom - n * dy, j === active && m.running ? 3.5 : 2.45, enabled ? green : dim)
    }
  }
  eraser(c, 12, 27, m.shift ? white : grey)
  arrow(c, 39, 133, s.direction, blue)
  text(c, s.swing + '%', 280, 33, 24, green, 'center', 48)
  badge(c, 'HOLD', 278, 67, 37, 17, red, s.hold)
  if (m.detached) text(c, 'EDIT', 278, 112, 11, blue, 'center')
}

function endless(c: Pen, m: DisplayState) {
  const s = m.seq
  const grid = s.steps[0]
  text(c, rateNames[s.rate], 13, 28, 24, blue, 'left', 64)
  text(c, s.swing + '%', 307, 28, 24, green, 'right', 54)
  const mask = masks[s.pattern]
  for (let j = 0; j < Math.min(8, mask.length); j++) {
    const active = mask[mod(j + s.rotation, mask.length)] === '•'
    dot(c, 15 + j * 6.5, 54, 1.8, active ? white : dim)
  }
  if (!grid.length) {
    text(c, 'SHIFT +', 160, 75, 25, white, 'center')
    box(c, 126, 101, 68, 28, blue, 1.5)
    for (let i = 1; i < 7; i++) {
      plot(
        c,
        [
          [126 + (i * 68) / 7, 101],
          [126 + (i * 68) / 7, 129],
        ],
        blue,
      )
      if (i !== 4) box(c, 123 + (i * 68) / 7, 101, 6, 15, blue, 1, blue)
    }
  } else {
    const current = m.seqIndex >= 0 ? m.seqIndex + 1 : grid.length
    text(c, current < 10 ? '0' + current : current, 157, 84, 106, white, 'center', 139, 1.65)
    const count = grid.length <= 32 ? 32 : 128
    for (let j = 0; j < count; j++) {
      const present = !!grid[j]?.notes.length
      dot(
        c,
        14 + (j % 8) * 5.4,
        67 + Math.floor(j / 8) * (count > 32 ? 4.2 : 5.4),
        count > 32 ? 1.1 : 1.45,
        j === current - 1 ? green : present ? white : dim,
      )
    }
  }
  if (s.hold) draw(c, 'M279 55H273a7 7 0 0 0 0 14h21a7 7 0 0 0 0-14h-8l5-4M286 55L291 59', red, 1.6)
  if (s.direction === 2) draw(c, 'M263 96Q267 96 267 89T272 82T277 89T282 96T287 89T292 82T297 89', red)
  else if (s.direction || m.shift) arrow(c, 283, 91, s.direction, red)
  if (s.manual) text(c, 'CRANK', 283, 130, 10, blue, 'center')
}

function sketch(c: Pen, m: DisplayState) {
  const s = m.seq
  const point = (x: number, n: number): Vertex => [20 + x * 4.44, 112 - keyIndex(n) * 4.27]
  if (s.grid)
    for (let j = 0; j < 33; j++) for (let i = 0; i < 12; i++) dot(c, 20 + j * 8.75, 14 + i * 8.9, 0.92, dim)
  let prev: Vertex | undefined
  const ink = sketchPoints(s)
  for (const [x, n, penUp] of ink) {
    const pt = point(x, n)
    if (!penUp && prev) plot(c, [prev, pt], grey, 1.65)
    else dot(c, ...pt, 1.2, grey)
    prev = pt
  }
  const k = m.seqIndex
  if (k >= 0) {
    let seen = false
    for (const line of sketchLines(ink)) {
      const i = k - line.start,
        pitch = line.pitches[i]
      if (pitch === undefined) continue
      const fraction = mod(m.fingerTick ?? 0, 1)
      const next = line.pitches[i + 1] ?? pitch
      dot(c, ...point(k + fraction, pitch + (next - pitch) * fraction), 3.5, white)
      seen = true
    }
    if (!seen) dot(c, point(k, 60)[0], 117, 2, dim)
  } else dot(c, ...point(...s.xy), 3, white)
  eraser(c, 41, 138, blue)
  text(c, speedNames[s.rate], 114, 138, 17, green, 'center', 42, 1.6)
  for (let k = 0; k < 8; k++)
    box(c, 180 + (k % 4) * 7, 131 + Math.floor(k / 4) * 7, 7, 7, s.grid ? white : dim, 1.3)
  badge(c, 'HOLD', 272, 138, 37, 16, red, s.hold)
}

function tombola(c: Pen, m: DisplayState) {
  const s = m.seq
  const pt = (i: number): Vertex => [
    160 + Math.cos(m.angle + (i * Math.PI) / 3) * 72,
    80 + Math.sin(m.angle + (i * Math.PI) / 3) * 72,
  ]
  for (let i = 0; i < 6; i++) {
    const first = pt(i),
      last = pt(i + 1),
      f = 0.5 - s.physics[2] / 200
    for (const [a, b] of [
      [first, last],
      [last, first],
    ])
      plot(c, [a, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]], white, 1.75)
  }
  for (const [j, b] of s.balls.entries()) {
    const x = 160 + b.x * 72,
      y = 80 + b.y * 72
    dot(c, x, y, 2.5 + b.flash * 1.6, b.flash > 0.3 ? white : [blue, green, grey, red][j % 4])
  }
  text(c, 'S', 14, 21, 18, blue)
  text(c, s.manual ? 'C' : (s.physics[0] - 50) * 2, 30, 21, 18, white, 'left', 50)
  text(c, 'G', 251, 22, 18, green)
  dot(c, 283, 22, 10, black, green)
  dot(c, 283, 22, (7.7 * s.physics[1]) / 100, green)
  text(c, 'M', 251, 139, 18, red)
  plot(
    c,
    [
      [271, 142],
      [306, 142],
    ],
    dim,
    1.6,
  )
  plot(
    c,
    [
      [271 + s.physics[3] * 0.35, 134],
      [271 + s.physics[3] * 0.35, 146],
    ],
    red,
    1.6,
  )
  for (let j = 0; j < 3; j++) dot(c, 271 + 17.5 * j, 142, 2.2, grey)
}
function arpeggio(c: Pen, m: DisplayState) {
  const s: SeqState = m.seq
  const held = m.fingerTriggers?.length ? m.fingerTriggers : [...m.keys.values()]
  const list = arpOrder(held, s)
  const mask = masks[s.pattern]
  const tick = Math.floor(m.fingerTick ?? m.seqIndex)
  text(c, rateNames[s.rate], 47, 21, 14, blue, 'center', 63)
  text(c, triggerNames[s.arpTrig], 115, 21, 14, green, 'center', 59)
  for (let j = 0; j < mask.length; j++) {
    const x = 195 + (j - (mask.length - 1) * 0.5) * 12
    const col = j === mod(tick, mask.length) && m.running ? white : dim
    if (mask[j] === '•') dot(c, x, 21, 3.4, col)
    else
      plot(
        c,
        [
          [x - 3, 21],
          [x + 3, 21],
        ],
        col,
        1.8,
      )
  }
  badge(c, 'HOLD', 285, 21, 40, 18, red, s.hold)
  for (let j = 0; j < 5; j++)
    plot(
      c,
      [
        [11, 52 + j * 11],
        [309, 52 + j * 11],
      ],
      teal,
      1.2,
    )
  if (list.length) {
    const count = Math.max(list.length, Math.min(16, Math.ceil(12 / list.length) * list.length))
    for (let i = 0; i < Math.min(16, count); i++) {
      const note = list[i % list.length]
      const x = 23 + i * (268 / Math.max(1, Math.min(16, count) - 1))
      const y = 96 - clamp(Math.round(((note - 53) * 7) / 12) * 5.5, 0, 50)
      const ink = m.running && mod(tick, count) === i ? green : white
      if (note < 0) {
        plot(
          c,
          [
            [x - 2, 74],
            [x + 3, 74],
          ],
          grey,
        )
        continue
      }
      dot(c, x, y, 3.2, ink)
      plot(
        c,
        [
          [x + 3, y],
          [x + 3, y - 12],
        ],
        ink,
        1.5,
      )
      if ([1, 3, 6, 8, 10].includes(mod(note, 12))) text(c, '#', x - 10, y, 8, ink, 'center', 5.5, 1.05)
    }
  }
  text(c, 'L ' + s.gate, 42, 132, 13, m.shift ? blue : dim, 'center')
  badge(c, 'TYPE ' + (s.arpType + 1), 121, 132, 49, 16, m.shift ? green : teal)
  arrow(c, 206, 132, s.skip ? 1 : 0, m.shift ? white : grey)
  text(c, s.swing + '%', 279, 132, 15, m.shift ? red : '#833146', 'center')
}

export function drawSequence(c: Pen, m: DisplayState) {
  switch (m.seq.name) {
    case 'Endless':
      return endless(c, m)
    case 'Pattern':
      return pattern(c, m)
    case 'Sketch':
      return sketch(c, m)
    case 'Arpeggio':
      return arpeggio(c, m)
    case 'Tombola':
      return tombola(c, m)
  }
}
