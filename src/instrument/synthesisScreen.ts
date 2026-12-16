import { drumResponse } from '../audio/drumDynamics'
import { impulseShape, stringKnobs } from '../audio/string'
import type { DisplayState } from './machine'
import { clamp, keyIndex, mod, noteName } from '../lib/music'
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
  led,
  line,
  plot,
  red,
  tau,
  teal,
  text,
  white,
  violet,
  type Pen,
  type Vertex,
} from './oled'

/** The little drum diagram is a response curve. The horizontal middle bar
 * moves with green. Orange slides both break points as a pair. */
function drawDrumEnvelope(c: Pen, m: DisplayState) {
  const { attack, body, level, region } = drumResponse(m.patch.adsr)
  const left = 40,
    right = 280,
    zero = 80
  const mid = zero - 23 * level
  const a = left + 40 + 72 * region,
    b = a + 88
  const front = mid - 46 * attack,
    tail = mid - 46 * body
  c.save()
  c.setLineDash([4.8, 2.2])
  plot(
    c,
    [
      [left, zero],
      [right, zero],
    ],
    '#435b9d',
    1.35,
  )
  c.restore()
  const ramp = (x: number, y: number, to: number, end: number, color: string) => {
    const dx = to - x
    // Shorter regions curl nearly vertically at the inner pin.
    const knee = clamp((Math.abs(dx) - 39) / 72)
    const bend = 0.54 * knee
    c.beginPath()
    c.moveTo(x, y)
    c.bezierCurveTo(
      x + dx * 0.55,
      y + (end - y) * bend * 0.56,
      to - dx * bend * 0.67,
      end - (end - y) * 0.58,
      to,
      end,
    )
    c.strokeStyle = color
    c.lineWidth = 1.6
    c.stroke()
  }
  ramp(left, mid, a, front, blue)
  ramp(right, mid, b, tail, white)
  plot(
    c,
    [
      [a, front],
      [a, mid],
    ],
    '#4b6bc4',
    1.2,
  )
  plot(
    c,
    [
      [b, mid],
      [b, tail],
    ],
    '#4b6bc4',
    1.2,
  )
  plot(
    c,
    [
      [a, mid],
      [b, mid],
    ],
    green,
    1.7,
  )
  dot(c, left, mid, 3.3, blue)
  dot(c, right, mid, 3.3, white)
  dot(c, a, mid, 3.3, green)
  dot(c, b, mid, 3.3, green)
  if (Math.abs(front - mid) > 1) dot(c, a, front, 3.3, blue)
  if (Math.abs(tail - mid) > 1) dot(c, b, tail, 3.3, white)
}

export function drawEnvelope(c: Pen, m: DisplayState, now: number) {
  const p = m.patch
  if (m.kind === 'drum') return drawDrumEnvelope(c, m)
  if (m.shift) {
    text(c, 'PLAYMODE', 39, 58, 19, blue)
    text(c, p.play, 210, 58, 19, blue, 'left', 91)
    text(c, 'PORTAMENTO', 39, 94, 18, green)
    text(c, String(p.glide).padStart(2, '0'), 210, 94, 19, green)
    return
  }
  const [a, d, s, r] = p.adsr.map((v) => v / 99)
  const x1 = 29 + a * 82,
    x2 = x1 + 14 + d * 51,
    x3 = 285 - 96 * r,
    base = 139,
    peak = 29,
    y = base - s * (base - peak)
  const path = (fn: (t: number) => Vertex, col: string) =>
    plot(
      c,
      Array.from({ length: 57 }, (_, i) => fn(i / 56)),
      col,
      1.8,
    )
  const stages = [
    (u: number): Vertex => [23 + (x1 - 23) * u, base - (base - peak) * u ** 0.58],
    (u: number): Vertex => [x1 + (x2 - x1) * u, y + (peak - y) * (1 - u) ** 3],
    (u: number): Vertex => [x2 + (x3 - x2) * u, y],
    (u: number): Vertex => [x3 + (295 - x3) * u, base + (y - base) * (1 - u) ** 2.5],
  ]
  plot(
    c,
    [
      [22, base],
      [295, base],
    ],
    dim,
    1.35,
  )
  for (const x of [x1, x2, x3])
    for (let v = x === x1 ? peak : y; v < base - 3; v += 5)
      plot(
        c,
        [
          [x, v],
          [x, v + 2],
        ],
        dim,
        1.2,
      )
  dot(c, 23, base, 3, blue)
  stages.forEach((fn, i) => {
    path(fn, i === 1 ? green : blue)
    dot(c, ...fn(1), 3.3, [green, green, blue, blue][i])
  })
  if (m.keys.size) {
    const t = mod(now * 0.0017, 3)
    dot(c, ...stages[Math.floor(t)](t % 1), 3.6, white)
  }
}

