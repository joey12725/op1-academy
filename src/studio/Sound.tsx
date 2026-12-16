import { SketchPad } from './SketchPad'
import { Audition, engineTips, fxTips, lfoTips, ModulationControls } from './Listening'
import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Minus,
  Play,
  Plus,
  Power,
  RotateCcw,
  Save,
  Square,
  Trash2,
} from 'lucide-react'
import { FactoryLibrary } from '../components/FactoryLibrary'
import { useLibrary } from '../instrument/factory'
import { useMachine } from '../instrument/machine'
import {
  drumEngines,
  effects,
  engines,
  lfos,
  patches,
  patchFor,
  playModes,
  type Engine,
  type Fx,
  type Lfo,
} from '../instrument/patches'
import { transport, useTransport } from '../lib/transport'
import { stopSpeech } from '../lib/teacher'
import {
  seqNames,
  directions,
  selectFinger,
  seqBank,
  fingerPerformance,
  seqDescriptions,
  putStep,
  seqArrow,
  seqLength,
  type SeqName,
} from '../instrument/sequencers'
import { colors, LOW, whites, shortcutKeys } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { engine } from '../audio/engine'
import { StepExample } from '../components/StepExample'
import { lessonById } from '../course/course'
import { DrumArt } from '../components/Icons'
import { notify, showRecipe, ui, useUI } from '../lib/ui'
import { jumpTo } from './state'
import type { RecipeId } from '../course/recipes'

