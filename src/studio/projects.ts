import { mediaStore, read, updateMediaIndex, write } from '../lib/storage'
import type { Sketch } from './workshop'

export type Entry = { id: string; name: string; date: number; fingerprint?: string }
const index = 'arrangements.index'
const cache = 'arrangementIndex'
export const keyFor = (id: string) => 'arrangement:' + id
const oldList = () => read<Entry[]>(cache, [])
let listed: Entry[] | undefined
export const readList = () => listed ?? oldList()

// Older libraries have just the synchronous menu. The authoritative index
// now lives in the same transaction as the actual project and its layers.
function mirror(entries: Entry[]) {
  listed = entries
  write(cache, entries)
  return entries
}
export async function refreshProjects() {
  return mirror((await mediaStore<Entry[]>(index)) ?? oldList())
}
export async function saveProject(item: Sketch) {
  const { id, name } = item.source
  if (!id.startsWith('project:')) throw Error('Choose a name for this sketch first.')
  return mirror(
    await updateMediaIndex(index, oldList(), (saved, store) => {
      store.put(item, keyFor(id))
      const prev = saved.find((p) => p.id === id)
      return [
        { id, name, date: Date.now(), fingerprint: prev?.fingerprint },
        ...saved.filter((p) => p.id !== id),
      ]
    }),
  )
}
export async function deleteProject(id: string) {
  return mirror(
    await updateMediaIndex(index, oldList(), (saved, store) => {
      store.delete(keyFor(id))
      return saved.filter((p) => p.id !== id)
    }),
  )
}

export type Recovered = { item: Sketch; fingerprint: string }
// Called in the take restore transaction. A restored draft is a named
// project. Never replace the current workspace, even on the first import.
export function mergeProjects(store: IDBObjectStore, projects: Recovered[], added: Entry[]) {
  const request = store.get(index)
  request.onsuccess = () => {
    try {
      const saved: Entry[] = request.result ?? oldList()
      const ids = new Set(saved.map((p) => p.id))
      const known = new Set(saved.map((p) => p.fingerprint).filter(Boolean))
      for (const { item, fingerprint } of projects) {
        const { id, name } = item.source
        if (ids.has(id) || known.has(fingerprint)) continue
        ids.add(id)
        known.add(fingerprint)
        store.add(item, keyFor(id))
        added.push({ id, name, date: Date.now(), fingerprint })
      }
      if (added.length) store.put([...added, ...saved], index)
    } catch {
      store.transaction.abort()
    }
  }
}
