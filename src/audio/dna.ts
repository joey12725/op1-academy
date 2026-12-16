import { clamp } from '../lib/music'

// A fixed instrument seed makes a patch portable. No device identifiers
// or browser fingerprint are read here. The panel and oscillator derive
// their motifs and partials from the same wave number.
function code(n: number, i: number) {
  let r = Math.imul(0x45d9f3b, n + 17) ^ Math.imul(0x119de1f3, i + 1)
  r = Math.imul(r ^ (r >>> 16), 0x45d9f3b)
  return ((r ^ (r >>> 16)) >>> 0) / 4294967296
}
export function waveIdentity(green: number) {
  const n = clamp(Math.round(green), 0, 99)
  return { n, motifs: [code(n, 0), code(n, 1), code(n, 2)].map((x) => Math.floor(x * 26)) }
}
export function partials(green: number, white: number) {
  const { n, motifs } = waveIdentity(green)
  const t = clamp(white / 99)
  const spectrum = new Float32Array(49)
  spectrum[1] = 1
  for (let i = 2; i < spectrum.length; i++) {
    const v = code(n, i + 1)
    const group = motifs[i % 3] + 1
    const a = (0.14 + 0.83 * v) * Math.cos(0.11 * i * group)
    const b = (0.19 + 0.76 * code(n, i + 19)) * Math.sin(i * group * 0.37)
    spectrum[i] = (a * (1 - t) + b * t) / i ** (1.25 - t * 0.69)
  }
  return spectrum
}
const cache = new WeakMap<BaseAudioContext, Map<number, PeriodicWave>>()
export function dnaWave(c: BaseAudioContext, green: number, white: number) {
  const key = Math.round(green) * 100 + Math.round(white)
  let waves = cache.get(c)
  if (!waves) cache.set(c, (waves = new Map()))
  const prior = waves.get(key)
  if (prior) return prior
  const harmonics = partials(Math.round(green), Math.round(white))
  const wave = c.createPeriodicWave(new Float32Array(harmonics.length), harmonics)
  if (waves.size >= 24) waves.delete(waves.keys().next().value!)
  waves.set(key, wave)
  return wave
}
