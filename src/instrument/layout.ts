import { blacks, whites, keyX } from '../lib/music'

export type PartType = 'button' | 'black' | 'white' | 'encoder' | 'volume' | 'display'
export type Part = {
  id: string
  type: PartType
  x: number
  y: number
  w: number
  h: number
  color?: string
  key?: number
}
export const body = { x: -0.32, y: -0.32, w: 18.38, h: 6.64 }
export const knobColors = ['#0ca4f9', '#17c779', '#f6f6fa', '#ff6324', '#f3f3f4']
const row = (names: string[], y: number, x = 0): Part[] =>
  names.map((id, i) => ({ id, type: 'button', x: x + i + 0.5, y: y + 0.5, w: 1, h: 1 }))
export const parts: Part[] = [
  { id: 'display', type: 'display', x: 6, y: 1, w: 4, h: 2 },
  { id: 'volume', type: 'volume', x: 2.43, y: 0.45, w: 0.86, h: 0.86, color: knobColors[4] },
  ...row(['help', 'tempo'], 1, 2),
  ...row(['mic'], 0, 16),
  ...row(['album'], 1, 16),
  ...Array.from({ length: 4 }, (_, i): Part => ({
    id: 'k' + i,
    type: 'encoder',
    x: 9 + 2 * i,
    y: 1,
    w: 2,
    h: 2,
    color: knobColors[i],
  })),
  ...row(
    [
      'synth',
      'drum',
      'tape',
      'mixer',
      't1',
      't2',
      't3',
      't4',
      's1',
      's2',
      's3',
      's4',
      's5',
      's6',
      's7',
      's8',
      'seq',
    ],
    2,
  ),
  ...row(['lift', 'drop', 'split'], 3),
  ...row(['rec', 'play', 'stop'], 4),
  ...row(['left', 'right', 'shift'], 5),
  ...whites.map((key): Part => ({ id: 'n' + key, type: 'white', x: keyX(key), y: 5, w: 1, h: 2, key })),
  ...blacks.map((key): Part => ({
    id: 'n' + key,
    type: 'black',
    x: keyX(key),
    y: 3.5,
    w: 0.96,
    h: 1,
    key,
  })),
]
export const blackPlates = [
  [3, 1.5],
  [4.5, 1],
  [5.5, 1.5],
  [7, 1.5],
  [8.5, 1.5],
  [10, 1.5],
  [11.5, 1],
  [12.5, 1.5],
  [14, 1.5],
  [15.5, 1.5],
]
export const byId = new Map(parts.map((p) => [p.id, p]))
export const partAt = (x: number, y: number) =>
  parts.find((p) => Math.abs(x - p.x) < p.w * 0.5 && Math.abs(y - p.y) < p.h * 0.5)
