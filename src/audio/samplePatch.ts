import { engine } from './engine'
import { readDrum, readSynth } from './aiff'
import { patchFor, newPatch } from '../instrument/patches'
import { splitSample } from './crate'
import type { Voice } from '../lib/music'

/** Prepare a patch without changing the active sound while file decoding is in flight. */
export async function prepareSample(
  blob: Blob,
  name: string,
  kind: Voice,
  split: 'whole' | 'equal' | 'hits' = 'hits',
) {
  const hash = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  const id =
    'sample:' +
    kind +
    ':' +
    Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
  const duration = await engine.loadSample(blob, kind, id)
  const data = await blob.slice(0, 65536).arrayBuffer()
  const kit = kind === 'drum' ? readDrum(data, duration) : undefined
  const synth = kind === 'synth' ? readSynth(data, duration) : undefined
  const p =
    kind === 'drum' ? newPatch('Drum', name, [50, 0, 99, 0], [99, 99, 92, 12]) : patchFor('synth', 10)
  p.name = name.slice(0, 32)
  p.source = id
  if (kind === 'drum') {
    const buffer = engine.getSample(id)!
    p.slices = kit ?? splitSample(buffer.getChannelData(0), buffer.sampleRate, split)
  } else if (synth) Object.assign(p, synth)
  return { patch: p, duration, restored: !!(kit || synth) }
}
