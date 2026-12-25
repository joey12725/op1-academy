import {
  W,
  H,
  fps,
  c,
  page,
  clamp,
  mix,
  ease,
  out,
  move,
  forget,
  measured,
  player,
  example,
  clip,
  loopState,
  shoot,
  backdrop,
  focus,
  blurAll,
  shade,
  side,
  floor,
  finish,
  type,
  line,
  oled,
  card,
  picture,
  ink,
  orange,
  bar,
  beat,
  sounds,
  type Actor,
} from './stage'
import type { Shot as Lens } from './camera'
import type { Place } from '../src/instrument/places'
import type { ScreenSpec } from '../src/instrument/movie'
import { displayCards } from '../src/instrument/displayIndex'
import { blankScreen } from '../src/instrument/exampleScreen'
import { at as part, bpm, chord, length, notes, steps } from './song'

type Shot = {
  from: number
  to: number
  name: string
  draw: (t: number, p: number, b: number) => Promise<number>
}
const shots: Shot[] = []
// Times are bars. draw() gets seconds, progress through the shot and the bar,
// and returns how far the letterbox is closed.
const shot = (from: number, to: number, name: string, draw: Shot['draw']) =>
  shots.push({ from, to, name, draw })
// Shots were first laid out in units of about two seconds. This table gives the
// bar of the song on which each of those falls, so every cut stays on a beat.
const layout = [
  [0, 0],
  [4, 6],
  [8, 12],
  [16, 20],
  [20, 26],
  [21, 28],
  [23, 30],
  [24, 32],
  [26, 35],
  [27, 36],
  [28, 38],
  [30, 41],
  [32, 44],
  [34, 48],
  [35, 50],
  [36, 51],
  [37, 53],
  [38, 56],
  [42, 62],
  [44, 65],
  [45, 66],
  [46, 68],
  [50, 73],
]
const warp = (v: number, x: 0 | 1, y: 0 | 1) => {
  const i = layout.findIndex((p) => p[x] > v)
  const [a, b] = i > 0 ? [layout[i - 1], layout[i]] : layout.slice(-2)
  return a[y] + ((v - a[x]) * (b[y] - a[y])) / (b[x] - a[x])
}
const sec = (b: number) => warp(b, 0, 1) * bar
const unit = (t: number) => warp(t / bar + 1e-7, 1, 0)

const lead = () => player('lead')
const keys = () => player('keys')
const wide: Lens = { eye: [9, 12.5, 17.5], look: [9, 0.2, 1.7], fov: 35 }
const low: Lens = { eye: [2.2, 4.6, 12.2], look: [9.4, 0.2, 1.9], fov: 37 }
const overKeys: Lens = { eye: [1.6, 5.6, 9.8], look: [8, 0, 3.4], fov: 34 }
const panel: Lens = { eye: [6.1, 4.9, 4.4], look: [6.2, 0, 1.15], fov: 34 }
const right: Lens = { eye: [19.5, 7.2, 12.4], look: [9.6, 0, 1.6], fov: 36 }
const high: Lens = { eye: [9, 17.5, 9.5], look: [9, 0, 2.5], fov: 34 }

async function scene(
  t: number,
  place: Place,
  lens: Lens,
  actor: Actor,
  o: Partial<Parameters<typeof shoot>[0]> & { blur?: [number, number, number?] } = {},
) {
  if (place === 'void') backdrop()
  c.drawImage(await shoot({ place, lens, actor, ...o }, t), 0, 0, W, H)
  if (o.blur) focus(...o.blur)
}
const caption = (text: string, t: number, at: number) => {
  line(text, 110, H - 100, t, at, { size: 64 })
}

