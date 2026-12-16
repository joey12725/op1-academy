import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, Ear, Eye, EyeOff, Grid2X2, Headphones, Play, Square } from 'lucide-react'
import { engine } from '../audio/engine'
import { capture, useCapture } from '../audio/record'
import { useSavedTake } from '../components/Takes'
import { TwoEndings } from '../components/Invention'
import {
  homeComparison,
  homeName,
  homeQuestion,
  homeReflection,
  homeSets,
  lastEnding,
  matchingPitch,
  type HomeSet,
} from '../course/homes'
import { phraseFromTake } from '../course/patterns'
import { colorFor } from '../lib/music'
import { machine } from '../instrument/machine'
import { useBook, type Accompaniment, type TakeMeta } from '../lib/progress'
import { stopSpeech, tutor } from '../lib/teacher'
import { transport, useTransport } from '../lib/transport'
import { captureError } from '../audio/record'
import { protectWorking, workingName } from './resume'
import { navigate, notify, stopEverything, ui, useUI } from '../lib/ui'
import { audibleGrid, jumpTo, useDesk } from './state'
import { compareHook, playHook, recordHook } from './hookPlay'

function Roots({ set }: { set: HomeSet }) {
  const [low, choose] = useState(set.bass[0])
  const [selected, pick] = useState<string>()
  const [show, reveal] = useState(false)
  const [editor, edit] = useState(false)
  const [checking, check] = useState(false)
  const [loading, load] = useState(false)
  const [listened, heard] = useState('')
  const [answer, reflect] = useState('')
  const [problem, warn] = useState('')
  const [other] = useState(workingName)
  const alive = useRef(false)
  const t = useTransport()
  const cap = useCapture()
  const input = useBook((s) => s.preferences.audioId)
  const lesson = useUI((s) => s.workshop?.id ?? 'jam')
  const takes = useBook((s) => s.takes)
  const saved = useMemo(
    () => takes.filter((t) => t.lesson === lesson && homeComparison(t, set)),
    [takes, lesson, set],
  )
  const meta = saved.find((m) => m.id === selected) ?? saved[0]
  const { take, error } = useSavedTake(meta)
  const grid = useMemo(() => audibleGrid(useDesk.getState()), [])
  const ownKit = useDesk((s) => !!s.ownKit) && grid.rows.some((row) => row.some(Boolean))
  const band: Accompaniment = { home: low, grid, genre: 0, backing: 'drums', ownKit }
  const first = homeName(set.keys[0]),
    last = homeName(set.keys[2])
  const comparing = !!t.options?.through && !!t.options.clips?.length
  const recording = cap.options?.guide === 'Three notes'
  const playing = t.mode === 'jam' && !!t.options?.loop && !!t.options?.home
  const covered = checking || recording || comparing || (!editor && !show)
  const busy = cap.busy || loading
  const fresh = meta && listened === meta.id
  const transfer = set !== homeSets[0]
  useEffect(() => {
    ui({
      jamContext: checking
        ? { exercise: 'Match a low note by ear. Avoid giving away the answer.' }
        : {
            exercise: 'Three notes, two homes',
            scale: set.scale,
            keys: set.keys,
            low,
            editor,
            show,
            goal: 'Repeat a short melody three times. Change the last bar. Compare the same take over two bass notes.',
            preference: fresh ? answer || undefined : undefined,
          },
    })
    tutor({ band: checking ? undefined : band })
    return () => {
      tutor({ band: undefined })
      if (useUI.getState().jamHook) ui({ jamContext: undefined })
    }
  }, [checking, set, low, editor, show, fresh, answer, ownKit])
  useEffect(() => {
    alive.current = true
    if (transport.mode === 'jam' && transport.options?.loop && transport.options.grid && !capture.busy) {
      transport.changeBacking({ ...band, ghost: false, click: false, drop: 'off' })
    }
    return () => {
      alive.current = false
      if (transport.options?.home || transport.options?.through || transport.mode === 'watch')
        transport.stop()
      if (capture.options?.guide === 'Three notes' && ['opening', 'armed'].includes(capture.mode))
        capture.cancel()
      if (useUI.getState().jamHook) ui({ jamNotes: undefined, jamHidden: false, jamPhrase: undefined })
    }
  }, [])
  useEffect(() => {
    ui({ jamNotes: covered || editor ? undefined : set.keys, jamHidden: covered, jamPhrase: undefined })
  }, [covered, editor, set])
  function hear() {
    stopSpeech()
    reveal(false)
    t.start({ mode: 'watch', bpm: machine.tempo, phrase: homeQuestion(set), ...band })
  }
  function switchBass(n: number) {
    choose(n)
    if (t.mode === 'jam' && t.options?.loop) playHook({ ...band, home: n })
  }
  function remember(take: TakeMeta) {
    if (!alive.current) return
    pick(take.id)
    heard('')
    reflect('')
  }
  function record() {
    if (cap.preview) {
      ui({ modal: 'review', reviewId: undefined })
      return
    }
    reveal(false)
    load(true)
    void recordHook(band, remember, () => load(false))
  }
  async function shape(pitch: number) {
    if (!take || busy || cap.preview) return
    load(true)
    warn('')
    stopEverything()
    stopSpeech()
    try {
      const player = engine.start()
      const { hookLayers } = await import('./hookLayers')
      const loop = await hookLayers(take, pitch, player)
      if (!alive.current) return
      const saved = await protectWorking()
      if (!alive.current || capture.busy) return
      navigate('jam', {
        jam: 'arrange',
        arrangeMission: 1,
        arrangeSource: undefined,
        arrangeImport: loop,
        workshop: useUI.getState().workshop,
        arrangeLesson: useUI.getState().workshop?.id,
        independent: useUI.getState().independent,
        showArrangerKeys: false,
      })
      if (saved) notify('Your last sketch is saved. Find it in Arrange.')
    } catch (e) {
      if (alive.current) warn(captureError(e))
    } finally {
      if (alive.current) load(false)
    }
  }
  function compare() {
    if (!take) return
    load(true)
    void compareHook(
      take,
      set,
      () => alive.current,
      (complete) => {
        if (!alive.current) return
        load(false)
        if (complete) {
          heard(take.meta.id)
          reflect('')
          choose(set.bass[1])
        }
      },
    )
  }
  if (editor)
    return (
      <TwoEndings
        id={'hook-' + lesson + '-' + set.keys[0]}
        keys={set.keys}
        source={meta ? phraseFromTake(meta) : undefined}
        band={band}
        close={() => {
          edit(false)
          reveal(true)
        }}
        send={(phrase) => {
          machine.putPhrase(phrase)
          jumpTo('sequence')
        }}
      />
    )
  if (checking)
    return (
      <FindHome
        set={set}
        close={() => {
          check(false)
          reveal(false)
        }}
      />
    )
  return (
    <>
      <p>
        {recording
          ? 'Play one short idea, then repeat it twice. In bar 4, land on one note by beat 3 and hold it.'
          : comparing
            ? 'Same playing, different bass. Listen to the last note of each pass.'
            : fresh && !show
              ? 'You played the same notes over two different bass notes. Listen for the one that sounds finished. You can keep either.'
              : show
                ? 'Try a rhythm on ' +
                  first +
                  ' alone. Leave a gap. Now let ' +
                  homeName(set.keys[1]) +
                  ' and ' +
                  last +
                  ' in. Which key sounds most settled?'
                : transfer
                  ? 'Try it with different keys. Find the low note by ear, then build a hook. Can you make it sound finished?'
                  : 'A hook is the bit of a melody you remember. Listen, hum these three notes back, then find them on the OP-1.'}
      </p>
      {(recording || comparing) && (
        <div className="home-bars" aria-label={comparing ? 'Compare the bass notes' : 'Four bars'}>
          {!t.live ? (
            <strong>{cap.mode === 'stopping' ? 'Saving take…' : 'Opening audio…'}</strong>
          ) : t.beat < 0 ? (
            <strong>Count in · {Math.ceil(-t.beat)}</strong>
          ) : (
            <>
              <strong>{'Low ' + homeName(comparing ? set.bass[t.beat >= 16 ? 1 : 0] : low)}</strong>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={Math.floor(t.beat / 4) % 4 === i ? 'now' : ''}>
                  <b>Bar {i + 1}</b>
                  {!comparing && <small>{['Hook', 'Again', 'Again', 'Land & hold'][i]}</small>}
                </span>
              ))}
            </>
          )}
        </div>
      )}
      <div className="row wrap">
        {t.live && (
          <button className="btn ink" disabled={busy && !recording && !comparing} onClick={() => t.stop()}>
            <Square />
            {recording ? 'Stop take' : comparing ? 'Stop comparison' : 'Stop'}
          </button>
        )}
        {!busy && (
          <>
            {!t.live && (
              <button className={'btn ' + (show || transfer ? '' : 'primary')} onClick={hear}>
                <Headphones />
                Hear three notes
              </button>
            )}
            <button className="chip" onClick={() => reveal(!show)}>
              {show ? <EyeOff /> : <Eye />}
              {show ? 'Hide keys' : 'Show three keys'}
            </button>
            {show && (
              <div className="row hook-keys" aria-label="Your three keys">
                {set.keys.map((n) => (
                  <span
                    key={n}
                    className="key-tint"
                    style={{ boxShadow: '0 3px 0 ' + colorFor(n, 'synth') }}
                  >
                    {homeName(n)}
                  </span>
                ))}
              </div>
            )}
            {show && (
              <>
                <span className="small">Low note</span>
                <div className="segmented">
                  {set.bass.map((n) => (
                    <button
                      key={n}
                      className={low === n ? 'selected' : ''}
                      aria-label={'Low ' + homeName(n)}
                      aria-pressed={low === n}
                      onClick={() => switchBass(n)}
                    >
                      {homeName(n)}
                    </button>
                  ))}
                </div>
              </>
            )}
            {!playing && (
              <button className={transfer && !show ? 'btn primary' : 'chip'} onClick={() => playHook(band)}>
                <Play />
                Play groove
              </button>
            )}
            <button className={'btn ' + (show || fresh ? 'primary' : 'ink')} onClick={record}>
              <span className="rec-dot" />
              {cap.preview
                ? 'Review last take'
                : fresh && low === set.bass[1]
                  ? 'Record new ending over ' + last
                  : 'Record & save 4 bars'}
            </button>
          </>
        )}
        {loading && !recording && !comparing && (
          <span className="small" role="status">
            Opening audio…
          </span>
        )}
      </div>
      {!recording && !comparing && (
        <span className="small">
          {input ? 'Use headphones so the mic only hears your OP-1. ' : ''}Four clicks, then play without
          lights over {show || fresh ? 'low ' + homeName(low) : 'a low note'}.{' '}
          {ownKit ? (
            <>
              Your melody and the beat from <strong>{machine.drumPatch.name}</strong> will be saved
              separately in My takes.
            </>
          ) : (
            'Only your part is saved to My takes. You can add the backing on playback.'
          )}
        </span>
      )}
      {meta && !recording && !comparing && (
        <div className="home-comparison stack">
          <div className="row wrap">
            {error ? (
              <span role="alert">{error}</span>
            ) : (
              <button
                className={'btn ' + (fresh ? '' : 'primary')}
                disabled={!take || busy}
                onClick={compare}
              >
                <Headphones />
                Hear over {first} then {last}
              </button>
            )}
            {saved.length === 1 ? (
              <span className="small">Saved · {meta.name}</span>
            ) : (
              <select
                aria-label="Choose a hook take"
                disabled={busy}
                value={meta.id}
                onChange={(e) => {
                  pick(e.target.value)
                  reflect('')
                  heard('')
                }}
              >
                {saved.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {saved.length - i} · {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {fresh ? (
            <>
              <div className="row wrap">
                <strong>Where did the ending sound more settled?</strong>
                {['Low ' + first, 'Low ' + last, 'About the same'].map((choice) => (
                  <button
                    key={choice}
                    className={'chip ' + (answer === choice ? 'on' : '')}
                    aria-pressed={answer === choice}
                    onClick={() => reflect(choice)}
                  >
                    {choice}
                  </button>
                ))}
              </div>
              {answer && (
                <p>
                  {homeReflection(set, lastEnding(meta), answer)} Keep the rhythm and change just bar 4.
                </p>
              )}
            </>
          ) : (
            <span className="small">
              {transfer
                ? 'Before you listen, predict which ending will sound settled. Which key did you land on?'
                : 'One performance. Two different low notes. Listen for the one that sounds like home.'}
            </span>
          )}
          {take && (
            <div className="stack hook-shape">
              <b>Which bass would you keep for your track?</b>
              <div className="row wrap">
                {set.bass.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="chip"
                    disabled={busy || !!cap.preview}
                    onClick={() => void shape(n)}
                  >
                    Shape with low {homeName(n)}
                  </button>
                ))}
              </div>
              <span className="small">
                Take your hook, the bass
                {meta.drumStem
                  ? ' and your saved beat'
                  : meta.band?.grid?.rows.some((row) => row.some(Boolean))
                    ? ' and the reference beat'
                    : ''}{' '}
                into Arrange as separate parts. {other && '“' + other + '” will be saved first.'}
              </span>
              {problem && <small role="alert">{problem}</small>}
            </div>
          )}
        </div>
      )}
      {!busy && (
        <div className="row wrap">
          <button
            className="text-link"
            onClick={() => {
              t.stop()
              edit(true)
            }}
          >
            <Grid2X2 />
            Build on a grid
          </button>
          <button
            className="text-link"
            onClick={() => {
              t.stop()
              check(true)
            }}
          >
            <Ear />
            Match the low note
          </button>
        </div>
      )}
    </>
  )
}

