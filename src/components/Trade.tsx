import { playbackBuffer } from '../audio/files'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  AudioLines,
  Hand,
  Play,
  Repeat2,
  Square,
  Save,
  X,
} from 'lucide-react'
import { engine } from '../audio/engine'
import { capture, captureError, useCapture, type Take } from '../audio/record'
import { playTrade, type Playback } from '../audio/tradePlayer'
import { keysForTrade, openingBar, tappedTempo, variations } from '../course/trade'
import { Instrument } from '../instrument/Instrument'
import { machine, useMidi } from '../instrument/machine'
import { DrumIcon } from './Icons'
import { clamp, colorFor, type Phrase, type Voice } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { getBook, useBook, type TakeMeta } from '../lib/progress'
import { ask, cancelReview, quietForMusic, stopSpeech, threadKey, tutor, useTutor } from '../lib/teacher'
import { transport, useTransport } from '../lib/transport'
import { arrangeLoop, panel, stopEverything, ui, useUI, type TradeSource } from '../lib/ui'
import { SourcePicker } from './Attach'
import { CompareTakes } from './CompareTakes'
import { MediaPlayer } from './Takes'
import { Waveform } from './Waveform'
import './trade.css'

type Idea = { cue: string; answer?: Phrase; teacher?: string }

function BarSymbols({ phrase }: { phrase?: Phrase }) {
  const { label, shortLabel } = useNoteNames()
  if (!phrase?.hits.length)
    return (
      <div className="trade-symbols audio-symbol">
        <AudioLines />
      </div>
    )
  const dense = phrase.hits.length > 5
  return (
    <div className={'trade-symbols' + (dense ? ' dense' : '')} aria-hidden="true">
      {phrase.hits.map((hit, j) => {
        const icon = phrase.kind === 'drum' && [53, 54, 55, 56, 57, 58, 61, 63, 67].includes(hit.note)
        return (
          <i
            key={j}
            style={
              {
                left: (hit.beat / 4) * 100 + '%',
                '--mark': colorFor(hit.note, phrase.kind),
              } as React.CSSProperties
            }
            title={label(hit.note, phrase.kind) + ' · beat ' + (hit.beat + 1).toFixed(2)}
          >
            {icon ? <DrumIcon note={hit.note} /> : <b>{shortLabel(hit.note, phrase.kind)}</b>}
          </i>
        )
      })}
    </div>
  )
}
export function Trade({ source }: { source: TradeSource }) {
  const { label } = useNoteNames()
  const take = 'take' in source ? source.take : undefined
  const sourceInfo = useMemo(
    () => ('keys' in source ? keysForTrade(source.keys) : source.take.meta),
    [source],
  )
  const cap = useCapture(),
    t = useTransport(),
    midi = useMidi()
  const { config, busy } = useTutor()
  const [start, seek] = useState(() =>
    clamp(
      'at' in source && source.at !== undefined ? source.at : (sourceInfo.downbeat ?? 0),
      0,
      Math.max(0, sourceInfo.seconds - 0.1),
    ),
  )
  const [bpm, tempo] = useState(() => clamp(sourceInfo.bpm, 35, 260))
  const [kind, voice] = useState<Voice>(sourceInfo.kind)
  const [approved, confirm] = useState(false)
  const [idea, setIdea] = useState<Idea>()
  const [savedAnswer, stored] = useState<TakeMeta>()
  const [recorded, received] = useState<Take>()
  const [original, decoded] = useState<AudioBuffer>()
  const [error, fail] = useState('')
  const [hands, showHands] = useState(getBook().preferences.handHints)
  const [input, setInput] = useState(getBook().preferences.audioId)
  const [bpmDraft, editBpm] = useState<string>()
  const [preparing, prepare] = useState(false)
  const [waiting, wait] = useState(false)
  const [keysOnly, notesOnly] = useState(false)
  const [replay, setReplay] = useState<Playback>()
  const live = useRef(true),
    asking = useRef(false),
    taps = useRef<number[]>([])
  const turn = useMemo(() => openingBar(sourceInfo, bpm, start, kind), [sourceInfo, bpm, start, kind])
  const options = useMemo(() => variations(turn.bar), [turn])
  const keyed = turn.bar.hits.length > 0
  const audio = !!take && !!config?.audio && (!keyed || !keysOnly)
  const align = !!take && (!keyed || sourceInfo.downbeat === undefined)
  const ready = (!align || approved) && (keyed || !!original)
  const playing = !!t.options?.exchange
  const active = playing || preparing || cap.busy
  const beat = playing ? t.beat : 0
  const bar = playing ? Math.floor(beat / 4) : -1
  const responding = bar >= 2 && replay === 'record'
  const canRecord = !active && !busy && !waiting
  const book = useBook()
  const originalKept = book.takes.find((v) => v.id === take?.meta.id)
  const needsSave = !!cap.preview && cap.preview.meta.id === take?.meta.id
  const phase = idea ? 'Answer it your way' : 'Choose your opening bar'
  useEffect(() => {
    live.current = true
    stopSpeech()
    quietForMusic('trade', true)
    if (take) {
      const c = engine.start()
      void take.audio
        .arrayBuffer()
        .then((b) => playbackBuffer(c, b))
        .then((v) => {
          if (live.current) decoded(v)
        })
        .catch(() => {
          if (live.current) fail('Could not read the sound. You can still trade from played keys.')
        })
    }
    return () => {
      live.current = false
      if (asking.current) cancelReview()
      if (transport.options?.exchange) transport.stop()
      if (capture.options?.guide === 'Two-bar reply' && capture.mode === 'opening') capture.cancel()
      quietForMusic('trade', false)
    }
  }, [take])
  useEffect(() => {
    const hide = () => {
      if (document.hidden && transport.options?.exchange) transport.stop()
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  useEffect(() => {
    if (!idea) return
    const card = document.getElementById('trade-bars')
    if (card && card.getBoundingClientRect().bottom > innerHeight) card.scrollIntoView({ block: 'start' })
  }, [idea])
  const move = (to: number) => {
    transport.stop()
    confirm(false)
    fail('')
    seek(clamp(to, 0, Math.max(0, sourceInfo.seconds - 0.1)))
  }
  function changeTempo(v: number) {
    if (replay !== 'listen') transport.stop()
    tempo(Math.round(clamp(v, 35, 260) * 10) / 10)
    confirm(false)
  }
  const tap = () => {
    const now = performance.now()
    if (now - (taps.current.at(-1) ?? 0) > 1800) taps.current = []
    taps.current = [...taps.current.slice(-7), now]
    const value = tappedTempo(taps.current)
    if (value) changeTempo(value)
    else fail('Keep tapping on each beat.')
    if (value) fail('')
  }
  function local() {
    transport.stop()
    fail('')
    const twist = options[0]
    setIdea(
      twist
        ? { answer: twist.phrase, cue: twist.cue }
        : { cue: 'Repeat your sound. Leave the last beat empty.' },
    )
  }
  async function send() {
    if (!ready || busy || waiting || (!audio && !keyed)) return
    transport.stop()
    fail('')
    wait(true)
    asking.current = true
    const query = 'Answer my bar with one change. What should I listen for before I play my own ending?'
    const response = await ask(query, audio ? take : undefined, {
      trade: turn,
      range: audio ? { start: turn.start, end: turn.end } : undefined,
    })
    asking.current = false
    if (!live.current) return
    wait(false)
    if (response?.example) {
      transport.stop()
      setIdea({
        teacher: response.text,
        cue: response.example.change ?? 'An answer by ear. It may use different notes or sounds.',
        answer: response.example.phrase,
      })
    } else if (useTutor.getState().error) {
      fail(useTutor.getState().error)
      if (useTutor.getState().draft === query) tutor({ draft: '' })
    }
  }
  async function play(action: Playback) {
    if (playing) {
      transport.stop()
      return
    }
    if (preparing || cap.busy || (action === 'record' && !canRecord)) return
    fail('')
    prepare(true)
    stopSpeech()
    engine.start()
    setReplay(action)
    try {
      if (action === 'record' && machine.seq.on) throw Error('Turn off the sequencer to play your answer.')
      if (action === 'record' && cap.preview) {
        if (!needsSave) throw Error('There’s another unsaved take. Save it in Review before recording.')
        const saved = await cap.keep('name' in source ? source.name : undefined)
        if (!saved) throw Error(cap.error || 'Could not save your opening take.')
      }
      if (!live.current) return
      ui({ timer: true })
      await playTrade({
        action,
        original,
        turn,
        answer: idea?.answer,
        recorded,
        input,
        base: take?.meta,
        lesson: threadKey(),
        alive: () => live.current && useUI.getState().trade === source,
        done: (v) => {
          received(v)
          stored(undefined)
        },
      })
    } catch (e) {
      if (live.current) fail(captureError(e))
    } finally {
      if (live.current) prepare(false)
    }
  }
  const save = async () => {
    if (!recorded || recorded.meta.id !== cap.preview?.meta.id || preparing) return
    prepare(true)
    const kept = await cap.keep(recorded.meta.name)
    if (kept) stored(kept)
    else fail(cap.error)
    prepare(false)
  }
  const close = () => {
    stopEverything()
    ui({ trade: undefined })
  }
  const hint = align && !approved
  const clipLabel = turn.start.toFixed(2) + '–' + turn.end.toFixed(2) + ' s'
  const notes = turn.bar.hits.map((h) => label(h.note, kind)).join(' · ')
  const guide =
    playing && beat < 8 && replay !== 'bar' && replay !== 'listen' && t.phrase?.hits.length
      ? t.phrase
      : undefined
  return (
    <section className="practice-board trade" id="trade-bars" aria-label="Trade two bars">
      <div className="between trade-title">
        <div className="row">
          <Repeat2 />
          <strong>Trade two bars</strong>
        </div>
        <button className="mini-link" onClick={close}>
          <X />
          Close exchange
        </button>
      </div>
      {idea && (
        <Instrument
          guide={{ phrase: guide, original: guide, playing: !!guide, beat, hide: !guide }}
          hands={hands}
          onHands={showHands}
          onHelp={() => panel('controls')}
        />
      )}
      <div className="trade-panel stack">
        <div className="between wrap">
          <h3>{phase}</h3>
          <span className="badge">
            {bpm} BPM ·{' '}
            {turn.band?.song
              ? 'Song tracks'
              : turn.band?.backing && turn.band.backing !== 'off'
                ? turn.band.backing
                : 'No added backing'}
          </span>
        </div>
        {!idea ? (
          <>
            <p>
              Pick four beats you like. Hear your bar, a small change, then two bars for your own reply.
            </p>
            {original && (
              <Waveform
                mono={original.getChannelData(0)}
                start={turn.start / sourceInfo.seconds}
                end={turn.end / sourceInfo.seconds}
                playhead={
                  playing
                    ? (start + (Math.max(0, beat) * 60) / (t.options?.bpm ?? bpm)) / sourceInfo.seconds
                    : undefined
                }
              />
            )}
            <div className="row wrap">
              <button
                className="chip"
                aria-label="Previous bar"
                disabled={waiting || start <= 0}
                onClick={() => move(start - 240 / bpm)}
              >
                <ChevronLeft />
                Bar
              </button>
              <input
                aria-label="First beat in seconds"
                type="range"
                min={0}
                max={Math.max(0, sourceInfo.seconds - 0.1)}
                step=".01"
                value={start}
                disabled={waiting}
                onChange={(e) => move(+e.target.value)}
              />
              <button
                className="chip"
                aria-label="Next bar"
                disabled={waiting || start + 240 / bpm >= sourceInfo.seconds - 0.099}
                onClick={() => move(start + 240 / bpm)}
              >
                Bar
                <ChevronRight />
              </button>
              <span className="micro">{clipLabel}</span>
            </div>
            <div className="row wrap">
              <button
                className="chip"
                onClick={() => play('bar')}
                disabled={preparing || (!original && !keyed)}
              >
                {playing ? (
                  <>
                    <Square />
                    Stop
                  </>
                ) : (
                  <>
                    <Play />
                    Hear my bar
                  </>
                )}
              </button>
              <label className="row small">
                Tempo
                <input
                  aria-label="Exchange tempo"
                  type="number"
                  min={35}
                  max={260}
                  step=".1"
                  value={bpmDraft ?? bpm}
                  disabled={waiting}
                  onChange={(e) => {
                    editBpm(e.target.value)
                    confirm(false)
                  }}
                  onBlur={() => {
                    if (bpmDraft) changeTempo(+bpmDraft)
                    editBpm(undefined)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur()
                  }}
                />
              </label>
              <button className="chip" onClick={tap} disabled={waiting}>
                <Hand />
                Tap tempo
              </button>
              {align &&
                original &&
                !waiting &&
                (!playing ? (
                  <button className="chip" onClick={() => play('listen')}>
                    <Play />
                    Listen & tap along
                  </button>
                ) : (
                  replay === 'listen' && (
                    <button
                      className="chip"
                      onClick={() => move(start + (Math.max(0, beat) * 60) / (t.options?.bpm ?? bpm))}
                    >
                      Set beat one here
                    </button>
                  )
                ))}
              {!keyed && (
                <select
                  className="select"
                  aria-label="Answer sound"
                  disabled={waiting}
                  value={kind}
                  onChange={(e) => voice(e.target.value as Voice)}
                >
                  <option value="synth">Synth reply</option>
                  <option value="drum">Drum reply</option>
                </select>
              )}
            </div>
            {align && (
              <div>
                <p className="small">
                  Listen and tap along. Use the slider to put the first beat on the sound you want. The
                  tempo is a starting guess.
                </p>
                <label className="check">
                  <input
                    type="checkbox"
                    disabled={waiting}
                    checked={approved}
                    onChange={(e) => confirm(e.target.checked)}
                  />
                  I’ve checked the tempo and first beat
                </label>
              </div>
            )}
            {keyed ? (
              <p className="small trade-notes">{notes}</p>
            ) : (
              <p className="small">
                No key events here. You’ll hear the recording, then an answer by ear or a gap in the same
                audio.
              </p>
            )}
            {turn.end - turn.start < 240 / bpm - 0.05 && (
              <p className="micro">
                This excerpt is shorter than four beats. The rest of the bar will be silent.
              </p>
            )}
            {keyed && take && config?.audio && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={keysOnly}
                  disabled={waiting}
                  onChange={(e) => notesOnly(e.target.checked)}
                />
                Share only the keys with Astra
              </label>
            )}
            {config?.teacher && (keyed || audio) && (
              <p className="micro">
                Send{' '}
                {audio
                  ? 'this audio excerpt' + (keyed ? ' and its key events' : '')
                  : 'only these key events'}{' '}
                with your lesson and chat context. No camera. Your next recording stays local.
              </p>
            )}
            <div className="row wrap">
              {waiting ? (
                <>
                  <span role="status" className="small">
                    Astra is listening…
                  </span>
                  <button className="chip" onClick={cancelReview}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  {config?.teacher && (keyed || audio) && (
                    <button className="btn primary small" disabled={busy || !ready} onClick={send}>
                      <AudioLines />
                      {audio ? 'Send my bar to Astra' : 'Send my keys to Astra'}
                    </button>
                  )}
                  <button className="btn small" disabled={hint || !ready} onClick={local}>
                    Try a local variation
                    <ArrowRight />
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            {idea.teacher && <p>{idea.teacher}</p>}
            <p className="small">
              <b>{idea.teacher ? 'Astra’s answer' : 'Local variation'}</b> · {idea.cue}
            </p>
            <div className="bar-trade">
              {['Your bar', 'Variation', 'Your turn', 'Your ending'].map((v, i) => (
                <div key={i} aria-current={bar === i ? 'step' : undefined}>
                  <b>{v}</b>
                  {i <= 1 ? (
                    <BarSymbols phrase={i === 0 ? turn.bar : idea.answer} />
                  ) : (
                    <div className="trade-symbols vacant" />
                  )}
                  <div className="trade-beats">
                    {[0, 1, 2, 3].map((j) => (
                      <span key={j} className={bar === i && Math.floor(beat % 4) === j ? 'now' : ''}>
                        {j + 1}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="between wrap">
              <strong aria-live="polite" className="trade-cue">
                {playing
                  ? beat < 0
                    ? 'Count in · ' + Math.ceil(-beat)
                    : responding
                      ? 'Play your answer'
                      : bar === 1
                        ? 'Hear the change'
                        : bar >= 2
                          ? 'Your recording'
                          : 'Hear the opening'
                  : recorded
                    ? 'Which ending would you keep?'
                    : 'Keep one thing. Change something else.'}
              </strong>
              {playing && (
                <button className="btn small ink" onClick={() => transport.stop()}>
                  <Square />
                  Stop exchange
                </button>
              )}
            </div>
            {!active && (
              <>
                <div className="row wrap trade-actions">
                  <button className="btn small" onClick={() => play('reply')}>
                    <Play />
                    Hear both bars
                  </button>
                  {recorded && (
                    <button className="btn small ink" onClick={() => play('full')}>
                      <Play />
                      Hear all four bars
                    </button>
                  )}
                  {(!recorded || savedAnswer) && (
                    <button
                      className="btn primary small"
                      disabled={!canRecord}
                      onClick={() => play('record')}
                    >
                      <AudioLines />
                      {needsSave
                        ? 'Save first take & record my reply'
                        : recorded
                          ? 'Try another reply'
                          : 'Record my reply'}
                    </button>
                  )}
                </div>
                {!recorded && (
                  <>
                    <p className="micro">
                      Four clicks, two bars to listen, then two to play. Use headphones. Recording starts
                      just before your turn and stops automatically.
                    </p>
                    <SourcePicker value={input} onChange={setInput} />
                    {machine.seq.on && (
                      <button
                        className="chip"
                        onClick={() => {
                          machine.seq.on = false
                          machine.endSeq()
                          machine.emit()
                        }}
                      >
                        Turn off virtual sequencer
                      </button>
                    )}
                  </>
                )}
                {recorded && (
                  <div className="stack">
                    <MediaPlayer take={recorded} />
                    {!savedAnswer && cap.preview?.meta.id === recorded.meta.id && (
                      <button className="chip" onClick={save}>
                        <Save />
                        Save my reply
                      </button>
                    )}
                    {savedAnswer && (
                      <div className="row wrap">
                        {originalKept && (
                          <CompareTakes key={savedAnswer.id} takes={[savedAnswer, originalKept]} latest />
                        )}
                        <button
                          className="chip"
                          onClick={() =>
                            arrangeLoop(
                              2,
                              savedAnswer.id,
                              savedAnswer.lesson === 'jam' ? undefined : savedAnswer.lesson,
                            )
                          }
                        >
                          Develop my reply in Arrange <ArrowRight />
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <div className="between wrap">
                  {!recorded && (
                    <button
                      className="mini-link"
                      onClick={() => {
                        setIdea(undefined)
                        fail('')
                      }}
                    >
                      <ArrowLeft />
                      Choose another bar
                    </button>
                  )}
                  {idea.answer && (
                    <details className="trade-midi">
                      <summary>Hear on the OP-1</summary>
                      <p className="small">
                        Choose {kind === 'drum' ? 'Drum' : 'Synth'} on your OP-1. Turn its sequencer off and
                        stop Tape. Check the output and channel in Connect. Only the notes travel over MIDI.{' '}
                        {keyed ? '' : 'The first bar stays in the browser.'}
                      </p>
                      {midi.output ? (
                        <button className="chip" onClick={() => play('midi')}>
                          Count in & send notes
                        </button>
                      ) : (
                        <button className="chip" onClick={() => panel('connect')}>
                          Connect OP-1
                        </button>
                      )}
                    </details>
                  )}
                </div>
              </>
            )}
            {cap.mode === 'opening' && <p>Preparing the audio input…</p>}
            {preparing && <p>Getting ready…</p>}
            {recorded && !active && (
              <button className="mini-link" onClick={close}>
                Return to my session
                <ArrowRight />
              </button>
            )}
          </>
        )}
        {(error || cap.error) && (
          <p role="alert" className="error-message">
            {error || cap.error}
          </p>
        )}
      </div>
    </section>
  )
}
