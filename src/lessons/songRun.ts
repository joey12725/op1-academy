import { pulseGrid } from '../lib/meter'
import { beatRound } from './passage'
import type { PersonalStudy, Passage, Companion } from './types'

export type RunSection = {
  lesson: string
  at: number
  bars: number
  source: number
  repeated: boolean
}
export type SongRun = {
  sections: RunSection[]
  parts: Companion[]
  target: Passage
  bar: number
  jumped: boolean
  earlierChange?: string
}
const close = (a: number, b: number) => Math.abs(a - b) < 0.00002

function address(s: PersonalStudy) {
  const {
    source: { bar, bars, join, scorePlan },
    target,
  } = s
  const pulse = pulseGrid(target.meter).bar
  if (!bar || !bars || !scorePlan || !close(bars * pulse, target.beats) || (join && join.barsA >= bars))
    return
  const order = Array.from({ length: bars }, (_, i) =>
    join && i >= join.barsA ? join.barB + i - join.barsA : bar + i,
  )
  if (order.some((x) => x > scorePlan.total)) return
  return { order, plan: scorePlan, pulse }
}

// A part made by switching from melody to drums can refer to the same
// source bars. It is not a continuation of that melody.
export function samePart(earlier: PersonalStudy, later: PersonalStudy) {
  const a = address(earlier),
    b = address(later)
  if (!a || !b || earlier.target.kind !== later.target.kind) return false
  return (
    a.plan.digest === b.plan.digest &&
    a.plan.track === b.plan.track &&
    a.plan.total === b.plan.total &&
    a.plan.keys === b.plan.keys &&
    a.plan.offset === b.plan.offset &&
    (earlier.target.meter ?? '4/4') === (later.target.meter ?? '4/4') &&
    earlier.target.transpose === later.target.transpose &&
    earlier.target.octave === later.target.octave
  )
}

// A re-recording can use an edited lesson with the same part and register.
// recoverControls also verifies the exact sections and band against the take.
export function playableEdition(lesson: string, library: PersonalStudy[]) {
  const exact = library.find((s) => s.id === lesson)
  if (!exact?.archived) return exact
  return library.find((s) => !s.archived && s.family === exact.family && samePart(exact, s))
}

function follows(parent: PersonalStudy, child: PersonalStudy) {
  if (!samePart(parent, child) || !child.source.join) return false
  const n = child.source.join.barsA
  const before = address(parent)!.order.slice(-n)
  const after = address(child)!.order
  return before.length === n && before.every((x, i) => x === after[i])
}

// All takes retain their own accompaniment. Only a NEW run can follow
// a newer edition of an earlier lesson, and only over the very same bars.
export function previousLesson(
  s: PersonalStudy,
  byId: Map<string, PersonalStudy>,
  active: Map<string, PersonalStudy>,
) {
  const ref = s.source.join?.previous
  const exact = ref && byId.get(ref)
  if (!exact || !follows(exact, s)) return
  const edited = exact.archived && active.get(exact.family)
  if (edited && follows(edited, s) && address(edited)!.order.join(',') === address(exact)!.order.join(','))
    return edited
  return exact
}

type Note = { note: number; beat: number; length: number }
function joinNotes<T extends Note>(before: T[], after: T[], cut: number, pitched: boolean, pad = false) {
  // The new window owns the overlap. A clipped note at the left edge
  // of a backing part can be the rest of a held pad from the old window.
  const notes = before.filter((h) => h.beat < cut)
  const held = pitched ? notes.filter((h) => h.beat + h.length > cut + 0.00001) : []
  for (const h of after) {
    const beat = beatRound(cut + h.beat)
    const prior = held.findIndex((n) => n.note === h.note)
    if (prior >= 0) {
      const n = held.splice(prior, 1)[0]
      if (pad && !h.beat) {
        n.length = beatRound(beat + h.length - n.beat)
        continue
      }
      n.length = Math.min(n.length, beatRound(beat - n.beat))
    }
    notes.push({ ...h, beat })
  }
  return notes
}

