import { sketchPoints, sketchLines } from './sketch'
import type { DisplayState } from './machine'
import { clamp, keyIndex, mod } from '../lib/music'
import {
  seqTick,
  masks,
  rateNames,
  rotationSpeed,
  speedNames,
  triggerNames,
  type SeqState,
} from './sequencers'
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
  const x = 58,
    y = 19,
    dx = 11.62,
    dy = 9.05
  // The 16 columns span a little over half the display, with the right
  // margin reserved for swing and HOLD. The blue dots mark the four beats.
  const source = s.steps[0]
  const active = m.seqIndex >= 0 ? m.seqIndex : s.cursor
  // Pitches in different octaves occupy different rows. Keep out-of-view
  // notes as direction arrows instead of wrapping every 24 semitones.
  const row = m.kind === 'drum' ? keyIndex : (n: number) => n - 53
  const keys = source.flatMap((step) => step.notes.map(row))
  const bottomNote = keys.length ? Math.min(...keys) : 0,
    topNote = keys.length ? Math.max(...keys) : 0
  const lo = Math.min(0, bottomNote),
    hi = Math.max(10, topNote - 13)
  const low = topNote - bottomNote <= 13 ? clamp(topNote - 13, lo, hi) : clamp(row(m.current) - 6, lo, hi)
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
      const n = row(note) - low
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
  c.save()
  c.translate(13, 25)
  c.scale(0.65, 0.65)
  eraser(c, 0, 0, m.shift ? blue : white)
  c.restore()
  arrow(c, 42, bottom, s.direction, blue)
  text(c, s.swing + '%', 283, 33, 26, green, 'center', 49)
  badge(c, 'HOLD', 281, 64, 37, 18, red, s.hold)
  if (m.detached) text(c, 'EDIT', 278, 112, 11, blue, 'center')
}

function endless(c: Pen, m: DisplayState) {
  const s = m.seq
  const grid = s.steps[0]
  text(c, rateNames[s.rate], 18, 32, 25, blue, 'left', rateNames[s.rate].length === 3 ? 36 : 55)
  text(c, s.swing + '%', 296, 32, 24, green, 'right', 46)
  const mask = masks[s.pattern]
  // The dot field is the white encoder's repeating rhythm, independent of
  // the number of notes in the sequence. One dot bypasses the pattern.
  for (let i = 0; i < (mask.length === 1 ? 1 : 40); i++) {
    const on = mask[mod(i + s.rotation, mask.length)] === '•'
    dot(c, 23.5 + (i % 8) * 4.55, 57.2 + Math.floor(i / 8) * 4.4, 1.25, on ? white : dim)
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
    text(c, current < 10 ? '0' + current : current, 156, 81, 106, white, 'center', 139, 1.65)
  }
  if (s.hold)
    draw(c, 'M266 60H263a7 7 0 0 0 0 14h19a7 7 0 0 0 0-14h-2M270 60l5.5-3.5M270 60l5.5 3.5', red, 1.6)
  if (s.direction === 2) draw(c, 'M263 96Q267 96 267 89T272 82T277 89T282 96T287 89T292 82T297 89', red)
  else if (s.direction || m.shift) arrow(c, 283, 91, s.direction, red)
  if (s.manual) text(c, 'CRANK', 283, 130, 10, blue, 'center')
}

function sketch(c: Pen, m: DisplayState) {
  const s = m.seq
  const point = (x: number, n: number): Vertex => [22 + x * 4.35, 107 - keyIndex(n) * 3.88]
  if (s.grid)
    for (let j = 0; j < 32; j++)
      for (let i = 0; i < 11; i++) dot(c, 22 + j * 8.85, 18 + i * 8.85, 0.92, dim)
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
      dot(c, ...point(k + fraction, pitch + (next - pitch) * fraction), 2.7, white)
      seen = true
    }
    if (!seen) dot(c, point(k, 60)[0], 117, 2, dim)
  } else dot(c, ...point(...s.xy), 3, white)
  eraser(c, 43, 136, blue)
  text(c, speedNames[s.rate], 117, 136, 14, green, 'center', 42, 1.6)
  for (let k = 0; k < 8; k++)
    box(c, 177 + (k % 4) * 7.55, 128 + Math.floor(k / 4) * 7.55, 7.55, 7.55, s.grid ? grey : dim, 1.3)
  badge(c, 'HOLD', 269, 136, 36, 16, red, s.hold)
}