// Downsample once on import. Taking peaks of windows keeps short transients
// visible even at the physical size of the display.
const envelopes = new WeakMap<Float32Array, Float32Array>()
function peaks(buffer?: Float32Array) {
  if (!buffer) return
  const cached = envelopes.get(buffer)
  if (cached) return cached
  const size = 4096
  const samples = new Float32Array(size)
  const stride = Math.max(1, Math.floor(buffer.length / size))
  for (let i = 0; i < size; i++) {
    const index = Math.floor((buffer.length * i) / size)
    let maximum = 0
    for (let j = 0; j < stride && index + j < buffer.length; j++)
      maximum = Math.max(maximum, Math.abs(buffer[index + j]))
    samples[i] = maximum
  }
  envelopes.set(buffer, samples)
  return samples
}

export function drawSample(c: Pen, m: DisplayState, now: number, buffer?: Float32Array) {
  const drum = m.patch.engine === 'Drum',
    slice = m.slice
  const reverse = drum ? slice.reverse : m.patch.alt[0] > 49
  const sample = peaks(buffer)
  const params = m.patch.params.map((n) => n / 99)
  const start = drum ? slice.start : params[0],
    end = drum ? slice.end : params[3]
  const pad = drum ? Math.max(0.005, (end - start) * 0.25) : 0
  const left = Math.max(0, start - pad),
    right = Math.min(1, end + pad)
  const l = drum ? left : 0,
    r = drum ? right : 1
  const sx = (u: number) => 20 + clamp((u - l) / (r - l || 1)) * 278
  const level = (u: number, span: number) => {
    if (sample) {
      const a = Math.floor(u * (sample.length - 1)),
        count = clamp(Math.ceil(sample.length * span), 1, 128)
      let max = 0
      for (let i = a; i < Math.min(a + count, sample.length); i++) max = Math.max(max, sample[i])
      return Math.min(1, Math.pow(max, 0.72))
    }
    const t = mod(u * (drum ? 24 : 4), 1)
    return Math.exp(-t * 3.8) * (0.78 + 0.15 * Math.cos(u * 1034) + 0.07 * Math.sin(u * 3148))
  }
  const overview = (t: number) => 29 - 15 * level(t, 1 / 220)
  const sy = (u: number) =>
    137 -
    91 *
      level(u, (r - l) / 278) *
      (drum ? Math.min(1, slice.gain / 0.84) : Math.min(1, m.patch.alt[3] / 80))
  const wave = (x: number, w: number, n: number, y: (t: number) => number, main: boolean) => {
    const a = main ? l : 0,
      b = main ? r : 1
    const points: Vertex[] = []
    for (let j = 0; j <= n; j++) points.push([x + (j / n) * w, y(a + (j / n) * (b - a))])
    const color = drum ? teal : '#313865'
    plot(c, points, color, 1.5)
    const range = points.filter(
      ([px]) => px >= x + (w * (start - a)) / (b - a) && px <= x + (w * (end - a)) / (b - a),
    )
    if (range.length) plot(c, range, drum ? green : blue, 1.45)
  }
  wave(drum ? 107 : 20, drum ? 146 : 278, 250, overview, false)
  wave(20, 278, 278, sy, true)
  if (drum) {
    text(c, noteName(m.current), 12, 22, 17, white, 'left', 37)
    dot(c, 55, 27, 3.1, green)
    plot(
      c,
      [
        [58, 27],
        [58, 14],
      ],
      green,
      1.7,
    )
    text(c, (slice.pitch >= 0 ? '+' : '') + slice.pitch, 65, 22, 17, green, 'left', 35)
    const direction = slice.mode
    c.save()
    c.translate(281, 23)
    c.scale(reverse ? -1 : 1, 1)
    if (direction === 2) draw(c, 'M-3-5H9a5 5 0 0 1 0 10h-18a5 5 0 0 1 0-10h1M-4-5L1-9V-1Z', red, 1.65)
    else draw(c, 'M-14 0H6M9 0L3-4V4Z' + (direction === 0 ? 'M13-6V6' : ''), red, 1.6, red)
    c.restore()
    for (const [value, col] of [
      [start, blue],
      [end, white],
    ] as const) {
      const x = sx(value)
      for (let y = 44; y < 138; y += 5)
        plot(
          c,
          [
            [x, y],
            [x, y + 2],
          ],
          teal,
          1.2,
        )
      dot(c, x, sy(value), 6, 'transparent', col, 1.8)
      dot(c, x, sy(value), 2.4, col)
    }
  } else {
    for (const [j, u] of params.entries()) {
      const x = sx(u),
        y = sy(u)
      dot(c, x, y, 6, 'transparent', led[j], 1.7)
      dot(c, x, y, 2.15, led[j])
    }
    if (reverse) draw(c, 'M301 41H280L286 35M280 41L286 47', red)
  }
  if (m.keys.size) {
    const phase = mod(now / 1050, 1)
    const play = sx(start + (end - start) * (reverse ? 1 - phase : phase))
    plot(
      c,
      [
        [play, 48],
        [play, 138],
      ],
      white,
      1.1,
    )
  }
}

