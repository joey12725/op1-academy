import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, CirclePlay, Ear, ExternalLink, Hand, Play, Square } from 'lucide-react'
import { ScreenLoop } from '../components/ScreenLoop'
import { DialogBox } from '../components/Controls'
import { Instrument } from '../instrument/Instrument'
import { returnScreen } from '../instrument/returnScreen'
import { demoSource, type LoopSource } from '../audio/arrange'
import { objects } from '../audio/crate'
import { wave } from '../audio/files'
import {
  mixLabel,
  prepareReturn,
  returnAdvice,
  returnAudio,
  type ButtonEdge,
  type ReturnMix,
} from '../audio/returnMix'
import { startRound, type MixRound, type Round } from '../audio/returnPlayer'
import { captureError, useCapture, type Take } from '../audio/record'
import { lessonById } from '../course/course'
import { useUI, ui } from '../lib/ui'
import { clamp } from '../lib/music'
import { stopSpeech } from '../lib/teacher'
import './returnPractice.css'

export const listeningExamples = [
  {
    label: 'Dirtyhands · bgm',
    href: 'https://makertube.net/videos/watch/5965e3e9-38df-4f36-80bb-41826dbf540d?start=54s',
    range: '0:54–1:16',
    question:
      'What stays behind when the drums disappear? Keep tapping until they come back. Wait for the very last sound.',
  },
  {
    label: 'Misfigured Balloon · OP-1 version · smj',
    href: 'https://toobnix.org/videos/watch/e2a020cf-7225-4a49-83c7-6ca39afdb232?start=43s',
    range: '0:43–1:04',
    question:
      'When the beat thins out, what takes its place? Compare the fading ending with the sharp stop in the other clip.',
  },
]

export function ReturnPractice() {
  const options = useUI((s) => s.rehearsal)
  const source = useMemo(() => options?.source ?? demoSource(), [options?.source])
  const [part, pick] = useState(
    () =>
      (source.hook ? options?.remove : undefined) ??
      Math.max(
        0,
        source.stems.findIndex((s) => /bass|low (?:notes?|[a-g]\b)/i.test(s.name)),
      ),
  )
  const [tag, choose] = useState(1)
  const result = useMemo(() => {
    try {
      return prepareReturn(source, part, tag)
    } catch (error) {
      return captureError(error)
    }
  }, [source, part, tag])
  return (
    <DialogBox
      title="Play the return"
      sub={typeof result === 'string' ? 'Live arrangement' : result.beats / 4 + ' bars · Live arrangement'}
      large
    >
      {typeof result === 'string' ? (
        <p>{result}</p>
      ) : (
        <RoundPlayer
          source={source}
          mix={result}
          lesson={options?.lesson}
          tag={tag}
          pick={pick}
          choose={choose}
        />
      )}
    </DialogBox>
  )
}

