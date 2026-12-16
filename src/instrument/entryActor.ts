import { movieActor } from './movieActor'
import { previewTime } from './entryMovie'
import { colorFor, keyIndex, whites } from '../lib/music'
import { currentNames } from './noteNames'
import type { EntryPractice } from './entryPractice'
import type { SceneState } from './model'

/** The guide hand anticipates a gesture. Key travel, the OLED and held
 * highlights come from the student's input, never the demonstration. */
export function entryActor(p: EntryPractice, hands: boolean, notes: boolean): SceneState {
  const a = p.action ?? p.steps.at(-1)!
  const at = p.needsTie ? a.contact + 0.62 * (a.extra - p.remaining + 1) + 0.11 : previewTime(a)
  const pose = movieActor(p.movie, at, p.hints && hands, notes)
  pose.fixedFrame = true
  if (notes && a.button)
    for (const [i, mark] of pose.marks)
      mark.label = currentNames().noteName(53 + i + p.octave * 12, !!p.octave)
  if (!p.hints) {
    pose.lit = []
    pose.dial = undefined
    if (notes)
      for (const [k, mark] of pose.marks) {
        mark.active = false
        mark.color = whites.includes(k) ? '#f7f7f5' : '#24252a'
      }
    else pose.marks.clear()
  }
  if (p.hints && a.extra && !p.needsTie) {
    pose.gestures = pose.gestures.filter((g) => g.key !== 'right')
    pose.lit = pose.lit.filter((k) => k !== 'right')
  }
  const pressed = p.pressed
  pose.pressed = pressed
  for (const g of pose.gestures) if (!pressed.has(g.key)) g.touch *= 0.38
  const initial = pose.preview!
  const physical = (n: number) => keyIndex(n - p.octave * 12)
  pose.preview = {
    ...initial,
    page: p.onSynth ? 'synth' : 'seq',
    octave: p.octave,
    message: '',
    seq: p.seq,
    shift: p.shift,
    current: p.notes.at(-1) ?? initial.current,
    keys: new Map(p.notes.map((n) => ['n' + physical(n), n])),
  }
  if (a.kind === 'move' && p.hints && pose.dial) {
    const range = a.step - a.from
    pose.dial.angle = ((p.seq.cursor - a.from) / Math.max(1, range) - 0.5) * 1.04
    for (const g of pose.gestures) if (g.angle !== undefined) g.angle = pose.dial.angle
  }
  for (const n of p.notes) {
    const key = physical(n)
    pose.marks.set(key, { label: '', ...pose.marks.get(key), active: true, color: colorFor(n, p.kind) })
  }
  return pose
}