// 0 ── One note in the dark ------------------------------------------------
shot(0, 2, 'one note', async (t, p) => {
  const a: Lens = { eye: [7.4, 2.5, -2.6], look: [11.9, 0.5, 4.2], fov: 32 }
  const b: Lens = { eye: [8.6, 2.1, -2.1], look: [11.9, 0.5, 4.2], fov: 30 }
  await scene(t, 'void', move(a, b, p), keys(), { dim: 0.36, blur: [0.54, 0.24] })
  side(0, 0.7, 0.8)
  shade(1 - out(t / 0.5))
  line('It starts', 150, 520, t, sec(1), { size: 112 })
  line('with one note.', 150, 640, t, sec(1.25), { size: 112 })
  return 1
})
shot(2, 4, 'the panel', async (t, p) => {
  const a: Lens = { eye: [3.6, 2.3, 5.6], look: [6.4, 0, 1], fov: 34 }
  const b: Lens = { eye: [6.6, 2.7, 5.5], look: [7.2, 0, 1], fov: 34 }
  await scene(t, 'void', move(a, b, ease(p)), keys(), {
    dim: mix(0.36, 0.55, p),
    hands: false,
    blur: [0.5, 0.22],
  })
  return 1
})
// 4 ── The reveal ----------------------------------------------------------
const arp: ScreenSpec = {
  screen: 'Arpeggio',
  bpm,
  hold: true,
  rate: 2,
  hits: chord.map((note) => ({ step: 1, note })),
} as ScreenSpec
shot(4, 6, 'reveal', async (t, p) => {
  const a: Lens = { ...panel, eye: [6.1, 3.7, 3.6] }
  await scene(t, 'desk', move(a, wide, ease(p) ** 1.2), keys(), {
    hands: false,
    screen: (t) => loopState(arp, t),
  })
  floor(0.5)
  return 1
})
shot(6, 8, 'every', async (t) => {
  const k = clamp((t - sec(6)) / sec(2))
  const from: Lens = { eye: [-1.5, 4.2, 10], look: [8, 0, 2.2], fov: 36 }
  const to: Lens = { eye: [18, 4.6, 10], look: [10, 0, 2.2], fov: 36 }
  await scene(t, 'desk', move(from, to, k), keys(), { hands: false, screen: (t) => loopState(arp, t) })
  shade(0.5)
  const words = ['Every key.', 'Every knob.', 'Every screen.']
  const i = Math.min(3, Math.floor((unit(t) - 6) * 2))
  if (i < 3) line(words[i], W / 2, 585, t, sec(6 + i / 2), { size: 168, align: 'center' })
  else line('Rebuilt from scratch.', W / 2, 585, t, sec(7.5), { size: 168, align: 'center' })
  if (t > sec(8) - beat * 0.5) shade(1)
  return 1
})
// 8 ── First drop: one performance, six places ------------------------------
const tour: [Place, string, Lens, Lens][] = [
  [
    'flight',
    'Sunset flight',
    { eye: [15.6, 9.6, 15.6], look: [7.4, 0.4, 0.6], fov: 40 },
    { eye: [12.6, 10.4, 16], look: [7.8, 0.4, 0.6], fov: 39 },
  ],
  [
    'cafe',
    'Coffee shop',
    { eye: [4, 7.4, 15.4], look: [9, 0.6, 0.4], fov: 39 },
    { eye: [6.6, 8.2, 15.4], look: [9, 0.6, 0.4], fov: 38 },
  ],
  [
    'garden',
    'Koi garden',
    { eye: [6.4, 6.2, 16.4], look: [9, 1.4, -1], fov: 40 },
    { eye: [9.4, 7.2, 16.8], look: [9, 1.2, -1], fov: 40 },
  ],
  [
    'records',
    'Vinyl lounge',
    { eye: [14.6, 8.4, 14.6], look: [9, 0.6, 0.2], fov: 39 },
    { eye: [12, 9, 15], look: [9, 0.6, 0.2], fov: 38 },
  ],
  [
    'cabin',
    'Snow cabin',
    { eye: [4.6, 6.8, 15.8], look: [9, 1, -0.6], fov: 40 },
    { eye: [7.4, 7.6, 16.2], look: [9, 1, -0.6], fov: 39 },
  ],
  [
    'desk',
    'Lo-fi desk',
    { eye: [11.8, 7.4, 15.8], look: [9, 0.9, 0], fov: 39 },
    { eye: [8.8, 8, 15.6], look: [9, 0.9, 0], fov: 38 },
  ],
]
tour.forEach(([place, label, a, b], i) =>
  shot(8 + i, 9 + i, place, async (t, p) => {
    await scene(t, place, move(a, b, p), lead())
    floor(0.45)
    caption(label, t, sec(8 + i) + 0.08)
    if (i === 0) shade(0.9 * (1 - out((t - sec(8)) / 0.18)), '255,240,220')
    return i === 0 ? 1 - out((t - sec(8)) / 0.4) : 0
  }),
)
shot(14, 15, 'close hands', async (t, p) => {
  await scene(t, 'garden', move(overKeys, { ...overKeys, eye: [2.6, 5, 9.6] }, p), lead(), {
    blur: [0.52, 0.26],
  })
  return 0
})
shot(15, 16, 'title', async (t) => {
  await scene(t, 'flight', move(high, { ...high, eye: [9, 16, 10] }, unit(t) - 15), lead())
  shade(0.46)
  line('OP1 Academy', W / 2, 610, t, sec(15), { size: 250, align: 'center', weight: 650 })
  return 0
})
// 16 ── A question -----------------------------------------------------------
const ask = async (i: number) => 'ui/ask-' + String(i).padStart(3, '0') + '.jpg'
shot(16, 20, 'ask', async (t, p) => {
  const b = unit(t) - 16
  await scene(
    t,
    'desk',
    move({ ...low, eye: [0.6, 5.4, 12.6] }, { ...low, eye: [2.6, 5.4, 12.8] }, p),
    keys(),
    { hands: false, screen: (t) => loopState(arp, t) },
  )
  blurAll(0.92)
  shade(0.42)
  // Empty, typed, thinking, then read down the reply.
  let i = 0
  if (b > 0.3) i = Math.min(25, 1 + Math.floor(((b - 0.3) / 1.15) * 25))
  if (b > 1.55) i = 26
  if (b > 2) i = 27 + Math.round(14 * ease((b - 2.75) / 0.8))
  const zoom = mix(1, 1.05, ease(p))
  const w = 520 * zoom
  await card(await ask(i), 1190 - (w - 520) / 2 + 130, 16 + (1 - out(b / 0.4)) * 90, w, {
    alpha: out(b / 0.25),
  })
  if (b < 2) {
    line('Say what you', 130, 520, t, sec(16.25), { size: 116 })
    line('hear in your head.', 130, 640, t, sec(16.5), { size: 116 })
  } else {
    line('Astra teaches you', 130, 520, t, sec(18), { size: 116 })
    line('to play it.', 130, 640, t, sec(18.25), { size: 116 })
    line('GPT-6.3 Astra', 136, 725, t, sec(18.75), { size: 38, weight: 550, color: '#ffa878' })
  }
  return 0
})
// 20 ── The beat -------------------------------------------------------------
const kit = (rows: number[][]): ScreenSpec =>
  ({
    screen: 'Pattern',
    voice: 'drum',
    bpm,
    length: 16,
    hold: true,
    hits: rows.flatMap(([note, ...steps]) => steps.map((step) => ({ step, note }))),
  }) as ScreenSpec
