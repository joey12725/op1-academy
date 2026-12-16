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
    const maxReach = fingers * 1.68 + (f === 1 || finger(left) === 1 ? 2.2 : 0.45)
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
function movement(prior: Hit[], now: Hit[], running = false) {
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
      if (turn) {
        // A thumb pass makes sense in a run. For the same two-key
        // riff it would twist the palm back and forth on every repeat.
        cost +=
          (running && (f >= 3 || target >= 3) ? 1.6 : 4.75) +
          Math.abs(shift) * 0.48 +
          Math.max(0, Math.abs(shift) - 1.2) * 2.3
      } else {
        cost += Math.min(
          8,
          Math.abs(shift - delta) * 0.85 +
            Math.max(0, Math.abs(shift) - Math.abs(delta) * 1.5 - (f === 1 || target === 1 ? 2.1 : 0.45)) *
              1.8,
        )
        if (!delta) cost += target === 2 || target === 3 ? 1.85 : 3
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

// For short hooks it is more useful to learn where the fingers rest
// than to re-solve each pair of keys. Try a stable one-hand shape first.
// A thumb can land near the lip of a long white key while the other
// fingers reach the rear row. It pays dearly for reaching a black key.
function compactLine(hits: Hit[]) {
  const pitches = [...new Set(hits.map((h) => h.note))].sort((a, b) => x(a) - x(b))
  const size = pitches.length
  if (!size || size > 5 || x(pitches[size - 1]) - x(pitches[0]) > 6.5) return
  const position = [-2.8, -1.32, 0, 1.24, 2.44]
  let best = Infinity,
    selected: number[] | undefined
  for (const slots of grips[size]) {
    if (slots[0] < 5) continue
    const digits = slots.map(finger)
    let score = 0
    const centers: number[] = []
    for (const [i, n] of pitches.entries()) {
      const f = digits[i]
      const black = blacks.includes(keyIndex(n))
      if (f === 1 && black) {
        score = Infinity
        break
      }
      if (f === 5 && black) score += 1.8
      centers.push(x(n) - position[f - 1])
      if (f === 1) score += 0.85
      if (f === 5) score += 0.56
      if (n === hits[0].note) {
        score += Math.abs(f - 2) * 0.32
        if (f === 2) score -= 0.74
        if (f === 1 && hits[1]?.note === n) score += 0.82
      }
      if (!i) continue
      const gap = x(n) - x(pitches[i - 1])
      const fingers = f - digits[i - 1]
      if (gap > fingers * 1.85 + (digits[i - 1] === 1 ? 2.05 : 0.21)) score = Infinity
      score += Math.abs(gap - fingers * 1.25) * 0.68
    }
    const travel = Math.max(...centers) - Math.min(...centers)
    if (travel > 2.45) continue
    score += travel * 0.68
    if (score < best) {
      best = score
      selected = digits
    }
  }
  if (selected)
    return hits.map((h) => ({ ...h, hand: 'R' as const, finger: selected![pitches.indexOf(h.note)] }))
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
  const compact = compactLine(hits)
  if (compact) return compact
  const xs = hits.map((h) => x(h.note))
  const range = [...new Set(xs)].sort((a, b) => a - b)
  const lo = range[0],
    hi = range.at(-1)!
  let split = -Infinity,
    best = Infinity
  // A low starting note by itself is no reason to switch hands.
  // A white-key pitch on the original is 15.3 mm. Nine such spaces
  // (138 mm) can be covered with one hand. Keep the left free to operate
  // Tape unless there is a genuinely wide split or an independent part.
  if (hi - lo > 9.5) {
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
    for (const [k, h] of own.entries()) {
      const row = Array.from({ length: 5 }, (_, i) => {
        const note = { ...h, hand, finger: i + 1 }
        const wrist = x(h.note) - [-2.7, -1.3, 0, 1.25, 2.5][i] * (hand === 'R' ? 1 : -1)
        const place = Math.abs(wrist - center)
        const height = blacks.includes(keyIndex(h.note)) ? (i === 0 ? 10 : i === 4 ? 2.1 : 0) : 0
        const inner = hand === 'L' ? Math.max(...positions) - x(h.note) : x(h.note) - Math.min(...positions)
        const crowd = Number.isFinite(split) && inner < 1 ? Math.max(0, i - 1) * 0.72 : 0
        const cost =
          height +
          crowd +
          Math.abs(i - 1) * 0.12 +
          Math.min(3, place) * 0.33 +
          (k === 0 && i === 1 ? -0.75 : 0) +
          (k === 0 && i === 0 && own[1]?.note === h.note ? 1.2 : 0)
        let last = -1,
          score = Infinity
        for (const [index, before] of previous.entries()) {
          const direction = h.note - before.note.note
          const run = [
            own[k - 2] && before.note.note - own[k - 2].note,
            own[k + 1] && own[k + 1].note - h.note,
          ].some((n) => n * direction > 0)
          const travel = movement([before.note], [note], run)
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

/**
 * Model digits on a general musical example are guesses. Leave unmarked
 * notes to the local planner (lazy, as the learner opens a saved reply).
 * Explicit technique studies and finger substitutions keep their markings.
 * Never rewrite a score, a course exercise or the player's performance.
 */
export function chatFingering(phrase: Phrase, technique = false): Phrase {
  if (
    technique ||
    phrase.kind !== 'synth' ||
    !Array.isArray(phrase.hits) ||
    phrase.hits.some((h) => h?.swap) ||
    !phrase.hits.some((h) => h?.hand || h?.finger)
  )
    return phrase
  return {
    ...phrase,
    hits: phrase.hits.map(({ hand: _hand, finger: _finger, ...music }) => music),
  }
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
