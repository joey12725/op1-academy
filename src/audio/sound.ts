import { offlineBuffer } from './offline'
import { modulateVoice, modulationState } from './modulation'
import { soundingPatch, routeGroup, midiRows } from './targets'
import { samplePath, samplePosition } from './readHead'
import { drumResponse, shapeDrum } from './drumDynamics'
import { ringString, stringKnobs } from './string'
import { clamp, keyIndex, midiToHz } from '../lib/music'
import { boxVoice, type Patch } from '../instrument/patches'

type Ctx = BaseAudioContext
export type Sound = {
  stop: (time: number, fast?: boolean) => void
  bend: (cents: number) => void
  glide: (cents: number[], seconds: number) => void
  slide: (cents: number, time: number, seconds: number) => void
  at: number
  note: number
  readonly ends: number
  position?: (time: number) => number | undefined
  update: (p: Patch) => void
}
export function gain(c: Ctx, to: AudioNode, value = 1) {
  const node = c.createGain()
  node.gain.value = value
  node.connect(to)
  return node
}
export function filter(c: Ctx, to: AudioNode, type: BiquadFilterType, frequency: number, q = 0.7) {
  const node = c.createBiquadFilter()
  node.type = type
  node.frequency.value = clamp(frequency, 20, c.sampleRate * 0.47)
  node.Q.value = q
  node.connect(to)
  return node
}
const buffers = new WeakMap<Ctx, AudioBuffer>()
/** Repeatable oscillator noise when printing a starter kit. Live synthesis
 * keeps the normal fresh noise source. */
