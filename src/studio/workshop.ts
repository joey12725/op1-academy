import {
  barCount,
  makeSection,
  initialPlan,
  type LoopSource,
  type Plan,
  type Section,
} from '../audio/arrange'
import { clamp } from '../lib/music'

export type Sketch = { source: LoopSource; plan: Plan; version?: Section[] }
export const blank = (source: LoopSource): Sketch => ({ source, plan: initialPlan(source.bars) })
// The final cue moves from the stop to the start of the live answer.
// The bass and beat play the same four bars, without the recorded hook.
export function withLiveEnding(plan: Plan, bars: number): Plan {
  if (plan.sections.some((s) => s.liveEnding)) return plan
  const ending: Section = { ...makeSection('Ending', bars), mute: [0], liveEnding: true }
  const sections = [...plan.sections, ending]
  const cues = alignCues(plan, sections)
  if (!cues[3].text.trim()) {
    cues[3] = { bar: barCount(plan.sections) + 1, text: 'Play the hook with a new ending' }
  }
  return { ...plan, sections, cues }
}
export function endingStart(sections: Section[]) {
  const index = sections.findIndex((s) => s.liveEnding && s.mute.includes(0) && s.move !== 'rest')
  return index < 0 ? undefined : barCount(sections.slice(0, index)) + 1
}
export function cueBars(sections: Section[]) {
  const count = barCount(sections),
    leave = sections[0].bars + 1
  return [
    1,
    Math.min(leave, count),
    Math.min(leave + (sections[1]?.bars ?? 0), count),
    endingStart(sections) ?? count + 1,
  ]
}
export function alignCues(plan: Plan, sections: Section[]) {
  const old = cueBars(plan.sections),
    next = cueBars(sections)
  return plan.cues.map((cue, i) => ({
    ...cue,
    bar: cue.bar === old[i] ? next[i] : clamp(cue.bar, 1, barCount(sections) + 1),
    text:
      i === 3 && cue.text === 'Play the hook with a new ending' && !endingStart(sections) ? '' : cue.text,
  }))
}
export function tappedBars(taps: number[], length: number) {
  if (taps.length < 2 || length <= 0) return
  const deltas = taps
    .slice(1)
    .map((v, i) => v - taps[i])
    .sort((a, b) => a - b)
  const period = deltas[Math.floor(deltas.length / 2)] / 1000
  if (period < 0.45 || period > 10) return
  return clamp(Math.round(length / period), 1, 32)
}
export function changeMission(draft: Sketch, mission: number, goal = '') {
  const fresh = mission === 5 ? blank(draft.source) : draft
  const next = {
    ...fresh.plan,
    mission,
    peeked: false,
    hidden: mission === 5,
    turn: '',
    action: '',
    rating: undefined,
  }
  if (mission === 5) {
    next.aim = ''
    next.prediction = ''
    next.reflection = ''
    next.next = ''
    next.cues = next.cues.map((v) => ({ ...v, text: '' }))
    next.attempts = draft.plan.attempts
    next.location = 'hardware'
    next.waiting = true
    next.coldSource = undefined
    next.lastPerformance = undefined
  } else {
    next.waiting = false
    next.coldSource = undefined
    if (goal) next.aim = goal
  }
  return { ...fresh, plan: next }
}
export function applyBorrowedMove(list: Section[], idea: string) {
  return list.map((s, i) => {
    if (i !== 1) return s
    if (idea === 'Brighter') return { ...s, move: 'dark' as const }
    if (idea === 'Busier') return { ...s, move: 'repeat' as const, amount: 0.5 }
    if (idea === 'Returned' || idea === 'Left') return { ...s, move: 'gap' as const, amount: 2 }
    return s
  })
}
export const cueActions = [
  ['Start Tape on one', 'Play the hook alone', 'Let the first sample ring'],
  ['Lower track 2 with green in Mixer T1', 'Hold 4 in Tape for a break', 'Leave two beats of space'],
  ['Restore the level in Mixer T1', 'Release 4 on one', 'Play one low note'],
  ['Let the sound ring, then stop Album', 'Stop Tape on one', 'End with a single hit'],
]
export function plannedCue(plan: Plan, bar: number) {
  const cues = plan.cues.filter((c) => c.text.trim() && c.bar >= bar).sort((a, b) => a.bar - b.bar)
  return cues[0]
}
// A study or a set of stems keeps one identity across Save as, renames and re-imports.
// This is only a memory aid for the cold challenge. It never validates authorship.
export function sourceKey(s: LoopSource): string {
  if (s.origin) return s.origin
  if (!s.id.startsWith('file:') && s.id !== 'tape') return s.id
  let hash = 2166136261
  for (const { mono, rate } of s.stems) {
    hash = Math.imul(hash ^ mono.length, 16777619) ^ rate
    const step = Math.max(1, Math.floor(mono.length / 4096))
    for (let i = 0; i < mono.length; i += step)
      hash = Math.imul(hash ^ Math.round(mono[i] * 32768), 16777619)
  }
  return 'audio:' + (hash >>> 0).toString(36)
}

export function setBars(d: Sketch, bars: number): Sketch {
  const sections = d.plan.sections.map((v) => (v.bars === d.source.bars ? { ...v, bars } : v))
  return {
    ...d,
    source: { ...d.source, bars },
    plan: { ...d.plan, sections, cues: alignCues(d.plan, sections) },
  }
}
/** Keep the unedited listening reference silent on the additional track.
 * Without this, the learner hears the new answer in A as well as in B. */
export function addAnswer(d: Sketch, part: LoopSource['stems'][number], section: number): Sketch {
  const index = d.source.stems.length
  if (index >= 4 || !d.plan.sections[section]) return d
  const muted = (s: Section) => ({ ...s, mute: [...s.mute, index] })
  const incoming = { ...part, offset: d.source.start }
  return {
    source: { ...d.source, stems: [...d.source.stems, incoming] },
    plan: { ...d.plan, sections: d.plan.sections.map((v, i) => (i === section ? v : muted(v))) },
    version: (d.version ?? d.plan.sections).map(muted),
  }
}
/** Remove only a working layer. Re-index every mute, including the earlier
 * comparison. The take library and any named original stay unchanged. */
export function withoutLayer(d: Sketch, index: number): Sketch {
  if (d.source.stems.length < 2 || !d.source.stems[index]) return d
  const drop = (s: Section) => ({
    ...s,
    mute: s.mute.filter((i) => i !== index).map((i) => (i > index ? i - 1 : i)),
  })
  return {
    source: { ...d.source, stems: d.source.stems.filter((_, i) => i !== index) },
    plan: { ...d.plan, sections: d.plan.sections.map(drop) },
    version: d.version?.map(drop),
  }
}
