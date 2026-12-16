import { turnPen, backtrack, sketchLines, type InkPoint } from './sketch'
import { clamp, inRange, LOW, mod, whites, type Voice, type Phrase } from '../lib/music'
import type { Quad } from './patches'

export const seqNames = ['Endless', 'Pattern', 'Tombola', 'Finger', 'Sketch', 'Arpeggio'] as const
export type SeqName = (typeof seqNames)[number]
export const rates = [1 / 8, 1 / 6, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 1, 4 / 3, 2, 4]
export const rateNames = ['1/32', '1/16T', '1/16', '1/8T', '1/8', '1/4T', '1/4', '1/2T', '1/2', '1/1']
export const masks = [
  '•',
  '•−',
  '••−',
  '•−−',
  '•−••',
  '•••−',
  '•−−•−−•−',
  '•−•−−•−−',
  '••−•−−•−',
  '•−−−•−••',
]
export type Step = { notes: number[]; length: number; gates?: Record<number, number> }
export type Grid = Step[]
export type Ball = {
  x: number
  y: number
  vx: number
  vy: number
  note: number
  flash: number
  force?: number
  escaped?: boolean
}
export type SeqState = {
  name: SeqName
  on: boolean
  hold: boolean
  cursor: number
  finger: number
  fingerSettings?: Record<number, { size: number; swing: number }>
  rate: number
  swing: number
  size: number
  start: number
  direction: number
  gate: number
  pattern: number
  rotation: number
  arpTrig: number
  arpType: number
  skip: boolean
  manual: boolean
  grid: boolean
  ink?: InkPoint[]
  penLifted?: boolean
  sketchDrum?: boolean
  xy: [number, number]
  physics: Quad
  steps: Grid[]
  balls: Ball[]
}
export const emptyStep = (): Step => ({ notes: [], length: 1 })
export function newSeq(name: SeqName, kind: Voice): SeqState {
  const size = name === 'Pattern' ? 16 : name === 'Finger' ? 32 : name === 'Sketch' ? 64 : 0
  const steps = Array.from({ length: name === 'Finger' ? 14 : 1 }, (_, p) =>
    Array.from({ length: size }, (_, j) => {
      if (name !== 'Finger' || j >= 16) return emptyStep()
      const synth = [60, 64, 67, 72, 69, 62, 65, 57]
      const n =
        kind === 'drum'
          ? j % 4 === 0
            ? j % 8 === 0
              ? 53
              : 55
            : j % 2 === p % 2
              ? 61
              : 0
          : j % [2, 3, 4, 6][p % 4] === 0
            ? synth[mod(p + Math.floor(j / 2), 8)]
            : 0
      const notes = n ? [n] : []
      if (kind === 'drum' && p >= 2) {
        if (p % 3 === 2 && [10, 14, 15].includes(j)) notes.push(j === 10 ? 53 : j === 14 ? 57 : 56)
        if (p % 3 === 0 && j === 7) notes.push(53)
        if (p % 3 === 1 && [2, 6, 10, 14].includes(j)) notes.push(58)
        if (p >= 5 && (j + 2 * p) % 5 === 1) notes.push(p % 2 ? 67 : 63)
      }
      return { notes, length: 1 }
    }),
  )
  return {
    name,
    on: false,
    hold: false,
    cursor: 0,
    finger: 0,
    rate: name === 'Endless' ? 4 : 2,
    swing: 50,
    size: name === 'Finger' ? 16 : size,
    start: 0,
    direction: 0,
    gate: 21,
    pattern: 0,
    rotation: 0,
    arpTrig: 0,
    arpType: 0,
    skip: false,
    manual: false,
    grid: false,
    ...(name === 'Sketch' ? { sketchDrum: kind === 'drum' } : {}),
    xy: [0, 60],
    physics: [67, 56, 0, 72],
    steps,
    balls: [],
  }
}
export const newSequences = (kind: Voice) =>
  Object.fromEntries(seqNames.map((name) => [name, newSeq(name, kind)])) as Record<SeqName, SeqState>
