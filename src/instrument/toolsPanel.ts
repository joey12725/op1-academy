import type { DisplayState } from './machine'
import { sheet } from './panelLayers'
import { blue, grey, black, white, draw, red, plot, dot, text, box, tau, type Pen } from './oled'

export function toolsClock(c: Pen, m: DisplayState) {
  const t = m.time
  const p = sheet(c, 'clock')
  const two = (n: number) => String(n).padStart(2, '0')
  const color = (i: number) => (m.activeDial === i ? red : grey)
  text(c, t.getFullYear() + '-', 24, 37, 39, grey, 'left', 119, 1.68)
  text(c, two(t.getMonth() + 1), 148, 37, 39, color(0), 'left', 50, 1.68)
  text(c, '-', 205, 37, 39, grey, 'left', 19, 1.68)
  text(c, two(t.getDate()), 235, 37, 39, color(1), 'left', 56, 1.68)
  if (p) p.paint('static')
  else {
    dot(c, 89, 101, 20, black, grey)
    for (const y of [93, 108]) dot(c, 177, y, 1.6, grey)
  }
  for (const [i, v] of [
    t.getHours() / 12 + t.getMinutes() / 720,
    t.getMinutes() / 60,
    t.getSeconds() / 60,
  ].entries()) {
    const theta = v * tau
    if (p) p.turn(['hand_hour', 'hand_min', 'hand_sec'][i], 89, 101, theta, i === 2 ? blue : grey)
    else {
      const r = i === 0 ? 10 : 16
      plot(
        c,
        [
          [89, 101],
          [89 + Math.sin(theta) * r, 101 - Math.cos(theta) * r],
        ],
        i === 2 ? blue : grey,
        i === 2 ? 1 : 1.6,
      )
    }
  }
  dot(c, 89, 101, 1.5, grey)
  text(c, two(t.getHours()), 169, 101, 39, color(2), 'right', 49, 1.7)
  text(c, two(t.getMinutes()), 187, 101, 39, color(3), 'left', 52, 1.7)
}

export function helpPanel(c: Pen, m: DisplayState) {
  const p = sheet(c, 'help')
  const page = m.helpSource ?? m.kind
  const note = /^[A-G][#♯]?-?\d$/.test(m.tip)
  if (p && note) {
    const [bubble, , keyboard] = p.items('musical')
    p.paint(bubble)
    p.paint(keyboard, white)
    text(c, m.tip, 176, 66, 17, blue, 'center', 48)
    return
  }
  const width = Math.min(292, Math.max(96, 33 + m.tip.length * 14)),
    left = (320 - width) / 2
  c.beginPath()
  c.roundRect(left, 49, width, 33, 16)
  c.lineWidth = 1.55
  c.strokeStyle = grey
  c.stroke()
  box(c, 156, 80.5, 11, 3, black, 0, black)
  draw(c, 'M156 82v12l11-12', grey, 1.5)
  text(c, m.tip, 160, 65.5, 17, white, 'center', width - 21)
  if (page === m.kind) {
    if (p) {
      for (const tab of [1, 2, 3, 4]) {
        const name = 't' + tab + page + (page === 'synth' && tab === 3 ? '_2_' : '')
        p.paint(name, m.tab === tab - 1 ? blue : grey)
      }
    } else {
      for (const [i, name] of [
        m.patch.engine,
        'ENV',
        m.patch.fxOn ? m.patch.effect : 'FX',
        m.patch.modOn ? m.patch.lfo : 'LFO',
      ].entries())
        text(c, name, 40 + i * 80, 130, 12, i === m.tab ? blue : grey, 'center', 68)
    }
  }
  text(c, page, 160, 23, 13, blue, 'center', 200)
}

export function octaveAlert(c: Pen, message: string) {
  const p = sheet(c, 'octave')
  if (!p || !/^Octave [+-]?[0-4]$/.test(message)) return false
  p.paint('rect')
  for (let i = 1; i <= 7; i++) p.paint(i)
  text(c, message.slice(7), 186, 82, 19, red, 'center', 29)
  return true
}
export function saveAlert(c: Pen, m: DisplayState) {
  const number = /^Saved to slot ([1-8])$/.exec(m.message)?.[1]
  if (!number) return false
  const p = sheet(c, 'save')
  if (!p) return false
  p.paint(p.items('save')[0])
  text(c, 'SAVED', 120, 82, 19, white, 'center')
  p.paint(m.kind, blue)
  text(c, number, 218, 82, 19, white, 'center')
  p.paint('ok_1_')
  return true
}
