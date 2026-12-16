import type { Grip, Move } from '../course/recipes'
import { clamp, mod, type Hand } from '../lib/music'
import type { Gesture } from './fingering'
import { byId } from './layout'

const knob = (key: string) => key === 'volume' || /^k[0-3]$/.test(key)
const ease = (n: number) => {
  const x = clamp(n)
  return x * x * (3 - 2 * x)
}
const position = (id: string) => byId.get(id)?.x ?? 0
const simultaneous = (g: Grip) => g.keys.length > 1 && !g.choice
export function span(g: Grip) {
  if (g.hold) return g.hold + 0.76
  return (g.keys.some(knob) ? 1.85 : 1.24) + (simultaneous(g) ? 0.36 : 0)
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
  const keys = grip.choice
    ? [grip.keys[still ? 0 : Math.floor(seconds / duration) % grip.keys.length]]
    : grip.keys
  const end = span(grip)
  if (still) time = end * 0.58
  const prev = grips[index - 1],
    next = grips[index + 1]
  const held = simultaneous(grip) && !keys[0].startsWith('n') ? keys[0] : undefined
  const chord = !held && simultaneous(grip)
  const cues: Gesture[] = []
  const pressed: string[] = []
  let dial: { id: string; angle: number } | undefined
  const lit = grip.choice ? grip.keys : keys
  for (const [i, key] of keys.entries()) {
    if (key === 'line') continue // The cable animation is separate from finger poses.
    const x = position(key)
    const modifier = key === held
    const carryIn = modifier && prev?.keys[0] === held
    const carryOut = modifier && next?.keys[0] === held
    const lapse = time - (i > 0 && held ? 0.31 : chord && keys.length === 2 ? i * 0.24 : 0)
    const touch =
      (carryIn ? 1 : ease((lapse - 0.18) / 0.25)) *
      (carryOut ? 1 : ease((end - time - (modifier ? 0.03 : 0.1)) / 0.28))
    const heldTogether = held === 'rec' || held === 'stop' || (held === 'shift' && position(keys[1]) < 3.6)
    const rightMemo = held === 's7' || held === 's8'
    const bothMemo = rightMemo && keys[1] === 's8'
    const hand: Hand = rightMemo
      ? modifier || bothMemo
        ? 'R'
        : 'L'
      : key === 'n0' && keys.includes('k0')
        ? 'L'
        : modifier || heldTogether
          ? 'L'
          : held || chord
            ? 'R'
            : x < 5
              ? 'L'
              : 'R'
    if (knob(key)) {
      const twist = ease((lapse - 0.4) / 0.83)
      const direction = grip.direction ?? 1
      const angle = direction * twist * 1.02 * ease((end - time) / 0.29)
      dial = { id: key, angle }
      // The thumb starts nearer the player, the index hooks across the far edge.
      for (const finger of [1, 2])
        cues.push({ hand, finger, key, weight: 1, touch, angle: direction * (twist * 1.02 - 0.58) })
    } else {
      const finger = bothMemo
        ? i + 2
        : heldTogether
          ? (held === 'rec' ? [3, 2] : held === 'stop' ? [2, 4] : keys[1] === 'n0' ? [2, 1] : [1, 2])[i]
          : modifier
            ? held === 'shift'
              ? 1
              : 2
            : chord
              ? (keys.length === 3 ? [1, 3, 5] : [2, 3])[i]
              : key === 'n7' && held === 'shift'
                ? 1
                : key === 'n11' && held === 'shift'
                  ? 3
                  : 2
      if (touch > 0.78) pressed.push(key)
      cues.push({ hand, finger, key, weight: 1, touch })
    }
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
export function liveHands(indices: number[]): Gesture[] {
  const notes = [...new Set(indices)].sort((a, b) => a - b)
  const result: Gesture[] = []
  if (!notes.length)
    return [
      { hand: 'L', key: 'n4', finger: 2, touch: 0, rest: true, weight: 1 },
      { hand: 'R', key: 'n14', finger: 2, touch: 0, rest: true, weight: 1 },
    ]
  const spread = position('n' + notes.at(-1)!) - position('n' + notes[0])
  const split =
    spread > 6 || notes.length > 5
      ? clamp(
          notes.findIndex((n) => n >= 10) < 0
            ? Math.floor(notes.length / 2)
            : notes.findIndex((n) => n >= 10),
          Math.max(1, notes.length - 5),
          5,
        )
      : notes.at(-1)! < 8
        ? notes.length
        : 0
  for (const [hand, keys] of [
    ['L', notes.slice(0, split)],
    ['R', notes.slice(split)],
  ] as const) {
    const fingers = [[2], [1, 3], [1, 3, 5], [1, 2, 3, 5], [1, 2, 3, 4, 5]][Math.min(5, keys.length) - 1]
    for (const [i, key] of keys.slice(0, 5).entries()) {
      result.push({
        hand,
        key: 'n' + key,
        weight: 1,
        touch: 1,
        finger: fingers[hand === 'R' ? i : fingers.length - 1 - i],
      })
    }
  }
  return result
}
