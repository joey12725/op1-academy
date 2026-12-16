import type { Movie, ScreenSpec } from './movie'
import type { SeqState, Grid } from './sequencers'
import { editSeq, putStep, emptyStep, seqArrow, selectFinger, fingerTiming } from './sequencers'
import { clamp, label, LOW, whites } from '../lib/music'

/** All times are in seconds on the movie clock. An instruction stays on
 * screen through the approach, contact and release of the hand. */
export type EntryAction = {
  kind: 'bank' | 'keys' | 'rest' | 'move' | 'release'
  cue: string
  at: number
  until: number
  contact: number
  lift: number
  shiftFrom?: number
  shiftTo?: number
  notes: number[]
  extra: number
  bank: number
  step: number
  from: number
  before: Grid
  after: Grid
  cursor: number
}

export function entryAt(entry: EntryAction[], seconds: number) {
  return entry.findIndex((step) => seconds < step.until)
}
export const previewTime = (move: EntryAction) => (move.contact + move.lift) / 2

/** Build a stopped sequence through the editor's real key and encoder
 * operations. Snapshot only the affected bank so a backwards seek never
 * leaves crosses, notes, or ties from a future step on the OLED. */
export function entryMovie(run: Movie, spec: ScreenSpec): Movie {
  const target = run.sample(0).state
  const goal = target.seq
  const finger = goal.name === 'Finger',
    endless = goal.name === 'Endless'
  const timings = [0, 1].map((i) => fingerTiming(goal, i))
  const work: SeqState = {
    ...structuredClone(goal),
    steps: goal.steps.map((grid) => (endless ? [] : grid.map(emptyStep))),
    cursor: 0,
    ...(finger ? timings[0] : {}),
    finger: 0,
    hold: false,
  }
  const entry: EntryAction[] = []
  const initial = structuredClone(work.steps)
  const snapshots = work.steps.slice()
  let time = 0
  let last = target.current
  const actions: number[] = []
  const add = (kind: EntryAction['kind'], step: number, cue: string, notes: number[] = [], extra = 0) => {
    const bank = work.finger
    const from = work.cursor
    const before = structuredClone(work.steps[bank])
    const length =
      kind === 'move'
        ? 1.14 + Math.min(0.64, (step - from) * 0.06)
        : kind === 'release'
          ? 1.22
          : kind === 'keys' && notes.length > 1
            ? 1.7
            : 1.36
    const contact = time + length * 0.28
    const lift = time + length * 0.71
    let until = time + length
    if (kind === 'move') editSeq(work, 0, step - from, false)
    if (kind === 'rest') seqArrow(work, 1, true, false)
    if (kind === 'keys') {
      notes.forEach((n, i) => putStep(work, n, i > 0))
      if (extra) {
        for (let j = 0; j < extra; j++) seqArrow(work, 1, true, true)
        until += extra * 0.62
      }
    }
    const after = structuredClone(work.steps[bank])
    const move: EntryAction = {
      kind,
      bank,
      step,
      cue,
      notes,
      extra,
      at: time,
      until,
      contact,
      lift: lift + extra * 0.62,
      before,
      after,
      from,
      cursor: work.cursor,
    }
    entry.push(move)
    if (kind === 'keys' || kind === 'rest') {
      actions.push(entry.length - 1)
      move.shiftFrom = time + 0.1
      move.shiftTo = move.lift + 0.16
    } else actions.length = 0
    if (actions.length > 1) {
      const first = entry[actions[0]]
      for (const i of actions) {
        entry[i].shiftFrom = first.shiftFrom
        entry[i].shiftTo = move.shiftTo
      }
    }
    time = until
    if (notes.length) last = notes.at(-1)!
  }
  for (let bank = 0; bank < (finger ? 2 : 1); bank++) {
    if (finger) {
      selectFinger(work, bank)
      work.cursor = 0
      add('bank', 0, 'Tap white key ' + (bank + 1) + ' · select its pattern', [LOW + whites[bank]])
    }
    const grid = goal.steps[bank]
    const end = finger ? timings[bank].size : endless ? grid.length : goal.start + goal.size
    for (let step = 0; step < end; step++) {
      const { notes, length } = grid[step]
      const prefix = (finger ? 'Key ' + (bank + 1) + ' · ' : '') + 'Step ' + (step + 1) + ' · '
      if (!notes.length) {
        if (endless) add('rest', step, prefix + 'Shift + → alone · rest')
        continue
      }
      if (!endless && step !== work.cursor) add('move', step, 'Release Shift · blue to step ' + (step + 1))
      const names = notes.map((n) => label(n, target.kind, true)).join(' + ')
      add('keys', step, prefix + 'Shift + ' + names, [...notes], endless ? length - 1 : 0)
    }
    snapshots[bank] = structuredClone(work.steps[bank])
  }
  add(
    'release',
    work.cursor,
    goal.hold
      ? 'Release Shift · orange right for HOLD'
      : finger
        ? 'Release Shift · play the white keys'
        : 'Release Shift · hold C to play',
  )
  const playAt = time
  const m = {
    ...target,
    running: false,
    keys: new Map<string, number>(),
    seqIndex: -1,
    fingerTick: -1,
    fingerTriggers: [] as number[],
  }
  const help = finger
    ? 'Use two spare white keys. Start with empty patterns, HOLD off and the cursor at 1 for each. Shift + blue erases steps.'
    : endless
      ? 'Start with an empty Endless sequence and HOLD off. Keep Shift down through the last step.'
      : 'Start with an empty Pattern, HOLD off and blue at 1. Release Shift before turning blue to skip steps.'
  return {
    title: goal.name + ' · Enter the notes',
    setup: run.setup + ' · ' + help,
    request: spec,
    guide: run.guide,
    duration: playAt + run.duration,
    entry,
    playAt,
    run,
    sample(seconds) {
      if (seconds >= playAt) return run.sample(seconds - playAt)
      const move = entry[entryAt(entry, seconds)]
      const { at, until, step, from, bank, contact, lift, kind, notes, extra } = move
      const hit = seconds >= contact,
        down = hit && seconds < lift
      const blue = kind === 'move'
      const delta = clamp(((seconds - at) / (until - at) - 0.09) / 0.51)
      const cursor = blue
        ? Math.round(from + (step - from) * delta * delta * (3 - 2 * delta))
        : hit
          ? move.cursor
          : from
      const grids = snapshots.slice()
      grids[bank] = hit ? move.after : move.before
      if (finger && bank === 0) grids[1] = initial[1]
      let cue = move.cue
      if (extra && hit) {
        const count = clamp(Math.floor((seconds - contact + 1e-6) / 0.62), 0, extra)
        const grid = (grids[bank] = move.after.slice())
        grid[step] = { ...grid[step], length: 1 + count }
        if (seconds >= contact + 0.36)
          cue =
            'Keep Shift and notes down · → ' +
            (extra > 1 ? clamp(Math.round((seconds - contact) / 0.62), 1, extra) + ' of ' + extra : 'once')
      }
      m.seq = { ...work, ...timings[bank], cursor, steps: grids, finger: bank }
      m.shift = seconds >= (move.shiftFrom ?? Infinity) && seconds < (move.shiftTo ?? -1)
      m.keys.clear()
      if (down) notes.forEach((n, i) => m.keys.set(String(i), n))
      m.current = notes[0] ?? (kind === 'release' ? last : target.current)
      return { state: m, cue, dial: blue ? 0 : undefined, entry: move }
    },
  }
}
