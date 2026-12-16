import { useState } from 'react'
import { Play, Square } from 'lucide-react'
import type { Lesson } from '../course/course'
import { machine } from '../instrument/machine'
import { seqBank, type SeqState } from '../instrument/sequencers'
import { useTransport } from '../lib/transport'
import { colorFor } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { stopSpeech } from '../lib/teacher'
import { useCapture } from '../audio/record'
import { ui } from '../lib/ui'

import { exampleSteps } from '../course/invention'
export function StepExample({ lesson, sequence }: { lesson: Lesson; sequence?: SeqState }) {
  const { label, shortLabel } = useNoteNames()
  const [hidden, hide] = useState(false)
  const t = useTransport(),
    c = useCapture()
  const pattern = exampleSteps(lesson)
  if (!pattern || (sequence && sequence.name.toLowerCase() !== lesson.recipe)) return null
  const { steps, division } = pattern,
    { phrase } = lesson
  const playing = t.mode === 'watch' && t.options?.triggers === phrase
  const toggle = () => {
    if (playing) {
      t.stop()
      return
    }
    stopSpeech()
    if (machine.running) machine.endSeq()
    ui({ recipe: undefined })
    t.start({ mode: 'watch', phrase, triggers: phrase, bpm: machine.tempo })
  }
  const cell = (i: number) =>
    steps[i].length ? steps[i].map((note) => label(note, phrase.kind, true)).join(' + ') : 'rest'
  const entered = sequence && lesson.id === 'p3-3' ? seqBank(sequence) : undefined
  const first = entered
    ? steps.findIndex(
        (v, i) =>
          v.length !== entered[i]?.notes.length ||
          v.some((n) => !entered[i].notes.includes(n)) ||
          entered[i].length !== 1,
      )
    : -1
  const target = entered
    ? first === -1
      ? entered.length > steps.length
        ? 'Your pattern has a longer ending. Run both and decide which you prefer.'
        : sequence?.rate !== 4
          ? 'The notes match. Turn blue to 1/8 to hear two steps per beat.'
          : 'Try the same line starting on D. What changed?'
      : first < entered.length
        ? 'Step ' + (first + 1) + ' differs. Listen before you decide to change it.'
        : 'Step ' +
          (first + 1) +
          ' · ' +
          (steps[first].length
            ? 'With Append keys on, tap ' + cell(first) + ' below.'
            : 'Press + Rest. Leave this half beat quiet.')
    : null
  return (
    <section className="step-example stack" aria-label="Listening example">
      <div className="between wrap">
        <div className="row wrap">
          <button className="chip" disabled={c.busy} onClick={toggle}>
            {playing ? (
              <>
                <Square />
                Stop target
              </>
            ) : (
              <>
                <Play />
                Hear the target
              </>
            )}
          </button>
          <span className="micro">
            {steps.length} steps · {division} per beat
          </span>
        </div>
        <button className="text-link" onClick={() => hide(!hidden)}>
          {hidden ? 'Show example' : 'Hide example'}
        </button>
      </div>
      {!hidden && (
        <>
          <div className={'step-example-grid ' + (steps.length === 16 ? 'sixteen' : 'eight')}>
            {steps.map((notes, i) => (
              <div
                key={i}
                className={
                  (playing && Math.floor(t.beat * division) === i ? 'now ' : '') +
                  (!playing && entered && first === i ? 'next-cell' : '')
                }
                style={
                  notes.length ? { backgroundColor: colorFor(notes[0], phrase.kind) + '35' } : undefined
                }
                aria-label={'Step ' + (i + 1) + ' · ' + cell(i)}
                title={cell(i)}
              >
                <small>{i + 1}</small>
                <b>{notes.length ? notes.map((n) => shortLabel(n, phrase.kind)).join('+') : '–'}</b>
              </div>
            ))}
          </div>
          <p className="micro">
            {target ??
              (phrase.kind === 'drum'
                ? 'K is kick, S is snare. Leave a dash empty. Listen, then tap the beat back.'
                : 'Hum the line. Leave a dash silent, then enter each step from left to right.')}
          </p>
        </>
      )}
    </section>
  )
}