export function fingerTiming(s: SeqState, bank: number) {
  return bank === s.finger
    ? { size: s.size, swing: s.swing }
    : (s.fingerSettings?.[bank] ?? { size: 16, swing: 50 })
}
/** Each white key recalls its own loop length and swing. Keep the active
 * values in the shared dials so old saved sequences still open correctly. */
export function selectFinger(s: SeqState, bank: number) {
  if (s.name !== 'Finger' || bank === s.finger || !s.steps[bank]) return
  const next = fingerTiming(s, bank)
  s.fingerSettings ??= {}
  s.fingerSettings[s.finger] = { size: s.size, swing: s.swing }
  s.finger = bank
  s.size = next.size
  s.swing = next.swing
  s.cursor = mod(s.cursor, s.size)
}
export function fingerLayers(s: SeqState, held: number[]) {
  const keys = [...new Set(held.map((n) => whites.indexOf(mod(n - LOW, 24))).filter((i) => i >= 0))]
  const chosen = keys.length ? keys.slice(-2) : [s.finger]
  return {
    chosen,
    playing: s.direction === 1 ? chosen.slice(0, 1) : s.direction === 2 ? chosen.slice(-1) : chosen,
  }
}
// Once a performer takes a pattern, keep it on that side while its white
// key is down. Releasing the earlier key must not teleport the second hand.
export function seatFingerPlayers(previous: number[], chosen: number[]) {
  const sides = [0, 1].map((i) => (chosen.includes(previous[i]) ? previous[i] : -1))
  for (const bank of chosen.slice(-2))
    if (!sides.includes(bank)) {
      const empty = sides.indexOf(-1)
      if (empty !== -1) sides[empty] = bank
    }
  return sides
}
export const seqBank = (s: SeqState) => s.steps[s.finger] ?? s.steps[0]
export const seqLength = (s: SeqState) => (s.name === 'Endless' ? s.steps[0].length : s.size)
export const seqDescriptions: Record<SeqName, string> = {
  Endless:
    'Hold Shift and enter a melody one note at a time. Shift + → adds a rest or extends a held note. Release Shift and hold C to play it back.',
  Pattern:
    'Add notes with Shift + a key. Move between the 16 steps with blue or the arrows. Turn orange right to run the pattern.',
  Tombola:
    'Play a few keys to drop notes into the tumbler. Each collision plays a note. Turn white right to open the walls.',
  Finger:
    'Hold a white key to trigger one of 14 patterns. Try a second key. Shift + orange chooses how they interact. Shift + a key edits the selected pattern.',
  Sketch:
    'Draw with blue and green. Move the pen with white and orange. Hold Shift and turn orange right to hear your drawing.',
  Arpeggio:
    'Hold two or more notes. The arpeggiator plays them one at a time. Turn blue for speed, white for rhythm, orange to latch.',
}
export const seqLabels: Record<SeqName, [string[], string[]]> = {
  Endless: [
    ['Division', 'Swing', 'Rhythm', 'Hold'],
    ['Crank', 'Swing', 'Rotate', 'Direction'],
  ],
  Pattern: [
    ['Step', 'Swing', 'Length', 'Hold'],
    ['Erase', 'Rotate', 'Section', 'Direction'],
  ],
  Tombola: [
    ['Rotation', 'Gravity', 'Open', 'Bounce'],
    ['Crank', 'Gravity', 'Open', 'Bounce'],
  ],
  Finger: [
    ['Step', 'Swing', 'Length', 'Hold'],
    ['Erase', 'Swing', 'Length', 'Play mode'],
  ],
  Sketch: [
    ['Draw X', 'Draw Y', 'Move X', 'Move Y'],
    ['Erase', 'Speed', 'Grid', 'Run'],
  ],
  Arpeggio: [
    ['Division', 'Trigger', 'Rhythm', 'Hold'],
    ['Length', 'Type', 'Pause / skip', 'Swing'],
  ],
}
export const directions = (s: SeqState) =>
  s.name === 'Finger'
    ? ['Join', 'Replace', 'Fill in']
    : ['Forward', 'Reverse', s.name === 'Pattern' ? 'Cycle' : 'Random']