function tombola(c: Pen, m: DisplayState) {
  const s = m.seq
  const radius = 59
  const pt = (i: number): Vertex => [
    157 + Math.cos(m.angle + (i * Math.PI) / 3) * radius,
    80 + Math.sin(m.angle + (i * Math.PI) / 3) * radius,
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
    const x = 157 + b.x * radius,
      y = 80 + b.y * radius
    dot(c, x, y, 2.35 + b.flash * (b.force ?? 0.4), b.flash > 0.55 ? white : j % 2 ? green : blue)
  }
  text(c, 'S', 19, 29, 18, blue)
  text(c, s.manual ? 'C' : rotationSpeed(s.physics[0]), 36, 29, 18, white, 'left', 50)
  text(c, 'G', 255, 29, 18, green)
  dot(c, 284, 29, 10, black, teal)
  dot(c, 284, 29, (9 * s.physics[1]) / 100, black, green, 1.5)
  text(c, 'M', 255, 132, 18, red)
  plot(
    c,
    [
      [277, 137],
      [292, 137],
    ],
    dim,
    1.6,
  )
  plot(
    c,
    [
      [277 + s.physics[3] * 0.15, 122],
      [277 + s.physics[3] * 0.15, 139],
    ],
    dim,
    1.6,
  )
  for (let j = 0; j < 2; j++) dot(c, 277 + 15 * j, 137, 2.2, blue)
}
function staffStep(n: number) {
  return Math.floor(n / 12) * 7 + [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6][mod(n, 12)]
}

export function arpStaff(s: SeqState, held: number[], first: number, count: number) {
  return Array.from({ length: count }, (_, i): number | undefined => seqTick(s, first + i, held).notes[0])
}

function arpeggio(c: Pen, m: DisplayState) {
  const s: SeqState = m.seq
  const held = m.fingerTriggers?.length ? m.fingerTriggers : [...m.keys.values()]
  const mask = masks[s.pattern]
  const tick = Math.max(0, Math.floor(m.fingerTick ?? m.seqIndex))
  text(c, rateNames[s.rate], 48, 29, 14.5, blue, 'center', 61)
  text(c, triggerNames[s.arpTrig], 127, 29, 14.5, green, 'center', 56)
  for (let j = 0; j < mask.length; j++) {
    const x = 207 + (j - (mask.length - 1) * 0.5) * (mask.length > 6 ? 10 : 13)
    const col = j === mod(tick, mask.length) && m.running ? white : dim
    if (mask[j] === '•') dot(c, x, 29, 3.4, col)
    else
      plot(
        c,
        [
          [x - 3, 29],
          [x + 3, 29],
        ],
        col,
        1.8,
      )
  }
  badge(c, 'HOLD', 282, 29, 38, 18, red, s.hold)
  for (let j = 0; j < 5; j++)
    plot(
      c,
      [
        [10, 59 + j * 10.6],
        [310, 59 + j * 10.6],
      ],
      teal,
      1.2,
    )
  if (held.length) {
    // Page along the exact clock used by the arpeggiator. A dash can
    // consume a pitch (skip) or keep that pitch for the next dot (pause).
    const first = Math.floor(tick / 14) * 14
    const staff = arpStaff(s, held, first, 14)
    const heights = staff.flatMap((note) => (note === undefined ? [] : [staffStep(note)]))
    const centre = heights.length ? (Math.min(...heights) + Math.max(...heights)) / 2 : 0
    const spacing = Math.min(5.3, 52 / Math.max(1, Math.max(...heights) - Math.min(...heights)))
    for (const [i, note] of staff.entries()) {
      const x = 22 + i * 20.4
      const ink = m.running && first + i === tick ? green : white
      if (note === undefined) {
        plot(
          c,
          [
            [x - 2.5, 85],
            [x + 2.5, 85],
          ],
          ink === white ? grey : ink,
          1.7,
        )
        continue
      }
      const y = 86 - (staffStep(note) - centre) * spacing
      dot(c, x, y, 3.1, ink)
      plot(
        c,
        [
          [x + 2.65, y],
          [x + 2.65, y - 12],
        ],
        ink,
        1.45,
      )
      if ([1, 3, 6, 8, 10].includes(mod(note, 12))) text(c, '#', x - 10, y, 8.6, ink, 'center', 8, 1.3)
    }
  }
  text(c, 'L ' + s.gate, 42, 132, 13, m.shift ? blue : dim, 'center')
  badge(c, 'TYPE ' + s.arpType, 121, 132, 49, 16, m.shift ? green : teal)
  if (s.skip) arrow(c, 206, 132, 0, m.shift ? white : grey)
  else draw(c, 'M203 127V137 M209 127V137', m.shift ? white : grey, 2)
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
