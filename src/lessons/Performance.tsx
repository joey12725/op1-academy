import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Download, Headphones, Metronome, Play, Square } from 'lucide-react'
import { useShelf, practiceLesson } from './shelf'
import { openWorkshop } from './launch'
import { songRun, sectionLabel, changeCue, type SongRun } from './songRun'
import { runBand, versionFrom } from './runBand'
import { type PersonalStudy } from './types'
import { useMachine } from '../instrument/machine'
import { getBook, useBook } from '../lib/progress'
import { notify, ui, panel, goStage, stopEverything, study, useUI } from '../lib/ui'
import { timeText } from '../lib/music'
import { pulseGrid } from '../lib/meter'
import { engine } from '../audio/engine'
import { useCapture } from '../audio/record'
import { stopSpeech } from '../lib/teacher'
import { transport, useTransport } from '../lib/transport'
import { download } from '../lib/storage'
import { Tempo } from '../components/Controls'
import { RecordingBar } from '../components/Takes'
import { PlayBand, type PracticeMix } from './SongParts'

export function useSongRun(s?: PersonalStudy) {
  const library = useShelf((v) => v.studies)
  return useMemo(() => {
    if (!s?.source.join || s.archived) return
    const run = songRun(s, library)
    return run && (run.sections.length > 2 || run.target.beats > s.target.beats) ? run : undefined
  }, [s, library])
}

function openPerformance(s: PersonalStudy) {
  stopEverything()
  openWorkshop()
  const view = useUI.getState()
  const previous = view.performance?.lesson === s.id ? view.performance : undefined
  const sameVisit =
    view.page === 'practice' && (getBook().lessonId === s.id || previous?.drill === getBook().lessonId)
  if (!sameVisit || getBook().lessonId !== s.id || getBook().stage !== 2 || view.recall)
    study(practiceLesson(s), 2, sameVisit)
  ui({
    performance: { lesson: s.id, controls: previous?.controls },
    custom: undefined,
    recipe: undefined,
    trade: undefined,
  })
}

export function VersionButton({
  record: s,
  disabled = false,
}: {
  record: PersonalStudy
  disabled?: boolean
}) {
  const run = useSongRun(s)
  if (!run) return null
  return (
    <button
      type="button"
      className="chip version-button"
      disabled={disabled}
      onClick={() => openPerformance(s)}
    >
      <Play /> Play your version so far · {Math.round(run.target.beats / run.bar)} bars
    </button>
  )
}

function guide(run: SongRun, parts: SongRun['parts'], index: number, muted?: number) {
  if (index === muted) return 'Leave your part out'
  if (index > 0 && index === 1 + (muted ?? -2)) return 'Come back in'
  const s = run.sections[index]
  return (index && changeCue(parts, s.at, run.bar)) || (s.repeated ? 'Same figure' : sectionLabel(s))
}