function synthPair(c: Pen, m: DisplayState, time: number) {
  const drum = m.patch.engine === 'D-Box'
  const first = drum ? m.dbox.main : m.patch.params,
    second = drum ? m.dbox.second : m.patch.alt
  for (const [row, values] of [first, second].entries()) {
    c.save()
    c.translate(17, 14 + row * 66)
    if (row !== +m.shift) c.globalAlpha = 0.45
    const [a, b, d] = values.map((v) => v / 99)
    const tone = row ? blue : violet
    box(c, 0, 0, 166, 63, dim, 1.3)
    for (const x of [56, 106])
      plot(
        c,
        [
          [x, 2],
          [x, 61],
        ],
        dim,
        1.15,
      )
    text(c, row + 1, 6, 10, 9, tone)
    text(c, (values[0] > 50 ? '+' : '') + (values[0] - 50), 44, 10, 8, tone, 'right', 22)
    if (!drum && !row) {
      draw(c, 'M9 30h9l8 -8 13 16h9', tone)
      plot(
        c,
        [
          [8, 23 + 22 * a],
          [48, 23 + 22 * a],
        ],
        blue,
      )
    } else {
      for (let i = 0; i < 15; i++) {
        const pos = (i / 14) * 4.9 + 2.26
        const at = (r: number): Vertex => [28 + Math.cos(pos) * r, 36 + Math.sin(pos) * r]
        plot(c, [at(14), at(17)], grey, 1.15)
      }
      dot(c, 28, 36, 10, black, tone)
      plot(
        c,
        [
          [28, 36],
          [28 + Math.cos(a * 4.9 + 2.26) * 9, 36 + Math.sin(a * 4.9 + 2.26) * 9],
        ],
        tone,
      )
    }
    draw(c, 'M63 13V9L71 13M63 34V29H68V34H72M63 54Q65 48 67 54T71 54', tone)
    for (let j = 0; j < 12; j++)
      plot(
        c,
        [
          [78, 9 + j * 4.1],
          [92, 9 + j * 4.1],
        ],
        j % 3 ? dim : white,
        1,
      )
    box(c, 78, 6 + 45 * b, 14, 5, tone, 1.5, black)
    text(c, 'DECAY', 112, 8, 5.6, grey, 'left', 22, 0.9)
    text(c, 'LONG', 161, 8, 5.6, white, 'right', 18, 0.9)
    text(c, 'SHORT', 112, 55, 5.6, grey, 'left', 23, 0.9)
    text(c, 'ATTACK', 161, 55, 5.6, white, 'right', 22, 0.9)
    dot(c, 137, 33, 10, black, grey)
    const angle = d * 5 + 2.2
    plot(
      c,
      [
        [137, 33],
        [137 + Math.cos(angle) * 9, 33 + Math.sin(angle) * 9],
      ],
      white,
    )
    for (let i = 0; i < 4; i++) dot(c, 116, 22 + i * 7, 1.75, i < 4 * d ? tone : dim)
    c.restore()
  }
  const x = 244,
    y = 74,
    accent = m.shift ? red : blue
  box(c, 185, 14, 116, 100, dim, 1.3)
  text(c, 'MODE', 197, 21, 6.5, white)
  text(c, 'FILTER', 295, 21, 6.5, white, 'right')
  const amount = (m.shift ? second : first)[3] / 99
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * 4.7 + Math.PI * 0.75
    const at = (r: number): Vertex => [x + Math.cos(a) * r, y + Math.sin(a) * r]
    plot(c, [at(28), at(i % 6 === 0 ? 39 : 34)], i < 36 * amount ? accent : dim, 1.3)
    if (i % 6 === 0) badge(c, String(1 + i / 6), ...at(48), 11, 11, red)
  }
  dot(c, x, y, 25, black, white)
  dot(c, x, y, 13, black, dim)
  const theta = amount * 4.7 + Math.PI * 0.75
  plot(
    c,
    [
      [x, y],
      [x + Math.cos(theta) * 23, y + Math.sin(theta) * 23],
    ],
    red,
    1.7,
  )
  text(c, '0', x, 105, 7, grey, 'center')
  const w = drum ? 57 : 116
  box(c, 185, 116, w, 27, dim, 1.3)
  plot(
    c,
    Array.from({ length: 16 }, (_, j) => [
      189 + ((w - 8) * j) / 15,
      129 + 9 * Math.sin(j * 2.7 + time * 4) * Math.exp(-j * 0.04),
    ]),
    drum ? green : violet,
    1.5,
  )
  if (drum)
    for (let j = 0; j < 24; j++)
      box(
        c,
        246 + (j % 6) * 9,
        117 + (j >> 0) - (j % 6),
        6,
        4,
        j === keyIndex(m.current) ? red : '#8a5133',
        1,
        j === keyIndex(m.current) ? red : black,
      )
}