export const inks = ['#027ac3', '#009c60', '#e44625', '#404555']
export const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export function round(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}
export function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string | CanvasGradient,
  stroke?: string,
) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.stroke()
  }
}
export type KeyMark = { label: string; color: string; active?: boolean; finger?: number }
export function drawSymbol(ctx: CanvasRenderingContext2D, id: string, color = '#23252b') {
  const line = (path: string, c = color, width = 6) => {
    ctx.lineWidth = width
    ctx.strokeStyle = c
    ctx.stroke(new Path2D(path))
  }
  const fill = (path: string, c = color) => {
    ctx.fillStyle = c
    ctx.fill(new Path2D(path))
  }
  const text = (s: string, y: number, size: number, c = color, bold = 500) => {
    ctx.fillStyle = c
    ctx.font = bold + ' ' + size + 'px Arial,sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(s, 50, y)
  }
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (/^t[1-4]$/.test(id)) {
    text(id[1], 54, 67, '#5e616b', 400)
    return
  }
  if (/^s[1-8]$/.test(id)) {
    const i = Number(id[1]),
      col = i <= 3 ? '#219b55' : i <= 6 ? '#e75028' : '#464953'
    text(id[1], 34, 45)
    if (i <= 2 || i > 6) text(['', 'IN', 'OUT', '', '', '', '', 'M1', 'M2'][i], 74, 25, col, 600)
    if (i === 3)
      line('M49 63 H36 A10 10 0 0 0 36 83 H65 A10 10 0 0 0 65 63 H55 M44 55 L53 63 L44 71', col, 4)
    if (i === 4) {
      circle(ctx, 34, 74, 9, 'transparent', col)
      line('M51 83 V66 Q51 55 62 55 Q73 55 73 66 V83 M62 68 V83', col, 3.5)
    }
    if (i === 5) line('M62 83 H44 A10 10 0 0 1 44 63 H59 M51 55 L60 63 L51 71', col, 4.5)
    if (i === 6) for (let k = 0; k < 4; k++) circle(ctx, 26 + k * 16, 72, 6 - k * 0.84, col)
    return
  }
  switch (id) {
    case 'help':
      line(
        'M34 30 H66 Q78 30 78 44 V52 Q78 63 65 63 H51 L39 74 V63 H34 Q22 63 22 50 V43 Q22 30 34 30 Z',
        color,
        4,
      )
      break
    case 'tempo':
      line('M30 73 L46 26 H54 L69 73 Z M39 67 L70 34 M57 44 L62 49', color, 4)
      break
    case 'mic':
      line('M31 70 L61 40', inks[2], 9)
      circle(ctx, 64, 35, 13, inks[2])
      break
    case 'album':
      ctx.lineWidth = 6
      circle(ctx, 50, 36, 15, 'transparent', color)
      text('COM', 76, 22, color, 600)
      break
    case 'synth':
      line(
        'M10 56 Q10 69 18 69 Q26 69 26 56 V43 Q26 31 34 31 Q42 31 42 43 V56 Q42 69 50 69 Q58 69 58 56 V43 Q58 31 66 31 Q74 31 74 43 V56 Q74 69 82 69 Q90 69 90 56',
        inks[0],
        6,
      )
      break
    case 'drum':
      ctx.lineWidth = 6
      circle(ctx, 50, 47, 26, 'transparent', inks[1])
      circle(ctx, 50, 47, 9, inks[1])
      line('M50 47 V81', inks[1], 5)
      break
    case 'tape':
      ctx.lineWidth = 6
      circle(ctx, 29, 49, 17, 'transparent', inks[2])
      circle(ctx, 71, 49, 17, 'transparent', inks[2])
      line('M29 66 H71', inks[2])
      break
    case 'mixer':
      line('M30 72 V46 M44 72 V24 M58 72 V61 M72 72 V37', inks[3], 6)
      break
    case 'rec':
      circle(ctx, 50, 50, 23, '#f2f2f0')
      break
    case 'play':
      fill('M35 28 L72 50 L35 72 Z')
      break
    case 'stop':
      round(ctx, 32, 32, 36, 36, 2, color)
      break
    case 'shift':
      text('shift', 53, 33, color, 600)
      break
    case 'left':
      line('M62 27 L37 50 L62 73', color, 5)
      break
    case 'right':
      line('M38 27 L63 50 L38 73', color, 5)
      break
    case 'lift':
      line('M29 44 H71 M50 33 V13 M40 22 L50 12 L60 22', inks[2], 5)
      text('1–4', 74, 27)
      break
    case 'drop':
      line('M31 68 H69 M50 20 V52 M39 40 L50 52 L61 40', inks[2], 5)
      break
    case 'split':
      line('M29 16 L69 48 M71 16 L31 48', inks[2], 4)
      ctx.lineWidth = 4
      circle(ctx, 32, 47, 7, 'transparent', inks[2])
      circle(ctx, 68, 47, 7, 'transparent', inks[2])
      text('JOIN', 77, 21)
      break
    case 'seq':
      for (let i = 0; i < 5; i++) round(ctx, 10 + i * 17, [46, 29, 37, 53, 58][i], 12, 10, 2, inks[0])
      break
  }
}
export function drawKeyLabel(c: CanvasRenderingContext2D, key: boolean, mark: KeyMark, overlay = false) {
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = 'bold ' + (mark.label.length > 2 ? 30 : mark.label.length === 2 ? 38 : 47) + 'px Arial'
  const dark = ['#f7bc3e', '#ffe475', '#f2f2ee', '#f7f7f5'].includes(mark.color)
  if (overlay) {
    c.lineWidth = 5
    c.lineJoin = 'round'
    c.strokeStyle = dark ? '#ffffffe0' : '#151e30af'
    c.strokeText(mark.label, 50, key ? 172 : 52, 86)
  }
  c.fillStyle = dark ? '#10171b' : '#fff'
  c.fillText(mark.label, 50, key ? 172 : 52, 86)
}
export function drawCap(c: CanvasRenderingContext2D, p: Part, mark?: KeyMark, angle = 0) {
  const key = p.type === 'white',
    encoder = p.type === 'encoder' || p.type === 'volume'
  const h = key ? 247 : 100
  const base =
    mark?.color ??
    (p.type === 'black'
      ? '#232325'
      : p.id === 'rec'
        ? '#f4502a'
        : (p.color ?? (key ? '#f7f7f5' : '#eeeeec')))
  const g = c.createLinearGradient(0, 0, 53, h)
  g.addColorStop(0, base)
  g.addColorStop(1, base)
  round(c, 0, 0, 100, h, 0, g)
  const shine = c.createLinearGradient(5, 0, 90, h)
  shine.addColorStop(0, p.type === 'black' && !mark ? '#ffffff1a' : '#ffffff3a')
  shine.addColorStop(0.42, '#ffffff02')
  shine.addColorStop(1, '#11224210')
  round(c, 0, 0, 100, h, 0, shine)
  if (encoder) {
    c.save()
    c.translate(50, 50)
    c.rotate(angle)
    if (p.type === 'volume') {
      circle(c, 0, -29, 6, '#67676a')
      circle(c, 0, -30, 5, '#424348')
    } else {
      round(c, -32, -7, 64, 19, 10, '#ffffff88')
      round(c, -32, -10, 64, 18, 10, '#0d163055')
      round(c, -30, -6, 60, 13, 7, '#19203344')
      round(c, -25, -6, 50, 3, 2, '#11132711')
    }
    c.restore()
  } else if (mark) {
    drawKeyLabel(c, key, mark)
    if (key && mark.finger) {
      circle(c, 50, 58, 23, '#ffffffda')
      c.fillStyle = '#28292a'
      c.font = 'bold 31px Arial'
      c.fillText(String(mark.finger), 50, 59)
    }
  } else if (!key && p.type !== 'black') drawSymbol(c, p.id)
}
export function drawPlate(c: CanvasRenderingContext2D) {
  // Top of the shell in key-width units. Gentle baked shadows keep the keys legible on low-power GPUs.
  const g = c.createLinearGradient(-0.3, 0, 1.2, 6.3)
  g.addColorStop(0, '#f5f4f0')
  g.addColorStop(0.3, '#e8e8e6')
  g.addColorStop(1, '#dededc')
  c.lineWidth = 0.02
  round(c, body.x, body.y, body.w, body.h, 0.24, g, '#f8f8f8')
  round(c, -0.025, -0.025, 17.05, 6.05, 0.085, '#4a4b4b', '#a2a4a5')
  const tile = (x: number, y: number, w: number, h: number) => {
    const paint = c.createLinearGradient(x, y, x + w * 0.25, y + h)
    paint.addColorStop(0, '#eeefee')
    paint.addColorStop(1, '#cccccd')
    c.lineWidth = 0.018
    round(c, x + 0.024, y + 0.024, w - 0.048, h - 0.048, 0.064, paint, '#ababac')
    c.lineWidth = 0.011
    round(c, x + 0.046, y + 0.042, w - 0.093, h - 0.09, 0.045, '#00000000', '#ffffff70')
  }
  for (const p of parts)
    if (!['black', 'volume', 'display'].includes(p.type)) tile(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h)
  for (const [x, w] of blackPlates) tile(x, 3, w, 1)
  tile(0, 0, 2, 2)
  tile(2, 0, 2, 1)
  for (let x = -6; x <= 6; x++)
    for (let y = -6; y <= 6; y++) {
      if (x * x + y * y > 46) continue
      circle(c, 1 + x * 0.137, 1 + y * 0.137 + 0.016, 0.045, '#ffffff')
      circle(c, 1 + x * 0.137, 1 + y * 0.137, 0.039, '#434447')
      circle(c, 1 + x * 0.137, 1 + y * 0.137 - 0.008, 0.032, '#161616')
    }
  for (const p of parts) {
    if (p.type === 'display') continue
    const knob = p.type === 'encoder',
      long = p.type === 'white',
      r = knob ? 0.553 : p.type === 'volume' ? 0.413 : long ? 0.363 : 0.344
    const extra = long ? 1 : 0
    for (let i = 7; i >= 0; i--) {
      const pad = i * (knob ? 0.027 : 0.017)
      round(
        c,
        p.x - r - pad + 0.018,
        p.y - r - extra / 2 - pad + (knob ? 0.118 : 0.059),
        2 * r + 2 * pad,
        2 * r + extra + 2 * pad,
        r + pad,
        knob ? '#1c203215' : '#22223312',
      )
    }
    if (knob) circle(c, p.x, p.y, 0.587, '#3c3b3a')
    else round(c, p.x - r, p.y - r - extra * 0.5, 2 * r, 2 * r + extra, r, '#a4a7ad')
  }
  for (const x of [17.43, 17.59]) for (const y of [0.46, 0.62]) circle(c, x, y, 0.046, '#343538')
  for (let i = 0; i < 5; i++) circle(c, 17.51, 2.13 + i * 0.205, 0.049, '#46474c')
  c.save()
  c.translate(17.54, 5.12)
  c.rotate(-Math.PI / 2)
  c.font = '500 .355px Arial'
  c.textAlign = 'center'
  c.fillStyle = '#404044'
  c.fillText('OP-1', 0, 0.12)
  c.restore()
}
