import { modulationPanel } from './modulationPanel'
import { sheet } from './panelLayers'
import { effectPanel } from './effectPanel'
import { cwo, phone, nitro, punch } from './effectArt'
import { lfoHz, parameter, routeGroup } from '../audio/targets'
import type { DisplayState } from './machine'
import { mod } from '../lib/music'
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
      j / n >= value ? line : red,
      1.5,
    )
  }
}
function numeric(c: Pen, v: number, label: string, x: number, y: number, color: string, ink = white) {
  text(c, label, x - 27, y, 13, color, 'left', 48, 1.53)
  text(c, String(v).padStart(2, '0'), x, y + 34, 40, ink, 'center', 50, 1.52)
}
function effect(c: Pen, m: DisplayState, time: number, volume: number) {
  const fx = m.page === 'mixer' ? m.settings.mix : m.patch
  const values = fx.fx
  const [a, b, d, e] = values.map((x) => x / 99)
  const phase = time * (1 + 3 * b)
  const rise = Math.max(0.025, Math.min(1, volume * 2.2))
  if (effectPanel(c, fx.effect, values, time, rise)) return
  switch (fx.effect) {
    case 'Delay': {
      const plate = sheet(c, 'delay')
      if (plate) {
        plate.paint('static')
        const x = 100 + 118 * a,
          y = 133 - 117 * b
        // The first echo is centered on the input. Successive rings
        // converge on the outer plate, staying within its boundaries.
        c.save()
        c.beginPath()
        c.rect(89, 5, 139, 139)
        c.clip()
        for (let k = 4; k >= 0; k--) {
          const r = [9, 27, 44, 57, 69][k]
          const u = (r - 9) / 60
          const ox = x + (159 - x) * u,
            oy = y + (74.5 - y) * u
          const dx = ox - [181.5, 181.5, 179.5, 169, 159][k]
          const dy = oy - [91.5, 91.5, 90.5, 82, 74.5][k]
          plate.shift(k + 1, dx, dy)
          const echo = mod(phase * 0.7 - k * 0.17, 1)
          if (k === 0 || k < 0.6 + 4.4 * d)
            plate.shift('ring' + k, dx, dy, { alpha: (1 - echo) * rise * (0.16 + 0.84 * e) })
        }
        plate.shift('vert', 0, y)
        plate.shift('hor', x, 0)
        plot(
          c,
          [
            [89, y],
            [x, y],
          ],
          red,
          1.4,
        )
        plate.shift('cdot', x, y)
        c.restore()
        plate.shift('input', 19, y)
        if (m.activeDial === 3) text(c, values[3], 60, Math.max(12, y - 17), 12, red, 'center', 37)
        text(c, String(Math.round(values[2])).padStart(2, '0'), 266, 48, 42, white, 'center', 52)
        text(c, String(Math.round(values[1])).padStart(2, '0'), 266, 121, 42, green, 'center', 52)
        return
      }
      const x = 107 + 110 * a,
        y = 130 - 86 * b
      box(c, 96, 10, 132, 132, '#63456d', 1.58)
      c.save()
      c.beginPath()
      c.rect(96, 10, 132, 132)
      c.clip()
      const count = 2 + Math.round(4 * d)
      const rotation = mod(phase * 0.34, 1)
      for (let i = 0; i < count; i++) {
        const growth = (i + rotation) / count
        const move = Math.max(0, (growth - 0.44) / 0.56)
        dot(c, x + (162 - x) * move, y + (76 - y) * move, 9 + 57 * growth, 'transparent', '#394b80', 1.45)
      }
      c.restore()
      plot(
        c,
        [
          [96, y],
          [228, y],
        ],
        dim,
      )
      plot(
        c,
        [
          [x, 10],
          [x, 142],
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
      text(c, 'INPUT', 55, y, 9, red, 'center')
      text(c, 'R', 105, 19, 10, '#63456d', 'center')
      if (m.activeDial === 3) text(c, values[3], 55, Math.max(12, y - 17), 12, red, 'center', 37)
      numeric(c, values[2], 'FDB', 263, 17, '#8c609d')
      numeric(c, values[1], 'SPEED', 263, 86, '#8c609d', green)
      break
    }
    case 'Grid': {
      const plate = sheet(c, 'grid')
      const project = (x: number, y: number, h = 0): Vertex =>
        plate
          ? [121 + ((x - y) * 98) / 12, 47 + ((x + y) * 49) / 12 - h]
          : [122 + (x - y) * 7.75, 50 + (x + y) * 3.86 - h]
      if (plate) plate.paint('static')
      else
        for (let j = 0; j <= 12; j++) {
          plot(c, [project(0, j), project(12, j)], '#41304c', 1.3)
          plot(c, [project(j, 0), project(j, 12)], '#41304c', 1.3)
        }
      const prism = (w: number, l: number, z: number, color: string) => {
        const layer = (h: number) => [
          project(0, 0, h),
          project(w, 0, h),
          project(w, l, h),
          project(0, l, h),
          project(0, 0, h),
        ]
        const base = layer(0)
        plot(c, base.slice(1, 4), color, 1.45)
        const top = layer(z)
        plot(c, top, color, 1.45)
        for (let i = 1; i < 4; i++) plot(c, [top[i], base[i]], color)
      }
      prism(1 + 11 * a, 12, 7.25, blue)
      prism(1 + 11 * a, 1 + 11 * b, 15 + 29 * d + Math.sin(phase) * rise * 3, green)
      if (plate) {
        plate.paint('x')
        plate.paint('y')
        const lift = 4 + d * 53
        plate.paint('wbase')
        plate.shift('wtop', 0, -lift)
        for (const [x, y] of [
          [232, 95.5],
          [239, 99],
          [246, 95.5],
        ])
          plot(
            c,
            [
              [x, y],
              [x, y - lift],
            ],
            white,
            1.5,
          )
        text(c, Math.round(values[2]), 238, 124, 14, white, 'center', 19)
        for (let k = 0; k < Math.round(21 * e); k++) plate.paint('m' + k)
        return
      }
      text(c, 'X', 36, 48, 13, blue)
      text(c, 'Y', 75, 18, 13, green)
      badge(c, 'Z FDB', 232, 22, 43, 17, grey)
      const hh = 6 + d * 55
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
      text(c, 'MIX', 277, 22, 14, red, 'center')
      meter(c, 267, 130, 21, e)
      for (let j = 0; j < 11; j++)
        plot(
          c,
          [
            [282, 130 - j * 8.6],
            [j === 5 ? 295 : 286, 130 - j * 8.6],
          ],
          dim,
        )
      break
    }
    case 'Nitro':
      return nitro(c, values, time, rise)
    case 'Spring': {
      const plate = sheet(c, 'rymd')
      if (plate) {
        for (let k = 0; k <= 4; k++) plate.paint(k)
      } else {
        text(c, 'TURNS', 160, 26, 14, green, 'center')
        text(c, 'DAMP', 160, 132, 14, white, 'center')
        text(c, 'T', 20, 79, 26, blue)
      }
      const turns = 3 + Math.round(13 * b)
      // Orange actually winds the spring up from a horizontal thread.
      // See the original instrument in Dirtyhands from 0:50 to 0:58.
      const vibrate = rise * (1 - d) * Math.sin(time * 14)
      const height = 34 * e * (1 + vibrate * 0.18)
      const width = (6.8 + 10 * a) * Math.min(1, e * 2.45)
      const coil = Array.from({ length: 320 }, (_, j): Vertex => {
        const u = j / 319,
          t = u * tau * turns
        const fall = 1 - d * u * 0.96
        return [
          76 + 165 * u + width * Math.sin(t) * fall,
          80 + height * Math.cos(t) * fall + e * vibrate * 6 * Math.sin(u * 3),
        ]
      })
      plot(c, [[60, coil[0][1]], ...coil], grey, 1.6)
      const last = coil.at(-1)![1]
      draw(c, 'M241 ' + last + ' Q249 ' + last + ' 253 80 H265', grey, 1.6)
      const size = 44 * e
      if (plate) {
        for (let y = 79 - size + 4; y < 80 + size - 4; y += 5) plate.shift(5, 0, y - 99)
        plate.shift(plate.items('up')[1], 0, 30 - size)
        plate.shift(plate.items('down')[1], 0, size - 30)
        return
      }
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
    case 'Phone':
      return phone(c, values, time, rise)
    case 'Punch':
      return punch(c, values, time, rise)
    case 'CWO':
      return cwo(c, values, time, rise)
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
  if (modulationPanel(c, m, ph)) return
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
            [228, y],
            [226, 80],
            [228, y],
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
      c.rotate((values[0] / 100) * tau * 0.48)
      draw(c, 'M-25 25l8-8M25-25l-8 8', grey, 1.7)
      c.restore()
      target(c, 184, 79, Math.round(d * 3))
      dot(c, 79, 80, 20, black, grey)
      c.save()
      c.translate(79, 80)
      c.rotate((values[0] / 100) * tau)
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
  } else if (m.tab === 2) {
    c.save()
    const inset = { Delay: 4, Grid: 4, Spring: 1, Phone: 2, Punch: 2, CWO: 3, Nitro: 0 }
    c.translate(0, inset[fx.effect])
    effect(c, m, now / 1000, level)
    c.restore()
  } else lfo(c, m, now / 1000)
}
