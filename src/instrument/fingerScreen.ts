import { sheet } from './panelLayers'
import { fingerGrid, panelPlayers } from './fingerPanel'
import { fingerLayers, fingerTiming, directions, type SeqState } from './sequencers'
import { clamp, LOW, mod, whites, type Phrase } from '../lib/music'
import type { DisplayState } from './machine'
import { black, blue, green, white, red, dim, line, draw, dot, text, box, plot, type Pen } from './oled'

type TriggerDemo = { triggers: Phrase; beat: number }

/** Finger has two performers. A queued key, the key being edited and the
 * sounding key need not be the same. Use the audio clock, including swing. */
export function fingerDisplayState(m: DisplayState, demo?: TriggerDemo) {
  const s = m.seq
  let selected = s.finger,
    clock = m.fingerTick ?? m.seqIndex,
    held = m.fingerTriggers ?? Array.from(m.keys.values())
  if (demo) {
    held = demo.triggers.hits
      .filter((h) => h.beat <= demo.beat && demo.beat < h.beat + h.length)
      .map((h) => h.note)
    if (held.length) selected = Math.max(0, whites.indexOf(mod(held[0] - LOW, 24)))
    clock = held.length ? mod(demo.beat, 4) * 4 : -1
  }
  const { chosen, playing } = fingerLayers(s, held)
  const active = clock >= 0 && (demo ? held.length > 0 : m.running)
  const players = active && !demo && m.fingerPlayers?.length ? m.fingerPlayers : chosen
  return { selected, clock, chosen, players, playing: active ? playing : [], active }
}

export function fingerPosition(s: SeqState, bank: number, clock: number) {
  const { swing, size } = fingerTiming(s, bank)
  const pair = Math.floor(clock / 2) * 2,
    division = swing / 50
  const second = clock >= pair + division
  const tick = pair + Number(second)
  const phase = (clock - pair - (second ? division : 0)) / (second ? 2 - division : division)
  return { tick, phase, step: mod(tick, size) }
}

function pulse(s: SeqState, bank: number, clock: number) {
  const { step, phase, tick } = fingerPosition(s, bank, clock)
  const notes = s.steps[bank][step].notes
  const strike = notes.length ? Math.exp(-phase * 4.1) : 0
  const next = s.steps[bank][mod(step + 1, fingerTiming(s, bank).size)].notes
  return { step, notes, strike, tick, phase, next }
}
type Pulse = ReturnType<typeof pulse>

// Compact line drawings are built in two independent coordinate systems.
// Every hand has a raised pose, a contact pose, and a recoil driven by the step.
function drummer(c: Pen, p: Pulse | undefined, side: number) {
  const low = p?.notes.includes(53)
  const hit = p?.strike ?? 0
  const groove = p ? Math.cos(((p.tick + p.phase) * Math.PI) / 2) : 0
  c.save()
  c.translate(0, groove * 1.5 + hit * 1.5)
  c.rotate(side * 0.035 * groove)
  draw(
    c,
    'M-13 37C-20 33 -15 22 -10 26M13 37C19 33 14 22 9 26M-11 35Q-10 32 -9 28L-5 24C-2 18 2 18 5 23Q9 26 11 35C25 46 15 58 0 58C-15 58 -25 46 -11 35Z',
    red,
    1.6,
    black,
  )
  draw(c, 'M-6 35Q-9 26 -1 30Q8 26 6 35M-2 35Q0 33 2 35', red)
  for (const k of [-1, 1]) dot(c, 3.6 * k, 32, 1.25, white)
  if (hit > 0.19) {
    draw(c, 'M-13 42C-9 38 9 38 13 42C15 50 7 54 0 54S-15 50 -13 42Z', red, 1.4, black)
    draw(c, 'M-10 44Q0 50 10 44M-7 43L-6 48M-2 45V49M3 45V49M8 43L7 47', white, 1.4)
  } else draw(c, 'M-2 49L3 48', red)
  c.restore()
  // Twin toms, floor drums and two cymbals. Draw the sticks last.
  for (const k of [-1, 1]) {
    c.save()
    c.scale(k, 1)
    draw(
      c,
      'M20 111Q30 101 38 105L44 106Q48 107 43 109L40 109Q42 111 38 111L25 110M35 107L37 110M31 107L33 110M29 108V98L19 93',
      red,
      1.4,
    )
    draw(c, 'M29 90Q22 85 10 90V116Q19 121 29 116ZM10 94Q21 91 29 94M25 94V116', red, 1.3, black)
    draw(c, 'M2 74Q9 69 18 72L19 85Q11 90 2 87ZM3 85Q9 81 18 83M5 73V76M15 72V76', red, 1.5, black)
    draw(c, 'M0 91V79H4M17 79H23M25 71V123L18 126M25 123L32 126', blue, 1.4)
    c.save()
    c.translate(25, k < 0 ? 65 : 78)
    c.rotate(k < 0 ? -0.27 - 0.18 * hit : hit * -0.12)
    if (k < 0) {
      draw(c, 'M-12 0A12 5 0 1 0 12 0A12 5 0 1 0 -12 0', red, 1.5, black)
      draw(c, 'M-2 2V-2H2V2M0 1V16', blue)
    } else draw(c, 'M-9 1H8L1 -2ZM-10 4H10M0 -2V-8', red, 1.4, black)
    c.restore()
    // Contact coincides with the step edge. Anticipate the next note and
    // let the stick rebound, even when two adjacent sixteenths are played.
    const strikes = (tick: number, notes: number[]) =>
      notes.length > 0 && (notes.includes(55) || tick % 2 === (k < 0 ? 0 : 1))
    const ease = (v: number) => {
      const f = clamp(v)
      return f * f * (3 - 2 * f)
    }
    const down = p && strikes(p.tick, p.notes) ? 1 - ease((p.phase - 0.06) / 0.55) : 0
    const up = p && strikes(p.tick + 1, p.next) ? ease((p.phase - 0.62) / 0.38) : 0
    const tap = down + up
    const cymbal = (up ? p?.next : p?.notes)?.some((n) => n > 55)
    const start = k < 0 ? -0.98 : -0.74
    const finish = cymbal ? -2.7 : -2.1
    c.translate(
      37 - (cymbal ? 0 : 4) * tap,
      (k < 0 ? 30 : 34) * (1 - tap) + tap * (cymbal ? (k < 0 ? 41 : 54) : 59),
    )
    c.rotate(start + (finish - start) * tap)
    draw(c, 'M-1 3L-1 -25Q0 -29 1 -25L1 3Z', white, 1.45, black)
    draw(
      c,
      'M-7 -2Q-9 -7 -4 -6Q-3 -9 0 -6Q3 -9 5 -5Q10 -4 7 2L5 7Q-1 11 -6 6ZM-4 -5V-2M0 -6V-2M4 -5V-1M-7 2Q-1 -1 -1 4H-3',
      red,
      1.5,
      black,
    )
    c.restore()
  }
  dot(c, 3, 112, 17, black, red, 1.55)
  dot(c, 8, 113, 16, black, red, 1.55)
  if (low && hit > 0.08)
    for (let i = 0; i < 7; i++) {
      const a = (i * Math.PI * 2) / 7
      plot(
        c,
        [
          [8 + Math.cos(a) * 3, 113 + Math.sin(a) * 3],
          [8 + Math.cos(a) * (6 + hit * 5), 113 + Math.sin(a) * (6 + hit * 5)],
        ],
        white,
        1.5,
      )
    }
}

