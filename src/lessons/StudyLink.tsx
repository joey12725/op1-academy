import { useState } from 'react'
import { Headphones, ListMusic, SlidersHorizontal } from 'lucide-react'
import { machine, useMachine, useMidi } from '../instrument/machine'
import { midi } from '../lib/midi'
import { useBook } from '../lib/progress'
import { useCapture } from '../audio/record'
import { useTransport } from '../lib/transport'
import { myLessons, newStudy, reviewStudy } from './launch'
import { useShelf } from './shelf'
import { evidence, studyTempo, needsEarCheck, type PersonalStudy } from './types'
import { useNoteNames } from '../instrument/noteNames'
import { positionText, schoolPatch } from './passage'
import { PresetGuide } from './PresetGuide'
import { Panel } from './Panel'
import './lessons.css'

export function ShelfLink() {
  const count = useShelf((s) => s.studies.filter((v) => !v.archived).length)
  const id = useBook((s) => s.lessonId)
  return (
    <div className="row wrap personal-library">
      <button className="chip" onClick={myLessons}>
        <ListMusic />
        My lessons{count > 0 ? ' · ' + count : ''}
      </button>
      <button className="chip" onClick={() => newStudy()}>
        <SlidersHorizontal />
        Create a lesson
      </button>
      <span className="small">
        {id.startsWith('my-')
          ? 'Your personal lessons are saved separately.'
          : 'From an idea, a song or a video'}
      </span>
    </div>
  )
}
export function StudyLink({ record: s, stage }: { record: PersonalStudy; stage: number }) {
  const t = s.target,
    p = schoolPatch(t)
  const [open, reveal] = useState(false)
  const [middle, setMiddle] = useState(midi.middleKeys)

  const { noteName } = useNoteNames()
  const m = useMachine()
  const shown = m.isLessonSound && m.patch.source ? m.patch : p
  const speed = studyTempo(s)
  const live = useTransport().live
  const busy = useCapture().busy
  useMidi()
  const ear = needsEarCheck(s) && !s.matchedAt
  return (
    <div className="personal-study">
      <div className="between wrap">
        <span>
          <b>{shown.name}</b> · {shown.engine} · {t.meter ? t.meter + ' · ' : ''}
          {evidence(s)}
        </span>
        <div className="row wrap">
          <button className="mini-link" onClick={() => reveal(!open)} aria-expanded={open}>
            {open ? 'Hide screen' : 'See the OP-1 steps'}
          </button>
          <button className="mini-link" disabled={busy} onClick={() => reviewStudy(s.id)}>
            <Headphones />
            Listen &amp; edit
          </button>
        </div>
      </div>
      {stage < 2 && <p>{positionText(t, noteName)}</p>}
      {!open && t.factory && !p.factoryName && (
        <p className="small">
          Using {p.name} in place of {t.factory.name}. Load the original sounds again in Settings →
          Practice.
        </p>
      )}
      {stage < 3 && (
        <div className="row wrap">
          {speed !== t.bpm && (
            <>
              <button
                type="button"
                className="mini-link"
                aria-pressed={m.tempo === speed}
                disabled={live || busy}
                onClick={() => m.setBpm(speed)}
              >
                Practice speed · {speed}
              </button>
              <button
                type="button"
                className="mini-link"
                aria-pressed={m.tempo === t.bpm}
                disabled={live || busy}
                onClick={() => m.setBpm(t.bpm)}
              >
                Song speed · {t.bpm}
              </button>
            </>
          )}
          <button
            type="button"
            className="mini-link"
            disabled={live || busy}
            onClick={() => {
              window.dispatchEvent(new Event('stop-players'))
              machine.prepareStudy(s.id + '-' + s.savedAt, t.kind, p, true)
            }}
          >
            Reset sound
          </button>
        </div>
      )}
      {!!t.octave && midi.input && (
        <label className="my-check">
          <input
            type="checkbox"
            checked={middle}
            disabled={live || busy}
            onChange={(e) => {
              midi.middleKeys = e.target.checked
              setMiddle(midi.middleKeys)
            }}
          />
          My MIDI keys are at the middle octave
        </label>
      )}
      {ear && stage < 2 && (
        <div className="between wrap">
          <span>
            Play freely while you check this adaptation. Timing feedback starts when it sounds close.
          </span>
          <button className="chip" disabled={live || busy} onClick={() => reviewStudy(s.id)}>
            Check by ear
          </button>
        </div>
      )}
      {open && (
        <>
          <PresetGuide value={t} />
          <p>{s.outline.patchWhy}</p>
          <p>{s.outline.identity}</p>
          <Panel study={s} />
        </>
      )}
    </div>
  )
}