export const rotationSpeed = (setting: number) => (setting - 50) * 2
export const triggerNames = ['None', 'Once', 'Each', 'All', 'Trig']
export const speedNames = ['÷4', '÷2', '×1', '×2', '×4', '×8', '×16']
export function seqValues(s: SeqState, shift = false): (number | string)[] {
  const hold = s.hold ? 'On' : 'Off',
    swing = s.swing + '%',
    rhythm = masks[s.pattern],
    direction = directions(s)[s.direction]
  switch (s.name) {
    case 'Pattern':
      return shift ? ['Erase', 'Rotate', s.start + 1, direction] : [s.cursor + 1, swing, s.size, hold]
    case 'Endless':
      return shift
        ? [s.manual ? 'On' : 'Off', swing, s.rotation, direction]
        : [s.manual ? 'Crank' : rateNames[s.rate], swing, rhythm, hold]
    case 'Tombola':
      return [shift ? (s.manual ? 'On' : 'Off') : rotationSpeed(s.physics[0]), ...s.physics.slice(1)]
    case 'Finger':
      return shift ? ['Erase', swing, s.size, direction] : [s.cursor + 1, swing, s.size, hold]
    case 'Sketch':
      return shift
        ? ['Back', speedNames[s.rate], s.grid ? 'On' : 'Off', hold]
        : [s.xy[0] + 1, s.xy[1], s.xy[0] + 1, s.xy[1]]
    case 'Arpeggio':
      return shift
        ? [s.gate, s.arpType, s.skip ? 'Skip' : 'Pause', swing]
        : [rateNames[s.rate], triggerNames[s.arpTrig], rhythm, hold]
  }
}
export function putStep(s: SeqState, note: number, append = false, liveIndex?: number) {
  const grid = seqBank(s)
  if (s.name === 'Endless') {
    if (append && grid.length) {
      const last = grid.at(-1)!
      if (!last.notes.includes(note)) last.notes.push(note)
    } else if (grid.length < 128) grid.push({ notes: [note], length: 1 })
    s.cursor = grid.length
  } else if (s.name === 'Pattern' || s.name === 'Finger') {
    const index = liveIndex ?? mod(s.cursor - (append ? 1 : 0), grid.length)
    const step = grid[index]
    if (!step) return
    if (!step.notes.includes(note)) step.notes.push(note)
    if (liveIndex === undefined && !append) s.cursor = mod(s.cursor + 1, grid.length)
  } else if (s.name === 'Sketch') {
    s.xy[1] = LOW + mod(note - LOW, 24)
    s.penLifted = true
  }
}
export function seqArrow(s: SeqState, d: number, shift: boolean, held: boolean) {
  const grid = seqBank(s)
  if (s.name === 'Endless' && shift) {
    if (d < 0) grid.pop()
    else if (held && grid.length) {
      const last = grid.at(-1)!
      last.length = clamp(last.length + 1, 1, 64)
      if (last.gates) for (const note of last.notes) last.gates[note] = (last.gates[note] ?? 0.82) + 1
    } else if (grid.length < 128) grid.push(emptyStep())
    s.cursor = grid.length
  } else if (s.name === 'Pattern') s.cursor = mod(s.cursor + d, grid.length)
}
/** One played step per detent, in either direction. Keep the signed
 * clock so reversing through step 1 also reverses the rhythm mask. */
export function crankTicks(previous: number | undefined, delta: number) {
  const dir = Math.sign(delta)
  const origin = previous ?? (dir > 0 ? -1 : 0)
  return Array.from({ length: Math.min(24, Math.abs(Math.round(delta))) }, (_, j) => origin + (j + 1) * dir)
}

