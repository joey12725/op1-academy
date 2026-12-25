import '@fontsource-variable/dm-sans'
import '@fontsource/ibm-plex-mono/500.css'
import type { Object3D, PerspectiveCamera } from 'three'
import { createModel, type SceneState } from '../src/instrument/model'
import { visual } from '../src/instrument/preferences'
import { drawDisplay } from '../src/instrument/display'
import { blankScreen } from '../src/instrument/exampleScreen'
import { screenMovie, type Movie, type ScreenSpec } from '../src/instrument/movie'
import { movieHands } from '../src/instrument/movieContacts'
import { choreograph } from '../src/instrument/fingering'
import type { Contact } from '../src/instrument/gripPlan'
import type { DisplayState } from '../src/instrument/machine'
import { colorFor, keyIndex, LOW } from '../src/lib/music'
import type { Place } from '../src/instrument/places'
import { film, type Shot as Lens } from './camera'
import { clash, type Clash } from './clip'
import { bar, beat, bpm, kindOf, notes, sounds, type Stem } from './song'

export const W = 1920
export const H = 1080
export const fps = 24
const g = globalThis as Record<string, unknown>
g.filmQuality = Number(new URLSearchParams(location.search).get('quality') ?? 1)

visual({
  opacity: 100,
  numbers: false,
  clearLabels: false,
  notes: false,
  style: 'female',
  skin: '#ca8968',
  shadow: true,
})

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const ease = (v: number) => {
  const x = clamp(v)
  return x * x * (3 - 2 * x)
}
export const out = (v: number) => 1 - (1 - clamp(v)) ** 3
const mix3 = (a: number[], b: number[], t: number) =>
  a.map((v, i) => mix(v, b[i], t)) as [number, number, number]
export const move = (a: Lens, b: Lens, t: number): Lens => ({
  eye: mix3(a.eye, b.eye, t),
  look: mix3(a.look, b.look, t),
  fov: mix(a.fov, b.fov, t),
  roll: mix(a.roll ?? 0, b.roll ?? 0, t),
})

// ---- The instrument, posed from the score or from a screen example -------
export type Actor = {
  state: (t: number) => DisplayState
  contacts: Contact[]
  plan: ReturnType<typeof choreograph>
}
const cache = new Map<string, Actor>()
/** Hands play one stem of the song on the song's own clock. */
export function player(stem: Stem, extra: Contact[] = [], id = ''): Actor {
  const key = stem + id
  if (cache.has(key)) return cache.get(key)!
  const kind = kindOf(stem)
  const score = notes.filter((n) => n.stem === stem)
  const line = score.map((n, i) => {
    const again = score.slice(i + 1).find((k) => k.note === n.note)
    const gate = Math.min(n.length, again ? (again.beat - n.beat) * 0.82 : Infinity)
    return { n, from: n.beat * beat, until: (n.beat + gate) * beat }
  })
  const contacts: Contact[] = [
    ...line
      // One hand plays every part. Two do not fit side by side on these keys.
      // Of the kit, show the kick, snare and hats under thumb, index and little finger.
      .filter(({ n }) => stem !== 'drums' || [53, 55, 61].includes(n.note))
      .map(({ n, from, until }) => ({
        key: 'n' + keyIndex(n.note),
        from,
        until: Math.max(until, from + 0.07),
        hand: 'R' as const,
        finger: stem === 'drums' ? { 53: 1, 55: 2, 61: 5 }[n.note] : undefined,
      })),
    ...extra,
  ]
  const actor: Actor = {
    contacts,
    plan: choreograph(contacts),
    state(t) {
      const held = line.filter((l) => l.from <= t && l.until > t)
      const last = line.findLast((l) => l.from <= t) ?? line[0]
      const m = blankScreen(kind, last.n.note + 12 * last.n.octave, last.n.patch)
      m.keys = new Map(held.map(({ n }) => ['n' + keyIndex(n.note), n.note]))
      m.tempo = m.settings.tempo = bpm
      m.octave = last.n.octave
      return m
    },
  }
  cache.set(key, actor)
  return actor
}
const movies = new Map<string, Movie>()
export function clip(spec: ScreenSpec) {
  const key = JSON.stringify(spec)
  if (!movies.has(key)) movies.set(key, screenMovie(spec))
  return movies.get(key)!
}
/** A screen example from the app, with its own hands, started at `from`. */
export function example(spec: ScreenSpec, from: number, speed = 1): Actor {
  const m = clip(spec)
  const { contacts, plan } = movieHands(m)
  const local = (t: number) => clamp((t - from) * speed, 0, m.duration - 0.001)
  return {
    contacts: contacts.map((c) => ({
      ...c,
      from: from + c.from / speed,
      until: from + c.until / speed,
      turn: c.turn && ((t) => c.turn!(local(t))),
    })),
    plan: { ...plan, at: (t: number) => plan.at(local(t)) },
    state: (t) => m.sample(local(t)).state,
  }
}
export const loopState = (spec: ScreenSpec, t: number) => {
  const m = clip(spec)
  return m.sample(((t % m.duration) + m.duration) % m.duration).state
}

