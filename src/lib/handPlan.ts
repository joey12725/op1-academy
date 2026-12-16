import { keyIndex, keyX, blacks, type Hit, type Phrase } from './music'

// Slots run across two hands in keyboard order, from left little finger
// through right little finger. Numbers on the instrument still run thumb = 1.
const side = (slot: number) => (slot < 5 ? ('L' as const) : ('R' as const))
const finger = (slot: number) => (slot < 5 ? 5 - slot : slot - 4)
const slotOf = (h: Hit) => (h.hand === 'L' ? 5 - h.finger! : 4 + h.finger!)
const x = (note: number) => keyX(keyIndex(note))
const place = (h: Hit, slot: number): Hit => ({ ...h, hand: side(slot), finger: finger(slot) })

/** Keep each sound in one place for the whole groove, including bars where
 * the hats rest. Free the right hand for hats when a third sound appears. */
export function drumFingers(hits: Hit[]): Hit[] {
  const notes = [...new Set(hits.map((h) => h.note))].sort((a, b) => x(a) - x(b))
  if (!notes.length) return hits
  if (notes.length > 10) return plan(hits)
  const ordinary = notes.every((n) => [53, 55, 57, 58, 61, 63, 67].includes(n))
  const pads: Record<number, number> = notes.some((n) => n >= 57)
    ? { 53: 2, 55: 3, 57: 4, 58: 5, 61: 6, 63: 7, 67: 9 }
    : { 53: 3, 55: 6 }
  const slots = ordinary ? notes.map((n) => pads[n]) : bestGrip(notes)
  return hits.map((h) => place(h, slots[notes.indexOf(h.note)]))
}

// Enumerate the 1,023 possible simultaneous grips just once. For each onset
// keep only those with the right size and a physically possible ordering.
const grips = Array.from({ length: 11 }, () => [] as number[][])
for (let mask = 1; mask < 1024; mask++) {
  const slots = Array.from({ length: 10 }, (_, i) => i).filter((i) => mask & (1 << i))
  grips[slots.length].push(slots)
}
function costOfGrip(notes: number[], slots: number[]) {
  let cost = 0
  for (const [i, note] of notes.entries()) {
    const s = slots[i],
      f = finger(s)
    if (blacks.includes(keyIndex(note))) cost += f === 1 ? 2.6 : f === 5 ? 1.1 : 0
    if (side(s) === 'L') cost += 0.2
    if (i === 0) continue
    const left = slots[i - 1],
      gap = x(note) - x(notes[i - 1])
    if (side(s) !== side(left)) {
      cost += 5 + Math.max(0, 3.5 - gap) * 1.5
      continue
    }
    const fingers = s - left
    cost += Math.abs(fingers - gap) * 1.8
    const maxReach = fingers * 1.42 + (f === 1 || finger(left) === 1 ? 1.65 : 0.3)
    cost += Math.max(0, gap - maxReach) * 6
    if (fingers === 1 && Math.abs(gap - 1) < 0.01) cost -= 0.2
  }
  return cost
}
function bestGrip(notes: number[]) {
  let cost = Infinity,
    best: number[] = []
  for (const g of grips[notes.length]) {
    const score = costOfGrip(notes, g)
    if (score < cost) {
      cost = score
      best = g
    }
  }
  return best
}

type Choice = { previous?: Choice; score: number; active: Hit[]; onset: Hit[] }
function movement(prior: Hit[], now: Hit[]) {
  let cost = 0
  for (const hand of ['L', 'R'] as const) {
    const old = prior.filter((h) => h.hand === hand)
    const current = now.filter((h) => h.hand === hand)
    if (!current.length) continue
    if (!old.length) {
      cost += 2
      continue
    }
    for (const h of current) {
      const last = old.find((p) => p.note === h.note) ?? old.find((p) => p.finger === h.finger) ?? old[0]
      const shift = (x(h.note) - x(last.note)) * (hand === 'R' ? 1 : -1)
      const f = last.swap ?? last.finger!,
        target = h.finger!
      const delta = target - f
      if (!shift) {
        cost += delta ? 4 : 0
        continue
      }
      const turn =
        (target === 1 && f >= 2 && f <= 4 && shift > 0) ||
        (f === 1 && target >= 2 && target <= 4 && shift < 0)
      if (turn) cost += 1.5 + Math.abs(shift) * 0.4
      else {
        cost += Math.min(5, Math.abs(shift - delta) * 1.15)
        if (!delta) cost += 3
        if (shift * delta < 0) cost += 5
      }
    }
  }
  return cost
}

