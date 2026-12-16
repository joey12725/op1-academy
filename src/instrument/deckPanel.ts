import type { DisplayState } from './machine'
import { clamp, mod } from '../lib/music'
import type { Layers } from './panelLayers'
import { sheet } from './panelLayers'
import { releaseMs, type OutputLevels } from '../audio/dynamics'
import {
  black,
  blue,
  dim,
  dot,
  green,
  grey,
  led,
  line,
  plot,
  red,
  text,
  white,
  type Pen,
  type Vertex,
} from './oled'

const two = (n: number) => String(Math.floor(n)).padStart(2, '0')

// Keep all the time- and level-dependent marks live, including the rollers.
// The layer sheets also contain sample values used by the illustrator.
export function reelPanel(c: Pen, m: DisplayState) {
  const a = sheet(c, 'tape')
  if (!a) return false
  const t = m.tape,
    pos = t.position,
    fraction = clamp(pos / t.duration)
  const recording = t.recording || m.tapeArmed
  c.save()
  c.translate(0, 7)
  const time = a.items('static')
  a.paint(time[0])
  a.paint(time[1])
  const digits = two(pos / 60) + two(pos % 60) + two(mod(pos, 1) * 100)
  for (const [i, x] of [124, 135, 153, 165, 182, 193].entries()) {
    text(c, digits[i], x, 11.5, 15.5, i === 0 ? line : white, 'center', 8.5, 1.55)
  }
  if (!t.manual && Math.abs(t.speed - 1) <= 0.0001)
    for (let j = 0; j < 5; j++) {
      const x = 138 + j * 10.25
      plot(
        c,
        [
          [x, 25],
          [x, j === 2 ? 32 : 29],
        ],
        Math.floor(mod(pos, 1) * 5) === j ? white : dim,
        1.5,
      )
    }
  a.paint(a.items('trackno')[4])
  a.paint('track' + (t.track + 1))
  a.paint('fx', m.settings.mix.fxOn ? grey : line)
  a.paint('seq', m.seq.on ? blue : line)
  a.paint(m.kind === 'drum' ? 'drum' : 13, m.running ? green : dim)
  const parts = a.items('whitetapeparts')
  const reels = [85.225, 232.64]
  const roll = (k: number) => Math.sqrt(159 + 1370 * k)
  const radii = [roll(1 - fraction), roll(fraction)]
  // The two points of contact on each side share a normal. As the roll
  // fills, the tape must still leave it tangentially and meet its guide.
  const lead = (i: number, gx: number, gy: number): Vertex[] => {
    const x = reels[i],
      r = radii[i],
      dx = gx - x,
      dy = gy - 53.32
    const d = Math.hypot(dx, dy),
      cos = (r - 3.92) / d,
      sin = (i ? -1 : 1) * Math.sqrt(1 - cos * cos)
    const u = (dx * cos - dy * sin) / d,
      v = (dx * sin + dy * cos) / d
    return [
      [x + u * r, 53.32 + v * r],
      [gx + u * 3.92, gy + v * 3.92],
      [gx, gy + 3.92],
    ]
  }
  plot(
    c,
    [...lead(0, 85.89, 110.35), [113.2, 108], [160, 115], [208, 108], ...lead(1, 234.52, 105.02).reverse()],
    grey,
    1.4,
  )
  for (let i = 0; i < 2; i++) {
    const x = reels[i],
      r = radii[i]
    dot(c, x, 53.32, r, black, dim, 1.45)
    a.paint(parts[i])
    // Integrating 1/r gives continuous angular phase when changing speed,
    // reversing or dragging the tape by hand. The two rolls turn together.
    const phase = (i ? r - roll(0) : roll(1) - r) * t.duration * 0.084
    a.turn(i ? 'reelright' : 'reelleft', x, 53.32, phase)
  }
  for (const [i, p] of parts.entries()) {
    if (i < 2 || i === 11 || i === 12) continue
    if (i === 2) a.turn(p, 208.14, 108.47, pos * 9)
    else a.paint(p)
  }
  const dir = t.reverse ? 'rev' : 'fwd'
  if (t.loop && !recording && !t.break && !t.stutter) a.paint('loop_' + dir, t.playing ? white : grey)
  if (recording) a.paint('rec')
  else if (t.break)
    for (const x of [156, 164])
      plot(
        c,
        [
          [x, 49],
          [x, 60],
        ],
        white,
        2.5,
      )
  else if (t.stutter) a.paint('seek_' + dir)
  else if (t.playing && !t.loop) a.paint('play_' + dir)
  if (t.manual || Math.abs(t.speed - 1) > 0.0001) {
    a.paint('tapecurrspeedbox')
    text(c, t.manual ? 'CRANK' : t.speed.toFixed(2) + 'X', 160, 30.5, 6, grey, 'center', 34, 1)
  }
  if (m.shift || t.manual || Math.abs(t.speed - 1) > 0.0001)
    text(c, t.manual ? 'M' : Math.round(t.speed * 100), 160, 82, 19, white, 'center', 38, 1.5)
  a.paint(2, '#613041')
  const peak = clamp(Math.max(0, ...t.peaks))
  if (peak > 0)
    plot(
      c,
      [
        [305, 110],
        [305, 110 - 106 * peak],
      ],
      red,
      1.6,
    )
  a.shift('reclevel', 0, (-106 * t.level) / 99)
  c.restore()
  return true
}

