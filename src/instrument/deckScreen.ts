import { tempoPanel, inputPanel, flowPanel } from './routePanel'
import { reelPanel, mixerPanel, recordPanel } from './deckPanel'
import { segmentAt } from '../audio/tape'
import { stopPoints } from './signalFlow'
import { releaseMs, type OutputLevels } from '../audio/dynamics'
import { externalClock, pulseCount, tapeBar } from './clock'
import type { DisplayState } from './machine'
import { clamp, mod } from '../lib/music'
import { radioFrequency } from '../audio/radio'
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

const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
const mmss = (t: number) => Math.floor(t / 60) + ':' + pad(t % 60)
function spindle(c: Pen, x: number, y: number, r: number, rotation: number, ink = white) {
  const at = (a: number, k: number): Vertex => [x + Math.cos(a) * r * k, y + Math.sin(a) * r * k]
  for (let i = 0; i < 3; i++) {
    const a = rotation + (i * tau) / 3
    plot(c, [at(a, 0.43), at(a, 0.84)], ink, 1.6)
    dot(c, ...at(a + 0.86, 0.31), 1.6, ink)
  }
  dot(c, x, y, r * 0.29, black, ink, 1.5)
  dot(c, x, y, r * 0.2, black, ink, 1.5)
  dot(c, x, y, 1.65, black, ink, 1.3)
}

