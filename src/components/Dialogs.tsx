import { useEffect, useRef } from 'react'
import { ArrowRight, BookOpen, Headphones, Music2 } from 'lucide-react'
import chapters from '../course/manual.json'
import { ChapterReader } from './Library'
import { Connect, Calibration } from './Connect'
import { Troubleshoot } from './SoundCheck'
import { Settings } from './Settings'
import { ReturnPractice } from '../studio/ReturnPractice'
import { DisplayActions } from './ScreenLoop'
import { DialogBox } from './Controls'
import { navigate, panel, showRecipe, useUI, type Dialog } from '../lib/ui'
import { clockLabels, externalClock, pulseCount } from '../instrument/clock'
import { useMachine, useMidi } from '../instrument/machine'
import { drawDisplay } from '../instrument/display'
import { exampleScreen } from '../instrument/exampleScreen'
import { demonstrate } from '../instrument/demonstration'
import { recipes } from '../course/recipes'
import { LOW, shortcutKeys, drumShort } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { Sampler } from '../studio/Sampler'
import { Album, TapeFiles } from '../studio/TapeLab'
import { Encoders, ShiftControl, SoundLab } from '../studio/Sound'
import { EarLab } from '../studio/Keys'
function ExampleDisplay() {
  const ref = useRef<HTMLCanvasElement>(null)
  const { recipe: id, step } = useUI()
  const recipe = id ? recipes[id] : undefined
  const move = recipe?.moves[step]
  useEffect(() => {
    if (!ref.current || !move) return
    const ctx = ref.current.getContext('2d')
    if (!ctx) return
    const began = performance.now()
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const draw = () => {
      const now = performance.now(),
        seconds = still ? 1 : (now - began) * 0.001
      drawDisplay(ctx, now, exampleScreen({ move, seconds, gesture: demonstrate(move, seconds, still) }))
    }
    draw()
    if (still) return
    const timer = setInterval(draw, 1000 / 20)
    return () => clearInterval(timer)
  }, [move])
  return (
    <DialogBox title={recipe?.title ?? 'OP-1'} sub="Example screen · Your settings stay in place" large>
      <div className="stack">
        <canvas
          className="large-display"
          aria-label="Animated example screen"
          ref={ref}
          width="960"
          height="480"
        />
        <p>{move?.text}</p>
        <div className="between">
          <button className="chip" disabled={!step} onClick={() => useUI.setState({ step: step - 1 })}>
            Back
          </button>
          <button className="chip" onClick={() => panel()}>
            Try it now
          </button>
          <button
            className="chip"
            disabled={!recipe || step >= recipe.moves.length - 1}
            onClick={() => useUI.setState({ step: step + 1 })}
          >
            Next
          </button>
        </div>
      </div>
    </DialogBox>
  )
}
function Communication() {
  const m = useMachine(),
    b = useMidi()
  const explain = [
    'Hold Shift and turn blue to select the MIDI send channel. T1 returns to normal playing.',
    'Turn the four knobs to send CC 1–4. Hold Shift to set behavior with blue, channel with green and arrow keys with white. Press Shift + COM to exit.',
    'Use the files panel for local copies. On the physical OP-1, eject the disk from your computer before disconnecting.',
    'Blue toggles the simulated charging option. The browser cannot change USB power.',
  ]
  return (
    <div className="stack">
      <strong>
        {['COM · OP-1', 'CTRL · MIDI controller', 'DISK · files', 'OPT · USB charging'][m.tab]}
      </strong>
      <p className="small">{explain[m.tab]}</p>
      {m.ctrl && (
        <p className="micro">
          {b.live ? 'Sending to ' + (b.output?.name ?? 'MIDI') : 'Preview only · live MIDI output is off.'}
        </p>
      )}
      <div className="row wrap">
        {m.ctrl ? (
          <button className="chip" onClick={() => m.leaveController()}>
            Leave CTRL
          </button>
        ) : (
          ['OP-1', 'CTRL', 'DISK', 'OPT'].map((name, i) => (
            <button key={name} className="chip" onClick={() => m.tap('t' + (i + 1))}>
              T{i + 1} · {name}
            </button>
          ))
        )}
        <button className="text-link" onClick={() => panel('connect')}>
          MIDI connections
        </button>
      </div>
    </div>
  )
}
function Screen() {
  const ref = useRef<HTMLCanvasElement>(null),
    m = useMachine()
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (!ctx) return
    const draw = () => drawDisplay(ctx, performance.now())
    draw()
    const timer = setInterval(draw, 1000 / 30)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="stack">
      <canvas
        className="large-display"
        ref={ref}
        width="960"
        height="480"
        aria-label="Enlarged OP-1 screen"
      />
      <div className="between">
        <span className="micro">{m.message || 'Turn one dial at a time and hear what changes.'}</span>
        <ShiftControl />
      </div>
      <Encoders />
      <DisplayActions />
      {m.page === 'com' && <Communication />}
      {m.page === 'tempo' && !m.browser && (
        <div className="stack">
          <label className="field">
            Tempo link
            <select value={m.settings.clock} onChange={(e) => m.setClock(+e.target.value)}>
              {clockLabels.map((label, i) => (
                <option key={label} value={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <p className="micro">
            {externalClock(m.settings.clock)
              ? 'Follow clock from Connect → MIDI. Nudge with the arrows, one MIDI clock at a time.'
              : m.settings.clock
                ? 'Tape speed and tempo move together. Change the speed with white.'
                : 'Tempo and Tape speed move independently.'}{' '}
            Green changes the link. Shift + green switches PO timing.
          </p>
          {pulseCount(m.settings.clock) > 0 && (
            <section className="stack aside-note">
              <b>External cable · {pulseCount(m.settings.clock)} pulses per beat</b>
              <p className="small">
                For a Pocket Operator or compatible sync input. Connect a stereo cable to the device and
                lower the volume first. Keep headphones disconnected while split output is active. The left
                channel carries clock pulses and the right carries mono music.
              </p>
              <button className="btn small ink" onClick={() => m.setSplitOutput(!m.splitOutput)}>
                {m.splitOutput ? 'Restore stereo output' : 'Enable split output for this session'}
              </button>
            </section>
          )}
        </div>
      )}
      {m.browser && (
        <button className="btn small ink" onClick={() => m.confirmMenu()}>
          Choose {m.browser.items[m.browser.index]}
        </button>
      )}
      <div className="row wrap">
        {['synth', 'drum', 'tape', 'mixer', 'seq', 'tempo', 'album'].map((v, i) => (
          <button
            key={v}
            className={'chip ' + (m.page === v ? 'on' : '')}
            onClick={() => {
              m.tap(v)
              if (v === 'album') panel('album')
            }}
          >
            {['Synth', 'Drum', 'Tape', 'Mixer', 'Sequencer', 'Tempo', 'Album'][i]}
          </button>
        ))}
      </div>
    </div>
  )
}
function Help() {
  const { noteName } = useNoteNames()
  const m = useMachine()
  return (
    <>
      <div className="aside-note">
        <Music2 />
        <div>
          <b>Play the two octaves</b>
          <p>
            Press the keys on screen, use your computer keyboard or connect MIDI. Z and X are the first two
            white keys. A is middle C at the normal octave.
          </p>
        </div>
      </div>
      <div className="note-bank help-bank">
        {shortcutKeys.map((key, i) => (
          <button
            title={noteName(LOW + i)}
            key={key}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              m.key(LOW + i, 'help' + i, true)
            }}
            onLostPointerCapture={() => m.key(LOW + i, 'help' + i, false)}
            onClick={(e) => {
              if (e.detail === 0) {
                m.key(LOW + i, 'help' + i, true)
                setTimeout(() => m.key(LOW + i, 'help' + i, false), 200)
              }
            }}
          >
            <kbd>{key}</kbd>
            <span>{m.kind === 'drum' ? drumShort[i] : noteName(LOW + i)}</span>
          </button>
        ))}
      </div>
      <p className="small">
        The map shows the default{' '}
        {m.kind === 'drum' ? 'studio kit. Sampled kits may differ.' : 'synth octave.'} The Notes button
        shows pitches directly on the keys. Use the arrow beside Hands to change the model, numbers,
        transparency and note spelling.
      </p>
      <ol className="help-list">
        <li>
          Drag a knob up or down, or use the mouse wheel over it. Touch Shift once for a second function or
          hold a computer Shift key.
        </li>
        <li>
          Hold the speech-bubble key while pressing a control to see its name. Tap the little display to
          enlarge it.
        </li>
        <li>
          Choose Synth or Drum, then Shift + a sound key (1–8). Drag blue to switch engines and green to
          change sounds. Play a few keys to listen. Press the same sound key again to load it or Escape to
          cancel.
        </li>
        <li>
          To change just the engine, use Shift + T1 under the screen. Use Shift + T3 for effects, Shift + T4
          for LFOs, or Shift + Sequencer. Turn blue, then press the same button to choose.
        </li>
        <li>
          Drag the background to rotate. Use the wheel to zoom or switch to the top view. Reset restores the
          camera.
        </li>
        <li>
          Arrow keys change octaves or move on Tape. Space starts or stops the current exercise when focus
          is on the instrument. Escape stops playback or closes a panel.
        </li>
      </ol>
      <div className="row wrap">
        <button className="chip" onClick={() => showRecipe('welcome')}>
          <BookOpen />
          Walk me through it
        </button>
        <button className="chip" onClick={() => panel('help')}>
          <Headphones />
          No sound?
        </button>
        <button className="chip" onClick={() => navigate('library', { library: 'manual' })}>
          Original guide
          <ArrowRight />
        </button>
      </div>
    </>
  )
}
function GuideReader() {
  const slug = useUI((s) => s.chapter)
  const c = chapters.find((c) => c.slug === slug) ?? chapters[0]
  return (
    <DialogBox title="Original guide" sub="Chapter used for this answer" large>
      <ChapterReader chapter={c} />
    </DialogBox>
  )
}
export function Dialogs({ id }: { id: Dialog }) {
  if (id === 'return-practice') return <ReturnPractice />
  if (id === 'reference') return <GuideReader />
  if (id === 'settings') return <Settings />
  if (id === 'connect') return <Connect />
  if (id === 'timing') return <Calibration />
  if (id === 'help') return <Troubleshoot />
  if (id === 'sample')
    return (
      <DialogBox title="Sampler" sub="Original OP-1" large>
        <Sampler />
      </DialogBox>
    )
  if (id === 'example') return <ExampleDisplay />
  if (id === 'display')
    return (
      <DialogBox title="Display" sub="Simulator" large>
        <Screen />
      </DialogBox>
    )
  if (id === 'files')
    return (
      <DialogBox title="Files & backup" sub="Virtual Tape">
        <TapeFiles />
      </DialogBox>
    )
  if (id === 'album')
    return (
      <DialogBox title="Album" sub="Two stereo sides">
        <Album />
      </DialogBox>
    )
  if (id === 'ear')
    return (
      <DialogBox title="Listen first" large>
        <EarLab />
      </DialogBox>
    )
  if (id === 'sound')
    return (
      <DialogBox title="Sound" large>
        <SoundLab />
      </DialogBox>
    )
  return (
    <DialogBox title="Controls" sub="Simulator" large>
      <Help />
    </DialogBox>
  )
}
