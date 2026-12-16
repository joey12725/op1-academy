import { byId } from './layout'
import { maxMoveSeconds } from './displayProtocol.mjs'
import { colorFor, LOW } from '../lib/music'
import { currentNames } from './noteNames'
import type { SceneState } from './model'
import { moveHands, recordedAngle } from './moveHands'
import { dialIndex } from './gripPlan'
import { machine, type MachineAction } from './machine'
import { drawDisplay } from './display'
import { screenSettings } from './screenSettings'
import { ScreenRecorder, type ScreenStill, type ScreenFilm, filmFrame } from './screenFilm'

export type Movement = {
  down: string[]
  glow: string[]
  dial?: string
  direction?: number
  angles: number[]
  octave: number
  voice: 'drum' | 'synth'
  lineIn: boolean
  page: string
}
export type MoveMark = { at: number; caption: string; frame: string }
const names: Record<string, string> = {
  synth: 'Synth',
  drum: 'Drum',
  tape: 'Tape',
  mixer: 'Mixer',
  shift: 'Shift',
  album: 'Album',
  tempo: 'Tempo',
  seq: 'Seq',
  mic: 'Mic',
  k0: 'Blue',
  k1: 'Green',
  k2: 'White',
  k3: 'Orange',
  volume: 'Volume',
  left: 'Left',
  right: 'Right',
  lift: 'Lift',
  drop: 'Drop',
  split: 'Split',
  rec: 'Record',
  stop: 'Stop',
  play: 'Play',
  help: 'Help',
  line: 'Line in',
}
export function moveCaption(frame: ScreenStill) {
  const m = frame.motion
  if (!m) return ''
  const keys = m.down
    .filter((id) => id !== m.dial)
    .map((id) =>
      id.startsWith('n')
        ? currentNames().noteName(LOW + Number(id.slice(1)) + 12 * m.octave)
        : (names[id] ?? (id.startsWith('s') ? id.slice(1) : id.toUpperCase())),
    )
  if (m.dial) keys.push(names[m.dial] + (m.direction === 1 ? ' ↻' : ' ↺'))
  return [m.page, ...(keys.length ? [keys.join(' + ')] : [])].join(' · ')
}
export const markMove = (still: ScreenStill): MoveMark => ({
  at: still.at,
  caption: moveCaption(still),
  frame: still.url,
})
// Prefer the end of each distinct gesture to evenly spaced timestamps.
// Preserve the first state and the result. Always allow manual selection.
export function suggestedFrames(film: ScreenFilm, start = 0, end = film.duration) {
  const frames = film.frames.filter((f) => f.at >= start && f.at < end)
  if (frames.length < 2) return frames
  const choices = [frames[0]]
  for (let i = 1; i < frames.length - 1; i++) {
    const m = frames[i].motion
    if (!m || (m.down.length === 0 && !m.dial)) continue
    if (moveCaption(frames[i]) !== moveCaption(frames[i + 1])) choices.push(frames[i])
  }
  choices.push(frames.at(-1)!)
  return choices.length <= 6
    ? choices
    : Array.from({ length: 6 }, (_, i) => choices[Math.round((i * (choices.length - 1)) / 5)])
}

/** Read the panel and its control edges. Never invoke a recorded operation
 * on playback, even if it was an erase, a paste or a Tape overwrite. */