function vu(a: Layers, m: DisplayState) {
  const c = a.c,
    t = m.tape
  a.paint('static')
  a.paint('redbows')
  a.paint('pangroup')
  a.paint('panleftright')
  for (const [i, x] of [42.06, 122.06, 199.39, 276.73].entries()) {
    const value = t.mute[i] ? 0 : Math.round(t.volumes[i])
    const peak = t.mute[i] ? 0 : clamp(t.peaks[i]),
      clip = peak > 0.96 || t.mute[i]
    const ink = clip ? red : white
    const n = i + 1
    a.turn('vu' + n, x, 38.5, Math.PI * (peak - 0.5), ink)
    a.paint('viftdot' + n, ink)
    if (clip) a.paint('led' + n)
    a.turn('pan' + n, x, 66, t.pans[i] * Math.PI * 0.5, m.shift ? led[i] : grey)
    text(c, two(value), x, 111.5, 52, t.mute[i] ? dim : led[i], 'center', 60, 1.5)
  }
}
function equalizer(a: Layers, m: DisplayState) {
  const c = a.c,
    eq = m.settings.mix.eq
  a.paint('static')
  a.paint('max')
  a.shift('clean', 0, (-94 * eq[3]) / 99)
  const height = eq.map((v) => 0.665 * v)
  a.paint('lowbot')
  for (const x of [20, 50])
    plot(
      c,
      [
        [x, 81],
        [x, 81 - height[0]],
      ],
      blue,
      1.55,
    )
  a.shift('lowtop', 0, -height[0])
  a.paint('midbot')
  for (const [x, y] of [
    [87, 83],
    [120, 83],
    [103.5, 92],
  ])
    plot(
      c,
      [
        [x, y],
        [x, y - height[1]],
      ],
      green,
      1.55,
    )
  a.shift('midtop', 0, -height[1])
  a.paint('highbot')
  for (const [x, y] of [
    [155, 83],
    [188, 83],
    [171.5, 92],
  ])
    plot(
      c,
      [
        [x, y],
        [171.5, 74 - height[2]],
      ],
      white,
      1.55,
    )
}
function master(a: Layers, m: DisplayState, level: number, levels?: OutputLevels) {
  const c = a.c
  const [l, r, drive, release] = m.settings.mix.master
  a.paint('static')
  a.paint(5)
  a.paint('drive')
  const peak = level + Math.max(0, ...m.tape.peaks) * 0.35
  const gr = levels?.reduction ?? (drive / 120) * peak
  for (const [i, value] of [l, r].entries()) {
    const side = i ? 'right' : 'left'
    const reading = levels?.[side] ?? (peak * value) / 99
    const v = clamp(1 + (20 * Math.log10(Math.max(0.0001, reading))) / 48)
    for (let k = 0; k < 15; k++) {
      if (k < v * 15) a.shift(side + 'peak', 0, -k * 7.056, k < 10 ? green : k >= 13 ? red : white)
      if (k < gr * 15) a.shift(side + 'gr', 0, k * 7.056, red)
    }
    const dy = (-88 * value) / 99
    a.shift(side + 'knob', 0, dy)
    text(c, two(value), i ? 205 : 125, 104 + dy, 14, led[i], 'center', 19)
  }
  text(c, two(drive), 240, 51, 33, white, 'left', 37)
  text(c, releaseMs(release), 240, 124, 31, red, 'left', 64)
}
export function mixerPanel(c: Pen, m: DisplayState, level: number, meters?: OutputLevels) {
  const a = sheet(c, m.tab === 0 ? 'mixer' : m.tab === 1 ? 'eq' : 'master')
  if (!a) return false
  c.save()
  c.translate(0, m.tab === 1 ? 5 : 9)
  if (m.tab === 0) vu(a, m)
  else if (m.tab === 1) equalizer(a, m)
  else master(a, m, level, meters)
  c.restore()
  return true
}
export function recordPanel(c: Pen, m: DisplayState) {
  const a = sheet(c, 'album')
  if (!a) return false
  const sec = m.albumPosition ?? m.tape.position,
    moving = m.albumRecording || m.albumPlaying
  const sel = m.settings.album
  c.save()
  c.translate(0, 4)
  a.paint('static')
  const spin = ((sec * 10) / 18) * Math.PI * 2
  const flip = m.albumFlip ?? 1
  // The twelve foreshortened outlines belong to the side change. The
  // record stays round on the platter while the label spins with playback.
  a.paint('turn' + (Math.round(flip * 12) % 12))
  c.save()
  c.translate(147.73, 60.58)
  c.scale(Math.abs(Math.cos(Math.PI * flip)), 1)
  c.rotate(spin)
  c.translate(-147.73, -60.58)
  a.paint((flip < 0.5 ? !sel : sel) ? 'turnb' : 'turna')
  c.restore()
  a.paint('turn_c')
  a.turn('arm', 208.2, 34.63, moving ? 0.15 + sec / 1010 : 0)
  const ink = m.albumRecording ? red : grey
  a.paint('box', ink)
  a.paint(7, sel ? dim : ink)
  a.paint(8, sel ? ink : dim)
  text(c, Math.floor(sec / 60), 45, 60, 15, grey, 'center', 9)
  text(c, two(sec % 60), 67, 60, 15, grey, 'center', 20)
  const travel = sec / 15
  plot(
    c,
    [
      [105, 60.8],
      [106 + travel, 60.8],
    ],
    ink,
    1.5,
  )
  a.shift('rec_dot', travel, 0, ink)
  a.shift(a.items(18)[Math.floor(sec * 24) % 16], travel, 0, ink)
  a.paint('s0', sel ? dim : grey)
  a.paint('s1', sel ? grey : dim)
  a.paint('rec', m.albumRecording ? red : grey)
  a.paint('play', m.albumPlaying ? green : undefined)
  a.paint('stop', !moving ? white : undefined)
  a.paint('side')
  c.restore()
  return true
}
