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
import { course, projects } from '../src/course/course'
import { bpm, chord, length, notes, steps } from './song'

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
const sec = (b: number) => b * bar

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
shot(0, 3, 'one note', async (t, p) => {
  const a: Lens = { eye: [7.4, 2.5, -2.6], look: [11.9, 0.5, 4.2], fov: 32 }
  const b: Lens = { eye: [8.6, 2.1, -2.1], look: [11.9, 0.5, 4.2], fov: 30 }
  await scene(t, 'void', move(a, b, p), keys(), { dim: 0.36, blur: [0.54, 0.24] })
  side(0, 0.7, 0.8)
  shade(1 - out(t / 0.5))
  line('It starts', 150, 520, t, sec(1.25), { size: 112 })
  line('with one note.', 150, 640, t, sec(1.5), { size: 112 })
  return 1
})
shot(3, 6, 'the panel', async (t, p) => {
  const a: Lens = { eye: [3.6, 2.3, 5.6], look: [6.4, 0, 1], fov: 34 }
  const b: Lens = { eye: [6.6, 2.7, 5.5], look: [7.2, 0, 1], fov: 34 }
  await scene(t, 'void', move(a, b, ease(p)), keys(), {
    dim: mix(0.36, 0.55, p),
    hands: false,
    blur: [0.5, 0.22],
  })
  floor(0.8)
  line('You don’t have to know any others yet.', W / 2, 850, t, sec(3.75), { size: 76, align: 'center' })
  return 1
})
// 6 ── The reveal ----------------------------------------------------------
const arp: ScreenSpec = {
  screen: 'Arpeggio',
  bpm,
  hold: true,
  rate: 2,
  hits: chord.map((note) => ({ step: 1, note })),
} as ScreenSpec
shot(6, 9, 'reveal', async (t, p) => {
  const a: Lens = { ...panel, eye: [6.1, 3.7, 3.6] }
  await scene(t, 'desk', move(a, wide, ease(p) ** 1.2), keys(), {
    hands: false,
    screen: (t) => loopState(arp, t),
  })
  floor(0.5)
  return 1
})
shot(9, 12, 'every', async (t, p) => {
  const from: Lens = { eye: [-1.5, 4.2, 10], look: [8, 0, 2.2], fov: 36 }
  const to: Lens = { eye: [18, 4.6, 10], look: [10, 0, 2.2], fov: 36 }
  await scene(t, 'desk', move(from, to, p), keys(), { hands: false, screen: (t) => loopState(arp, t) })
  shade(0.5)
  const words = ['Every key.', 'Every knob.', 'Every screen.', 'Here to teach you.']
  const i = Math.min(3, Math.floor(((t + 1e-6) / bar - 9) / 0.625))
  line(words[i], W / 2, 585, t, sec(9 + i * 0.625), { size: 168, align: 'center' })
  if (t > sec(12) - beat * 0.5) shade(1)
  return 1
})
// 12 ── First drop: one performance, six places ------------------------------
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
  shot(12 + i, 13 + i, place, async (t, p) => {
    await scene(t, place, move(a, b, p), lead())
    floor(0.45)
    caption(label, t, sec(12 + i) + 0.08)
    if (i === 0) shade(0.9 * (1 - out((t - sec(12)) / 0.18)), '255,240,220')
    return i === 0 ? 1 - out((t - sec(12)) / 0.4) : 0
  }),
)
shot(18, 19, 'close hands', async (t, p) => {
  await scene(t, 'garden', move(overKeys, { ...overKeys, eye: [2.6, 5, 9.6] }, p), lead(), {
    blur: [0.52, 0.26],
  })
  return 0
})
shot(19, 21, 'title', async (t, p) => {
  await scene(t, 'flight', move(high, { ...high, eye: [9, 15.4, 10.4] }, p), lead())
  shade(0.46)
  line('OP1 Academy', W / 2, 600, t, sec(19), { size: 250, align: 'center', weight: 650 })
  line('A music teacher for the OP-1.', W / 2, 712, t, sec(20), { size: 68, align: 'center', weight: 500 })
  return 0
})
// Real pages of the app, filmed by capture-ui.mjs -----------------------------
type Film = { file: string; beat?: number }
const films = new Map<string, Promise<Film[]>>()
const ui = (name: string) => {
  if (!films.has(name))
    films.set(
      name,
      fetch('/film/read?name=ui/' + name + '.json').then((r) => r.json()),
    )
  return films.get(name)!
}
/** The frame of a practice run whose playhead stands at this beat. */
const practice = async (name: string, beat: number) => {
  const list = await ui(name)
  const near = list.findLast((f) => f.beat! <= beat) ?? list[0]
  return 'ui/' + (beat <= 0 ? name + '-page.jpg' : near.file)
}
const room = (color: string) => backdrop('#0a0810', color)
const warm = '#ffa878'
const headline = (rows: string[], t: number, at: number, sub?: string, x = 110, size = 104) => {
  const y = 560 - ((rows.length - 1) * size * 1.12) / 2
  rows.forEach((r, i) => line(r, x, y + i * size * 1.12, t, sec(at + i * 0.25), { size }))
  if (sub)
    line(sub, x + 5, y + rows.length * size * 1.12 - size * 0.34, t, sec(at + rows.length * 0.25 + 0.25), {
      size: 38,
      weight: 550,
      color: warm,
    })
}
/** Part of an app page, given in the page's own pixels. */
async function detail(
  name: string,
  [sx, sy, sw, sh]: number[],
  x: number,
  y: number,
  w: number,
  alpha = 1,
  css = 1600,
) {
  const img = await picture(name)
  const k = img.width / css,
    h = (w * sh) / sw
  c.save()
  c.globalAlpha = clamp(alpha)
  c.shadowColor = 'rgba(0,0,0,.55)'
  c.shadowBlur = 70
  c.shadowOffsetY = 26
  c.fillStyle = '#fff'
  c.beginPath()
  c.roundRect(x, y, w, h, 24)
  c.fill()
  c.shadowColor = 'transparent'
  c.clip()
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, sx * k, sy * k, sw * k, sh * k, x, y, w, h)
  c.restore()
}
// 21 ── Lesson one --------------------------------------------------------------
shot(21, 23.5, 'Learn first lesson', async (t, p) => {
  room('#3a1c14')
  const b = t / beat - 84
  const rise = (1 - out(b / 1.5)) * 70
  await detail(
    await practice('groove', b - 2),
    [68, 88, 1044, 800],
    mix(792, 776, p),
    118 + rise,
    1100,
    out(b),
  )
  headline(['New to music?', 'Start with', 'two sounds.'], t, 21, undefined, 90, 88)
  return 0
})
shot(23.5, 26, 'Learn course', async (t, p) => {
  room('#14283c')
  // Read down the course page.
  const top = mix(110, 900, ease(p * 1.15 - 0.2))
  await detail('ui/course-tall.jpg', [180, top, 1240, 980], 760, 60, 1215)
  headline(['54 built-in', 'lessons.'], t, 23.5, 'First beat to finished track', 90, 112)
  return 0
})
// 26 ── Six projects, each one adding its part to the song ----------------------
let titles: (() => void) | undefined
const chapter = (i: number, t: number, at: number) => {
  // Over the vignette, so the colors of the six projects stay true.
  titles = () => chapterCard(i, t, at)
}
const chapterCard = (i: number, t: number, at: number) => {
  const p = out((t - sec(at)) / 0.25)
  const { name, color } = projects[i]
  const y = H - 150
  c.save()
  c.globalAlpha = p
  c.fillStyle = color
  c.beginPath()
  c.roundRect(110, y - 58 + (1 - p) * 20, 104, 104, 24)
  c.fill()
  c.restore()
  type(String(i + 1), 162, y + 17 + (1 - p) * 20, {
    size: 66,
    align: 'center',
    color: '#15131c',
    alpha: p,
    shadow: false,
    weight: 700,
  })
  type(name, 246, y + 20 + (1 - p) * 20, { size: 84, alpha: p })
}
// The beat -------------------------------------------------------------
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
shot(26, 28, 'kick', async (t, p) => {
  const go = (t: number) => loopState(kit([kick]), t - sec(26))
  await scene(t, 'desk', move(drumLens, { ...drumLens, eye: [0.2, 5, 10] }, p), player('drums'), {
    screen: go,
  })
  floor(0.8)
  chapter(0, t, 26)
  return 0
})
const grid = (from: number, rows: number[][], word: string) =>
  shot(from, from + 1, word, async (t, p) => {
    c.fillStyle = '#060609'
    c.fillRect(0, 0, W, H)
    const w = mix(1800, 1920, p)
    oled((W - w) / 2, (H - w / 2) / 2, w, loopState(kit(rows), t - sec(from)), t, { r: 0 })
    floor(0.8)
    chapter(0, t, 0)
    return 0
  })
