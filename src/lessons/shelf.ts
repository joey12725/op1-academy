import { create } from 'zustand'
import type { CameraFrame } from '../audio/signal'
import { personalPath, type Lesson } from '../course/course'
import { playableHands } from '../lib/handPlan'
import { markChanged, scoped, mediaStore, updateMediaIndex, packClip } from '../lib/storage'
import { personalSchema, type PersonalStudy, type StudyWork } from './types'

const index = 'lessons.index'
export const useShelf = create<{ studies: PersonalStudy[] }>(() => ({ studies: [] }))
let channel: BroadcastChannel | undefined
export function practiceLesson(record: PersonalStudy): Lesson {
  const { target, outline, role } = record
  const sample = ['sample', 'melodicSample', 'radio', 'resample', 'layerSample'].includes(outline.recipe)
  const project = sample ? 1 : role === 'Bass' ? 2 : role === 'Drums' ? 0 : role === 'Arrangement' ? 5 : 3
  return {
    id: record.id,
    personal: record,
    title: outline.title,
    bpm: target.bpm,
    phrase: playableHands({
      meter: target.meter,
      beats: target.beats,
      kind: target.kind,
      hits: target.hits,
    }),
    project,
    order: 1,
    advanced: false,
    genre: outline.genre,
    skill: outline.skill,
    idea: outline.idea,
    tryIt: outline.tryIt,
    takeA: outline.takeA,
    takeB: outline.takeB,
    clip: sample
      ? 'sampling'
      : role === 'Drums'
        ? 'anatomy'
        : role === 'Sound'
          ? 'engines'
          : role === 'Arrangement'
            ? 'tape'
            : 'melody',
    recipe: outline.recipe,
  }
}
function publish(rows: PersonalStudy[]) {
  // Do not remount a running lesson if a different tab adds to the shelf.
  const current = new Map(personalPath.map((l) => [l.id, l]))
  const items = rows.map((row) => {
    const old = current.get(row.id)
    return old && JSON.stringify(old.personal) === JSON.stringify(row) ? old : practiceLesson(row)
  })
  personalPath.splice(0, personalPath.length, ...items)
  useShelf.setState({ studies: rows })
}
export async function restoreLessons() {
  const refresh = async () => {
    const raw = await mediaStore<unknown[]>(index)
    const list = Array.isArray(raw)
      ? raw.flatMap((v) => {
          const check = personalSchema.safeParse(v)
          return check.success ? [check.data] : []
        })
      : []
    publish(list)
    if (raw && list.length !== raw.length) throw Error('An older lesson could not be opened.')
  }
  await refresh()
  if (typeof BroadcastChannel !== 'undefined' && !channel) {
    channel = new BroadcastChannel(scoped('op1.academy.my-lessons'))
    channel.onmessage = () => void refresh().catch(() => {})
  }
}
async function change(edit: (saved: PersonalStudy[], store: IDBObjectStore) => PersonalStudy[]) {
  const rows = await updateMediaIndex<PersonalStudy>(index, [], edit)
  publish(rows)
  channel?.postMessage('changed')
}

