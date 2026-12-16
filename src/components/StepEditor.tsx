import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Undo2 } from 'lucide-react'
import {
  draftPattern,
  changeStep,
  savePattern,
  updateBank,
  type PatternDraft,
} from '../instrument/exampleDraft'
import { fitOctave, registerName } from '../instrument/register'
import { fingerPosition } from '../instrument/fingerScreen'
import { fingerLayers, emptyStep } from '../instrument/sequencers'
import { screenMovie, type Movie, type ScreenSpec } from '../instrument/movie'
import { LOW, clamp, shortcutKeys, type Voice } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { DrumIcon } from './Icons'
import './step-editor.css'

export function RangeSelect({
  name,
  low = 1,
  high,
  value,
  change,
  suffix = '',
}: {
  name: string
  low?: number
  high: number
  value: number
  change: (n: number) => void
  suffix?: string
}) {
  return (
    <label>
      {name}
      <select aria-label={name} value={value} onChange={(e) => change(+e.target.value)}>
        {Array.from({ length: high - low + 1 }, (_, i) => (
          <option key={i} value={i + low}>
            {i + low}
            {suffix}
          </option>
        ))}
      </select>
    </label>
  )
}

export function NotePad({
  kind,
  notes,
  toggle,
  disabled = false,
  shortcuts = false,
  register = 0,
}: {
  kind: Voice
  notes: number[]
  toggle: (n: number) => void
  disabled?: boolean
  shortcuts?: boolean
  register?: number
}) {
  const { label } = useNoteNames()
  const low = LOW + 12 * register
  const [octave, setOctave] = useState(() =>
    notes.some((n) => n >= low + 12) && !notes.some((n) => n < low + 12) ? 1 : 0,
  )
  const drum = kind === 'drum'
  return (
    <>
      <div className="example-pad" role="group" aria-label={drum ? 'Choose drums' : 'Choose notes'}>
        {Array.from({ length: 12 }, (_, i) => {
          const note = low + i + octave * 12
          const name = label(note, kind, true)
          const down = notes.includes(note)
          return (
            <button
              key={note}
              onClick={() => toggle(note)}
              title={name}
              aria-label={name}
              disabled={disabled && !down}
              data-black={(!drum && name.includes('♯')) || undefined}
              aria-pressed={down}
            >
              {drum && !shortcuts && <DrumIcon note={note} />}
              {shortcuts && <kbd>{shortcutKeys[note - low]}</kbd>}
              <span>{drum ? name.replace('Closed hat', 'Hat').replace('Tambourine', 'Tamb.') : name}</span>
            </button>
          )
        })}
      </div>
      <div className="row wrap" role="group" aria-label="Key range">
        {[0, 1].map((i) => (
          <button className="chip" key={i} aria-pressed={i === octave} onClick={() => setOctave(i)}>
            {drum
              ? i === 0
                ? 'Kit 1–12'
                : 'Kit 13–24'
              : label(low + i * 12, kind, true) + ' – ' + label(low + i * 12 + 11, kind, true)}
            {notes.some((n) => Math.floor((n - low) / 12) === i) && i !== octave ? ' •' : ''}
          </button>
        ))}
      </div>
    </>
  )
}

