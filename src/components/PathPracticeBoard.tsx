import { useEffect, useRef, useState, useReducer, useCallback } from 'react'
import { ArrowLeft, ArrowRight, Eye, EyeOff, Minus, Plus, RotateCcw } from 'lucide-react'
import { PathPractice } from '../instrument/pathPractice'
import type { PracticeInput } from '../instrument/entryPractice'
import { panelShortcut } from '../instrument/panelKeys'
import { controls, useMidi } from '../instrument/machine'
import { drawDisplay } from '../instrument/display'
import type { ScreenSpec } from '../instrument/movie'
import { ScreenInstrument } from './ScreenInstrument'
import { LOW } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import './path-practice.css'

const controlKeys = [
  'synth',
  'drum',
  'tape',
  'mixer',
  't1',
  't2',
  't3',
  't4',
  'shift',
  'seq',
  'help',
  'tempo',
  's1',
  'mic',
  'album',
  'stop',
]
const colors = ['Blue', 'Green', 'White', 'Orange']

export function PathPracticeBoard({
  spec,
  deck = false,
  back,
  result,
}: {
  spec: ScreenSpec
  deck?: boolean
  back: () => void
  result: () => void
}) {
  const { label } = useNoteNames()
  const [study] = useState(() => new PathPractice(spec, deck))
  const [revision, render] = useReducer((n) => n + 1, 0)
  const canvas = useRef<HTMLCanvasElement>(null)
  const bridge = useMidi()
  const input = useCallback(
    (e: PracticeInput) => {
      study.input(e)
      render()
    },
    [study],
  )
  const tap = (key: string) => {
    study.tap(key)
    render()
  }
  const turn = (dial: number, delta: number) => input({ dial, delta })
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (ctx) drawDisplay(ctx, 0, study.view)
  }, [study, revision])
  useEffect(() => {
    const route = bridge.rehearse(() => study.voice, input)
    const clear = () => input({ reset: true })
    const keypress = (e: KeyboardEvent) => {
      if (e.type === 'keydown' && (e.metaKey || e.ctrlKey || e.altKey)) return
      const direct = panelShortcut(e.code)
      if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
        if (e.type === 'keydown')
          input({ dial: e.shiftKey ? 3 : 0, delta: e.code === 'BracketLeft' ? -1 : 1 })
      } else if (direct) input({ key: direct, down: e.type === 'keydown', source: e.code })
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    window.addEventListener('keydown', keypress, true)
    window.addEventListener('keyup', keypress, true)
    return () => {
      route()
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
      window.removeEventListener('keydown', keypress, true)
      window.removeEventListener('keyup', keypress, true)
    }
  }, [bridge, input, study])
  const { done, hints, path, part, pressed } = study
  const hint = done
    ? deck
      ? 'You have the button order. Listen to the timing, then try it from memory.'
      : 'You found it. Listen to the example or try the same route unaided.'
    : hints
      ? (deck ? part!.label + ' · ' : '') + part!.hint
      : deck
        ? 'Try the button sequence from memory.'
        : 'Find the screen from memory. The shortcuts are below the instrument.'
  const highlighted = (key: string) => hints && part?.grip.keys.includes(key)
  const keys = deck
    ? [
        'tape',
        'album',
        't1',
        't2',
        't3',
        't4',
        's1',
        's2',
        's3',
        's4',
        's5',
        's6',
        'lift',
        'drop',
        'split',
        'rec',
        'play',
        'stop',
        'left',
        'right',
        'shift',
      ]
    : controlKeys.concat(path.flatMap((p) => p.grip.keys.filter((k) => k.startsWith('n') || k === 'line')))
  const target =
    spec.screen === 'Erase' ? 'Leave the erase prompt' : spec.screen + (spec.mode ? ' · ' + spec.mode : '')
  const reset = (show: boolean) => {
    study.reset()
    study.hints = show
    render()
  }
  return (
    <div className="path-practice">
      <div className="between wrap">
        <b>{target}</b>
        <div className="row wrap">
          <button
            className="chip"
            aria-pressed={hints}
            onClick={() => {
              study.hints = !hints
              study.notice = ''
              render()
            }}
          >
            {hints ? <Eye /> : <EyeOff />} Hints
          </button>
          <button className="chip" onClick={() => reset(hints)}>
            <RotateCcw />
            Start over
          </button>
        </div>
      </div>
      <div
        className="path-track"
        aria-label={'Move ' + Math.min(study.index + 1, path.length) + ' of ' + path.length}
      >
        {path.map((_, i) => (
          <span
            key={i}
            data-position={i < study.index ? 'done' : i === study.index ? 'active' : 'waiting'}
          />
        ))}
      </div>
      <p aria-live="polite">{study.notice || hint}</p>
      <div className="screen-inspection">
        <ScreenInstrument
          movie={study.movie}
          head={{ fraction: 0, playing: false }}
          interaction={{
            pose: (hands, notes) => study.pose(hands, notes),
            tap,
            turn,
            hold: (key, down, source) => input({ key, down, source }),
            showHands: hints && !done,
          }}
        />
        <div>
          <div className="oled-bezel">
            <canvas role="img" aria-label="Your OP-1 screen" ref={canvas} width={800} height={400} />
          </div>
          {!done && (
            <>
              <div className="path-controls" role="group" aria-label="Panel controls">
                {keys.map((key) => (
                  <button
                    className="chip"
                    key={key}
                    onClick={() => tap(key)}
                    aria-pressed={pressed.has(key)}
                    data-next={!!highlighted(key)}
                  >
                    {deck && /^s[1-6]$/.test(key)
                      ? key[1] +
                        ' · ' +
                        ['In', 'Out', 'Loop', 'Break', 'Reverse', 'Chop'][Number(key[1]) - 1]
                      : (controls[key] ?? label(LOW + Number(key.slice(1)), study.voice, true))}
                  </button>
                ))}
              </div>
              <div className="path-knobs">
                {colors.map((color, i) => (
                  <div data-dial={i} data-next={!!highlighted('k' + i)} key={i}>
                    <button
                      aria-label={'Turn ' + color.toLowerCase() + ' down'}
                      onClick={() => turn(i, -1)}
                    >
                      <Minus />
                    </button>
                    <span title={color} />
                    <button aria-label={'Turn ' + color.toLowerCase() + ' up'} onClick={() => turn(i, 1)}>
                      <Plus />
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <p className="setting-hint">
        This is a practice copy.{' '}
        {done
          ? 'Your sounds and Tape are untouched.'
          : deck
            ? 'Follow the button order here at your pace. Tap the first button once to hold it. No sound is recorded.'
            : 'Tap a control or drag a dial. Tap Shift once to latch it for a chord.'}
      </p>
      <footer className="between wrap">
        <button className="chip" onClick={back}>
          <ArrowLeft />
          Watch again
        </button>
        {done && (
          <>
            <button className="chip" onClick={() => reset(false)}>
              Try from memory
            </button>
            <button className="btn primary small" onClick={result}>
              View example
              <ArrowRight />
            </button>
          </>
        )}
      </footer>
    </div>
  )
}
