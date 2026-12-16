import type { Grip, Move } from '../course/recipes'
import { clamp, mod } from '../lib/music'
import { choreograph, type Gesture } from './fingering'
import { isDial as knob, type Contact } from './gripPlan'

const ease = (n: number) => {
  const x = clamp(n)
  return x * x * (3 - 2 * x)
}
const simultaneous = (g: Grip) => g.keys.length > 1 && !g.choice
export function span(g: Grip) {
  if (g.hold) return g.hold + 0.76
  return (g.keys.some(knob) ? 1.85 : 1.24) + (simultaneous(g) ? 0.36 : 0)
}

const chosen = (grip: Grip, lap: number) =>
  grip.choice ? [grip.keys[mod(lap, grip.keys.length)]] : grip.keys

/** Compile all the controls together. Keep repeated Shift down through a
 * sequence of steps and free it before reaching for a new combination. */
export function moveContacts(grips: Grip[], lap = 0): Contact[] {
  const contacts: Contact[] = []
  let at = 0,
    modifier: Contact | undefined
  for (const grip of grips) {
    const duration = span(grip)
    const keys = chosen(grip, lap)
    const held = simultaneous(grip) && !keys[0].startsWith('n') ? keys[0] : undefined
    const prior = modifier
    modifier = undefined
    for (const [i, key] of keys.entries()) {
      if (key === 'line') continue
      const start = at + (i && held ? 0.31 : !held && keys.length === 2 ? i * 0.24 : 0)
      const from = start + 0.355,
        until = at + duration - (key === held ? 0.226 : 0.296)
      if (key === held && prior?.key === key) {
        prior.until = until
        modifier = prior
        continue
      }
      const contact: Contact = { key, from, until }
      if (knob(key))
        contact.turn = (t) => (grip.direction ?? 1) * (ease((t - start - 0.4) / 0.83) * 1.02 - 0.58)
      if (key === held) modifier = contact
      contacts.push(contact)
    }
    at += duration
  }
  return contacts
}
const rehearsals = new WeakMap<Move, { stamp: string; at: ReturnType<typeof choreograph>['at'] }>()
function handsFor(move: Move, lap: number, time: number) {
  const stamp = move.grips
    .filter((g) => g.choice)
    .map((g) => chosen(g, lap)[0])
    .join('/')
  let plan = rehearsals.get(move)
  if (!plan || plan.stamp !== stamp) {
    plan = { stamp, at: choreograph(moveContacts(move.grips, lap)).at }
    rehearsals.set(move, plan)
  }
  return plan.at(time)
}

/** A rehearsal is visual only. It never sends a MIDI event, turns a real dial or edits tape. */
export function demonstrate(move: Move, seconds: number, still = false) {
  const grips = move.grips
  const duration = grips.reduce((total, g) => total + span(g), 0)
  let time = mod(seconds, duration),
    index = 0
  while (index + 1 < grips.length && time >= span(grips[index])) time -= span(grips[index++])
  if (still) index = 0
  const grip = grips[index]
  const lap = still ? 0 : Math.floor(seconds / duration)
  const keys = chosen(grip, lap)
  const end = span(grip)
  if (still) time = end * 0.58
  const prev = grips[index - 1],
    next = grips[index + 1]
  const held = simultaneous(grip) && !keys[0].startsWith('n') ? keys[0] : undefined
  const chord = !held && simultaneous(grip)
  const cues = handsFor(move, lap, still ? time : mod(seconds, duration))
  const pressed: string[] = []
  let dial: { id: string; angle: number } | undefined
  const lit = grip.choice ? grip.keys : keys
  for (const [i, key] of keys.entries()) {
    if (key === 'line') continue // The cable animation is separate from finger poses.
    const modifier = key === held
    const carryIn = modifier && prev?.keys[0] === held
    const carryOut = modifier && next?.keys[0] === held
    const lapse = time - (i > 0 && held ? 0.31 : chord && keys.length === 2 ? i * 0.24 : 0)
    const touch =
      (carryIn ? 1 : ease((lapse - 0.18) / 0.25)) *
      (carryOut ? 1 : ease((end - time - (modifier ? 0.03 : 0.1)) / 0.28))
    if (knob(key)) {
      const twist = ease((lapse - 0.4) / 0.83)
      const direction = grip.direction ?? 1
      const angle = direction * twist * 1.02 * ease((end - time) / 0.29)
      dial = { id: key, angle }
    } else if (touch > 0.78) pressed.push(key)
  }
  return {
    cues,
    pressed,
    lit,
    dial,
    index,
    progress: ease((time - 0.33) / (end - 0.62)),
    phase: time / end,
  }
}

export function stepMatched(grip: Grip, key: string, amount: number | undefined, down: Set<string>) {
  if (!grip.keys.includes(key) || (knob(key) && !amount)) return false
  if (
    (grip.hold && (amount ?? 0) < grip.hold) ||
    (grip.direction && Math.sign(amount ?? 0) !== grip.direction)
  )
    return false
  if (grip.choice) return true
  if (grip.keys.some(knob) && !knob(key)) return false
  return grip.keys.every((k) => k === key || down.has(k))
}

/** Simulated fingering suggestion for unscripted playing. Never reported as camera evidence. */
let live: { id: string; cues: Gesture[] } | undefined
export function liveHands(
  indices: number[],
  buttons: string[] = [],
  dial?: { id: string; angle: number },
): Gesture[] {
  const keys = [...new Set([...buttons, ...[...indices].sort((a, b) => a - b).map((i) => 'n' + i)])]
  if (dial && !keys.includes(dial.id)) keys.push(dial.id)
  if (!keys.length) return [{ hand: 'R', key: 'n12', finger: 2, touch: 0, rest: true, weight: 1 }]
  const id = keys.join('.') + '/' + (dial?.id ?? '')
  if (!live || live.id !== id) {
    const plan = choreograph(
      keys.map((key) => ({ key, from: 0, until: 1, turn: key === dial?.id ? () => 0 : undefined })),
    )
    live = { id, cues: plan.at(0.5).map(({ motion: _motion, ...g }) => g) }
  }
  return dial ? live.cues.map((g) => (g.key === dial.id ? { ...g, angle: dial.angle } : g)) : live.cues
}