function keyboardPlayer(c: Pen, p: Pulse | undefined, side: number, octave: number) {
  const hit = p?.strike ?? 0
  const n = p?.notes[0] ?? 60
  const bob = p ? Math.sin((p.tick + p.phase) * Math.PI * 0.5) * 1.9 : 0
  c.save()
  c.translate(0, hit * 2 + bob)
  draw(
    c,
    'M-7 54L-19 60Q-27 61 -25 83L-16 98H16L25 82Q27 62 19 60L7 54M-7 54 0 85 7 54M-16 59L-15 69 -8 65M16 59L15 69 8 65M0 85V98M-17 72L-8 70V78Q-13 84 -16 79ZM17 72L8 70V78Q13 84 16 79Z',
    red,
    1.55,
    black,
  )
  draw(c, 'M-8 53L0 63 8 53M-6 66L0 61 6 66M-3 64L0 67 3 64M0 66V76', white, 1.5)
  draw(c, 'M-12 34Q-14 19 0 19T12 34L9 47Q5 58 0 57Q-7 58 -11 45Z', red, 1.65, black)
  draw(
    c,
    'M-11 48L-16 40 -15 34 -20 35 -15 29Q-10 22 -5 20Q0 13 6 18Q13 16 15 28L20 35L15 34L13 40L9 34Q8 26 4 24L4 29L1 21Q-2 32 -10 34Z',
    blue,
    1.65,
    black,
  )
  draw(c, 'M-12 35L-2 34L-4 40H-10ZM-2 36H2M2 34L12 35L10 40H4ZM-2 43H2', red, 1.6, black)
  draw(c, hit > 0.3 ? 'M-4 47Q0 53 4 47Z' : 'M-4 48H4', white, 1.3)
  c.restore()
  for (let j = 0; j < 14; j++) {
    const active = hit > 0.15 && j === Math.round((mod(n - LOW, 24) * 13) / 23)
    const x = j * 6.6 - 46
    plot(
      c,
      [
        [x, 104 + Number(active) * 2],
        [x + 5, 104 + Number(active) * 2],
      ],
      active ? green : white,
      2,
    )
  }
  draw(c, 'M-47 109H47L44 125H-44Z', blue, 1.5, black)
  text(c, side === 1 ? 'A' : 'B', 0, 117, 8, red, 'center', 12, 1.6)
  if (octave && Math.sign(octave) === side)
    text(c, (octave > 0 ? '+' : '') + octave, side * 33, 117, 8, octave > 0 ? green : red, 'center')
  for (const k of [-1, 1]) {
    c.save()
    c.scale(k, 1)
    if (!p) {
      c.translate(1, k > 0 ? 15 : 10)
      c.scale(0.98, 0.86)
      draw(
        c,
        'M27 84L27 70Q27 67 30 68L31 73L34 67V56Q36 52 38 56V65Q41 62 42 66Q45 65 45 69C50 68 48 80 44 83Q37 88 27 84ZM38 66V73M42 66V74M45 69V76M32 78L37 75',
        red,
        1.65,
        black,
      )
    } else {
      const press = k === (n >= 64 ? 1 : -1) ? hit : hit * 0.22
      c.translate(clamp(22 + 0.45 * k * (n - 62), 13, 33), 90 + 6 * press + bob)
      draw(
        c,
        'M-9 -1Q-6 -6 0 -6Q9 -6 10 0V6Q8 9 6 6V1V7Q4 10 2 7V1V13Q0 16 -2 13V1L-8 4Q-12 4 -9 -1Z',
        red,
        1.5,
        black,
      )
    }
    c.restore()
  }
}

