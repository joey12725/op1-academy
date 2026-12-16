import { LOW, type Hand, type Hit } from '../lib/music'
import { playableHands } from '../lib/handPlan'
import { byId } from './layout'

// Seconds on one clock, with the key names from the faceplate. A turn is
// a pinch. Pushing an encoder is an ordinary single-finger contact.
export type Contact = {
  key: string
  from: number
  until: number
  turn?: (seconds: number) => number
  hand?: Hand
  finger?: number
  swap?: number
}
export type Placement = Contact & { hand: Hand; finger: number }
export const isDial = (id: string) => /^k[0-3]$/.test(id) || id === 'volume'
export const dialIndex = (key: string) => (key === 'volume' ? 4 : Number(key[1]))
export const isNote = (key: string) => /^n\d+$/.test(key)
const x = (c: Contact) => byId.get(c.key)!.x
const z = (c: Contact) => byId.get(c.key)!.y
const dist = (a: Contact, b: Contact) => Math.hypot(x(a) - x(b), z(a) - z(b))
const sameTime = (a: Contact, b: Contact) => a.from < b.until - 0.0001 && b.from < a.until - 0.0001
const leftKeys = [
  'shift',
  'lift',
  'drop',
  'split',
  'play',
  'stop',
  'rec',
  'left',
  'right',
  'tempo',
  'help',
  'synth',
  'drum',
  'tape',
  'mixer',
  'volume',
]
const otherSide = (h: Hand): Hand => (h === 'L' ? 'R' : 'L')
const across = [-2.72, -1.32, 0, 1.26, 2.51]
const palm = (c: Placement) => x(c) - (c.turn ? -1.8 : across[c.finger - 1]) * (c.hand === 'L' ? -1 : 1)
const fingers = [1, 2, 3, 4, 5]
const hands = ['R', 'L'] as const

function defaultButton(c: Contact, others: Contact[]): [Hand, number] {
  const has = (id: string) => others.some((o) => o.key === id)
  const key = c.key
  if (key === 'shift') return ['L', 1]
  if (key === 'rec' && has('play')) return ['L', 3]
  if (key === 'play' && has('rec')) return ['L', 2]
  if (key === 'stop') return ['L', 2]
  if (key === 'left' && has('stop')) return ['L', 4]
  if (key === 'right' && has('stop')) return ['L', 3]
  if ((key === 's7' || key === 's8') && (has('s7') || has('s8'))) return ['R', key === 's7' ? 2 : 3]
  if (has('s7') || has('s8')) return ['L', 2]
  return [leftKeys.includes(key) ? 'L' : 'R', 2]
}

// Plan the line as a whole before looking at the surrounding controls.
// Keep this linear for long recordings by cutting only between releases.
function scoreNotes(events: Contact[]) {
  const notes = events.filter((c) => isNote(c.key))
  const preferred = new Map<Contact, Hit>()
  let end = -1,
    start = 0
  for (let i = 0; i < notes.length; i++) {
    end = Math.max(end, notes[i].until)
    const next = notes[i + 1]
    if (next && i - start < 95 && next.from - end < 1.7) continue
    const part = notes.slice(start, i + 1)
    const hits = part.map((c): Hit => ({
      note: LOW + Number(c.key.slice(1)),
      beat: c.from,
      length: c.until - c.from,
      hand: c.hand,
      finger: c.finger,
      swap: c.swap,
    }))
    const placed = playableHands({ kind: 'synth', beats: end, hits }).hits
    for (const c of part) {
      const note = placed.find((h) => h.beat === c.from && h.note === LOW + Number(c.key.slice(1)))
      if (note) preferred.set(c, note)
    }
    start = i + 1
  }
  return preferred
}

type Candidate = {
  held: Placement[]
  recent: Partial<Record<Hand, Placement>>
  previous?: Candidate
  item?: Placement
  score: number
}
function fit(current: Placement, held: Placement[]) {
  let cost = 0
  for (const h of held) {
    const gap = dist(current, h)
    if (current.hand !== h.hand) {
      const spacing = (palm(current) - palm(h)) * (current.hand === 'R' ? 1 : -1)
      if (spacing < 0) cost += 42 - 10 * spacing
      else cost += Math.max(0, 3.75 - spacing) * 2.8
      continue
    }
    // A pinch occupies the thumb, index and a rotating wrist. Do not
    // reach back through it for another button.
    if (
      current.turn ||
      h.turn ||
      current.finger === h.finger ||
      current.finger === h.swap ||
      h.finger === current.swap
    )
      return Infinity
    const df = current.finger - h.finger
    const dx = (x(current) - x(h)) * (current.hand === 'R' ? 1 : -1)
    const thumb = current.finger === 1 || h.finger === 1
    const reach = (thumb ? 2.4 : 0.42) + Math.abs(df) * 1.68
    if (gap > reach + 0.65 || (df * dx < 0 && Math.abs(dx) > 0.51)) return Infinity
    cost += 1.2 * Math.abs(gap - Math.abs(df) * 1.32) + Math.max(0, gap - reach) * 10
  }
  return cost
}
export type GripPlan = { placed: Placement[]; conflicts: Contact[] }

