import type { SeqState } from './sequencers'
import { clamp, keyIndex, LOW, mod } from '../lib/music'

/** A drawing has a time axis and a separate stroke history. Keeping both
 * lets us play several lines at once and undo a crossing without a hole. */
export type InkPoint = [x: number, pitch: number, penLifted: 0 | 1]
export type SketchLine = { start: number; pitches: number[] }

export function sketchPoints(s: SeqState): InkPoint[] {
  if (s.ink) return s.ink
  // Short sequences from earlier versions used a grid. Convert them only
  // when first edited. A gap between two columns lifts the pen.
  const prior: InkPoint[] = []
  for (const [x, step] of s.steps[0].entries())
    for (const n of step.notes) {
      const last = prior.at(-1)
      prior.push([x, LOW + keyIndex(n), last && last[0] === x - 1 ? 0 : 1])
    }
  return prior
}
export const sketchPitch = (n: number) => clamp(Math.round(n * 3) / 3, LOW, LOW + 23)
export function setSketch(s: SeqState, points: InkPoint[]) {
  const ink = (s.ink = points.slice(-768))
  if (ink.length && ink[0][2] === 0) ink[0] = [ink[0][0], ink[0][1], 1]
  const grid = s.steps[0]
  for (const row of grid) {
    row.notes.length = 0
    delete row.gates
  }
  for (const [x, pitch] of ink) {
    const row = grid[x]
    const note = Math.round(pitch)
    if (row && !row.notes.includes(note)) row.notes.push(note)
  }
  const [x, y] = ink.at(-1) ?? [0, 60]
  s.cursor = x
  s.xy = [x, y]
  s.penLifted = !ink.length
}
export function drawSketch(s: SeqState, x: number, y: number, begin = false) {
  x = clamp(Math.round(x), 0, 63)
  y = sketchPitch(y)
  const ink = sketchPoints(s).slice()
  const prev = ink.at(-1)
  if (!prev || begin || s.penLifted) {
    ink.push([x, y, 1])
  } else {
    const [u, v] = prev
    if (x === u && y === v) return
    const n = Math.max(1, Math.abs(x - u))
    for (let i = 1; i <= n; i++)
      ink.push([Math.round(u + ((x - u) * i) / n), sketchPitch(v + ((y - v) * i) / n), 0])
  }
  setSketch(s, ink)
}
export function backtrack(s: SeqState, count = 1) {
  const ink = sketchPoints(s)
  setSketch(s, ink.slice(0, Math.max(0, ink.length - count)))
}
export function turnPen(s: SeqState, index: number, amount: number) {
  const inc = Math.sign(amount)
  for (let step = 0; step < Math.min(Math.abs(amount), 64); step++) {
    const [x, y] = s.xy
    const nextX = index % 2 === 0 ? mod(x + inc, 64) : x
    const nextY = index % 2 === 1 ? sketchPitch(y + inc / 3) : sketchPitch(y)
    if (index >= 2) {
      s.xy = [nextX, nextY]
      s.penLifted = true
    } else {
      if (s.penLifted || !s.ink?.length) drawSketch(s, x, y, true)
      drawSketch(s, nextX, nextY, Math.abs(nextX - x) > 1)
    }
  }
  s.cursor = s.xy[0]
}

const cache = new WeakMap<InkPoint[], SketchLine[]>()
/** Read connected lines from left to right, including those drawn
 * backwards. A turn in the x direction starts a second voice. */
export function sketchLines(points: InkPoint[]): SketchLine[] {
  const prior = cache.get(points)
  if (prior) return prior
  const lines: SketchLine[] = []
  let run: InkPoint[] = []
  const finish = () => {
    if (!run.length) return
    if (run[0][0] > run.at(-1)![0]) run.reverse()
    lines.push({ start: run[0][0], pitches: run.map((p) => p[1]) })
    run = []
  }
  for (const p of points) {
    const prev = run.at(-1)
    if (prev) {
      const d = p[0] - prev[0]
      if (p[2] || Math.abs(d) > 1) finish()
      else if (d === 0) run.pop()
      else if (run.length > 1 && Math.sign(d) !== Math.sign(prev[0] - run[0][0])) {
        finish()
        run.push(prev)
      }
    }
    run.push(p)
  }
  finish()
  cache.set(points, lines)
  return lines
}
