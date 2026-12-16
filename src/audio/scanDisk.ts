import type { DiskPart, DiskGroup, Envelope } from './disk'
export function scanGroup(group: DiskGroup, signal: AbortSignal, progress: (done: number) => void) {
  return new Promise<DiskPart[]>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const w = new Worker(new URL('./disk.worker.ts', import.meta.url), { type: 'module' })
    const parts: DiskPart[] = []
    const finish = () => {
      w.terminate()
      signal.removeEventListener('abort', abort)
    }
    const fail = (err: unknown) => {
      finish()
      reject(err)
    }
    const abort = () => fail(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    const next = () => {
      progress(parts.length)
      const item = group.items[parts.length]
      if (!item) {
        finish()
        resolve(parts)
        return
      }
      try {
        w.postMessage(item.file)
      } catch (e) {
        fail(e)
      }
    }
    w.onmessage = ({ data }: { data: Envelope | { error: string } }) => {
      const item = group.items[parts.length]
      if ('error' in data) return fail(new Error(item.name + ' · ' + data.error))
      parts.push({ ...item, ...data })
      next()
    }
    w.onerror = () => fail(new Error('The audio reader stopped. Try choosing fewer tracks.'))
    next()
  })
}
