import { reception, radioFrequency } from '../audio/radio'
import { drawModule } from './screens'
import { clamp, colors, keyIndex, label, mod, timeText } from '../lib/music'
import { engine } from '../audio/engine'
import { machine, screenDials, type DisplayState } from './machine'
import { seqBank } from './sequencers'
import { round, circle } from './layout'

const [blue, green, white, orange] = ['#44b5ff', '#19ee94', '#fbfdfe', '#ff6039']
const dark = '#0a0b10',
  muted = '#707586'
export function drawDisplay(c: CanvasRenderingContext2D, now: number, m: DisplayState = machine) {
  const example = m !== machine
  const level = example ? (m.keys.size || m.tape.playing ? 0.26 : 0.055) : engine.level
  c.save()
  c.setTransform(c.canvas.width / 320, 0, 0, c.canvas.height / 160, 0, 0)
  c.fillStyle = dark
  c.fillRect(0, 0, 320, 160)
  c.lineJoin = c.lineCap = 'round'
  c.lineWidth = 2.5
  const text = (
    value: string | number,
    x: number,
    y: number,
    size = 16,
    color = white,
    align: CanvasTextAlign = 'left',
    bold = 500,
  ) => {
    c.fillStyle = color
    c.font = bold + ' ' + size + 'px "IBM Plex Mono", monospace'
    c.textAlign = align
    c.textBaseline = 'middle'
    c.fillText(String(value), x, y, 312)
  }
  const path = (points: number[][], color = white, width = 2, closed = false) => {
    c.beginPath()
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    if (closed) c.closePath()
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  const ring = (x: number, y: number, r: number, col: string, width = 2) => {
    c.lineWidth = width
    circle(c, x, y, r, 'transparent', col)
  }
  const heading = (v: string, col = white) => text(v.toUpperCase(), 10, 17, 18, col, 'left', 600)
  const wave = (
    fn: (n: number) => number,
    start: number,
    end: number,
    center: number,
    col: string,
    width = 2,
  ) => {
    path(
      Array.from({ length: end - start + 1 }, (_, x) => [x + start, center + fn(x / (end - start))]),
      col,
      width,
    )
  }
  const dials = () => {
    const { values } = screenDials(m)
    values.forEach((v, i) => {
      const s = String(v)
      text(s, 40 + 80 * i, 144, Math.min(20, 118 / s.length), [blue, green, white, orange][i], 'center')
    })
  }
  const p = m.patch,
    s = m.settings,
    t = m.tape,
    q = m.seq
  const params = p.engine === 'D-Box' ? (m.shift ? m.dbox.second : m.dbox.main) : p.params
  const [a, , , e] = params.map((v) => v / 99)
  const tapeReel = (x: number, y: number, r: number, angle: number) => {
    ring(x, y, r, white, 2.5)
    ring(x, y, r * 0.29, white)
    ring(x, y, r * 0.11, white)
    for (let i = 0; i < 3; i++) {
      const dir = angle + (i * 2 * Math.PI) / 3
      path(
        [0.3, 0.78].map((k) => [x + Math.cos(dir) * r * k, y + Math.sin(dir) * r * k]),
        white,
        3,
      )
    }
  }
  if (m.browser) {
    const v = m.browser
    heading(v.type, blue)
    path(
      [
        [105, 5],
        [105, 155],
      ],
      blue,
    )
    text('↑', 52, 65, 30, white, 'center')
    text('↓', 52, 103, 30, white, 'center')
    for (let j = -2; j <= 2; j++) {
      const name = v.items[v.index + j]
      if (!name) continue
      if (!j) round(c, 111, 66, 204, 28, 1, blue)
      text(name.toUpperCase(), 120, 80 + j * 29, 18, !j ? dark : white, 'left', !j ? 700 : 400)
    }
  } else if (m.page === 'help') {
    round(c, 20, 33, 280, 80, 25, dark, white)
    path([
      [225, 113],
      [206, 133],
      [205, 113],
    ])
    text(m.kind.toUpperCase(), 160, 55, 15, blue, 'center')
    text(m.tip, 160, 85, Math.min(25, 410 / (m.tip.length || 1)), white, 'center')
  } else if (m.page === 'erase') {
    text('ERASE TAPE?', 160, 48, 28, orange, 'center')
    text('T1 + T2 + T3 + T4', 160, 91, 21, white, 'center')
    text('STOP TO CANCEL', 160, 131, 14, muted, 'center')
  } else if (m.page === 'tape') {
    round(c, 9, 10, 32, 29, 4, dark, white)
    text(t.track + 1, 25, 25, 21, white, 'center')
    text(timeText(t.position), 160, 22, 26, white, 'center')
    tapeReel(87, 69, 42, t.position * 2)
    tapeReel(232, 69, 42, -t.position * 2)
    path(
      [
        [49, 92],
        [77, 127],
        [240, 127],
        [268, 90],
      ],
      white,
      2,
    )
    ;[87, 232].forEach((x) => ring(x, 115, 4, white))
    if (t.recording || m.tapeArmed) circle(c, 160, 54, 10, orange)
    else text(t.break ? 'Ⅱ' : t.playing ? (t.reverse ? '◀' : '▶') : '■', 160, 54, 23, white, 'center')
    text(
      t.manual ? 'CRANK' : t.loop ? 'LOOP' : t.speed.toFixed(2) + '×',
      160,
      86,
      16,
      t.manual ? blue : green,
      'center',
    )
    t.regions.forEach((row, i) =>
      row.forEach((r) => {
        const left = clamp(160 + (r.start - t.position) * 15, 0, 320),
          right = clamp(160 + (r.end - t.position) * 15, 0, 320)
        if (right > left)
          path(
            [
              [left, 134 + 6 * i],
              [right, 134 + 6 * i],
            ],
            r.sound
              ? green
              : i === t.track && r.start <= t.position && t.position < r.end
                ? blue
                : i === t.track
                  ? orange
                  : muted,
            4,
          )
      }),
    )
    path(
      [
        [160, 116],
        [160, 158],
      ],
      blue,
      3,
    )
  } else if (m.page === 'tempo') {
    heading('BPM', blue)
    text('TAPE SPEED', 310, 17, 17, white, 'right')
    text(m.tempo, 73, 76, 50, blue, 'center')
    text(t.speed.toFixed(2), 248, 76, 39, white, 'center')
    path(
      [
        [139, 99],
        [161, 38],
        [182, 99],
        [139, 99],
      ],
      green,
    )
    path(
      [
        [160, 90],
        [160 + 26 * Math.sin((now / 60000) * m.tempo * Math.PI), 43],
      ],
      green,
      4,
    )
    text(screenDials(m).values[1], 160, 136, 20, green, 'center')
    text('♩ ' + s.metronome, 305, 135, 18, orange, 'right')
  } else if (m.page === 'mixer' && m.tab !== 2) {
    if (m.tab === 0) {
      t.volumes.forEach((v, i) => {
        const x = 41 + i * 79,
          cl = [blue, green, white, orange][i]
        ring(x, 34, 23, muted)
        path(
          [
            [x, 34],
            [x + Math.sin(t.pans[i] * 1.8) * 23, 34 - Math.cos(t.pans[i] * 1.8) * 23],
          ],
          cl,
          4,
        )
        for (let j = 0; j < 11; j++)
          round(c, x - 18, 112 - j * 5, 36, 3, 0, j < t.peaks[i] * 12 ? cl : '#30333d')
        text(t.mute[i] ? 'M' : v, x, 138, 26, cl, 'center')
      })
    } else if (m.tab === 1) {
      heading('Master EQ')
      path(
        [
          [14, 84],
          [304, 84],
        ],
        muted,
      )
      const [lo, mid, hi, amt] = s.mix.eq
      wave(
        (u) =>
          (-(
            (lo - 50) * Math.max(0, 1 - 2 * u) +
            (mid - 50) * Math.sin(Math.PI * u) +
            (hi - 50) * Math.max(0, 2 * u - 1)
          ) *
            amt) /
          105,
        14,
        304,
        84,
        green,
        3,
      )
      dials()
    } else {
      heading('MASTER OUT')
      text('DRIVE', 310, 17, 16, white, 'right')
      const vol = level
      ;[0, 1].forEach((i) => {
        for (let j = 0; j < 22; j++)
          round(
            c,
            18 + j * 13,
            54 + 28 * i,
            9,
            18,
            1,
            j / 22 < (vol * s.mix.master[i]) / 20 ? (j > 18 ? orange : i ? green : blue) : '#272a30',
          )
      })
      dials()
    }
  } else if (m.page === 'album') {
    heading('ALBUM ' + (s.album ? 'B' : 'A'), orange)
    for (let i = 13; i < 68; i += 5) ring(166, 81, i, i % 3 ? '#505868' : white, 1.6)
    circle(c, 166, 81, 17, blue)
    circle(c, 166, 81, 4, dark)
    path(
      [
        [265, 35],
        [249, 106],
        [217, 119],
      ],
      white,
      4,
    )
    text(m.albumRecording ? '● REC' : '○ REC', 12, 140, 16, m.albumRecording ? orange : muted)
  } else if (m.page === 'tools') {
    text(m.time.toLocaleDateString('sv-SE'), 160, 50, 26, white, 'center')
    text(m.time.toTimeString().slice(0, 5), 160, 104, 40, blue, 'center')
  } else if (m.page === 'signal') {
    ;['KEYS', 'FX', 'TAPE', 'MIX', 'OUT'].forEach((v, i) => {
      const x = 8 + i * 62
      round(c, x, 53, 54, 52, 5, dark, colors[i % 4])
      text(v, x + 27, 80, 16, colors[i % 4], 'center')
      if (i !== 4)
        path([
          [x + 54, 79],
          [x + 62, 79],
        ])
    })
    heading('Signal flow')
  } else if (m.page === 'com') {
    heading('COM')
    ;['OP-1', 'CTRL', 'DISK', 'OPT'].forEach((v, i) => {
      round(c, 9 + i * 78, 47, 68, 67, 5, i === m.tab ? blue : dark, white)
      text(v, 43 + i * 78, 81, 19, i === m.tab ? dark : white, 'center')
      text('T' + (i + 1), 43 + i * 78, 138, 16, white, 'center')
    })
  } else if (m.page === 'input') {
    const fm = s.input[0] === 3,
      v = s.input[1],
      station = reception(v)
    heading(fm ? 'Practice FM' : 'Input')
    if (fm) {
      text(station.name.toUpperCase(), 309, 17, 15, green, 'right')
      text(radioFrequency(v), 158, 59, 38, green, 'center')
      text('MHz', 230, 62, 14, white)
      for (let i = -16; i < 17; i++) {
        const x = 160 + i * 8.5,
          h = (i + v) % 5 ? 9 : 22
        path(
          [
            [x, 89],
            [x, 89 + h],
          ],
          i ? muted : white,
          2,
        )
      }
      path(
        [
          [160, 79],
          [160, 123],
        ],
        orange,
        3,
      )
    } else {
      text(screenDials(m).values[0], 16, 71, 31, blue)
      for (let i = 0; i < 24; i++)
        round(
          c,
          145 + i * 6,
          32,
          3,
          82,
          0,
          i === Math.round(s.input[2] / 4)
            ? white
            : i < (example ? 0.4 + 0.21 * Math.sin(now / 141) : engine.modulation.input || level) * 24
              ? green
              : '#353842',
        )
    }
    dials()
  } else if (m.page === 'seq') {
    heading(q.name, blue)
    text(q.hold ? 'HOLD' : m.running ? '▶' : '○', 308, 17, 18, orange, 'right')
    const grid = seqBank(q)
    if (q.name === 'Tombola') {
      for (let j = 0; j < 6; j++) {
        const pt = (k: number) => [
          160 + Math.cos(m.angle + (k * Math.PI) / 3) * 57,
          78 + Math.sin(m.angle + (k * Math.PI) / 3) * 57,
        ]
        const start = pt(j),
          end = pt(j + 1),
          f = 0.5 - q.physics[2] / 200
        for (const [a, b] of [
          [start, end],
          [end, start],
        ])
          path([a, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]], white, 3)
      }
      for (const b of q.balls) circle(c, 160 + b.x * 57, 78 + b.y * 57, 4, b.flash > 0.3 ? orange : green)
    } else if (q.name === 'Pattern' || q.name === 'Finger') {
      const step = 272 / grid.length
      grid.forEach((v, i) => {
        const x = 24 + i * step
        if (i === m.seqIndex || i === q.cursor)
          round(c, x, 34, step, 89, 0, i === m.seqIndex ? blue + '99' : white + '40')
        path(
          [
            [x, 34],
            [x, 123],
          ],
          i % 4 === 0 ? white : muted,
          1,
        )
        v.notes.forEach((n) => {
          const y = 116 - keyIndex(n) * 3.26
          round(c, x + 1, y, step - 2, 5, 1, i < q.size + q.start && i >= q.start ? orange : muted)
        })
      })
      for (let j = 0; j <= 6; j++)
        path(
          [
            [24, 34 + j * 14.8],
            [296, 34 + j * 14.8],
          ],
          '#939aaa90',
          0.7,
        )
      if (q.name === 'Finger') text('P' + (q.finger + 1), 174, 17, 15, green)
    } else if (q.name === 'Sketch') {
      if (q.grid)
        for (let i = 0; i <= 16; i++)
          path(
            [
              [16 + i * 18, 28],
              [16 + i * 18, 126],
            ],
            muted,
            1,
          )
      let prev: number[] | undefined
      grid.forEach((step, j) => {
        if (step.notes.length) {
          const pos = [16 + j * 4.5, 122 - keyIndex(step.notes[0]) * 3.7]
          if (prev) path([prev, pos], blue, 3)
          prev = pos
        } else prev = undefined
      })
      circle(c, 16 + q.xy[0] * 4.5, 122 - keyIndex(q.xy[1]) * 3.7, 5, green)
      if (m.seqIndex >= 0)
        path(
          [
            [16 + m.seqIndex * 4.5, 26],
            [16 + m.seqIndex * 4.5, 125],
          ],
          white,
        )
    } else {
      if (q.name === 'Arpeggio') {
        const ns = Array.from(m.keys.values())
        ;(ns.length ? ns : [60, 64, 67, 72]).forEach((n, i) => {
          const x = 40 + i * 57,
            y = 110 - (n - 58) * 4
          circle(c, x, y, 13, i === m.seqIndex ? orange : blue)
          text(label(n, 'synth'), x, y, 13, dark, 'center', 700)
        })
      } else if (grid.length) {
        const from = Math.max(0, (m.seqIndex < 0 ? grid.length - 1 : m.seqIndex) - 14)
        grid.slice(from, from + 16).forEach((s, i) => {
          const x = 17 + i * 18,
            y = 104 - keyIndex(s.notes[0] ?? 60) * 2.5
          if (s.notes.length) circle(c, x, y, 7, from + i === m.seqIndex ? orange : green)
          else
            path(
              [
                [x - 4, 85],
                [x + 4, 85],
              ],
              muted,
            )
          text(i + 1 + from, x, 119, 11, white, 'center')
        })
      } else text('SHIFT + KEY', 160, 78, 32, white, 'center')
    }
    dials()
  } else if (m.tab === 1) {
    heading(m.shift ? 'Play mode' : 'Envelope', white)
    const [a, b, d, e] = p.adsr.map((x) => x / 99)
    const pts = [
      [12, 116],
      [20 + 74 * a, 39],
      [102 + b * 52, 116 - d * 71],
      [201, 116 - d * 71],
      [213 + 98 * e, 116],
    ]
    for (let j = 0; j < 4; j++) {
      path([pts[j], pts[j + 1]], colors[j], 4)
      circle(c, pts[j + 1][0], pts[j + 1][1], 4, colors[j])
    }
    dials()
  } else if (m.tab === 2 || m.tab === 3) {
    const fx = m.page === 'mixer' ? s.mix : p
    const on = m.tab === 2 ? fx.fxOn : p.modOn
    const vals = m.tab === 2 ? fx.fx : p.mod
    heading(m.tab === 2 ? fx.effect : p.lfo, blue)
    text(on ? 'ON' : 'OFF', 310, 17, 16, on ? green : orange, 'right')
    drawModule(c, m.tab === 2 ? fx.effect : p.lfo, vals, on ? now * 0.001 : 0, on ? level : 0, p.shape)
    dials()
  } else if (p.engine === 'Drum' || p.engine === 'Sampler') {
    const drum = p.engine === 'Drum',
      n = keyIndex(m.current),
      sample = example ? undefined : engine.sample?.getChannelData(0)
    const [l, r] = drum ? [m.slice.start, m.slice.end] : [a, e]
    heading(label(m.current, m.kind, true), drum ? green : blue)
    text('● ' + (drum ? 'DRUM' : 'SAMPLE'), 309, 17, 15, orange, 'right')
    const range = Math.max(1, r - l)
    for (let i = 0; i < 146; i++) {
      const u = i / 146,
        x = i * 2 + 15
      const y = sample
        ? Math.abs(sample[Math.floor(sample.length * u)]) * 57
        : (10 + Math.abs(Math.sin(i * 2.56 + n * 1.71)) * 30) *
          Math.exp(-mod(i, 18) * 0.106) *
          (0.6 + Math.cos(i / 6) * 0.3)
      path(
        [
          [x, 80 - y],
          [x, 80 + y * 0.75],
        ],
        u >= l && u < r ? green : drum && i % 18 < 11 ? '#40c693' : '#467783',
        2,
      )
    }
    path(
      [
        [15 + (l / range) * 292, 32],
        [15 + (l / range) * 292, 124],
      ],
      blue,
      3,
    )
    path(
      [
        [15 + (r / range) * 292, 32],
        [15 + (r / range) * 292, 124],
      ],
      white,
      3,
    )
    dials()
  } else {
    heading(p.engine, blue)
    text(label(m.current, m.kind, true), 307, 17, 17, orange, 'right')
    drawModule(c, p.engine, params, now * 0.001, level)
    dials()
  }
  if (m.message && m.message.length < 31) {
    const w = clamp(m.message.length * 11 + 25, 70, 314)
    round(c, 160 - w / 2, 57, w, 46, 8, dark, white)
    text(m.message, 160, 81, Math.min(18, ((w - 13) * 1.5) / m.message.length), white, 'center')
  }
  c.restore()
}
