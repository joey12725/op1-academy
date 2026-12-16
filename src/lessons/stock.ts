import { factoryPreset } from '../instrument/factory'
import { patches, type Patch } from '../instrument/patches'
import type { Passage } from './types'

// Listening suggestions for the original OS, in Academy patch order. The
// matching engine is the starting point, not a claim about a song's rig.
const suggestions = {
  synth: [
    'sweet hi',
    'koto',
    'love chords',
    'fat bass',
    'plinka',
    'daylight',
    'reflection',
    'bright',
    'legacy',
    'rise rnd',
    'suitcase',
    'mantra tones',
    'cstrings',
    'pulse lead',
    'piano of love',
    'sub bass',
  ],
  drum: ['neoprene', 'nrm beats', 'allspice', 'cork', 'acetate', 'whathump', 'smartphone', 'ghee'],
}
export function suggestedPreset(t: Passage) {
  return t.factory ?? { name: suggestions[t.kind][t.patch], engine: patches[t.kind][t.patch].engine }
}

export const kitOrder = Array.from({ length: 24 }, (_, i) => i)
export function swapKeys(t: Passage, role: number, key: number) {
  const keys = [...(t.factory?.keys ?? kitOrder)]
  const other = keys.indexOf(key)
  keys[other] = keys[role]
  keys[role] = key
  return keys
}
export function needsPoly(t: Passage) {
  return (
    t.kind === 'synth' &&
    t.hits.some((h, i) => i > 0 && t.hits[i - 1].beat + t.hits[i - 1].length > h.beat + 0.01)
  )
}
export function localPreset(t: Passage): Patch | undefined {
  if (!t.factory) return
  const f = factoryPreset(t.kind, t.factory.name)
  if (!f || f.engine !== t.factory.engine) return
  const p = structuredClone(f)
  if (needsPoly(t)) p.play = 'Poly'
  const keys = t.factory.keys
  if (keys && t.kind === 'drum') {
    p.kitKeys = [...keys]
    p.slices = keys.map((i) => p.slices[i])
    const box = p.box
    if (box) p.box = keys.map((i) => box[i])
  }
  return p
}