grid(28, [kick, snare], 'snare')
shot(29, 30, 'hats', async (t, p) => {
  const go = (t: number) => loopState(kit([kick, snare, hats]), t - sec(29))
  const a: Lens = { eye: [3.4, 11.6, 6.6], look: [6.2, 0, 2.9], fov: 36 }
  await scene(t, 'desk', move(a, { ...a, eye: [4.6, 11.2, 6.8] }, p), player('drums'), { screen: go })
  floor(0.8)
  chapter(0, t, 0)
  return 0
})
// One second of tape becomes a kit.
shot(30, 32, 'samples', async (t, p) => {
  c.fillStyle = '#060609'
  c.fillRect(0, 0, W, H)
  const w = mix(1720, 1840, p)
  const spec = { screen: t < sec(31) ? 'Drum' : 'Sampler', bpm } as ScreenSpec
  oled((W - w) / 2, (H - w / 2) / 2 - 20, w, loopState(spec, t - sec(30) + 0.5), t, { r: 0 })
  floor(0.85)
  chapter(1, t, 30)
  return 0
})
// The bass opens as the blue encoder turns -----------------------------
const turning = () =>
  player(
    'bass',
    [
      {
        key: 'k0',
        from: sec(32) + 0.05,
        until: sec(35),
        hand: 'R',
        turn: (t) => ((t - sec(32)) / sec(3)) * 2.6,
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
      sec(32),
      base.duration / sec(3.4),
    )
    return actor.plan
  })())