export function drawTape(c: Pen, m: DisplayState) {
  const t = m.tape,
    at = t.position
  const time = mmss(at) + ':' + pad(mod(at, 1) * 100)
  const recording = t.recording || m.tapeArmed
  const width = t.queued
    ? Math.max(9, at - Math.min(t.inPoint, t.queued.start), Math.max(t.outPoint, t.queued.end) - at)
    : 9
  const pos = (s: number) => 160 + (s - at) * (153 / width)
  if (!reelPanel(c, m)) {
    box(c, 17, 11, 26, 26, white, 1.6)
    text(c, t.track + 1, 30, 24, 14, white, 'center', 17, 1.65)
    text(c, time, 160, 18, 15, recording ? red : white, 'center', 81, 1.55)
    for (let i = 0; i < 5; i++) {
      const x = 140 + i * 10
      plot(
        c,
        [
          [x, i === 2 ? 32 : 34],
          [x, 38],
        ],
        i === Math.floor(mod(at, 1) * 5) ? white : dim,
        1.5,
      )
    }
    const fraction = clamp(at / t.duration)
    const a = 17 + 18 * Math.sqrt(1 - fraction),
      b = 17 + 18 * Math.sqrt(fraction)
    plot(
      c,
      [
        [89 - a * 0.9, 59 + a * 0.37],
        [90, 116],
        [117, 116],
        [160, 119],
        [204, 116],
        [230, 111],
        [228 + b * 0.91, 59 + b * 0.32],
      ],
      grey,
      1.6,
    )
    for (const i of [0, 1]) {
      const x = i ? 229 : 90,
        y = 59,
        r = i ? b : a
      dot(c, x, y, 39.5, black, white, 1.6)
      dot(c, x, y, r, black, dim, 1.4)
      const angle = at * 2.4 * (i ? 1.14 - 0.19 * fraction : 0.95 + 0.19 * fraction)
      spindle(c, x, y, 39.5, angle)
      dot(c, x, i ? 111 : 116, 4, black, white, 1.6)
      dot(c, i ? 204 : 117, 116, 6, black, white, 1.6)
    }
    dot(c, 117, 116, 1.8, white)
    draw(c, 'M201 119L207 113M153 118V106H167V118M160 113V127', white, 1.5)
    if (t.loop)
      draw(c, 'M165 54h4a6 6 0 0 1 0 12h-18a6 6 0 0 1 0-12h3M156 54l6-3v6Z', white, 1.7, white + '22')
    if (recording) dot(c, 160, 82, 6, red)
    else if (t.break) draw(c, 'M156 76V87M164 76V87', white, 3)
    else if (t.stutter) draw(c, 'M152 75V88L159 81ZM161 75V88L168 81Z', white, 1.5, white)
    else if (t.playing) draw(c, t.reverse ? 'M165 76V87L156 81Z' : 'M155 76V87L164 81Z', white, 1.3, white)
    if (t.manual || Math.abs(t.speed - 1) > 0.0001)
      text(c, t.manual ? 'CRANK' : t.speed.toFixed(2) + '×', 160, 96, 8, blue, 'center', 42, 1.25)
    badge(c, 'FX', 28, 78, 17, 12, blue, m.settings.mix.fxOn)
    draw(c, 'M19 95q0-9 3-9t3 5t3 5t3-5t3-5t3 9', m.seq.on ? blue : line, 1.6)
    for (let i = 0; i < 4; i++)
      dot(c, 21 + i * 4, 107 - (i === 1 ? 4 : 0), 1.55, m.seq.on && m.running ? green : line)
    plot(
      c,
      [
        [296, 14],
        [296, 117],
      ],
      '#612536',
      1.7,
    )
    plot(
      c,
      [
        [296, 117],
        [296, 117 - 102 * clamp(Math.max(0, ...t.peaks))],
      ],
      red,
      1.65,
    )
    dot(c, 296, 117 - t.level * 1.02, 3.4, red)
  }
  if (m.settings.clock !== 0) {
    const interval = tapeBar(m.tempo, t.speed)
    const bar = interval * Math.max(1, Math.ceil(width / (interval * 50)))
    for (let n = Math.max(0, Math.floor((at - width) / bar)); n * bar <= at + width; n++) {
      const x = pos(n * bar)
      plot(
        c,
        [
          [x, 126],
          [x, 132],
        ],
        grey,
        1.15,
      )
    }
  }
  if (t.loop || t.inPoint > 0) {
    const start = clamp(pos(t.inPoint), 9, 311),
      end = clamp(pos(t.outPoint), 9, 311)
    plot(
      c,
      [
        [start, 132],
        [end, 132],
      ],
      t.loop && !t.queued ? green : teal,
      1.55,
    )
    for (const x of [start, end]) dot(c, x, 132, 1.9, t.loop && !t.queued ? green : teal)
    if (t.queued) {
      const a = clamp(pos(t.queued.start), 9, 311),
        b = clamp(pos(t.queued.end), 9, 311)
      plot(
        c,
        [
          [a, 131],
          [b, 131],
        ],
        green,
        1.65,
      )
      for (const x of [a, b]) dot(c, x, 131, 2.1, green)
    }
  }
  const selected = !t.playing ? segmentAt(t.regions[t.track], t.position) : undefined
  // Leave a small gap at edit boundaries so touching regions stay legible.
  for (const [j, row] of t.regions.entries())
    for (const region of row) {
      const l = clamp(pos(region.start), 11, 308),
        r = clamp(pos(region.end) - 1, 11, 308)
      if (r <= l) continue
      const y = 136 + j * 3.8
      plot(
        c,
        [
          [l, y],
          [r, y],
        ],
        region.sound ? green : region === selected ? blue : t.mute[j] ? line : t.track === j ? red : dim,
        j === t.track ? 1.95 : 1.5,
      )
    }
  plot(
    c,
    [
      [160, 125],
      [160, 154],
    ],
    white,
    1.2,
  )
}