export function Performance({
  record: s,
  run,
  initial,
  project,
}: {
  project: number
  record: PersonalStudy
  run: SongRun
  initial: PracticeMix
}) {
  const t = useTransport(),
    cap = useCapture()
  const { tempo } = useMachine()
  const userInput = useBook((b) => b.preferences.audioId)
  const controls = useUI((v) => v.performance?.controls)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const id = requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(id)
  }, [])
  const [from, startAt] = useState(Math.min(controls?.from ?? 0, run.sections.length - 1))
  const [leave, setLeave] = useState<number | undefined>(
    controls?.leave !== undefined && controls.leave >= from && controls.leave < run.sections.length - 1
      ? controls.leave
      : undefined,
  )
  const [mix, setMix] = useState<PracticeMix>(
    () =>
      controls?.mix ?? {
        ...initial,
        parts: run.parts
          .filter(
            (p) => !s.source.companions?.some((v) => v.part === p.part) || initial.parts.includes(p.part),
          )
          .map((p) => p.part),
      },
  )
  const [click, metronome] = useState(controls?.click ?? true)
  const [busy, setBusy] = useState(false)
  const [tried, mark] = useState(false)
  const [weakSpot, select] = useState(-1)
  const saved = useMemo(
    () => versionFrom(run, from, mix.muted ? [] : mix.parts, mix.level, leave),
    [run, from, mix, leave],
  )
  const through = useMemo(() => runBand(saved), [saved])
  const playing = t.live && t.mode === 'jam'
  const sections = run.sections
  const current = playing ? t.beat : -1
  const total = Math.round(saved.beats / run.bar)
  const duration = (saved.beats * 60) / tempo
  const index =
    from +
    Math.max(
      0,
      saved.sections.findLastIndex((v) => v.at <= current),
    )
  const partIndex = index - from
  const here = saved.sections[partIndex]
  const edge = here.at + here.bars * run.bar
  const left = Math.max(1, Math.ceil((edge - current) / run.bar))
  const audible = useMemo(
    () => run.parts.filter((p) => !mix.muted && mix.level > 0 && mix.parts.includes(p.part)),
    [run, mix],
  )
  const label = (i: number) => guide(run, audible, i, leave)
  const meter = pulseGrid(s.target.meter)
  const beat = Math.floor((current + run.bar) / meter.pulse) % meter.count
  const sourceBar = here.source + Math.max(0, Math.floor((current - here.at) / run.bar))
  const blocked = cap.busy || t.live || busy
  const tooLong = duration > 358
  const selected = run.sections[weakSpot]
  const drill = selected && useShelf.getState().studies.find((l) => l.id === selected.lesson)
  const begin = async (record: boolean) => {
    if (blocked) {
      if (!busy) stopEverything()
      return
    }
    if (record && cap.preview) return panel('review')
    if (tooLong) return
    stopEverything()
    stopSpeech()
    engine.start()
    ui({ timer: true })
    if (
      record &&
      !(await cap.arm({
        lesson: s.id,
        project,
        intent:
          leave === undefined
            ? 'Play through the changes in one pass.'
            : 'Leave my part out for ' + sectionLabel(sections[leave]).toLowerCase() + ' and return.',
        guide: 'Song performance',
        performance: saved,
        maxSeconds: 360,
        tempo,
        includeBacking: false,
        name:
          s.source.title.slice(0, 65) + ' · ' + total + ' bars' + (leave === undefined ? '' : ' · Return'),
      }))
    )
      return
    transport.start({
      mode: 'jam',
      bpm: tempo,
      phrase: { kind: s.target.kind, meter: s.target.meter, beats: saved.beats, hits: [] },
      count: run.bar,
      preRoll: record ? 0.21 : 0,
      click,
      backing: 'off',
      through,
      onStart: (zero) => {
        if (record && cap.options) {
          cap.options.downbeat = zero
          cap.begin()
        }
      },
      onEnd: () => {
        if (record) void cap.finish()
        mark(true)
      },
      onInterrupted: () => {
        if (!record) return
        if (cap.recording) void cap.finish()
        else if (cap.mode === 'armed' || cap.mode === 'opening') cap.cancel()
      },
    })
  }
  useEffect(() => {
    const toggle = () => void begin(false)
    window.addEventListener('toggle-practice', toggle)
    return () => window.removeEventListener('toggle-practice', toggle)
  })
  async function backing(type: 'aif' | 'wav') {
    if (!through || blocked || tooLong) return
    setBusy(true)
    try {
      const { backingFile } = await import('./takeMix')
      download(await backingFile(through, tempo, type), 'Backing-' + tempo + 'bpm.' + type)
    } catch {
      notify('Could not render that backing. Try starting at a later section.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="practice-controls performance" ref={box}>
      <div className="between wrap">
        <h3>Your version so far</h3>
        <div className="row">
          <button
            className={'icon ' + (click ? 'active' : '')}
            aria-label="Performance click"
            aria-pressed={click}
            disabled={blocked}
            onClick={() => metronome(!click)}
          >
            <Metronome />
          </button>
          <Tempo />
        </div>
      </div>
      <div className="song-run">
        <div className="between wrap">
          <strong>
            {playing
              ? current < 0
                ? 'Count in · ' + (meter.count - beat)
                : (index === leave ? 'Rest' : 'Play') +
                  ' · Bar ' +
                  Math.min(total, Math.floor(current / run.bar) + 1) +
                  ' of ' +
                  total
              : total + ' bars · ' + timeText(duration) + ' · One pass'}
          </strong>
          <span className="row">
            {playing && current >= 0 ? (
              <>
                {left} {left === 1 ? 'bar' : 'bars'} left <ArrowRight />{' '}
                {index + 1 < sections.length ? label(index + 1) : 'End'}
              </>
            ) : playing ? (
              from === leave ? (
                'Rest first'
              ) : (
                'Start on bar ' + here.source
              )
            ) : run.jumped ? (
              'Your section order'
            ) : (
              'Score order'
            )}
          </span>
        </div>
        {playing && (
          <div className="performance-pulse">
            <div aria-hidden="true">
              {Array.from({ length: meter.count }, (_, i) => (
                <span key={i} className={i === beat ? 'on' : ''} />
              ))}
            </div>
            <span>
              {current < 0 ? 'Ready' : from || run.jumped ? 'Score bar ' + sourceBar : 'Beat ' + (beat + 1)}
            </span>
          </div>
        )}
        <div className="song-road" aria-hidden="true">
          {saved.sections.map((x, i) => (
            <div
              key={i}
              style={{ flex: x.bars }}
              className={
                (i % 2 ? 'song-b ' : '') +
                (playing && partIndex === i ? 'song-now ' : '') +
                (i + from === leave ? 'song-rest' : '')
              }
            >
              {saved.sections.length <= 10 ? (i + from === leave ? 'Rest' : x.source) : ''}
            </div>
          ))}
        </div>
      </div>
      {!playing && (
        <>
          {run.earlierChange && <p className="my-caution">{run.earlierChange}</p>}
          <p className="small">
            {leave === undefined
              ? 'If you lose your place, listen for the next section and come back in.'
              : 'Leave space during ' +
                sectionLabel(sections[leave]).toLowerCase() +
                '. Keep counting and come back on one.'}
          </p>
          <div className="row wrap">
            <label className="row small">
              Start at
              <select
                className="select"
                disabled={blocked}
                aria-label="Start at section"
                value={from}
                onChange={(e) => {
                  const i = +e.target.value
                  startAt(i)
                  select(-1)
                  if (leave !== undefined && i > leave) setLeave(undefined)
                }}
              >
                {sections.map((s, i) => (
                  <option key={i} value={i}>
                    {i + 1}. {sectionLabel(s)}
                  </option>
                ))}
              </select>
            </label>
            {from < sections.length - 1 && (
              <label className="row small">
                Leave my part out
                <select
                  className="select"
                  aria-label="Leave my part out"
                  disabled={blocked}
                  value={leave ?? -1}
                  onChange={(e) => setLeave(+e.target.value < 0 ? undefined : +e.target.value)}
                >
                  <option value={-1}>Play through</option>
                  {sections.map(
                    (s, i) =>
                      i >= from &&
                      i < sections.length - 1 && (
                        <option key={i} value={i}>
                          {i + 1}. {sectionLabel(s)}
                        </option>
                      ),
                  )}
                </select>
              </label>
            )}
          </div>
          {run.parts.length > 0 && (
            <PlayBand parts={run.parts} settings={mix} set={setMix} disabled={blocked} />
          )}
          {tooLong && (
            <p className="my-caution">Start at a later section to fit this pass into six minutes.</p>
          )}
          {through && userInput && (
            <p className="micro">
              Use headphones so your input only picks up your part. After recording, use Hear with band to
              mix the others back in.
            </p>
          )}
        </>
      )}
      <div className="between wrap">
        {playing || cap.busy ? (
          <button className="btn primary" onClick={stopEverything}>
            <Square /> {cap.busy ? 'Stop performance take' : 'Stop performance'}
          </button>
        ) : (
          <div className="row wrap">
            <button
              type="button"
              className="btn primary"
              disabled={blocked || tooLong}
              onClick={() => void begin(false)}
            >
              <Play /> Play through once
            </button>
            <button
              type="button"
              className="chip"
              disabled={blocked || tooLong}
              onClick={() => void begin(true)}
            >
              <span className="rec-dot" />
              Record performance
            </button>
          </div>
        )}
        <button className="text-link" disabled={blocked} onClick={() => goStage(3)}>
          Listen back <ArrowRight />
        </button>
      </div>
      <RecordingBar />
      {tried && !playing && (
        <div className="performance-recovery">
          <label className="row wrap small">
            Where did you lose your place?
            <select className="select" value={weakSpot} onChange={(e) => select(+e.target.value)}>
              <option value={-1}>Nowhere</option>
              {sections.map(
                (v, i) =>
                  i >= from && (
                    <option key={i} value={i}>
                      {i + 1}. {sectionLabel(v)}
                    </option>
                  ),
              )}
            </select>
          </label>
          {selected && drill ? (
            <div className="row wrap">
              <button
                className="chip"
                disabled={blocked}
                onClick={() => {
                  startAt(weakSpot)
                  setLeave(undefined)
                }}
              >
                Restart here
              </button>
              <button
                className="chip"
                disabled={blocked || !!cap.preview}
                onClick={() => {
                  study(practiceLesson(drill), 1, true)
                  ui({
                    performance: { lesson: s.id, drill: drill.id, controls: { from, leave, mix, click } },
                  })
                }}
              >
                Practice this change
              </button>
            </div>
          ) : (
            <p className="small">
              {leave === undefined
                ? 'Try leaving your part out for one section, then return.'
                : 'Compare the two takes with the band. Which return felt bigger?'}
            </p>
          )}
          {selected && cap.preview && (
            <span className="micro">Save this take before opening another lesson.</span>
          )}
        </div>
      )}
      {!playing && (
        <div className="between wrap">
          <button className="text-link" disabled={blocked} onClick={() => ui({ performance: undefined })}>
            Back to this lesson
          </button>
          {through && (
            <details>
              <summary className="small">Take the backing to my OP-1</summary>
              <p className="micro">
                Mono, 44.1 kHz from this section, with no count-in or guide. Back up Tape before trying a
                new recording. To practice with the file, record it on a spare track and leave Loop off.
              </p>
              <div className="row wrap">
                {(['wav', 'aif'] as const).map((type) => (
                  <button
                    key={type}
                    className="chip"
                    disabled={blocked || tooLong}
                    onClick={() => void backing(type)}
                  >
                    <Download />
                    {busy ? 'Preparing…' : 'Backing ' + (type === 'wav' ? 'WAV' : 'AIFF')}
                  </button>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  )
}

export function ReturnToVersion({ id, disabled }: { id: string; disabled: boolean }) {
  const record = useShelf((v) => v.studies.find((s) => s.id === id && !s.archived))
  if (!record) return null
  return (
    <button type="button" className="chip" disabled={disabled} onClick={() => openPerformance(record)}>
      <Headphones /> Back to the performance
    </button>
  )
}
