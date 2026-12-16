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