const transient = new Map<string, Blob>()
export function previewReference(family: string, clip?: Blob) {
  if (!clip) return
  transient.delete(family)
  transient.set(family, clip)
  while (transient.size > 6) transient.delete(transient.keys().next().value!)
}
export function sameMusic(a: StudyWork, b: StudyWork) {
  const events = ({ kind, beats, hits, octave, meter }: StudyWork['target']) => [
    kind,
    meter,
    beats,
    octave,
    hits.map((h) => [h.note, h.beat, h.length]),
  ]
  return JSON.stringify(events(a.target)) === JSON.stringify(events(b.target))
}
export function selectedPictures(frames: CameraFrame[]) {
  if (frames.length <= 3) return frames
  return [frames[0], frames[Math.floor(frames.length / 2)], frames[frames.length - 1]]
}
export async function picturesFor(record: PersonalStudy) {
  return record.audioRef
    ? ((await mediaStore<CameraFrame[]>('reference:pictures:' + record.audioRef)) ?? [])
    : []
}
export async function forgetPictures(record: PersonalStudy) {
  await change((rows, store) => {
    for (const row of rows)
      if (row.family === record.family && row.audioRef) store.delete('reference:pictures:' + row.audioRef)
    return rows
  })
}
export async function saveStudy(
  work: StudyWork,
  previous?: PersonalStudy,
  reference?: Blob,
  copy = false,
  pictures?: CameraFrame[],
) {
  const inPlace = previous && !copy && sameMusic(previous, work)
  const id = inPlace ? previous!.id : 'my-' + crypto.randomUUID()
  const family = copy ? id : (previous?.family ?? id)
  const media = reference ?? (copy && previous?.audioRef ? await referenceFor(previous) : undefined)
  const audioRef = media ? crypto.randomUUID() : copy ? undefined : previous?.audioRef
  const clip = media ? await packClip(media) : undefined
  const images = pictures ?? (copy && previous?.audioRef ? await picturesFor(previous) : [])
  const current = personalSchema.parse({
    ...work,
    schema: 1,
    id,
    savedAt: Date.now(),
    version: 1,
    family,
    archived: inPlace ? previous?.archived : false,
    prior: copy ? undefined : inPlace ? previous?.prior : previous?.id,
    audioRef,
    matchedAt: inPlace ? previous?.matchedAt : undefined,
    undo:
      inPlace && previous
        ? {
            author: previous.author,
            outline: previous.outline,
            screens: previous.screens,
            patch: previous.target.patch,
            factory: previous.target.factory,
            alternate: previous.target.alternate,
            bpm: previous.target.bpm,
            changes: previous.source.changes,
          }
        : undefined,
  })
  await change((rows, store) => {
    if (clip) {
      store.put(clip, 'reference:' + audioRef)
      if (images.length) store.put(selectedPictures(images), 'reference:pictures:' + audioRef)
    }
    if (inPlace) {
      const existing = rows.find((r) => r.id === id)
      if (!existing || existing.savedAt !== previous?.savedAt)
        throw Error('The lesson changed in another tab. Reopen it or save a copy.')
      current.version = existing.version
      current.audioRef = existing.audioRef
      current.matchedAt = existing.matchedAt
      current.archived = existing.archived
      return [current, ...rows.filter((r) => r.id !== id)]
    }
    current.version = 1 + rows.reduce((max, r) => (r.family === family ? Math.max(max, r.version) : max), 0)
    return [current, ...rows.map((r) => (r.family === family ? { ...r, archived: true } : r))]
  })
  if (previous && !current.audioRef) previewReference(family, transient.get(previous.family))
  return current
}
export async function undoLessonEdit(s: PersonalStudy) {
  const undo = s.undo
  if (!undo) return s
  const { author, outline, screens, changes, patch, factory, alternate, bpm } = undo
  return saveStudy(
    {
      ...s,
      author,
      outline,
      screens,
      target: { ...s.target, patch, factory, alternate, bpm },
      source: { ...s.source, changes },
    },
    s,
  )
}
export async function updateStudy(id: string, update: Pick<PersonalStudy, 'archived' | 'matchedAt'>) {
  await change((rows) => {
    const family = rows.find((r) => r.id === id)?.family
    return rows.map((s) =>
      s.id === id
        ? personalSchema.parse({ ...s, ...update })
        : update.archived === false && family === s.family
          ? { ...s, archived: true }
          : s,
    )
  })
}
export async function restoreVersion(newer: PersonalStudy, previous: PersonalStudy) {
  if (newer.family !== previous.family || newer.id === previous.id) return
  await updateStudy(previous.id, { archived: false })
}
export async function referenceFor(record: PersonalStudy) {
  if (!record.audioRef) return transient.get(record.family)
  const value = await mediaStore<Awaited<ReturnType<typeof packClip>>>('reference:' + record.audioRef)
  return !value || value instanceof Blob ? value : new Blob([value.data], { type: value.type })
}
export async function keepReference(record: PersonalStudy, blob: Blob) {
  const key = crypto.randomUUID(),
    clip = await packClip(blob)
  await change((rows, store) => {
    store.put(clip, 'reference:' + key)
    return rows.map((r) => (r.family === record.family && !r.audioRef ? { ...r, audioRef: key } : r))
  })
  transient.delete(record.family)
}
export async function forgetReference(record: PersonalStudy) {
  transient.delete(record.family)
  await change((rows, store) => {
    const keys = new Set(rows.filter((r) => r.family === record.family).map((r) => r.audioRef))
    for (const id of keys)
      if (id && !rows.some((r) => r.family !== record.family && r.audioRef === id)) {
        store.delete('reference:' + id)
        store.delete('reference:pictures:' + id)
      }
    return rows.map((r) => (r.family === record.family ? { ...r, audioRef: undefined } : r))
  })
}
export function exportedStudies() {
  return useShelf.getState().studies.map((s) => ({ ...s, audioRef: undefined }))
}
// Called inside the take restore transaction. If there is a conflict,
// the local edition, its recordings and its source media stay together.
export function mergeStudies(store: IDBObjectStore, items: PersonalStudy[]) {
  const request = store.get(index)
  request.onsuccess = () => {
    const saved: PersonalStudy[] = request.result ?? []
    const ids = new Set(saved.map((v) => v.id))
    const active = new Set(saved.filter((s) => !s.archived).map((s) => s.family))
    const merged = items
      .filter((s) => !ids.has(s.id))
      .map((s) => {
        const archived = s.archived || active.has(s.family)
        if (!archived) active.add(s.family)
        return { ...s, archived, audioRef: undefined }
      })
    store.put(
      [...saved, ...merged].sort((a, b) => b.savedAt - a.savedAt),
      index,
    )
  }
}
export async function afterMerge() {
  await restoreLessons()
  markChanged(index)
  channel?.postMessage('changed')
}