function metronome(c: Pen, x: number, y: number, color: string) {
  c.save()
  c.translate(x, y)
  draw(c, 'M0 -10L-7 10H7ZM0 7L10 -9', color, 1.5)
  dot(c, 7, -4, 2.6, color)
  c.restore()
}
export function drawTempo(c: Pen, m: DisplayState) {
  const s = m.settings,
    speed = m.tape.speed,
    external = externalClock(s.clock),
    po = s.clock > 2
  const rate = [0.25, 0.5, 1, 2, 3].includes(speed)
    ? speed >= 1
      ? speed + ':1'
      : '1:' + 1 / speed
    : speed.toFixed(2)
  if (tempoPanel(c, m, rate)) return
  const active = external ? red : green
  for (const x of [9, 176]) {
    box(c, x, 11, 103, 142, line, 1.45)
    for (const y of [45, 116])
      plot(
        c,
        [
          [x, y],
          [x + 103, y],
        ],
        line,
        1.45,
      )
  }
  metronome(c, 28, 28, blue)
  text(c, 'BPM', 73, 28, 20, blue, 'center', 48)
  text(c, 'T.SPEED', 228, 28, 20, white, 'center', 91)
  text(c, Number(s.tempo.toFixed(1)), 60, 79, 42, blue, 'center', 87)
  text(c, (s.tempo / 60).toFixed(1) + ' BPS', 60, 134, 19, white, 'center', 83)
  text(c, rate, 228, 79, rate.includes(':') ? 48 : 34, white, 'center', 90)
  plot(
    c,
    [
      [226, 116],
      [226, 153],
    ],
    line,
    1.35,
  )
  for (const i of [0, 1]) {
    const x = i ? 248 : 197
    text(c, Number((speed * (i ? 7.5 : 19)).toFixed(1)), x, 134, 19, white, 'center', 32)
    for (let j = 0; j < 3; j++)
      text(c, (i ? 'IPS' : 'CMS')[j], x + 21, 125 + j * 8.2, 6.4, white, 'center', 5, 1)
  }
  if (s.clock) {
    for (const x of [105, 182]) {
      dot(c, x, 28, 2.4, active)
      plot(
        c,
        [
          [x, 28],
          [x < 120 ? 121 : 166, 28],
        ],
        active,
        1.4,
      )
    }
    text(c, 'LINK', 144, 28, 11, active, 'center', 32)
    if (external && !po) text(c, 'EXT', 144, 78, 18, white, 'center', 42)
    if (po) {
      box(c, 129, 55, 30, 47, grey, 1.4)
      box(c, 132, 58, 24, 12, grey, 1.1)
      for (let j = 0; j < 20; j++) dot(c, 135 + (j % 4) * 6, 75 + Math.floor(j / 4) * 5.5, 1.55, grey)
    }
    box(c, 119, 117, 51, 36, active)
    if (external && !po) text(c, 'SYNC', 145, 135, 13, active, 'center', 41)
    else {
      text(c, po ? (pulseCount(s.clock) === 4 ? '1/16' : 'PO') : 'BEAT', 145, 127, 10, active, 'center', 44)
      text(c, po ? 'SYNC' : 'MATCH', 145, 142, 10, active, 'center', 44)
    }
  }
  metronome(c, 297, 28, red)
  plot(
    c,
    [
      [298, 44],
      [298, 150],
    ],
    '#7d3042',
    1.5,
  )
  if (s.metronome > 0) dot(c, 298, 150 - s.metronome * 1.07, 3.6, red)
}