const kick = steps(36),
  snare = steps(38),
  hats = steps(42)
const drumLens: Lens = { eye: [-0.6, 5.4, 10.6], look: [5.6, 0, 3.1], fov: 34 }
shot(20, 21, 'kick', async (t, p) => {
  const go = (t: number) => loopState(kit([kick]), t - sec(20))
  await scene(t, 'desk', move(drumLens, { ...drumLens, eye: [0.2, 5, 10] }, p), player('drums'), {
    screen: go,
  })
  floor(0.5)
  return 0
})
const grid = (from: number, rows: number[][], word: string) =>
  shot(from, from + 1, word, async (t, p) => {
    c.fillStyle = '#060609'
    c.fillRect(0, 0, W, H)
    const w = mix(1800, 1920, p)
    oled((W - w) / 2, (H - w / 2) / 2, w, loopState(kit(rows), t - sec(from)), t, { r: 0 })
    return 0
  })
grid(21, [kick, snare], 'snare')
shot(22, 23, 'hats', async (t, p) => {
  const go = (t: number) => loopState(kit([kick, snare, hats]), t - sec(22))
  const a: Lens = { eye: [3.4, 11.6, 6.6], look: [6.2, 0, 2.9], fov: 36 }
  await scene(t, 'desk', move(a, { ...a, eye: [4.6, 11.2, 6.8] }, p), player('drums'), { screen: go })
  return 0
})
const six = ['Endless', 'Pattern', 'Tombola', 'Finger', 'Sketch', 'Arpeggio']
shot(23, 24, 'sequencers', async (t) => {
  backdrop('#050508', '#17122a')
  const w = 590,
    gap = 24,
    x = (W - 3 * w - 2 * gap) / 2
  const y0 = 196
  six.forEach((screen, i) => {
    const at = sec(23) + (i * beat) / 3
    if (t < at) return
    const spec = (
      screen === 'Pattern' ? kit([kick, snare, hats]) : screen === 'Arpeggio' ? arp : { screen, bpm }
    ) as ScreenSpec
    oled(
      x + (i % 3) * (w + gap),
      y0 + Math.floor(i / 3) * (w / 2 + gap),
      w,
      loopState(spec, t - sec(20)),
      t,
      { r: 18, alpha: out((t - at) / 0.15) },
    )
  })
  line('Six sequencers.', W / 2, 960, t, sec(23), { size: 92, align: 'center' })
  return 0
})
// 24 ── The bass opens as the blue encoder turns -----------------------------
const turning = () =>
  player(
    'bass',
    [
      {
        key: 'k0',
        from: sec(24) + 0.05,
        until: sec(26),
        hand: 'R',
        turn: (t) => ((t - sec(24)) / sec(2)) * 2.4,
      },
    ],
    'turn',
  )
