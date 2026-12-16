import { localOutput } from './inputBus'
import type { RadioBand, BroadcastState } from '../lib/radio'
import { worldRadio } from './worldRadio'
import { clamp, midiToHz } from '../lib/music'

/** Local, original signals for practicing the tune → capture → chop gesture.
 * These positions are fictional. Nothing connects to a radio station. */
export const stations = [
  { index: 8, name: 'Window birds' },
  { index: 29, name: 'Midnight keys' },
  { index: 54, name: 'Metal shop' },
  { index: 72, name: 'Robot chorus' },
  { index: 93, name: 'Slow bells' },
]
export const radioFrequency = (n: number) => (88.1 + n * 0.2).toFixed(1)
export function reception(n: number) {
  const nearest = stations.reduce((a, b) => (Math.abs(a.index - n) < Math.abs(b.index - n) ? a : b))
  const signal = Math.exp(-0.32 * (nearest.index - n) ** 2)
  return { nearest, signal, name: signal > 0.08 ? nearest.name : 'Static' }
}
export const seekStation = (n: number) => stations.find((s) => s.index > n)?.index ?? stations[0].index

// Source components are mono at 24 kHz. Each loop has a soft edge to avoid a click on repeat.
export function broadcast(index: number, rate = 24000) {
  let seed = 4284
  const noise = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  const tau = Math.PI * 2
  const pcm = new Float32Array(rate * 8)
  const hit = (at: number, span: number, voice: (t: number) => number) => {
    for (let i = 0; i < span * rate; i++) {
      const j = Math.round(at * rate) + i
      if (j >= pcm.length) break
      const t = i / rate
      pcm[j] += voice(t) * Math.min(1, t * 1400, (span - t) * 95)
    }
  }
  if (index < 0) {
    let last = 0
    hit(0, 8, () => {
      const v = noise()
      const x = v - last * 0.73
      last = v
      return x * 0.138
    })
  } else if (index === 0) {
    for (let i = 0; i < 32; i++) {
      const from = 1290 + (i % 4) * 352 + noise() * 147
      if (i % 7 < 5)
        hit(
          0.15 + i * 0.24 + noise() * 0.035,
          0.21,
          (t) =>
            0.48 *
            Math.sin(tau * (t * from + 1850 * t * t + 1.6 * Math.sin(t * 46))) *
            Math.sin((Math.PI * t) / 0.21),
        )
    }
  } else if (index === 1) {
    const keys = [
      [50, 57, 60, 65, 69],
      [48, 55, 60, 64, 69],
      [46, 53, 57, 62, 65],
      [45, 52, 55, 60, 64],
    ]
    keys.forEach((chord, i) => {
      chord.forEach((pitch, j) => {
        const f = midiToHz(pitch)
        hit(
          2 * i + 0.025 * j,
          2.4,
          (t) =>
            0.165 *
            Math.exp(-1.6 * t) *
            Math.sin(tau * t * f + 0.53 * Math.sin(tau * t * (f * 3 + 0.3)) * Math.exp(-4 * t)),
        )
      })
      for (let j = 0; j < 3; j++)
        hit(
          2 * i + 0.76 + 0.5 * j,
          0.47,
          (t) => 0.21 * Math.sin(tau * midiToHz(chord[4 - j] + 12) * t) * Math.exp(-6 * t),
        )
    })
  } else if (index === 2) {
    for (let i = 0; i < 32; i++) {
      if (i % 2 === 0)
        hit(
          i * 0.25,
          0.37,
          (t) => 0.68 * Math.exp(-16 * t) * Math.sin(tau * (74 * t + 1.9 * (1 - Math.exp(-65 * t)))),
        )
      if (i % 5 !== 3)
        hit(
          i * 0.25 + 0.107,
          0.33,
          (t) =>
            (0.08 * noise() +
              0.32 * Math.sin(tau * t * ((i % 7) * 92 + 389)) +
              0.21 * Math.sin(tau * t * 1123)) *
            Math.exp(-(i % 3 === 1 ? 9 : 26) * t),
        )
      if (i % 8 === 3) hit(i * 0.25 + 0.2, 0.19, (t) => 0.5 * noise() * Math.exp(-t * 24))
    }
  } else if (index === 3) {
    const vowels = [
      [780, 1100, 2660],
      [309, 2160, 2840],
      [485, 990, 2480],
      [339, 680, 2170],
    ]
    for (let i = 0; i < 16; i++) {
      const f = midiToHz([47, 52, 54, 50, 55, 57, 55, 52][i % 8])
      const formants = vowels[i % 4]
      hit(i * 0.5, 0.41, (t) => {
        const ph = f * t + 0.008 * Math.sin(t * 26)
        const cycle = (ph % 1) / f
        const body = formants.reduce(
          (total, peak, k) => total + (Math.sin(tau * peak * cycle) * Math.exp(-400 * cycle)) / (1 + k),
          0,
        )
        return (
          (0.52 * body + 0.14 * Math.sin(tau * ph) + 0.37 * noise() * Math.exp(-90 * t)) *
          clamp((0.38 - t) * 13)
        )
      })
    }
  } else {
    ;[69, 76, 71, 79, 78, 76, 71, 64, 67, 74, 71, 66, 62, 59, 62, 66].forEach((m, i) => {
      const f = midiToHz(m)
      hit(
        i * 0.5,
        2.45,
        (t) =>
          0.36 *
          Math.exp(-t * 2.5) *
          Math.sin(tau * t * f + Math.exp(-t * 9) * 2.2 * Math.sin(tau * f * 3.54 * t)),
      )
    })
  }
  for (let i = 0; i < pcm.length; i++)
    pcm[i] = clamp(pcm[i] * Math.min(1, (pcm.length - i) / 210), -0.95, 0.95)
  return pcm
}
export function receptionAt(n: number, band: RadioBand) {
  const nearest = band.stations.reduce((a, b) => (Math.abs(a.index - n) <= Math.abs(b.index - n) ? a : b))
  // Scale the detuning to the station spacing, even in a sparsely covered area.
  const spacing = 99 / Math.max(1, band.stations.length - 1)
  const signal = Math.max(0.12, Math.cos((Math.PI * (nearest.index - n)) / spacing) ** 2)
  return { nearest, signal }
}