function levelMeter(c: Pen, x: number, value: number, reduction = false) {
  for (let k = 0; k < 15; k++) {
    const y = reduction ? 17 + 6.87 * k : 113 - 6.87 * k
    plot(
      c,
      [
        [x, y],
        [x + 13, y],
      ],
      k < value * 15 ? (reduction ? red : k < 10 ? green : k >= 13 ? red : white) : line,
      1.1,
    )
  }
}
export function drawMixer(c: Pen, m: DisplayState, level: number, meters?: OutputLevels) {
  if (mixerPanel(c, m, level, meters)) return
  const mix = m.settings.mix,
    t = m.tape
  if (m.tab === 0) {
    for (let i = 0; i < 4; i++) {
      const x = 44 + i * 77
      const value = t.mute[i] ? 0 : Math.round(t.volumes[i])
      const peak = clamp(t.peaks[i])
      const clip = peak > 0.96 || value === 0
      text(c, i + 1, x, 27, 15, dim, 'center', 17, 1.55)
      c.beginPath()
      c.arc(x, 43, 31, Math.PI, tau)
      c.strokeStyle = dim
      c.lineWidth = 1.6
      c.stroke()
      c.beginPath()
      c.arc(x, 43, 27, -0.72, 0)
      c.strokeStyle = red
      c.stroke()
      const angle = Math.PI * (1 + peak)
      plot(
        c,
        [
          [x, 43],
          [x + Math.cos(angle) * 32, 43 + Math.sin(angle) * 32],
        ],
        clip ? red : white,
        1.65,
      )
      dot(c, x, 43, 3, clip ? red : white)
      dot(c, x, 70, 10, black, grey, 1.35)
      plot(
        c,
        [
          [x, 70],
          [x + Math.sin(t.pans[i] * 1.5) * 15, 70 - Math.cos(t.pans[i] * 1.5) * 15],
        ],
        m.shift ? led[i] : grey,
        1.6,
      )
      text(c, 'L', x - 20, 76, 10, grey, 'center')
      text(c, 'R', x + 20, 76, 10, grey, 'center')
      text(c, pad(value), x, 118, 49, led[i], 'center', 58, 1.65)
    }
  } else if (m.tab === 1) {
    for (const [index, name] of ['LOW', 'MID', 'HIGH'].entries()) {
      const x = 39 + index * 64,
        y = 72,
        h = 7 + mix.eq[index] * 0.85
      const top = y - h / 2,
        bottom = y + h / 2,
        col = led[index]
      if (index === 0) {
        for (const ay of [bottom, top]) {
          c.beginPath()
          c.ellipse(x, ay, 15, 10, 0, 0, tau)
          c.strokeStyle = ay === top ? col : dim
          c.lineWidth = 1.55
          c.stroke()
        }
        for (const d of [-15, 15])
          plot(
            c,
            [
              [x + d, top],
              [x + d, bottom],
            ],
            col,
            1.6,
          )
        c.beginPath()
        c.ellipse(x, bottom, 15, 10, 0, 0, Math.PI)
        c.strokeStyle = col
        c.stroke()
      } else {
        const base: Vertex[] = [
          [x - 16, bottom],
          [x, bottom - 9],
          [x + 16, bottom],
          [x, bottom + 9],
          [x - 16, bottom],
        ]
        plot(c, base.slice(0, 3), dim)
        plot(c, base.slice(2), col)
        if (index === 1)
          plot(
            c,
            base.map(([xx, yy]) => [xx, yy - h]),
            col,
          )
        for (const j of [0, 2, 3])
          plot(
            c,
            [
              base[j],
              j === 3 && index === 1 ? [x, top + 9] : index === 1 ? [base[j][0], top] : [x, top - 9],
            ],
            col,
          )
      }
      text(c, name, x, 137, 18, col, 'center', 55)
    }
    badge(c, 'MAX EQ', 270, 22, 59, 17, red)
    badge(c, 'CLEAN', 270, 137, 59, 17, grey)
    arrowAt(c, 217, 137 - (115 * mix.eq[3]) / 99, red)
  } else {
    const [left, right, drive, release] = mix.master
    const peak = level + Math.max(0, ...t.peaks) * 0.35
    const scale = (n: number) => clamp(1 + (20 * Math.log10(Math.max(0.0001, n))) / 48)
    levelMeter(c, 20, scale(meters?.left ?? (peak * left) / 99))
    levelMeter(c, 40, meters?.reduction ?? (drive / 120) * peak, true)
    levelMeter(c, 67, scale(meters?.right ?? (peak * right) / 99))
    levelMeter(c, 87, meters?.reduction ?? (drive / 120) * peak, true)
    for (let j = 0; j < 2; j++) {
      const value = j ? right : left,
        x = 147 + j * 37,
        tag = j ? 'R' : 'L',
        y = 108 - value * 0.87
      badge(c, tag, j ? 75 : 27, 133, 21, 21, grey)
      text(c, tag + 'G', j ? 96 : 48, 130, 7, grey, 'center', 10, 1)
      badge(c, tag, x, 133, 21, 21, led[j])
      plot(
        c,
        [
          [x, 20],
          [x, 108],
        ],
        grey,
      )
      plot(
        c,
        [
          [x - 3, 64],
          [x + 3, 64],
        ],
        grey,
        1.2,
      )
      plot(
        c,
        [
          [x - 6, y],
          [x + 6, y],
        ],
        led[j],
      )
      dot(c, x, y, 2.1, led[j])
      text(c, pad(value), x + (j ? 20 : -20), y, 14, led[j], 'center', 19)
    }
    text(c, 'DRIVE', 237, 24, 13.5, grey, 'left', 46)
    text(c, pad(drive), 237, 56, 33, white, 'left', 37)
    text(c, 'RELEASE', 237, 94, 13.5, grey, 'left', 65)
    text(c, releaseMs(release), 237, 127, 31, red, 'left', 64)
  }
}
function arrowAt(c: Pen, x: number, y: number, color: string) {
  plot(
    c,
    [
      [x - 10, y],
      [x + 11, y],
      [x + 5, y - 5],
    ],
    color,
    1.6,
  )
  plot(
    c,
    [
      [x + 5, y + 5],
      [x + 11, y],
    ],
    color,
    1.6,
  )
}
export function drawAlbum(c: Pen, m: DisplayState) {
  if (recordPanel(c, m)) return
  const sec = m.albumPosition ?? m.tape.position,
    active = m.albumRecording || m.albumPlaying
  const selected = m.settings.album
  box(c, 96, 7, 132, 103, grey, 1.5)
  for (const [x, y] of [
    [106, 17],
    [218, 100],
    [218, 26],
    [211, 14],
  ]) {
    dot(c, x, y, 3.7, black, dim)
    dot(c, x, y, 1.1, grey)
  }
  const x = 148,
    y = 59
  const flip = m.albumFlip ?? 1
  c.save()
  c.translate(x, y)
  c.scale(Math.abs(Math.cos(flip * Math.PI)), 1)
  c.translate(-x, -y)
  for (let r = 47; r > 17; r -= 2.3)
    dot(c, x, y, r, black, r < 19 || r >= 47 ? grey : r < 25 ? dim : '#334460', 1.2)
  const angle = sec * 3.49
  for (const a of [angle, angle + Math.PI]) {
    const at = (r: number): Vertex => [x + r * Math.cos(a), y + r * Math.sin(a)]
    plot(c, [at(28), at(43)], active ? grey : dim, 1.15)
  }
  dot(c, x, y, 15, black, dim, 1.6)
  c.translate(x, y)
  c.rotate(angle)
  text(c, (flip < 0.5 ? !selected : selected) ? 'B' : 'A', 0, 0, 12, grey, 'center')
  c.restore()
  dot(c, x, y, 1.5, white)
  dot(c, 207, 32, 10, black, dim, 1.5)
  c.save()
  c.translate(207, 32)
  c.rotate(active ? 0.23 + sec / 1150 : 0.015)
  draw(c, 'M-2-17H3V-8H-2ZM-2-8V25Q-1 40 -8 51L-14 60M2-8V25Q4 40 -4 52L-10 62', blue, 1.6, black)
  draw(c, 'M-14 56L-7 60 -14 70 -20 66ZM-16 61L-10 65', green, 1.3, black)
  c.restore()
  box(c, 218, 75, 6, 7, grey)
  box(c, 101, 98, 11, 8, grey)
  dot(c, 195, 104, 2, active ? green : dim)
  text(c, 'SIDE', 278, 17, 10, grey, 'center')
  for (const [i, k] of ['A', 'B'].entries()) badge(c, k, 278, 42 + 34 * i, 26, 28, white, i === selected)
  const ink = m.albumRecording ? red : grey
  box(c, 22, 45, 64, 27, ink)
  plot(
    c,
    [
      [86, 58],
      [x - 45 + sec / 15, 58],
    ],
    ink,
  )
  dot(c, x - 45 + sec / 15, 58, 3, ink)
  for (let j = 0; j < 2; j++) badge(c, j ? 'B' : 'A', 31, 53 + j * 11, 10, 9, ink, selected === j)
  text(c, mmss(sec), 61, 59, 16, white, 'center', 39)
  ;['REC', 'PLAY', 'STOP', 'SIDE'].forEach((tag, i) =>
    text(
      c,
      tag,
      36 + i * 81,
      132,
      13,
      i === 0 && m.albumRecording ? red : i === 1 && m.albumPlaying ? green : grey,
      'center',
    ),
  )
}

