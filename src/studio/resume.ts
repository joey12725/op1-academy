import { mediaStore, read, write } from '../lib/storage'
import type { Sketch } from './workshop'
type Draft = Omit<Sketch, 'source'> & { source: Omit<Sketch['source'], 'stems'>; media: string }
type Stems = Sketch['source']['stems']
const slot = 'arrange:active'
let pending: Promise<void> = Promise.resolve()
let last: Stems | undefined
let job = 0

// Large PCM arrays live in IndexedDB. Store the writing and section edits
// separately so typing a prediction never copies six minutes of audio.
export async function saveWorking(d: Sketch) {
  const {
    source: { stems, ...source },
    ...plan
  } = d
  const ticket = ++job
  const save = async () => {
    if (ticket !== job) return
    const prev = read<Draft | null>(slot, null)
    let media = prev?.media
    if (!media || last !== stems) {
      media = 'arrange:audio:' + crypto.randomUUID()
      await mediaStore(media, stems)
    }
    if (!write(slot, { ...plan, source, media })) {
      if (prev?.media !== media) await mediaStore(media, null)
      throw new Error('Draft storage full')
    }
    last = stems
    if (prev && media !== prev.media) await mediaStore(prev.media, null)
  }
  pending = pending.catch(() => {}).then(save)
  return pending
}
export async function loadWorking() {
  await pending.catch(() => {})
  const prev = read<Draft | null>(slot, null)
  if (!prev) return
  const { source, media, ...plan } = prev
  const stems = await mediaStore<Stems>(media)
  if (!stems) return
  last = stems
  return { ...plan, source: { ...source, stems } }
}
type Entry = { id: string; name: string; date: number }
const listed = () => read<Entry[]>('arrangementIndex', [])
function pendingSketch() {
  const prev = read<Draft | null>(slot, null)
  if (!prev) return
  const plan = prev.plan
  const untouched =
    prev.source.id === 'demo' &&
    prev.source.name === 'Pocket study' &&
    prev.source.start === 0 &&
    prev.source.bars === 4 &&
    !prev.version &&
    !plan.aim &&
    !plan.prediction &&
    !plan.reflection &&
    !plan.next &&
    !plan.attempts.length &&
    plan.cues.every((c) => !c.text) &&
    plan.sections.length === 3 &&
    plan.sections.every(
      (s, i) =>
        s.bars === prev.source.bars &&
        !s.mute.length &&
        s.move === 'full' &&
        s.name === ['Groove', 'Leave', 'Return'][i] &&
        s.energy === undefined &&
        s.tension === undefined &&
        !s.note,
    )
  if (untouched) return
  return prev
}
export const workingName = () => pendingSketch()?.source.name
// Keep a named version of the current sketch before replacing it from a
// lesson. Wait for PCM and plan writes first. On failure leave both alone.
export async function protectWorking() {
  await pending
  const prev = pendingSketch()
  if (!prev) return
  const old = read<{ stamp: string; id: string } | null>('arrange:preserved', null)
  const stamp = JSON.stringify(prev)
  if (old?.stamp === stamp && listed().some((p) => p.id === old.id)) return old.id
  const item = await loadWorking()
  if (!item) throw Error('The previous sketch could not be read. Reopen Arrange and save it first.')
  const { sourceKey } = await import('./workshop')
  if (item.source.id.startsWith('project:')) {
    const named = await mediaStore<Sketch>('arrangement:' + item.source.id)
    const summary = ({ source: { stems, ...source }, ...plan }: Sketch) =>
      JSON.stringify({
        source,
        plan,
        stems: stems.map(({ mono, ...s }) => ({ ...s, length: mono.length })),
      })
    if (named && summary(item) === summary(named)) return item.source.id
  }
  const id = 'project:' + crypto.randomUUID()
  const copy = { ...item, source: { ...item.source, id, origin: sourceKey(item.source) } }
  const key = 'arrangement:' + id
  await mediaStore(key, copy)
  if (!write('arrangementIndex', [{ id, date: Date.now(), name: item.source.name }, ...listed()])) {
    await mediaStore(key, null)
    throw Error('Could not keep the current sketch. Free some storage or save it from Arrange first.')
  }
  write('arrange:preserved', { id, stamp })
  return id
}