shot(32, 35, 'blue', async (t, p) => {
  const a: Lens = { eye: [1.6, 6.4, 3.4], look: [7.4, 0.1, 1.1], fov: 36 }
  const b: Lens = { eye: [2.8, 5.8, 3.2], look: [7.4, 0.1, 1.1], fov: 34 }
  await scene(t, 'records', move(a, b, ease(p)), onlyDial(), { screen: bassScreen })
  floor(0.85)
  chapter(2, t, 32)
  return 0
})
const tapeLens: Lens = { eye: [2.4, 4.2, 7], look: [5.6, 0, 1.5], fov: 38 }
// The hook, the drop and a whole track.
shot(35, 37, 'hook', async (t, p) => {
  const a: Lens = { eye: [1.8, 5.6, 10.4], look: [7, 0, 3.2], fov: 35 }
  await scene(t, 'garden', move(a, { ...a, eye: [3.4, 5, 10] }, p), keys())
  floor(0.85)
  chapter(3, t, 35)
  return 0
})
shot(37, 38, 'drop', async (t, p) => {
  const a: Lens = { eye: [9, 10, 16], look: [9, 0.4, 1], fov: 38 }
  await scene(t, 'flight', move(a, { ...a, eye: [9, 5.4, 9.4], fov: 32 }, p * p), lead(), { hands: false })
  floor(0.85)
  chapter(4, t, 37)
  if (t > sec(38) - beat * 0.5) shade(1)
  return ease(p * 2)
})
shot(38, 40, 'track', async (t, p) => {
  const spec = { screen: 'Tape', mode: 'overdub', track: 2, bars: 2, bpm } as ScreenSpec
  await scene(
    t,
    'records',
    move(tapeLens, { ...tapeLens, eye: [3.4, 3.9, 6.5] }, p),
    example(spec, sec(38) - 0.4),
  )
  floor(0.85)
  shade(0.9 * (1 - out((t - sec(38)) / 0.18)), '255,240,220')
  chapter(5, t, 38)
  return 0
})
// 40 ── Any song ------------------------------------------------------------------
// Close-ups of the lesson builder, which is 790 pixels wide.
const dialog = (name: string, [y, h]: [number, number], t: number, at: number, p: number) => {
  const w = 1010
  const high = (w * h) / 790
  return detail(
    'ui/' + name + '.jpg',
    [0, y, 790, h],
    850 - 10 * p,
    (H - high) / 2 + (1 - out((t - at) / 0.3)) * 40,
    w,
    out((t - at) / 0.15),
    790,
  )
}
shot(40, 44, 'ask song', async (t, p) => {
  room('#2c1a40')
  const b = t / bar - 40
  const typed = (await ui('song')).length
  if (b < 1.75) {
    const i = Math.min(typed - 1, Math.floor(ease((b - 0.25) / 1.15) * typed))
    const name = 'ui/song-type-' + String(Math.max(0, i)).padStart(3, '0') + '.jpg'
    await detail(name, [0, 383, 388, 400], 940, 100 + (1 - out(b / 0.25)) * 50, 860, out(b / 0.2), 388)
  } else {
    if (b < 2.75) await dialog('song-found', [285, 445], t, sec(41.75), p)
    else await dialog('song-part', [225, 510], t, sec(42.75), p)
  }
  headline(['Bring a song', 'you love.'], t, 40.25, 'It finds the parts, bar by bar', 110, 116)
  return 0
})
shot(44, 47, 'ask video', async (t, p) => {
  room('#401a1a')
  if (t < sec(45)) await dialog('video-link', [150, 420], t, sec(44), p)
  else if (t < sec(46)) await dialog('video-clip', [400, 445], t, sec(45), p)
  else await dialog('video-notes', [120, 420], t, sec(46), p)
  headline(['Or bring', 'a YouTube', 'video.'], t, 44, 'Pick a moment. Astra listens to it.', 110, 116)
  return 0
})
shot(47, 50, 'Learn the song', async (t, p) => {
  room('#14283c')
  const b = t / bar - 47
  if (b < 1.25) await dialog('song-lesson', [60, 480], t, sec(47), p)
  else
    await detail(
      'ui/play-page.jpg',
      [68, 88, 1044, 960],
      mix(800, 790, p),
      55 + (1 - out((b - 1.25) / 0.25)) * 40,
      1050,
      out((b - 1.25) / 0.15),
    )
  headline(['It becomes', 'your lesson.'], t, 47, 'On your OP-1, at your speed', 110, 104)
  return 0
})
// 50 ── Astra knows the instrument, and shows it -----------------------------------
shot(50, 54, 'ask how', async (t, p) => {
  await scene(
    t,
    'desk',
    move({ ...low, eye: [0.6, 5.4, 12.6] }, { ...low, eye: [2.6, 5.4, 12.8] }, p),
    keys(),
    { hands: false },
  )
  blurAll(0.92)
  shade(0.46)
  const b = t / bar - 50
  const list = await ui('how')
  const typed = list.filter((f) => (f as { tag?: string }).tag === 'type').length
  let i = Math.round(clamp((b - 0.2) / 0.9) * typed)
  if (b > 1.25) i = typed + 1
  if (b > 1.5) i = typed + 2 + Math.round((list.length - typed - 3) * ease((b - 2.35) / 0.7))
  const w = 520
  await card('ui/' + list[Math.min(i, list.length - 1)].file, 1240, 16 - 6 * p, w, { alpha: out(b / 0.2) })
  headline(['Astra knows', 'the OP-1', 'inside out.'], t, 50.25, 'Built on GPT-6.3 Astra', 130, 112)
  return 0
})
const swell = { screen: 'Envelope', turn: 'blue', bpm } as ScreenSpec
shot(54, 56, 'shows', async (t, p) => {
  const a: Lens = { eye: [1.6, 6.4, 3.4], look: [7.4, 0.1, 1.1], fov: 36 }
  const b: Lens = { eye: [2.8, 5.8, 3.2], look: [7.4, 0.1, 1.1], fov: 34 }
  await scene(t, 'desk', move(a, b, ease(p)), example(swell, sec(54) - 0.3))
  floor(0.85)
  line('Then it shows you how.', 110, H - 120, t, sec(54.25), { size: 104 })
  return 0
})
const record = () =>
  example({ screen: 'Tape', mode: 'record', track: 3, bars: 1, bpm } as ScreenSpec, sec(56) - 0.3)