export function seedNoise(c: Ctx, seed: number) {
  const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const data = n.getChannelData(0)
  for (let j = 0; j < data.length; j++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[j] = seed / 2147483648 - 1
  }
  buffers.set(c, n)
}
function noise(c: Ctx) {
  if (!buffers.has(c)) {
    const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = n.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    buffers.set(c, n)
  }
  return buffers.get(c)!
}
function pulse(c: Ctx, width: number) {
  const real = new Float32Array(65),
    imag = new Float32Array(65)
  for (let i = 1; i < 65; i++) {
    real[i] = Math.sin(i * 2 * Math.PI * width) / i
    imag[i] = (1 - Math.cos(i * 2 * Math.PI * width)) / i
  }
  return c.createPeriodicWave(real, imag)
}
const reverseCache = new WeakMap<AudioBuffer, AudioBuffer>()
function reversed(ctx: Ctx, original: AudioBuffer) {
  if (!reverseCache.has(original)) {
    const b = ctx.createBuffer(original.numberOfChannels, original.length, original.sampleRate)
    for (let i = 0; i < b.numberOfChannels; i++)
      b.getChannelData(i).set(original.getChannelData(i).slice().reverse())
    reverseCache.set(original, b)
  }
  return reverseCache.get(original)!
}
const shapes: OscillatorType[] = ['sine', 'triangle', 'sawtooth', 'square']
export const pitchFilter = (v: number) => Math.min(19500, 85 * 2 ** (v * 7.8))
export function sound(
  c: Ctx,
  dest: AudioNode,
  p: Patch,
  note: number,
  velocity: number,
  at: number,
  sample?: AudioBuffer,
  fromNote?: number,
  controller = modulationState(),
): Sound {
  if (p.play !== 'Unison' || p.engine === 'Drum' || p.engine === 'D-Box')
    return oneVoice(c, dest, p, note, velocity, at, sample, fromNote, controller, 0)
  // Six copies of the selected engine. A small symmetric spread is an
  // audible approximation. All six share one gate and the same gestures.
  const voices = [-10, -5, -1.5, 1.5, 5, 10].map((offset) =>
    oneVoice(c, dest, p, note, velocity, at, sample, fromNote, controller, offset),
  )
  return {
    note,
    at,
    get ends() {
      return Math.max(...voices.map((v) => v.ends))
    },
    position: voices[0].position,
    update: (patch) => voices.forEach((v) => v.update(patch)),
    glide: (path, seconds) => voices.forEach((v) => v.glide(path, seconds)),
    slide: (cents, time, seconds) => voices.forEach((v) => v.slide(cents, time, seconds)),
    bend: (cents) => voices.forEach((v) => v.bend(cents)),
    stop: (time, fast) => voices.forEach((v) => v.stop(time, fast)),
  }
}
function oneVoice(
  c: Ctx,
  dest: AudioNode,
  p: Patch,
  note: number,
  velocity: number,
  at: number,
  sample: AudioBuffer | undefined,
  fromNote: number | undefined,
  controller: ReturnType<typeof modulationState>,
  spread: number,
): Sound {
  const owner = p
  // At note-on, use the patch at that instant. Keep the original for
  // later sweeps and bypass, including when the player switches pages.
  const phaseStart = controller.timeline(at)
  p = soundingPatch(owner, controller, phaseStart, phaseStart, note, velocity)
  const drum = p.engine === 'Drum' || p.engine === 'D-Box'
  const idx = keyIndex(note)
  const register = drum ? 0 : 12 * (p.studyOctave ?? 0)
  const hz = midiToHz(note + register)
  const box = p.engine === 'D-Box' ? boxVoice(p, idx) : undefined
  const type = p.engine
  const [a, b, d, e] = (box?.main ?? p.params).map((n) => n / 99)
  const [x, y, z, w] = (box?.second ?? p.alt).map((n) => n / 99)
  const setters: ((p: Patch) => void)[] = []
  const ramp = (target: AudioParam, n: number) => target.setTargetAtTime(n, c.currentTime, 0.012)
  const [attack, decay, sustain, release] = p.adsr.map((n) => n / 99)
  const offlineStops: ((end: number) => void)[] = []
  const sources: AudioScheduledSourceNode[] = [],
    detunes: { param: AudioParam; start: number }[] = []
  const drumShape = drum ? drumResponse(p.adsr) : undefined
  const level = clamp(velocity) ** 0.7 * (drum ? 0.53 : spread ? 0.086 : 0.345)
  let mid = p.adsr[1]
  const out = gain(c, dest, level * (drumShape?.overall ?? 1))
  const env = gain(c, out, 0)
  const low = filter(c, env, 'lowpass', Math.max(hz * 4, 17200))
  const bus = gain(c, low)
  let timeout = drum ? 3 : 90
  function osc(
    type: OscillatorType | PeriodicWave,
    f: number,
    amount = 1,
    to: AudioNode | AudioParam = bus,
    detune = 0,
    t = at,
    bend = true,
  ) {
    const o = c.createOscillator()
    if (typeof type === 'string') o.type = type as OscillatorType
    else o.setPeriodicWave(type)
    o.frequency.setValueAtTime(clamp(f, 0.01, c.sampleRate * 0.485), t)
    if (bend && fromNote !== undefined && p.glide > 0) {
      o.frequency.setValueAtTime((f * midiToHz(fromNote + register)) / hz, t)
      o.frequency.exponentialRampToValueAtTime(f, t + p.glide * 0.006)
    }
    o.detune.value = detune
    if (bend) detunes.push({ param: o.detune, start: detune })
    const g = c.createGain()
    g.gain.value = amount
    o.connect(g)
    if ('value' in to) g.connect(to)
    else g.connect(to)
    o.start(t)
    sources.push(o)
    return { o, g: g.gain }
  }
  function buffer(
    buf: AudioBuffer,
    volume = 1,
    rate = 1,
    to: AudioNode = bus,
    loop = false,
    start = 0,
    end = buf.duration,
    t = at,
    loopIn = start,
    loopOut = end,
  ) {
    const output = gain(c, to, volume)
    const reader = offlineBuffer(c, buf, output, { at: t, start, end, loop, loopIn, loopOut, rate })
    if (reader) {
      detunes.push({ param: reader.detune, start: 0 })
      offlineStops.push(reader.stop)
      return reader
    }
    const o = c.createBufferSource()
    o.buffer = buf
    o.playbackRate.value = rate
    o.loop = loop
    o.loopStart = loopIn
    o.loopEnd = loopOut
    o.connect(output)
    detunes.push({ param: o.detune, start: 0 })
    sources.push(o)
    if (loop) o.start(t, start)
    else o.start(t, start, Math.max(1 / buf.sampleRate, end - start))
    return o
  }
  function burst(
    center: number,
    q: number,
    level: number,
    duration: number,
    t = at,
    kind: BiquadFilterType = 'bandpass',
  ) {
    const noiseGain = gain(c, filter(c, bus, kind, center, q), 0)
    noiseGain.gain.setValueAtTime(level, t)
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    buffer(noise(c), 1, 1, noiseGain, false, 0, Math.min(2, duration + 0.02), t)
  }
  function thump(f: number, peak: number, tail: number, g: number, type: OscillatorType = 'sine', t = at) {
    const hit = osc(type, peak, g, bus, 0, t)
    hit.o.frequency.exponentialRampToValueAtTime(f, t + Math.min(tail * 0.48, 0.06))
    hit.g.setValueAtTime(g, t)
    hit.g.exponentialRampToValueAtTime(0.0001, t + tail)
    hit.o.stop(t + tail + 0.01)
  }
  let oneShot = drum
  const region = sample && (p.engine === 'Drum' || p.engine === 'Sampler') ? samplePath(p, note) : undefined
  if (region && sample) {
    const { start, end, gain, speed, loopIn, loopOut } = region
    const buf = region.reverse ? reversed(c, sample) : sample
    const loop = loopOut > loopIn
    buffer(
      buf,
      gain,
      speed,
      bus,
      loop,
      start * buf.duration,
      end * buf.duration,
      at,
      loopIn * buf.duration,
      loopOut * buf.duration,
    )
    oneShot = region.oneShot
    timeout = loop ? 90 : ((end - start) * buf.duration) / speed + 0.02
  } else if (box) {
    const f = 29 * 2 ** (a * 5.5),
      f2 = 29 * 2 ** (x * 5.5)
    const tail = 0.024 + 2.5 * d * d,
      tail2 = 0.023 + 1.7 * z * z
    const kick = (p.kitKeys?.[idx] ?? idx) < 2
    const one = b > 0.86 ? null : osc(shapes[Math.floor(b * 4.6)], f * (kick ? 3.9 : 1.18), 0.81)
    if (one) {
      one.o.frequency.exponentialRampToValueAtTime(f, at + Math.min(0.068, tail * 0.28))
      one.g.setValueAtTime(0.81, at)
      one.g.exponentialRampToValueAtTime(0.0001, at + tail)
    } else burst(f * 8, 0.68, 0.94, tail, at, 'highpass')
    if (y > 0.86) burst(f2 * 2.8, 1.1, 0.73, tail2)
    else {
      const two = osc(shapes[Math.floor(y * 4.6)], f2, 0.36)
      two.g.setValueAtTime(0.36, at)
      two.g.exponentialRampToValueAtTime(0.0001, at + tail2)
      if (one) {
        const fm = c.createGain()
        fm.gain.value = e * e * f * 8
        two.o.connect(fm)
        fm.connect(one.o.frequency)
        fm.gain.setTargetAtTime(0, at, 0.004 + tail2 * 0.2)
      }
    }
    low.frequency.value = pitchFilter(w)
    timeout = Math.max(tail, tail2) + 0.035
    setters.push((v) => ramp(low.frequency, pitchFilter(boxVoice(v, idx).second[3] / 99)))
  } else if (drum) {
    const slice = p.slices[idx]
    const ratio = 2 ** ((a - 0.5) * 2 + slice.pitch / 12) * (slice.reverse ? 1.48 : 1)
    const shape = 'sine' as const
    const tail = (0.52 + d * 1.2) * (0.58 + w * 0.6) * clamp((slice.end - slice.start) * 24, 0.25, 2)
    low.frequency.value = 18500
    bus.gain.value = slice.gain / 0.84
    if (idx < 2) {
      const base = (idx ? 68 : 52) * ratio
      thump(base, (idx ? 344 : 192) * ratio, (idx ? 0.48 : 0.82) * tail, 0.92, shape)
      thump(base * 2, base * 3, 0.1, 0.21, 'triangle')
      burst(4700, 0.8, 0.35, 0.034)
    } else if (idx < 4) {
      thump((idx === 2 ? 168 : 209) * ratio, 350 * ratio, 0.23 * tail, 0.62, 'triangle')
      thump(325 * ratio, 376 * ratio, 0.14, 0.22)
      burst((1750 + b * 3100) * ratio, 0.75, 1.2, (idx === 2 ? 0.39 : 0.55) * tail)
      burst(6400, 1.2, 0.54, 0.135)
    } else if (idx === 4 || idx === 11 || idx === 16) {
      thump(
        [518, 882, 1130][idx === 4 ? 0 : idx === 11 ? 1 : 2] * ratio,
        1780 * ratio,
        0.11 * tail,
        0.66,
        'triangle',
      )
      thump(1280 * ratio, 1450 * ratio, 0.07, 0.23)
      burst(3550, 2, 0.72, idx === 16 ? 0.18 : 0.052)
    } else if (idx === 5) {
      for (let i = 0; i < 3; i++) burst(1330 * ratio, 1.1, 1.2, 0.042, at + i * 0.012)
      burst(1890 * ratio, 1, 1.3, 0.41 * tail, at + 0.036)
    } else if ([7, 9, 17, 18].includes(idx) || idx >= 19) {
      const base =
        (idx >= 19
          ? midiToHz(36 + (idx - 19) * 2)
          : idx === 7
            ? 108
            : idx === 9
              ? 168
              : idx === 17
                ? 295
                : 401) * ratio
      thump(base, base * (idx >= 19 ? 1.06 : 1.9), (idx >= 19 ? 1.3 : 0.63) * tail, 0.88, shape)
      thump(base * 1.51, base * 1.8, 0.17, 0.26, 'triangle')
      burst(3100, 1, 0.27, 0.045)
    } else if (idx === 12) {
      thump(538 * ratio, 568 * ratio, 0.36 * tail, 0.35, 'square')
      thump(818 * ratio, 845 * ratio, 0.48 * tail, 0.28, 'square')
    } else {
      const len =
        ([6, 8, 10, 13, 14, 15].map((_, i) => [0.29, 0.115, 0.72, 1.5, 0.22, 1.9][i])[
          [6, 8, 10, 13, 14, 15].indexOf(idx)
        ] ?? 0.25) * tail
      const f = (idx === 14 ? 4900 : idx === 15 ? 3500 : idx === 13 ? 4400 : 7600) * ratio
      burst(f, 1.2, 0.55, len, at, 'highpass')
      burst(f * 0.84, 2, 0.4, len * 0.72)
      if (idx !== 14)
        for (const k of [0.68, 1, 1.2, 1.47, 1.72, 2.14])
          thump(f * k, f * k * 1.02, len * 0.87, 0.045, 'square')
      if (idx === 6) burst(6400, 1.4, 0.44, 0.21, at + 0.064)
    }
  } else
    switch (p.engine) {
      case 'FM': {
        const ratio = [0.5, 1, 2, 3, 4, 5, 7, 8, 10, 12, 16][Math.round(b * 10)]
        const op1 = osc('sine', hz, 0.96)
        const op2 = osc('sine', hz * ratio, hz * (0.1 + a * a * 10), op1.o.frequency, e * 15)
        op2.g.setTargetAtTime(hz * a * 0.56, at, 0.028 + d * 0.42)
        const op3 = osc(
          'sine',
          hz * (1 + Math.round(d * 4)),
          hz * a * d * 3,
          d < 0.5 ? op2.o.frequency : op1.o.frequency,
          -e * 26,
        )
        op3.g.setTargetAtTime(0, at, 0.05 + d * 0.18)
        osc('sine', hz * 2, 0.09 + e * 0.15, bus, e * 25)
        setters.push((v) => {
          const [a, b, d, e] = v.params.map((n) => n / 99)
          ramp(op2.o.frequency, hz * [0.5, 1, 2, 3, 4, 5, 7, 8, 10, 12, 16][Math.round(b * 10)])
          ramp(op2.g, hz * a * a * 3)
          ramp(op3.g, hz * a * d * 2)
          ramp(op2.o.detune, e * 15)
          ramp(op3.o.detune, -e * 26)
        })
        break
      }
      case 'Cluster': {
        const voices = 1 + Math.round(a * 5)
        const cluster = Array.from({ length: 6 }, (_, i) =>
          osc(
            i % 2 ? 'triangle' : 'sawtooth',
            hz * (i && e > 0.45 ? 2 : 1),
            i < voices ? 0.92 / voices ** 0.71 : 0,
            bus,
            (i - (voices - 1) / 2) * d * 27,
          ),
        )
        setters.push((v) => {
          const [a, b, d, e] = v.params.map((n) => n / 99)
          const count = 1 + Math.round(a * 5)
          cluster.forEach(({ o, g }, i) => {
            ramp(g, i < count ? 0.92 / count ** 0.71 : 0)
            ramp(o.detune, (i - (count - 1) / 2) * d * 27)
            ramp(o.frequency, hz * (i && e > 0.45 ? 2 : 1))
          })
          ramp(low.frequency, hz * (1.3 + e * 9 + b * 12))
        })
        low.frequency.setValueAtTime(Math.min(18000, hz * (6 + 36 * b)), at)
        low.frequency.setTargetAtTime(hz * (1.3 + e * 9), at, 0.02 + b * 0.5)
        break
      }
      case 'String': {
        const k = stringKnobs(p.params)
        const pluck = c.createBuffer(1, Math.ceil(c.sampleRate * (k.seconds + 0.12)), c.sampleRate)
        const period = ringString(pluck.getChannelData(0), c.sampleRate, hz, p.params)
        const rate = (hz * period) / c.sampleRate
        // Split detuning evenly so the perceived pitch stays centred.
        const left = buffer(pluck, 0.66, rate * 2 ** (-k.cents / 2400))
        const right = buffer(pluck, 0.53, rate * 2 ** (k.cents / 2400))
        low.frequency.value = Math.min(c.sampleRate * 0.46, hz * k.cutoff)
        setters.push((v) => {
          const next = stringKnobs(v.params)
          ramp(left.playbackRate, rate * 2 ** (-next.cents / 2400))
          ramp(right.playbackRate, rate * 2 ** (next.cents / 2400))
          ramp(low.frequency, Math.min(c.sampleRate * 0.46, hz * next.cutoff))
        })
        break
      }
      case 'Pulse': {
        const main = osc(pulse(c, 0.07 + b * 0.43), hz, 0.73),
          sub = osc(pulse(c, 0.06 + d * 0.43), hz / 2, d * 0.65, bus, e * 16)
        let primary = p.params[1],
          secondary = p.params[2]
        setters.push((v) => {
          if (primary !== v.params[1]) main.o.setPeriodicWave(pulse(c, 0.07 + (v.params[1] / 99) * 0.43))
          if (secondary !== v.params[2]) sub.o.setPeriodicWave(pulse(c, 0.06 + (v.params[2] / 99) * 0.43))
          primary = v.params[1]
          secondary = v.params[2]
          ramp(sub.g, (v.params[2] / 99) * 0.65)
          ramp(sub.o.detune, (v.params[3] / 99) * 16)
          ramp(low.Q, 1 + (v.params[3] / 99) * 4)
        })
        low.frequency.value = pitchFilter(a)
        low.Q.value = 1 + e * 4
        break
      }
      case 'Dr Wave':
      case 'Phase':
      case 'Digital': {
        const spectrum = (a: number, b: number, d: number, e: number) => {
          const real = new Float32Array(48),
            imag = new Float32Array(48)
          for (let i = 1; i < 48; i++) {
            const v =
              p.engine === 'Digital'
                ? Math.round(Math.sin(i * a * 2) * (0.9 - e * 0.75) * 8) / 8
                : p.engine === 'Phase'
                  ? Math.sin(i * (0.1 + b * 3) + a * Math.PI)
                  : Math.cos(i * (a + 0.04) * 4)
            real[i] = (v * Math.sin(i * d * 3.14)) / i
            imag[i] = i === 1 ? 1 : (v * Math.cos(i * d * 3.14)) / i ** (0.56 + e)
          }
          return c.createPeriodicWave(real, imag)
        }
        const wave = spectrum(a, b, d, e),
          f = hz * (p.engine === 'Digital' ? 2 ** (Math.round(b * 4) - 2) : 1)
        // Ring modulation multiplies the carrier by a second waveform.
        // Ease from a detuned pair into the sidebands across the white dial.
        const digital = p.engine === 'Digital'
        const ringDepth = (amount: number) => clamp((amount - 0.46) / 0.16)
        const ring = digital ? gain(c, bus, 1 - ringDepth(d)) : undefined
        const o = osc(wave, f, 0.85, ring ?? bus)
        const double = digital ? osc(wave, f, 0.34 * (1 - ringDepth(d)), bus, 56 * d) : undefined
        const second =
          p.engine === 'Digital'
            ? osc('sine', f * (1.5 + d * 0.5), ringDepth(d), ring!.gain)
            : p.engine === 'Dr Wave'
              ? osc(wave, f, e * 0.52, bus, e * 22)
              : osc('sine', f * 0.5, e * 0.59)
        if (p.engine !== 'Digital') low.frequency.value = pitchFilter(p.engine === 'Dr Wave' ? b : d)
        setters.push((v) => {
          const [a, b, d, e] = v.params.map((n) => n / 99)
          const next = spectrum(a, b, d, e)
          o.o.setPeriodicWave(next)
          if (v.engine === 'Digital') {
            const f = hz * 2 ** (Math.round(b * 4) - 2)
            ramp(o.o.frequency, f)
            ramp(second.o.frequency, f * (1.5 + d * 0.5))
            ramp(second.g, ringDepth(d))
            ramp(ring!.gain, 1 - ringDepth(d))
            if (double) {
              double.o.setPeriodicWave(next)
              ramp(double.o.frequency, f)
              ramp(double.o.detune, 56 * d)
              ramp(double.g, 0.34 * (1 - ringDepth(d)))
            }
          } else if (v.engine === 'Dr Wave') {
            second.o.setPeriodicWave(next)
            ramp(second.g, e * 0.52)
            ramp(second.o.detune, e * 22)
          } else ramp(second.g, e * 0.59)
        })
        break
      }
      case 'D-Synth': {
        const first = osc(shapes[Math.floor(3.99 * b)], hz, 1 - a)
        const second = osc(shapes[Math.floor(3.99 * y)], hz * 2 ** (Math.round(x * 4) - 2), a)
        const cross = osc('sine', hz * 2, e * hz * 2, first.o.frequency)
        setters.push((v) => {
          const [a, b, , e] = v.params.map((n) => n / 99),
            [x, y] = v.alt.map((n) => n / 99)
          ramp(first.g, 1 - a)
          ramp(second.g, a)
          ramp(cross.g, e * hz * 2)
          first.o.type = shapes[Math.floor(3.99 * b)]
          second.o.type = shapes[Math.floor(3.99 * y)]
          ramp(second.o.frequency, hz * 2 ** (Math.round(x * 4) - 2))
        })
        first.g.setTargetAtTime(0.05, at, 0.015 + d * 0.7)
        second.g.setTargetAtTime(0.08, at, 0.015 + z * 0.7)
        low.frequency.value = pitchFilter(w)
        break
      }
      case 'Voltage': {
        const left = osc('sawtooth', hz, 0.55, bus, e * 23),
          right = osc('sawtooth', hz, 0.5, bus, -e * 23),
          sub = osc('triangle', hz * 0.5, a * 0.7)
        setters.push((v) => {
          ramp(left.o.detune, (v.params[3] / 99) * 23)
          ramp(right.o.detune, (-v.params[3] / 99) * 23)
          ramp(low.Q, (v.params[1] / 99) * 7)
          ramp(sub.g, (v.params[0] / 99) * 0.7)
        })
        low.frequency.value = pitchFilter(d)
        low.Q.value = b * 7
        break
      }
      case 'DNA': {
        const level = gain(c, bus, e * 0.83)
        const air = buffer(noise(c), 1, clamp(b * 2, 0.1, 2), level, true),
          core = osc('triangle', hz, 0.9 - e * 0.7)
        setters.push((v) => {
          ramp(level.gain, (v.params[3] / 99) * 0.83)
          ramp(air.playbackRate, clamp((v.params[1] * 2) / 99, 0.1, 2))
          ramp(core.g, 0.9 - (v.params[3] / 99) * 0.7)
        })
        low.frequency.value = hz * 2 ** (a * 4)
        low.Q.value = 1 + d * 13
        break
      }
      case 'Sampler':
        osc('sine', hz, 0.54)
        break
    }
  // Add pitch movement independently of oscillator tuning, live patch
  // edits and the LFO. A bend must not undo a legato interval.
  let transpose: ConstantSourceNode | undefined
  let slideFrom = spread,
    slideTo = spread,
    slideStart = at,
    slideEnd = at
  if (!drum && (spread || p.play === 'Legato')) {
    transpose = c.createConstantSource()
    transpose.offset.value = spread
    for (const t of detunes) transpose.connect(t.param)
    transpose.start(at)
    sources.push(transpose)
  }
  if (drumShape) shapeDrum(env.gain, drumShape, at)
  else {
    const attackTime = 0.002 + attack ** 2 * 1.5
    env.gain.setValueAtTime(0.0001, at)
    env.gain.linearRampToValueAtTime(1, at + attackTime)
    env.gain.setTargetAtTime(sustain, at + attackTime, 0.013 + decay ** 2 * 1.36)
  }
  const lp: { [key: string]: number } = { Pulse: 0, 'Dr Wave': 1, Voltage: 2, Phase: 2 }
  if (type in lp) setters.push((v) => ramp(low.frequency, pitchFilter(v.params[lp[type]] / 99)))
  if (type === 'DNA')
    setters.push((v) => {
      ramp(low.frequency, hz * 2 ** ((v.params[0] / 99) * 4))
      ramp(low.Q, 1 + (v.params[2] * 13) / 99)
    })
  if (type === 'D-Synth') setters.push((v) => ramp(low.frequency, pitchFilter(v.alt[3] / 99)))
  let changeModulation: ReturnType<typeof modulateVoice> | undefined
  let modulationKey = ''
  let modulators: AudioScheduledSourceNode[] = []
  function routePitch(v: Patch, start: number) {
    const enabled =
      v.modOn &&
      (v.lfo === 'Tremolo' ||
        (v.lfo === 'MIDI' ? midiRows(v) : [v.mod]).some((row) => routeGroup(v, row) === 1))
    const signature = enabled
      ? [v.lfo, v.shape, v.lfo === 'Element' ? v.mod[0] : 0, v.extraCC?.length, v.freeLfo].join(':')
      : ''
    if (signature === modulationKey) {
      changeModulation?.(v)
      return
    }
    for (const s of modulators) {
      s.disconnect()
      s.stop(start)
    }
    modulationKey = signature
    changeModulation = undefined
    modulators = []
    if (enabled) {
      changeModulation = modulateVoice(c, v, controller, {
        out,
        at: start,
        velocity,
        detunes,
        sources: modulators,
      })
      sources.push(...modulators)
    }
  }
  routePitch(owner, at)
  // An effect sweep or a MIDI CC must never re-trigger an FM operator or
  // overwrite an evolving envelope. Only update the changed sound stage.
  const key = (v: Patch) =>
    v.engine === 'D-Box' ? JSON.stringify(boxVoice(v, idx)) : v.params.join() + ':' + v.alt.join()
  let timbre = key(p)
  let ended = at + timeout
  for (const stop of offlineStops) stop(ended)
  for (const s of sources) s.stop(ended)
  let remaining = sources.length
  const clean = () => {
    if (--remaining === 0) {
      ended = Math.min(c.currentTime, ended)
      out.disconnect()
      sources.forEach((s) => s.disconnect())
    }
  }
  for (const s of sources) s.onended = clean
  return {
    at,
    note,
    get ends() {
      return ended
    },
    position:
      region && sample
        ? (time) => (time >= ended ? undefined : samplePosition(region, time - at, sample.duration))
        : undefined,
    update: (v) => {
      if (v !== owner || type !== v.engine || c.currentTime >= ended) return
      const now = Math.max(at, c.currentTime)
      const previousCount = sources.length
      routePitch(v, now)
      for (let j = previousCount; j < sources.length; j++) {
        remaining++
        sources[j].onended = clean
        sources[j].stop(ended)
      }
      v = soundingPatch(v, controller, controller.timeline(now), phaseStart, note, velocity)
      if (drum && mid !== v.adsr[1]) {
        mid = v.adsr[1]
        ramp(out.gain, level * drumResponse(v.adsr).overall)
      }
      const next = key(v)
      if (timbre !== next) {
        for (const set of setters) set(v)
        timbre = next
      }
    },
    slide: (cents, time, seconds) => {
      if (!transpose) return
      const param = transpose.offset
      // Explicitly anchor each overlap. A future ramp with no starting
      // event otherwise bends the note before the finger reaches the key.
      const moving = time < slideEnd
      const before = moving
        ? slideFrom + (slideTo - slideFrom) * clamp((time - slideStart) / (slideEnd - slideStart))
        : slideTo
      param.cancelScheduledValues(time)
      if (moving) param.linearRampToValueAtTime(before, time)
      param.setValueAtTime(before, time)
      slideStart = time
      slideEnd = time + Math.max(0.003, seconds)
      slideFrom = before
      slideTo = spread + cents
      param.linearRampToValueAtTime(slideTo, slideEnd)
    },
    glide: (cents, seconds) => {
      if (!cents.length) return
      for (const target of detunes) {
        const param = target.param
        param.setValueAtTime(target.start + cents[0], at)
        for (let i = 1; i < cents.length; i++)
          param.linearRampToValueAtTime(target.start + cents[i], at + i * seconds)
      }
    },
    bend: (cents) => {
      for (const t of detunes) t.param.setTargetAtTime(t.start + cents, c.currentTime, 0.012)
    },
    stop: (time, fast = false) => {
      if (oneShot && !fast) return
      const t = Math.max(c.currentTime, time)
      if (t >= ended) return
      const rel = fast || drum ? 0.006 : 0.012 + release ** 2 * 0.94
      if (t <= at) {
        env.gain.cancelScheduledValues(at)
        env.gain.setValueAtTime(0, at)
      } else if (typeof env.gain.cancelAndHoldAtTime === 'function') env.gain.cancelAndHoldAtTime(t)
      else {
        env.gain.cancelScheduledValues(t)
        env.gain.setValueAtTime(env.gain.value, t)
      }
      env.gain.setTargetAtTime(0, t, rel * 0.29)
      ended = Math.min(ended, t + rel * 2)
      for (const stop of offlineStops) stop(ended)
      for (const s of sources)
        try {
          s.stop(ended)
        } catch {
          /* finished samples have already released */
        }
    },
  }
}
// Effects share a dry/wet control. Disconnect feedback on disposal, even for a sustained voice.
