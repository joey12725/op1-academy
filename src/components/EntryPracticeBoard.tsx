import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { Movie, ScreenSpec } from '../instrument/movie'
import { screenMovie } from '../instrument/movie'
import { drawDisplay } from '../instrument/display'
import { entryActor } from '../instrument/entryActor'
import { EntryPractice, type PracticeInput } from '../instrument/entryPractice'
import { useMidi } from '../instrument/machine'
import { engine } from '../audio/engine'
import { capture } from '../audio/record'
import { sound, type Sound } from '../audio/sound'
import { quietForMusic } from '../lib/teacher'
import { registerName } from '../instrument/register'
import { inRange, LOW } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { panelShortcut } from '../instrument/panelKeys'
import { ScreenInstrument } from './ScreenInstrument'
import { NotePad } from './StepEditor'
import './entry-practice.css'

type PlayerFn = (movie: Movie, head: { fraction: number; playing: boolean; speed: number }) => ReactNode
type Props = { spec: ScreenSpec; close: () => void; edit: () => void; player: PlayerFn }

function Replay({ result, player }: { result: ScreenSpec; player: PlayerFn }) {
  const [movie] = useState(() => screenMovie(result))
  const [head] = useState(() => ({
    fraction: 0,
    playing: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    speed: 1,
  }))
  return (
    <div className="rehearsal-replay">
      <div>
        <h4>That’s your sequence.</h4>
        <p>Press the speaker to listen. Can you hear where you left space?</p>
        <p>Try it from memory, or move one sound and see what changes.</p>
        <p className="setting-hint">
          Only the practice copy changed. Nothing was saved to the OP-1 or sent to Astra.
        </p>
      </div>
      {player(movie, head)}
    </div>
  )
}