export function drawFingerScreen(c: Pen, m: DisplayState, _now: number, demo?: TriggerDemo) {
  const s = m.seq
  const { selected, chosen, players, playing, active, clock } = fingerDisplayState(m, demo)
  const layers = sheet(c, 'ok')
  const timing = fingerTiming(s, selected)
  const grid = s.steps[selected]
  const cursor = active && playing.includes(selected) ? fingerPosition(s, selected, clock).step : s.cursor
  for (const i of [0, 1]) {
    const bank = players[i]
    const performance = playing.includes(bank) ? pulse(s, bank, clock) : undefined
    if (layers) {
      panelPlayers(layers, m.kind === 'drum', i, performance, m.octave ?? 0)
      continue
    }
    c.save()
    if (m.kind === 'drum') c.translate(i ? 257 : 67, 12)
    else c.translate(i ? 252 : 72, 10)
    if (m.kind === 'drum') drummer(c, performance, i ? -1 : 1)
    else keyboardPlayer(c, performance, i ? -1 : 1, m.octave ?? 0)
    c.restore()
  }
  const toRight =
    players[1] !== undefined && chosen.includes(players[1]) && !playing.includes(players[1]) && active
  if (layers)
    return fingerGrid(
      layers,
      grid,
      timing.size,
      cursor,
      timing.swing,
      selected,
      playing,
      chosen,
      s.direction,
      s.hold,
      m.shift,
      active,
      toRight,
    )
  c.save()
  c.translate(0, 3.5)
  const left = 123,
    top = 17,
    w = 9
  for (let j = 0; j < 32; j++) {
    const x = left + (j % 8) * w,
      y = top + (j >> 3) * w
    box(c, x, y, w, w, j < timing.size ? dim : line, 1.1)
    if (grid[j]?.notes.length) {
      plot(
        c,
        [
          [x + 2.35, y + 2.35],
          [x + 6.65, y + 6.65],
        ],
        j < timing.size ? white : dim,
        1.35,
      )
      plot(
        c,
        [
          [x + 6.65, y + 2.35],
          [x + 2.35, y + 6.65],
        ],
        j < timing.size ? white : dim,
        1.35,
      )
    }
  }
  box(c, left + (cursor % 8) * w, top + (cursor >> 3) * w, w, w, white, 1.65)
  dot(c, left + (w * 8 * (timing.swing - 25)) / 50, top - 5, 1.95, green)
  if (s.direction === 1)
    draw(
      c,
      toRight ? 'M137 70H177V65L186 78 177 91V86H137Z' : 'M183 70H143V65L134 78 143 91V86H183Z',
      red,
      1.55,
    )
  else if (s.direction === 2) draw(c, 'M136 68H184V80H194L160 93 126 80H136Z', red, 1.55)
  else draw(c, 'M138 70H152V58H168V70H182V86H168V98H152V86H138Z', red, 1.55)
  text(
    c,
    directions(s)[s.direction],
    160 + (s.direction === 1 ? (toRight ? -2 : 2) : 0),
    78,
    9,
    white,
    'center',
    36,
    1.4,
  )
  // Each miniature keyboard shows the active octave, F to E.
  box(c, 128, 106, 64, 28, blue, 1.5)
  for (const k of [0, 1, 2, 4, 5]) dot(c, 128 + ((k + 1) * 64) / 7, 111, 3.25, black, blue, 1.2)
  for (let k = 0; k < 7; k++) {
    const bank = k + 7 * Math.floor(selected / 7)
    const color =
      bank === selected ? white : playing.includes(bank) ? green : chosen.includes(bank) ? red : blue
    const x = 128 + ((k + 0.5) * 64) / 7
    box(c, x - 4.35, 115.5, 8.7, 18, color, bank === selected ? 1.9 : 1)
    draw(
      c,
      'M' + (x - 3.2) + ' 120a3.2 3.2 0 0 1 6.4 0v9a3.2 3.2 0 0 1 -6.4 0Z',
      color,
      1.15,
      bank === selected && active ? color : black,
    )
  }
  if (s.hold) {
    box(c, 277, 1.5, 39, 18, red)
    text(c, 'HOLD', 296.5, 10.5, 10, red, 'center')
  }
  c.restore()
}
