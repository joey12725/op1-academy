import { useMemo } from 'react'
import { Play } from 'lucide-react'
import { practiceLesson, useShelf } from './shelf'
import { openWorkshop } from './launch'
import { type PersonalStudy } from './types'
import { getBook, type TakeMeta } from '../lib/progress'
import { stopEverything, study, ui, useUI } from '../lib/ui'
import { machine } from '../instrument/machine'
import { songRun, playableEdition } from './songRun'
import { recoverControls } from './runBand'

export function useSongRun(s?: PersonalStudy) {
  const library = useShelf((v) => v.studies)
  return useMemo(() => {
    if (!s?.source.join || s.archived) return
    const run = songRun(s, library)
    return run && (run.sections.length > 2 || run.target.beats > s.target.beats) ? run : undefined
  }, [s, library])
}

export function openPerformance(s: PersonalStudy, saved?: ReturnType<typeof recoverControls>) {
  stopEverything()
  openWorkshop()
  const view = useUI.getState()
  const previous = view.performance?.lesson === s.id ? view.performance : undefined
  const sameVisit =
    view.page === 'practice' && (getBook().lessonId === s.id || previous?.drill === getBook().lessonId)
  if (!sameVisit || getBook().lessonId !== s.id || getBook().stage !== 2 || view.recall)
    study(practiceLesson(s), 2, sameVisit)
  ui({
    performance: {
      lesson: s.id,
      controls: saved ?? previous?.controls,
      // A return card can reopen a take over a still-mounted rehearsal.
      restore: (previous?.restore ?? 0) + (saved ? 1 : 0),
    },
    custom: undefined,
    recipe: undefined,
    trade: undefined,
  })
}

export function VersionButton({
  record: s,
  disabled = false,
}: {
  record: PersonalStudy
  disabled?: boolean
}) {
  const run = useSongRun(s)
  if (!run) return null
  return (
    <button
      type="button"
      className="chip version-button"
      disabled={disabled}
      onClick={() => openPerformance(s)}
    >
      <Play /> Play your version so far · {Math.round(run.target.beats / run.bar)} bars
    </button>
  )
}

export function ReplayVersion({
  take,
  done,
  primary,
}: {
  take: TakeMeta
  done?: () => void
  primary?: boolean
}) {
  const record = useShelf((state) =>
    take.performance ? playableEdition(take.lesson, state.studies) : undefined,
  )
  const run = useSongRun(record)
  const controls = useMemo(
    () => run && take.performance && recoverControls(run, take.performance),
    [run, take.performance],
  )
  if (!record || !controls) return null
  return (
    <button
      type="button"
      className={primary ? 'btn ink small' : 'chip'}
      onClick={() => {
        done?.()
        openPerformance(record, controls)
        machine.setBpm(take.bpm)
      }}
    >
      <Play />
      Play this version again
    </button>
  )
}
