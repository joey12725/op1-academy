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

// For an unmarked solo line, plan each hand through the entire phrase.
// A cheap hand change at a leap must not send the left wrist across
// the right, or make a resting hand hover over the other hand's notes.
function melody(hits: Hit[]) {
  if (
    !hits.length ||
    hits.some(
      (h, i) =>
        h.finger || h.hand || h.swap || (i > 0 && hits[i - 1].beat + hits[i - 1].length > h.beat + 0.01),
    )
  )
    return plan(hits)
  const xs = hits.map((h) => x(h.note))
  const range = [...new Set(xs)].sort((a, b) => a - b)
  const lo = range[0],
    hi = range.at(-1)!
  let split = -Infinity,
    best = Infinity
  // Short tunes and a one-octave scale are comfortable on a single hand.
  if (hi - lo > 7) {
    for (let i = 1; i < range.length; i++) {
      const l = range[i - 1],
        r = range[i]
      const width = Math.max(l - lo, hi - r)
      let cost = width + Math.max(0, width - 5) ** 2 * 2 - 0.5 * (r - l)
      for (let j = 1; j < xs.length; j++) {
        const gap = Math.abs(xs[j] - xs[j - 1])
        if (xs[j] < r !== xs[j - 1] < r) cost += 0.22 + Math.max(0, 2 - gap) * 0.5
        else cost += Math.max(0, gap - 4) ** 2 * 0.6
      }
      if (cost < best) {
        best = cost
        split = r
      }
    }
  }
  const fingers = new Map<Hit, Hit>()
  for (const hand of ['L', 'R'] as const) {
    const own = hits.filter((h) => x(h.note) < split === (hand === 'L'))
    if (!own.length) continue
    const positions = own.map((h) => x(h.note))
    const center = (Math.max(...positions) + Math.min(...positions)) / 2
    let previous: { score: number; note: Hit; last?: number }[] = []
    const path: number[][] = []
    for (const h of own) {
      const row = Array.from({ length: 5 }, (_, i) => {
        const note = { ...h, hand, finger: i + 1 }
        const wrist = x(h.note) - (i - 2) * (hand === 'R' ? 1 : -1)
        const place = Math.abs(wrist - center)
        const height = blacks.includes(keyIndex(h.note)) ? (i === 0 ? 2.5 : i === 4 ? 1.2 : 0) : 0
        const inner = hand === 'L' ? Math.max(...positions) - x(h.note) : x(h.note) - Math.min(...positions)
        const crowd = Number.isFinite(split) && inner < 1 ? Math.max(0, i - 1) * 0.72 : 0
        const cost = height + crowd + Math.abs(i - 1) * 0.12 + Math.min(3, place) * 0.33
        let last = -1,
          score = Infinity
        for (const [index, before] of previous.entries()) {
          const travel = movement([before.note], [note])
          const distance = Math.max(0, h.beat - before.note.beat - before.note.length)
          const combined = before.score + travel / Math.max(1, 1 + distance * 0.6)
          if (combined < score) {
            last = index
            score = combined
          }
        }
        return { note, score: cost + (last < 0 ? 0 : score), last }
      })
      path.push(row.map((r) => r.last))
      previous = row
    }
    let f = previous.reduce((i, r, j) => (r.score < previous[i].score ? j : i), 0)
    for (let j = own.length - 1; j >= 0; j--) {
      fingers.set(own[j], { ...own[j], hand, finger: f + 1 })
      f = path[j][f]
    }
  }
  return hits.map((h) => fingers.get(h)!)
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
      : melody(phrase.hits)
  // Missing a feasible grip must never remove the music. The keys still
  // play, and a different voicing can make a hand demo possible later.
  const result = supplied || hits.length !== phrase.hits.length ? phrase : { ...phrase, hits }
  cache.set(phrase, result)
  cache.set(result, result)
  return result
}
