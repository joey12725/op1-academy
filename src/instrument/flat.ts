import { placeCamera } from './places'
import { useVisual } from './preferences'
import { parts, body, drawCap, drawPlate, partAt, round, circle, canvas, byId } from './layout'
import type { Model } from './model'
import { drawDisplay } from './display'
import { exampleScreen } from './exampleScreen'
import { machine } from './machine'
import { jackY } from './inputSources'

export function flatModel(el: HTMLCanvasElement): Model {
  const ctx = el.getContext('2d')!,
    screen = canvas(640, 320),
    lcd = screen.getContext('2d')!
  let background: HTMLImageElement | undefined
  let frame: ReturnType<typeof placeCamera> | undefined
  let w = 1,
    h = 1,
    scale = 1,
    originX = 0.5,
    margin = 0
  return {
    resize(width, height) {
      frame = undefined
      w = width
      h = height
      el.width = width * 2
      el.height = height * 2
    },
    update(state, t) {
      const m = state.preview ?? machine
      margin = !state.panel && m.page === 'input' ? 1.14 : 0
      if (!frame || frame.place !== useVisual.getState().place) {
        frame = placeCamera(el)
        if (frame.place === 'void') background = undefined
        else {
          background = new Image()
          background.src = '/places/' + frame.place + '.webp'
        }
      }
      const tray = frame.place === 'flight'
      originX = tray ? 0.576 : 0.5
      scale =
        Math.min(
          w / ((frame.place === 'void' ? 19.7 : tray ? 25.9 : 22.2) + 2 * margin),
          (h * frame.room) / 7.52,
        ) * state.zoom
      const c = ctx
      c.setTransform(2, 0, 0, 2, 0, 0)
      c.clearRect(0, 0, w, h)
      if (background?.complete && background.naturalWidth) {
        const size = Math.max(w / background.width, h / background.height)
        c.drawImage(
          background,
          (w - background.width * size) / 2,
          (h - background.height * size) / 2,
          background.width * size,
          background.height * size,
        )
      }
      c.translate(w * originX, h * (0.5 + frame.offset))
      c.scale(scale, scale)
      c.translate(-8.87 - margin, -3)
      c.save()
      c.shadowColor = '#1a243653'
      c.shadowBlur = scale * 0.78
      c.shadowOffsetY = scale * 0.7
      round(c, body.x, body.y + 0.13, body.w, body.h, 0.26, '#a4a6a8')
      c.restore()
      if (!state.panel && ((m.lineIn ?? m.settings.input[0] === 1) || state.plug !== undefined)) {
        c.save()
        c.translate(body.x + body.w + (1 - (state.plug ?? 1)) * 1.15, jackY)
        round(c, -0.73, -0.11, 0.93, 0.22, 0.04, '#b6bbc1')
        for (const x of [-0.5, -0.3]) round(c, x, -0.11, 0.033, 0.22, 0.01, '#212328')
        round(c, 0.8, -0.086, 4, 0.17, 0.04, '#cb3326')
        round(c, 0.14, -0.19, 0.72, 0.38, 0.052, '#e43827')
        for (const x of [0.22, 0.68, 0.74, 0.8]) round(c, x, -0.19, 0.022, 0.38, 0.01, '#722e28')
        c.restore()
      }
      drawPlate(c)
      if (state.panel) lcd.drawImage(state.panel, 0, 0, screen.width, screen.height)
      else drawDisplay(lcd, state.screenTime ?? t, state.preview ?? exampleScreen(state.example))
      c.drawImage(screen, 4.02, 0.025, 3.96, 1.95)
      for (const part of parts) {
        if (part.type === 'display') continue
        const { x, y, type, id } = part,
          knob = type === 'encoder',
          white = type === 'white',
          r = white ? 0.34 : knob || type === 'volume' ? 0.36 : 0.32,
          hh = white ? r * 2 + 1 : r * 2
        const mark = part.key !== undefined ? state.marks.get(part.key) : undefined
        const pressed = state.pressed.has(part.id)
        c.save()
        c.translate(x, y + (pressed ? 0.055 : 0))
        if (knob) {
          circle(c, 0, 0, 0.56, '#dededc')
          circle(c, 0, -0.022, 0.52, '#f1f1ef')
        }
        if (pressed || state.lit.includes(id) || mark?.active) {
          c.lineWidth = 0.05
          round(
            c,
            -r - 0.06,
            -hh / 2 - 0.06,
            r * 2 + 0.12,
            hh + 0.12,
            r + 0.06,
            'transparent',
            mark?.color ?? '#ff652e',
          )
        }
        round(c, -r, -hh / 2 + 0.055, 2 * r, hh, r, '#96999f')
        round(c, -r, -hh / 2, 2 * r, hh, r, '#f7f7f7')
        c.clip()
        c.translate(-r, -hh / 2)
        c.scale((2 * r) / 100, hh / (white ? 247 : 100))
        drawCap(
          c,
          part,
          mark,
          (knob
            ? (state.angles ?? machine.angles)[+id[1]]
            : type === 'volume'
              ? (state.angles ?? machine.angles)[4]
              : 0) + (state.dial?.id === id ? state.dial.angle : 0),
        )
        c.restore()
      }
      for (const cue of state.gestures) {
        const p = byId.get(cue.key)
        if (!p) continue
        const x = p.x + (cue.angle !== undefined ? (cue.finger === 1 ? -1 : 1) * 0.47 : 0)
        c.save()
        c.globalAlpha = cue.weight
        circle(c, x, p.y, 0.38, cue.error ? '#e95322' : '#212327')
        c.font = 'bold .42px Arial'
        c.textAlign = 'center'
        c.fillStyle = 'white'
        c.fillText(String(cue.finger), x, p.y + 0.13)
        c.restore()
      }
    },
    pick(x, y) {
      const sx = ((x - originX) * w) / scale + 8.87 + margin,
        sy = ((y - 0.5 - (frame?.offset ?? 0)) * h) / scale + 3
      if (margin && sx >= body.x + body.w - 0.23 && Math.abs(sy - jackY) < 0.38) return 'line'
      return partAt(sx, sy)?.id
    },
    destroy() {},
  }
}
