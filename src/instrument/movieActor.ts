import { traceAt } from './dialTrace'
import type { SceneState } from './model'
import type { Movie } from './movie'
import { keyIndex, LOW, mod, noteName, clamp, whites, colorFor } from '../lib/music'
import { demonstrate, liveHands } from './demonstration'
import { recipes } from '../course/recipes'
import type { Gesture } from './fingering'

/** A pose is computed from the same timeline used by the inline OLED. No
 * input event is synthesized and no button is sent to a real instrument. */
export function movieActor(movie: Movie, seconds: number, hands: boolean, notes: boolean): SceneState {
  if (movie.run && movie.playAt !== undefined && seconds >= movie.playAt)
    return movieActor(movie.run, seconds - movie.playAt, hands, notes)
  const frame = movie.sample(seconds)
  const m = frame.state
  const pose: SceneState = {
    preview: m,
    fixedFrame: hands,
    screenTime: seconds * 1000,
    gestures: [],
    lit: [],
    pressed: new Set(),
    marks: new Map(),
    pitch: 0.25,
    yaw: 0,
    zoom: 1,
  }
  const lit = pose.lit
  const physical = (n: number) => keyIndex(n - 12 * (m.octave ?? 0))
  let cues: Gesture[] = []
  const press = (key: string, from: number, until: number, hand: 'L' | 'R' = 'R', finger = 2) => {
    const touch = clamp(Math.min(1 + (seconds - from) / 0.13, 1 + (until - seconds) / 0.15))
    const weight = clamp(Math.min(1 + (seconds - from) / 0.35, 1 + (until - seconds) / 0.35))
    if (weight <= 0) return
    lit.push(key)
    if (touch > 0.8) pose.pressed.add(key)
    cues.push({ key, finger, hand, touch, weight })
  }
  const p = frame.entry
    ? (seconds - frame.entry.at) / (frame.entry.until - frame.entry.at)
    : (frame.dialFraction ?? seconds / movie.duration)
  const q = 60 / m.tempo
  const dial = (i: number, direction = 1) => {
    const key = 'k' + i
    const progress = clamp((p - 0.09) / (movie.request?.bypass ? 0.33 : 0.51))
    const motion = movie.request?.trace
    const angle = motion
      ? clamp((traceAt(motion, seconds, movie.duration) - motion[0][1]) * 0.034, -1.2, 1.2)
      : direction * (progress * progress * (3 - 2 * progress) - 0.5) * 1.04
    const touch = motion
      ? clamp(Math.min(seconds / 0.21, (movie.duration - seconds) / 0.32))
      : clamp(Math.min(1 + (p - 0.09) * 15, 1 + (0.64 - p) * 8))
    const weight = motion ? 1 : clamp(Math.min(1 + (p - 0.07) * 8, 1 + (0.72 - p) * 5))
    lit.push(key)
    if (m.shift) press('shift', 0, movie.duration * (motion ? 0.95 : 0.77), 'L', 5)
    for (const finger of [1, 2]) cues.push({ hand: 'R', key, finger, angle, weight, touch })
    pose.dial = { id: key, angle }
  }
  if (frame.entry) {
    const step = frame.entry
    if (step.shiftFrom !== undefined && step.shiftTo !== undefined)
      press('shift', step.shiftFrom, step.shiftTo, 'L', 2)
    if (step.button)
      press(
        step.button,
        step.contact,
        step.lift,
        step.button === 'left' || step.button === 'right' ? 'L' : 'R',
      )
    if (step.kind === 'move') dial(0)
    if (step.kind === 'rest') press('right', step.contact, step.lift, 'L', 3)
    if (step.extra) {
      const n = clamp(Math.round((seconds - step.contact) / 0.62), 1, step.extra)
      press('right', step.contact + n * 0.62, step.contact + n * 0.62 + 0.22, 'L', 3)
    }
    const ordered = [...step.notes].sort((a, b) => a - b)
    const fingers = [[2], [1, 3], [1, 3, 5], [1, 2, 3, 5], [1, 2, 3, 4, 5]]
    const positions = fingers[Math.min(5, ordered.length) - 1]
    ordered.forEach((n, i) => {
      if (i < 5) press('n' + physical(n), step.contact, step.lift, 'R', positions[i])
      else if (seconds >= step.contact && seconds <= step.lift) pose.pressed.add('n' + physical(n))
    })
  } else if (frame.gesture || (movie.step !== undefined && movie.guide)) {
    const demo = frame.gesture ?? demonstrate(recipes[movie.guide!].moves[movie.step!], seconds)
    if (demo.lit.includes('line')) pose.plug = demo.progress
    cues = demo.cues
    pose.dial = demo.dial
    pose.pressed = new Set(demo.pressed)
    lit.push(...demo.lit)
  } else if (m.browser) {
    const key = m.browser.type === 'preset' ? 1 : 0
    dial(key)
  } else if (m.page === 'seq') {
    const s = m.seq
    if (s.name === 'Finger') {
      for (const gesture of movie.fingerKeys ?? []) {
        const first = gesture.key === 53
        press(first ? 'n0' : 'n2', gesture.from, gesture.until, 'L', first ? 4 : 3)
      }
      for (const [j, i] of whites.entries()) pose.marks.set(i, { label: String(j + 1), color: '#f7f7f5' })
    } else if (s.name === 'Arpeggio') {
      const indices = [...m.keys.values()].map(physical)
      cues = liveHands(indices)
      indices.forEach((k) => {
        lit.push('n' + k)
        pose.pressed.add('n' + k)
      })
    } else if (s.name === 'Tombola') {
      for (const [i, note] of (movie.drops ?? []).entries())
        press('n' + physical(note), i * 0.32, i * 0.32 + 0.19, 'L', i % 3 === 0 ? 3 : i % 3 === 1 ? 2 : 1)
      if (frame.dial !== undefined) dial(frame.dial, frame.direction)
    } else if (frame.dial !== undefined) dial(frame.dial)
    else if (s.hold) dial(3)
    else press('n7', 0, movie.duration)
  } else if (m.page === 'tape') {
    if (['Break', 'Reverse', 'Chop'].includes(movie.title))
      press('s' + (4 + ['Break', 'Reverse', 'Chop'].indexOf(movie.title)), 3 * q, 5 * q)
    else if (movie.title === 'Lift and drop') {
      press('lift', 2 * q, 2.42 * q, 'L')
      press('drop', 5 * q, 5.42 * q, 'L')
    } else if (movie.title === 'Loop') press('s3', 0.1, 0.45)
    else {
      press('t' + (m.tape.track + 1), 0.1, 0.47, 'R')
      press('rec', 1.72 * q, 6.95 * q, 'L', 3)
      press('play', 2 * q, 2.6 * q, 'L', 2)
    }
  } else if (m.page === 'album') press('t1', 0, 0.5)
  else if (m.page === 'signal') {
    press('shift', 0, 0.8, 'L', 5)
    press('mixer', 0.23, 0.64)
  } else if (m.page === 'help') {
    press('help', 0, movie.duration, 'L')
    press('n' + physical(m.current), 0, movie.duration)
  } else if (m.page === 'com' && frame.dial !== undefined) dial(frame.dial, frame.direction)
  else if (m.page === 'com') press('t' + (m.tab + 1), 0, movie.duration)
  else if (m.page === 'tools') dial(3)
  else if (movie.title.endsWith(' off')) {
    const key = m.tab === 2 ? 't3' : 't4'
    press(key, 0.23 * movie.duration, 0.29 * movie.duration)
    press(key, 0.8 * movie.duration, 0.86 * movie.duration)
  } else if (movie.request?.bypass) {
    if (frame.dial !== undefined) dial(frame.dial, frame.direction)
    press('t3', movie.duration * 0.5, movie.duration * 0.5 + 0.22, 'L', 2)
  } else if (frame.dial !== undefined) dial(frame.dial, frame.direction)
  for (const key of pose.pressed)
    if (/^n\d+$/.test(key)) {
      const i = Number(key.slice(1))
      pose.marks.set(i, { label: '', ...pose.marks.get(i), color: colorFor(LOW + i, m.kind), active: true })
    }
  if (notes)
    for (let i = 0; i < 24; i++) {
      const pitch = LOW + i + 12 * (m.octave ?? 0)
      pose.marks.set(i, {
        color: whites.includes(mod(i, 24)) ? '#f7f7f5' : '#24252a',
        ...pose.marks.get(i),
        label: noteName(pitch, !!m.octave),
      })
    }
  if (hands) pose.gestures = cues
  return pose
}