export function editSeq(s: SeqState, i: number, d: number, shift: boolean) {
  const grid = seqBank(s)
  const positive = d > 0
  if (s.manual && i === 0 && !shift && (s.name === 'Endless' || s.name === 'Tombola')) return
  if (s.name === 'Tombola') {
    if (i === 0 && shift) s.manual = positive
    else s.physics[i] = clamp(s.physics[i] + d * 2, 0, 100)
    return
  }
  if (s.name === 'Sketch') {
    if (!shift) turnPen(s, i, d)
    else if (i === 0 && d < 0) backtrack(s, -d)
    else if (i === 1) s.rate = clamp(s.rate + d, 0, 6)
    else if (i === 2) s.grid = positive
    else if (i === 3) s.hold = positive
    return
  }
  if (s.name === 'Arpeggio' && shift) {
    if (i === 0) s.gate = clamp(s.gate + d, 1, 64)
    if (i === 1) s.arpType = clamp(s.arpType + d, 0, 3)
    if (i === 2) s.skip = positive
    if (i === 3) s.swing = clamp(s.swing + d, 50, 75)
    return
  }
  if (i === 3) {
    if (shift) s.direction = clamp(s.direction + d, 0, 2)
    else s.hold = positive
    return
  }
  if (s.name === 'Endless' || s.name === 'Arpeggio') {
    if (i === 0) {
      if (shift) s.manual = positive
      else s.rate = clamp(s.rate + d, 0, rates.length - 1)
    }
    if (i === 1 && s.name === 'Arpeggio') s.arpTrig = clamp(s.arpTrig + d, 0, 4)
    else if (i === 1) s.swing = clamp(s.swing + d, 50, 75)
    if (i === 2) {
      if (shift) s.rotation = mod(s.rotation + d, masks[s.pattern].length)
      else s.pattern = clamp(s.pattern + d, 0, masks.length - 1)
    }
    return
  }
  if (i === 0) {
    for (let j = 0; j < Math.min(Math.abs(d), grid.length); j++) {
      if (shift) grid[s.cursor] = emptyStep()
      s.cursor = mod(s.cursor + Math.sign(d), grid.length)
    }
  } else if (i === 1) {
    if (shift && s.name === 'Pattern') s.steps[0] = grid.map((_, j) => grid[mod(j - d, grid.length)])
    else s.swing = clamp(s.swing + d, 50, 75)
  } else if (shift && s.name === 'Pattern') s.start = clamp(s.start + d, 0, grid.length - s.size)
  else s.size = clamp(s.size + d, 1, grid.length - s.start)
}
export function arpOrder(held: number[], s: SeqState) {
  const notes = [...held].sort((a, b) => a - b)
  if (!notes.length) return []
  const offsets = [[12], [12, -12], [7, 9, -5], [2, 4, 5, 7, 9]][s.arpType]
  const extra = (n: number) => offsets.map((k) => n + k)
  switch (s.arpTrig) {
    case 1:
      // Once extends the last key played, which need not be the highest.
      return [...notes, ...extra(held.at(-1)!)]
    case 2:
      return notes.flatMap((n) => [n, ...extra(n)])
    case 3:
      return [...notes, ...offsets.flatMap((k) => notes.map((n) => n + k))]
    case 4:
      // Trig anchors the four-step pattern to the first key pressed.
      return [held[0], ...held.slice(1, 4), ...Array(Math.max(0, 4 - held.length)).fill(-1)]
    default:
      return notes
  }
}
export type SeqTick = {
  index: number
  notes: number[]
  beats: number
  gate: number
  gates: (number | undefined)[]
  offsets?: number[]
  pitchPaths?: number[][]
}
export function seqTick(s: SeqState, tick: number, held: number[], random = Math.random): SeqTick {
  const grid = seqBank(s)
  const size = Math.max(1, seqLength(s))
  const mask = masks[s.pattern]
  const enabled = mask[mod(tick + s.rotation, mask.length)] === '•'
  const division =
    s.name === 'Arpeggio' || s.name === 'Endless'
      ? rates[s.rate]
      : s.name === 'Sketch'
        ? 1 / 2 ** s.rate
        : 0.25
  const factor = 1 + (tick % 2 === 0 ? 1 : -1) * (s.swing / 50 - 1)
  let index = mod(tick, size)
  if (s.name === 'Pattern' || s.name === 'Endless') {
    if (s.direction === 1) index = size - 1 - index
    if (s.direction === 2)
      index =
        s.name === 'Pattern'
          ? size - 1 - Math.abs((tick % Math.max(1, 2 * size - 2)) - size + 1)
          : Math.floor(random() * size)
  }
  let notes: number[] = [],
    length = 1,
    gates: (number | undefined)[] = []
  if (s.name === 'Sketch' && s.ink?.length) {
    const pitchPaths: number[][] = []
    const delta = held.length ? held[0] - 60 : 0
    for (const line of sketchLines(s.ink)) {
      if (notes.length >= 6) break
      const column = index - line.start
      if (column < 0 || column >= line.pitches.length) continue
      const base = Math.round(line.pitches[column])
      if (s.sketchDrum) {
        if (column && Math.round(line.pitches[column - 1]) === base) continue
        notes.push(clamp(base + delta, 0, 127))
        gates.push(division * 0.85)
      } else if (column === 0) {
        notes.push(clamp(base + delta, 0, 127))
        gates.push(division * line.pitches.length)
        pitchPaths.push(line.pitches.map((v) => (v - base) * 100))
      }
    }
    return { index, notes, gates, pitchPaths, beats: division, gate: division }
  }
  if (s.name === 'Arpeggio') {
    const list = arpOrder(held, s)
    const elapsed = s.skip
      ? tick
      : Math.floor(tick / mask.length) * mask.replaceAll('−', '').length +
        mask.slice(0, tick % mask.length).replaceAll('−', '').length
    index = mod(elapsed, list.length || 1)
    if (enabled && list.length && list[index] >= 0) notes = [list[index]]
  } else if (s.name === 'Finger') {
    const offsets: number[] = []
    // A shared sixteenth clock keeps different-length patterns in phase.
    // Delay only offbeats so joining a second pattern cannot retime the first.
    for (const bank of fingerLayers(s, held).playing) {
      const timing = fingerTiming(s, bank)
      const step = s.steps[bank][mod(tick, timing.size)]
      const offset = tick % 2 ? (timing.swing - 50) / 200 : 0
      for (const note of step.notes) {
        if (notes.some((other, i) => other === note && offsets[i] === offset)) continue
        notes.push(note)
        offsets.push(offset)
        gates.push(step.gates?.[note] === undefined ? undefined : step.gates[note] * division)
      }
    }
    return { index, notes, gates, offsets, beats: division, gate: division * 0.82 }
  } else {
    index += s.start
    const step = grid[index]
    if (step && (s.name !== 'Endless' || enabled)) {
      const delta = held.length ? held[0] - 60 : 0
      notes = step.notes.map((n) => clamp(n + delta, 0, 127))
      gates = step.notes.map((n) => (step.gates?.[n] !== undefined ? step.gates[n] * division : undefined))
      length = step.length
    }
  }
  return {
    index,
    notes,
    gates,
    beats: division * (length - 1 + factor),
    gate: s.name === 'Arpeggio' ? s.gate / 96 : division * (length - 0.18),
  }
}
// Integrate ball motion at a fixed time step in the rotating hexagon's local normals.
export function moveBalls(
  s: SeqState,
  angle: number,
  dt: number,
  impact: (note: number, force: number) => void,
) {
  const spin = s.manual ? 0 : rotationSpeed(s.physics[0]) * 0.026
  const opening = s.physics[2] / 100
  for (const b of s.balls) {
    b.vy += dt * s.physics[1] * 0.095
    b.x += dt * b.vx
    b.y += dt * b.vy
    b.flash = Math.max(0, b.flash - dt * 4)
    if (b.escaped) continue
    for (let side = 0; side < 6; side++) {
      const a = angle + ((side + 0.5) * Math.PI) / 3,
        nx = Math.cos(a),
        ny = Math.sin(a)
      const depth = b.x * nx + b.y * ny - (Math.sqrt(3) / 2 - 0.04)
      if (depth <= 0) continue
      if (opening >= 0.99 || Math.abs(b.y * nx - b.x * ny) < opening * 0.5) {
        b.escaped = true
        break
      }
      b.x -= depth * nx
      b.y -= depth * ny
      const relative = (b.vx + spin * b.y) * nx + (b.vy - spin * b.x) * ny
      if (relative <= 0) continue
      const force = relative * (1.18 + s.physics[3] * 0.0082)
      b.vx = clamp(b.vx - force * nx, -6, 6)
      b.vy = clamp(b.vy - force * ny, -6, 6)
      if (relative > 0.35 && b.flash < 0.75) {
        b.force = clamp(relative * 0.23, 0.12, 1)
        impact(b.note, b.force)
        b.flash = 1
      }
    }
  }
  s.balls = s.balls.filter((b) => Math.hypot(b.x, b.y) < 1.35)
  return angle + spin * dt
}
// Keep hand entry short. Eighth-note melodies need just eight Shift
// gestures per bar on Endless. Use finer steps only where they matter.
export function sequenceForPhrase(phrase: Phrase) {
  const name: 'Endless' | 'Pattern' = phrase.kind === 'synth' || phrase.beats > 4 ? 'Endless' : 'Pattern'
  const eighths =
    phrase.kind === 'synth' &&
    Number.isInteger(phrase.beats * 2) &&
    phrase.hits.every((h) => Math.abs(h.beat * 2 - Math.round(h.beat * 2)) < 0.0001)
  return { name, division: eighths ? 2 : 4 }
}
export function loadPhrase(
  s: SeqState,
  hits: { beat: number; note: number; length: number }[],
  beats: number,
  division = 4,
) {
  if (s.name === 'Endless') {
    s.rate = division === 2 ? 4 : 2
    s.steps[0] = Array.from({ length: Math.min(128, Math.ceil(beats * division)) }, emptyStep)
  }
  const g = seqBank(s)
  g.forEach((t) => {
    t.notes = []
    t.length = 1
    delete t.gates
  })
  s.size = Math.min(g.length, Math.max(1, Math.ceil(beats * division)))
  for (const h of hits) {
    const i = Math.min(s.size - 1, Math.round(h.beat * division))
    if (g[i] && inRange(h.note) && !g[i].notes.includes(h.note)) {
      const step = g[i]
      step.notes.push(h.note)
      // Imported voices can overlap. A held key must not delay the following step.
      step.gates ??= {}
      step.gates[h.note] = Math.max(0.04, h.length * division)
    }
  }
  s.cursor = 0
  s.start = 0
  s.on = true
}
/** Finger uses white keys as pattern triggers. Keep the part the learner plays distinct
 * from the many notes the sequencer generates. Each gesture lasts a four-beat bar. */
export function fingerPerformance(s: SeqState, kind: Voice, order: number[]) {
  const keys: Phrase = { beats: order.length * 4, kind, hits: [] }
  const sound: Phrase = { ...keys, hits: [] }
  for (const [bar, bank] of order.entries()) {
    const note = LOW + whites[bank]
    keys.hits.push({
      note,
      beat: bar * 4,
      length: 3.88,
      hand: bank < 4 ? 'L' : 'R',
      finger: bank < 4 ? 4 - bank : 2,
    })
    let beat = bar * 4
    for (let i = 0; i < 16; i++) {
      const event = seqTick(s, i, [note])
      for (const [j, n] of event.notes.entries())
        sound.hits.push({
          beat: beat + (event.offsets?.[j] ?? 0),
          note: n,
          length: event.gates[j] ?? event.gate,
        })
      beat += event.beats
    }
  }
  return { keys, sound }
}