const bassScreen = (t: number) => {
  const now = notes.findLast((n) => n.stem === 'bass' && n.beat * beat <= t)!
  const m = blankScreen('synth', now.note, structuredClone(now.patch))
  m.activeDial = 0
  m.tempo = bpm
  if (t < (now.beat + now.length) * beat) m.keys = new Map([['x', now.note]])
  return m
}
const onlyDial = (): Actor => {
  const a = turning()
  return { ...a, contacts: a.contacts.filter((c) => c.turn), plan: dialPlan() }
}
let dials: Actor['plan'] | undefined
const dialPlan = () =>
  (dials ??= (() => {
    const base = clip({
      screen: 'Pulse',
      turn: 'blue',
      from: 20,
      values: [74, 80, 58, 26],
      bpm,
    } as ScreenSpec)
    const actor = example(
      base.request ?? ({ screen: 'Pulse' } as ScreenSpec),
      sec(24),
      base.duration / sec(2.6),
    )
    return actor.plan
  })())
shot(24, 26, 'blue', async (t, p) => {
  const a: Lens = { eye: [1.6, 6.4, 3.4], look: [7.4, 0.1, 1.1], fov: 36 }
  const b: Lens = { eye: [2.8, 5.8, 3.2], look: [7.4, 0.1, 1.1], fov: 34 }
  await scene(t, 'records', move(a, b, ease(p)), onlyDial(), { screen: bassScreen })
  floor(0.85)
  line('Turn it and hear it.', 120, H - 150, t, sec(25), { size: 92 })
  return 0
})
const machines = [
  'FM',
  'Cluster',
  'Dr Wave',
  'Digital',
  'String',
  'Pulse',
  'Phase',
  'D-Synth',
  'Voltage',
  'DNA',
  'Sampler',
  'Drum',
  'D-Box',
]
shot(26, 27, 'engines', async (t) => {
  // Eight engines, one on each half beat.
  const i = Math.min(7, Math.floor((t - sec(26)) / (beat / 2)))
  c.fillStyle = '#060609'
  c.fillRect(0, 0, W, H)
  oled(0, 60, W, loopState({ screen: machines[i], bpm } as ScreenSpec, t - sec(26) + 0.4), t, { r: 0 })
  return 0
})
shot(27, 28, 'engine wall', async (t, p) => {
  backdrop('#050508', '#101a2c')
  const w = mix(334, 346, p),
    gap = 18,
    cols = 5
  const x = (W - cols * w - (cols - 1) * gap) / 2
  const list = machines
  list.forEach((screen, i) => {
    const row = Math.floor(i / cols),
      n = row === 2 ? 3 : cols
    const left = row === 2 ? (W - n * w - (n - 1) * gap) / 2 : x
    oled(
      left + (i % cols) * (w + gap),
      150 + row * (w / 2 + gap),
      w,
      loopState({ screen, bpm } as ScreenSpec, t - sec(26)),
      t,
      { r: 12 },
    )
  })
  line('Eleven synth engines. Two drum machines.', W / 2, 890, t, sec(27), { size: 78, align: 'center' })
  line('Synthesized live, in the browser.', W / 2, 965, t, sec(27.5), {
    size: 42,
    align: 'center',
    weight: 450,
    alpha: 0.8,
  })
  return 0
})
// 28 ── Astra listens ---------------------------------------------------------
shot(28, 30, 'play it back', async (t, p) => {
  const a: Lens = { eye: [0.6, 6.4, 14.2], look: [5.6, 0.5, 1.4], fov: 36 }
  await scene(t, 'cabin', move(a, { ...a, eye: [2.4, 6, 13.6] }, ease(p)), keys())
  side(0, 0.62, 0.72)
  line('Then you play.', 130, 520, t, sec(28.25), { size: 116 })
  line('Astra listens.', 130, 640, t, sec(29), { size: 116 })
  return ease(p * 3)
})
let wave: Float32Array | undefined
async function peaks() {
  if (wave) return wave
  const data = new Float32Array(await (await fetch('/film/read?name=keys.f32')).arrayBuffer())
  wave = new Float32Array(220)
  const from = Math.floor(sec(28) * 48000),
    n = Math.floor((7.5 * 48000) / wave.length)
  for (let i = 0; i < wave.length; i++)
    for (let j = 0; j < n; j++) wave[i] = Math.max(wave[i], Math.abs(data[2 * (from + i * n + j)]))
  const top = Math.max(...wave)
  return (wave = wave.map((v) => v / top))
}
shot(30, 32, 'hears', async (t, p) => {
  const b = unit(t) - 30
  await scene(t, 'cabin', { eye: [2.4, 6, 13.6], look: [5.6, 0.5, 1.4], fov: 36 }, keys())
  blurAll(0.94)
  shade(0.5)
  const data = await peaks()
  const head = out(b / 1.1)
  data.forEach((v, i) => {
    const h = Math.max(3, v * 190)
    c.fillStyle = i / data.length < head ? orange : 'rgba(255,255,255,.24)'
    c.fillRect(130 + i * 4.4, 760 - h / 2, 2.6, h)
  })
  line('It hears the sound itself,', 130, 440, t, sec(30), { size: 84 })
  line('not a list of notes.', 130, 535, t, sec(30.25), { size: 84 })
  line('GPT-6.3 Astra, listening to raw audio', 134, 610, t, sec(30.6), {
    size: 38,
    weight: 550,
    color: '#ffa878',
  })
  const i = b < 0.55 ? 2 : 3 + Math.round(14 * ease((b - 1.3) / 0.45))
  await card('ui/hear-' + String(i).padStart(3, '0') + '.jpg', 1310, mix(26, 6, p), 520, {
    alpha: out(b / 0.2),
  })
  return 0
})
shot(32, 33, 'sees', async (t, p) => {
  const a: Lens = { eye: [5.2, 12.8, 6.6], look: [5.3, 0, 4.1], fov: 38 }
  await scene(t, 'cafe', move(a, { ...a, eye: [5.2, 11.8, 6.4] }, p), keys())
  side(0, 0.75, 0.95)
  // The framing guide of a camera clip.
  c.strokeStyle = 'rgba(255,255,255,.8)'
  c.lineWidth = 4
  const [x, y, w, h] = [880, 230, 820, 620],
    n = 60
  for (const [px, py, dx, dy] of [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ]) {
    c.beginPath()
    c.moveTo(px + dx * n, py)
    c.lineTo(px, py)
    c.lineTo(px, py + dy * n)
    c.stroke()
  }
  line('Looks at', 130, 520, t, sec(32), { size: 116 })
  line('your hands.', 130, 640, t, sec(32.25), { size: 116 })
  line('GPT-6.3 Astra, reading camera frames', 136, 725, t, sec(32.4), {
    size: 38,
    weight: 550,
    color: '#ffa878',
  })
  return 0
})
const show = () =>
  example({ screen: 'Tape', mode: 'record', track: 3, bars: 1, bpm } as ScreenSpec, sec(33) - 0.3)
