import { panelLetters } from './panelLayers'

/** Common 320 × 160 coordinate system for the physical display, full-size
 * inspection, inline lessons and rehearsal. A single-stroke alphabet keeps
 * the big readouts and the tiny legends at the same line weight. */
export const blue = '#698fff',
  green = '#00edaf',
  white = '#ece7fa',
  red = '#ff3451'
export const black = '#060609',
  grey = '#a6a7c6',
  dim = '#494679',
  line = '#3a375c',
  violet = '#ae81eb',
  teal = '#066077'
export const led = [blue, green, white, red]
export type Pen = CanvasRenderingContext2D
export type Vertex = [number, number]
export const tau = Math.PI * 2

const strokes: Record<string, string> = {
  '0': 'M0 3a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0Z',
  '1': 'M.5 3 3.5 0V10',
  '2': 'M0 3C0-1 6-1 6 2.6Q6 4 4.9 5L0 10H6',
  '3': 'M0 0H6L2.5 4C7 3 7.3 10 3 10Q.6 10 0 8',
  '4': 'M4.5 10V0H4L0 6.6V7H6',
  '5': 'M6 0H.5V4.7C2 3 6 3.4 6 7C6 10.8 1 11 0 8',
  '6': 'M5.6 1C3.6-1.5 0 .6 0 6V7a3 3 0 1 0 0-.1',
  '7': 'M0 1.2V0H6L1.5 10',
  '8': 'M3 4.6A2.65 2.3 0 1 1 3.01 4.6M3 4.6a3 2.7 0 1 0 .01 0',
  '9': 'M.5 9C2.4 11.5 6 9.4 6 4V3a3 3 0 1 0 0 .1',
  A: 'M0 10 3 0 6 10M1.1 6.5H4.9',
  B: 'M0 10V0H3.1C6.6 0 6.6 4.8 3.1 4.8H0H3.2C7 4.8 7 10 3.2 10Z',
  C: 'M6 2C5-.9 0-.8 0 3.2V7C0 10.8 5 10.8 6 8',
  D: 'M0 0V10H2Q6 10 6 6.6V3.4Q6 0 2 0Z',
  E: 'M6 0H0V10H6M0 5H5',
  F: 'M6 0H0V10M0 5H5',
  G: 'M6 2C5-.9 0-.8 0 3.2V7C0 11 6 11 6 7V5H3.5',
  H: 'M0 0V10M6 0V10M0 5H6',
  I: 'M3 0V10',
  J: 'M6 0V7C6 11 0 11 0 7',
  K: 'M0 0V10M6 0 0 6M2.5 3.5 6 10',
  L: 'M0 0V10H6',
  M: 'M0 10V0L3 5 6 0V10',
  N: 'M0 10V0L6 10V0',
  O: 'M0 3a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0Z',
  P: 'M0 10V0H3C7 0 7 5 3 5H0',
  Q: 'M0 3a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0ZM3.5 7 6.5 10.5',
  R: 'M0 10V0H3C6.8 0 6.8 5 3 5H0M2.7 5 6 10',
  S: 'M6 2C5-1 0-.5 0 2.4C0 5.9 6 4.1 6 7.6C6 10.6 1 11 0 8',
  T: 'M0 0H6M3 0V10',
  U: 'M0 0V7a3 3 0 0 0 6 0V0',
  V: 'M0 0 3 10 6 0',
  W: 'M0 0 .6 10 3 5 5.4 10 6 0',
  X: 'M0 0 6 10M0 10 6 0',
  Y: 'M0 0 3 5 6 0M3 5V10',
  Z: 'M0 0H6L0 10H6',
  '-': 'M0 5H6',
  '+': 'M0 5H6M3 2V8',
  '.': 'M3 9v.65',
  ':': 'M3 2.5v.5M3 7v.5',
  '/': 'M0 10 6 0',
  '%': 'M0 10 6 0M0 1.5a1.35 1.55 0 1 0 0-.1M3.5 8.5a1.35 1.55 0 1 0 0-.1',
  '#': 'M2 1 1 9M5 1 4 9M0 3.5H6M0 6.5H6',
  '?': 'M0 2C0-.8 6-.8 6 2Q6 4 3 5V7M3 9V10',
  '=': 'M0 3H6M0 7H6',
  '>': 'M1 1 5 5 1 9',
  '<': 'M5 1 1 5 5 9',
  '×': 'M0 2 6 8M0 8 6 2',
  '÷': 'M0 5H6M3 2v.2M3 8v.2',
  '(': 'M5 0 Q0 5 5 10',
  ')': 'M1 0 Q6 5 1 10',
}
const alphabet = new Map<string, Path2D>()
export function text(
  c: Pen,
  value: number | string,
  x: number,
  y: number,
  height: number,
  color = white,
  align: 'left' | 'center' | 'right' = 'left',
  maxWidth = 310,
  weight = 1.45,
) {
  const original = panelLetters()
  const letters = String(value).toUpperCase().replaceAll('♯', '#').replaceAll('−', '-').split('')
  const width = (l: string) =>
    l === ' '
      ? 5
      : '.:I'.includes(l) || (original && '1!'.includes(l))
        ? 3.8
        : original && l === 'W'
          ? 11
          : 8
  const span = Math.max(1, letters.reduce((s, l) => s + width(l), 0) - 2)
  const a = Math.min(height / 10, maxWidth / span)
  const b = height / 10
  c.save()
  c.strokeStyle = color
  c.lineWidth = weight / Math.sqrt(a * b)
  c.translate(x - (align === 'left' ? 0 : align === 'center' ? 0.5 : 1) * a * span, y - height / 2)
  c.scale(a, b)
  for (const l of letters) {
    const advance = width(l)
    if (l !== ' ') {
      if (!alphabet.has(l)) alphabet.set(l, new Path2D(strokes[l] ?? strokes['?']))
      const offset = (advance - 8) / 2
      c.translate(offset, 0)
      c.stroke(original?.get(l) ?? alphabet.get(l)!)
      c.translate(-offset, 0)
    }
    c.translate(advance, 0)
  }
  c.restore()
}
// Reuse the fixed outlines across animation frames, thumbnails, and the
// 3D texture. Bound the cache because some curves depend on live controls.
const outlines = new Map<string, Path2D>()
export function draw(c: Pen, d: string, color = white, w = 1.5, fill?: string) {
  let p = outlines.get(d)
  if (!p) {
    p = new Path2D(d)
    if (outlines.size >= 384) outlines.delete(outlines.keys().next().value!)
    outlines.set(d, p)
  }
  if (fill) {
    c.fillStyle = fill
    c.fill(p)
  }
  c.lineWidth = w
  c.strokeStyle = color
  c.stroke(p)
}
export function plot(c: Pen, points: Vertex[], color = white, width = 1.4, fill?: string) {
  c.beginPath()
  for (const [i, [x, y]] of points.entries())
    if (!i) c.moveTo(x, y)
    else c.lineTo(x, y)
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}
export function dot(c: Pen, x: number, y: number, r: number, color = white, border?: string, weight = 1.5) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = color
  c.fill()
  if (border) {
    c.strokeStyle = border
    c.lineWidth = weight
    c.stroke()
  }
}
export function box(
  c: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  width = 1.35,
  fill?: string,
) {
  if (fill) {
    c.fillStyle = fill
    c.fillRect(x, y, w, h)
  }
  c.strokeStyle = color
  c.lineWidth = width
  c.strokeRect(x, y, w, h)
}
export function badge(
  c: Pen,
  v: string,
  x: number,
  y: number,
  w: number,
  h: number,
  color = red,
  on = true,
) {
  const ink = on ? color : line
  box(c, x - w / 2, y - h / 2, w, h, ink, 1.6, black)
  text(c, v, x, y, h * 0.68, ink, 'center', w - 6)
}
