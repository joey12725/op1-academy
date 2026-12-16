import { renderOffline, offlineContext } from './offline'
import { wave } from './files'
import type { Take } from './record'
import { samplePath } from './readHead'
import { sound } from './sound'
import { settingFraction } from '../instrument/dialTrace'
import { screenMovie, type ScreenSpec } from '../instrument/movie'
import { isSampler } from '../instrument/dialLimits'
import { rememberSound } from '../instrument/localSound'

export type SampleReview = {
  screen: ScreenSpec
  scope: 'played key' | 'whole recording'
  recordingSeconds: number
  sentSeconds: number
  heldSeconds?: number
}
export type ReviewedSample = { take: Take; detail: SampleReview }
export async function reviewSound(
  spec: ScreenSpec,
  sample: AudioBuffer,
  whole = false,
): Promise<ReviewedSample> {
  if (!isSampler(spec)) throw Error('Choose a sampler screen.')
  const movie = screenMovie(spec)
  const { state } = movie.sample(movie.duration * settingFraction(spec))
  const path = samplePath(state.patch, state.current)
  const gate = 1.02
  let pcm: AudioBuffer
  if (whole) pcm = sample
  else {
    const span = (sample.duration * (path.end - path.start)) / path.speed
    const release = state.kind === 'drum' ? 0.012 : 0.024 + 1.88 * (state.patch.adsr[3] / 99) ** 2
    const seconds = path.oneShot
      ? span
      : path.loopOut > path.loopIn
        ? gate + release
        : Math.min(span, gate + release)
    const length = Math.ceil(44100 * (Math.max(0.15, seconds) + 0.02))
    const ctx = await offlineContext(1, length, 44100)
    // Trim before playback as well as in the sampler. Even an interpolator
    // reaching beyond an edit can only read silence outside the selection.
    const safe = ctx.createBuffer(1, sample.length, sample.sampleRate)
    const start = Math.ceil((path.reverse ? 1 - path.end : path.start) * sample.length - 1e-8)
    const end = Math.floor((path.reverse ? 1 - path.start : path.end) * sample.length + 1e-8)
    if (end <= start) throw Error('Choose a longer slice.')
    safe.getChannelData(0).set(sample.getChannelData(0).subarray(start, end), start)
    const voice = sound(ctx, ctx.destination, state.patch, state.current, 0.86, 0, safe)
    voice.stop(gate)
    pcm = await renderOffline(ctx)
  }
  const audio = wave([pcm.getChannelData(0)], pcm.sampleRate)
  const detail: SampleReview = {
    screen: rememberSound({ ...movie.request! }, sample),
    scope: whole ? 'whole recording' : 'played key',
    recordingSeconds: sample.duration,
    sentSeconds: pcm.duration,
    heldSeconds: !whole && !path.oneShot ? gate : undefined,
  }
  return {
    detail,
    take: {
      audio,
      meta: {
        id: crypto.randomUUID(),
        name: 'Listen to this sample',
        date: Date.now(),
        seconds: pcm.duration,
        bpm: state.tempo,
        lesson: 'jam',
        kind: state.kind,
        notes: [],
        source: 'file',
        device: 'Sampler preview',
        intent: detail.scope,
        guide: 'Screen example',
        type: audio.type,
        kit: [],
        patch: spec.screen,
      },
    },
  }
}