type EditorProps = {
  spec: ScreenSpec
  cancel: () => void
  apply: (v: ScreenSpec) => void
  player: (movie: Movie, head: { fraction: number; playing: boolean; speed: number }) => ReactNode
}
export function StepEditor({ spec, cancel, apply, player }: EditorProps) {
  const { label } = useNoteNames()
  const [draft, setDraft] = useState(() => draftPattern(spec))
  const [undo, remember] = useState<PatternDraft[]>([])
  const commit = (next: PatternDraft) => {
    if (next === draft) return
    remember((prev) => [...prev.slice(-23), draft])
    setDraft(next)
  }
  const [head] = useState(() => ({
    fraction: 0,
    playing: !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    speed: 1,
  }))
  const result = useMemo(() => savePattern(draft), [draft])
  const [which, setBank] = useState((spec.solo ?? 1) - 1)
  const [solo, isolate] = useState(!!spec.solo)
  const movie = useMemo(
    () => screenMovie({ ...result, enter: false, solo: solo ? which + 1 : undefined }),
    [result, solo, which],
  )
  const bank = draft.banks[which]
  const end = bank.start + bank.size
  const [selected, select] = useState(bank.start)
  const index = clamp(selected, bank.start, end - 1)
  const step = bank.steps[index]
  const grid = useRef<HTMLDivElement>(null)
  const finger = spec.screen === 'Finger'
  const endless = spec.screen === 'Endless'
  const busy = bank.steps.reduce((n, s) => n + s.notes.length, 0) >= draft.limit
  const page = Math.floor(index / 16) * 16
  const { kind } = draft
  const [register, setRegister] = useState(spec.octave ?? 0)
  const names = (notes: number[]) =>
    notes.length ? notes.map((n) => label(n, kind, true)).join(' + ') : 'Rest'
  const adjust = (change: Partial<typeof bank>) => commit(updateBank(draft, which, change))
  useEffect(() => {
    let frame = 0,
      previous: Element | null = null
    const sync = () => {
      frame = requestAnimationFrame(sync)
      if (document.hidden || !grid.current) return
      const m = movie.sample(head.fraction * movie.duration).state
      let active = m.seqIndex
      if (finger) {
        active = fingerLayers(m.seq, m.fingerTriggers ?? []).playing.includes(which)
          ? fingerPosition(m.seq, which, m.fingerTick ?? 0).step
          : -1
      }
      const next = grid.current.querySelector('[data-slot="' + active + '"]')
      if (previous === next) return
      previous?.removeAttribute('aria-current')
      next?.setAttribute('aria-current', 'step')
      previous = next
    }
    sync()
    return () => {
      cancelAnimationFrame(frame)
      previous?.removeAttribute('aria-current')
    }
  }, [head, movie, page, which, finger])
  return (
    <>
      <div className="example-edit">
        <div>
          {player(movie, head)}
          <p className="setting-hint">
            Press the speaker to hear your changes. This is a separate copy. Only the selected range of
            steps goes into the example.
          </p>
          <div className="row wrap example-tempo">
            <label>
              Tempo
              <input
                type="range"
                min="35"
                max="260"
                step="1"
                value={draft.bpm}
                onChange={(e) => setDraft({ ...draft, bpm: +e.target.value })}
              />
              <output>{draft.bpm} BPM</output>
            </label>
          </div>
        </div>
        <div>
          {finger && (
            <div className="row wrap" role="group" aria-label="Choose a Finger pattern">
              {[0, 1].map((i) => (
                <button
                  className="chip"
                  key={i}
                  aria-pressed={which === i}
                  onClick={() => {
                    setBank(i)
                    select(0)
                  }}
                >
                  White key {i + 1}
                </button>
              ))}
              <button className="chip" aria-pressed={solo} onClick={() => isolate(!solo)}>
                Solo this key
              </button>
            </div>
          )}
          <div className="row wrap display-options">
            {spec.screen === 'Pattern' && (
              <RangeSelect
                name="Start"
                high={16}
                value={bank.start + 1}
                change={(n) => {
                  adjust({ start: n - 1 })
                  select(n - 1)
                }}
              />
            )}
            <RangeSelect
              name="Steps"
              high={bank.steps.length - bank.start}
              value={bank.size}
              change={(size) => adjust({ size })}
            />
            <RangeSelect
              name="Swing"
              low={50}
              high={75}
              suffix="%"
              value={bank.swing}
              change={(swing) => adjust({ swing })}
            />
            {end > 16 && (
              <div className="row">
                <button
                  aria-label="Previous 16 steps"
                  className="chip"
                  disabled={page === 0}
                  onClick={() => select(page - 16)}
                >
                  <ChevronLeft />
                </button>
                <span>
                  {page + 1}–{Math.min(end, page + 16)}
                </span>
                <button
                  aria-label="Next 16 steps"
                  className="chip"
                  disabled={page + 16 >= end}
                  onClick={() => select(page + 16)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
          <div className="example-grid" ref={grid} role="group" aria-label="Select a step">
            {bank.steps.slice(page, page + 16).map((s, i) => {
              const key = page + i,
                disabled = key < bank.start || key >= end
              const title =
                'Step ' +
                (key + 1) +
                ' · ' +
                (disabled ? 'Outside the loop' : names(s.notes)) +
                (s.length > 1 ? ' · ' + s.length + ' steps' : '')
              return (
                <button
                  title={title}
                  key={key}
                  data-slot={disabled ? undefined : key}
                  aria-label={title}
                  aria-pressed={index === key}
                  disabled={disabled}
                  onClick={() => select(key)}
                >
                  <small>{key + 1}</small>
                  <strong>
                    {!disabled && s.notes.length ? (
                      <>
                        {kind === 'drum' ? <DrumIcon note={s.notes[0]} /> : label(s.notes[0], kind, true)}
                        {s.notes.length > 1 && <sup>+{s.notes.length - 1}</sup>}
                        {s.length > 1 && <sub>×{s.length}</sub>}
                      </>
                    ) : (
                      '–'
                    )}
                  </strong>
                </button>
              )
            })}
          </div>
          <div className="between wrap example-selected">
            <strong>
              Step {index + 1} · {names(step.notes)}
            </strong>
            <button
              className="chip"
              onClick={() => commit(changeStep(draft, which, index, emptyStep))}
              disabled={!step.notes.length}
            >
              Rest
            </button>
          </div>
          <p className="setting-hint">
            {busy
              ? 'Pattern full. Remove a note before adding more.'
              : kind === 'drum'
                ? 'Tap a sound to add or remove it. Stack two for a layered hit.'
                : 'Tap several notes for a chord. Tap a note again to remove it.'}
          </p>
          {kind === 'synth' && (
            <div className="row wrap example-register" role="group" aria-label="Octave for new notes">
              <button
                className="chip"
                aria-label="Show lower notes"
                disabled={register <= -4}
                onClick={() => setRegister(register - 1)}
              >
                <ChevronLeft />
              </button>
              <span>{registerName(register)}</span>
              <button
                className="chip"
                aria-label="Show higher notes"
                disabled={register >= 4}
                onClick={() => setRegister(register + 1)}
              >
                <ChevronRight />
              </button>
              {step.notes.some((n) => n < LOW + 12 * register || n > LOW + 23 + 12 * register) && (
                <button
                  className="chip"
                  onClick={() =>
                    setRegister(
                      fitOctave(step.notes, register) ??
                        fitOctave(
                          [
                            step.notes.find(
                              (n) => n < LOW + 12 * register || n > LOW + 23 + 12 * register,
                            )!,
                          ],
                          register,
                        ) ??
                        0,
                    )
                  }
                >
                  Find my notes
                </button>
              )}
            </div>
          )}
          {kind === 'synth' && fitOctave(step.notes) === undefined && (
            <p className="setting-hint">
              This chord spans more than the keyboard. Split it across steps to practice it.
            </p>
          )}
          <NotePad
            register={kind === 'synth' ? register : 0}
            kind={kind}
            notes={step.notes}
            disabled={busy}
            toggle={(note) =>
              commit(
                changeStep(draft, which, index, (s) => ({
                  ...s,
                  notes: s.notes.includes(note) ? s.notes.filter((n) => n !== note) : [...s.notes, note],
                })),
              )
            }
          />
          {endless && step.notes.length > 0 && (
            <div className="display-options">
              <RangeSelect
                name="Hold for"
                value={step.length}
                high={64}
                change={(length) => commit(changeStep(draft, which, index, (s) => ({ ...s, length })))}
              />
              <p className="setting-hint">
                {step.length === 1
                  ? 'One division.'
                  : 'While holding Shift and the notes, tap → ' +
                    (step.length - 1) +
                    ' time' +
                    (step.length === 2 ? '' : 's') +
                    '.'}
              </p>
            </div>
          )}
        </div>
      </div>
      <footer className="between wrap">
        <div className="row wrap">
          <button
            className="chip"
            disabled={!undo.length}
            onClick={() => {
              setDraft(undo.at(-1)!)
              remember(undo.slice(0, -1))
            }}
          >
            <Undo2 /> Undo
          </button>
          <button className="chip" onClick={() => adjust({ steps: bank.steps.map(emptyStep) })}>
            Clear {finger ? 'key ' + (which + 1) : 'pattern'}
          </button>
        </div>
        <div className="row wrap">
          <button className="chip" onClick={cancel}>
            Cancel
          </button>
          <button className="btn small primary" onClick={() => apply(result)}>
            Use these steps
          </button>
        </div>
      </footer>
    </>
  )
}
