import { clamp, label, type Phrase, type Played } from './music'

export type Mark = {
  index: number
  state: 'hit' | 'off' | 'pending' | 'miss'
  error?: number
  held?: number
  finger?: number
}
export type Score = {
  marks: Mark[]
  matched: number
  steady: number
  misses: number
  extra: number
  wrong: number
  median: number
  spread: number
  drift: number
  window: number
  total: number
  early: number
  late: number
  meanHold: number | null
}
export function median(v: number[]) {
  if (!v.length) return 0
  const a = [...v].sort((a, b) => a - b)
  return (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
}
// One-to-one note assignment. Maximize matches, then minimize distance, preserving note order.
// Grouping by pitch lets chord tones arrive in any order.
export function match(expected: number[], actual: number[], edge: number) {
  const n = expected.length,
    m = actual.length,
    width = m + 1
  const cost = new Float64Array((n + 1) * width),
    move = new Uint8Array(cost.length)
  const penalty = edge * (n + m + 1)
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      if (!i && !j) continue
      const k = i * width + j
      const missed = i ? cost[k - width] + penalty : Infinity,
        extra = j ? cost[k - 1] + penalty : Infinity
      const distance = Math.abs(expected[i - 1] - actual[j - 1])
      const hit = i && j && distance <= edge ? cost[k - width - 1] + distance : Infinity
      cost[k] = Math.min(hit, missed, extra)
      move[k] = cost[k] === hit ? 1 : cost[k] === missed ? 2 : 3
    }
  const pairs: [number, number][] = []
  for (let i = n, j = m; i || j;) {
    const step = move[i * width + j]
    if (step === 1) pairs.push([--i, --j])
    else if (step === 2) i--
    else j--
  }
  return pairs
}
export function assess(
  phrase: Phrase,
  played: Played[],
  bpm: number,
  throughMs = Infinity,
  tolerance?: number,
): Score {
  const ms = 60000 / bpm,
    window = tolerance ?? clamp(ms * 0.135, 65, 115)
  const edge = Math.min(ms * 0.48, Math.max(window * 2.45, 180))
  const expected = phrase.hits
  const marks: Mark[] = expected.map((h, index) => ({
    index,
    state: h.beat * ms + edge <= throughMs ? 'miss' : 'pending',
    finger: h.finger,
  }))
  const unmatched = new Set(played.map((_, i) => i))
  const errors: { beat: number; error: number }[] = []
  for (const pitch of new Set(expected.map((h) => h.note))) {
    const ex = expected
      .map((h, i) => ({ ...h, i }))
      .filter((h) => h.note === pitch)
      .sort((a, b) => a.beat - b.beat)
    const ac = played
      .map((h, i) => ({ ...h, i }))
      .filter((h) => h.note === pitch)
      .sort((a, b) => a.at - b.at)
    for (const [ei, ai] of match(
      ex.map((h) => h.beat * ms),
      ac.map((h) => h.at),
      edge,
    )) {
      const goal = ex[ei],
        actual = ac[ai],
        error = actual.at - goal.beat * ms
      const held = actual.duration !== undefined ? actual.duration / (goal.length * ms) : undefined
      marks[goal.i] = {
        ...marks[goal.i],
        state: Math.abs(error) <= window ? 'hit' : 'off',
        error: Math.round(error),
        held,
      }
      unmatched.delete(actual.i)
      errors.push({ beat: goal.beat, error })
    }
  }
  errors.sort((a, b) => a.beat - b.beat)
  const list = errors.map((e) => e.error),
    center = median(list),
    half = Math.floor(list.length / 2)
  const drift = half >= 2 ? median(list.slice(-half)) - median(list.slice(0, half)) : 0
  const durations = marks.map((v) => v.held).filter((n): n is number => n !== undefined)
  const missing = marks.filter((m) => m.state === 'miss')
  const wrong = [...unmatched].filter((i) =>
    missing.some(
      (m) =>
        Math.abs(expected[m.index].beat * ms - played[i].at) <= edge &&
        expected[m.index].note !== played[i].note,
    ),
  ).length
  return {
    marks,
    matched: list.length,
    steady: marks.filter((m) => m.state === 'hit').length,
    misses: missing.length,
    extra: unmatched.size,
    wrong,
    median: Math.round(center),
    spread: Math.round(median(list.map((n) => Math.abs(n - center)))),
    drift: Math.round(drift),
    window: Math.round(window),
    total: expected.length,
    early: list.filter((v) => v < -window).length,
    late: list.filter((v) => v > window).length,
    meanHold: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
  }
}
export type Rescue = 'find' | 'simplify' | 'slower' | 'ear' | 'role' | 'again' | 'create'
export function feedback(
  score: Score,
  phrase: Phrase,
  failures = 0,
  hidden = false,
): { text: string; action: Rescue; label: string } {
  const s = score,
    first = label(phrase.hits[0].note, phrase.kind)
  if (!s.matched && !s.extra)
    return {
      text: 'I didn’t receive any key presses. Try the on-screen keys or check the selected MIDI input. An audio recording can be reviewed separately.',
      action: 'find',
      label: 'Find the keys',
    }
  if (failures >= 2 && (s.matched < s.total * 0.7 || s.steady < s.total * 0.5))
    return {
      text: 'Let me carry the beat. Add just one sound on the last count of each bar. Pick it up again when you feel ready.',
      action: 'role',
      label: 'Trade parts',
    }
  if (s.wrong || s.matched === 0)
    return {
      text:
        'Let’s find the sounds before we add the clock. Start with ' +
        first +
        ' and follow the light at your own pace.',
      action: 'find',
      label: 'Find the keys',
    }
  if (s.misses > s.total * 0.27 && hidden)
    return {
      text: 'Let’s bring back one landmark. Use the first hit of the bar to find your way in, then follow your ear.',
      action: 'again',
      label: 'Show first hit',
    }
  if (s.misses > s.total * 0.27)
    return {
      text: 'Try one part on its own. Play only ' + first + ' and keep counting through the other sounds.',
      action: 'simplify',
      label: 'Isolate ' + first,
    }
  if (Math.abs(s.drift) > s.window * 0.88 && s.matched > 3)
    return {
      text:
        'The second half came in ' +
        (s.drift > 0 ? 'later' : 'earlier') +
        ' than the first. Count the spaces aloud on a slower pass.',
      action: 'slower',
      label: 'Slow down',
    }
  if (s.spread > s.window * 0.55 || s.extra > s.total * 0.28)
    return {
      text: 'Your key presses show the pattern. Let’s spread the beats out a little so you can prepare each move.',
      action: 'slower',
      label: 'Take it slower',
    }
  if (Math.abs(s.median) > s.window && s.matched >= 3)
    return {
      text:
        'Your spacing was consistent. The taps landed about ' +
        Math.abs(s.median) +
        ' ms ' +
        (s.median > 0 ? 'after' : 'before') +
        ' the guide. Check timing calibration before changing your playing.',
      action: 'again',
      label: 'Another pass',
    }
  if (phrase.kind === 'synth' && s.meanHold !== null && s.meanHold < 0.45)
    return {
      text: 'The notes are in place. Try letting each one ring a bit longer so the line connects.',
      action: 'again',
      label: 'Try a longer touch',
    }
  return hidden
    ? {
        text: 'You carried the pattern by ear. Keep its rhythm and change one ending. That’s a first step toward making it yours.',
        action: 'create',
        label: 'Make a version',
      }
    : {
        text:
          'You found ' +
          s.matched +
          ' of ' +
          s.total +
          ' notes. Let’s take the lights away for a pass. You can always bring them back.',
        action: 'ear',
        label: 'Try by ear',
      }
}
