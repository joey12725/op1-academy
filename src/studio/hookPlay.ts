import { capture, captureError, type Take } from '../audio/record'
import { engine } from '../audio/engine'
import { playbackBuffer } from '../audio/files'
import { homeBand, homeComparison, homeName, type HomeSet } from '../course/homes'
import { lessonById } from '../course/course'
import { machine } from '../instrument/machine'
import { type Accompaniment, type TakeMeta } from '../lib/progress'
import { transport } from '../lib/transport'
import { stopSpeech } from '../lib/teacher'
import { notify, stopEverything, ui, useUI } from '../lib/ui'

const backingBar = (beats: number) => ({ kind: 'synth' as const, beats, hits: [] })

export function playHook(band: Accompaniment) {
  stopSpeech()
  if (
    transport.mode === 'jam' &&
    transport.options?.loop &&
    transport.options.grid &&
    !transport.options.through
  ) {
    transport.changeBacking({ ...band, ghost: false, click: false, drop: 'off' })
    return
  }
  transport.start({ mode: 'jam', loop: true, bpm: machine.tempo, phrase: backingBar(32), ...band })
}

export async function recordHook(band: Accompaniment, keep: (take: TakeMeta) => void, done: () => void) {
  if (capture.busy || !band.home) return
  if (capture.preview) {
    ui({ modal: 'review', reviewId: undefined })
    return
  }
  stopEverything()
  stopSpeech()
  engine.start()
  const bpm = machine.tempo
  if (machine.kind !== 'synth' || machine.seq.on) machine.mode('synth', true)
  const workshop = useUI.getState().workshop
  const lesson = workshop ? lessonById(workshop.id) : undefined
  const low = homeName(band.home)
  ui({ timer: true })
  const started = await capture.arm({
    guide: 'Three notes',
    lesson: lesson?.id ?? 'jam',
    project: lesson?.project,
    tempo: bpm,
    maxSeconds: 40,
    includeBacking: false,
    name: 'Three notes · low ' + low,
    intent: 'Find a rhythm and an ending that work over low ' + low + '.',
    band: structuredClone(band),
  })
  if (!started) {
    if (capture.error) notify(capture.error)
    done()
    return
  }
  transport.start({
    mode: 'jam',
    bpm,
    phrase: backingBar(16),
    ...band,
    count: 4,
    preRoll: 0.21,
    onStart(zero) {
      if (!capture.options) return
      capture.options.downbeat = zero
      capture.begin()
    },
    async onEnd() {
      try {
        const take = await capture.finish()
        if (!take || take !== capture.preview) return
        const meta = await capture.keep()
        if (meta) keep(meta)
      } finally {
        done()
      }
    },
    onInterrupted() {
      if (capture.recording) void capture.finish()
      else if (capture.mode === 'armed' || capture.mode === 'opening') capture.cancel()
      done()
    },
  })
}

// Both passes reuse the same decoded performance, including its timing and
// timbre. Changing the oscillator under it must not quantise the learner.
export async function compareHook(
  take: Take,
  set: HomeSet,
  valid: () => boolean,
  finish: (complete: boolean) => void,
) {
  const part = homeComparison(take.meta, set)
  if (!part || capture.busy) return
  stopEverything()
  stopSpeech()
  try {
    const c = engine.start()
    const buffer = await playbackBuffer(c, await take.audio.arrayBuffer())
    if (!valid() || capture.busy || transport.live) {
      finish(false)
      return
    }
    if (buffer.duration < part.clips[0].to - 0.16)
      throw new Error('That recording ended early. Play all four bars to compare both endings.')
    transport.start({
      mode: 'jam',
      phrase: backingBar(32),
      bpm: part.bpm,
      clips: part.clips.map((clip) => ({ ...clip, buffer })),
      through: homeBand(part.lows, part.grid),
      onEnd: () => finish(true),
      onInterrupted: () => finish(false),
    })
  } catch (e) {
    finish(false)
    notify(captureError(e))
  }
}