const el = document.createElement('canvas')
const gl = el.getContext('webgl2', { preserveDrawingBuffer: true, antialias: true, alpha: true })!
let woke: (() => void)[] = []
const model = createModel(el, gl, () => {
  woke.forEach((f) => f())
  woke = []
})
model.resize(W, H)
let dim = 1
let place: Place | undefined
type Lights = {
  parent: Object3D
  cam: PerspectiveCamera
  keyLight: { intensity: number }
  fill: { intensity: number }
  ambient: { intensity: number }
  printed: { color: { setScalar: (n: number) => void } }[]
}
let rig: Pick<Lights, 'parent' | 'cam'> | undefined
/** What the last pose looked like to `check-hands.mjs`, without drawing it. */
export let measured: Clash | undefined
g.filmScene = ({ parent, cam, keyLight, fill, ambient, printed }: Lights) => {
  rig = { parent, cam }
  if (place !== 'void') {
    fill.intensity = 0.52
    ambient.intensity = 1.33
    return
  }
  keyLight.intensity = 2.25 * dim
  fill.intensity = 0.52 * dim
  ambient.intensity = 1.33 * dim ** 1.3
  for (const p of printed) p.color.setScalar(dim)
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
let handsReady = false
export type Take = {
  place: Place
  lens: Lens
  actor: Actor
  hands?: boolean
  dim?: number
  screen?: (t: number) => DisplayState
  glow?: string
  lit?: string[]
}
export const forget = () => (measured = undefined)
export async function shoot(take: Take, t: number) {
  const { actor, hands = true } = take
  dim = take.dim ?? 1
  if (place !== take.place) {
    place = take.place
    el.dataset.place = place
    model.resize(W, H)
  }
  film.shot = take.lens
  const pose: SceneState = {
    preview: (take.screen ?? actor.state)(t),
    fixedFrame: true,
    screenTime: t * 1000,
    gestures: hands ? actor.plan.at(t) : [],
    lit: take.lit ?? [],
    pressed: new Set(),
    marks: new Map(),
    angles: [0.4, -0.5, 0.2, 0.7, 0],
    pitch: 0.3,
    yaw: 0,
    zoom: 1,
  }
  for (const c of actor.contacts) {
    if (c.turn) {
      const i = Number(c.key[1])
      if (t >= c.from && i < 4) pose.angles![i] += c.turn(clamp(t, c.from, c.until)) * 1.6
    } else if (t >= c.from && t < c.until) pose.pressed.add(c.key)
  }
  for (const key of pose.pressed)
    if (/^n\d+$/.test(key)) {
      const i = Number(key.slice(1))
      pose.marks.set(i, {
        label: '',
        color: take.glow ?? colorFor(LOW + i, pose.preview!.kind),
        active: true,
      })
    }
  const draw = () => model.update(pose, t * 1000 + 1, 1 / fps)
  draw()
  // Wait for the first load of the rigs and for every change of room.
  if (hands && pose.gestures.length && !handsReady) {
    await pause(1500)
    handsReady = true
    draw()
  }
  if (g.filmDry) {
    measured = rig && clash(rig.parent, rig.cam)
    return el
  }
  for (let i = 0; i < 400 && place !== 'void' && el.dataset.room !== place; i++) {
    await pause(25)
    draw()
    if (el.dataset.room === place) draw()
  }
  return el
}

// ---- Two-dimensional layer ----------------------------------------------
export const page = document.createElement('canvas')
page.width = W
page.height = H
export const c = page.getContext('2d')!
document.body.append(page)
const small = document.createElement('canvas')
small.width = W / 8
small.height = H / 8
const s = small.getContext('2d')!
const soft = document.createElement('canvas')
soft.width = W
soft.height = H
const q = soft.getContext('2d')!

export function backdrop(a = '#0b0a12', b = '#1b1230') {
  const f = c.createRadialGradient(W / 2, H * 0.62, 80, W / 2, H * 0.55, W * 0.7)
  f.addColorStop(0, b)
  f.addColorStop(1, a)
  c.fillStyle = f
  c.fillRect(0, 0, W, H)
}
/** Keep one horizontal band sharp, as a long lens would. */
export function focus(center: number, band: number, strength = 1) {
  s.imageSmoothingQuality = 'high'
  s.filter = 'blur(1.2px)'
  s.drawImage(page, 0, 0, small.width, small.height)
  s.filter = 'none'
  q.globalCompositeOperation = 'copy'
  q.imageSmoothingQuality = 'high'
  q.drawImage(small, 0, 0, W, H)
  q.globalCompositeOperation = 'destination-in'
  const f = q.createLinearGradient(0, 0, 0, H)
  const stop = (y: number, a: number) => f.addColorStop(clamp(y), 'rgba(0,0,0,' + a + ')')
  stop(center - band * 2.1, strength)
  stop(center - band, 0)
  stop(center + band, 0)
  stop(center + band * 2.1, strength)
  q.fillStyle = f
  q.fillRect(0, 0, W, H)
  c.drawImage(soft, 0, 0)
}
export function blurAll(amount: number) {
  s.filter = 'blur(2px)'
  s.drawImage(page, 0, 0, small.width, small.height)
  s.filter = 'none'
  c.save()
  c.globalAlpha = amount
  c.imageSmoothingQuality = 'high'
  c.drawImage(small, 0, 0, W, H)
  c.restore()
}
export function shade(alpha: number, color = '6,5,12') {
  c.fillStyle = 'rgba(' + color + ',' + alpha + ')'
  c.fillRect(0, 0, W, H)
}
export function side(from: number, to: number, alpha: number) {
  const f = c.createLinearGradient(from * W, 0, to * W, 0)
  f.addColorStop(0, 'rgba(6,5,12,' + alpha + ')')
  f.addColorStop(1, 'rgba(6,5,12,0)')
  c.fillStyle = f
  c.fillRect(0, 0, W, H)
}
export function floor(alpha = 0.7) {
  const f = c.createLinearGradient(0, H * 0.5, 0, H)
  f.addColorStop(0, 'rgba(6,5,12,0)')
  f.addColorStop(1, 'rgba(6,5,12,' + alpha + ')')
  c.fillStyle = f
  c.fillRect(0, 0, W, H)
}
/** Highlights bleed a little, corners fall off, bars close for the story. */
export function finish(bars: number, bloom = 0.34) {
  s.globalCompositeOperation = 'copy'
  s.filter = 'brightness(0.92) contrast(1.9) blur(3px)'
  s.drawImage(page, 0, 0, small.width, small.height)
  s.filter = 'none'
  s.globalCompositeOperation = 'source-over'
  // White app panels keep their true color, without bloom or a vignette.
  if (bloom) {
    c.save()
    c.globalCompositeOperation = 'screen'
    c.globalAlpha = bloom
    c.imageSmoothingQuality = 'high'
    c.drawImage(small, 0, 0, W, H)
    c.restore()
    const f = c.createRadialGradient(W / 2, H / 2, H * 0.46, W / 2, H / 2, W * 0.64)
    f.addColorStop(0, 'rgba(0,0,0,0)')
    f.addColorStop(1, 'rgba(0,0,0,0.5)')
    c.fillStyle = f
    c.fillRect(0, 0, W, H)
  }
  const h = Math.round(((H - W / 2.39) / 2) * bars)
  c.fillStyle = '#000'
  c.fillRect(0, 0, W, h)
  c.fillRect(0, H - h, W, h)
}

export const ink = '#f7f5f0'
export const orange = '#ff6a2b'
type Type = {
  size?: number
  color?: string
  align?: CanvasTextAlign
  weight?: number
  alpha?: number
  mono?: boolean
  shadow?: boolean
}
export function type(text: string, x: number, y: number, o: Type = {}) {
  const { size = 96, color = ink, align = 'left', weight = 600, alpha = 1, mono, shadow = true } = o
  if (alpha <= 0) return
  c.save()
  c.globalAlpha = clamp(alpha)
  c.font = mono ? '500 ' + size + 'px "IBM Plex Mono"' : weight + ' ' + size + 'px "DM Sans Variable"'
  c.letterSpacing = mono ? '0px' : -size * 0.034 + 'px'
  c.textAlign = align
  c.fillStyle = color
  if (shadow) {
    c.shadowColor = 'rgba(0,0,0,0.5)'
    c.shadowBlur = size * 0.4
  }
  c.fillText(text, x, y)
  c.restore()
}
/** A line lands on a beat and stays until the cut. */
export function line(text: string, x: number, y: number, t: number, at: number, o: Type = {}) {
  const p = out((t - at) / 0.32)
  if (t < at) return
  type(text, x, y + (1 - p) * (o.size ?? 96) * 0.22, { ...o, alpha: p * (o.alpha ?? 1) })
}
export function oled(
  x: number,
  y: number,
  w: number,
  state: DisplayState,
  t: number,
  o: { alpha?: number; r?: number } = {},
) {
  const key = Math.round(w)
  let el = screens.get(key)
  if (!el) {
    el = document.createElement('canvas')
    el.width = Math.min(1920, key)
    el.height = el.width / 2
    screens.set(key, el)
  }
  drawDisplay(el.getContext('2d')!, t * 1000, state)
  c.save()
  c.globalAlpha = o.alpha ?? 1
  c.beginPath()
  c.roundRect(x, y, w, w / 2, o.r ?? w * 0.02)
  c.clip()
  c.imageSmoothingQuality = 'high'
  c.drawImage(el, x, y, w, w / 2)
  c.restore()
}
const screens = new Map<number, HTMLCanvasElement>()
const pictures = new Map<string, Promise<ImageBitmap>>()
export function picture(name: string) {
  if (!pictures.has(name))
    pictures.set(
      name,
      fetch('/film/read?name=' + name)
        .then((r) => r.blob())
        .then((b) => createImageBitmap(b)),
    )
  return pictures.get(name)!
}
/** A piece of the real app, floated in front of the scene. */
export async function card(
  name: string,
  x: number,
  y: number,
  w: number,
  o: { alpha?: number; turn?: number; r?: number } = {},
) {
  const img = await picture(name)
  const h = (w * img.height) / img.width
  c.save()
  c.globalAlpha = clamp(o.alpha ?? 1)
  c.translate(x + w / 2, y + h / 2)
  c.rotate(o.turn ?? 0)
  c.shadowColor = 'rgba(0,0,0,0.55)'
  c.shadowBlur = 70
  c.shadowOffsetY = 26
  c.fillStyle = '#fff'
  c.beginPath()
  c.roundRect(-w / 2, -h / 2, w, h, o.r ?? 26)
  c.fill()
  c.shadowColor = 'transparent'
  c.clip()
  c.imageSmoothingQuality = 'high'
  c.drawImage(img, -w / 2, -h / 2, w, h)
  c.restore()
  return h
}
export { bar, beat, sounds }