export function drawInput(c: Pen, m: DisplayState, level: number) {
  if (inputPanel(c, m, level)) return
  const [source, station, threshold, gain] = m.settings.input
  const color = (id: number) => (id === source ? blue : '#595971')
  const cable = m.lineIn ?? source === 1
  text(c, 'INPUT', 130, 47, 22, white, 'center', 68)
  if (cable) {
    draw(c, 'M3 110L12 101L17 106L8 115ZM14 102L21 95L24 97L16 105M17 99L20 102', color(1), 1.75)
    text(c, 'LINE', 17, 145, 12, color(1), 'center', 31)
  } else {
    draw(c, 'M2 121L16 107A6.3 6.3 0 1 1 21 111L6 125Z', color(0), 1.72)
  }
  const radio = color(3)
  draw(
    c,
    'M74 104H103V126H74ZM74 104L101 95M103 104C110 103 111 107 117 118C124 129 110 128 111 121C113 111 112 106 106 104',
    radio,
    1.73,
  )
  dot(c, 101, 95, 2.1, radio)
  for (let j = 0; j < 6; j++)
    dot(c, 89 + Math.cos((j * tau) / 6) * 5, 115 + Math.sin((j * tau) / 6) * 5, 1.4, radio)
  dot(c, 89, 115, 1.4, radio)
  text(c, radioFrequency(station), 89, 144, 17, source === 3 ? green : radio, 'center', 47)
  draw(
    c,
    'M157 128V99H154L157 93L161 99H158V128M157 125L150 118V110M157 119L164 112V107M162 102H167V107H162Z',
    color(2),
    1.6,
  )
  dot(c, 157, 132, 4, black, color(2))
  dot(c, 150, 108, 2.65, black, color(2))
  draw(
    c,
    'M212 129Q218 128 218 123C218 119 224 117 224 110A11 11 0 0 0 202 110M207 110A5.5 5.5 0 0 1 218 110',
    color(4),
    1.75,
  )
  const y = 123 - clamp(threshold / 99) * 90
  plot(
    c,
    [
      [300, 33],
      [300, 123],
    ],
    '#69263c',
    1.68,
  )
  plot(
    c,
    [
      [300, 123],
      [300, 123 - clamp(level) * 90],
    ],
    red,
    1.68,
  )
  plot(
    c,
    [
      [289, y],
      [312, y],
    ],
    white,
    1.6,
  )
  dot(c, 289, y, 3.85, white)
  text(c, (gain > 50 ? '+' : '') + Math.round((gain - 50) * 0.9), 293, 13, 21, red, 'center', 44)
  text(c, 'TRIG', 297, 148, 17, white, 'center', 44)
}