export function radioReceiver(
  c: AudioContext,
  listenHere: boolean,
  report: (status?: BroadcastState) => void,
) {
  let station: ReturnType<typeof worldRadio> | undefined
  const mix = c.createBiquadFilter()
  mix.type = 'lowpass'
  const monitor = c.createGain()
  monitor.gain.value = 0.41
  mix.connect(monitor)
  if (listenHere) monitor.connect(c.destination)
  const output = localOutput(c, listenHere ? mix : monitor)
  const voices = new Map<number, { src: AudioBufferSourceNode; level: GainNode }>()
  const add = (i: number) => {
    if (voices.has(i)) return
    const buf = c.createBuffer(1, 8 * 24000, 24000)
    buf.getChannelData(0).set(broadcast(i))
    const src = c.createBufferSource()
    src.buffer = buf
    src.loop = true
    const level = c.createGain()
    level.gain.value = 0
    src.connect(level)
    level.connect(mix)
    src.start()
    voices.set(i, { src, level })
  }
  add(-1)
  let strength = 1
  let air: BroadcastState['phase'] = 'connecting'
  const hiss = () => {
    const detune = (1 - strength) * 0.66
    const amount = air === 'failed' ? 0 : air === 'connecting' ? Math.max(0.22, detune) : detune
    voices.get(-1)!.level.gain.setTargetAtTime(amount, c.currentTime, 0.022)
  }
  return {
    stream: output.stream,
    tune(n: number, band?: RadioBand, retry = false) {
      if (band) {
        const { signal, nearest } = receptionAt(n, band)
        strength = signal
        station ??= worldRadio(c, mix, (status) => {
          if (status) {
            air = status.phase
            hiss()
          }
          report(status)
        })
        station.tune(nearest, band.place.code, signal, retry)
        for (const [i, { level }] of voices) if (i >= 0) level.gain.setTargetAtTime(0, c.currentTime, 0.022)
        hiss()
        mix.frequency.setTargetAtTime(2100 + signal * 12500, c.currentTime, 0.022)
        return
      }
      station?.stop()
      station = undefined
      const { signal, nearest } = reception(n)
      const next = stations.indexOf(nearest)
      if (signal > 0.001) add(next)
      for (const [i, { level }] of voices)
        level.gain.setTargetAtTime(
          i < 0 ? 1 - signal * 0.975 : i === next ? signal : 0,
          c.currentTime,
          0.024,
        )
      mix.frequency.setTargetAtTime(2500 + signal * 5600, c.currentTime, 0.02)
    },
    stop() {
      station?.stop()
      for (const { src, level } of voices.values()) {
        src.stop()
        src.disconnect()
        level.disconnect()
      }
      monitor.disconnect()
      mix.disconnect()
      output.stream.getTracks().forEach((t) => t.stop())
    },
  }
}
