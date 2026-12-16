import { TapeSections } from './TapeSections'
import { adjacentBar, queueLoop } from '../audio/loopQueue'
import { tapeBar } from '../instrument/clock'
import { recordAlbum, stopAlbum } from '../audio/album'
import { useState, useEffect } from 'react'
import {
  Archive,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Mic,
  Play,
  Repeat,
  Radio,
  Rewind,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useMachine } from '../instrument/machine'
import { radioFrequency, reception } from '../audio/radio'
import { engine } from '../audio/engine'
import { captureError, useCapture } from '../audio/record'
import { decode, wave } from '../audio/files'
import { extractTrack, segmentAt, tapeRange, type Edit, type Reel } from '../audio/tape'
import { useBook } from '../lib/progress'
import { bounceProblem } from '../audio/tape'
import { resample44100, aiff } from '../audio/aiff'
import { download, mediaStore } from '../lib/storage'
import { timeText, clamp, colors } from '../lib/music'
import { ui, panel, showRecipe } from '../lib/ui'
import { stopSpeech } from '../lib/teacher'
import { Encoders, FxControl, ShiftControl } from './Sound'
import { TakeList, TakePreview } from '../components/Takes'
import { DiskButton } from '../components/Op1Disk'
import { fileTypes } from '../components/Attach'
import { jumpTo } from './state'
import { useDevices, toggleTapeInput } from '../lib/devices'

