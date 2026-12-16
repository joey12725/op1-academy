import { lfoHz, parameter, routeGroup } from '../audio/targets'
import type { DisplayState } from './machine'
import { clamp, mod } from '../lib/music'
import {
  badge,
  black,
  blue,
  box,
  dim,
  dial,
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

const meter = (c: Pen, x: number, y: number, n: number, value: number, width = 11) => {
  for (let j = 0; j < n; j++) {
    const yy = y - 4.3 * j
    plot(
      c,
      [
        [x, yy],
        [x + width, yy],
      ],
      j / n > value ? line : j > n * 0.7 ? violet : red,
      1.5,
    )
  }
}
function mainDial(c: Pen, v: number, label: string, x: number, y: number, color: string) {
  text(c, label, x, y, 12, color, 'center', 47)
  dial(c, x, y + 28, 21, v, color)
}
function numeric(c: Pen, v: number, label: string, x: number, y: number, color: string, ink = white) {
  text(c, label, x, y, 12, color, 'center', 48)
  text(c, String(v).padStart(2, '0'), x, y + 29, 34, ink, 'center', 45, 1.45)
}
function effect(c: Pen, m: DisplayState, time: number, volume: number) {
  const fx = m.page === 'mixer' ? m.settings.mix : m.patch
  const values = fx.fx
  const [a, b, d, e] = values.map((x) => x / 99)
  const phase = time * (1 + 3 * b)
  const rise = Math.max(0.025, Math.min(1, volume * 2.2))
  switch (fx.effect) {
    case 'Delay': {
      const x = 97 + 115 * a,
        y = 81 + 45 * (b - 0.5)
      box(c, 96, 14, 130, 130, dim, 1.65)
      c.save()
      c.beginPath()
      c.rect(96, 14, 130, 130)
      c.clip()
      for (let i = 0; i < 4 + Math.round(d * 5); i++) {
        const growth = mod((i + phase * 0.56) * 0.22, 1)
        dot(
          c,
          x + (161 - x) * growth,
          y + (79 - y) * growth,
          7 + 58 * growth,
          'transparent',
          growth > 0.65 ? dim : '#465e99',
          1.45,
        )
      }
      c.restore()
      plot(
        c,
        [
          [96, y],
          [226, y],
        ],
        dim,
      )
      plot(
        c,
        [
          [x, 14],
          [x, 144],
        ],
        dim,
      )
      plot(
        c,
        [
          [96, y],
          [x, y],
        ],
        red,
      )
      dot(c, x, y, 9, 'transparent', blue, 1.5)
      dot(c, x, y, 2.3, red)
      text(c, 'INPUT', 53, y, 9, red, 'center')
      text(c, e > 0.5 ? 'R' : 'L', 104, 23, 9, violet, 'center')
      numeric(c, values[2], 'FDB', 260, 21, violet)
      numeric(c, values[1], 'SPEED', 260, 90, violet, green)
      break
    }
    case 'Grid': {
      const project = (x: number, y: number, h = 0): Vertex => [121 + (x - y) * 9.2, 44 + (x + y) * 4.9 - h]
      for (let j = 0; j <= 10; j++) {
        plot(c, [project(0, j), project(10, j)], line, 1.25)
        plot(c, [project(j, 0), project(j, 10)], line, 1.25)
      }
      const prism = (w: number, l: number, z: number, color: string) => {
        const layer = (h: number) => [
          project(0, 0, h),
          project(w, 0, h),
          project(w, l, h),
          project(0, l, h),
          project(0, 0, h),
        ]
        plot(c, layer(0), color, 1.45)
        const top = layer(z)
        plot(c, top, color, 1.45)
        for (let i = 0; i < 4; i++) plot(c, [top[i], layer(0)[i]], color)
      }
      prism(1 + 9 * a, 10, 6 + d * 4, blue)
      prism(1 + 9 * a, 1 + 9 * b, 17 + 19 * d + Math.sin(phase) * rise * 5, green)
      text(c, 'X', 36, 45, 13, blue)
      text(c, 'Y', 75, 23, 13, green)
      badge(c, 'Z FDB', 230, 23, 43, 17, grey)
      const hh = 5 + d * 53
      draw(
        c,
        'M224 99l6 3 6-3 -6-3ZM224 99v-' +
          hh +
          'l6-3 6 3v' +
          hh +
          'M230 102v-' +
          hh +
          'l6-3M230 ' +
          (102 - hh) +
          'l-6 -3',
        white,
      )
      text(c, values[2], 231, 126, 14, white, 'center')
      text(c, 'MIX', 279, 23, 14, red, 'center')
      meter(c, 271, 131, 21, e)
      for (let j = 0; j < 11; j++)
        plot(
          c,
          [
            [286, 131 - j * 8.6],
            [290, 131 - j * 8.6],
          ],
          dim,
        )
      break
    }
    case 'Nitro': {
      draw(
        c,
        'M15 14L67 21H250L305 14M14 100H101L136 119H302M14 106H99L123 125V132M13 111H95L122 139M137 155L140 125H180L183 155M206 155L204 126H294L299 155',
        grey,
        1.5,
      )
      mainDial(c, a, 'FREQ', 47, 38, blue)
      mainDial(c, e, 'FREQ', 273, 38, red)
      for (let j = 0; j < 30; j++) {
        const h = clamp(
          rise * (0.24 + Math.sin(j * 0.7 + phase) * 0.18 + Math.sin(j * 4.13) * 0.2) + 0.38 * b + 0.33 * d,
        )
        const x = 117 + j * 3.1
        plot(
          c,
          [
            [x, 49],
            [x, 49 - h * 22],
          ],
          j % 3 ? dim : blue,
          1.5,
        )
      }
      const travel = mod(phase, 1)
      for (let i = 0; i < 17; i++) {
        const t = (i + travel) / 17,
          y = 52 + t * 64,
          w = 31 + 96 * t
        for (let k = -5; k < 5; k++) {
          const x = 160 + k * w * 0.2
          if (y > 98 && x < 106 + (y - 98) * 1.9) continue
          plot(
            c,
            [
              [x, y],
              [x + w * 0.2 - 3, y],
            ],
            (i + k) % 4 === 0 ? dim : t > 0.47 ? green : teal,
            1.55,
          )
        }
      }
      text(c, 'FF', 23, 127, 13, green)
      for (let i = 0; i < 4; i++)
        text(c, i + 4, 55 + 14 * i, 139, 9, i === Math.round(b * 3) ? white : grey, 'center')
      const x = 54 + b * 42
      plot(
        c,
        [
          [52, 132],
          [102, 132],
        ],
        grey,
      )
      plot(
        c,
        [
          [x, 124],
          [x, 131],
        ],
        green,
      )
      c.save()
      c.translate(160, 143)
      c.rotate((d - 0.5) * 0.53)
      draw(
        c,
        'M-11 5H11L8-3H-8ZM-3-2H3L6-17H-6ZM-6-17Q-13-37 0-39Q12-37 6-17ZM-8-23H8M-8-23H8',
        grey,
        1.6,
        black,
      )
      text(c, 'R', 0, -30, 8, white, 'center')
      c.restore()
      dot(c, 251, 140, 5, black, dim)
      break
    }
    case 'Spring': {
      text(c, 'TURNS', 160, 26, 14, green, 'center')
      text(c, 'DAMP', 160, 132, 14, white, 'center')
      text(c, 'T', 20, 79, 26, blue)
      const turns = 3 + Math.round(13 * b)
      // Orange actually winds the spring up from a horizontal thread.
      // See the original instrument in Dirtyhands from 0:50 to 0:58.
      const vibrate = rise * (1 - d) * Math.sin(time * 14)
      const height = 34 * e * (1 + vibrate * 0.18)
      const width = (5 + 9 * a) * Math.min(1, e * 2.3)
      const coil = Array.from({ length: 320 }, (_, j): Vertex => {
        const u = j / 319,
          t = u * tau * turns
        const fall = 1 - d * u * 0.96
        return [
          76 + 165 * u + width * Math.sin(t) * fall,
          80 + height * Math.cos(t) * fall + e * vibrate * 6 * Math.sin(u * 3),
        ]
      })
      plot(c, [[60, coil[0][1]], ...coil, [253, coil.at(-1)![1]], [255 + e * 5, 80], [268, 80]], grey, 1.6)
      const size = 2 + 46 * e
      c.setLineDash([2, 3])
      plot(
        c,
        [
          [290, 80 - size],
          [290, 80 + size],
        ],
        red,
        1.9,
      )
      c.setLineDash([])
      for (const k of [-1, 1]) dot(c, 290, 80 + k * size, 3, red)
      break
    }
    case 'Phone': {
      mainDial(c, a, 'TONE', 43, 24, blue)
      numeric(c, values[1], 'PHONIC', 43, 87, green)
      numeric(c, values[2], 'BAUD', 269, 24, grey)
      badge(c, 'TELEMATIC', 269, 86, 52, 13, red)
      text(c, String(values[3]).padStart(2, '0'), 269, 119, 33, grey, 'center')
      // Exploded handset. The assembly compresses as the mix increases.
      const gap = (1 - e) * 5 + Math.sin(phase) * rise * 4
      c.save()
      c.translate(0, -gap)
      draw(c, 'M81 59L144 22L172 37L208 23L231 36L169 76Z', dim, 1.4, black)
      draw(
        c,
        'M111 62L123 48L137 44L168 25L177 15L190 8L207 17L211 30L193 41L182 37L149 56L152 63L132 76L111 68ZM115 58L130 67L149 56M168 25L187 35L207 18M131 67V74M174 20L189 28L202 18',
        grey,
        1.65,
        black,
      )
      for (let j = 0; j < 4; j++) draw(c, 'M' + (176 + j * 3) + ' ' + (21 + j * 1.5) + 'l13 -8', white, 1.1)
      draw(
        c,
        'M83 45V35L94 29L106 36V44L94 50ZM83 36L94 42L105 36M94 43V48M91 33V24H96V36H91Z',
        blue,
        1.5,
        black,
      )
      draw(c, 'M111 18a4 4 0 0 1 4-7L142 25a4 4 0 0 1-4 7ZM133 27L137 22', grey, 1.5, black)
      c.restore()
      draw(
        c,
        'M153 74L194 49L209 59L164 85ZM111 107L154 81M130 109L171 85M172 92L194 106L207 114L208 130',
        grey,
        1.25,
      )
      for (let i = 0; i < 6; i++) {
        c.save()
        c.translate(170 + (i % 3) * 9, 72 - (i % 3) * 5 - Math.floor(i / 3) * 8)
        c.rotate(-0.5)
        box(c, -3, -2, 6, 4, white, 1, black)
        c.restore()
      }
      for (let i = 0; i < 5; i++) {
        dot(c, 86 + i * 6, 93 - i * 3, 3, 'transparent', grey, 1.4)
        plot(
          c,
          [
            [218 + i * 3, 24],
            [218 + i * 3, 24 + mod(d * 12 + i * 4 + time * 4, 11)],
          ],
          dim,
          1.4,
        )
      }
      c.save()
      c.translate(0, gap)
      draw(
        c,
        'M111 108L192 60L210 73V82L133 131L111 120ZM113 111L132 122L209 73M135 128V120M155 87L176 95M175 74L197 85M140 115L143 102L171 88',
        grey,
        1.55,
        black,
      )
      for (const [x, y, col] of [
        [129, 93, green],
        [219, 47, red],
      ] as const) {
        c.save()
        c.translate(x, y)
        c.scale(1, 0.61)
        dot(c, 0, 0, 11, black, col)
        for (let i = 0; i < 4; i++)
          dot(c, 6 * Math.cos((i * tau) / 4), 6 * Math.sin((i * tau) / 4), 2.8, black, col, 1.2)
        c.restore()
      }
      c.restore()
      break
    }
    case 'Punch': {
      mainDial(c, a, 'FREQ', 49, 25, violet)
      numeric(c, values[1], 'PUNCH', 49, 89, violet, green)
      numeric(c, values[2], 'ROUNDS', 270, 25, green)
      numeric(c, values[3], 'POWER', 270, 89, green, red)
      badge(c, 'FX', 219, 136, 22, 13, violet)
      meter(c, 208, 60, 11, rise)
      const punch = Math.max(0, Math.sin(phase * 3)) ** 8 * (0.25 + 0.75 * e)
      c.save()
      c.translate(0, -punch * 5 + rise)
      draw(
        c,
        'M77 27H99L141 51M77 126H94L145 110M140 30L134 25M157 22L155 15M175 19L176 13M192 29L199 23',
        violet,
        1.6,
      )
      draw(
        c,
        'M144 52L137 56Q122 59 115 74L101 97Q98 105 111 107L129 113L141 109L154 120L178 111L182 85Q198 85 203 79L193 64Q183 57 178 49M118 73Q128 72 132 82Q149 94 165 84Q173 82 172 75M130 82Q139 80 139 77M169 85L181 84M132 62L151 69Q169 78 175 59',
        green,
        1.7,
        black,
      )
      draw(
        c,
        'M147 52L145 36Q147 26 158 26Q177 22 178 39L176 52L167 66L157 65ZM149 43L157 46M165 46L173 42M159 52L163 53M158 58H166',
        green,
        1.6,
        black,
      )
      draw(c, 'M127 117L122 137M135 118L130 141M191 140L173 120M152 144L166 130', grey, 1.55)
      draw(
        c,
        'M184 78Q188 67 193 73Q196 57 207 61L217 65Q224 70 222 86Q221 98 204 98Q193 98 190 88L185 89ZM198 67Q202 79 211 70',
        red,
        1.6,
        black,
      )
      c.save()
      c.translate(-punch * 17, -punch * 15)
      c.translate(149, 108)
      c.scale(1 + punch * 0.25, 1 + punch * 0.25)
      draw(
        c,
        'M-16 -10Q-33 -18 -30 -3L-17 7Q-15 15 2 22L18 10Q27-6 11-13Q-1-18 -16-10ZM-16-10L-22-3L-17 7',
        red,
        1.65,
        black,
      )
      dot(c, 0, 0, 2.5, violet)
      c.restore()
      c.restore()
      break
    }
    case 'CWO': {
      mainDial(c, a, 'FREQ', 39, 19, blue)
      numeric(c, values[1], 'DELAY', 39, 63, violet, green)
      text(c, 'FDBACK', 39, 110, 10, '#bf8568', 'center')
      text(c, values[2], 39, 132, 25, white, 'center')
      badge(c, 'SIDEBAND', 271, 22, 50, 13, red)
      meter(c, 271, 108, 11, e)
      const brown = '#a46c56'
      draw(c, 'M66 143H292M84 143L86 139M114 143V140M183 143V136M230 143L234 140', green)
      draw(
        c,
        'M104 60L112 77Q114 92 127 104L130 124L128 137L124 142H135L141 136L138 129L141 101L165 106Q181 109 192 107L201 113L206 111L211 117L217 112L223 116L230 133L225 142H237L240 132L235 100L237 73Q241 40 229 40Q179 44 147 40Q129 41 117 35M230 42Q248 51 240 82L248 105Q235 105 238 92M124 91L131 111M216 95L229 117',
        brown,
        1.5,
        black,
      )
      c.save()
      c.translate(105, 44)
      c.rotate(0.08 * Math.sin(phase))
      draw(
        c,
        'M11 14Q-1 8 -8 14L-25 14L-27 7L-17 0L-12-8Q-24-9 -21-14L-12-14Q-4-24 2-13Q14-17 13-7L9-4',
        brown,
        1.55,
        black,
      )
      dot(c, -6, -6, 1.8, blue)
      dot(c, -21, 9, 1.3, grey)
      c.restore()
      dot(c, 171, 74, 23, black, dim)
      for (let j = 0; j < 12; j++) {
        const y = 61 + 10 * Math.floor(j / 4) + Math.sin(j + phase * 3) * 4
        plot(
          c,
          [
            [163 + (j % 4) * 7, y],
            [163 + (j % 4) * 7, y + 5],
          ],
          led[j % 4],
        )
      }
      draw(c, 'M105 52Q120 53 126 61T143 64M196 65h6q3 0 3-6t4-5t4 5t4 6t4-6t4-5t4 5t4 6', red)
      for (let i = 0; i < 2; i++) {
        dot(c, 148, 62 + i * 22, 9, black, i ? green : white)
        dot(c, 148 + Math.cos(phase) * 4, 62 + i * 22 + Math.sin(phase) * 4, 2.5, i ? green : blue)
      }
      dot(c, 208, 83, 9, black, red)
      for (let j = 0; j < 5; j++)
        plot(
          c,
          [
            [202, 78 + j * 2.4],
            [214, 78 + j * 2.4],
          ],
          red,
        )
      for (let j = 0; j < 4; j++)
        plot(
          c,
          [
            [75 + j * 5, 87],
            [82, 100],
            [75 + j * 5, 116],
          ],
          green,
        )
      break
    }
  }
}
function wave(c: Pen, x: number, y: number, color: string, shape = 0, size = 1) {
  c.save()
  c.translate(x, y)
  c.scale(size, size)
  draw(
    c,
    [
      'M-17 5q0-12 4-12t4 8t4 7t4-8t4-7t4 8t4 7t4-8',
      'M-17 7L0-7V7L17-7',
      'M-17 6Q0 6 0-7V7Q16 7 17-7',
      'M-17 5V-7H0V7H17V-5',
      'M-17 6V-7H-14V6H17',
    ][shape] ?? 'M-14 0H14',
    color,
    1.65,
  )
  c.restore()
}
function target(c: Pen, x: number, y: number, k: number, color = blue) {
  if (k === 0) wave(c, x, y, color)
  if (k === 1) {
    c.save()
    c.translate(x, y)
    draw(c, 'M-2-4H3L11-10V9L3 3H-2ZM-8-1V-10', color)
    dot(c, -11, 0, 3, black, color, 1.4)
    c.restore()
  }
  if (k === 2) text(c, 'FX', x, y, 15, color, 'center')
  if (k === 3) {
    dot(c, x, y - 1, 8, black, color, 1.55)
    dot(c, x, y, 2, color)
    plot(
      c,
      [
        [x, y],
        [x, y + 11],
      ],
      color,
      1.55,
    )
  }
}
function wheel(c: Pen, x: number, y: number, slot: number, mid = false) {
  if (!mid) dot(c, x, y, 29, black, dim)
  for (let j = 0; j < 8; j++) {
    const angle = (mid ? -Math.PI / 2 : Math.PI) - (j * tau) / 8,
      r = mid ? 40 : 20
    const px = x + r * Math.cos(angle),
      py = y + r * Math.sin(angle)
    dot(c, px, py, 3, led[Math.floor(j / 2)] + (j % 2 ? '77' : 'ff'))
    if (j === slot) dot(c, px, py, 6.5, 'transparent', white)
  }
  if (!mid) dot(c, x, y, 3, red)
}
function lfo(c: Pen, m: DisplayState, time: number) {
  const p = m.patch,
    values = p.mod
  const [a, b, d, e] = values.map((v) => v / 99)
  const ph = time * lfoHz(p, m.tempo) * tau
  const clock = (x: number, y: number) => {
    box(c, x - 26, y - 26, 52, 52, dim, 1.2, black)
    if (p.cycle) text(c, p.cycle, x, y, 19, blue, 'center')
    else {
      dot(c, x, y, 2.5, blue)
      for (let j = 0; j < 12; j++)
        dot(c, x + Math.cos((j * tau) / 12) * 19, y + Math.sin((j * tau) / 12) * 19, 1.25, dim)
      plot(
        c,
        [
          [x, y],
          [x + Math.sin(ph) * 16, y - Math.cos(ph) * 16],
        ],
        blue,
        1.4,
      )
    }
  }
  if (m.shift && ['Tremolo', 'Value'].includes(p.lfo)) {
    for (let i = 0; i < 5; i++) {
      box(c, 7 + i * 62, 51, 54, 55, i === p.shape ? white : dim, 1.5)
      wave(c, 34 + i * 62, 79, red, i, 1.18)
    }
    return
  }
  switch (p.lfo) {
    case 'Tremolo': {
      clock(41, 83)
      for (let i = 0; i < 2; i++) {
        const y = i ? 118 : 44,
          col = i ? white : green
        plot(
          c,
          [
            [67, 83],
            [91, 83],
            [91, y],
            [120, y],
          ],
          line,
        )
        plot(
          c,
          [
            [122, y - 31],
            [122, y + 31],
            [176, y],
            [122, y - 31],
          ],
          col,
          1.5,
        )
        text(c, values[i + 1] - 50, 142, y, 14, col, 'center', 31)
        plot(
          c,
          [
            [178, y],
            [226, y],
            [226, 80],
            [226, y],
            [251, y],
          ],
          dim,
        )
        dot(c, 226, y, 2.55, dim)
        box(c, 250, y - 26, 54, 52, dim, 1.5)
      }
      dot(c, 185, 32, 3, green)
      plot(
        c,
        [
          [188, 32],
          [188, 19],
        ],
        green,
        1.6,
      )
      target(c, 182, 105, 1, grey)
      text(c, 'P.DEST', 148, 81, 8, dim, 'center')
      text(c, 'ENV', 275, 81, 8, dim, 'center')
      plot(
        c,
        [
          [259, 62 - 35 * e],
          [296, 29 + 26 * e],
        ],
        red,
        1.55,
      )
      dot(c, 259, 62 - 35 * e, 2, red)
      dot(c, 296, 29 + 26 * e, 2, red)
      wave(c, 277, 117, red, p.shape, 1.12)
      dot(c, 261 + mod(ph * 10, 32), 137, 1.8, red)
      break
    }
    case 'Random': {
      draw(c, 'M9 49L65 81L9 114ZM65 81H282L276 78M282 81L276 85M214 63V97', dim)
      text(c, values[0], 28, 81, 19, blue, 'center')
      plot(
        c,
        [
          [89, 38],
          [150, 38],
        ],
        teal,
      )
      dot(c, 89 + b * 61, 38, 3, green)
      const tick = Math.floor(time * (2 + b * 23))
      plot(
        c,
        Array.from({ length: 18 }, (_, i) => [
          84 + i * 4.3,
          81 + 9 * Math.sign(Math.sin((Math.floor(i / 3) + tick) * 2.13)) * Math.sin(tick * 3.3 + i * 1.6),
        ]),
        green,
      )
      for (let j = 0; j < 3; j++) box(c, 185 + 3 * j, 15 + 3 * j, 45, 45, dim)
      box(c, 185, 15, 45, 45, white, 1.55, black)
      target(c, 207, 37, Math.round(d * 3), green)
      box(c, 185, 98, 47, 45, dim)
      plot(
        c,
        [
          [192, 135 - e * 30],
          [224, 103 + e * 30],
        ],
        red,
        1.55,
      )
      dot(c, 192, 135 - e * 30, 3, red)
      dot(c, 224, 103 + e * 30, 3, red)
      for (let j = 0; j < 4; j++)
        dot(c, 301 + Math.cos((j * tau) / 4) * 8, 81 + Math.sin((j * tau) / 4) * 8, 3, led[(3 + j) % 4])
      text(c, 'AMOUNT', 31, 131, 9, grey, 'center')
      text(c, 'SPEED', 120, 131, 9, grey, 'center')
      text(c, 'DEST', 243, 42, 9, grey)
      text(c, 'ENV', 243, 130, 9, grey)
      text(c, 'ALL', 300, 107, 9, grey, 'center')
      break
    }
    case 'Crank': {
      draw(c, 'M76 61L173 32M74 99L173 127', blue, 1.6)
      dot(c, 184, 79, 47, black, blue)
      dot(c, 184, 79, 42, black, grey, 1.65)
      c.save()
      c.translate(184, 79)
      c.rotate(-a * tau)
      draw(c, 'M-25 25l8-8M25-25l-8 8', grey, 1.7)
      c.restore()
      target(c, 184, 79, Math.round(d * 3))
      dot(c, 79, 80, 20, black, grey)
      c.save()
      c.translate(79, 80)
      c.rotate(a * tau)
      draw(c, 'M-11 1V-24a11 11 0 1 1 22 0V1a11 11 0 0 1-22 0M-4 -5 4 4', grey, 1.8, black)
      dot(c, 0, -24, 8, black, blue, 1.7)
      dot(c, 0, -24, 5, black, blue)
      c.restore()
      text(c, values[1], 271, 79, 16, green, 'center')
      break
    }
    case 'Bender': {
      wheel(c, 71, 83, parameter(p).slot, true)
      target(c, 71, 83, Math.round(a * 3), white)
      dot(c, 193, 84, 21, black, grey)
      c.save()
      c.translate(193, 84)
      c.rotate((e - 0.5) * (p.flipBend ? -1 : 1) * 2.5)
      dot(c, 52, 0, 20, black, red)
      box(c, -40, -2, 80, 4, red, 1.55, black)
      dot(c, 0, 0, 13, black, red)
      draw(c, 'M-4 4L4-4', red, 3.1)
      c.restore()
      text(c, values[2], 280, 28, 19, white, 'center')
      break
    }
    case 'MIDI': {
      const channels = [p.mod, ...(p.extraCC ?? [])]
      for (let k = 0; k < 4; k++) {
        const x = 49 + 74 * k
        const route = channels[k]
        c.save()
        if (!route) c.globalAlpha = 0.42
        const cc = route?.[0] ?? k + 1
        c.beginPath()
        c.arc(x, 46, 30, Math.PI, tau)
        c.strokeStyle = dim
        c.lineWidth = 1.5
        c.stroke()
        for (let j = 0; j < 8; j++) {
          const rad = (j * Math.PI) / 7 + Math.PI
          dot(
            c,
            x + Math.cos(rad) * 24,
            46 + Math.sin(rad) * 24,
            2.35,
            led[Math.floor(j / 2)] + (j % 2 ? '66' : 'ff'),
          )
        }
        const angle = Math.PI * (1 + (route ? parameter(p, route).slot : 0) / 7)
        plot(
          c,
          [
            [x, 46],
            [x + Math.cos(angle) * 17, 46 + Math.sin(angle) * 17],
          ],
          led[k],
          1.7,
        )
        dot(c, x, 46, 3.2, led[k])
        target(c, x, 74, route ? routeGroup(p, route) : k, led[k])
        badge(c, 'CC' + cc, x, 106, 59, 26, led[k])
        plot(
          c,
          [
            [x, 119],
            [x, 126 + 3 * k],
            [158 + k * 3, 126 + 3 * k],
            [158 + k * 3, 150],
          ],
          dim,
        )
        dot(c, x, 125, 2, led[k])
        c.restore()
      }
      break
    }
    default: {
      const element = p.lfo === 'Element'
      plot(
        c,
        [
          [60, 80],
          [253, 80],
        ],
        grey,
      )
      if (element) {
        box(c, 9, 54, 52, 52, dim, 1.2, black)
        const mode = Math.round(a * 3)
        if (!mode) draw(c, 'M23 84H47L42 80H28ZM26 80L29 75H41L44 80M19 84A16 16 0 0 0 51 84', blue)
        else if (mode === 1) draw(c, 'M24 87L35 76a6 6 0 1 1 5 5L29 92Z', blue)
        else if (mode === 2) draw(c, 'M18 88L26 68Q32 85 42 78L52 88', blue)
        else target(c, 35, 80, 1)
      } else {
        clock(36, 80)
        dot(c, 36, 27, 14, black, dim)
        plot(
          c,
          [
            [36, 41],
            [36, 54],
          ],
          dim,
        )
      }
      draw(c, 'M91 50L145 80L91 110Z', green, 1.5, black)
      text(c, values[1], 110, 80, 16, green, 'center')
      for (let j = 2; j >= 0; j--) box(c, 166 + j * 4, 54 + j * 4, 53, 52, dim, 1.4, black)
      target(c, 192, 80, Math.round(d * 3))
      if (p.freeLfo) text(c, 'F', 209, 80, 12, white, 'center')
      wheel(c, 281, 80, parameter(p).slot)
      for (const x of [62, 91, 145, 166, 219]) dot(c, x, 80, 2.6, grey)
      if (!element)
        for (const [i, tag] of ['SPEED', 'AMOUNT', 'DEST', 'P.DEST'].entries())
          text(c, tag, 35 + i * 82, 137, 9.5, grey, 'center')
    }
  }
}

export function drawModule(c: Pen, m: DisplayState, now: number, level: number) {
  const fx = m.page === 'mixer' ? m.settings.mix : m.patch
  if (!(m.tab === 2 ? fx.fxOn : m.patch.modOn)) {
    const name = m.tab === 2 ? fx.effect : m.patch.lfo
    text(c, name, 158, 80, 19, blue, 'right', 108, 1.65)
    text(c, 'OFF', 165, 80, 19, white, 'left', 56, 1.65)
  } else if (m.tab === 2) effect(c, m, now / 1000, level)
  else lfo(c, m, now / 1000)
}