export function EntryPracticeBoard({ spec, close, edit, player }: Props) {
  const { label } = useNoteNames()
  const [p, change] = useState(() => new EntryPractice(spec))
  const [revision, render] = useReducer((x) => x + 1, 0)
  const [hints, cue] = useState(true)
  p.hints = hints
  const bridge = useMidi()
  const [audible, hear] = useState(!bridge.input || bridge.remote !== 'off')
  const audio = useRef(audible)
  audio.current = audible
  const voices = useRef<Sound[]>([])
  const display = useRef<HTMLCanvasElement>(null)
  const done = p.done
  const result = useMemo(() => (done ? p.result() : undefined), [p, done])
  const stop = useCallback(() => {
    for (const v of voices.current) v.stop(engine.time, true)
    voices.current = []
  }, [])
  const preview = useCallback(
    (key: string) => {
      if (
        !audio.current ||
        p.done ||
        document.hidden ||
        capture.busy ||
        p.action?.kind === 'bank' ||
        !/^n\d+$/.test(key)
      )
        return
      const pitch = Number(key.slice(1)) + LOW
      if (!inRange(pitch)) return
      try {
        const context = engine.start()
        const now = context.currentTime
        voices.current = voices.current.filter((v) => v.ends > now)
        if (voices.current.length >= 6) voices.current.shift()?.stop(now, true)
        const patch = p.movie.sample(0).state.patch
        const v = sound(context, engine.listeningBus, patch, pitch + p.octave * 12, 0.4, now)
        v.stop(now + 0.26)
        voices.current.push(v)
      } catch {
        hear(false)
      }
    },
    [p],
  )
  const input = useCallback(
    (event: PracticeInput) => {
      if ('key' in event && event.down && !p.held.has(event.source)) preview(event.key)
      p.input(event)
      render()
    },
    [p, preview],
  )
  useEffect(() => {
    const reset = () => {
      stop()
      input({ reset: true })
    }
    const keypress = (e: KeyboardEvent) => {
      if (e.type === 'keydown' && (e.metaKey || e.ctrlKey || e.altKey)) return
      if (e.code === 'BracketRight' || e.code === 'BracketLeft') {
        e.preventDefault()
        e.stopPropagation()
        if (e.type === 'keydown') input({ dial: 0, delta: e.code === 'BracketRight' ? 1 : -1 })
        return
      }
      const key = panelShortcut(e.code)
      if (!key) return
      e.stopPropagation()
      e.preventDefault()
      if (e.repeat) return
      input({ key, source: 'keyboard:' + e.code, down: e.type === 'keydown' })
    }
    window.dispatchEvent(new Event('quiet-screen-loops'))
    quietForMusic('step rehearsal', true)
    const release = bridge.rehearse(
      () => (p.action?.kind === 'bank' ? 'synth' : p.kind),
      input,
      () => p.octave,
    )
    window.addEventListener('blur', reset)
    window.addEventListener('stop-players', reset)
    window.addEventListener('keydown', keypress, true)
    window.addEventListener('keyup', keypress, true)
    return () => {
      release()
      stop()
      quietForMusic('step rehearsal', false)
      window.removeEventListener('blur', reset)
      window.removeEventListener('stop-players', reset)
      window.removeEventListener('keydown', keypress, true)
      window.removeEventListener('keyup', keypress, true)
    }
  }, [p, input, stop, bridge])
  useEffect(() => {
    if (p.done) return
    const c = display.current?.getContext('2d', { alpha: false })
    if (c) drawDisplay(c, 0, entryActor(p, false, false).preview!)
  }, [p, revision, hints])
  const restart = (guided: boolean) => {
    cue(guided)
    change(new EntryPractice(spec))
  }
  const tap = (key: string) => {
    if (!p.pressed.has(key)) preview(key)
    p.tap(key)
    render()
  }
  const turn = (dial: number, delta: number) => input({ dial, delta })
  const a = p.action
  const assigned = a?.kind === 'bank'
  const shifts = p.steps.some((s) => s.button)
  const header = a?.button
    ? 'Change octave'
    : assigned
      ? 'Choose a pattern'
      : a?.kind === 'release'
        ? 'Last move'
        : 'Step ' + ((a?.step ?? 0) + 1)
  const control = (id: string) => hints && a?.kind === id
  const latched = p.held.has('tap:shift')
  return (
    <>
      {result ? (
        <Replay result={result} player={player} />
      ) : (
        <>
          <div className="rehearsal-info">
            <div>
              <span>
                Move {p.index + 1} of {p.steps.length}
              </span>
              <progress max={p.steps.length} value={p.index} aria-label="Moves completed" />
            </div>
            <div className="row wrap">
              <button
                className="chip"
                aria-pressed={audible}
                onClick={() => {
                  if (audible) stop()
                  hear(!audible)
                }}
              >
                {audible ? <Volume2 /> : <VolumeX />}Key sounds
              </button>
              <button className="chip" aria-pressed={hints} onClick={() => cue(!hints)}>
                {hints ? <Eye /> : <EyeOff />}Hints
              </button>
            </div>
          </div>
          <div className="rehearsal-prompt" aria-live="polite">
            <b>{hints ? p.guideText : 'Enter the sequence from memory.'}</b>
            <span>{p.error || (hints && p.shortcuts ? 'Computer keys · ' + p.shortcuts : '')}</span>
          </div>
          <div className="rehearsal-layout">
            <div>
              <ScreenInstrument
                movie={p.movie}
                head={{ fraction: 0, playing: false }}
                interaction={{
                  showHands: hints,
                  pose: (hands, notes) => entryActor(p, hands, notes),
                  tap,
                  turn,
                }}
              />
              <p className="setting-hint">
                Tap Shift to keep it down, then tap the keys.{' '}
                {spec.screen === 'Endless'
                  ? 'Tap → alone for a rest or with a note to extend it.'
                  : 'Let go of Shift before dragging blue up to move forward.'}{' '}
                You can also hold the keys on your computer.
              </p>
              {bridge.input && (
                <p className="setting-hint">
                  {bridge.remote === 'off'
                    ? 'MIDI notes are active. Use Shift here. For hardware buttons and knobs use CTRL and enable them in Connect.'
                    : 'MIDI notes and CTRL buttons go to this exercise only.'}
                </p>
              )}
            </div>
            <div>
              <div className="between wrap rehearsal-screen-caption">
                <strong>Your screen</strong>
                <span>{hints ? header : 'Hints off'}</span>
              </div>
              <canvas
                ref={display}
                className="entry-display"
                width={960}
                height={480}
                role="img"
                aria-label="Your practice pattern"
              />
              <div className="rehearsal-controls">
                <button
                  className="chip"
                  aria-pressed={p.shift}
                  data-needed={((control('keys') || control('rest')) && !p.shift) || undefined}
                  onClick={() => tap('shift')}
                >
                  Shift{latched ? ' · held' : ''}
                </button>
                {spec.screen !== 'Endless' && (
                  <div className="entry-turn" data-needed={control('move') || undefined}>
                    <button aria-label="Turn blue back" onClick={() => turn(0, -1)}>
                      <ChevronLeft />
                    </button>
                    <span>Blue · {p.seq.cursor + 1}</span>
                    <button aria-label="Turn blue forward" onClick={() => turn(0, 1)}>
                      <ChevronRight />
                    </button>
                  </div>
                )}
                {shifts &&
                  spec.screen === 'Pattern' &&
                  ['synth', 'seq'].map((button) => (
                    <button
                      key={button}
                      className="chip"
                      data-needed={(hints && a?.button === button) || undefined}
                      aria-pressed={button === 'synth' ? p.onSynth : !p.onSynth}
                      onClick={() => tap(button)}
                    >
                      {button === 'synth' ? 'Synth' : 'Sequencer'}
                    </button>
                  ))}
                {shifts && (
                  <button
                    className="chip"
                    aria-label="Left arrow"
                    data-needed={(hints && a?.button === 'left') || undefined}
                    onClick={() => tap('left')}
                  >
                    <ArrowLeft />
                  </button>
                )}
                {(spec.screen !== 'Finger' || shifts) && (
                  <button
                    className="chip"
                    aria-label="Right arrow"
                    data-needed={
                      (hints && (control('rest') || p.needsTie || a?.button === 'right')) || undefined
                    }
                    onClick={() => tap('right')}
                  >
                    <ArrowRight />
                  </button>
                )}
              </div>
              <div className="entry-held" aria-live="off">
                {shifts && registerName(p.octave) + ' · '}
                {p.notes.length
                  ? 'Held · ' + p.notes.map((n) => label(n, assigned ? 'synth' : p.kind, true)).join(' + ')
                  : p.shift
                    ? 'Shift is down'
                    : 'All keys up'}
              </div>
              <details className="entry-pad">
                <summary>Key buttons and shortcuts</summary>
                <p className="setting-hint">
                  {spec.screen !== 'Endless' ? 'Use [ and ] to turn blue. ' : ''}
                  {p.kind === 'synth' ? 'A plays ' + label(60 + p.octave * 12, 'synth', true) + '. ' : ''}Z
                  and X play the first two white keys. With touch, a chord stays down until you finish it.
                  Tap a held note to release it.
                </p>
                <NotePad
                  shortcuts
                  register={p.octave}
                  kind={assigned ? 'synth' : p.kind}
                  notes={p.notes}
                  toggle={(n) => tap('n' + (n - LOW - p.octave * 12))}
                />
              </details>
            </div>
          </div>
        </>
      )}
      <footer className="between wrap">
        <button className="chip" onClick={close}>
          Back to example
        </button>
        <div className="row wrap">
          {p.done && (
            <button className="chip" onClick={edit}>
              Change a step
            </button>
          )}
          <button className="chip" onClick={() => restart(true)}>
            <RotateCcw />
            Start over
          </button>
          {p.done && (
            <button className="btn small primary" onClick={() => restart(false)}>
              Try from memory
            </button>
          )}
        </div>
      </footer>
      {!done && (
        <p className="setting-hint">
          Practice copy · no changes to Jam, no MIDI output or uploads. Finish by releasing Shift.
        </p>
      )}
    </>
  )
}