const keys = [0, 1, 2, 3]
const clock = (n: number) => timeText(n) + '.' + String(Math.floor((n % 1) * 100)).padStart(2, '0')
function MemoControls() {
  const m = useMachine()
  const [active, choose] = useState<number>()
  const stop = () => {
    m.release('s7')
    m.release('s8')
    choose(undefined)
  }
  useEffect(
    () => () => {
      m.release('s7')
      m.release('s8')
    },
    [m],
  )
  const held = m.held.has('s7') || m.held.has('s8')
  const audition = (i: number) => {
    stop()
    if (!held || active !== i) {
      if (m.page !== 'mixer') m.tap('mixer')
      if (i !== 1) m.press('s7')
      if (i !== 0) m.press('s8')
      choose(i)
    }
  }
  return (
    <div className="tool-inset stack">
      <div className="between wrap">
        <strong>Memo mixes</strong>
        <button className="text-link" onClick={() => showRecipe('memo')}>
          Show me Memo
        </button>
      </div>
      <div className="row wrap">
        {['M1', 'M2'].map((key, i) => (
          <button key={key} className="chip" disabled={held} onClick={() => m.rememberMix(i)}>
            {m.hasMemo(i) ? 'Update' : 'Store'} {key}
          </button>
        ))}
        {['Hear M1', 'Hear M2', 'Blend both'].map((key, i) => (
          <button
            key={key}
            className={'chip ' + (held && active === i ? 'on' : '')}
            aria-pressed={held && active === i}
            disabled={i === 2 ? !(m.hasMemo(0) && m.hasMemo(1)) : !m.hasMemo(i)}
            onClick={() => audition(i)}
          >
            {key}
          </button>
        ))}
        {held && (
          <button className="chip" onClick={stop}>
            Return to mix
          </button>
        )}
      </div>
      <p className="small">
        Store a mix, change the levels and store a second. Try each during playback. Tap again to return. On
        the OP-1, hold 7 or 8 as you turn a knob to store a change. Hold both together for a blend.
      </p>
    </div>
  )
}
function Timeline() {
  const m = useMachine(),
    s = m.tape
  const [span, setSpan] = useState(32)
  const left = s.queued ? Math.min(s.queued.start, s.inPoint) : s.position
  const right = s.queued ? Math.max(s.queued.end, s.outPoint) : s.position
  const extent = Math.min(Math.max(span, (right - left) * 1.12), s.duration)
  const start = s.queued
    ? clamp((left + right - extent) / 2, 0, s.duration - extent)
    : Math.min(s.duration - extent, Math.floor(s.position / (extent * 0.9)) * extent * 0.9)
  const pct = (n: number) => ((n - start) / extent) * 100 + '%'
  const setPos = (n: number) => engine.setTape({ position: clamp(n, 0, s.duration) })
  const click = (e: React.MouseEvent<HTMLButtonElement>, track: number) => {
    const rect = e.currentTarget.getBoundingClientRect()
    if (!s.recording)
      engine.setTape({
        track,
        position: e.detail ? start + clamp((e.clientX - rect.left) / rect.width) * extent : s.position,
      })
  }
  const level = (track: number, n: number) => {
    const volumes = s.volumes.slice()
    volumes[track] = n
    engine.setTape({ volumes })
  }
  const toggle = (track: number) => {
    const mute = s.mute.slice()
    mute[track] = !mute[track]
    engine.setTape({ mute })
  }
  return (
    <div className="stack tape-editor">
      <div className="between wrap">
        <div className="row">
          <strong className="tape-position">{clock(s.position)}</strong>
          <span className="micro">
            / 06:00 · T{s.track + 1}{' '}
            {s.manual ? '· CRANK' : s.recording ? '· REC' : s.playing ? '· Playing' : ''}
          </span>
        </div>
        <div className="row">
          <span className="micro">View</span>
          <select aria-label="Tape zoom" value={span} onChange={(e) => setSpan(+e.target.value)}>
            {[4, 8, 16, 32, 60, 180, 360].map((n) => (
              <option key={n} value={n}>
                {n} s
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="reel">
        {keys.map((i) => (
          <div
            key={i}
            className={'reel-track ' + (i === s.track ? 'selected' : '')}
            style={{ '--track': [colors[0], '#20af7c', '#8c80df', colors[3]][i] } as React.CSSProperties}
          >
            <button
              className="select-track"
              aria-label={'T' + (i + 1) + ' · Record to track ' + (i + 1)}
              aria-pressed={s.track === i}
              onClick={() => {
                m.tap('tape')
                m.tap('t' + (i + 1))
              }}
            >
              T{i + 1}
            </button>
            <button
              className="track-roll"
              aria-label={'Track ' + (i + 1) + ' timeline'}
              onClick={(e) => click(e, i)}
              style={{
                backgroundSize: (tapeBar(m.tempo, s.speed) / extent) * 100 + '% 100%',
                backgroundPositionX:
                  extent === tapeBar(m.tempo, s.speed)
                    ? 'left'
                    : (-start / (extent - tapeBar(m.tempo, s.speed))) * 100 + '%',
              }}
            >
              {s.regions[i].map((r, k) => (
                <i
                  className="take-region"
                  title={r.sound?.patch.name}
                  key={k}
                  style={{
                    background: r.sound ? '#32b68a' : undefined,
                    left: pct(r.start),
                    width: ((r.end - r.start) / extent) * 100 + '%',
                    opacity: s.mute[i] ? 0.25 : 0.85,
                  }}
                />
              ))}
              {s.loop && (
                <i
                  className="tape-loop"
                  style={{ left: pct(s.inPoint), width: ((s.outPoint - s.inPoint) / extent) * 100 + '%' }}
                />
              )}
              {s.queued && (
                <i
                  className="tape-loop next"
                  style={{
                    left: pct(s.queued.start),
                    width: ((s.queued.end - s.queued.start) / extent) * 100 + '%',
                  }}
                />
              )}
              <i className="head" style={{ left: pct(s.position) }} />
            </button>
            <button
              className="small-icon"
              title={'Mute T' + (i + 1)}
              aria-label={'Mute track ' + (i + 1)}
              aria-pressed={s.mute[i]}
              onClick={() => toggle(i)}
            >
              {s.mute[i] ? <VolumeX /> : <Volume2 />}
            </button>
            <input
              type="range"
              min="0"
              max="99"
              value={s.volumes[i]}
              aria-label={'Track ' + (i + 1) + ' volume'}
              onChange={(e) => level(i, +e.target.value)}
            />
          </div>
        ))}
      </div>
      <input
        type="range"
        aria-label="Scrub through tape"
        disabled={s.recording}
        min="0"
        max={s.duration}
        step=".01"
        value={s.position}
        onChange={(e) => setPos(+e.target.value)}
      />
    </div>
  )
}
export function TapeLab() {
  const m = useMachine(),
    s = m.tape
  useEffect(() => {
    engine.start()
  }, [])
  const [bars, setBars] = useState(4)
  const [tab, setTab] = useState<'track' | 'mix' | 'album'>('track')
  useEffect(() => {
    if (m.page === 'tape') setTab('track')
  }, [m.page])
  const { tapeStream, opening, radio } = useDevices()
  const external = tapeStream && !radio
  const frequency = m.settings.input[1]
  const audioId = useBook((s) => s.preferences.audioId)
  const [mixTab, setMixTab] = useState(0)
  const page = (name: typeof tab) => {
    setTab(name)
    if (name === 'album') m.tap('album')
    else m.tap(name === 'mix' ? 'mixer' : 'tape')
    setMixTab(0)
  }
  const edit = (edit: Edit) => {
    if (s.playing) m.stopTape()
    engine.send({ edit })
  }
  const bar = tapeBar(m.tempo, s.speed)
  const travel = s.loop && s.playing && !s.manual && !s.bouncing && !s.singlePass
  const navigate = (d: 1 | -1) =>
    travel
      ? engine.send({ loopMove: d })
      : engine.setTape({ position: adjacentBar(s.position, d, bar, s.duration) })
  const loop = (start: number) =>
    engine.setTape({
      loop: true,
      inPoint: start,
      outPoint: Math.min(s.duration, start + bars * bar),
      position: start,
    })
  const [samplerSlot, selectSampler] = useState(7)
  const [layers, allLayers] = useState(false)
  const [copying, pending] = useState(false)
  async function sampleTape(kind: 'drum' | 'synth') {
    pending(true)
    try {
      edit(layers ? 'copyAll' : 'copy')
      m.mode(kind, true)
      m.chooseSound(samplerSlot)
      const copied = await m.dropToInstrument(true)
      if (copied) jumpTo(copied === 'sound' ? 'synth' : 'sample')
      else m.tap('tape')
    } finally {
      pending(false)
    }
  }
  const readyToArrange = s.regions.some((t) => t.length)
  return (
    <div className="stack">
      <div className="between wrap">
        <div className="segmented">
          {(['track', 'mix', 'album'] as const).map((name, i) => (
            <button key={name} className={tab === name ? 'selected' : ''} onClick={() => page(name)}>
              {['Tape', 'Mixer', 'Album'][i]}
            </button>
          ))}
        </div>
        <DiskButton disabled={s.playing} />
        <button className="chip" onClick={() => panel('files')}>
          <FolderOpen />
          Files & backup
        </button>
      </div>
      {tab === 'album' ? (
        <Album />
      ) : (
        <>
          <Timeline />
          {tab === 'track' && <TapeSections />}
          <div className="row wrap">
            <button
              className="icon"
              aria-label="Return to start"
              onClick={() => engine.setTape({ position: s.loop ? s.inPoint : 0 })}
            >
              <Rewind />
            </button>
            <button
              className="btn small ink"
              onClick={() => (s.playing ? m.stopTape() : m.playTape(m.tapeArmed))}
            >
              {s.playing ? (
                <>
                  <Square />
                  Stop
                </>
              ) : (
                <>
                  <Play />
                  {m.tapeArmed ? 'Start recording' : 'Play tape'}
                </>
              )}
            </button>
            <button
              className={'btn small ' + (s.recording ? 'danger' : 'outline')}
              onClick={() => (s.recording ? m.stopTape() : s.playing ? m.tap('rec') : m.playTape(true))}
            >
              <i className="red-dot" />
              {s.recording ? 'End overdub' : 'Overdub T' + (s.track + 1)}
            </button>
            {s.loop && !s.playing && (
              <button
                className={'chip ' + (m.oneLoopArmed ? 'on' : '')}
                aria-pressed={m.oneLoopArmed}
                onClick={() => m.armOneLoop()}
                title="Studio aid · start on a key or Play, overdub once and stop at Loop out"
              >
                <Repeat />
                {m.oneLoopArmed ? 'Disarm one loop' : 'Arm one loop'}
              </button>
            )}
            <button
              className={'chip ' + (s.loop ? 'on' : '')}
              aria-pressed={s.loop}
              onClick={() => engine.setTape({ loop: !s.loop })}
            >
              <Repeat />
              Loop
            </button>
            <button
              className="icon"
              title={travel ? 'Shift + ← · queue previous loop' : 'Previous bar'}
              aria-label={travel ? 'Queue previous loop' : 'Previous bar'}
              disabled={travel && !('queued' in queueLoop(s, -1))}
              onClick={() => navigate(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon"
              title={travel ? 'Shift + → · queue next loop' : 'Next bar'}
              aria-label={travel ? 'Queue next loop' : 'Next bar'}
              disabled={travel && !('queued' in queueLoop(s, 1))}
              onClick={() => navigate(1)}
            >
              <ChevronRight />
            </button>
            <button className="text-link" onClick={() => showRecipe(tab === 'mix' ? 'mix' : 'tape')}>
              <BookOpen />
              Show me
            </button>
          </div>
          {travel &&
            (s.queued ? (
              <div className="row wrap tape-cue">
                <span>
                  Up next ·{' '}
                  <b>
                    {clock(s.queued.start)} – {clock(s.queued.end)}
                  </b>
                </span>
                <span className="micro">
                  In{' '}
                  {Math.max(
                    0,
                    (s.reverse ? s.position - s.inPoint : s.outPoint - s.position) / s.speed,
                  ).toFixed(1)}{' '}
                  s
                </span>
                <button className="chip" onClick={() => engine.send({ loopMove: 'jump' })}>
                  <Play />
                  Jump now
                </button>
                <button className="text-link" onClick={() => engine.send({ loopMove: 'cancel' })}>
                  Stay here
                </button>
              </div>
            ) : (
              <p className="setting-hint">
                Shift + ← or → queues another loop. Press Play to jump there on the same beat.
              </p>
            ))}
          {(m.oneLoopArmed || s.singlePass) && (
            <p className="setting-hint" role="status">
              {m.oneLoopArmed ? 'Play a key or press Start recording. ' : ''}
              {s.mute[s.track] ? 'This track is muted. ' : ''}
              {s.regions[s.track].some((r) => r.start < s.outPoint && r.end > s.inPoint)
                ? 'Adds to the audio on '
                : 'Records to '}
              T{s.track + 1} for one loop, then stops. {tapeStream ? 'Your routed input is on.' : ''}
            </p>
          )}
          {tab === 'track' ? (
            <>
              <div className="row wrap">
                <select value={bars} aria-label="Loop length" onChange={(e) => setBars(+e.target.value)}>
                  {[1, 2, 4, 8, 16, 32].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'bar' : 'bars'}
                    </option>
                  ))}
                </select>
                <button className="chip" onClick={() => loop(Math.floor((s.position + 0.001) / bar) * bar)}>
                  Loop from this bar
                </button>
                <button className="chip" onClick={() => engine.setTape({ inPoint: s.position })}>
                  In · {clock(s.inPoint)}
                </button>
                <button className="chip" onClick={() => engine.setTape({ outPoint: s.position })}>
                  Out · {clock(s.outPoint)}
                </button>
              </div>
              <div className="row wrap">
                {(['split', 'join', 'lift', 'copy', 'drop', 'liftAll', 'undo'] as const).map((id, i) => (
                  <button key={id} className="chip" disabled={s.recording} onClick={() => edit(id)}>
                    {['Split', 'Join', 'Lift', 'Copy', 'Drop', 'Lift all', 'Undo edit'][i]}
                  </button>
                ))}
              </div>
              <div className="row wrap">
                <button
                  className={'chip ' + (s.manual ? 'on' : '')}
                  disabled={s.playing && !s.manual}
                  aria-pressed={s.manual}
                  onClick={() => {
                    if (s.manual) m.stopTape()
                    else {
                      m.tap('tape')
                      m.tap('rec', true)
                    }
                  }}
                >
                  Crank record
                </button>
                <label className="row small">
                  Speed{' '}
                  <input
                    aria-label="Tape speed"
                    type="range"
                    min=".25"
                    max="3"
                    step=".01"
                    value={s.speed}
                    onChange={(e) => m.setTapeSpeed(+e.target.value)}
                  />
                  <b className="mono">{s.speed.toFixed(2)}×</b>
                </label>
                <button className="chip" onClick={() => m.setTapeSpeed(1)}>
                  Reset
                </button>
                <label className="row small">
                  Click{' '}
                  <input
                    aria-label="Tape click"
                    min="0"
                    max="99"
                    step="1"
                    type="range"
                    value={m.settings.metronome}
                    onChange={(e) => {
                      m.settings.metronome = +e.target.value
                      m.changed()
                    }}
                  />
                </label>
              </div>
              {s.manual && (
                <div className="tool-inset stack">
                  <strong>Hold a chord and turn blue</strong>
                  <p className="small">
                    Shift + Record holds the tape still. Drag blue to record. Try twice as fast, then turn
                    back. Stop and play at normal speed to hear how the pitch changed.
                  </p>
                  <div className="row wrap">
                    <button className="chip" onClick={() => m.turn(0, -5)}>
                      Turn back
                    </button>
                    <button className="chip" onClick={() => m.turn(0, 2)}>
                      Slow turn
                    </button>
                    <button className="chip" onClick={() => m.turn(0, 8)}>
                      Fast turn
                    </button>
                  </div>
                </div>
              )}
              <details className="tape-copy">
                <summary>Turn Tape into a sample</summary>
                <div className="stack tool-inset">
                  <p className="small">
                    Use a loop to mark a sound or select a take. Keep a copy in an editable sound slot. This
                    replaces the current sound in that slot.
                  </p>
                  <div className="row wrap">
                    <label className="check small">
                      <input
                        type="checkbox"
                        checked={layers}
                        onChange={(e) => allLayers(e.target.checked)}
                      />
                      All four layers, including muted tracks
                    </label>
                    <label className="row small">
                      Slot{' '}
                      <select
                        aria-label="Sampler destination slot"
                        value={samplerSlot}
                        onChange={(e) => selectSampler(+e.target.value)}
                      >
                        {Array.from({ length: 8 }, (_, i) => (
                          <option key={i} value={i}>
                            {i + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="row wrap">
                    {(['drum', 'synth'] as const).map((kind) => (
                      <button
                        key={kind}
                        className="chip"
                        disabled={
                          copying || s.playing || (!s.loop && !segmentAt(s.regions[s.track], s.position))
                        }
                        onClick={() => void sampleTape(kind)}
                      >
                        {kind === 'drum' ? 'Copy to Drum · 12 s' : 'Copy to Synth · 6 s'}
                      </button>
                    ))}
                  </div>
                  <p className="micro">
                    On the OP-1, back up Tape first. Lift removes the selection. Shift + Lift removes all
                    four layers. Select the sampler and press Drop. The copy buttons above keep your
                    original tape intact.
                  </p>
                </div>
              </details>
              <details className="tool-inset tape-bounce">
                <summary>Combine tracks on one pass</summary>
                <div className="stack">
                  <p className="small">
                    Select an empty track, then loop the parts you like. Ride the track levels or mute a
                    part as the loop plays once. Your original parts stay in place.
                  </p>
                  <p className="micro">
                    The simulator records a mono sum before master EQ and effects. It leaves the new track
                    muted so you won’t hear the mix twice.
                  </p>
                  {s.bouncing ? (
                    <button className="btn small ink" onClick={() => m.stopTape()}>
                      Stop this pass
                    </button>
                  ) : (
                    <div className="row wrap">
                      <button
                        disabled={!!bounceProblem(s)}
                        className="btn small primary"
                        onClick={() => engine.send({ bounce: true })}
                      >
                        Combine onto T{s.track + 1}
                      </button>
                      <span className="small">
                        {bounceProblem(s) ||
                          'One loop · ' + ((s.outPoint - s.inPoint) / s.speed).toFixed(1) + ' seconds'}
                      </span>
                    </div>
                  )}
                  <p className="micro">
                    On the OP-1, back up first. Use Shift + Mic and choose the ear symbol for output to
                    input. Pick a spare track, record a pass and stop it yourself. Turn the input off when
                    done.
                  </p>
                </div>
              </details>
              <div className="tool-inset stack">
                <div className="row wrap">
                  <button
                    aria-pressed={!!external}
                    className={'chip ' + (external ? 'on' : '')}
                    onClick={() => (audioId ? toggleTapeInput() : panel('connect'))}
                  >
                    <Mic />
                    {opening ? 'Cancel input' : external ? 'Stop live input' : 'Route input to Tape'}
                  </button>
                  <button
                    aria-pressed={!!radio}
                    className={'chip ' + (radio ? 'on' : '')}
                    disabled={!!external || opening}
                    onClick={() => {
                      stopSpeech()
                      void toggleTapeInput(true)
                    }}
                  >
                    <Radio />
                    {radio ? 'Stop practice radio' : 'Route radio to Tape'}
                  </button>
                  <button
                    className="chip"
                    disabled={!readyToArrange}
                    onClick={() => {
                      m.stopTape()
                      ui({ arrangeSource: 'tape' })
                      jumpTo('arrange')
                    }}
                  >
                    Arrange these tracks
                    <ArrowRight />
                  </button>
                </div>
                {radio && (
                  <div className="radio-tuner stack">
                    <div className="between wrap">
                      <span className="mono">
                        {radioFrequency(frequency)} MHz · {reception(frequency).name}
                      </span>
                      <div className="row wrap">
                        <button className="chip" onClick={() => m.seek()}>
                          Seek next
                        </button>
                        <button
                          className="chip"
                          onClick={() => {
                            m.tap('tape')
                            m.openInputPage()
                          }}
                        >
                          Show input dials
                        </button>
                      </div>
                    </div>
                    <input
                      aria-label="Tape radio tuning"
                      type="range"
                      min="0"
                      max="99"
                      value={frequency}
                      onChange={(e) => {
                        m.settings.input[1] = +e.target.value
                        m.changed()
                      }}
                    />
                    <p className="micro">
                      These stations are generated locally. No microphone is active for radio. Tap Overdub
                      on an empty track and turn green to catch the edge of a sound. Stop after one bar.
                    </p>
                  </div>
                )}
                <p className="micro">
                  Recording adds to what is already on a track. With Loop on, Lift and Copy use the marked
                  range. Copy and Undo edit are simulator aids. Back up real OP-1 tape before editing.
                </p>
              </div>
            </>
          ) : (
            <>
              <div className="between wrap">
                <div className="row wrap">
                  {['Levels', 'EQ', 'Effect', 'Master'].map((name, i) => (
                    <button
                      key={name}
                      className={'chip ' + (m.page === 'mixer' && mixTab === i ? 'on' : '')}
                      onClick={() => {
                        m.tap('mixer')
                        m.tap('t' + (i + 1))
                        setMixTab(i)
                      }}
                    >
                      T{i + 1} · {name}
                    </button>
                  ))}
                </div>
                <ShiftControl />
              </div>
              {m.page === 'mixer' && (
                <>
                  {m.tab === 2 && <FxControl />}
                  <Encoders />
                </>
              )}
              <p className="small">
                Only T1 controls separate tracks. Use Shift to pan. EQ, master effect and drive shape the
                whole mix.
              </p>
              <MemoControls />
            </>
          )}
        </>
      )}
    </div>
  )
}
export function Album() {
  const m = useMachine(),
    cap = useCapture(),
    takes = useBook((s) => s.takes)
  const side = m.settings.album ? 'B' : 'A'
  const name = 'Side ' + side
  const active = cap.options?.lesson === 'album'
  const album = takes.filter((t) => t.lesson === 'album' && t.guide === name)
  const start = recordAlbum
  return (
    <div className="stack">
      <div className="between">
        <h3>Master to Album</h3>
        <div className="segmented">
          {['A', 'B'].map((k, i) => (
            <button
              key={k}
              className={side === k ? 'selected' : ''}
              disabled={active}
              onClick={() => {
                stopAlbum()
                m.settings.album = i
                m.albumPosition = 0
                m.changed()
              }}
            >
              Side {k}
            </button>
          ))}
        </div>
      </div>
      <p className="small">
        Capture up to six minutes of the virtual master, including live keys, tape tricks, EQ and effects.
        Start recording first, then play Tape. Use Jam’s recorder for USB audio or backing tracks.
      </p>
      {cap.preview ? (
        <TakePreview />
      ) : (
        <button
          className={'btn small ' + (active ? 'danger' : 'ink')}
          onClick={start}
          disabled={(cap.busy && !cap.recording) || (cap.recording && !active)}
        >
          {active ? (
            <>
              <Square />
              Finish {name}
            </>
          ) : (
            <>
              <i className="rec-dot" />
              Record {name}
            </>
          )}
        </button>
      )}
      <button className="text-link" onClick={() => showRecipe('album')}>
        <BookOpen />
        Show me the hardware controls
      </button>
      {album.length > 0 && (
        <>
          <p className="small">
            Saved versions on {name}. On a real OP-1, export a side before recording over it.
          </p>
          <TakeList takes={album} />
        </>
      )}
    </div>
  )
}
export function TapeFiles() {
  const m = useMachine(),
    s = m.tape
  const [error, setError] = useState(''),
    [message, setMessage] = useState('')
  const [backup, setBackup] = useState<number>()
  const [confirm, setConfirm] = useState<'clear' | 'restore' | 'backup' | 'import'>()
  const [busy, setBusy] = useState(false)
  const [incoming, setIncoming] = useState<File>()
  const [track, setTrack] = useState(s.track)
  useEffect(() => {
    void mediaStore<number>('backupAt')
      .then(setBackup)
      .catch(() => {})
  }, [])
  const run = async (op: 'backup' | 'restore' | 'clear' | 'import' | 'wav' | 'aiff') => {
    setError('')
    setMessage('')
    setBusy(true)
    setConfirm(undefined)
    try {
      if (op === 'clear') {
        engine.send({ edit: 'clear' })
        setMessage('Virtual tape cleared.')
        return
      }
      if (op === 'restore') {
        const load = await mediaStore<Reel>('backup')
        if (!load) throw new Error('No browser backup found.')
        engine.send({ load })
        await engine.saveTape()
        setMessage('Restored four tracks.')
        return
      }
      if (op === 'import' && incoming) {
        if (incoming.size > 160e6) throw new Error('Choose a file smaller than 160 MB.')
        const data = await decode(engine.start(), incoming)
        engine.setTape({ track })
        engine.send({ import: data.mono, sampleRate: data.rate })
        setMessage(
          'Imported to track ' +
            (track + 1) +
            ' at ' +
            clock(s.position) +
            '. Audio beyond six minutes is cut off.',
        )
        setIncoming(undefined)
        return
      }
      const reel = await engine.getTape()
      if (!reel) throw new Error('Tape is unavailable in this browser.')
      if (op === 'backup') {
        const now = Date.now()
        await mediaStore('backup', reel)
        await mediaStore('backupAt', now)
        setBackup(now)
        setMessage('Backup saved in this browser.')
        return
      }
      const { start, end } = tapeRange(reel)
      if (end <= start) throw new Error('Record something first.')
      const audio = extractTrack(reel, track, start, end)
      if (op === 'aiff')
        download(aiff(await resample44100(audio, reel.rate)), 'OP1 track ' + (track + 1) + '.aif')
      else download(wave([audio], reel.rate), 'OP1 track ' + (track + 1) + '.wav')
      setMessage('Exported a mono audio clip. Repeat for the other tracks to preserve separate parts.')
    } catch (e) {
      setError(captureError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <p>
        Back up the four virtual tracks in this browser. Keep a separate copy of real hardware files using
        Shift + COM → T3 on the OP-1.
      </p>
      <div className="row">
        <DiskButton disabled={s.playing || busy} />
      </div>
      {s.playing ? (
        <button className="btn ink" onClick={() => m.stopTape()}>
          <Square />
          Stop Tape to manage files
        </button>
      ) : (
        <>
          <div className="row wrap">
            <button
              className="btn small ink"
              disabled={busy}
              onClick={() => (backup ? setConfirm('backup') : run('backup'))}
            >
              <Archive />
              Back up tape
            </button>
            <button className="chip" disabled={!backup || busy} onClick={() => setConfirm('restore')}>
              Restore
            </button>
            <button className="chip" disabled={busy} onClick={() => setConfirm('clear')}>
              Clear tape
            </button>
          </div>
          <p className="micro">
            {backup
              ? 'Backup · ' + new Date(backup).toLocaleString()
              : 'One local backup slot. Download important recordings separately.'}
          </p>
          <label className="field">
            Track
            <select value={track} onChange={(e) => setTrack(+e.target.value)}>
              {keys.map((i) => (
                <option key={i} value={i}>
                  Track {i + 1}
                </option>
              ))}
            </select>
          </label>
          <button className="chip" disabled={busy} onClick={() => run('wav')}>
            <Download />
            Download {s.loop ? 'loop' : 'track'} as WAV
          </button>
          <button className="chip" disabled={busy} onClick={() => run('aiff')}>
            <Download />
            Download {s.loop ? 'loop' : 'track'} as AIFF
          </button>
          <p className="micro">
            AIFF exports a plain mono clip at 44.1 kHz. Keep your original hardware Tape files intact.
          </p>
          <label className="field">
            Import audio at {clock(s.position)}
            <input
              type="file"
              accept={fileTypes}
              disabled={busy}
              onChange={(e) => {
                setIncoming(e.target.files?.[0])
                if (e.target.files?.length) setConfirm('import')
                e.target.value = ''
              }}
            />
          </label>
          {confirm && (
            <div className="stack aside-confirm">
              <p>
                {confirm === 'clear'
                  ? 'Remove every track from the simulator?'
                  : confirm === 'backup'
                    ? 'Replace the existing backup?'
                    : confirm === 'import'
                      ? 'Write ' +
                        incoming?.name +
                        ' to T' +
                        (track + 1) +
                        '? It replaces any audio under it.'
                      : 'Replace the virtual tape with your backup?'}
              </p>
              <div className="row">
                <button className="btn small danger" onClick={() => run(confirm)}>
                  Confirm
                </button>
                <button className="chip" onClick={() => setConfirm(undefined)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {(error || message) && (
        <p role="status" className={error ? 'error-message' : 'success'}>
          {error || message}
        </p>
      )}
    </div>
  )
}