export function captureMoves(
  onTick: (time: number) => void,
  onEnd: (result: ReturnType<typeof end>) => void,
  fail: (reason: string) => void,
  audioSeconds?: () => number,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 200
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('Could not open a display recorder.')
  const m = machine
  const started = performance.now()
  // The output device clock can drift from wall time over a long take.
  // Date knob gestures in wall time, but align the recorded edges to audio.
  const position = (now: number) => audioSeconds?.() ?? (now - started) / 1000
  let raf = 0,
    stopped = false
  let dial: MachineAction | undefined
  let pressed = ''
  let lastDial = ''
  // Some controller actions change the held state without notifying the
  // display. Also catch those once the device has finished its action.
  const disconnect = m.actions((a) => {
    if (a.amount && (/^k[0-3]$/.test(a.id) || a.id === 'volume')) dial = a
    queueMicrotask(change)
  })
  const unsubscribe = m.subscribe(change)
  const reader = new ScreenRecorder('virtual', () => {
    drawDisplay(ctx, performance.now())
    return canvas.toDataURL('image/jpeg', 0.88)
  })
  const clean = () => {
    stopped = true
    cancelAnimationFrame(raf)
    disconnect()
    unsubscribe()
    document.removeEventListener('visibilitychange', hide)
  }
  function end() {
    clean()
    return {
      film: reader.finish(position(performance.now())),
      spec: screenSettings(m)?.spec ?? { screen: m.kind === 'drum' ? 'Drum' : 'FM' },
    }
  }
  function finish() {
    if (stopped) return
    try {
      onEnd(end())
    } catch (err) {
      fail(err instanceof Error ? err.message : 'Could not review this move.')
    }
  }
  function hide() {
    if (document.hidden) finish()
  }
  function change() {
    sample(true)
  }
  function sample(onlyEdges: boolean) {
    if (stopped) return
    try {
      const now = performance.now()
      // Still stop if the browser has suspended the output clock.
      if (now - started > (maxMoveSeconds + 1) * 1000) return finish()
      const elapsed = position(now)
      const down = new Set<string>()
      if (m.shift) down.add('shift')
      for (const id of m.held) if (byId.has(id)) down.add(id)
      for (const [id, note] of m.keys) down.add('n' + m.playingKeyIndex(id, note))
      if (dial && now - dial.time > 205) dial = undefined
      const held = [...down].join(',')
      const turning = dial ? dial.id + ':' + Math.sign(dial.amount ?? 0) : ''
      const edge = pressed !== held || turning !== lastDial
      if (!edge && onlyEdges) return
      const index = reader.frames.length
      if (!reader.push(elapsed, edge)) return finish()
      if (reader.frames.length === index) return
      pressed = held
      lastDial = turning
      reader.frames[index].motion = {
        down: [...down],
        glow: [...new Set(m.activeControls)],
        angles: m.angles.slice(),
        dial: dial?.id,
        direction: Math.sign(dial?.amount ?? 0),
        octave: m.kind === 'drum' ? 0 : m.octave,
        voice: m.kind,
        page: screenSettings(m)?.spec.screen ?? names[m.page] ?? m.page,
        lineIn: m.lineIn,
      }
      onTick(elapsed)
    } catch (err) {
      clean()
      fail(err instanceof Error ? err.message : 'Could not read the virtual display.')
    }
  }
  const draw = () => {
    sample(false)
    if (!stopped) raf = requestAnimationFrame(draw)
  }
  document.addEventListener('visibilitychange', hide)
  draw()
  return { finish, cancel: clean }
}

/** Dots or suggested hands are inferred from the recorded controls. They
 * illustrate a possible grip. No hand tracking or physical MIDI inference. */
export function movePose(
  film: ScreenFilm,
  t: number,
  panel: HTMLCanvasElement,
  hands: boolean,
  notes: boolean,
): SceneState {
  const f = filmFrame(film, t)
  const m = f.motion!
  const pressed = new Set(m.down)
  const marks: SceneState['marks'] = new Map()
  for (let i = 0; i < 24; i++) {
    const on = pressed.has('n' + i)
    const n = LOW + i + 12 * m.octave
    if (on || notes)
      marks.set(i, {
        label: notes ? currentNames().noteName(n) : currentNames().shortLabel(n, m.voice),
        active: on,
        color: colorFor(n, m.voice),
      })
  }
  const angles = m.angles.slice()
  if (m.dial) {
    const slot = dialIndex(m.dial)
    angles[slot] = recordedAngle(film, t, slot)
  }
  const gestures = hands ? moveHands(film, t) : []
  return {
    panel,
    angles,
    plug: m.lineIn ? 1 : undefined,
    lit: [...m.glow, ...m.down, ...(m.dial ? [m.dial] : [])],
    pressed,
    gestures,
    marks,
    fixedFrame: hands,
    pitch: 0.25,
    yaw: 0,
    zoom: 1,
  }
}
