import { importUpdate } from './factoryArchive'
self.onmessage = async ({ data }: { data: { file: File; drawings: boolean } }) => {
  try {
    const { items, panels } = await importUpdate(
      new Uint8Array(await data.file.arrayBuffer()),
      data.drawings,
    )
    const transfer = items.flatMap(({ sample }) => (sample ? [sample.mono.buffer as ArrayBuffer] : []))
    self.postMessage({ items, panels }, { transfer })
  } catch (e) {
    self.postMessage({ error: (e as Error).message || 'Could not read this update.' })
  }
}