export function drawSynth(c: Pen, m: DisplayState, time: number, energy: number) {
  const p = m.patch
  const [a, b, d, e] = p.params.map((x) => x / 99)
  const phase = time * (0.6 + energy * 6)
  switch (p.engine) {
    case 'FM': {
      const nodes: Vertex[] = [
        [95, 46],
        [139, 68],
        [164, 111],
        [218, 85],
      ]
      const [x, y] = nodes[2]
      nodes[2] = [x + d * 15, y - d * 30]
      for (const [i, [x, y]] of nodes.entries()) {
        const w = 26 + Math.sin(phase + i) * 1.15,
          h = 16
        const k = i === (m.activeDial ?? 1) ? led[i] : '#08334f'
        plot(
          c,
          [
            [x - w, y - h],
            [x, y - 2 * h],
            [x + w, y - h],
            [x + w, y + h],
            [x, y + 2 * h],
            [x - w, y + h],
            [x - w, y - h],
          ],
          k,
        )
        plot(
          c,
          [
            [x, y - 2 * h],
            [x, y + 2 * h],
          ],
          k,
          1.1,
        )
        plot(
          c,
          [
            [x - w, y + h],
            [x, y],
            [x + w, y + h],
          ],
          k,
        )
        text(c, String(p.params[i]).padStart(2, '0'), x, y, 20, led[i], 'center', 38)
      }
      break
    }
    case 'Cluster': {
      const col = ['#00eeff', '#77abff', '#6c4f85', '#8f5c69', '#9d58c8', red]
      for (let j = 0; j < 4; j++) {
        const x = 50 + j * 72
        for (const n of [-1, 1]) {
          plot(
            c,
            [
              [x + n * 14, 41],
              [x + n * 21, 41],
            ],
            dim,
          )
          plot(
            c,
            [
              [x, 41 + n * 14],
              [x, 41 + n * 21],
            ],
            dim,
          )
        }
        const angle = (p.params[j] / 99) * 5 + 2.25
        plot(
          c,
          [
            [x, 41],
            [x + Math.cos(angle) * 20, 41 + Math.sin(angle) * 20],
          ],
          led[j],
          1.55,
        )
        dot(c, x, 41, 3.1, led[j])
      }
      for (let j = 0; j < 6; j++) {
        const center = 0.5 + Math.sin(j * 5 + phase) * (0.12 + d * 0.4)
        plot(
          c,
          Array.from({ length: 110 }, (_, k) => {
            const u = k / 109
            const drift = 10 * Math.sin(phase + u * 7 + j) * e
            return [
              12 + 296 * u,
              96 +
                8.5 * j +
                drift -
                38 *
                  Math.exp(-((u - center) ** 2) / (0.003 + b * 0.051)) *
                  (0.4 + Math.sin(j + 0.3) * 0.3 + a * 0.56),
            ]
          }),
          col[j],
          j <= a * 6 ? 1.45 : 0.8,
        )
      }
      break
    }
    case 'Digital': {
      const count = 5 + Math.round(a * 3)
      const points = Array.from({ length: count }, (_, j): Vertex => [
        159 + Math.cos(j * 2.5 + b + phase * 0.13) * (72 + d * 57),
        80 + Math.sin(j * 3.8 + b * 3 + phase * 0.23) * (44 + 22 * e),
      ])
      plot(c, [...points, points[0]], violet)
      for (const [i, pt] of points.entries()) dot(c, ...pt, 2.9, led[i % 4])
      break
    }
    case 'Dr Wave': {
      // Paired strokes, with their discontinuity at the centre.
      for (let j = 0; j < 15; j++) {
        const x = 23 + j * 18.8,
          y = 80 + e * 9 * Math.cos(phase + j * 0.5)
        const length = 16 + 21 * a,
          slope = 7 + 11 * b
        const bend = 8 * Math.sin(phase + j * 0.42 + d * 5) * e
        const gap = 2 + d * 7
        plot(
          c,
          [
            [x + slope, y - length - 5],
            [x + 3 + bend, y - 4],
            [x + 7 + bend, y - 4],
            [x - gap, y + 3],
          ],
          red,
          1.55,
        )
        plot(
          c,
          [
            [x + gap * 0.5 + bend, y + gap],
            [x - 9 - bend, y + length + 8],
          ],
          red,
          1.55,
        )
      }
      break
    }
    case 'String': {
      const k = stringKnobs(p.params)
      const ramp = [
        '#687eff',
        '#327aff',
        '#009fff',
        '#00c9ec',
        '#00e7c8',
        '#1cefa8',
        '#89a5bd',
        '#a8afbd',
        '#d0d4db',
        '#fcf5ff',
        '#ff5f85',
        '#f73156',
        '#d63888',
        '#a646aa',
        '#eb4257',
      ]
      for (let j = 0; j < 10; j++) {
        plot(
          c,
          [
            [67 + j * 11.3, 105 + j * 4],
            [181 + j * 11.3, 76 + j * 4],
          ],
          line,
          1.2,
        )
        plot(
          c,
          [
            [67 + j * 12, 105 - j * 3],
            [179 + j * 12, 144 - j * 3],
          ],
          line,
          1.2,
        )
      }
      for (let j = 0; j < 15; j++) {
        const x = 72 + j * 8
        if (j === 0 || j === 14) c.setLineDash([3, 3])
        const points = Array.from({ length: 30 }, (_, index): Vertex => {
          const t = index / 29,
            amp = (1 - t) * t * (10 + 27 * k.tension)
          return [
            x + Math.pow(t, 0.6 + k.tension * 1.65) * 81 + Math.sin(phase + 9 * t + j * k.detune) * amp,
            15 + t * (113 - j * 2.85) + amp * k.decay * Math.sin(17 * t + j),
          ]
        })
        plot(c, points, ramp[j], 1.9)
        c.setLineDash([])
      }
      text(c, 'MAX', 14, 18, 7, grey, 'left', 22, 1.1)
      text(c, 'MIN', 14, 108, 7, grey, 'left', 22, 1.1)
      for (let i = 0; i < 21; i++)
        plot(
          c,
          [
            [44, 15 + i * 4.6],
            [62, 15 + i * 4.6 - i * 0.2],
          ],
          i >= (1 - k.decay) * 21 ? green : line,
          1.25,
        )
      for (const side of [-1, 1]) {
        const offset = side * (10 + 33 * k.detune)
        dot(c, 218 + offset, 126 - offset * 0.24, 3, white)
      }
      for (let j = 0; j < 8; j++) {
        const y = 142 - impulseShape(j * 0.32, k.type) * 4
        plot(
          c,
          [
            [16 + j * 10, y],
            [25 + j * 10, y],
          ],
          grey,
          1.6,
        )
      }
      text(c, p.params[3], 300, 28, 26, white, 'right', 48)
      break
    }
    case 'Pulse': {
      c.setLineDash([1.3, 3])
      for (let i = 0; i < 11; i++)
        plot(
          c,
          [
            [32 + i * 26, 15],
            [32 + i * 26, 146],
          ],
          teal,
          0.9,
        )
      for (let j = 0; j <= 5; j++)
        plot(
          c,
          [
            [32, 15 + j * 26],
            [292, 15 + j * 26],
          ],
          teal,
          0.9,
        )
      c.setLineDash([])
      text(c, 'F', 32, 21, 13, blue)
      text(c, 'M', 215, 21, 13, red)
      for (let j = 0; j < 4; j++) dot(c, 58 + j * 10, 22, 7, black + '00', j < 4 * a ? blue : teal)
      for (let j = 0; j < 4; j++) {
        const x = 91 + j * 22
        draw(c, 'M' + x + ' 28h7q3 0 3-5v-2q0-5 4-5t4 5v2q0 5 4 5', j % 2 ? teal : '#08cae3')
      }
      draw(c, 'M240 28H291M240 14H257V18H276V14H291', red, 1.15)
      const w = 5 + a * 15
      const h1 = 145 - 96 * b,
        h2 = 145 - 87 * d
      const pts: Vertex[] = [[32, 145]]
      for (let j = 0; j < 4; j++) {
        const x = 74 + j * 55 + Math.sin(phase + j) * e * 9,
          y = j % 2 ? h2 : h1
        pts.push([x, 145], [x, y], [x + w, y], [x + w, 145])
      }
      c.setLineDash([2, 3])
      plot(
        c,
        [
          [31, h1],
          [pts[1][0], h1],
          [pts[1][0], 145],
        ],
        teal,
      )
      plot(
        c,
        [
          [pts[1][0], h2],
          [pts[9][0], h2],
        ],
        teal,
      )
      c.setLineDash([])
      text(c, 'H', 49, 94, 13, '#00dfff')
      text(c, 'T', 105, 94, 13, '#00dfff')
      plot(c, [...pts, [292, 145]], white, 1.5)
      break
    }
    case 'Phase': {
      for (const j of [0, 1]) {
        const x = 30 + 147 * j
        plot(
          c,
          [
            [x, 135],
            [x, 25],
            [x - 2, 29],
            [x, 25],
            [x + 2, 29],
          ],
          grey,
          1.1,
        )
        plot(
          c,
          [
            [x, 80],
            [x + 124, 80],
            [x + 121, 78],
            [x + 124, 80],
            [x + 121, 82],
          ],
          grey,
          1.1,
        )
        for (const k of [0, 1]) {
          const amplitude = (k ? -27 : -48) * (j ? 1 - 0.42 * e : 1)
          const shift = (k ? 0.5 : b * 0.45) * Math.PI
          plot(
            c,
            Array.from({ length: 108 }, (_, i) => {
              const t = i / 107
              const phaseShift = j ? t * (2.5 + d * 3) + Math.sin(t * 7) * a * 0.28 : t
              return [
                x + 13 + 100 * t,
                80 +
                  amplitude *
                    Math.sin(tau * phaseShift + shift * Math.sin(Math.PI * t) + Math.sin(phase) * 0.1),
              ]
            }),
            j ? (k ? red : '#6e2541') : k ? green : blue,
            1.4,
          )
        }
        c.setLineDash([3, 2])
        plot(
          c,
          [
            [x, 59],
            [x + 120, 59],
          ],
          j ? white : teal,
          1.1,
        )
        c.setLineDash([])
        text(c, j ? 'R' : 'B', x + 74, 39, 13, j ? white : green)
        text(c, j ? 'W' : 'A', x + 29, 122, 13, j ? '#862340' : green)
        dot(c, x, 80, 2, grey)
        for (const edge of [x + 13, x + 113]) dot(c, edge, 80, 2.3, j ? red : green)
      }
      break
    }
    case 'Voltage': {
      text(c, 'A', 26, 22, 13, blue)
      plot(
        c,
        [
          [43, 29],
          [78, 29],
        ],
        blue,
        1.4,
      )
      plot(
        c,
        [
          [61, 29],
          [49 + 25 * a, 19],
        ],
        red,
        1.45,
      )
      draw(c, 'M242 14L234 21H241L235 29', red)
      text(c, Math.round(e * 235) + ' V', 250, 22, 13, red)
      text(c, '+', 72, 66, 17, green)
      text(c, '-', 228, 66, 17, green)
      for (const k of [0, 1])
        plot(
          c,
          Array.from({ length: 47 }, (_, j) => {
            const x = j / 46
            const wave = Math.sin(x * 35 + phase) * Math.cos(11 * x + phase) ** 6
            return [80 + x * 154 + k * 1.55, 88 + wave * (12 + b * 21) * (0.6 + d * 0.6)]
          }),
          k ? white : red,
          1.2,
        )
      dot(c, 80, 88, 3.4, green)
      dot(c, 235, 88, 3.4, green)
      break
    }
    case 'DNA': {
      for (const k of [-1, 1]) {
        c.save()
        c.translate(160, 80)
        c.scale(k, 1)
        for (let j = 0; j < 4; j++) {
          const r = 43 - j * 11
          const bend = Math.sin(phase * (0.6 + b) + j * 0.26) * (0.5 + e * 7)
          const x = clamp(r + (a - 0.5) * 14, 2, 54)
          plot(
            c,
            [
              [x, -45],
              [bend, -45 + x],
              [-x, -45],
            ],
            grey,
            1.6,
          )
          plot(
            c,
            [
              [x, 45],
              [bend, 45 - x],
              [-x, 45],
            ],
            grey,
            1.6,
          )
        }
        const w = 24 + 14 * d
        plot(
          c,
          [
            [62, -45],
            [126, 18],
            [95, 47],
            [62, 15],
            [126, -45],
          ],
          grey,
          1.6,
        )
        plot(
          c,
          [
            [94, -w],
            [94 + w, 0],
            [94, w],
            [94 - w, 0],
            [94, -w],
          ],
          grey,
          1.6,
        )
        c.restore()
      }
      break
    }
    case 'D-Synth':
    case 'D-Box':
      synthPair(c, m, time)
      break
  }
}