shot(33, 34, 'shows', async (t, p) => {
  const a: Lens = { eye: [4.4, 13, 7.4], look: [6.9, 0, 2.7], fov: 36 }
  await scene(t, 'cafe', move(a, { ...a, eye: [5, 12.2, 7] }, p), show())
  side(1, 0.42, 0.72)
  line('Answers', 1790, 520, t, sec(33), { size: 116, align: 'right' })
  line('on the instrument.', 1790, 640, t, sec(33.25), { size: 116, align: 'right' })
  line('GPT-6.3 Astra, playing the panel', 1786, 725, t, sec(33.4), {
    size: 38,
    weight: 550,
    color: '#ffa878',
    align: 'right',
  })
  return 0
})
// 34 ── Everything else ---------------------------------------------------------
const flash = (
  from: number,
  len: number,
  spec: ScreenSpec,
  word: string,
  o: { sub?: string; warm?: number } = {},
) =>
  shot(from, from + len, word, async (t, p) => {
    c.fillStyle = '#060609'
    c.fillRect(0, 0, W, H)
    const w = mix(1500, 1560, p)
    oled((W - w) / 2, 70, w, loopState(spec, t - sec(from) + (o.warm ?? 0.5)), t, { r: 0 })
    line(word, W / 2, 985, t, sec(from), { size: 104, align: 'center' })
    return 0
  })
