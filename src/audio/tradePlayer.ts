import { playbackBuffer } from './files'
import { engine } from './engine'
import { capture, type Take } from './record'
import { midi } from '../lib/midi'
import { machine } from '../instrument/machine'
import { type SessionOptions, transport } from '../lib/transport'
import { type TakeMeta } from '../lib/progress'
import { type Phrase } from '../lib/music'
import { tradePhrase, type Turn } from '../course/trade'

export type Playback = 'bar' | 'listen' | 'reply' | 'record' | 'full' | 'midi'

/** Schedule the original sound, note reply and backing against one audio clock.
 * No automatic MIDI thru. No recording for an audition. */
export async function playTrade({
  turn,
  action,
  original,
  answer,
  recorded,
  base,
  input,
  lesson,
  alive,
  done,
}: {
  turn: Turn
  action: Playback
  original?: AudioBuffer
  answer?: Phrase
  recorded?: Take
  lesson: string
  base?: TakeMeta
  input: string
  alive: () => boolean
  done: (v: Take) => void
}) {
  const withRoom = action === 'record' || action === 'full'
  const single = action === 'bar' || action === 'listen'
  const register = action === 'record'
  const route = action === 'midi' ? midi.route : undefined
  if (action === 'midi' && !route) throw Error('Choose the OP-1 output in Connect before sending notes.')
  const clips: NonNullable<SessionOptions['clips']> = []
  const barSeconds = 240 / turn.bpm
  const until = action === 'listen' && original ? Math.min(turn.start + 18, original.duration) : turn.end
  const phrase =
    action === 'listen'
      ? { ...turn.bar, hits: [], beats: Math.max(0.05, ((until - turn.start) * turn.bpm) / 60) }
      : single
        ? turn.bar
        : tradePhrase(turn, answer, withRoom)
  if (!turn.bar.hits.length || (single && original)) {
    if (!original) throw Error('The original recording is still loading.')
    clips.push({
      buffer: original,
      beat: 0,
      from: turn.start,
      to: until,
      withBacking: turn.includesBacking,
    })
    if (!single && !answer) {
      // With audio and no note events the local example is the real sound with
      // a gap, so it also works for field recordings and non-pitched loops.
      clips.push({
        buffer: original,
        beat: 4,
        from: turn.start,
        to: turn.start + (turn.end - turn.start) * 0.75,
        withBacking: turn.includesBacking,
      })
    }
  }
  if (action === 'full' && recorded) {
    const buffer = await playbackBuffer(engine.start(), await recorded.audio.arrayBuffer())
    const from = Math.max(0, recorded.meta.downbeat ?? 0)
    clips.push({
      buffer,
      beat: 8,
      from,
      to: from + barSeconds * 2,
      withBacking: recorded.meta.includesBacking,
    })
  }
  if (!alive()) return
  const band = turn.band
  if (register) {
    if (machine.seq.on) throw Error('Turn off the sequencer to answer on the keys.')
    if (machine.kind !== turn.kind) machine.mode(turn.kind)
    const ready = await capture.arm({
      lesson: base?.lesson ?? lesson,
      project: base?.project,
      name: 'My answer · ' + (base?.name ?? 'Two bars').slice(0, 66),
      guide: 'Two-bar reply',
      intent: 'Change one part of the ending. Keep the pulse.',
      band,
      source: input,
      includeBacking: !!band && (!!band.song || band.backing !== 'off') && !!turn.includesBacking,
      tempo: turn.bpm,
      maxSeconds: barSeconds * 2 + 1,
    })
    if (!ready) throw Error(capture.error || 'Could not prepare recording.')
    if (!alive()) {
      capture.cancel()
      return
    }
  }
  const finish = async () => {
    if (capture.options?.guide !== 'Two-bar reply') return
    if (capture.mode === 'armed' || capture.mode === 'opening') capture.cancel()
    else if (capture.recording) {
      const take = await capture.finish()
      if (take && alive()) done(take)
    }
  }
  transport.start({
    mode: 'watch',
    phrase: single && clips.length ? { ...phrase, hits: [] } : phrase,
    bpm: turn.bpm,
    exchange: true,
    audition: true,
    preview: 'own',
    midiPass: route,
    clips,
    ...(single ? {} : band),
    count: register || route ? 4 : 0,
    click: register,
    takeStartBeat: register ? 8 : undefined,
    preRoll: register ? 0.12 : undefined,
    onStart: register
      ? (zero) => {
          if (capture.options) capture.options.downbeat = zero
          capture.begin()
        }
      : undefined,
    onEnd: register ? () => void finish() : undefined,
    onInterrupted: register ? () => void finish() : undefined,
  })
}