function RoundPlayer({
  source,
  mix,
  lesson,
  pick,
  tag,
  choose,
}: {
  source: LoopSource
  mix: ReturnMix
  lesson?: string
  pick: (i: number) => void
  tag: number
  choose: (i: number) => void
}) {
  const round = useRef<MixRound | undefined>(undefined)
  const [mode, setMode] = useState<Round>()
  const [at, setAt] = useState(-4)
  const [attempt, remember] = useState<{ edges: ButtonEdge[]; guided: boolean }>()
  const [hands, showHands] = useState(true)
  const [hints, guide] = useState(true)
  const [saving, save] = useState(false)
  const [error, warn] = useState('')
  const refs = useRef(new Set<string>())
  const cap = useCapture()
  const screen = useMemo(() => returnScreen(mix, source), [mix, source])
  const single = mix.key === 's4'
  const startBar = Math.floor(mix.start / 4) + 1
  const backBar = mix.back / 4 + 1
  const bars = mix.beats / 4
  const shortcut = single ? '4' : '7'
  const keyName = single ? 'Break' : 'M1'
  const held = !!round.current?.held() && at < mix.beats
  const prompted = mode === 'demo' || !mode || (hints && mode === 'perform')
  const inGap = at >= mix.start && at < mix.back
  const start = (next: Round) => {
    if (saving || round.current) return
    stopSpeech()
    refs.current.clear()
    warn('')
    try {
      const run = startRound(mix, next, attempt?.edges)
      round.current = run
      setAt(run.position())
      setMode(next)
    } catch (e) {
      warn(captureError(e))
    }
  }
  const stop = () => {
    round.current?.close()
    round.current = undefined
    refs.current.clear()
    setMode(undefined)
    setAt(-4)
  }
  const press = (down: boolean, id: string) => {
    const run = round.current
    if (!run || run.mode !== 'perform') return
    if (down) refs.current.add(id)
    else refs.current.delete(id)
    run.update(refs.current.size > 0)
    setAt(run.position())
  }
  useEffect(() => {
    const run = round.current
    if (!run) return
    let frame = 0,
      last = -Infinity
    function draw(now: number) {
      if (!run || round.current !== run) return
      if (run.finished()) {
        if (run.mode === 'perform') remember({ edges: run.edges, guided: hints })
        stop()
        return
      }
      if (now - last > 33) {
        setAt(run.position())
        last = now
      }
      frame = requestAnimationFrame(draw)
    }
    frame = requestAnimationFrame(draw)
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Digit' + shortcut && e.code !== 'Numpad' + shortcut) return
      if (e.metaKey || e.altKey || e.ctrlKey || e.repeat) return
      e.preventDefault()
      press(e.type === 'keydown', e.code)
    }
    const blur = () => {
      refs.current.clear()
      run.update(false)
    }
    const hide = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('keyup', key)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('stop-players', stop)
    return () => {
      run.close()
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', key)
      window.removeEventListener('keyup', key)
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('stop-players', stop)
    }
  }, [mode, shortcut])
  const saveAttempt = async () => {
    if (!attempt || saving) return
    save(true)
    const origin = useUI.getState().rehearsal
    const track = lesson ? lessonById(lesson) : undefined
    try {
      const data = returnAudio(mix, attempt.edges)
      await cap.importAudio(
        wave([data], mix.rate),
        source.name + ' · live return',
        lesson ?? 'jam',
        track?.project,
      )
      if (cap.preview)
        Object.assign((cap.preview as Take).meta, {
          bpm: Math.round(60 / mix.unit),
          source: 'arrangement',
          guide: 'Return rehearsal',
          patch: tag < 0 ? 'Clean stop' : objects[tag],
          device: 'Virtual OP-1 rehearsal',
          intent:
            'Perform a break and bring the groove back on bar ' +
            backBar +
            '. ' +
            (attempt.guided ? 'With a guide.' : 'Without timing cues.') +
            (tag < 0 ? '' : ' End on a ' + objects[tag].toLowerCase() + '.'),
        })
      if (useUI.getState().modal === 'return-practice' && useUI.getState().rehearsal === origin)
        ui({ modal: 'review', reviewId: undefined, rehearsal: undefined })
    } catch (e) {
      warn(captureError(e))
    } finally {
      save(false)
    }
  }
  const action =
    at >= mix.beats
      ? tag < 0
        ? 'Stop'
        : 'Listen for the tail'
      : at < 0
        ? 'Count in · ' + (Math.floor(at) + 5)
        : mode === 'perform' && !hints
          ? 'Play by ear'
          : mode === 'replay'
            ? held
              ? 'Held'
              : 'Your return'
            : at < mix.start
              ? single
                ? 'Hold 4 at bar 4, beat 3'
                : 'Hold 7 at bar ' + startBar
              : inGap
                ? 'Hold ' + shortcut + ' · let go on bar ' + backBar
                : 'Release · let it play'
  const lead = prompted && (mode ? at >= mix.start - 2 && at < mix.back + 0.2 : true)
  return (
    <div className="return-study stack">
      <div className="between wrap">
        <p>
          <strong>{source.name}</strong> · {Math.round(60 / mix.unit)} BPM
        </p>
        <label className="check small">
          <input
            type="checkbox"
            checked={hints}
            disabled={!!mode}
            onChange={(e) => guide(e.target.checked)}
          />
          Show timing cues on my turn
        </label>
      </div>
      {single ? (
        <p className="small">
          One mixed recording. Hold <b>4</b> for the last two beats of bar 4, then release on the first beat
          of bar 5. The loop keeps time through the gap.
        </p>
      ) : (
        <p className="small">
          Hold <b>7</b> at the start of bar {startBar}.{' '}
          {mix.remove ? (
            <>
              <b>{mix.section}</b> drops out.
            </>
          ) : (
            <>
              Only <b>{mix.section}</b> stays.
            </>
          )}{' '}
          Let go on the first beat of bar {backBar}. Notice how the whole groove feels when it comes back.
        </p>
      )}
      <div className="return-band">
        {!single && (
          <label className="field small">
            {mix.remove ? 'Take away' : 'Keep playing'}
            <select
              disabled={!!mode || saving}
              value={mix.track}
              onChange={(e) => {
                pick(+e.target.value)
                remember(undefined)
              }}
            >
              {source.stems.map((v, i) => (
                <option key={i} value={i}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field small">
          Ending
          <select disabled={!!mode || saving} value={tag} onChange={(e) => choose(+e.target.value)}>
            <option value={-1}>Clean stop</option>
            {objects.map((name, i) => (
              <option key={i} value={i}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Instrument
        hands={hands}
        onHands={showHands}
        compact
        guide={{
          playing: !!mode,
          rehearsal: {
            key: mix.key,
            title: mixLabel(mix),
            held,
            cue: lead,
            screen: screen(at, held, !!mode),
            press,
          },
        }}
      />
      <div className="return-clock stack">
        <div className="between wrap">
          <strong>{mode ? action : 'Hold ' + mixLabel(mix) + ' · release on bar ' + backBar}</strong>
          <span className="mono">
            {mode && at >= 0 && at < mix.beats && (mode !== 'perform' || hints)
              ? 'Bar ' + (Math.floor(at / 4) + 1) + ' · ' + (Math.floor(at % 4) + 1)
              : mode === 'demo'
                ? 'Example'
                : mode === 'replay'
                  ? 'Replay'
                  : mode === 'perform'
                    ? 'Your turn'
                    : bars + ' bars'}
          </span>
        </div>
        {mode === 'perform' && !hints ? (
          <div className="empty-pulse">Keep the pulse. No guide until you finish.</div>
        ) : (
          <div
            className="return-beats"
            style={{ gridTemplateColumns: 'repeat(' + mix.beats + ', minmax(0, 1fr))' }}
            aria-hidden="true"
          >
            {Array.from({ length: mix.beats }, (_, i) => (
              <i
                key={i}
                className={
                  (i >= mix.start && i < mix.back ? 'hold ' : '') +
                  (i === mix.back ? 'land ' : '') +
                  (Math.floor(at) === i ? 'now' : '')
                }
              >
                {i % 4 === 0 ? i / 4 + 1 : ''}
              </i>
            ))}
            {mode && at >= 0 && <b style={{ left: clamp(at / mix.beats) * 100 + '%' }} />}
          </div>
        )}
        <div className="row wrap">
          {mode ? (
            <button className="chip" onClick={stop}>
              <Square />
              Stop rehearsal
            </button>
          ) : (
            <>
              <button className="btn small ink" disabled={saving} onClick={() => start('demo')}>
                <Play />
                Hear the change
              </button>
              <button className="btn small primary" disabled={saving} onClick={() => start('perform')}>
                <Hand />
                My turn
              </button>
            </>
          )}
          {mode === 'perform' && (
            <button
              className="return-hold btn"
              aria-pressed={held}
              onPointerDown={(e) => {
                e.preventDefault()
                e.currentTarget.setPointerCapture(e.pointerId)
                press(true, 'btn' + e.pointerId)
              }}
              onPointerUp={(e) => press(false, 'btn' + e.pointerId)}
              onPointerCancel={(e) => press(false, 'btn' + e.pointerId)}
              onLostPointerCapture={(e) => press(false, 'btn' + e.pointerId)}
              onKeyDown={(e) => {
                if ([' ', 'Enter'].includes(e.key)) {
                  e.preventDefault()
                  press(true, 'hold')
                }
              }}
              onKeyUp={(e) => {
                if ([' ', 'Enter'].includes(e.key)) {
                  e.preventDefault()
                  press(false, 'hold')
                }
              }}
              onBlur={() => press(false, 'hold')}
              onContextMenu={(e) => e.preventDefault()}
            >
              <Hand />
              Hold {mixLabel(mix)}
            </button>
          )}
          {!mode && attempt && (
            <button className="chip" disabled={saving} onClick={() => start('replay')}>
              <CirclePlay />
              Hear my return
            </button>
          )}
        </div>
      </div>
      {!mode && attempt ? (
        <div className="return-advice stack">
          <p className="small">{returnAdvice(mix, attempt.edges)}</p>
          <div className="row wrap">
            <button className="chip" disabled={saving} onClick={() => choose(tag < 0 ? 1 : -1)}>
              {tag < 0 ? 'Try a tin lid' : 'Try a clean stop'}
            </button>
            <button className="btn small ink" disabled={saving || !!cap.preview} onClick={saveAttempt}>
              Review my take <ArrowRight />
            </button>
          </div>
        </div>
      ) : (
        <p className="micro">
          Four clicks, then three passes of {bars / 3} bars. Hold the control on the model, the number on
          your computer keyboard or the large button.{' '}
          {tag >= 0 ? 'The last sound comes one beat after the stop. ' : ''}Your Tape and Memo settings stay
          in place.
        </p>
      )}
      {cap.preview && attempt && !mode && (
        <p className="small">Save or discard the earlier recording before reviewing a new take.</p>
      )}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      <details>
        <summary>Do this on my OP-1</summary>
        <p className="small">
          {single
            ? 'On Tape, set and enable Loop. Start playback and hold 4 for the break. Release it on the next one. With Loop off, Break stops the tape.'
            : 'Start with separate tracks. In Mixer, press T1. Hold M1 (7) and lower the tracks you want to remove using their matching encoders. Release 7 to restore the full mix. Play your loop, hold 7 for the thinner section and release it for the return. This replaces your previous M1 setting.'}
        </p>
        <p className="small">
          {mix.remove && (
            <>
              For this version, lower only T{mix.track + 1} ({mix.section}).{' '}
            </>
          )}
          Use a short sample after the stop, or let the silence stand. Record on Album and import your
          performance. MIDI alone can’t tell Academy when you held {keyName}.
        </p>
      </details>
      <details>
        <summary>
          <Ear /> Listen to two different endings
        </summary>
        <p className="micro">
          Open a performance on PeerTube in a new tab. Use the time below if it starts from the beginning.
        </p>
        <div className="return-spring">
          <div>
            <a
              href="https://makertube.net/videos/watch/5965e3e9-38df-4f36-80bb-41826dbf540d?start=50s"
              rel="noopener noreferrer"
              target="_blank"
            >
              Watch the spring · 0:50–0:59 <ExternalLink />
            </a>
            <p className="small">
              Watch the orange knob in bgm’s performance. As the line curls up, listen for the space behind
              each hit. Tap the speaker on the practice loop to hear that move on a different beat.
            </p>
            <p className="small">
              On your OP-1, use Mixer, Shift + T3, then blue to select Spring and T3 to confirm. Start with
              orange all the way down. Raise it over one bar, then tap T3 on the next “one”. Does the beat
              feel closer when the reverb disappears?
            </p>
          </div>
          <ScreenLoop
            spec={{
              screen: 'Master effect',
              effect: 'Spring',
              bpm: 88,
              values: [62, 46, 73, 77],
              turn: 'orange',
              bypass: true,
              from: 0,
            }}
          />
        </div>
        {listeningExamples.map((v) => (
          <div key={v.href} className="return-example">
            <a href={v.href} rel="noopener noreferrer" target="_blank">
              {v.label} · {v.range} <ExternalLink />
            </a>
            <p className="small">{v.question}</p>
          </div>
        ))}
      </details>
    </div>
  )
}
