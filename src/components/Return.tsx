import { ReplayVersion } from '../lessons/ReplayVersion'
import { openPiece } from '../lib/pieceSession'
import { useEffect, useState } from 'react'
import { ArrowRight, ChartNoAxesCombined, Disc3, RotateCcw, X } from 'lucide-react'
import { getBook, newVisit, setBook, useBook, nextLesson, recallLesson } from '../lib/progress'
import { read } from '../lib/storage'
import { lessonById } from '../course/course'
import { arrangeLoop, navigate, study, ui, useUI } from '../lib/ui'
import { MediaPlayer, useSavedTake } from './Takes'
import { machine } from '../instrument/machine'
import { capture } from '../audio/record'

function lastVisit() {
  const b = getBook()
  const m = b.takes[0]?.performance ? b.takes[0] : (b.takes.find((t) => t.keeper) ?? b.takes[0])
  const id =
    m?.lesson && m.lesson !== 'jam' && m.lesson !== 'album' ? m.lesson : b.lastSession || b.lessonId
  const l = lessonById(id)
  const returnTo =
    b.history[l.id]?.finished && b.history[l.id]?.confidence !== 'again' ? nextLesson(l.id) : l
  const next = m?.arrangement || !m ? read('arrangementNext', '') || b.drafts[id] : b.drafts[id]
  return {
    m,
    l,
    next,
    returnTo,
    due: recallLesson(b),
    hasHistory: !!(
      b.lastSession ||
      m ||
      b.activity ||
      b.piece ||
      b.drafts[id] ||
      Object.keys(b.history).length
    ),
  }
}

export function ReturnCard() {
  const page = useUI((s) => s.page)
  const piece = useBook((s) => s.piece)
  const [last, refresh] = useState(lastVisit)
  const [visible, show] = useState(newVisit && last.hasHistory)
  const { m, next, l, returnTo, due } = last
  const { take, error } = useSavedTake(visible ? m : undefined)
  useEffect(() => {
    if (page !== 'practice' && page !== 'jam') show(false)
  }, [page])
  useEffect(() => {
    const stamp = () => setBook({ lastVisit: Date.now() })
    const onFocus = () => {
      if (document.visibilityState !== 'visible') return
      if (!capture.busy && Date.now() - getBook().lastVisit > 30 * 60_000) {
        const current = lastVisit()
        refresh(current)
        show(current.hasHistory)
        ui({ timer: false })
        setBook({ workTime: {} })
      }
      stamp()
    }
    stamp()
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && document.hasFocus()) stamp()
    }, 60000)
    document.addEventListener('visibilitychange', onFocus)
    window.addEventListener('focus', onFocus)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onFocus)
      window.removeEventListener('focus', onFocus)
    }
  }, [])
  useEffect(() => {
    if (!visible) return
    const unsubscribe = machine.listen((e) => {
      if (e.down) show(false)
    })
    return () => {
      unsubscribe()
    }
  }, [visible])
  if (!visible) return null
  const jam = (resume?: string) => {
    show(false)
    if (m) machine.setBpm(m.bpm)
    navigate('jam', { jam: 'beat', resume, jamIntent: resume ? next : undefined })
  }
  return (
    <aside className="page return-card card" aria-label="Pick up where you left off">
      <div className="stack">
        <div className="eyebrow">
          <Disc3 />
          {m?.keeper ? 'Last keeper' : m ? 'Last take' : 'On your music desk'}
        </div>
        <h2>{m?.name || l.title}</h2>
        <p>
          {next
            ? 'Next time, you wanted to try “' + next + '”'
            : m
              ? 'Hear it again. Pick one sound to keep and one thing to change.'
              : 'Warm up with a familiar phrase or start a new idea.'}
        </p>
        {take && <MediaPlayer take={take} />}
        {error && (
          <p role="alert" className="error-message">
            {error}
          </p>
        )}
      </div>
      <div className="stack">
        <div className="row wrap">
          {piece && (
            <button
              className="chip"
              onClick={() => {
                show(false)
                openPiece()
              }}
            >
              Continue {piece.name}
              <ArrowRight />
            </button>
          )}
          {m?.performance && <ReplayVersion take={m} done={() => show(false)} primary />}
          {m && !m.performance && (
            <button className="btn ink small" onClick={() => jam(m.id)}>
              Play over this take
              <ArrowRight />
            </button>
          )}
          {m && !m.performance && (
            <button
              className="chip"
              onClick={() => {
                show(false)
                arrangeLoop(1, m.id)
              }}
            >
              <ChartNoAxesCombined />
              Shape this loop
            </button>
          )}
        </div>
        <div className="row wrap">
          <button
            className="text-link"
            onClick={() => {
              show(false)
              study(returnTo)
            }}
          >
            {returnTo === l ? 'Start fresh' : 'Next lesson'} · {returnTo.title}
            <ArrowRight />
          </button>
          <button
            className="chip"
            onClick={() => {
              show(false)
              study(due ?? l, due ? 1 : undefined)
              if (due) ui({ recall: due.id, afterRecall: returnTo.id })
            }}
          >
            <RotateCcw />
            {due ? 'One-minute return' : 'Quick warm-up'}
          </button>
        </div>
        <div className="row wrap">
          <button className="mini-link" onClick={() => jam()}>
            Just jam
          </button>
          <button
            className="mini-link"
            onClick={() => {
              show(false)
              navigate('course')
            }}
          >
            Something new
          </button>
        </div>
      </div>
      <button className="icon" onClick={() => show(false)} aria-label="Dismiss last visit">
        <X />
      </button>
    </aside>
  )
}
