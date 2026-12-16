import { editSource, switchingLoops } from '../instrument/deckMovie'
import { MasterBus } from './master'
import { demoSource } from './arrange'
import { gain, filter } from './sound'
import { effect } from './effects'
import { type Movie, screenMovie, tapeBeat } from '../instrument/movie'
import { clamp, mod } from '../lib/music'
import type { ScreenPlayback } from './screenPlayer'

/** Render the miniature's four demo tracks only. Pulling audio from the
 * live tape here would risk both feedback and leaking a private take. */
export function demoTracks(movie: Movie, bpm: number, track: number) {
  const stems = demoSource(bpm).stems
  const rate = stems[0].rate
  const seconds = movie.duration
  const frames = Math.ceil(seconds * rate)
  const quarter = 60 / bpm,
    name = movie.title
  const mode = movie.request?.mode
  const sparse = name === 'Loop' && switchingLoops(mode)
  track = (movie.request?.track ?? track + 1) - 1
  const tracks = stems.map(() => new Float32Array(frames))
  for (let i = 0; i < frames; i++) {
    const t = i / rate,
      beat = t / quarter
    if (name === 'Break' && beat >= 3 && beat < 5) continue
    const pos = tapeBeat(name, beat, true, mode)
    if (pos < 0) continue
    const index = Math.round(pos * quarter * rate)
    let fade = Math.min(1, (i + 1) / 96, (frames - i) / 96)
    if (name === 'Break') fade *= clamp(Math.min(Math.abs(beat - 3), Math.abs(beat - 5)) * quarter * 300)
    if (name === 'Loop') fade *= clamp(Math.min(mod(pos, 4), 4 - mod(pos, 4)) * quarter * 300)
    if (name === 'Chop' && beat >= 3 && beat < 5) {
      const local = mod(beat - 3, 0.25)
      fade *= clamp(Math.min(local, 0.25 - local) * quarter * 300)
    }
    for (let j = 0; j < 4; j++) {
      if (sparse && j % 2 === 0 && pos >= 4) continue
      if (name === 'Lift and drop') {
        const source = editSource(mode, pos, j, track)
        if (source >= 0) tracks[j][i] = (stems[j].mono[Math.round(source * quarter * rate)] ?? 0) * fade
        continue
      }
      if (name === 'Tape' && mode === 'crank' && j !== track) continue
      const recording = name === 'Tape' && j === track && mode !== 'speed'
      const level = recording ? (movie.request?.values?.[3] ?? 80) / 80 : 1
      const layer = recording && mode === 'overdub' ? (stems[(j + 1) % 4].mono[index] ?? 0) * 0.62 : 0
      tracks[j][i] = ((stems[j].mono[index] ?? 0) * level + layer) * fade
    }
  }
  return { tracks, rate }
}

export function playScreenDeck(
  view: Movie,
  c: AudioContext,
  to: AudioNode,
  speed: number,
  fraction: number,
): ScreenPlayback {
  let movie = screenMovie(view.request!)
  const initial = movie.sample(0).state
  const { tracks, rate } = demoTracks(movie, initial.tempo, initial.tape.track)
  const out = gain(c, to, movie.request?.silent === 'volume' ? 0 : 0.72)
  const bus = new MasterBus(c, initial.settings.mix.master)
  bus.output.connect(out)
  const drive = bus.input
  const release = movie.request?.bypass === true
  const withFx = movie.title === 'Master effect'
  const processed = withFx ? gain(c, drive, !release || fraction < 0.5 ? 1 : 0) : drive
  const plain = withFx ? gain(c, drive, !release || fraction < 0.5 ? 0 : 1) : undefined
  const fx =
    movie.title === 'Master effect'
      ? effect(c, processed, initial.settings.mix.effect, initial.settings.mix.fx)
      : undefined
  const hi = filter(c, fx?.input ?? drive, 'highshelf', 5300),
    mid = filter(c, hi, 'peaking', 1070),
    lo = filter(c, mid, 'lowshelf', 220)
  if (plain) hi.connect(plain)
  const channels = tracks.map((mono) => {
    const clip = c.createBuffer(1, mono.length, rate)
    clip.getChannelData(0).set(mono)
    const source = c.createBufferSource()
    source.buffer = clip
    source.loop = true
    source.loopEnd = movie.duration
    source.playbackRate.value = speed
    const pan = c.createStereoPanner()
    pan.connect(lo)
    const fader = gain(c, pan, 0.8)
    source.connect(fader)
    return { source, pan, fader }
  })
  const from = c.currentTime + 0.025
  const position = () => mod(fraction + (Math.max(0, c.currentTime - from) * speed) / movie.duration, 1)
  const ramp = (param: AudioParam, v: number) => param.setTargetAtTime(v, c.currentTime, 0.018)
  let nextEdge = fraction < 0.5 ? 0.5 : 1
  const adjust = () => {
    if (plain && release) {
      // Schedule the dry downbeat on the audio clock, independently of paint.
      const half = (movie.duration * 0.5) / speed
      const elapsed = ((c.currentTime - from) * speed) / movie.duration + fraction
      if (elapsed > nextEdge + 0.5) nextEdge = Math.floor(elapsed * 2) / 2
      while (nextEdge < elapsed + 0.16 / half) {
        const t = Math.max(c.currentTime, from + ((nextEdge - fraction) * movie.duration) / speed)
        const wet = nextEdge % 1 === 0 ? 1 : 0
        plain.gain.setTargetAtTime(1 - wet, t, 0.002)
        processed.gain.setTargetAtTime(wet, t, 0.002)
        nextEdge += 0.5
      }
    }
    const {
      tape: t,
      settings: { mix: m },
    } = movie.sample(position() * movie.duration).state
    channels.forEach(({ pan, fader }, i) => {
      ramp(pan.pan, t.pans[i])
      ramp(fader.gain, t.volumes[i] / 100)
    })
    if (movie.request?.silent === 'volume') ramp(out.gain, m.volume / 100)
    bus.set(m.master)
    ;[lo, mid, hi].forEach((n, i) => ramp(n.gain, ((m.eq[i] - 50) * 0.3 * m.eq[3]) / 99))
    fx?.change(m.fx)
  }
  adjust()
  const timer = setInterval(adjust, 30)
  for (const { source } of channels) source.start(from, fraction * movie.duration)
  let done = false
  return {
    position,
    levels: () => bus.levels,
    adjust(next, bypass = false) {
      if (
        !done &&
        movie.targets &&
        next.targets &&
        next.request &&
        next.title === movie.title &&
        next.duration === movie.duration
      ) {
        movie = screenMovie(next.request)
        if (plain && !release) {
          ramp(plain.gain, bypass ? 1 : 0)
          ramp(processed.gain, bypass ? 0 : 1)
        }
      }
    },
    stop() {
      if (done) return
      done = true
      clearInterval(timer)
      out.gain.setTargetAtTime(0, c.currentTime, 0.004)
      channels.forEach(({ source }) => source.stop(c.currentTime + 0.03))
      setTimeout(() => {
        out.disconnect()
        bus.dispose()
        fx?.dispose()
      }, 45)
    },
  }
}
