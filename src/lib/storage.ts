export const hosted = import.meta.env?.VITE_ACADEMY_HOSTED === '1'
let namespace = ''
let changed: ((key: string) => void) | undefined
// Switch only before the instrument and its stores are created. Guest keys keep
// their original names so local installs retain their existing media.
export function selectStorage(uid: string, notify?: (key: string) => void) {
  if (db) void db.then((connection) => connection.close()).catch(() => {})
  db = undefined
  namespace = uid
  changed = notify
}
export function accountHeaders(): Record<string, string> {
  return namespace ? { 'X-Academy-User': namespace } : {}
}
export function markChanged(name: string) {
  changed?.(name)
}
export function scoped(name: string) {
  return namespace ? name + '.' + namespace : name
}
export function read<T>(name: string, fallback: T): T {
  try {
    const s = localStorage.getItem(scoped('op1.academy') + '.' + name)
    return s === null ? fallback : JSON.parse(s)
  } catch {
    return fallback
  }
}
export function write(name: string, data: unknown) {
  try {
    localStorage.setItem(scoped('op1.academy') + '.' + name, JSON.stringify(data))
    changed?.(name)
    return true
  } catch {
    return false
  }
}
let db: Promise<IDBDatabase> | undefined
async function openDatabase() {
  db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(scoped('op1-academy'), 1)
    request.onupgradeneeded = () => request.result.createObjectStore('media')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      db = undefined
      reject(request.error)
    }
  })
  return db
}
export async function mediaStore<T>(key: string, value?: T | null): Promise<T | undefined> {
  const connection = await openDatabase()
  return new Promise((resolve, reject) => {
    const store = connection
      .transaction('media', value === undefined ? 'readonly' : 'readwrite')
      .objectStore('media')
    const req =
      value === undefined ? store.get(key) : value === null ? store.delete(key) : store.put(value, key)
    store.transaction.oncomplete = () => resolve(value === undefined ? req.result : undefined)
    store.transaction.onabort = () => reject(store.transaction.error)
  })
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(blob)
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
/** Keep the list of performances, notes and clips together, even across tabs.
 * A failed write (including running out of disk space) leaves no partial take. */
export async function updateMediaIndex<T>(
  index: string,
  initial: T[],
  edit: (current: T[], store: IDBObjectStore) => T[],
) {
  const db = await openDatabase()
  return new Promise<T[]>((resolve, reject) => {
    const tx = db.transaction('media', 'readwrite')
    const store = tx.objectStore('media')
    let next: T[]
    const request = store.get(index)
    request.onsuccess = () => {
      try {
        next = edit(request.result ?? initial, store)
        if (next !== request.result) store.put(next, index)
      } catch (error) {
        tx.abort()
        reject(error)
      }
    }
    tx.oncomplete = () => {
      resolve(next)
      if (next !== request.result) changed?.(index)
    }
    tx.onabort = () => reject(tx.error ?? new Error('Could not save your takes on this device.'))
  })
}
type StoredClip = Blob | { data: ArrayBuffer; type: string }
let supportsBlobs: Promise<boolean> | undefined
// Some private WebKit sessions accept ordinary IndexedDB values but reject
// Blob writes. Probe once and keep the same file bytes in either case.
export async function packClip(clip: Blob): Promise<StoredClip> {
  supportsBlobs ??= (async () => {
    const key = 'blob-probe:' + crypto.randomUUID()
    try {
      await mediaStore(key, new Blob(['test']))
      const result = await mediaStore<Blob>(key)
      return result instanceof Blob && result.size === 4
    } catch {
      return false
    } finally {
      await mediaStore(key, null).catch(() => {})
    }
  })()
  return (await supportsBlobs) ? clip : { data: await clip.arrayBuffer(), type: clip.type }
}
export async function readClip(id: string) {
  const clip = await mediaStore<StoredClip>('take:' + id)
  return !clip || clip instanceof Blob ? clip : new Blob([clip.data], { type: clip.type })
}