/** Choose a comfortable example when a recorded phrase or coach suggestion
 * has no fingering. Held notes keep their fingers, even under a second part.
 * The small beam lets the next attacks influence the first finger choice. */
function plan(hits: Hit[]) {
  const groups = new Map<number, Hit[]>()
  for (const h of hits) {
    const onset = groups.get(h.beat) ?? []
    if (!onset.some((a) => a.note === h.note)) onset.push(h)
    groups.set(h.beat, onset)
  }
  let beam: Choice[] = [{ score: 0, active: [], onset: [] }]
  for (const [beat, group] of [...groups].sort((a, b) => a[0] - b[0])) {
    const notes = group.sort((a, b) => x(a.note) - x(b.note))
    const candidates = new Map<string, Choice>()
    const retained = beam.map((prev) =>
      prev.active.filter((h) => h.beat + h.length > beat + 0.01 && !notes.some((n) => n.note === h.note)),
    )
    for (const [j, prev] of beam.entries()) {
      const held = retained[j]
      const together = [...held, ...notes].sort((a, b) => x(a.note) - x(b.note))
      if (together.length > 10) continue
      for (const slots of grips[together.length]) {
        if (held.some((h) => slots[together.indexOf(h)] !== slotOf(h))) continue
        const active = together.map((h, i) => place(h, slots[i]))
        const onset = active.filter((h) => h.beat === beat)
        let score =
          prev.score +
          costOfGrip(
            together.map((h) => h.note),
            slots,
          )
        for (const [i, h] of onset.entries()) {
          const original = notes[i]
          if (original.hand && original.hand !== h.hand) score += 22
          if (original.finger && original.finger !== h.finger) score += 10
          if (h.finger === h.swap) score += 30
          if (together.length === 1) score += Math.abs(2 - h.finger!) * 0.16
        }
        if (prev.onset.length) score += movement(prev.onset, onset)
        const key = slots.join('')
        if (!candidates.has(key) || candidates.get(key)!.score > score)
          candidates.set(key, { previous: prev, score, active, onset })
      }
    }
    if (!candidates.size) return []
    beam = [...candidates.values()].sort((a, b) => a.score - b.score).slice(0, 12)
  }
  const result: Hit[][] = []
  for (let step: Choice | undefined = beam[0]; step; step = step.previous) result.push(step.onset)
  return result.reverse().flat()
}

const cache = new WeakMap<Phrase, Phrase>()
export function playableHands(phrase: Phrase): Phrase {
  const cached = cache.get(phrase)
  if (cached) return cached
  let active: Hit[] = []
  const supplied = phrase.hits.every((h) => {
    if (!h.hand || !h.finger || h.swap === h.finger) return false
    active = active.filter((p) => p.beat + p.length > h.beat + 0.01 && p.note !== h.note)
    if (active.some((p) => (slotOf(p) - slotOf(h)) * (x(p.note) - x(h.note)) <= 0)) return false
    active.push(h)
    return true
  })
  const hits = supplied
    ? phrase.hits
    : phrase.kind === 'drum'
      ? drumFingers(phrase.hits)
      : plan(phrase.hits)
  // Missing a feasible grip must never remove the music. The keys still
  // play, and a different voicing can make a hand demo possible later.
  const result = supplied || hits.length !== phrase.hits.length ? phrase : { ...phrase, hits }
  cache.set(phrase, result)
  cache.set(result, result)
  return result
}