/** Shift + Mixer. The two paths through the diagram are deliberately
 * separate. Turning the record gain down does not silence old Tape audio. */
export function drawSignal(c: Pen, m: DisplayState, now: number) {
  if (flowPanel(c, m, now)) return
  const t = m.tape,
    s = m.settings.mix
  const problems = stopPoints(m)
  const warn = (x: number, y: number) => {
    c.save()
    c.translate(x, y)
    draw(c, 'M-7 5Q-8 5 -7 3L-1 -7Q0 -9 1 -7L7 3Q8 5 7 5ZM0 -3V0', red, 1.45)
    dot(c, 0, 2.5, 0.7, red)
    c.restore()
  }
  const arrows = (x: number, y: number, color: string) => {
    draw(c, 'M' + x + ' ' + y + 'l-1.6 -3h3.2Z', color, 1, color)
  }
  const live = m.keys.size > 0
  const playback = t.playing && !problems.includes('tracks')
  const wire = m.patch.modOn ? grey : dim
  // Generator, modulation and insert.
  draw(
    c,
    'M18 72q2 4 4 0v-10a2.5 2.5 0 0 1 5 0v10a2.5 2.5 0 0 0 5 0v-10a2.5 2.5 0 0 1 5 0v10a2.5 2.5 0 0 0 5 0v-10q2 -4 4 0',
    blue,
    1.55,
  )
  badge(c, 'LFO', 65, 28, 28, 15, green, m.patch.modOn)
  badge(c, 'FX', 65, 67.5, 28, 15, blue, m.patch.fxOn)
  draw(c, 'M48 28H31V54M65 39V54', wire, 1.5)
  arrows(31, 55, wire)
  arrows(65, 55, wire)
  draw(c, 'M84 68H101', grey, 1.6)
  draw(c, 'M98 65L104 68L98 71Z', grey, 1, grey)
  box(c, 109.5, 58.7, 18.9, 19, red)
  draw(c, 'M119 63V73', red, 1.5)
  if (problems.includes('record')) warn(144, 69)
  // Sequencer and keyboard.
  const pad = m.seq.on ? white : dim
  box(c, 17, 102, 28, 15, pad)
  for (const [x, y] of [
    [24, 111],
    [29, 107],
    [34, 111],
    [40, 111],
  ])
    dot(c, x, y, 1.45, black, pad, 1.4)
  box(c, 71, 102, 20, 15, live ? white : dim)
  for (let i = 0; i < 5; i++) {
    draw(c, 'M' + (74 + 3.5 * i) + ' 103V116', live ? grey : dim, 1)
    if (i !== 2) draw(c, 'M' + (75.5 + 3.5 * i) + ' 103V111', live ? white : dim, 1.5)
  }
  draw(c, 'M67 110H51l4 -2m-4 2 4 2M27 98V84l-2 3m2 -3 2 3', pad, 1.5)
  draw(c, 'M81 98V93H35V84l-2 3m2 -3 2 3', grey, 1.5)
  // Four tape meters converge on a stereo bus.
  for (let i = 0; i < 4; i++) {
    const x = [170, 193, 213, 233][i],
      level = t.playing ? t.peaks[i] : 0
    const on = !t.mute[i] && t.volumes[i] > 0
    const ink = on ? grey : dim
    draw(c, 'M' + x + ' 38V49', ink, 1.5)
    arrows(x, 50, ink)
    draw(c, 'M' + (x - 6) + ' 62a6 6 0 0 1 12 0', dim, 1.6)
    const angle = (on ? clamp(level) : 0) * Math.PI
    plot(
      c,
      [
        [x, 62],
        [x - 7 * Math.cos(angle), 62 - 7 * Math.sin(angle)],
      ],
      on ? white : red,
      1.3,
    )
    dot(c, x, 62, 1.25, on ? grey : red)
    if (t.mute[i]) dot(c, 270 + i * 9.5, 13, 1.5, red)
    else dot(c, 270 + i * 9.5, 13, 1.45, black, on ? dim : red, 1.15)
  }
  draw(c, 'M170 68V75H198V86M193 68V72H201V86M213 68V72H203V86M233 68V75H206V86', grey, 1.45)
  if (problems.includes('tracks')) warn(254, 61)
  for (const x of [119, 145]) {
    dot(c, x, 95, 10.2, black, grey, 1.55)
    const r = t.playing ? now * 0.002 : 0
    for (let j = 0; j < 3; j++) {
      const a = r + (j * tau) / 3 - Math.PI / 2
      plot(
        c,
        [
          [x + 3.5 * Math.cos(a), 95 + 3.5 * Math.sin(a)],
          [x + 7.2 * Math.cos(a), 95 + 7.2 * Math.sin(a)],
        ],
        grey,
        1.45,
      )
    }
    dot(c, x, 95, 1.8, black, grey, 1.3)
  }
  draw(c, 'M119 105H145M160 85V105', grey, 1.55)
  draw(
    c,
    'M166 95H184l-4-2m4 2-4 2M200 100V111M203 100V111M216 117H225M216 120H225M259 117H270V79H282M259 120H273V82H282',
    grey,
    1.6,
  )
  badge(c, 'EQ', 201.5, 92.5, 28, 15, blue, !!s.eq[3])
  badge(c, 'FX', 201.5, 118.5, 28, 15, green, s.fxOn)
  badge(c, 'DRIVE', 242, 118.5, 34, 15, red, !!s.master[2])
  if (problems.includes('master')) warn(242, 136)
  if (problems.includes('volume')) warn(287, 107)
  draw(c, 'M282 74H290L303 66V95L290 86H282ZM290 74V86', red, 1.5)
  // Highlight an active segment without painting a path across the labels.
  if (live && t.level > 0) dot(c, 84 + mod(now / 480, 1) * 17, 68, 1.8, green)
  if (playback || live) {
    const phase = mod(now / 1160, 1)
    if (phase < 0.3) dot(c, 166 + phase * 60, 95, 1.75, green)
    else if (phase < 0.51) dot(c, 201.5, 101 + (phase - 0.3) * 44, 1.75, green)
    else if (phase < 0.65) dot(c, 216 + (phase - 0.51) * 60, 118.5, 1.75, green)
    else if (!problems.includes('master') && !problems.includes('volume'))
      dot(c, 271.5, 118 - (phase - 0.65) * 103, 1.75, green)
  }
}
