import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { ArrowLeft, Check, Ear, Eye, Headphones, Minus, Plus, RotateCcw, Square } from 'lucide-react'
import { DialPractice } from '../instrument/dialPractice'
import { toggleDial } from '../instrument/dialLimits'
import { drawDisplay } from '../instrument/display'
import type { Movie, ScreenSpec } from '../instrument/movie'
import { playScreen, type ScreenPlayback } from '../audio/screenPlayer'
import { useMidi } from '../instrument/machine'
import { quietForMusic } from '../lib/teacher'
import { notify } from '../lib/ui'
import { ScreenInstrument } from './ScreenInstrument'
import type { PracticeInput } from '../instrument/entryPractice'
import './dial-practice.css'

type Side = 'mine' | 'example'
type Props = { movie: Movie; close: () => void; use: (spec: ScreenSpec) => void }

export function DialPracticeBoard({ movie, close, use }: Props) {
  const [study] = useState(() => new DialPractice(movie))
  const [, render] = useReducer((n) => n + 1, 0)
  const [selected, choose] = useState<Side>()
  const audio = useRef<ScreenPlayback | undefined>(undefined)
  const hearing = useRef<Side | undefined>(undefined)
  const bridge = useMidi()
  const reference = useRef<HTMLCanvasElement>(null)
  const mine = useRef<HTMLCanvasElement>(null)
  const [ready, answer] = useState(false)
  const [angle, showAngle] = useState(false)
  const stop = useCallback(() => {
    audio.current?.stop()
    audio.current = undefined
    hearing.current = undefined
    choose(undefined)
    quietForMusic('dial practice', false)
  }, [])
  const play = useCallback(
    (side: Side) => {
      const next = side === 'mine' ? study.own : study.goal
      if (!audio.current) {
        window.dispatchEvent(new Event('quiet-screen-loops'))
        try {
          audio.current = playScreen(next, 1, 0)
        } catch {
          stop()
          notify('Turn on browser audio to compare the settings.')
          return
        }
      }
      if (audio.current) {
        quietForMusic('dial practice', true)
        audio.current.adjust?.(next, side === 'mine' && study.tapped)
        hearing.current = side
        choose(side)
      }
    },
    [study, stop],
  )
  const updated = useCallback(
    (old: Movie, dry: boolean) => {
      if (old !== study.own || dry !== study.tapped) {
        answer(false)
        if (audio.current) play('mine')
      }
      render()
    },
    [study, play],
  )
  const input = useCallback(
    (e: PracticeInput) => {
      const old = study.own,
        dry = study.tapped
      study.input(e)
      updated(old, dry)
    },
    [study, updated],
  )
  const hold = (key: string, down: boolean, source: string) => input({ key, down, source })
  const turn = (dial: number, delta: number) => input({ dial, delta })
  const seconds = useCallback(
    () => (audio.current ? audio.current.position() * movie.duration : 0.46),
    [movie],
  )
  useEffect(() => {
    const reset = () => {
      stop()
      input({ reset: true })
    }
    const hidden = () => {
      if (document.hidden) reset()
    }
    const f = (event: KeyboardEvent) => {
      const down = event.type === 'keydown'
      if (down && (event.ctrlKey || event.altKey || event.metaKey)) return
      switch (event.code) {
        case 'ShiftLeft':
        case 'ShiftRight':
          input({ key: 'shift', down, source: event.code })
          break
        case 'BracketLeft':
        case 'BracketRight':
          if (down) input({ dial: study.index, delta: event.code === 'BracketLeft' ? -1 : 1 })
          break
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    const unroute = bridge.rehearse(() => study.voice, input)
    window.addEventListener('quiet-screen-loops', resetSound)
    window.addEventListener('stop-players', reset)
    window.addEventListener('keydown', f, true)
    window.addEventListener('keyup', f, true)
    window.addEventListener('blur', reset)
    document.addEventListener('visibilitychange', hidden)
    function resetSound() {
      if (audio.current) stop()
    }
    let tick = 0,
      last = -1
    const draw = (time: number) => {
      tick = requestAnimationFrame(draw)
      if (time - last < 40) return
      last = time
      const t = seconds()
      const ctx = mine.current?.getContext('2d')
      const example = reference.current?.getContext('2d')
      if (example)
        drawDisplay(
          example,
          t * 1000,
          study.goal.sample(t).state,
          hearing.current === 'example' ? audio.current?.levels?.() : undefined,
        )
      if (ctx) {
        const m = study.own.sample(t).state
        if (study.spec.bypass) m.settings.mix.fxOn = !study.tapped
        drawDisplay(ctx, t * 1000, m, hearing.current === 'mine' ? audio.current?.levels?.() : undefined)
      }
    }
    tick = requestAnimationFrame(draw)
    return () => {
      unroute()
      cancelAnimationFrame(tick)
      stop()
      window.removeEventListener('quiet-screen-loops', resetSound)
      window.removeEventListener('stop-players', reset)
      window.removeEventListener('keydown', f, true)
      window.removeEventListener('keyup', f, true)
      window.removeEventListener('blur', reset)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [input, stop, seconds, bridge, study])
  const restart = (blind: boolean) => {
    stop()
    study.reset(blind)
    answer(false)
    showAngle(false)
    render()
  }
  const visible = study.hints || ready
  const success = visible && study.done
  const prompt =
    ready && !study.hints && !study.done
      ? study.waitingForBypass
        ? 'Now press T3 to bypass the effect.'
        : 'Compare your ' + study.name.toLowerCase() + ' with the example, then try again.'
      : study.hint
  const asked = study.spec.screen === 'Master effect' || study.spec.screen === 'Pan'
  const sample = (which: Side, label: string) => (
    <button className="chip" aria-pressed={selected === which} onClick={() => play(which)}>
      <Headphones />
      {label}
    </button>
  )
  return (
    <div className="dial-study">
      <div className="between wrap">
        <div>
          <h4>
            {study.hints ? 'Match one dial' : 'Find it by ear'} · {study.name}
          </h4>
          <p>{study.question}</p>
        </div>
        <button className="chip" aria-pressed={!study.hints} onClick={() => restart(study.hints)}>
          {study.hints ? <Ear /> : <Eye />}
          {study.hints ? 'Try by ear' : 'Show the move'}
        </button>
      </div>
      <div className="dial-lesson">
        <div>
          <ScreenInstrument
            movie={movie}
            head={{ playing: !!selected, fraction: 0 }}
            interaction={{
              live: true,
              turn,
              hold,
              showHands: study.hints,
              tap: (key) => input({ key, down: true, source: 'click' }),
              pose: (hands, notes) => study.pose(hands, notes, seconds()),
            }}
          />
          <div className="dial-move" data-dial={study.index}>
            {study.shiftNeeded && (
              <button
                className="chip"
                onClick={() => hold('shift', !study.shiftKeys.has('lock'), 'lock')}
                aria-pressed={!!study.shiftKeys.size}
              >
                Hold Shift
              </button>
            )}
            <button className="chip" aria-label="Turn down" onClick={() => turn(study.index, -1)}>
              <Minus />
            </button>
            <label>
              <span>
                {study.colorLabel} · {study.name}
              </span>
              <input
                type="range"
                min={study.range[0]}
                max={study.range[1]}
                step={toggleDial(study.spec, study.index) ? 99 : 1}
                aria-label={'Practice ' + study.name}
                value={study.value}
                onChange={(e) => {
                  const before = study.own,
                    dry = study.tapped
                  study.slide(e.currentTarget.valueAsNumber)
                  updated(before, dry)
                }}
              />
            </label>
            <button className="chip" aria-label="Turn up" onClick={() => turn(study.index, 1)}>
              <Plus />
            </button>
            {visible && study.waitingForBypass && (
              <button className="chip" onClick={() => input({ source: 'panel', key: 't3', down: true })}>
                T3 · Bypass
              </button>
            )}
          </div>
          <div className="dial-hint" role="status" data-done={success}>
            {success ? <Check /> : null}
            {success ? 'You found it. Which setting belongs in your own music?' : prompt}
          </div>
        </div>
        <div>
          <div className="dial-sides">
            <div data-active={selected === 'example'}>
              <div className="between">
                <strong>Example</strong>
                {visible && <output>{study.desired}</output>}
              </div>
              {visible ? (
                <canvas width={640} height={320} ref={reference} aria-label="Example display" role="img" />
              ) : (
                <div className="dial-blind">
                  <Ear />
                  Listen first
                </div>
              )}
            </div>
            <div data-active={selected === 'mine'}>
              <div className="between">
                <strong>Mine</strong>
                <output>{study.tapped ? 'Bypassed' : study.reading}</output>
              </div>
              <canvas width={640} height={320} ref={mine} role="img" aria-label="My practice display" />
            </div>
          </div>
          <div className="row wrap dial-ears">
            {sample('example', 'Hear example')}
            {sample('mine', 'Hear mine')}
            {selected && (
              <button className="chip" aria-label="Stop comparison" onClick={stop}>
                <Square />
              </button>
            )}
          </div>
          {!study.hints && !ready && (
            <button className="btn small primary" onClick={() => answer(true)}>
              Reveal setting
            </button>
          )}
          <p className="setting-hint">
            Drag or scroll the dial. The bracket keys [ ] also turn it.{' '}
            {asked
              ? 'Headphones help here.'
              : 'Listen across a few notes. Some changes begin on the next key press.'}
          </p>
          <button className="text-link" onClick={() => showAngle(!angle)} aria-expanded={angle}>
            Find it on my OP-1
          </button>
          {angle && (
            <div className="dial-hardware">
              <b>{movie.setup}</b>
              <p>
                Try the same move on a different sound. {study.shiftNeeded ? 'Keep Shift down. ' : ''}Use
                your ears to choose where to stop. The numbers describe the practice copy.
              </p>
            </div>
          )}
        </div>
      </div>
      <footer className="between wrap">
        <button className="chip" onClick={close}>
          <ArrowLeft />
          Back to loop
        </button>
        <button className="chip" onClick={() => restart(!study.hints)}>
          <RotateCcw />
          Reset this dial
        </button>
        <button
          className="btn small primary"
          onClick={() => use({ ...study.own.request!, from: study.start, bypass: study.tapped })}
        >
          Use my setting in the example
        </button>
      </footer>
      <div className="setting-hint">Local practice · your patch, Tape and chat stay unchanged.</div>
    </div>
  )
}
