import { clamp } from '../lib/music'

export type Vertex = { x: number; y: number }
export type Corners = [Vertex, Vertex, Vertex, Vertex]
export type Pixels = { width: number; height: number; data: Uint8ClampedArray }
export function rectangle(left = 0, top = 0, right = 1, bottom = 1): Corners {
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ]
}
export function boundedCorner(points: Corners, i: number, x: number, y: number) {
  const trial = points.slice() as Corners
  trial[i] = { x: clamp(x), y: clamp(y) }
  return validCorners(trial) ? trial : points
}
export function validCorners(p: Corners) {
  return p.every(({ x, y }, i) => {
    const b = p[(i + 1) % 4],
      c = p[(i + 2) % 4]
    return x >= 0 && y >= 0 && x <= 1 && y <= 1 && (b.x - x) * (c.y - y) - (b.y - y) * (c.x - x) > 0.00006
  })
}
export function sourceWidth(p: Corners, w: number, h: number) {
  const dist = (u: Vertex, v: Vertex) => Math.hypot((u.x - v.x) * w, (u.y - v.y) * h)
  return Math.round(Math.min(dist(p[0], p[1]), dist(p[3], p[2])))
}

// Locate a likely dark, roughly 2:1 window inside the pale chassis.
// Only a starting suggestion. A hand or a dark table can be larger than
// the OLED, so reject candidates touching the frame or with low solidity.
export function findPanel({ width: w, height: h, data }: Pixels): Corners | undefined {
  const n = w * h,
    eligible = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    const j = i * 4
    if (data[j + 3] > 200 && data[j] * 0.3 + data[j + 1] * 0.55 + data[j + 2] * 0.15 < 74) eligible[i] = 1
  }
  const stack = new Int32Array(n)
  let best = 0,
    result: Corners | undefined
  for (let start = 0; start < n; start++) {
    if (!eligible[start]) continue
    let size = 1,
      edge = 0
    eligible[start] = 0
    stack[0] = start
    const extremes = [
      [Infinity, 0],
      [-Infinity, 0],
      [-Infinity, 0],
      [Infinity, 0],
    ]
    const add = (j: number) => {
      if (eligible[j]) {
        eligible[j] = 0
        stack[size++] = j
      }
    }
    for (let k = 0; k < size; k++) {
      const pos = stack[k],
        x = pos % w,
        y = Math.floor(pos / w)
      if (x < 1 || x >= w - 1 || y < 1 || y >= h - 1) edge++
      if (x + y < extremes[0][0]) extremes[0] = [x + y, pos]
      if (x - y > extremes[1][0]) extremes[1] = [x - y, pos]
      if (x + y > extremes[2][0]) extremes[2] = [x + y, pos]
      if (x - y < extremes[3][0]) extremes[3] = [x - y, pos]
      if (x > 0) add(pos - 1)
      if (x < w - 1) add(pos + 1)
      if (y > 0) add(pos - w)
      if (y < h - 1) add(pos + w)
    }
    if (size < Math.max(130, n * 0.0009) || edge > 0) continue
    const points = extremes.map(([, pos]) => ({
      x: ((pos % w) + 0.5) / w,
      y: (Math.floor(pos / w) + 0.5) / h,
    })) as Corners
    if (!validCorners(points)) continue
    const width = sourceWidth(points, w, h)
    const height = sourceWidth([points[1], points[2], points[3], points[0]], w, h)
    const ratio = width / height,
      fill = size / (width * height)
    if (ratio < 1.25 || ratio > 2.85 || fill < 0.36 || fill > 1.6) continue
    const score = size * Math.exp(-2 * Math.abs(ratio - 2) - Math.abs(fill - 0.82))
    if (score > best) {
      best = score
      result = points
    }
  }
  return result
}

export function centeredPanel(w: number, h: number) {
  const width = Math.min(0.76, (1.42 * h) / w)
  const height = (width * w) / (2 * h)
  return rectangle((1 - width) / 2, (1 - height) / 2, (1 + width) / 2, (1 + height) / 2)
}

// Project the unit square onto a convex quadrilateral. Mapping output
// pixels back to the source gives a continuous crop, even at an angle.
export function projection([a, b, c, d]: Corners) {
  const dx = b.x - c.x,
    dy = b.y - c.y,
    ex = d.x - c.x,
    ey = d.y - c.y
  const sx = a.x - b.x + c.x - d.x,
    sy = a.y - b.y + c.y - d.y
  const det = dx * ey - dy * ex
  const g = (sx * ey - sy * ex) / det,
    k = (dx * sy - dy * sx) / det
  const xx = b.x - a.x + g * b.x,
    xy = d.x - a.x + k * d.x
  const yx = b.y - a.y + g * b.y,
    yy = d.y - a.y + k * d.y
  return (u: number, v: number) => {
    const m = 1 + g * u + k * v
    return { x: (a.x + xx * u + xy * v) / m, y: (a.y + yx * u + yy * v) / m }
  }
}

export function rectify(source: Pixels, corners: Corners, output: Pixels) {
  if (!validCorners(corners)) throw Error('Keep all four corners in order around the screen.')
  const { width: w, height: h, data } = source
  const project = projection(corners)
  let offset = 0
  for (let y = 0; y < output.height; y++) {
    const v = (y + 0.5) / output.height
    for (let x = 0; x < output.width; x++) {
      const p = project((x + 0.5) / output.width, v)
      const px = clamp(p.x * w - 0.5, 0, w - 1),
        py = clamp(p.y * h - 0.5, 0, h - 1)
      const ix = Math.floor(px),
        iy = Math.floor(py)
      const x1 = Math.min(w - 1, ix + 1),
        y1 = Math.min(h - 1, iy + 1)
      const a = 4 * (iy * w + ix),
        b = 4 * (iy * w + x1),
        c = 4 * (y1 * w + ix),
        d = 4 * (y1 * w + x1)
      const kx = px - ix,
        ky = py - iy
      for (let ch = 0; ch < 3; ch++) {
        const u = data[a + ch] * (1 - kx) + data[b + ch] * kx
        const l = data[c + ch] * (1 - kx) + data[d + ch] * kx
        output.data[offset++] = u * (1 - ky) + l * ky
      }
      output.data[offset++] = 255
    }
  }
}