export function Encoders() {
  const m = useMachine()
  const { values, labels } = m.dials
  const turn = (i: number, delta: number) => m.turn(i, delta)
  return (
    <div className="encoder-panel">
      {labels.map((name, i) => (
        <div key={i} className="encoder-value">
          <div className="row">
            <i style={{ background: colors[i] }} />
            <span>{name || '—'}</span>
          </div>
          <div className="encoder-line">
            <button
              className="small-icon"
              aria-label={'Decrease ' + (name || 'dial ' + (i + 1))}
              disabled={!name}
              onClick={() => turn(i, -1)}
            >
              <Minus />
            </button>
            <output>{values[i]}</output>
            <button
              className="small-icon"
              aria-label={'Increase ' + (name || 'dial ' + (i + 1))}
              disabled={!name}
              onClick={() => turn(i, 1)}
            >
              <Plus />
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}
export function ShiftControl() {
  const m = useMachine()
  return (
    <button
      className={'chip ' + (m.shift ? 'on' : '')}
      aria-pressed={m.shift}
      onClick={() => {
        m.shift = !m.shift
        m.emit()
      }}
    >
      Shift
    </button>
  )
}
export function FxControl() {
  const m = useMachine(),
    p = m.page === 'mixer' ? m.settings.mix : m.patch
  return (
    <div className="row wrap">
      <select aria-label="Effect" value={p.effect} onChange={(e) => m.setEffect(e.target.value as Fx)}>
        {effects.map((type) => (
          <option key={type}>{type}</option>
        ))}
      </select>
      <button
        aria-pressed={p.fxOn}
        className={'chip ' + (p.fxOn ? 'on' : '')}
        onClick={() => {
          p.fxOn = !p.fxOn
          m.syncSound()
        }}
      >
        <Power />
        Effect {p.fxOn ? 'on' : 'off'}
      </button>
    </div>
  )
}
export function SoundLab() {
  const { label } = useNoteNames()
  const m = useMachine(),
    kind = m.kind,
    p = m.patch,
    s = m.settings
  const index = s.slot[kind],
    active = m.page === kind
  const pickTab = (i: number) => {
    if (!active) m.mode(kind)
    m.tab = i
    m.browser = undefined
    m.emit()
  }
  const bank = useLibrary((state) => state[kind])
  const preset = (i: number) => {
    if (i < 0) return
    pickTab(0)
    const choice = bank[i - patches[kind].length]
    m.replacePatch(choice ?? patchFor(kind, i))
    if (choice) notify('Loaded ' + choice.engine + ' · ' + choice.name + ' in slot ' + (index + 1))
  }
  const drum = kind === 'drum'
  const tab = m.tab
  return (
    <div className="stack">
      <div className="between wrap">
        <div className="row wrap">
          <h3>{drum ? 'Drum' : 'Synth'} sounds</h3>
          <select aria-label="Choose a preset" value="" onChange={(e) => preset(+e.target.value)}>
            <option disabled value="">
              Load preset…
            </option>
            {!!bank.length && (
              <optgroup label="Original OP-1 · OS 246">
                {bank.map((v, i) => (
                  <option key={v.name} value={patches[kind].length + i}>
                    {v.engine} · {v.name}
                  </option>
                ))}
              </optgroup>
            )}
            {patches[kind].map((patch, i) => (
              <option key={patch.name} value={i}>
                {patch.name} · {patch.engine}
              </option>
            ))}
          </select>
        </div>
        <div className="row">
          <button
            className="chip"
            onClick={() => {
              m.replacePatch(s.saved[kind][index])
              notify('Recalled slot ' + (index + 1))
            }}
          >
            <RotateCcw />
            Recall
          </button>
          <button
            className="chip"
            onClick={() => {
              m.savePatch()
              notify('Saved to ' + kind + ' slot ' + (index + 1))
            }}
          >
            <Save />
            Save slot
          </button>
        </div>
      </div>
      <FactoryLibrary />
      <div className="slot-bank">
        {s.bank[kind].map((sound, i) => (
          <button
            key={i}
            className={index === i ? 'live' : ''}
            title={sound.name}
            onClick={() => {
              pickTab(0)
              m.chooseSound(i)
            }}
          >
            {i + 1}
            <span>{sound.name}</span>
          </button>
        ))}
      </div>
      <div className="between wrap">
        <div className="row wrap">
          {['Engine', 'Envelope', 'Effect', 'LFO'].map((name, i) => (
            <button
              key={name}
              className={'chip ' + (active && tab === i ? 'on' : '')}
              onClick={() => pickTab(i)}
            >
              T{i + 1} · {name}
            </button>
          ))}
        </div>
        <ShiftControl />
      </div>
      {active ? (
        <>
          {tab === 0 && (
            <div className="row wrap">
              <label className="row small">
                Engine
                <select value={p.engine} onChange={(e) => m.chooseEngine(e.target.value as Engine)}>
                  {(drum ? drumEngines : engines).map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
              </label>
              {(drum || p.engine === 'Sampler') && (
                <button className="chip" onClick={() => jumpTo('sample')}>
                  Load sample
                  <ArrowRight />
                </button>
              )}
            </div>
          )}
          {active && tab === 0 && p.engine === 'D-Box' && (
            <p className="small">
              Editing {label(m.current, 'drum')}. Each key has its own pair of oscillators. Hold Shift for
              the second oscillator and filter.
            </p>
          )}
          {tab === 1 && !drum && (
            <label className="row small">
              Playing style
              <select
                value={p.play}
                onChange={(e) => {
                  p.play = e.target.value as typeof p.play
                  m.syncSound()
                }}
              >
                {playModes.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
            </label>
          )}
          {tab === 2 && <FxControl />}
          {tab === 3 && (
            <div className="row wrap">
              <select aria-label="LFO" value={p.lfo} onChange={(e) => m.setLfo(e.target.value as Lfo)}>
                {lfos.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </select>
              <button
                className={'chip ' + (p.modOn ? 'on' : '')}
                aria-pressed={p.modOn}
                onClick={() => {
                  p.modOn = !p.modOn
                  m.syncSound()
                }}
              >
                <Power />
                LFO {p.modOn ? 'on' : 'off'}
              </button>
            </div>
          )}
          <Encoders />
          {tab === 3 && <ModulationControls />}
        </>
      ) : (
        <button className="chip" onClick={() => pickTab(0)}>
          Return to sound editing
        </button>
      )}
      <div className="between wrap">
        <Audition />
        <button
          className="text-link"
          onClick={() =>
            showRecipe(
              drum && tab === 1 ? 'drumEnvelope' : (['synth', 'envelope', 'effect', 'lfo'] as const)[tab],
            )
          }
        >
          <BookOpen />
          Show these controls
        </button>
      </div>
      <p className="small muted">
        {
          [
            engineTips[p.engine],
            drum
              ? 'Keep tapping a drum. Raise blue for a sharper start. Drop white to thin out the body just after the click. Orange changes the timing. Green changes the whole kit.'
              : p.play === 'Poly' && !m.shift
                ? 'Raise Attack and hold two notes. Raise Release to hear them linger. Shift shows playing style and glide.'
                : {
                    Poly: 'Hold C. Add G without lifting C. Both notes can sound together.',
                    Mono: 'Hold C, add G and let G go. Listen for a new attack at each change.',
                    Legato:
                      'Hold C, add G and let G go. Can you hear one continuous sound? Hold Shift and raise the green Glide control to stretch the slide.',
                    Unison:
                      'Several voices play the same pitch. Compare one bass note with Mono, then leave room for it in your beat.',
                  }[p.play],
            fxTips[p.effect],
            lfoTips[p.lfo],
          ][tab]
        }
      </p>
    </div>
  )
}
const guide: Record<SeqName, RecipeId> = {
  Endless: 'endless',
  Pattern: 'pattern',
  Finger: 'finger',
  Tombola: 'tombola',
  Sketch: 'sketch',
  Arpeggio: 'arpeggio',
}
export function SequenceLab() {
  const { label, shortLabel } = useNoteNames()
  const m = useMachine(),
    s = m.seq,
    bank = seqBank(s)
  const [note, setNote] = useState(m.kind === 'drum' ? 53 : 60)
  const [erase, confirm] = useState(false)
  const [write, setWrite] = useState(false)
  const [pg, setPg] = useState(0)
  const w = useUI((t) => t.workshop)
  const [cues, guideGrid] = useState(true)
  const example = w && !w.creating ? lessonById(w.id) : undefined
  const foundation = w?.id === 'p1-3' && !w.creating && s.name === 'Pattern' && m.kind === 'drum'
  const targets = note === 53 ? [0, 8] : note === 55 ? [4, 12] : []
  const close =
    foundation &&
    [0, 8].every((i) => bank[i]?.notes.includes(53)) &&
    [4, 12].every((i) => bank[i]?.notes.includes(55))
  const hasSteps = !['Arpeggio', 'Tombola'].includes(s.name)
  const active = m.page === 'seq' && s.on
  const showGrid = hasSteps && active && s.name !== 'Sketch'
  const isEndless = s.name === 'Endless'
  const run = m.running
  const page = Math.min(pg, Math.max(0, Math.ceil(bank.length / 16) - 1))
  useEffect(() => {
    setPg(0)
    setWrite(false)
    confirm(false)
  }, [s.name, m.kind])
  const choose = (name: SeqName) => {
    m.pickSeq(name)
    ui({ jamPhrase: undefined, jamHidden: false })
  }
  const put = (n: number) => {
    setNote(n)
    if (isEndless && write) {
      putStep(s, n)
      m.changed()
      setPg(Math.floor((Math.max(1, bank.length) - 1) / 16))
    }
    engine.play('s-edit', n, 0.74, undefined, 0.29)
  }
  const step = (i: number) => {
    const ev = bank[i]
    if (!ev) return
    if (ev.notes.includes(note)) {
      ev.notes = ev.notes.filter((n) => n !== note)
      if (ev.gates) delete ev.gates[note]
    } else {
      ev.notes.push(note)
      if (!run) engine.play('s-edit', note, 0.69, undefined, 0.23)
    }
    s.cursor = i
    if (s.name === 'Sketch') s.xy = [i, note]
    m.changed()
  }
  const toggle = () => {
    if (transport.options?.triggers) transport.stop()
    if (run) {
      m.endSeq()
      return
    }
    if (s.name === 'Tombola') {
      m.key(note, 'ball', true)
      m.key(note, 'ball', false)
      return
    }
    if (s.name === 'Arpeggio' && !m.keys.size) {
      for (const n of [60, 64, 67]) m.key(n, 'arp' + n, true)
      m.setHold(true)
      for (const n of [60, 64, 67]) m.key(n, 'arp' + n, false)
      return
    }
    if (!bank.some((k) => k.notes.length)) {
      notify('Add at least one step first.')
      return
    }
    m.setHold(true)
  }
  return (
    <div className="stack">
      <div className="between wrap">
        <div className="row wrap">
          {seqNames.map((type) => (
            <button
              key={type}
              className={'chip ' + (active && s.name === type ? 'on' : '')}
              onClick={() => choose(type)}
            >
              {type}
            </button>
          ))}
        </div>
        <ShiftControl />
      </div>
      <p className="small">{seqDescriptions[s.name]}</p>
      {active ? (
        <>
          <div className="between wrap">
            <div className="row wrap">
              <button className={'btn small ' + (run ? 'ink' : 'primary')} onClick={toggle}>
                {run ? (
                  <>
                    <Square />
                    Stop pattern
                  </>
                ) : (
                  <>
                    <Play />
                    {s.name === 'Arpeggio' ? 'Try C E G' : s.name === 'Tombola' ? 'Drop a ball' : 'Run'}
                  </>
                )}
              </button>
              {s.name === 'Finger' && (
                <label className="row small">
                  Pattern
                  <select
                    value={s.finger}
                    onChange={(e) => {
                      selectFinger(s, +e.target.value)
                      m.changed()
                    }}
                  >
                    {whites.map((key, i) => (
                      <option key={key} value={i}>
                        {i + 1} · {label(LOW + key, 'synth', true)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button className="text-link" onClick={() => showRecipe(guide[s.name])}>
                <BookOpen />
                Show me how
              </button>
            </div>
            <button
              className="chip"
              onClick={() => {
                m.endSeq()
                s.on = false
                m.mode(m.kind)
                m.changed()
              }}
            >
              <Power />
              Bypass
            </button>
          </div>
          {s.name === 'Finger' && <FingerStudy />}
          <Encoders />
          {s.name === 'Sketch' && <SketchPad />}
          {showGrid && (
            <>
              <div className="between wrap">
                <b>
                  {isEndless ? 'Sequence' : 'Step editor'} · {seqLength(s)}{' '}
                  {seqLength(s) === 1 ? 'step' : 'steps'}
                </b>
                <div className="row wrap">
                  {isEndless && (
                    <>
                      <button
                        className={'chip ' + (write ? 'on' : '')}
                        aria-pressed={write}
                        onClick={() => setWrite(!write)}
                      >
                        Append keys
                      </button>
                      <button
                        className="chip"
                        onClick={() => {
                          seqArrow(s, 1, true, false)
                          m.changed()
                          setPg(Math.floor((bank.length - 1) / 16))
                        }}
                      >
                        + Rest
                      </button>
                      <button
                        className="chip"
                        onClick={() => {
                          seqArrow(s, 1, true, true)
                          m.changed()
                        }}
                      >
                        Extend
                      </button>
                      <button
                        className="chip"
                        disabled={!bank.length}
                        onClick={() => {
                          seqArrow(s, -1, true, false)
                          m.changed()
                        }}
                      >
                        Back
                      </button>
                    </>
                  )}
                  {m.canRestoreSequence && (
                    <button className="chip" onClick={() => m.restoreSequence()}>
                      <RotateCcw />
                      Swap previous
                    </button>
                  )}
                  <button
                    className="icon"
                    aria-label="Clear sequence"
                    title="Clear sequence"
                    onClick={() => confirm(!erase)}
                  >
                    <Trash2 />
                  </button>
                </div>
              </div>
              {erase && (
                <div className="row wrap small">
                  Clear {s.name === 'Finger' ? 'this pattern' : s.name} memory?
                  <button
                    className="btn small danger"
                    onClick={() => {
                      m.clearSequence()
                      confirm(false)
                    }}
                  >
                    Clear
                  </button>
                  <button className="chip" onClick={() => confirm(false)}>
                    Cancel
                  </button>
                </div>
              )}
              <p className="micro">
                {isEndless && write
                  ? 'Tap notes to append them, or hold Shift on the instrument while playing.'
                  : isEndless && !bank.length
                    ? 'Turn on Append keys and choose a few notes, or use Shift and the keys on the OP-1.'
                    : 'Pick a sound below and tap a step to add or remove it. Stack sounds on one step to make a chord.'}
              </p>
              {example && example.phrase.kind === m.kind && (!foundation || cues) && (
                <StepExample lesson={example} sequence={s} />
              )}
              {foundation && (
                <div className="step-primer stack">
                  <div className="between wrap">
                    <div className="row wrap">
                      {[53, 55].map((n) => (
                        <button
                          key={n}
                          className={'chip' + (note === n ? ' on' : '')}
                          aria-pressed={note === n}
                          onClick={() => put(n)}
                        >
                          <DrumArt snare={n === 55} />
                          {n === 53 ? 'Kick' : 'Snare'}
                        </button>
                      ))}
                    </div>
                    <button className="text-link" onClick={() => guideGrid(!cues)}>
                      {cues ? 'Hide step hints' : 'Show step hints'}
                    </button>
                  </div>
                  <p className="small">
                    {close
                      ? 'The backbeat is in. Press Run, count four, then move one sound.'
                      : !cues
                        ? 'Program the beat from memory.'
                        : note === 53
                          ? 'Kick on 1 and 9. Select Snare when both are in.'
                          : note === 55
                            ? 'Snare on 5 and 13. Listen for the sharp hits between the kicks.'
                            : 'Pick Kick or Snare for the starting rhythm.'}
                  </p>
                </div>
              )}
              <div className="note-bank">
                {Array.from({ length: 24 }, (_, j) => (
                  <button
                    key={j}
                    title={label(j + LOW, m.kind, true)}
                    aria-label={shortLabel(j + LOW, m.kind) + ' · ' + label(j + LOW, m.kind, true)}
                    className={note === j + LOW ? 'lit' : ''}
                    onClick={() => put(j + LOW)}
                  >
                    {m.kind === 'synth' ? label(j + LOW, 'synth', true) : shortLabel(j + LOW, 'drum')}
                  </button>
                ))}
              </div>
              {bank.length > 0 && (
                <div className="slot-bank sequence-steps">
                  {bank.slice(page * 16, page * 16 + 16).map((k, j) => {
                    const i = j + page * 16
                    return (
                      <button
                        key={i}
                        disabled={i < s.start || i >= s.start + seqLength(s)}
                        title={
                          'Step ' + (i + 1) + ' ' + k.notes.map((n) => label(n, m.kind, true)).join(' + ')
                        }
                        aria-pressed={k.notes.includes(note)}
                        aria-label={
                          'Step ' +
                          (i + 1) +
                          ' · ' +
                          (k.notes.map((n) => label(n, m.kind)).join(' and ') || 'rest')
                        }
                        className={
                          (m.seqIndex === i || ((!run || m.detached) && s.cursor === i) ? 'current ' : '') +
                          (k.notes.length ? 'live ' : '') +
                          (foundation && cues && targets.includes(i) && !k.notes.includes(note)
                            ? 'suggested'
                            : '')
                        }
                        onClick={() => step(i)}
                      >
                        {i + 1}
                        {k.length > 1 ? ' ×' + k.length : ''}
                        <span>{k.notes.map((n) => shortLabel(n, m.kind)).join('+') || '·'}</span>
                      </button>
                    )
                  })}
                </div>
              )}
              {bank.length > 16 && (
                <div className="row">
                  {Array.from({ length: Math.ceil(bank.length / 16) }, (_, i) => (
                    <button className={'chip ' + (i === page ? 'on' : '')} key={i} onClick={() => setPg(i)}>
                      {i * 16 + 1}–{Math.min(bank.length, (i + 1) * 16)}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <button className="chip" onClick={() => choose(s.name)}>
          Open {s.name}
        </button>
      )}
    </div>
  )
}
function FingerStudy() {
  const m = useMachine(),
    t = useTransport()
  const [repeat, same] = useState(false)
  const triggers = t.options?.triggers
  const order = repeat ? [0, 0, 0, 0] : [0, 1, 0, 2]
  const current = triggers && t.beat >= 0 ? Math.floor(t.beat / 4) : -1
  const run = (listen: boolean) => {
    if (t.live) t.stop()
    stopSpeech()
    m.endSeq()
    ui({ jamPhrase: undefined, jamHidden: false, recipe: undefined })
    const { keys, sound } = fingerPerformance(m.seq, m.kind, order)
    t.start({
      mode: listen ? 'watch' : 'jam',
      phrase: listen ? sound : { ...sound, hits: [] },
      bpm: m.tempo,
      triggers: keys,
      count: listen ? 0 : 4,
      click: !listen,
    })
  }
  useEffect(
    () => () => {
      if (transport.options?.triggers) transport.stop()
    },
    [],
  )
  return (
    <section className="step-primer stack">
      <div className="between wrap">
        <h3>Four bars with Finger</h3>
        <button className="chip" disabled={!!triggers} aria-pressed={repeat} onClick={() => same(!repeat)}>
          {repeat ? 'Bring back variations' : 'Repeat pattern 1'}
        </button>
      </div>
      <p className="small">
        Hold a white key for one bar. Release just before the next one. The first three white keys launch
        patterns 1, 2 and 3. Change the last hit in 3 and listen for the difference.
      </p>
      <div role="group" className="row wrap" aria-label="Finger play mode">
        {directions(m.seq).map((mode, i) => (
          <button
            key={mode}
            className="chip"
            disabled={!!triggers}
            aria-pressed={m.seq.direction === i}
            onClick={() => {
              m.seq.direction = i
              m.changed()
            }}
          >
            {mode}
          </button>
        ))}
      </div>
      <p className="micro">
        Shift + orange selects the play mode. Hold Z and add X.{' '}
        {
          [
            'Both patterns sound together. Lift either key to leave one playing.',
            'The second waits. Lift Z and pattern 2 takes over.',
            'The second plays immediately. Lift X to hear pattern 1 return.',
          ][m.seq.direction]
        }
      </p>
      <div className="finger-bars">
        {order.map((bank, i) => (
          <button
            key={i}
            aria-label={'Bar ' + (i + 1) + ' · edit pattern ' + (bank + 1)}
            disabled={t.live}
            onClick={() => {
              selectFinger(m.seq, bank)
              m.seq.cursor = 0
              m.emit()
            }}
            className={i === current ? 'now' : ''}
          >
            <small>Bar {i + 1}</small>
            <b>{bank + 1}</b>
            <span>{shortcutKeys[whites[bank]]}</span>
          </button>
        ))}
      </div>
      <div className="row wrap">
        {triggers ? (
          <>
            <button className="chip on" onClick={() => t.stop()}>
              <Square />
              Stop exercise
            </button>
            <span className="small">
              {t.beat < 0
                ? 'Count in · ' + Math.ceil(-t.beat)
                : 'Pattern ' + (order[current] + 1) + ' · Beat ' + (Math.floor(t.beat % 4) + 1)}
            </span>
          </>
        ) : (
          <>
            <button className="chip" onClick={() => run(true)}>
              <Play />
              Hear four bars
            </button>
            <button className="chip" onClick={() => run(false)}>
              My turn
              <ArrowRight />
            </button>
          </>
        )}
      </div>
      <p className="micro">
        The example plays these virtual patterns locally. On hardware, choose Finger and use your own
        patterns. Then try a different order without the screen.
      </p>
    </section>
  )
}