shot(56, 58, 'shows tape', async (t, p) => {
  const a: Lens = { eye: [4.4, 13, 7.4], look: [6.9, 0, 2.7], fov: 36 }
  await scene(t, 'cafe', move(a, { ...a, eye: [5, 12.2, 7] }, p), record())
  side(1, 0.4, 0.9)
  side(1, 0.5, 0.75)
  line('Every button.', 1790, 500, t, sec(56), { size: 104, align: 'right' })
  line('Every turn.', 1790, 616, t, sec(56.5), { size: 104, align: 'right' })
  line('On the instrument, not in a manual', 1786, 690, t, sec(57), {
    size: 38,
    weight: 550,
    color: warm,
    align: 'right',
  })
  return 0
})
// 58 ── Now you play ---------------------------------------------------------
shot(58, 60, 'play it back', async (t, p) => {
  const a: Lens = { eye: [0.6, 6.4, 14.2], look: [5.6, 0.5, 1.4], fov: 36 }
  await scene(t, 'cabin', move(a, { ...a, eye: [2.4, 6, 13.6] }, ease(p)), keys())
  side(0, 0.62, 0.72)
  line('Now you play.', 130, 330, t, sec(58.25), { size: 116 })
  line('On your own OP-1.', 130, 450, t, sec(59), { size: 116 })
  return ease(p * 3)
})
shot(60, 62, 'Play midi', async (t, p) => {
  room('#123a30')
  const b = t / beat - 240
  await detail(await practice('play', b + 0.02), [68, 300, 1044, 780], mix(792, 776, p), 130, 1100, out(b))
  headline(['It reads', 'every key', 'you press.'], t, 60, 'Straight from your OP-1, over MIDI', 90, 104)
  return 0
})
let wave: Float32Array | undefined
async function peaks() {
  if (wave) return wave
  const data = new Float32Array(await (await fetch('/film/read?name=keys.f32')).arrayBuffer())
  wave = new Float32Array(220)
  const from = Math.floor(sec(58) * 48000),
    n = Math.floor((7.5 * 48000) / wave.length)
  for (let i = 0; i < wave.length; i++)
    for (let j = 0; j < n; j++) wave[i] = Math.max(wave[i], Math.abs(data[2 * (from + i * n + j)]))
  const top = Math.max(...wave)
  return (wave = wave.map((v) => v / top))
}
shot(62, 64, 'hears', async (t, p) => {
  const b = t / bar - 62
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
  line('It hears the sound itself,', 130, 440, t, sec(62), { size: 84 })
  line('not a list of notes.', 130, 535, t, sec(62.25), { size: 84 })
  line('GPT-6.3 Astra, listening to raw audio', 134, 610, t, sec(62.75), {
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
const hands: Lens = { eye: [5.2, 12.8, 6.6], look: [5.3, 0, 4.1], fov: 38 }
const camera = (t: number, p: number) =>
  scene(t, 'cafe', move(hands, { ...hands, eye: [5.2, 11.8, 6.4] }, p), keys())
shot(64, 66, 'sees', async (t, p) => {
  await camera(t, p)
  side(0, 0.75, 0.95)
  side(0, 0.6, 0.6)
  // The framing guide of a camera clip.
  c.strokeStyle = 'rgba(255,255,255,.8)'
  c.lineWidth = 4
  const [x, y, w, h] = [880, 190, 860, 690],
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
  if ((t * 1.4) % 1 < 0.6) {
    c.fillStyle = '#ff4a3a'
    c.beginPath()
    c.arc(x + 44, y + 44, 11, 0, 7)
    c.fill()
  }
  type('0:' + (4 + t - sec(64)).toFixed(1).padStart(4, '0'), x + 68, y + 54, { size: 30, mono: true })
  headline(['It watches', 'your hands.'], t, 64, 'Through your camera, while you play', 110, 112)
  return 0
})
shot(66, 68, 'ask camera', async (t, p) => {
  await camera(t, 1)
  blurAll(0.94)
  shade(0.5)
  const b = t / bar - 66
  const list = await ui('camera')
  const i =
    b < 0.3 ? 1 : Math.min(list.length - 1, 3 + Math.round((list.length - 4) * ease((b - 1.2) / 0.5)))
  await card('ui/' + list[i].file, 1240, 16 - 6 * p, 520, { alpha: out(b / 0.2) })
  headline(['Then it tells you', 'the one thing', 'to fix.'], t, 66, undefined, 130, 104)
  return 0
})
// 68 ── The instrument behind the lessons -------------------------------------------
const six = ['Endless', 'Pattern', 'Tombola', 'Finger', 'Sketch', 'Arpeggio']
shot(68, 69.5, 'sequencers', async (t) => {
  backdrop('#050508', '#17122a')
  const w = 590,
    gap = 24,
    x = (W - 3 * w - 2 * gap) / 2
  const y0 = 196
  six.forEach((screen, i) => {
    const at = sec(68) + (i * beat) / 3
    if (t < at) return
    const spec = (
      screen === 'Pattern' ? kit([kick, snare, hats]) : screen === 'Arpeggio' ? arp : { screen, bpm }
    ) as ScreenSpec
    oled(
      x + (i % 3) * (w + gap),
      y0 + Math.floor(i / 3) * (w / 2 + gap),
      w,
      loopState(spec, t - sec(65)),
      t,
      { r: 18, alpha: out((t - at) / 0.15) },
    )
  })
  line('A whole OP-1 to learn on.', W / 2, 960, t, sec(68), { size: 92, align: 'center' })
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
shot(69.5, 71, 'engine wall', async (t, p) => {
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
      loopState({ screen, bpm } as ScreenSpec, t - sec(68.7)),
      t,
      { r: 12 },
    )
  })
  line('Eleven synth engines. Two drum machines.', W / 2, 890, t, sec(69.5), { size: 78, align: 'center' })
  line('Synthesized live, in the browser.', W / 2, 965, t, sec(70), {
    size: 42,
    align: 'center',
    weight: 450,
    alpha: 0.8,
  })
  return 0
})
const fx = ['Delay', 'Grid', 'Spring', 'CWO', 'Drum', 'Radio', 'Crank', 'Tape']
shot(71, 72, 'effects', async (t) => {
  c.fillStyle = '#060609'
  c.fillRect(0, 0, W, H)
  const i = Math.min(7, Math.floor((t - sec(71)) / (beat / 2)))
  oled(0, 60, W, loopState({ screen: fx[i], bpm } as ScreenSpec, t - sec(71) + 0.6), t, { r: 0 })
  return 0
})
// Every lesson in the course by name, from the first to the last.
const path = [...course].sort((a, b) => a.project - b.project || a.order - b.order)
shot(72, 74, 'lessons', async (t, p) => {
  const x = p ** 1.5 * (path.length - 1)
  const at = Math.min(path.length - 1, Math.round(x))
  backdrop('#07060b', '#1c1626')
  for (let i = Math.max(0, at - 5); i <= Math.min(path.length - 1, at + 5); i++) {
    const d = i - x,
      near = clamp(1 - Math.abs(d) / 4.6)
    const y = 575 + d * 118
    type(String(i + 1), 330, y, {
      size: 44,
      align: 'right',
      mono: true,
      color: projects[path[i].project].color,
      alpha: near ** 2,
      shadow: false,
    })
    type(path[i].title, 390, y + 8, {
      size: 96,
      alpha: i === at ? 1 : near ** 2 * 0.34,
      color: i === at ? projects[path[i].project].color : ink,
      shadow: false,
    })
  }
  return 0
})
// Pull out until every screen in the app is moving at once.
shot(74, 76, 'wall', async (t, p) => {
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
    oled(0, 0, 232, loopState({ ...spec, bpm }, t - sec(71)), t, { r: 5 })
    c.restore()
  })
  if (t > sec(76) - beat * 0.75) shade(1)
  return 0
})
// 76 ── Home ------------------------------------------------------------------------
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
  shot(76 + i * 0.8, 76.8 + i * 0.8, 'final ' + place, async (t, p) => {
    await scene(t, place, move(a, b, p), player(who))
    if (i === 0) shade(0.9 * (1 - out((t - sec(76)) / 0.18)), '255,240,220')
    return 0
  }),
)
const pages: [string, string, string][] = [
  ['ui/course.jpg', 'Learn it.', 'A course, or any song you love'],
  ['ui/play-page.jpg', 'Play it.', 'Your OP-1 over USB, or the one on screen'],
  ['ui/jam-arrange.jpg', 'Make it yours.', 'Arrange, record and finish'],
]
pages.forEach(([name, word, sub], i) =>
  shot(80 + (i * 2) / 3, 80 + ((i + 1) * 2) / 3, word, async (t, p) => {
    backdrop('#0a0810', ['#3a1c14', '#14283c', '#2c1a40'][i])
    await card(name, mix(900, 870, p), 170, 1300, { turn: -0.018, r: 18 })
    const at = sec(80 + (i * 2) / 3)
    line(word, 110, 560, t, at, { size: 106 })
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
  shot(82 + i * 0.25, 82.25 + i * 0.25, 'rush ' + place, async (t) => {
    await scene(t, place, lens, lead())
    return 0
  }),
)
shot(83, 84, 'last phrase', async (t, p) => {
  const a: Lens = { eye: [2.2, 5.6, 11], look: [7, 0, 3], fov: 36 }
  await scene(t, 'desk', move(a, wide, ease(p)), lead())
  return 0
})
// 84 ── Leave it ringing ---------------------------------------------------------------
shot(84, 999, 'end', async (t) => {
  const p = clamp((t - sec(84)) / (length - sec(84)))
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
  blurAll(ease((t - sec(86)) / 1.4) * 0.9)
  shade(ease((t - sec(85.7)) / 1.4) * 0.58)
  line('OP1 Academy', W / 2, 520, t, sec(86.25), { size: 220, align: 'center', weight: 650 })
  line('From your first note to your first track.', W / 2, 615, t, sec(87), {
    size: 46,
    align: 'center',
    weight: 450,
  })
  line('github.com/joey12725/op1-academy', W / 2, 720, t, sec(87.75), {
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
    sec(88.25),
    { size: 23, align: 'center', weight: 450, alpha: 0.72 },
  )
  line(
    'Music: a cover of “Blinding Lights” by The Weeknd, played by the Academy’s own engine. MIDI by Carlo Prato, cprato.com.',
    W / 2,
    872,
    t,
    sec(88.25),
    { size: 23, align: 'center', weight: 450, alpha: 0.72 },
  )
  shade(ease((t - (length - 1.5)) / 1.3))
  return ease((t - sec(84)) / 1.2)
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
  titles = undefined
  const bars = await s.draw(
    t,
    clamp((t - sec(s.from)) / (Math.min(sec(s.to), length) - sec(s.from))),
    t / bar,
  )
  finish(clamp(bars), /^(ask|hears|Learn|Play|Make)/.test(s.name) ? 0 : 0.34)
  titles?.()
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
  /** The camera feed for capture-ui.mjs: the 'sees' shot without its titles. */
  plate: async (i: number, name: string) => {
    await camera(sec(64) + i / 12, 0.5)
    const el = document.createElement('canvas')
    el.width = 1280
    el.height = 720
    el.getContext('2d')!.drawImage(page, 0, 0, 1280, 720)
    const blob = await new Promise<Blob>((r) => el.toBlob((b) => r(b!), 'image/jpeg', 0.92))
    await fetch('/film/save?name=' + name, { method: 'POST', body: blob })
  },
  ready: true,
})
void [ink, sounds]
