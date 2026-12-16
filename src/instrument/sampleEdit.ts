import { keyIndex } from '../lib/music'
import { settingFraction } from './dialTrace'
import { isSampler, swapLayer } from './dialLimits'
import { screenMovie, type ScreenSpec } from './movie'
import type { Patch, Quad, Slice } from './patches'

// Attacks come from a 10 ms energy window. Leave a sliver before the
// transient and stop short of the following one. The student can fine-tune.
export function isolateHit(spec: ScreenSpec, hits: readonly number[], index: number, seconds: number) {
  if (!isSampler(spec) || !Number.isFinite(hits[index]) || !(seconds > 0)) return
  const movie = screenMovie(spec)
  const { targets } = movie
  if (!targets) return
  const a = Math.max(0, hits[index] - 4) / (1000 * seconds)
  const b = Math.min(1, ((hits[index + 1] ?? Infinity) - 6) / (1000 * seconds))
  if (b - a < 0.0011) return
  const base = spec.shift ? swapLayer(spec, targets) : spec
  const [first, , , last] = base.values ?? targets
  const drum = spec.screen === 'Drum'
  const values: Quad = drum ? [first, a * 100, b * 100, last] : [a * 99, a * 99, a * 99, b * 99]
  const from = drum ? Math.min(targets[1], values[2] - 0.01) : Math.min(first, values[0])
  const result: ScreenSpec = {
    ...base,
    shift: false,
    values,
    turn: drum ? 'green' : 'blue',
    from,
    trace: undefined,
  }
  return result
}

type Markers =
  { drum: true; key: number; slice: Slice } | { drum: false; params: Quad; reverse: number; gain: number }
type Change = { before: Markers; after: Markers; buffer: AudioBuffer }
const history = new WeakMap<Patch, Map<number, Change>>()
function read(p: Patch, key: number): Markers {
  return p.engine === 'Drum'
    ? { drum: true, key, slice: { ...p.slices[key] } }
    : { drum: false, params: [...p.params], reverse: p.alt[0], gain: p.alt[3] }
}
function write(p: Patch, m: Markers) {
  if (m.drum) Object.assign(p.slices[m.key], m.slice)
  else {
    p.params = [...m.params]
    p.alt[0] = m.reverse
    p.alt[3] = m.gain
  }
}
function same(a: Markers, b: Markers) {
  const fields = (m: Markers) =>
    m.drum
      ? [m.slice.start, m.slice.end, m.slice.gain, m.slice.pitch, m.slice.mode, Number(m.slice.reverse)]
      : [...m.params, m.reverse, m.gain]
  const other = fields(b)
  return a.drum === b.drum && fields(a).every((v, i) => Math.abs(v - other[i]) < 1e-7)
}

/** No lookup by name, note, slot or a model-supplied identifier. Only an
 * identical local PCM buffer can accept an edit from this example. Keep
 * one undo per touched key, valid until the learner edits that key again. */
export function sampleEdit(spec: ScreenSpec, buffer: AudioBuffer, patch: Patch, live?: AudioBuffer) {
  if (buffer !== live || !isSampler(spec) || patch.engine !== spec.screen) return
  const m = screenMovie(spec)
  const target = m.sample(m.duration * settingFraction(spec)).state
  const key = target.kind === 'drum' ? keyIndex(target.current) : -1
  const before = read(patch, key)
  const after = read(target.patch, key)
  const last = history.get(patch)?.get(key)
  return {
    key: target.current,
    before,
    after,
    apply: same(before, after)
      ? undefined
      : () => {
          if (!same(read(patch, key), before)) return false
          const undo = history.get(patch) ?? new Map<number, Change>()
          undo.set(key, { before, after, buffer })
          history.set(patch, undo)
          write(patch, after)
          return true
        },
    undo:
      last && last.buffer === buffer && same(before, last.after)
        ? () => {
            if (history.get(patch)?.get(key) !== last || !same(read(patch, key), last.after)) return false
            write(patch, last.before)
            history.get(patch)?.delete(key)
            return true
          }
        : undefined,
  }
}