export function TwoHomes() {
  const [index, shift] = useState(0)
  const cap = useCapture()
  return (
    <section className="stack two-homes">
      <div className="between wrap">
        <h3>Three notes, two homes</h3>
        <div className="row wrap">
          <button className="chip" disabled={cap.busy} onClick={() => shift(index ? 0 : 1)}>
            {index ? 'First three notes' : 'Try different keys'}
          </button>
          <button
            className="text-link"
            disabled={cap.busy}
            onClick={() => {
              transport.stop()
              ui({ jamHook: false, jamHidden: false, jamNotes: undefined })
            }}
          >
            <ChevronLeft />
            Back to scales
          </button>
        </div>
      </div>
      <Roots key={index} set={homeSets[index]} />
    </section>
  )
}
function FindHome({ set, close }: { set: HomeSet; close: () => void }) {
  const t = useTransport()
  const [pitch, asked] = useState<number>()
  const [guess, pick] = useState<number>()
  const answer = useRef<number>(undefined)
  const active = !!t.options?.onTap
  function decide(note: number) {
    if (answer.current !== undefined) return
    answer.current = note
    pick(note)
  }
  function next(again = false) {
    const low = again && pitch !== undefined ? pitch : set.bass[Math.floor(Math.random() * set.bass.length)]
    answer.current = undefined
    asked(low)
    pick(undefined)
    stopSpeech()
    t.start({
      mode: 'jam',
      bpm: 82,
      home: low,
      loop: true,
      phrase: { beats: 4, kind: 'synth', hits: [] },
      onTap: (beat, note) => {
        if (beat > 0) decide(note)
      },
    })
  }
  useEffect(
    () => () => {
      if (transport.options?.onTap) transport.stop()
    },
    [],
  )
  return (
    <>
      <p>
        Hum the low note. Find the key that sounds like the same note higher up. Take as long as you need.
      </p>
      <div className="row wrap">
        {active ? (
          <button className="chip" onClick={() => t.stop()}>
            <Square />
            Stop
          </button>
        ) : (
          <button className="btn primary" onClick={() => next(true)}>
            <Ear />
            Hear a low note
          </button>
        )}
        {!!pitch &&
          set.keys.map((n) => (
            <button
              key={n}
              className="chip"
              disabled={!active}
              onClick={() => {
                engine.play('home-trial', n, 0.82, undefined, 1)
                decide(n)
              }}
            >
              {homeName(n)}
            </button>
          ))}
        {guess !== undefined && (
          <button className="chip" onClick={() => next()}>
            Another low note
          </button>
        )}
        <button className="text-link" onClick={close}>
          Back to playing
        </button>
      </div>
      {pitch !== undefined && guess !== undefined && (
        <span role="status" className="small">
          {matchingPitch(guess, pitch)
            ? 'You matched ' + homeName(pitch) + '. Hold it, then move one key away to feel the difference.'
            : 'You played ' +
              homeName(guess) +
              '. The low note is ' +
              homeName(pitch) +
              '. Play both in turn and listen for when they blend.'}
        </span>
      )}
    </>
  )
}
