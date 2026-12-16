import { sheet } from './panelLayers'
import { newController } from '../lib/controller'
import type { DisplayState } from './machine'
import {
  white,
  green,
  black,
  grey,
  blue,
  red,
  dim,
  line,
  dot,
  box,
  plot,
  draw,
  text,
  led,
  badge,
  type Pen,
} from './oled'
import { clamp, keyIndex, whites, blacks } from '../lib/music'

function laptop(c: Pen, x: number, y: number, w: number) {
  c.save()
  c.translate(x, y)
  c.scale(w / 57, w / 57)
  const rectangle = (x: number, y: number, w: number, h: number, r: number) => {
    c.beginPath()
    c.roundRect(x, y, w, h, r)
    c.lineWidth = 2
    c.strokeStyle = grey
    c.stroke()
  }
  rectangle(0, 0, 57, 84, 3)
  rectangle(0, 39, 57, 6, 1)
  rectangle(4, 4, 49, 31, 1)
  dot(c, 48, 30, 2.2, grey)
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 10; i++) box(c, 4 + i * 5, 48 + j * 4.4, 2, 2, dim, 1, dim)
  rectangle(17, 68, 23, 12, 2)
  c.restore()
}

function controllerPanel(c: Pen, m: DisplayState) {
  const s = m.controller ?? newController()
  laptop(c, 41, 49, 43)
  draw(c, 'M84 78H100Q109 78 109 68V41Q109 31 119 31H141', dim, 1.5)
  c.strokeStyle = dim
  c.lineWidth = 2
  c.beginPath()
  c.roundRect(141, 4, 72, 152, 5)
  c.stroke()
  dot(c, 177, 22, 11, dim, blue, 1.7)
  draw(
    c,
    'M166 22V32A11 11 0 0 0 188 32V22M171 32V26M175 34V29M179 34V29M183 33V27M172 23L182 17',
    blue,
    1.5,
  )
  draw(c, 'M167 37Q155 42 164 55M187 37Q199 42 190 55', blue, 1.6)
  badge(c, s.relative ? 'REL' : 'ABS', 177, 55, 31, 19, blue)
  text(c, 'MIDI', 149, 85, 10, grey, 'left', 23)
  text(c, 'CH', 149, 98, 10, grey)
  text(c, String(s.channel).padStart(2, '0'), 191, 91, 24, green, 'center', 31)
  if (s.octaveKeys) {
    box(c, 152, 126, 26, 19, grey, 1.3)
    for (const i of [1, 2, 3]) {
      box(c, 151 + i * 6.5, 126, 2.3, 11, grey, 1, grey)
      plot(
        c,
        [
          [152 + i * 6.5, 137],
          [152 + i * 6.5, 145],
        ],
        grey,
        1,
      )
    }
    draw(c, 'M191 125V137M185 131H197M185 144H197', white, 1.7)
  } else {
    text(c, 'CC', 164, 135, 14, white, 'center')
    draw(c, 'M188 128L182 135L188 142M196 128L202 135L196 142', white)
  }
}
function charging(c: Pen, on: boolean) {
  laptop(c, 32, 43, 48)
  draw(c, 'M80 80H125L139 66V49H155M112 80V105H155M123 80H155', grey)
  draw(c, 'M145 43H155L150 52ZM149 75H157V84H149Z', grey)
  dot(c, 151, 105, 4, grey)
  box(c, 187, 47, 86, 45, white, 1.8)
  box(c, 273, 59, 6, 21, white, 1.8, white)
  for (let j = 0; j < 5; j++) box(c, 193 + 15 * j, 53, 13, 33, on ? green : dim, 1, on ? green : black)
  if (on) draw(c, 'M237 51L219 71H230L225 86L244 65H232Z', black, 1.7, black)
  else draw(c, 'M190 94L269 44', red, 2)
  text(c, 'USB CHARGE', 228, 117, 13, grey, 'center')
  text(c, on ? 'ON' : 'OFF', 228, 139, 16, on ? green : blue, 'center')
}
export function drawCom(c: Pen, m: DisplayState) {
  const tab = m.tab,
    s = m.controller ?? newController()
  if (tab === 1 && m.shift) {
    controllerPanel(c, m)
    return
  }
  if (tab === 3) {
    charging(c, s.charging)
    return
  }
  const panel = sheet(c, 'com')
  if (panel) {
    panel.paint('synth')
    panel.paint('pc')
    panel.paint('cable')
    panel.paint('usbtext')
    if (tab === 1) {
      panel.paint('cc')
      panel.paint('midi')
      for (const [i, v] of s.values.entries()) {
        const x = [109, 124, 139, 153][i],
          angle = (v / 127 - 0.5) * 4.4
        dot(c, x, 42, 3.4, black, led[i], 1)
        plot(
          c,
          [
            [x, 42],
            [x + Math.sin(angle) * 3.2, 42 - Math.cos(angle) * 3.2],
          ],
          led[i],
          1,
        )
      }
    }
    if (tab === 2) {
      box(c, 238, 23, 32, 23, white, 1.2)
      dot(c, 266, 42, 1.8, green)
    }
    for (const key of m.keys.values()) {
      const n = keyIndex(key)
      const white = whites.indexOf(n)
      const slot = white >= 0 ? white : whites.filter((i) => i < n).length
      box(
        c,
        66.5 + slot * 7.28 - (white < 0 ? 3.4 : 0),
        white < 0 ? 57.5 : 64.5,
        6.3,
        white < 0 ? 6.1 : 13.6,
        green,
        0.7,
        green,
      )
    }
    if (tab === 0 && m.shift) {
      text(c, 'MIDI CH', 96, 128, 16, grey, 'center')
      text(c, String(s.channel).padStart(2, '0'), 185, 128, 35, blue, 'center')
      return
    }
    if (tab === 1 && s.lastCC >= 0) {
      text(c, 'CC ' + s.lastCC + '  ' + s.value, 109, 103, 13, grey, 'center')
      for (const [i, v] of s.values.entries()) {
        panel.paint('t' + (i + 1) + 'box', led[i])
        text(c, String(v).padStart(3, '0'), 49 + 74.4 * i, 131, 13, led[i], 'center')
      }
    } else {
      text(c, ['OP-1 MODE', 'MIDI MODE', 'DISK MODE'][tab], 110, 98, 11, grey, 'center')
      for (let i = 0; i < 4; i++) {
        const col = i === tab ? blue : grey
        for (const part of ['box', 'text']) panel.paint('t' + (i + 1) + part, col)
      }
    }
    return
  }
  // The virtual jack mirrors the miniature layout, including key activity.
  laptop(c, 244, 9, 52)
  draw(c, 'M182 45H198Q208 45 208 58T222 71H244', grey, 1.6)
  text(c, 'USB', 214, 27, 12, blue, 'center')
  c.strokeStyle = grey
  c.lineWidth = 1.65
  c.beginPath()
  c.roundRect(14, 17, 162, 58, 5)
  c.stroke()
  box(c, 46, 21, 36, 15, grey, 1.1)
  dot(c, 40, 25, 3, black, grey)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) dot(c, 20 + i * 6, 23 + j * 5, 1, grey)
  for (let i = 0; i < 4; i++) {
    const x = 92 + i * 18
    const a = tab === 1 ? (s.values[i] / 127 - 0.5) * 4 : -0.8
    dot(c, x, 28, 5.6, black, led[i], 1.5)
    plot(
      c,
      [
        [x, 28],
        [x + Math.sin(a) * 5, 28 - Math.cos(a) * 5],
      ],
      led[i],
      1.5,
    )
  }
  for (let i = 0; i < 17; i++) dot(c, 21 + i * 9, 42, 2.55, black, grey, 1.2)
  dot(c, 168, 24, 2, black, red, 1)
  dot(c, 168, 33, 2, black, grey, 1)
  for (let i = 0; i < 5; i++) box(c, 169, 42 + i * 5, 1, 2, dim, 1)
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) dot(c, 21 + i * 9, 50 + j * 9, 2.5, black, grey, 1)
  const active = Array.from(m.keys.values(), keyIndex)
  for (const [i, key] of whites.entries())
    box(c, 44 + i * 8.6, 48, 8.5, 23, grey, 1.2, active.includes(key) ? green : black)
  for (const key of blacks) {
    const i = whites.filter((k) => k < key).length
    box(c, 41 + i * 8.6, 48, 6, 10, grey, 1.1, active.includes(key) ? green : black)
  }
  if (tab === 1) {
    draw(c, 'M252 31Q261 22 270 30T287 25M252 25Q261 33 270 24T287 31', red)
    text(c, 'MIDI MODE', 96, 96, 14, grey, 'center')
  } else if (tab === 2) {
    box(c, 255, 19, 30, 16, white, 1.5)
    dot(c, 281, 31, 1.5, green)
    text(c, 'DISK MODE', 96, 96, 14, grey, 'center')
  } else text(c, 'OP-1 MODE', 96, 96, 14, grey, 'center')
  if (!tab && m.shift) {
    text(c, 'MIDI CH', 97, 134, 16, grey, 'center')
    text(c, String(s.channel).padStart(2, '0'), 183, 134, 33, blue, 'center')
  } else if (tab === 1 && s.lastCC >= 0) {
    text(c, 'CC ' + s.lastCC, 242, 96, 11, grey, 'center')
    text(c, String(s.value), 296, 96, 11, green, 'center')
    for (let j = 0; j < 4; j++) {
      const x = 8 + j * 78
      box(c, x, 119, 69, 24, line, 1.3)
      box(c, x + 2, 139, Math.max(1, (s.values[j] * 65) / 127), 2, led[j], 1, led[j])
      text(c, String(s.values[j]).padStart(3, '0'), x + 34, 129, 12, led[j], 'center')
    }
  } else
    for (const [i, name] of ['OP-1', 'CTRL', 'DISK', 'OPT'].entries())
      badge(c, name, 42 + i * 78, 134, 62, 21, i === clamp(tab, 0, 3) ? blue : grey)
}
