import { printSections } from './printSections'
import { printBuffers } from './tapeLayout'

self.onmessage = ({ data }: MessageEvent<Parameters<typeof printSections>>) => {
  try {
    const print = printSections(...data)
    self.postMessage({ print }, { transfer: printBuffers(print) })
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : 'Could not prepare this sketch.' })
  }
}
