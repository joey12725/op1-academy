import type { Fx, Quad } from '../instrument/patches'
import { filter, gain, pitchFilter } from './sound'

/** Quadrature pair. Both signals travel through the same length FIR.
 * At the sideband extremes the two carrier products cancel one image.
 * A short window makes this an approximation, most noticeably on sub bass.
 */
export function quadrature(n = 511) {
  const real = new Float32Array(n),
    imag = new Float32Array(n)
  const half = (n - 1) / 2
  real[half] = 1
  for (let i = 0; i < n; i++) {
    const offset = i - half
    if (offset % 2) imag[i] = (2 / (Math.PI * offset)) * (0.5 + 0.5 * Math.cos((Math.PI * offset) / half))
  }
  return [real, imag]
}
export const sidebandHz = (blue: number) => blue * 2 + blue ** 3 * 1200
type Controls = (a: number, b: number, d: number, e: number) => void

/** One live graph per insert. Encoder changes glide through the current
 * sound, including its echo, without cutting off the previous tail.
 */
export function effect(c: BaseAudioContext, to: AudioNode, type: Fx, params: Quad) {
  const input = c.createGain()
  const dry = gain(c, to, 0)
  const wet = gain(c, to, 0)
  input.connect(dry)
  const loops: AudioNode[] = []
  const sources: OscillatorNode[] = []
  const controls: Controls[] = []
  let init = true
  const set = (p: AudioParam, v: number, tau = 0.012) => {
    if (init) p.value = v
    else p.setTargetAtTime(v, c.currentTime, tau)
  }
  const change = (values: Quad) => {
    for (const apply of controls) apply(values[0] / 99, values[1] / 99, values[2] / 99, values[3] / 99)
    init = false
  }
  const insert = type === 'Nitro' || type === 'Punch' || type === 'Phone'
  controls.push((_a, _b, _d, e) => {
    const mix = type === 'Nitro' ? 1 : type === 'CWO' ? 0.8 : e
    set(dry.gain, insert ? 1 - mix : 1 - mix * 0.33)
    set(wet.gain, mix * (insert ? 0.86 : 0.68))
  })
  if (type === 'Delay' || type === 'Grid') {
    const grid = type === 'Grid'
    for (let i = 0; i < (grid ? 3 : 1); i++) {
      const delay = c.createDelay(2)
      const tone = filter(c, delay, 'lowpass', grid ? 3680 : 6100)
      const feedback = gain(c, tone, 0)
      input.connect(tone)
      delay.connect(feedback)
      const pan = c.createStereoPanner()
      pan.pan.value = i === 1 ? -0.68 : i === 2 ? 0.68 : 0
      delay.connect(pan)
      pan.connect(gain(c, wet, grid ? 0.48 : 1))
      loops.push(delay)
      controls.push((a, b, d) => {
        set(
          delay.delayTime,
          grid
            ? [0.031 + a * 0.108, 0.051 + b * 0.17, 0.071 + (a + b) * 0.047][i]
            : 0.055 + a * 0.74 * (1 - b * 0.63),
          0.035,
        )
        set(feedback.gain, d * 0.84)
      })
    }
  } else if (type === 'CWO') {
    const delay = c.createDelay(0.6)
    const tone = filter(c, delay, 'lowpass', 6300)
    const feedback = gain(c, tone, 0)
    const shifted = gain(c, wet)
    input.connect(tone)
    shifted.connect(feedback)
    loops.push(delay, shifted)
    const pair = quadrature()
    const at = c.currentTime + 0.001
    for (let i = 0; i < 2; i++) {
      const fir = c.createConvolver()
      const ir = c.createBuffer(1, pair[i].length, c.sampleRate)
      ir.getChannelData(0).set(pair[i])
      fir.normalize = false
      fir.buffer = ir
      const direction = gain(c, shifted, 1)
      const product = gain(c, direction, 0)
      delay.connect(fir)
      fir.connect(product)
      const carrier = c.createOscillator()
      if (!i) carrier.setPeriodicWave(c.createPeriodicWave([0, 1], [0, 0], { disableNormalization: true }))
      carrier.connect(product.gain)
      carrier.start(at)
      sources.push(carrier)
      controls.push((a, _b, _d, e) => {
        set(carrier.frequency, sidebandHz(a))
        if (i) set(direction.gain, 1 - 2 * e)
      })
    }
    controls.push((_a, b, d) => {
      set(delay.delayTime, 0.004 + b ** 2 * 0.415, 0.025)
      set(feedback.gain, d * 0.77)
    })
  } else if (type === 'Spring') {
    // Dispersive all-pass cascade and four differently tuned, damped springs.
    const tone = filter(c, wet, 'highpass', 128)
    const pickup = filter(c, tone, 'lowpass', 6000)
    const launch = c.createGain()
    let prior: AudioNode = input
    for (const hz of [325, 540, 880, 1500, 2900, 4300]) {
      const phase = c.createBiquadFilter()
      phase.type = 'allpass'
      phase.frequency.value = hz
      phase.Q.value = 3
      prior.connect(phase)
      prior = phase
    }
    prior.connect(launch)
    for (const [i, length] of [0.0247, 0.0391, 0.0617, 0.0719].entries()) {
      const coil = c.createDelay(0.25)
      const damp = filter(c, coil, 'lowpass', 4000)
      const feedback = gain(c, damp, 0)
      launch.connect(coil)
      coil.connect(feedback)
      const pan = c.createStereoPanner()
      pan.pan.value = [-0.71, 0.52, 0.72, -0.44][i]
      coil.connect(pan)
      pan.connect(gain(c, pickup, i % 2 ? 0.38 : -0.36))
      loops.push(coil)
      controls.push((_a, b, d) => {
        set(coil.delayTime, length * (0.78 + b * 0.92), 0.052)
        set(feedback.gain, 0.57 + 0.31 * b - 0.21 * d)
        set(damp.frequency, 650 + 8550 * (1 - d) ** 2)
      })
    }
    controls.push((a) => {
      set(pickup.frequency, 820 + 11000 * a * a)
      set(tone.frequency, 85 + a * 195)
    })
  } else if (type === 'Nitro') {
    const hp = filter(c, wet, 'highpass', 25)
    const lp = filter(c, hp, 'lowpass', 6400)
    input.connect(lp)
    const rectify = c.createWaveShaper()
    rectify.curve = new Float32Array([1, 0, 1])
    const amount = c.createGain()
    amount.connect(lp.detune)
    const follow = filter(c, amount, 'lowpass', 11, 0.5)
    input.connect(rectify)
    rectify.connect(follow)
    controls.push((a, b, d, e) => {
      set(lp.frequency, pitchFilter(a))
      set(hp.frequency, 24 * 2 ** (e * 7))
      set(lp.Q, 0.6 + d * 11)
      set(amount.gain, b * 7200)
    })
  } else {
    const phone = type === 'Phone'
    const saturate = c.createWaveShaper()
    saturate.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i / 1024 - 1) * 3) * 0.73)
    saturate.oversample = '2x'
    const drive = gain(c, saturate)
    const filt = filter(c, drive, phone ? 'bandpass' : 'lowpass', 480)
    input.connect(filt)
    if (phone) {
      const ring = gain(c, wet, 0.8)
      saturate.connect(ring)
      const carrier = c.createOscillator()
      carrier.type = 'square'
      const depth = c.createGain()
      carrier.connect(depth)
      depth.connect(ring.gain)
      carrier.start()
      sources.push(carrier)
      controls.push((a, b, d) => {
        set(filt.frequency, 420 + a * 1840)
        set(filt.Q, 0.85 + b * 4)
        set(drive.gain, 1 + b * 5)
        set(carrier.frequency, 37 + 3300 * d * d)
        set(depth.gain, 0.15 + d * 0.62)
      })
    } else {
      saturate.connect(wet)
      controls.push((a, b, d) => {
        set(filt.frequency, pitchFilter(a))
        set(filt.Q, 0.72 + d * 6)
        set(drive.gain, 0.43 + 3.2 * b)
      })
    }
  }
  change(params)
  return {
    type,
    input,
    change,
    dispose: () => {
      input.disconnect()
      dry.disconnect()
      wet.disconnect()
      for (const n of loops) n.disconnect()
      for (const n of sources) {
        n.disconnect()
        n.stop()
      }
    },
  }
}
