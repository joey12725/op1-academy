import type { Engine, Fx, Lfo, Quad } from './patches'
import { circle, round } from './layout'
import { mod } from '../lib/music'

const [blue, green, white, orange] = ['#50b8ff', '#13ee98', '#f1f5fb', '#ff613d']
const colors = [blue, green, white, orange]
const ink = '#0a0b10',
  grey = '#65737f',
  dim = '#284258',
  violet = '#bf89ff'
const tau = 2 * Math.PI
type Point = [number, number]

/** Small animated diagrams drawn on the 320 × 160 display. Values above
 * and below them stay legible in the magnified teaching view. */
export function drawModule(
  c: CanvasRenderingContext2D,
  mode: Engine | Fx | Lfo,
  params: Quad,
  time: number,
  energy: number,
  shape = 0,
) {
  c.save()
  c.beginPath()
  c.rect(3, 29, 314, 100)
  c.clip()
  const [a, b, d, e] = params.map((v) => v / 99)
  const line = (points: Point[], color = white, width = 2, fill?: string) => {
    c.beginPath()
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    if (fill) {
      c.closePath()
      c.fillStyle = fill
      c.fill()
    }
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  const arc = (x: number, y: number, r: number, color: string, from = 0, to = tau, width = 2) => {
    c.beginPath()
    c.arc(x, y, r, from, to)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  const plot = (f: (u: number) => Point, col: string, width = 2, count = 96) =>
    line(
      Array.from({ length: count + 1 }, (_, i) => f(i / count)),
      col,
      width,
    )
  const dot = (x: number, y: number, r: number, col = white) => circle(c, x, y, r, col)
  const caption = (s: string, x: number, y: number, col = white, size = 13) => {
    c.font = '500 ' + size + 'px "IBM Plex Mono", monospace'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = col
    c.fillText(s, x, y)
  }
  const meter = (x: number, v: number, col: string) => {
    for (let j = 0; j < 12; j++) round(c, x, 118 - j * 7, 14, 3, 0, j / 12 < v ? col : dim)
  }
  const dial = (x: number, y: number, r: number, v: number, col: string) => {
    const from = tau * 0.4,
      end = from + tau * 0.7 * v
    arc(x, y, r, grey, from, from + tau * 0.7)
    arc(x, y, r, col, from, end, 3)
    line(
      [
        [x, y],
        [x + Math.cos(end) * (r - 3), y + Math.sin(end) * (r - 3)],
      ],
      col,
    )
  }
  const ph = time * (energy > 0.01 ? 2.7 : 0.35)
  switch (mode) {
    case 'FM': {
      // Four operators. The chosen topology changes which ones modulate each other.
      const op: Point[] = [
        [44, 70],
        [123, 92],
        [198, 58],
        [274, 90],
      ]
      const routes = [
        [
          [0, 1],
          [1, 2],
          [2, 3],
        ],
        [
          [0, 2],
          [1, 2],
          [2, 3],
        ],
        [
          [0, 1],
          [0, 2],
          [1, 3],
          [2, 3],
        ],
        [
          [0, 3],
          [1, 3],
          [2, 3],
        ],
      ]
      for (const [i, j] of routes[Math.round(3 * d)]) line([op[i], [op[i][0], op[j][1]], op[j]], grey)
      op.forEach(([x, y], i) => {
        const r = 20 + params[i] * 0.11
        plot((u) => [x + Math.cos(tau * u + 1.57) * r, y + Math.sin(tau * u + 1.57) * r], colors[i], 2.6, 6)
        dot(x, y, r * 0.81, ink)
        caption(String(Math.round(params[i])).padStart(2, '0'), x, y, colors[i], 19)
      })
      break
    }
    case 'Dr Wave': {
      const n = 4 + Math.round(a * 16),
        dx = 292 / n
      for (let i = 0; i < n; i++) {
        const x = 14 + i * dx,
          y = 79 + Math.sin(ph + i * d * 3) * 17 * e,
          h = 12 + b * 30
        if (e > 0.02)
          line(
            [
              [x + e * 8, y + h],
              [x + dx + e * 8, y - h],
            ],
            violet,
            1,
          )
        line(
          [
            [x, y + h],
            [x + dx * 0.62, y - 1],
            [x + dx * 0.4, y + 1],
            [x + dx, y - h],
          ],
          orange,
          2.6,
        )
      }
      break
    }
    case 'Cluster': {
      const count = 2 + Math.round(a * 7)
      for (let i = 0; i < count; i++) {
        const spread = (i - (count - 1) / 2) * d
        plot(
          (u) => [
            14 + 292 * u,
            80 +
              Math.sin(ph + tau * u * (1 + spread * 0.24) + spread * 1.2) * (34 * (1 - u * b)) +
              (1 - e) * spread * 5,
          ],
          colors[i % 4],
          1.7,
        )
      }
      break
    }
    case 'Digital': {
      const n = 4 + Math.round(a * 5)
      const points: Point[] = Array.from({ length: n }, (_, i) => [
        159 + Math.sin(i * 4.1 + b * 3 + ph * 0.15) * (89 + d * 50),
        78 + Math.sin(i * 2.5 + e * 4 + ph * 0.6) * 43,
      ])
      line([...points, points[0]], violet, 1.8)
      points.forEach(([x, y], i) => dot(x, y, 4, colors[i % 4]))
      break
    }
    case 'String': {
      for (let i = 0; i < 16; i++) {
        plot(
          (u) => [
            32 + 12 * i + u * 89 + 4 * b * Math.sin(u * 13 + i * 0.4 + ph),
            35 +
              u * 86 -
              (i - 8) * e * 0.6 +
              Math.sin(u * 7 + ph + i * 0.5) * (5 + energy * 10) * Math.sin(Math.PI * u) * d +
              u * (a - 0.5) * (i - 8) * 3,
          ],
          colors[i >> 2],
          1.7,
        )
      }
      line(
        [
          [11, 35],
          [266, 35],
        ],
        grey,
      )
      line(
        [
          [83, 122],
          [307, 122],
        ],
        white,
      )
      break
    }
    case 'Pulse': {
      for (let j = 0; j < 10; j++)
        line(
          [
            [20 + 31 * j, 35],
            [20 + 31 * j, 121],
          ],
          dim,
          1,
        )
      for (let j = 0; j < 5; j++)
        line(
          [
            [16, 37 + j * 21],
            [306, 37 + j * 21],
          ],
          dim,
          1,
        )
      for (let i = 0; i < 2; i++) {
        plot(
          (u) => [
            16 + 290 * u,
            79 +
              (mod(u * (3 + 5 * a) + ph * 0.19 + i * d, 1) < 0.23 + e * 0.48 ? -1 : 1) *
                (10 + 29 * (i ? b : d)),
          ],
          i ? white : blue,
          2.5,
          206,
        )
      }
      break
    }
    case 'Phase': {
      for (let j = 0; j < 2; j++) {
        const x = 12 + 154 * j
        line(
          [
            [x, 79],
            [x + 141, 79],
          ],
          grey,
          1.2,
        )
        line(
          [
            [x + 70, 36],
            [x + 70, 119],
          ],
          dim,
          1.2,
        )
        for (let i = 0; i < 2; i++)
          plot(
            (u) => {
              const base = u * tau + ph * 0.37 + i * a * 4
              return [
                x + 139 * u,
                79 -
                  Math.sin(base + (j ? Math.sin(base * (1 + Math.round(d * 4))) * b * 3 : 0)) *
                    (37 - 18 * i) +
                  (u - 0.5) * (e - 0.5) * 29,
              ]
            },
            colors[2 * j + i],
          )
      }
      break
    }
    case 'D-Synth':
    case 'D-Box': {
      for (let i = 0; i < 2; i++) {
        const x = 43 + i * 231
        dial(x, 71, 27, i ? a : b, colors[i])
        caption(i ? 'II' : 'I', x, 110, colors[i])
      }
      for (let j = 0; j < 8; j++)
        line(
          [
            [86 + j * 8, 55],
            [98 + j * 8, 55],
          ],
          b * 8 > j ? green : dim,
          3,
        )
      plot(
        (u) => [
          85 + 148 * u,
          87 +
            Math.sin(u * tau * (1 + Math.round(b * 5)) + ph + Math.sin(u * 27) * e * 3) * 23 * (1 - d * u),
        ],
        white,
      )
      arc(193, 55, 12, orange)
      line(
        [
          [150, 55],
          [180, 55],
          [185, 51],
        ],
        grey,
      )
      break
    }
    case 'Voltage': {
      for (let k = 0; k < 3; k++)
        plot(
          (u) => {
            const v = mod(u * (2 + Math.round(d * 6)) + k * e * 0.48 + ph * 0.1, 1)
            return [
              10 + u * 300,
              79 + (2 * v - 1) * 33 * (0.35 + a * 0.65) + Math.sin(u * 31 + ph) * b * 10,
            ]
          },
          colors[k === 2 ? 3 : k],
          2.5,
          160,
        )
      break
    }
    case 'DNA': {
      for (let i = 0; i < 36; i++) {
        const x = 16 + 8.2 * i,
          angle = i * (0.16 + b * 0.49) + ph
        const y = Math.cos(angle) * 34 * (0.48 + 0.52 * a),
          noise = Math.sin(i * 9 + Math.round(time * 11)) * e * 9
        line(
          [
            [x, 77 - y],
            [x + d * 13, 77 + y + noise],
          ],
          grey,
          1,
        )
        dot(x, 77 - y, 2.9, blue)
        dot(x + d * 13, 77 + y + noise, 3, orange)
      }
      break
    }
    case 'Delay': {
      const x = 141,
        y = 78
      for (let i = 0; i < 5; i++) {
        const u = mod(time * (0.13 + b * 0.62) - i * 0.2, 1)
        arc(
          x,
          y,
          5 + u * (28 + 15 * a),
          u < 0.38 ? blue : u < 0.62 ? white : u < 0.85 + energy * 0.1 ? grey : dim,
          0,
          tau,
          1.6,
        )
      }
      line(
        [
          [x - 53, y - 46],
          [x + 53, y - 46],
          [x + 53, y + 46],
          [x - 53, y + 46],
          [x - 53, y - 46],
        ],
        blue,
        1.5,
      )
      line(
        [
          [20, 96 - d * 24],
          [x + 53, 96 - d * 24],
        ],
        orange,
      )
      line(
        [
          [x - 42 + 90 * a, 32],
          [x - 42 + 90 * a, 124],
        ],
        green,
      )
      meter(291, e, orange)
      caption('IN', 39, 64, orange)
      caption('FDB', 241, 60, white)
      caption('SPD', 241, 98, green)
      break
    }
    case 'Grid': {
      const plate = (x: number, y: number, w: number, h: number, col: string) => {
        line(
          [
            [x - w, y],
            [x, y - h],
            [x + w, y],
            [x, y + h],
            [x - w, y],
          ],
          col,
        )
        line(
          [
            [x - w, y],
            [x - w, y + 6],
            [x, y + h + 6],
            [x + w, y + 6],
            [x + w, y],
          ],
          col,
          1.4,
        )
      }
      plate(143, 83, 111, 33, blue)
      plate(143, 75 - d * 18, 26 + a * 79, 8 + b * 19, green)
      meter(292, e, orange)
      caption('X', 32, 54, blue)
      caption('Y', 95, 41, green)
      caption('Z', 246, 55, white)
      break
    }
    case 'Nitro': {
      const x = 111 + 75 * b
      for (let j = 0; j < 15; j++)
        line(
          [
            [x, 45],
            [15 + j * 20.75, 111],
          ],
          j % 2 ? blue : green,
          1.5,
        )
      for (let j = 1; j <= 8; j++) {
        const t = (j / 8) ** 1.65
        line(
          [
            [x + (15 - x) * t, 45 + t * 66],
            [x + (305 - x) * t, 45 + t * 66],
          ],
          j % 2 ? green : blue,
          1.5,
        )
      }
      dial(42, 60, 20, a, blue)
      dial(278, 60, 20, e, orange)
      const y = 113 - 45 * d
      line(
        [
          [159, 119],
          [159, y],
        ],
        white,
        5,
      )
      dot(159, y, 10, ink)
      arc(159, y, 10, white)
      caption('R', 159, y, white, 11)
      break
    }
    case 'Phone': {
      const x = 157,
        y = 98
      line(
        [
          [82, y - 8],
          [181, y - 34],
          [231, y - 16],
          [133, y + 21],
        ],
        white,
        2,
        ink,
      )
      line(
        [
          [82, y - 8],
          [82, y],
          [133, y + 28],
          [231, y - 9],
          [231, y - 16],
        ],
        grey,
        2,
      )
      for (let i = 0; i < 12; i++) {
        const j = i % 3,
          k = Math.floor(i / 3)
        dot(x + j * 10 - k * 11, y - 6 + j * 4 - k * 4, 2.8, d * 12 >= i ? green : grey)
      }
      c.save()
      c.translate(157, 54 + (1 - b) * 9)
      c.rotate(-0.24 + Math.sin(time * 26) * a * 0.022)
      round(c, -53, -9, 106, 13, 6, ink, blue)
      for (const x of [-61, 34]) round(c, x, -12, 28, 24, 6, ink, white)
      c.restore()
      meter(19, a, blue)
      meter(284, e, orange)
      break
    }
    case 'Punch': {
      // Two gloves, with the right glove advancing on each pulse.
      const reach = (0.5 + 0.5 * Math.sin(time * (1 + 5 * d))) * (8 + 19 * b + 12 * energy)
      for (let i = 0; i < 2; i++) {
        c.save()
        c.translate(i ? 220 - reach : 87, 78)
        c.scale(i ? -1 : 1, 1)
        const col = i ? orange : green
        round(c, -34, -14, 34, 28, 4, ink, col)
        round(c, -8, -29, 55, 54, 20, ink, col)
        round(c, -4, 4, 32, 26, 12, ink, col)
        line(
          [
            [-24, -10],
            [-24, 10],
          ],
          col,
        )
        c.restore()
      }
      for (let j = -1; j <= 1; j++)
        line(
          [
            [151 + j * 7, 43],
            [151 + j * 14, 35 - 5 * b],
          ],
          white,
        )
      meter(19, a, blue)
      meter(286, e, orange)
      break
    }
    case 'Spring': {
      meter(18, a, blue)
      meter(286, e, orange)
      line(
        [
          [49, 81],
          [271, 81],
        ],
        dim,
        1,
      )
      plot(
        (u) => {
          const ang = tau * (4 + 15 * b) * u
          const amp = 30 * (1 - u * 0.84 * d)
          return [
            55 + u * 203 + Math.sin(ang) * amp * 0.32,
            80 + Math.cos(ang) * amp + Math.sin(time * 7 + u * 6) * energy * 6,
          ]
        },
        white,
        2,
        260,
      )
      break
    }
    case 'CWO': {
      const nose = 88 + Math.sin(time * 3) * energy * 4
      for (let i = 0; i < 2; i++) {
        const dir = i === 0 ? -1 : 1
        c.save()
        c.translate(159, 0)
        c.scale(dir, 1)
        line(
          [
            [19, 53],
            [43, 46],
            [49, 33],
            [49, 51],
            [32, 70],
          ],
          white,
          2,
          ink,
        )
        line(
          [
            [31, 66],
            [65, 59],
            [58, 75],
            [36, 79],
          ],
          green,
          2,
          ink,
        )
        c.restore()
      }
      round(c, 124, 44, 70, 70, 24, ink, white)
      round(c, 121, nose, 76, 31, 15, ink, orange)
      for (const x of [143, 175]) {
        arc(x, 71, 8, white)
        dot(x + Math.cos(time * a * 21) * 3, 71 + Math.sin(time * a * 21) * 3, 3, blue)
        dot(x, nose + 12, 3.3, white)
      }
      dial(38, 55, 18, a, blue)
      dial(38, 101, 18, b, green)
      meter(275, d, white)
      meter(295, e, orange)
      break
    }
    case 'Crank':
    case 'Bender': {
      arc(93, 79, 37, blue)
      const angle = mode === 'Bender' ? (e - 0.5) * Math.PI : ((params[0] - 50) * Math.PI) / 12
      const dst: Point = [93 + Math.sin(angle) * 34, 79 - Math.cos(angle) * 34]
      line([[93, 79], dst], white, 6)
      dot(...dst, 10, orange)
      plot((u) => [140 + 159 * u, 80 + Math.sin(u * 16 + angle) * b * 31], green)
      break
    }
    case 'Element':
    case 'MIDI': {
      meter(23, b, green)
      meter(286, e, orange)
      if (mode === 'MIDI') {
        arc(103, 78, 41, blue)
        for (let i = 0; i < 5; i++) {
          const o = (i * Math.PI) / 4
          dot(103 + Math.cos(o) * 29, 76 + Math.sin(o) * 29, 5, white)
        }
        caption('CC ' + Math.round(params[0]), 208, 78, white, 20)
      } else {
        for (let i = 0; i < 3; i++) arc(103, 78, 14 + i * 13, colors[i])
        dot(103 + Math.sin(time) * energy * 29, 78 + Math.cos(time * 0.78) * energy * 29, 7, orange)
        caption(['TILT', 'INPUT', 'ENV', 'LEVEL'][Math.round(a * 3)], 211, 79, blue, 18)
      }
      break
    }
    case 'Tremolo':
    case 'Random':
    case 'Value': {
      const speed = mode === 'Random' ? b : a
      const depth = mode === 'Random' ? a : b
      line(
        [
          [17, 79],
          [305, 79],
        ],
        grey,
        1,
      )
      const osc = (u: number) => {
        const f = mod(u * (1 + speed * 6) + time * (0.17 + speed * 2), 1)
        if (mode === 'Random') return Math.sin(Math.floor((u + time * speed * 0.4) * 14) * 701)
        return (
          [Math.sin(tau * f), 2 * f - 1, Math.exp(-6 * f) * 2 - 1, f < 0.5 ? 1 : -1, f < 0.08 ? 1 : 0][
            shape
          ] ?? 0
        )
      }
      plot((u) => [19 + 280 * u, 78 - osc(u) * (12 + 28 * depth)], green, 2.7, 200)
      dot(159, 78 - osc(0.5) * (12 + 28 * depth), 6, white)
      break
    }
  }
  c.restore()
}