const tapeLens: Lens = { eye: [2.4, 4.2, 7], look: [5.6, 0, 1.5], fov: 38 }
shot(34, 35, 'tape', async (t, p) => {
  const spec = { screen: 'Tape', mode: 'overdub', track: 2, bars: 2, bpm } as ScreenSpec
  await scene(
    t,
    'records',
    move(tapeLens, { ...tapeLens, eye: [3.2, 3.9, 6.6] }, p),
    example(spec, sec(34) - 0.4),
  )
  floor(0.6)
  line('Four-track tape', W / 2, 985, t, sec(34), { size: 104, align: 'center' })
  return 0
})
flash(35, 0.5, { screen: 'Drum', bpm } as ScreenSpec, 'Sample anything')
flash(35.5, 0.5, { screen: 'Radio', bpm } as ScreenSpec, 'Live world radio')
const fx = ['Delay', 'Grid', 'Nitro', 'Phone', 'Punch', 'Spring', 'CWO']
shot(36, 36.5, 'effects', async (t) => {
  c.fillStyle = '#060609'
  c.fillRect(0, 0, W, H)
  const i = Math.min(3, Math.floor((t - sec(36)) / (beat / 2)))
  oled(210, 70, 1500, loopState({ screen: fx[[0, 1, 5, 6][i]], bpm } as ScreenSpec, t - sec(36) + 0.6), t, {
    r: 0,
  })
  type('Seven effects', W / 2, 985, { size: 104, align: 'center' })
  return 0
})
const lfo = ['Tremolo', 'Crank', 'Random', 'Element']
shot(36.5, 37, 'lfos', async (t) => {
  c.fillStyle = '#060609'
  c.fillRect(0, 0, W, H)
  const i = Math.min(3, Math.floor((t - sec(36.5)) / (beat / 2)))
  oled(210, 70, 1500, loopState({ screen: lfo[i], bpm } as ScreenSpec, t - sec(36.5) + 0.6), t, {
    r: 0,
  })
  type('Seven LFOs', W / 2, 985, { size: 104, align: 'center' })
  return 0
})
// Pull out until every screen in the app is moving at once.
shot(37, 38, 'wall', async (t, p) => {
  c.fillStyle = '#050508'
  c.fillRect(0, 0, W, H)
  const list = displayCards.map((d) => d.spec)
  const cols = 8,
    rows = Math.ceil(list.length / cols)
  const z = mix(4.4, 1, out(p * 1.12))
  const w = 232 * z,
    h = w / 2,
    gap = 8 * z
  const x0 = W / 2 - (cols * (w + gap) - gap) / 2,
    y0 = H / 2 - (rows * (h + gap) - gap) / 2
  list.forEach((spec, i) => {
    const x = x0 + (i % cols) * (w + gap),
      y = y0 + Math.floor(i / cols) * (h + gap)
    if (x > W || y > H || x + w < 0 || y + h < 0) return
    c.save()
    c.translate(x, y)
    c.scale(z, z)
    oled(0, 0, 232, loopState({ ...spec, bpm }, t - sec(34)), t, { r: 5 })
    c.restore()
  })
  if (t > sec(38) - beat * 0.75) shade(1)
  return 0
})
// 38 ── Home ------------------------------------------------------------------------
const finale: [Place, Lens, Lens, 'lead' | 'drums'][] = [
  [
    'garden',
    { eye: [9, 4.4, 17], look: [9, 2, -2], fov: 42 },
    { eye: [9, 7.6, 17], look: [9, 1.2, -1], fov: 40 },
    'lead',
  ],
  [
    'flight',
    { eye: [16.8, 7, 14.6], look: [6.6, 1, 0], fov: 42 },
    { eye: [14.6, 7.8, 15.2], look: [6.8, 0.8, 0], fov: 41 },
    'lead',
  ],
  ['cabin', overKeys, { ...overKeys, eye: [2.4, 5.2, 10] }, 'lead'],
  ['desk', right, { ...right, eye: [17.6, 7, 13] }, 'lead'],
  ['records', low, { ...low, eye: [3.6, 5, 12.2] }, 'lead'],
]
finale.forEach(([place, a, b, who], i) =>
  shot(38 + i * 0.8, i === 4 ? 42 : 38.8 + i * 0.8, 'final ' + place, async (t, p) => {
    await scene(t, place, move(a, b, p), player(who))
    if (i === 0) shade(0.9 * (1 - out((t - sec(38)) / 0.18)), '255,240,220')
    return 0
  }),
)
const pages: [string, string, string][] = [
  ['ui/course.jpg', 'Learn it.', '54 lessons, or bring your own song'],
  ['ui/practice.jpg', 'Play it.', 'Your OP-1 over USB, or the one on screen'],
  ['ui/jam-arrange.jpg', 'Make it yours.', 'Arrange, record and export'],
]
pages.forEach(([name, word, sub], i) =>
  shot(42 + (i * 2) / 3, 42 + ((i + 1) * 2) / 3, word, async (t, p) => {
    backdrop('#0a0810', ['#3a1c14', '#14283c', '#2c1a40'][i])
    await card(name, mix(900, 870, p), 170, 1300, { turn: -0.018, r: 18 })
    const at = sec(42 + (i * 2) / 3)
    line(word, 110, 560, t, at, { size: 120 })
    line(sub, 114, 625, t, at + 0.12, { size: 34, weight: 450, alpha: 0.85 })
    return 0
  }),
)
const rush: [Place, Lens][] = [
  ['flight', { eye: [12.6, 10.4, 16], look: [7.8, 0.4, 0.6], fov: 39 }],
  ['cafe', { eye: [6.6, 8.2, 15.4], look: [9, 0.6, 0.4], fov: 38 }],
  ['records', { eye: [12, 9, 15], look: [9, 0.6, 0.2], fov: 38 }],
  ['cabin', { eye: [7.4, 7.6, 16.2], look: [9, 1, -0.6], fov: 39 }],
]
rush.forEach(([place, lens], i) =>
  shot(44 + i * 0.25, 44.25 + i * 0.25, 'rush ' + place, async (t) => {
    await scene(t, place, lens, lead())
    return 0
  }),
)
shot(45, 46, 'last phrase', async (t, p) => {
  const a: Lens = { eye: [2.2, 5.6, 11], look: [7, 0, 3], fov: 36 }
  await scene(t, 'desk', move(a, wide, ease(p)), lead())
  return 0
})
// 46 ── Leave it ringing ---------------------------------------------------------------
shot(46, 99, 'end', async (t) => {
  const p = clamp((t - sec(46)) / (length - sec(46)))
  await scene(
    t,
    'garden',
    move(
      { eye: [9, 9.6, 17.6], look: [9, 1, 0], fov: 38 },
      { eye: [9, 8.4, 20.5], look: [9, 1.8, -2], fov: 40 },
      p,
    ),
    keys(),
  )
  blurAll(ease((t - sec(46.4)) / 1.4) * 0.9)
  shade(ease((t - sec(46.2)) / 1.4) * 0.58)
  line('OP1 Academy', W / 2, 520, t, sec(46.5), { size: 220, align: 'center', weight: 650 })
  line('The whole instrument, and someone to teach you.', W / 2, 615, t, sec(47), {
    size: 46,
    align: 'center',
    weight: 450,
  })
  line('github.com/joey12725/op1-academy', W / 2, 720, t, sec(47.5), {
    size: 30,
    align: 'center',
    mono: true,
    color: orange,
  })
  line(
    'Open source. Independent project, unaffiliated with teenage engineering. Astra’s replies are scripted for this film.',
    W / 2,
    838,
    t,
    sec(48),
    { size: 23, align: 'center', weight: 450, alpha: 0.72 },
  )
  line(
    'Music: a cover of “Blinding Lights” by The Weeknd, played by the Academy’s own engine. MIDI by Carlo Prato, cprato.com.',
    W / 2,
    872,
    t,
    sec(48),
    { size: 23, align: 'center', weight: 450, alpha: 0.72 },
  )
  shade(ease((t - (length - 1.5)) / 1.3))
  return ease((t - sec(46)) / 1.2)
})