export function songRun(last: PersonalStudy, library: PersonalStudy[]): SongRun | undefined {
  if (!last.source.join || !address(last)) return
  const byId = new Map(library.map((row) => [row.id, row]))
  const active = new Map(library.filter((row) => !row.archived).map((row) => [row.family, row]))
  const lineage = [last]
  const seen = new Set([last.id])
  let earlierChange: string | undefined
  let here = last
  while (here.source.join?.previous) {
    const parent = previousLesson(here, byId, active)
    if (!parent) {
      earlierChange = 'An earlier lesson is missing or uses a different part, key or meter. Start here.'
      break
    }
    if (seen.has(parent.id) || lineage.length >= 256) return
    lineage.push(parent)
    seen.add(parent.id)
    here = parent
  }
  if (lineage.length === 1) return
  const [first, ...rest] = lineage.reverse()
  const { pulse: bar, order } = address(first)!
  const sections: RunSection[] = []
  if (first.source.join) {
    const j = first.source.join
    sections.push({ lesson: first.id, at: 0, bars: j.barsA, source: order[0], repeated: false })
    sections.push({
      lesson: first.id,
      at: j.barsA * bar,
      bars: order.length - j.barsA,
      source: j.barB,
      repeated: j.repeated,
    })
  } else sections.push({ lesson: first.id, at: 0, bars: order.length, source: order[0], repeated: false })
  let beats = first.target.beats
  let hits = first.target.hits.map((n) => ({ ...n }))
  const tracks = new Map(
    (first.source.companions ?? []).map((p) => [p.part, { ...p, hits: p.hits.map((h) => ({ ...h })) }]),
  )
  for (const s of rest) {
    const j = s.source.join!
    const cut = beatRound(beats - j.barsA * bar)
    if (cut < 0) return
    hits = joinNotes(hits, s.target.hits, cut, s.target.kind !== 'drum')
    const next = s.source.companions ?? []
    for (const p of next) {
      const old = tracks.get(p.part)
      if (old && (old.role !== p.role || old.program !== p.program)) return
      tracks.set(p.part, { ...p, hits: joinNotes(old?.hits ?? [], p.hits, cut, p.role !== 'Drums', true) })
    }
    sections.push({
      lesson: s.id,
      at: beats,
      bars: s.source.bars! - j.barsA,
      source: j.barB,
      repeated: j.repeated,
    })
    beats = beatRound(cut + s.target.beats)
    if (beats > 2048 || hits.length > 12000 || tracks.size > 3) return
  }
  const parts = [...tracks.values()].filter((p) => p.hits.length)
  if (parts.some((p) => p.hits.length > 12000)) return
  const jumped = sections.some(
    (s, i) => i > 0 && s.source !== sections[i - 1].source + sections[i - 1].bars,
  )
  return { target: { ...last.target, beats, hits }, bar, parts, sections, jumped, earlierChange }
}

export function sectionLabel(s: RunSection) {
  return s.bars === 1 ? 'Bar ' + s.source : 'Bars ' + s.source + '–' + (s.source + s.bars - 1)
}

export function changeCue(parts: Companion[], split: number, bar: number) {
  const present = (p: Companion, beat: number) =>
    p.hits.some((h) => h.beat < beat + bar && h.beat + h.length > beat + 0.001)
  const entering = parts.find((p) => !present(p, split - bar) && present(p, split))
  const leaving = parts.find((p) => present(p, split - bar) && !present(p, split))
  const change = entering ?? leaving
  if (!change) return
  const plural = change.role === 'Drums' || change.role === 'Chords'
  return (
    change.role + (entering ? (plural ? ' come in' : ' comes in') : plural ? ' drop out' : ' drops out')
  )
}
// Keep independent branches and roles separate. A linked passage
// is still reachable for practice even when its song has moved on.
export function songGroups(library: PersonalStudy[]) {
  const available = library.filter((s) => !s.archived)
  const byId = new Map(library.map((row) => [row.id, row]))
  const byFamily = new Map(available.map((row) => [row.family, row]))
  const next = new Map<string, PersonalStudy>()
  for (const s of available) {
    const prev = previousLesson(s, byId, byFamily)
    if (prev && !prev.archived && prev.id !== s.id) next.set(s.id, prev)
  }
  const parents = new Set(Array.from(next.values(), (p) => p.id))
  const included = new Set<string>()
  const groups: { current: PersonalStudy; prior: PersonalStudy[] }[] = []
  for (const current of available) {
    if (parents.has(current.id)) continue
    included.add(current.id)
    const prior: PersonalStudy[] = []
    for (let prev = next.get(current.id); prev && !included.has(prev.id); prev = next.get(prev.id)) {
      included.add(prev.id)
      prior.push(prev)
    }
    groups.push({ current, prior })
  }
  for (const s of available) if (!included.has(s.id)) groups.push({ current: s, prior: [] })
  return groups
}
