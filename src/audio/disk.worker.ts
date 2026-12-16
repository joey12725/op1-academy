import { inspectDiskPart } from './disk'

self.onmessage = async ({ data }: { data: File }) => {
  try {
    const result = await inspectDiskPart(data)
    self.postMessage(result, { transfer: [result.peaks.buffer] })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not open the AIFF.' })
  }
}
