import { clamp } from '../lib/music'

// This is deliberately a single-line estimate. A clear periodic sound can
// suggest one pitch, never the different instrumental parts in a full mix.
export type Heard = { seconds: number; pitch?: number }
export type Tone = { pitch: number; seconds: number; end: number }
export type Hearing = { tones: Tone[]; observations: Heard[]; clean: boolean; bpm: number }
const rate = 8000,
  hop = 96,
  lagMax = 194,
  size = 280
const time = (s: number) => Math.round(s * 1000) / 1000

// Cumulative mean normalized difference and a parabolic period estimate.
// A low first local minimum rejects octave multiples and most attacks.
function period(y: Float32Array, start: number, d: Float32Array) {
  let total = 0
  for (let tau = 1; tau <= lagMax; tau++) {
    let delta = 0
    for (let k = start; k < start + size; k++) {
      const x = y[k] - y[k + tau]
      delta += x * x
    }
    total += delta
    d[tau] = total ? (delta * tau) / total : 1
    const t = tau - 1
    if (t >= 5 && d[t] < 0.12 && d[t] <= d[t - 1] && d[t] < d[t + 1]) {
      const a = d[t - 1] - 2 * d[t] + d[t + 1]
      const offset = a > 0 ? (d[t - 1] - d[t + 1]) / (2 * a) : 0
      const n = 69 + 12 * Math.log2(rate / ((t + offset) * 440))
      if (n >= 28 && n <= 96 && Math.abs(n - Math.round(n)) < 0.42)
        return { pitch: Math.round(n), loss: d[t] }
    }
  }
}
export function inspectLine(pcm: Float32Array, attacks: number[] = []): Hearing {
  const y = new Float32Array(Math.floor(pcm.length / 3)),
    d = new Float32Array(lagMax + 1)
  let power = 0
  for (let i = 0; i < y.length; i++) {
    const n = i * 3
    y[i] = (pcm[n] + pcm[n + 1] + pcm[n + 2]) / 3
    power += y[i] * y[i]
  }
  const gate = Math.max(0.00001, (power / y.length) * 0.022)
  let voiced = 0,
    clear = 0,
    count = 0
  const tones: Tone[] = []
  let pitch: number | undefined,
    first = 0,
    last = 0,
    stable = 0
  const close = () => {
    if (pitch !== undefined && stable >= 4) {
      const at = first / rate
      const edge = attacks.find((x) => Math.abs(x - at) < 0.04)
      tones.push({ pitch, seconds: time(edge ?? at), end: time((last + size) / rate) })
      count += stable
    }
    pitch = undefined
    stable = 0
  }
  for (let p = 0; p + size + lagMax <= y.length; p += hop) {
    let e = 0
    for (let k = p; k < p + size; k++) e += y[k] ** 2
    const active = e > gate * size
    if (active) voiced++
    const v = active ? period(y, p, d) : undefined
    if (!v) {
      if (p - last > hop * 2) close()
      continue
    }
    if (v.loss < 0.045) clear++
    const attack = pitch === v.pitch && stable >= 6 && attacks.some((x) => x > last / rate && x <= p / rate)
    if (v.pitch !== pitch || attack) {
      close()
      first = p
      pitch = v.pitch
    }
    last = p
    stable++
  }
  close()
  const clean =
    tones.length >= 2 && tones.length <= 64 && voiced > 0 && count / voiced > 0.75 && clear / voiced > 0.64
  // Never give the model confident note names for a mixed or noisy source.
  const observations: Heard[] = clean
    ? tones.map(({ seconds, pitch }) => ({ seconds, pitch }))
    : attacks
        .filter((s) => s <= 30)
        .map((seconds) => ({ seconds }))
        .slice(0, 64)
  const gaps = tones
    .slice(1)
    .map((n, i) => n.seconds - tones[i].seconds)
    .filter((x) => x > 0.12 && x < 2)
    .sort((a, b) => a - b)
  let bpm = gaps.length ? 60 / gaps[Math.floor(gaps.length / 2)] : 90
  while (bpm > 164) bpm /= 2
  while (bpm < 64) bpm *= 2
  return { tones, observations, clean, bpm: clamp(Math.round(bpm), 35, 220) }
}
export function heardPart(tones: Tone[], seconds: number, bpm: number, offset = tones[0]?.seconds ?? 0) {
  const unit = 60 / bpm
  const beats = Math.max(1, Math.round(((seconds - offset) / unit) * 4) / 4)
  if (!tones.length || beats > 32) throw Error('Trim the line to 32 beats or less.')
  const hits = tones
    .filter((h) => h.seconds >= offset - 0.04 && h.seconds - offset < (beats - 0.015625) * unit)
    .map((n) => ({
      note: n.pitch,
      beat: Math.max(0, (n.seconds - offset) / unit),
      length: Math.max(0.05, (n.end - n.seconds) / unit),
    }))
  return { bpm, beats, hits }
}
