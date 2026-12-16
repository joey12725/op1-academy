import { soundLibrary } from './factoryArchive'
self.onmessage = async ({ data }: { data: File }) => {
  try {
    const items = await soundLibrary(new Uint8Array(await data.arrayBuffer()))
    const transfer = items.flatMap(({ sample }) => (sample ? [sample.mono.buffer as ArrayBuffer] : []))
    self.postMessage({ items }, { transfer })
  } catch (e) {
    self.postMessage({ error: (e as Error).message || 'Could not read this update.' })
  }
}