export const frames = Math.ceil(length * fps)
const find = (t: number) => shots.findLast((s) => t >= sec(s.from) - 1e-6)!
async function frame(i: number) {
  const t = i / fps
  const s = find(t)
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, H)
  const bars = await s.draw(t, clamp((t - sec(s.from)) / (sec(Math.min(s.to, 51)) - sec(s.from))), unit(t))
  finish(clamp(bars), /^(ask|hears|Learn|Play it|Make)/.test(s.name) ? 0 : 0.34)
  return s.name
}
const ready = Promise.all([
  document.fonts.load('600 80px "DM Sans Variable"'),
  document.fonts.load('500 30px "IBM Plex Mono"'),
])
Object.assign(window, {
  frames,
  fps,
  shots: shots.map(({ from, to, name }) => ({ from: sec(from), to: Math.min(sec(to), length), name })),
  film: async (i: number, name: string, quality = 0.95) => {
    await ready
    const at = performance.now()
    const shot = await frame(i)
    const blob = await new Promise<Blob>((r) => page.toBlob((b) => r(b!), 'image/jpeg', quality))
    await fetch('/film/save?name=' + name, { method: 'POST', body: blob })
    return { shot, ms: Math.round(performance.now() - at) }
  },
  /** Pose one frame and measure the hands instead of drawing them. */
  check: async (i: number) => {
    await ready
    ;(globalThis as Record<string, unknown>).filmDry = true
    forget()
    const shot = await frame(i)
    return { i, shot, ...measured }
  },
  ready: true,
})
void [ink, sounds, part, picture]