/** Solve overlapping contacts together. Keep more than one option for a
 * held modifier so the next finger and the other hand can still reach.
 * A conflict stays visible on the faceplate, never as an invented finger. */
export function assignGrips(input: Contact[]): GripPlan {
  const events = input
    .filter((c) => byId.has(c.key) && c.key !== 'display' && c.until > c.from)
    .sort((a, b) => a.from - b.from)
  const notes = scoreNotes(events)
  const placed: Placement[] = [],
    conflicts: Contact[] = []
  let start = 0
  while (start < events.length) {
    let end = start + 1,
      until = events[start].until
    while (end < events.length && events[end].from < until - 0.0001) {
      until = Math.max(until, events[end++].until)
    }
    const group = events.slice(start, end)
    start = end
    let beam: Candidate[] = [{ held: [], score: 0, recent: {} }]
    for (const c of group) {
      const others = group.filter((o) => o !== c && sameTime(c, o))
      const note = notes.get(c)
      const [base, digit] = defaultButton(c, others)
      const dial = others.find((o) => o.turn)
      const underDial = !!(note && dial)
      const leftOnNote = underDial && x(c) <= x(dial!)
      const pinched = others.find((o) => isNote(o.key))
      const prefer: Hand =
        c.hand ??
        (underDial
          ? leftOnNote
            ? 'L'
            : 'R'
          : c.turn && pinched
            ? x(pinched) > x(c)
              ? 'L'
              : 'R'
            : (note?.hand ?? base))
      const finger =
        c.finger ??
        (underDial && !others.some((o) => isNote(o.key))
          ? 2
          : note?.finger
            ? note.hand === prefer
              ? note.finger
              : 6 - note.finger
            : digit)
      const options: Candidate[] = []
      for (const prev of beam) {
        const held = prev.held.filter((h) => sameTime(c, h))
        for (const hand of hands) {
          for (const f of c.turn ? [1] : fingers) {
            if (c.swap === f) continue
            const item = { ...c, hand, finger: f }
            const balance = fit(item, held)
            if (!Number.isFinite(balance)) continue
            const last = prev.recent[hand]
            const other = prev.recent[otherSide(hand)]
            let cost = balance
            // Reserve a whole hand for a pinch even if a note and Shift
            // arrived first. Otherwise all the candidate grips can occupy
            // both hands by the time the first encoder tick comes in.
            if (!c.turn && dial && held.some((h) => !h.turn && h.hand !== hand && sameTime(h, dial)))
              cost += 120
            if (hand !== prefer) cost += c.hand ? 35 : note ? 13 : 15
            if (!c.turn && f !== finger) cost += (c.finger ? 25 : note ? 6 : 4) + Math.abs(f - finger) * 0.5
            if (last && !held.includes(last)) {
              if (last.key === c.key && last.finger !== f) cost += 3
              cost += Math.max(0, Math.abs(palm(item) - palm(last)) - 0.5) * 0.44
            }
            if (other && other.key === c.key && c.from - other.until < 0.21) cost += 4
            options.push({
              previous: prev,
              held: [...held, item],
              item,
              score: prev.score + cost,
              recent: { ...prev.recent, [hand]: item },
            })
          }
        }
      }
      if (!options.length) {
        conflicts.push(c)
        continue
      }
      // Retain distinct holds even through a long Shift with many taps.
      const seen = new Set<string>()
      beam = []
      for (const choice of options.sort((a, b) => a.score - b.score)) {
        const tag = choice.held.map((h) => h.hand + h.finger).join('/')
        if (seen.has(tag)) continue
        seen.add(tag)
        beam.push(choice)
        if (beam.length === 20) break
      }
    }
    const solved: Placement[] = []
    for (let p: Candidate | undefined = beam[0]; p?.item; p = p.previous) solved.push(p.item)
    placed.push(...solved.reverse())
  }
  return { placed, conflicts }
}
