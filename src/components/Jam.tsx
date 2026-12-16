import { playbackBuffer } from '../audio/files'
import { useEffect, useRef, useState } from 'react'
import {
  AudioLines,
  ArrowRight,
  Camera,
  Disc3,
  Drum,
  Ear,
  Eye,
  EyeOff,
  Piano,
  Play,
  Repeat2,
  SlidersHorizontal,
  Square,
  StretchHorizontal,
  X,
  ChartNoAxesCombined,
} from 'lucide-react'
import { useCapture, captureError } from '../audio/record'
import { engine } from '../audio/engine'
import { machine, useMachine } from '../instrument/machine'
import { Trade } from './Trade'
import { Instrument } from '../instrument/Instrument'
import { useUI, ui, panel, notify, stopEverything } from '../lib/ui'
import { useBook, getBook } from '../lib/progress'
import { useTransport, transport } from '../lib/transport'
import { stopSpeech } from '../lib/teacher'
import { feedback } from '../lib/scoring'
import { timeText } from '../lib/music'
import { Coach, AskShortcut, recipeGuide } from './Coach'
import { Tempo, Timer } from './Controls'
import { lessonById } from '../course/course'
import { toolFor } from '../course/studio'
import { backToLesson } from '../studio/state'
import { PieceBar } from './ProjectPractice'
import { JamMemory } from './JamMemory'
import { RecordingBar, TakePreview, useSavedTake } from './Takes'
import { Lane, TimingReport } from './Lane'
import { BeatLab } from '../studio/Beat'
import { useDesk, setDesk, jumpTo, playJamPhrase } from '../studio/state'
import { SoundLab, SequenceLab } from '../studio/Sound'
import { Sampler } from '../studio/Sampler'
import { TapeLab } from '../studio/TapeLab'
import { EarLab, KeysLab } from '../studio/Keys'
import { Arrangement } from '../studio/Arrangement'
const tools = [
  ['beat', 'Beats', Drum, BeatLab],
  ['synth', 'Sound', SlidersHorizontal, SoundLab],
  ['sequence', 'Sequencer', StretchHorizontal, SequenceLab],
  ['sample', 'Sample', AudioLines, Sampler],
  ['tape', 'Tape', Disc3, TapeLab],
  ['hands', 'Scales', Piano, KeysLab],
  ['ear', 'Ear', Ear, EarLab],
  ['arrange', 'Arrange', ChartNoAxesCombined, Arrangement],
] as const
function ResumeLoop() {
  const { resume } = useUI(),
    takes = useBook((s) => s.takes)
  const meta = takes.find((t) => t.id === resume)
  const { take, error } = useSavedTake(meta)
  const [playing, setPlaying] = useState(false),
    [loading, setLoading] = useState(false)
  const [volume, setVolume] = useState(62)
  const ref = useRef<ReturnType<typeof engine.playBuffer> | undefined>(undefined)
  const ticket = useRef(0)
  const stop = () => {
    ticket.current++
    ref.current?.stop()
    ref.current = undefined
    setPlaying(false)
    setLoading(false)
  }
  useEffect(() => {
    window.addEventListener('stop-players', stop)
    return () => {
      window.removeEventListener('stop-players', stop)
      stop()
    }
  }, [resume])
  const play = async () => {
    if (playing) {
      stop()
      return
    }
    if (!take) return
    const current = ++ticket.current
    try {
      stopSpeech()
      setLoading(true)
      const c = engine.start()
      const buffer = await playbackBuffer(c, await take.audio.arrayBuffer())
      if (current !== ticket.current) return
      ref.current = engine.playBuffer(buffer, { loop: true, volume: volume / 100, backing: true })
      setPlaying(true)
    } catch (e) {
      notify(captureError(e))
    } finally {
      if (current === ticket.current) setLoading(false)
    }
  }
  if (!takes.length) return null
  if (!resume)
    return (
      <select
        className="loop-choose"
        aria-label="Load a saved backing loop"
        value=""
        onChange={(e) => ui({ resume: e.target.value })}
      >
        <option value="">+ My loop</option>
        {takes.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    )
  return (
    <div className="row wrap jam-bed">
      <button className="chip" disabled={loading || !take} onClick={play}>
        {playing ? <Square /> : <Repeat2 />}
        {playing ? 'Stop loop' : 'Loop'} {meta?.name}
      </button>
      <input
        aria-label="Loop volume"
        type="range"
        min="0"
        max="100"
        value={volume}
        onChange={(e) => {
          setVolume(+e.target.value)
          if (ref.current) ref.current.level.gain.value = +e.target.value / 100
        }}
      />
      <span className="micro">{error || timeText(meta?.seconds ?? 0) + ' · original speed'}</span>
      <button
        className="small-icon"
        aria-label="Remove backing loop"
        onClick={() => {
          stop()
          ui({ resume: undefined })
        }}
      >
        <X />
      </button>
    </div>
  )
}
function JamStage() {
  const { jam, recipe, step, jamPhrase, jamHidden } = useUI()
  const t = useTransport(),
    m = useMachine()
  const [hands, setHands] = useState(getBook().preferences.handHints)
  const [offset, setOffset] = useState(0)
  const triggers = t.options?.triggers
  const audition = t.options?.audition ? t.phrase : undefined
  const cap = useCapture()
  const overBeat = jam === 'hands' && t.mode === 'jam' && t.options?.loop && t.options.grid && !cap.busy
  const guided = !audition && jamPhrase && t.mode !== 'jam' && !triggers
  const jamNotes = useUI((s) => s.jamNotes)
  const palette =
    jam === 'hands' && !audition && !triggers
      ? (jamNotes ?? (t.mode === 'jam' ? jamPhrase?.hits.map((h) => h.note) : undefined))
      : undefined
  const active = useUI((s) => s.showArrangerKeys ?? false),
    show = (v: boolean) => ui({ showArrangerKeys: v })
  useEffect(() => {
    setOffset(0)
  }, [jamPhrase])
  const showKeys = active || jam !== 'arrange' || !!recipe || !!audition
  return (
    <>
      {jam === 'arrange' && (
        <div className="reveal-instrument between">
          <span className="micro">Rehearse your arrangement</span>
          <button className="chip" onClick={() => show(!active)}>
            {active ? <EyeOff /> : <Eye />}
            {active ? 'Hide OP-1' : 'Show OP-1'}
          </button>
        </div>
      )}
      {showKeys && (
        <Instrument
          guide={{
            original: audition ?? (guided ? jamPhrase : undefined),
            phrase: audition ?? triggers ?? (guided ? (t.phrase ?? jamPhrase) : undefined),
            beat: t.beat,
            playing: !!triggers || t.mode === 'watch' || t.mode === 'play',
            targets: t.mode === 'wait' ? t.expected : undefined,
            hide: !audition && !triggers && jamHidden,
            palette,
            blind: !audition && !triggers && !!jamHidden,
            mistake: t.options?.mistake,
            ...recipeGuide(recipe, step),
          }}
          hands={hands}
          onHands={setHands}
          onHelp={() => panel('controls')}
        />
      )}
      {showKeys && (
        <div className="mode-strip between wrap">
          <div className="row">
            <div className="segmented">
              {(['synth', 'drum'] as const).map((kind) => (
                <button
                  key={kind}
                  className={m.kind === kind ? 'selected' : ''}
                  onClick={() => m.mode(kind)}
                >
                  {kind === 'synth' ? 'Synth' : 'Drum'}
                </button>
              ))}
            </div>
            <button className="patch-link small" onClick={() => jumpTo('synth')}>
              {m.settings.slot[m.kind] + 1} · {m.patch.name}
            </button>
            {m.seq.on && (
              <button
                className="chip"
                title="Switch off sequencer"
                onClick={() => {
                  m.endSeq()
                  m.seq.on = false
                  m.mode(m.kind)
                  m.changed()
                }}
              >
                {m.seq.name} <X />
              </button>
            )}
          </div>
          <ResumeLoop />
        </div>
      )}
      {jamPhrase && !triggers && jam !== 'ear' && (
        <div className="jam-phrase stack">
          <div className="between">
            <b>
              {t.mode === 'wait'
                ? 'Find each key'
                : t.mode === 'play'
                  ? 'Play it back'
                  : t.mode === 'watch'
                    ? 'Watch and listen'
                    : 'Try this phrase'}
            </b>
            <button
              className="small-icon"
              aria-label="Close phrase"
              onClick={() => {
                t.stop()
                ui({ jamPhrase: undefined, jamHidden: false })
              }}
            >
              <X />
            </button>
          </div>
          <Lane
            phrase={jamPhrase}
            hidden={jamHidden}
            offset={offset}
            onOffset={setOffset}
            score={t.phrase === jamPhrase ? t.score : undefined}
          />
          <div className="row wrap">
            {t.live && !overBeat ? (
              <button className="btn ink small" onClick={() => t.stop()}>
                <Square />
                Stop
              </button>
            ) : (
              <>
                <button className="btn small primary" onClick={() => playJamPhrase(jamPhrase, 'watch')}>
                  <Play />
                  Hear it
                </button>
                <button className="chip" onClick={() => playJamPhrase(jamPhrase, 'wait')}>
                  Find keys
                </button>
                <button className="chip" onClick={() => playJamPhrase(jamPhrase, 'play')}>
                  Play along
                </button>
                <button className="chip" onClick={() => playJamPhrase(jamPhrase, 'play', true)}>
                  By ear
                </button>
                <button
                  className="chip"
                  onClick={() => {
                    m.putPhrase(jamPhrase)
                    jumpTo('sequence')
                  }}
                >
                  To sequencer
                  <ArrowRight />
                </button>
              </>
            )}
          </div>
          {t.score && !t.live && (
            <>
              <p className="small">{feedback(t.score, jamPhrase, 0, !!jamHidden).text}</p>
              <TimingReport score={t.score} />
            </>
          )}
        </div>
      )}
    </>
  )
}
function JamToolbar() {
  const c = useCapture(),
    intent = useUI((s) => s.jamIntent),
    input = useBook((s) => s.preferences.audioId)
  const hook = useUI((s) => s.jam === 'hands' && s.jamHook)
  const includeBacking = useDesk((s) => s.includeBacking)
  const w = useUI((s) => s.workshop)
  const lesson = w ? lessonById(w.id) : undefined
  const record = async () => {
    stopSpeech()
    engine.start()
    if (c.recording) {
      if (c.options?.guide === 'Three notes') transport.stop()
      else void c.finish()
      return
    }
    if (c.preview) {
      ui({ modal: 'review', reviewId: undefined })
      return
    }
    const ready = await c.arm({
      lesson: lesson?.id ?? 'jam',
      project: lesson?.project,
      name: lesson && w ? lesson.title + ' · ' + (w.variant ? 'B' : 'A') : undefined,
      intent: intent || (lesson ? (w?.variant ? lesson.takeB : lesson.takeA) : 'Free jam'),
      guide: lesson ? 'In the studio' : 'Free jam',
      band:
        transport.mode === 'jam' && transport.options
          ? {
              backing: transport.options.backing ?? 'off',
              genre: transport.options.genre ?? 0,
              grid: transport.options.grid ? structuredClone(transport.options.grid) : undefined,
            }
          : undefined,
      maxSeconds: 120,
      includeBacking,
    })
    if (ready) c.begin()
  }
  return (
    <div className="jam-tools between wrap">
      <div className="row wrap">
        {hook && !c.busy && !c.preview ? (
          <span className="small">Four-bar hook</span>
        ) : (
          <button
            className={'btn small ' + (c.recording ? 'danger' : 'ink')}
            onClick={record}
            disabled={c.busy && !c.recording}
          >
            {c.recording ? (
              <>
                <Square />
                Stop take
              </>
            ) : c.preview ? (
              'Review take'
            ) : (
              <>
                <span className="rec-dot" />
                Record
              </>
            )}
          </button>
        )}
        <RecordingBar />
        {!hook && !c.busy && (
          <label className="check small">
            <input
              type="checkbox"
              checked={includeBacking}
              onChange={(e) => setDesk({ includeBacking: e.target.checked })}
            />
            Include backing
          </label>
        )}
      </div>
      <JamMemory
        input={input}
        includeBacking={includeBacking}
        lesson={lesson?.id ?? 'jam'}
        project={lesson?.project}
      />
      <div className="row jam-shortcuts">
        <button className="icon" aria-label="Hand check" title="Hand check" onClick={() => panel('camera')}>
          <Camera />
        </button>
        <button className="chip" onClick={stopEverything}>
          <Square />
          Stop all
        </button>
        <AskShortcut />
      </div>
    </div>
  )
}
export function Jam() {
  const trade = useUI((s) => s.trade)
  const hook = useUI((s) => s.jam === 'hands' && s.jamHook)
  const jam = useUI((s) => s.jam),
    intent = useUI((s) => s.jamIntent)
  const c = useCapture()
  const performing = c.options?.guide === 'Live arrangement' || c.options?.guide === 'New layer'
  const w = useUI((s) => s.workshop)
  const l = w ? lessonById(w.id) : undefined
  const lab = l ? toolFor(l) : undefined
  const step = w && l ? (w.creating ? (w.variant ? l.takeB : l.takeA) : l.tryIt) : undefined
  const Active = tools.find((t) => t[0] === jam)?.[3] ?? BeatLab
  useEffect(() => {
    if (jam === 'tape') machine.tap('tape')
    if (jam === 'sequence' && !machine.seq.on) machine.pickSeq(machine.seq.name)
    if (jam === 'hands') machine.mode('synth', true)
    return () => {
      stopSpeech()
    }
  }, [])
  return (
    <main className={'workspace jam' + (performing ? ' jam-performing' : '')}>
      <div className="lesson-main">
        <div className="lesson-head">
          <div className="eyebrow">
            <span className="accent-dot" />
            {l ? 'Lesson studio' : 'Open studio'}
          </div>
          <div className="between title-row wrap">
            <h1>{l?.title ?? 'Jam'}</h1>
            <div className="row wrap">
              {l && jam !== 'arrange' && <Timer id={l.id} />}
              <Tempo />
            </div>
          </div>
        </div>
        {l && w && lab && (
          <section className="lesson-task stack">
            <div className="between wrap">
              <div className="segmented">
                {['Try it', 'Take A', 'Take B'].map((name, i) => (
                  <button
                    key={name}
                    className={(w.creating ? w.variant + 1 : 0) === i ? 'selected' : ''}
                    aria-pressed={(w.creating ? w.variant + 1 : 0) === i}
                    disabled={c.busy}
                    onClick={() => ui({ workshop: { ...w, creating: i > 0, variant: Math.max(0, i - 1) } })}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <div className="row wrap">
                <button
                  className="text-link"
                  disabled={c.busy}
                  onClick={() => backToLesson(w.creating ? 2 : 1)}
                >
                  Back to lesson
                </button>
                <button className="chip" disabled={c.busy} onClick={() => backToLesson(3)}>
                  Listen back
                  <ArrowRight />
                </button>
              </div>
            </div>
            <p>
              {hook
                ? 'Use three keys to write a hook. Take it back to your lesson and keep the ending you like.'
                : step}
            </p>
            {jam !== lab.tool && (
              <button className="text-link" onClick={() => jumpTo(lab.tool)}>
                Return to {lab.label}
                <ArrowRight />
              </button>
            )}
          </section>
        )}
        {trade && <Trade key={trade.session} source={trade} />}
        <PieceBar />
        <JamToolbar />
        <div className="practice-board">
          <JamStage />
          <div className="lab-switch" aria-label="Studio tools">
            {tools.map(([id, name, I]) => (
              <button
                key={id}
                disabled={performing}
                aria-pressed={jam === id}
                onClick={() => {
                  if (id !== jam) jumpTo(id)
                }}
              >
                <I />
                {name}
              </button>
            ))}
          </div>
          <section className="lab-panel">
            <Active />
          </section>
        </div>
        {c.preview && !(jam === 'arrange' && c.preview.meta.arrangement) && (
          <div className="jam-preview">
            <TakePreview />
          </div>
        )}
      </div>
      <Coach
        intro={
          hook
            ? 'Can you hum your idea after the keys go quiet?'
            : trade
              ? 'Try keeping the opening and changing the last sound.'
              : l
                ? l.idea
                : jam === 'arrange'
                  ? 'Where do you want the listener to lean in?'
                  : 'What do you feel like making?'
        }
        tip={
          hook
            ? 'Play the same short rhythm three times. Change only the fourth bar. Send a take when you want a second pair of ears.'
            : lab
              ? lab.prompt
              : jam === 'arrange'
                ? 'Take one sound away, play something new, then listen for what made the return feel different.'
                : 'I’ll stay quiet while you play. Record a take if you want me to hear it.'
        }
        recipe={
          hook
            ? 'endless'
            : l
              ? l.recipe
              : jam === 'sample'
                ? 'sample'
                : jam === 'sequence'
                  ? 'endless'
                  : jam === 'arrange'
                    ? 'edit'
                    : 'welcome'
        }
      >
        <label className="field small">
          My idea
          <input
            placeholder="A beat from my morning coffee…"
            maxLength={180}
            value={intent ?? ''}
            onChange={(e) => ui({ jamIntent: e.target.value })}
          />
        </label>
      </Coach>
    </main>
  )
}
