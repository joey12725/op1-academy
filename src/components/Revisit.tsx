import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, Clock3, Ear, Lightbulb, Play, Square } from 'lucide-react'
import { lessonById, type Lesson } from '../course/course'
import { recallsPhrase, revisit } from '../course/revisit'
import { missions, toolFor } from '../course/studio'
import { Instrument } from '../instrument/Instrument'
import { machine } from '../instrument/machine'
import { logAttempt, progress, useBook } from '../lib/progress'
import { feedback, type Score } from '../lib/scoring'
import { stopSpeech, tutor } from '../lib/teacher'
import { transport, useTransport } from '../lib/transport'
import { arrangeLoop, panel, study, useUI } from '../lib/ui'
import { openLessonTool } from '../studio/state'
import { Lane, TimingReport } from './Lane'
import { Tempo } from './Controls'

import { Reuse } from '../lessons/Reuse'
import { pulseGrid } from '../lib/meter'
import { studyTempo, needsEarCheck } from '../lessons/types'
import { schoolPatch } from '../lessons/passage'
export function Revisit({ lesson: l }: { lesson: Lesson }) {
  const after = useUI((s) => s.afterRecall)
  const next = lessonById(after ?? l.id)
  const t = useTransport()
  const grid = pulseGrid(l.phrase.meter)
  const [byEar] = useState(() =>
    l.personal
      ? !['Arrangement', 'Sound'].includes(l.personal.role) &&
        (!needsEarCheck(l.personal) || !!l.personal.matchedAt)
      : recallsPhrase(l, useBook.getState().history[l.id]),
  )
  const [earDone, move] = useState(!byEar)
  const [peeked, peek] = useState(false)
  const [note, write] = useState('')
  const [clock, time] = useState(60)
  const [result, score] = useState<Score>()
  const [hands, setHands] = useState(false)
  const [mark, marked] = useState<string>()
  const first = useRef(true)
  const lab = toolFor(l)
  const mission = missions[l.id]
  const task = revisit(l)
  const last = useBook((s) => s.history[l.id]?.revisit)
  useEffect(() => {
    if (l.personal) {
      machine.prepareStudy(
        l.id + '-' + l.personal.savedAt,
        l.phrase.kind,
        schoolPatch(l.personal.target),
        true,
      )
      machine.setBpm(studyTempo(l.personal))
    } else if (byEar) machine.practiceMode(l.phrase.kind, true)
    const tick = setInterval(() => {
      if (!document.hidden) time((v) => Math.max(0, v - 1))
    }, 1000)
    return () => {
      clearInterval(tick)
      transport.stop()
      machine.leavePractice()
    }
  }, [l, byEar])
  const play = (hint: boolean) => {
    stopSpeech()
    score(undefined)
    marked(undefined)
    if (hint) peek(true)
    const cold = first.current && !peeked && !hint
    first.current = false
    transport.start({
      mode: hint ? 'watch' : 'play',
      phrase: l.phrase,
      bpm: machine.tempo,
      click: true,
      count: hint ? 0 : grid.bar,
      onEnd: (result) => {
        if (!result || hint) return
        const hidden = !peeked
        const remembered = logAttempt(l.id, result, hidden, true, cold)
        tutor({ result, lastLesson: l.id })
        if (remembered) marked('Remembered phrase')
        score(result)
      },
    })
  }
  const goOn = () => {
    transport.stop()
    move(true)
  }
  const save = (again: boolean) => {
    progress(l.id, {
      revisit: { at: Date.now(), note: note.trim().slice(0, 250), again, reminder: peeked },
    })
    study(next)
  }
  const useLab = () => {
    if (mission !== undefined) {
      arrangeLoop(mission, undefined, l.id)
      return
    }
    openLessonTool(l)
  }
  return (
    <main className="page quick-return stack">
      <div className="between wrap">
        <div className="eyebrow">
          <Clock3 />
          One-minute return
        </div>
        <span className="mono micro">{clock ? clock + ' s' : 'Take your time'}</span>
      </div>
      <div className="between wrap">
        <h1>{l.title}</h1>
        <Tempo />
      </div>
      <div className="card stack return-prompt">
        <div className="eyebrow">{earDone ? 'Use it in something new' : 'From memory'}</div>
        <h2>
          {earDone
            ? task
            : 'Can you still play the ' + (l.phrase.kind === 'drum' ? 'beat' : 'phrase') + ' you learned?'}
        </h2>
        <p>
          {earDone
            ? 'Try this on your OP-1 or the keys below. Decide what you want to keep.'
            : 'I’ll count ' +
              grid.count +
              ' pulses. Play the phrase without key lights. A reminder is always available.'}
        </p>
        {earDone && last?.note && <p className="micro">Your last note · {last.note}</p>}
        {peeked && earDone && <p className="aside-note">{l.tryIt}</p>}
      </div>
      <section className="practice-board">
        <Instrument
          hands={hands}
          onHands={setHands}
          onHelp={() => panel('controls')}
          guide={
            !earDone && peeked
              ? { phrase: l.phrase, original: l.phrase, playing: t.live, beat: t.beat }
              : { hide: true }
          }
        />
        <div className="return-controls stack">
          {!earDone ? (
            <>
              <Lane phrase={l.phrase} hidden={!peeked} score={result} offset={0} />
              <div className="row wrap">
                <button className="btn small primary" onClick={() => (t.live ? t.stop() : play(false))}>
                  {t.live ? (
                    <>
                      <Square />
                      Stop
                    </>
                  ) : (
                    <>
                      <Play />
                      {result ? 'Play again' : 'Count me in'}
                    </>
                  )}
                </button>
                <button disabled={t.live} className="chip" onClick={() => play(true)}>
                  <Ear />
                  Hear a reminder
                </button>
                <button className="text-link" onClick={goOn}>
                  Use it in a new idea
                  <ArrowRight />
                </button>
              </div>
              {result && (
                <div className="stack">
                  <p role="status">
                    {mark
                      ? 'You remembered that phrase without cues. Try it on a different sound.'
                      : feedback(result, l.phrase, 0, !peeked).text}
                  </p>
                  <TimingReport score={result} />
                </div>
              )}
            </>
          ) : l.personal ? (
            <>
              <Reuse record={l.personal} next={next} peeked={peeked} />
              {!peeked && (
                <button className="text-link" onClick={() => peek(true)}>
                  Give me a hint
                </button>
              )}
            </>
          ) : (
            <>
              <div className="row wrap">
                {!peeked && (
                  <button className="chip" onClick={() => peek(true)}>
                    <Lightbulb />
                    Give me a hint
                  </button>
                )}
                <button className="text-link" onClick={useLab}>
                  Continue in {mission !== undefined ? 'Arrange' : lab.label}
                  <ArrowRight />
                </button>
              </div>
              <label className="field">
                What changed? (optional)
                <input
                  value={note}
                  maxLength={250}
                  placeholder="The gap made me notice the bass."
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <div className="row wrap">
                <button className="btn small ink" onClick={() => save(false)}>
                  <Check />I tried it
                </button>
                <button className="chip" onClick={() => save(true)}>
                  Revisit this again
                </button>
              </div>
              <p className="micro">
                This records your reflection. Timing is only measured in a play-along.
              </p>
            </>
          )}
        </div>
      </section>
      <div className="between wrap">
        <button className="chip" onClick={() => study(l, 1)}>
          Review the lesson
        </button>
        <button className="text-link" onClick={() => study(next)}>
          Skip to {next.title}
          <ArrowRight />
        </button>
      </div>
    </main>
  )
}
