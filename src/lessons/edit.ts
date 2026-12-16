import { passage, type Passage, type StudyWork } from './types'
import { beatRound, schoolPatch } from './passage'
import { clamp } from '../lib/music'
import { makeLocal } from './local'

import { snap } from './grid'
type Event = Passage['hits'][number]
export function checkedEdit(target: Passage, hits: Event[]) {
  const sorted = hits
    .map((h) => {
      const beat = clamp(beatRound(h.beat), 0, target.beats - 0.015625)
      return { ...h, beat, length: clamp(beatRound(h.length), 0.015625, target.beats - beat) }
    })
    .sort((a, b) => a.beat - b.beat)
  const data = passage.safeParse({ ...target, hits: sorted })
  if (!data.success) throw Error('Keep 1–96 notes inside this passage.')
  for (let i = 0; i < sorted.length; i++) {
    const h = sorted[i],
      others = sorted.slice(0, i)
    if (others.some((v) => v.note === h.note && Math.abs(v.beat - h.beat) < 0.0001))
      throw Error('This key already plays at that time. Choose a new key or move the note.')
    if (
      others.filter((v) => v.beat + Math.min(v.length, target.kind === 'drum' ? 0.125 : 32) > h.beat + 0.01)
        .length >= 6
    )
      throw Error('The OP-1 has six voices. Try a shorter note or a different beat.')
  }
  return data.data
}
export function simplifyPassage(t: Passage) {
  const hits = snap(t.hits, t.beats, 2, t.kind === 'drum').map(({ note, beat, limit }) => ({
    ...note,
    beat,
    length: Math.min(note.length, limit),
  }))
  return checkedEdit(t, hits)
}
export function selectSound(t: Passage, patch: number, factory?: Passage['factory']) {
  return { ...t, patch, factory, alternate: patch === t.alternate ? t.patch : t.alternate }
}
export function updateTarget(work: StudyWork, target: Passage): StudyWork {
  const sound =
    target.patch !== work.target.patch ||
    JSON.stringify(target.factory) !== JSON.stringify(work.target.factory)
  const changed =
    target.octave !== work.target.octave || JSON.stringify(target.hits) !== JSON.stringify(work.target.hits)
  const changes = [...work.source.changes]
  if (changed && !changes.includes('Notes or register edited by you.'))
    changes.push('Notes or register edited by you.')
  if (changed && work.target.hits.length > target.hits.length) {
    const removed = work.target.hits.length - target.hits.length
    const text = removed + (removed === 1 ? ' note left out.' : ' notes left out.')
    if (!changes.includes(text)) changes.push(text)
  }
  if (target.bpm !== work.target.bpm && !changes.includes('Practice tempo changed.'))
    changes.push('Practice tempo changed.')
  const source = { ...work.source, changes: changes.slice(-16) }
  if (changed && source.join) source.join = { ...source.join, repeated: false }
  const alternate = schoolPatch(target, target.alternate)
  return {
    ...work,
    target,
    source,
    outline: {
      ...work.outline,
      ...(changed && work.author === 'Local'
        ? {
            ...makeLocal({ question: '', role: work.role, prepared: { target, source } }).outline,
            title: work.outline.title,
          }
        : {}),
      ...(sound
        ? {
            patchWhy:
              'Your choice is ' +
              schoolPatch(target).name +
              ' on ' +
              schoolPatch(target).engine +
              '. Compare the attack and the tail with ' +
              alternate.name +
              '.',
          }
        : {}),
    },
    screens: work.screens.filter((s) => !sound || s.screen !== schoolPatch(work.target).engine),
  }
}
