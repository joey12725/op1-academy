import { renderOffline, offlineContext } from './offline'
import { patchFor, type Patch } from '../instrument/patches'
import { LOW } from '../lib/music'
import { exampleRate, exampleSignal } from './crate'
import { sound, seedNoise } from './sound'

// Turn Academy's own percussion voices into one editable, repeatable sample.
// The 24 lanes run side by side so the tail of a cymbal can't enter the
// following pad. Trim, pitch, Lift/Drop and reverse then use the exact same
// path as a recording imported from the OP-1.
export const kitRate = 44100
export async function renderKit(p: Pick<Patch, 'params' | 'alt'>) {
  const n = kitRate / 2
  const c = await offlineContext(24, n, kitRate)
  const merge = c.createChannelMerger(24)
  merge.connect(c.destination)
  const kit = patchFor('drum', 0)
  kit.params = [...p.params]
  kit.alt = [...p.alt]
  seedNoise(c, 1 + kit.params.reduce((s, v) => (s * 101 + Math.round(v)) >>> 0, 0))
  for (let i = 0; i < 24; i++) {
    const lane = c.createGain()
    lane.connect(merge, 0, i)
    sound(c, lane, kit, LOW + i, 1, 0)
  }
  const voices = await renderOffline(c)
  const sample = c.createBuffer(1, 24 * n, kitRate)
  const data = sample.getChannelData(0)
  for (let i = 0; i < 24; i++) {
    const part = voices.getChannelData(i)
    let peak = 0
    for (let j = 0; j < n; j++) peak = Math.max(peak, Math.abs(part[j]))
    // Restore nominal playback level including the virtual key and slice gains.
    const level = Math.min(1 / (0.53 * 0.84), 0.95 / Math.max(0.001, peak))
    for (let j = 0; j < n; j++) data[i * n + j] = part[j] * level * Math.min(1, (n - 1 - j) / 360)
  }
  return sample
}
export function starterKey(p: Patch) {
  if (p.source) return ''
  return p.engine === 'Drum'
    ? 'kit:' + p.params.join(',') + ':' + p.alt[3]
    : p.engine === 'Sampler'
      ? 'spring'
      : ''
}
const kits = new Map<string, AudioBuffer>()
const loading = new Map<string, Promise<AudioBuffer>>()
const failed = new Set<string>()
export function starterSample(p: Patch) {
  return kits.get(starterKey(p))
}
export async function prepareStarter(p: Patch) {
  const key = starterKey(p)
  if (!key || kits.has(key) || typeof OfflineAudioContext === 'undefined') return
  if (loading.has(key)) return loading.get(key)
  if (failed.has(key)) return
  const request = (async () => {
    if (key !== 'spring') return renderKit(p)
    const data = exampleSignal()
    const sample = new AudioBuffer({ numberOfChannels: 1, length: data.length, sampleRate: exampleRate })
    sample.getChannelData(0).set(data)
    return sample
  })()
  loading.set(key, request)
  try {
    const buf = await request
    kits.set(key, buf)
    if (kits.size > 12) kits.delete(kits.keys().next().value!)
    return buf
  } catch (e) {
    failed.add(key)
    throw e
  } finally {
    loading.delete(key)
  }
}
