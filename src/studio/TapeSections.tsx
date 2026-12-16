import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { ArrowRight, Disc3, Repeat2, Square } from 'lucide-react'
import { type LoopSource, type Section, durationOf } from '../audio/arrange'
import { engine } from '../audio/engine'
import { capture, captureError } from '../audio/record'
import { type PrintedTape, type TapePart } from '../audio/tapeLayout'
import { planPrint } from '../audio/printSections'
import { machine, useMachine } from '../instrument/machine'
import { ScreenLoop } from '../components/ScreenLoop'
import { stopSpeech } from '../lib/teacher'
import { timeText } from '../lib/music'
import { jumpTo } from './state'
import './tapeSections.css'

type SourceProps = {
  source: LoopSource
  sections: Section[]
  stop: () => void
  ready: () => void
  shape: () => void
  disabled: boolean
}

const lesson = { screen: 'Loop', mode: 'leave and return', bpm: 88 }
const same = (a: number, b: number) => Math.abs(a - b) < 0.0001
const span = (p: TapePart) => p.end - p.start

export function SendToTape({ source, sections, stop, ready, shape, disabled }: SourceProps) {
  const canQueue = sections.length > 1 && sections.every((v) => v.bars === sections[0].bars)
  const fold = useRef<HTMLDetailsElement>(null)
  const playing = useSyncExternalStore(machine.subscribe, () => machine.tape.playing)
  const sameOpening = canQueue && sections.slice(0, 2).every((s) => s.move === 'full' && !s.mute.length)
  const [one, first] = useState(!source.hook)
  const [error, warn] = useState('')
  const [busy, setBusy] = useState(false)
  const worker = useRef<Worker | undefined>(undefined)
  const token = useRef(0)
  const whole = !canQueue || !one
  useEffect(
    () => () => {
      token.current++
      worker.current?.terminate()
      worker.current = undefined
    },
    [sections, source],
  )
  useEffect(() => {
    setBusy(false)
    warn('')
  }, [sections, source])
  const send = async () => {
    if (busy || disabled || capture.busy) return
    stop()
    stopSpeech()
    const id = ++token.current
    setBusy(true)
    warn('')
    const finish = (error = '') => {
      if (id !== token.current) return
      worker.current?.terminate()
      worker.current = undefined
      setBusy(false)
      warn(error)
    }
    try {
      const layout = await engine.tapeLayout()
      if (id !== token.current) return
      planPrint(source, sections, layout)
      const job = new Worker(new URL('../audio/print.worker.ts', import.meta.url), { type: 'module' })
      worker.current = job
      job.onerror = () => finish('Could not prepare these tracks. Try fewer bars.')
      job.onmessage = async ({ data }: { data: { print?: PrintedTape; error?: string } }) => {
        if (id !== token.current) return
        if (!data.print || data.error) return finish(data.error || 'Could not prepare the tracks.')
        try {
          if (capture.busy) throw new Error('Finish recording first.')
          await engine.printTape(data.print)
          if (id !== token.current) return
          machine.setBpm(data.print.form.bpm)
          finish()
          if (fold.current) fold.current.open = false
          ready()
        } catch (e) {
          finish(captureError(e))
        }
      }
      job.postMessage([source, sections, layout, whole ? 'all' : 'first'])
    } catch (e) {
      finish(captureError(e))
    }
  }
  return (
    <details className="section-transfer" ref={fold}>
      <summary>
        <Disc3 />
        Play these sections on virtual Tape
      </summary>
      <p>
        {source.stems.length === 1
          ? 'One recording goes to T1.'
          : source.stems.length + ' parts go to separate tracks.'}{' '}
        The sketch takes {timeText(durationOf(source, sections))} at normal speed. It goes into empty space
        after your last take as one undoable edit. Your Mixer still applies.
      </p>
      <ol className="section-list">
        {sections.map((s, i) => (
          <li key={s.id}>
            <b>
              {i + 1} · {s.name}
            </b>
            <small>
              {s.bars} {s.bars === 1 ? 'bar' : 'bars'}
            </small>
          </li>
        ))}
      </ol>
      {sameOpening && (
        <p>
          Both opening sections still play the full groove.{' '}
          <button className="text-link" disabled={busy} onClick={shape}>
            {source.stems.length === 1
              ? 'Try leaving a gap in the second one'
              : 'Try taking out one part in the second one'}
          </button>
        </p>
      )}
      {canQueue ? (
        <label>
          After adding it
          <select
            value={whole ? 'all' : 'first'}
            onChange={(e) => first(e.target.value === 'first')}
            disabled={busy}
          >
            <option value="first">Loop the first section and switch live</option>
            <option value="all">Play the whole sketch in order</option>
          </select>
        </label>
      ) : (
        <p>Loop the whole sketch. For live switches, give each section the same number of bars.</p>
      )}
      <div className="row wrap">
        <button
          className="btn small ink"
          disabled={busy || disabled || playing}
          onClick={() => void send()}
        >
          {busy ? 'Preparing tracks…' : 'Add sketch to virtual Tape'}
          <ArrowRight />
        </button>
        {playing && (
          <button className="chip" onClick={() => machine.stopTape()}>
            <Square />
            Stop before adding
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </details>
  )
}

export function TapeSections({
  live = false,
  inArranger = false,
}: {
  live?: boolean
  inArranger?: boolean
}) {
  const m = useMachine()
  const s = m.tape
  const [help, show] = useState(false)
  if (!s.form) return null
  const { parts, name, tracks, bpm } = s.form
  const first = parts[0],
    last = parts.at(-1)!
  const all = s.loop && same(s.inPoint, first.start) && same(s.outPoint, last.end)
  const canQueue = parts.length > 1 && parts.every((p) => p.bars === first.bars)
  const canChange = !s.manual && !s.bouncing && !s.recording
  const loop = (part: TapePart) => {
    if (!canChange) return
    if (s.playing) {
      if (!s.loop || !same(s.outPoint - s.inPoint, span(part))) return
      engine.send({ loopMove: { start: part.start, end: part.end } })
    } else engine.setTape({ loop: true, inPoint: part.start, outPoint: part.end, position: part.start })
  }
  return (
    <div className="tape-sections">
      {!live && (
        <div className="between wrap">
          <b>{name}</b>
          <button
            className="chip"
            disabled={s.playing || !canChange}
            aria-pressed={all}
            onClick={() => loop({ ...first, end: last.end })}
          >
            <Repeat2 />
            Whole sketch
          </button>
        </div>
      )}
      <div className="section-list" role="group" aria-label="Sections on Tape">
        {parts.map((part, i) => {
          const now = s.position >= part.start && s.position < part.end
          const next = !!s.queued && same(s.queued.start, part.start)
          const selected = s.loop && same(s.inPoint, part.start) && same(s.outPoint, part.end)
          return (
            <button
              key={i}
              className="section-select"
              aria-label={'Loop section ' + (i + 1) + ' · ' + part.name}
              aria-pressed={selected}
              data-current={now || undefined}
              data-queued={next || undefined}
              disabled={!canChange || (s.playing && (!s.loop || !same(span(part), s.outPoint - s.inPoint)))}
              onClick={() => loop(part)}
            >
              <b>
                {i + 1} · {part.name}
              </b>
              <small>
                {next
                  ? 'Up next'
                  : now && s.playing
                    ? 'Playing'
                    : part.bars + (part.bars === 1 ? ' bar' : ' bars')}
              </small>
            </button>
          )
        })}
      </div>
      {!live && (
        <>
          <div className="section-labels">
            {tracks.map((track, i) => (
              <span key={i}>
                <b>T{i + 1}</b> {track}
                {s.mute[i] || !s.volumes[i] ? ' · silent' : ''}
              </span>
            ))}
          </div>
          <p>
            {all
              ? 'Stop Tape and pick a section to loop by itself.'
              : canQueue
                ? 'Start playback, then choose a section to hear it on the next loop. Tap the current one to cancel.'
                : 'Stop Tape to choose a new section. Equal lengths make live switches possible.'}
          </p>
          <div className="row wrap">
            {!s.playing && Math.abs(bpm - m.tempo) > 0.5 && (
              <button className="chip" onClick={() => m.setBpm(bpm)}>
                Match sketch tempo · {Math.round(bpm)} BPM
              </button>
            )}
            {canQueue && (
              <button className="text-link" onClick={() => show(!help)}>
                {help ? 'Hide example' : 'Show the Shift + arrow move'}
              </button>
            )}
            {inArranger ? (
              <button className="chip" onClick={() => (s.playing ? m.stopTape() : m.playTape())}>
                {s.playing ? 'Stop Tape' : 'Play sections'}
              </button>
            ) : null}
            <button
              className="text-link"
              disabled={s.recording}
              onClick={() => {
                if (s.playing) m.stopTape()
                jumpTo(inArranger ? 'tape' : 'arrange')
              }}
            >
              {inArranger ? 'Open Tape' : 'Back to Arrange'}
            </button>
          </div>
          {help && canQueue && (
            <div className="section-example">
              <ScreenLoop spec={lesson} guide />
              <p>
                Try it with two neighboring sections. This one-bar example uses the practice groove. The
                second section drops the kick and bass.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  )
}
