import { byId } from './layout'
import { colorFor, LOW } from '../lib/music'
import { currentNames } from './noteNames'
import type { SceneState } from './model'
import { moveHands } from './moveHands'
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
  const keys = m.down.map((id) =>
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

/** Capture only the virtual display. The encoder/buttons are snapshots
 * for re-animation. Replaying never invokes the original operations. */
export function captureMoves(
  onTick: (time: number) => void,
  onEnd: (result: ReturnType<typeof end>) => void,
  fail: (reason: string) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 200
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('Could not open a display recorder.')
  const m = machine
  const started = performance.now()
  let raf = 0,
    stopped = false
  let dial: MachineAction | undefined
  const taps = new Map<string, number>()
  const disconnect = m.actions((a) => {
    if (a.amount && (/^k[0-3]$/.test(a.id) || a.id === 'volume')) dial = a
    else if (byId.has(a.id) && a.id !== 'display') taps.set(a.id, a.time)
  })
  const reader = new ScreenRecorder('virtual', () => {
    drawDisplay(ctx, performance.now())
    return canvas.toDataURL('image/jpeg', 0.95)
  })
  const clean = () => {
    stopped = true
    cancelAnimationFrame(raf)
    disconnect()
    document.removeEventListener('visibilitychange', hide)
  }
  function end() {
    clean()
    return {
      film: reader.finish((performance.now() - started) / 1000),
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
  const draw = () => {
    if (stopped) return
    const now = performance.now()
    const elapsed = (now - started) / 1000
    const index = reader.frames.length
    try {
      if (!reader.push(elapsed)) {
        finish()
        return
      }
      if (reader.frames.length !== index) {
        const down = new Set<string>()
        if (m.shift) down.add('shift')
        for (const id of m.held) if (byId.has(id)) down.add(id)
        for (const [id, note] of m.keys) down.add('n' + m.playingKeyIndex(id, note))
        // Keep a brief tap visible for one frame even at a low capture rate.
        for (const [id, time] of taps) {
          if (time >= (reader.frames[index - 1]?.at ?? 0) * 1000 + started || now - time < 95) down.add(id)
          if (now - time >= 95) taps.delete(id)
        }
        if (dial && now - dial.time > 205) dial = undefined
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
      }
      raf = requestAnimationFrame(draw)
    } catch (err) {
      clean()
      fail(err instanceof Error ? err.message : 'Could not read the virtual display.')
    }
  }
  document.addEventListener('visibilitychange', hide)
  raf = requestAnimationFrame(draw)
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
  const gestures = hands ? moveHands(film, t, angles) : []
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
