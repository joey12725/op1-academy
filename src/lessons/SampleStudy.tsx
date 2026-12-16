import { useEffect, useState } from 'react'
import { ArrowRight, BookOpen, Play, Scissors, Square } from 'lucide-react'
import { machine } from '../instrument/machine'
import { chooseLesson, getBook } from '../lib/progress'
import { goStage, navigate, notify, showRecipe, stopEverything } from '../lib/ui'
import { useCapture } from '../audio/record'
import { openWorkshop } from './launch'
import { practiceLesson, referenceFor } from './shelf'
import { studyTempo, type PersonalStudy } from './types'
import { useListen } from './listen'

function sampleLesson(s: PersonalStudy, clip?: Blob) {
  stopEverything()
  openWorkshop()
  const l = practiceLesson(s)
  if (getBook().lessonId !== l.id) {
    chooseLesson(l, 1)
    machine.setBpm(studyTempo(s))
  }
  navigate('jam', {
    jam: 'sample',
    timer: true,
    resume: undefined,
    jamIntent: undefined,
    workshop: { id: l.id, variant: 0, creating: false },
    diskSample: clip ? { name: s.source.title || l.title, blob: clip, kind: s.target.kind } : undefined,
  })
  machine.mode(s.target.kind, true)
}

export function SampleLink({
  record,
  clip,
  blocked = false,
}: {
  record: PersonalStudy
  clip: Blob
  blocked?: boolean
}) {
  const busy = useCapture().busy
  return (
    <button
      className="chip"
      type="button"
      disabled={blocked || busy}
      onClick={() => sampleLesson(record, clip)}
    >
      <Scissors /> Use excerpt in Sampler
    </button>
  )
}

export function SampleStudy({ record: s, notes }: { record: PersonalStudy; notes: () => void }) {
  const [clip, set] = useState<Blob>()
  const player = useListen()
  const busy = useCapture().busy
  const drum = s.target.kind === 'drum'
  useEffect(() => {
    let current = true
    void referenceFor(s)
      .then((value) => {
        if (current) set(value)
      })
      .catch(() => {
        if (current) notify('The reference could not open. You can still use a new sound.')
      })
    return () => {
      current = false
    }
  }, [s])
  const playing = player.playing === 'excerpt'
  return (
    <section className="card stack section-brief practical">
      <div className="eyebrow">Try it · {drum ? 'Drum sampler' : 'Synth sampler'}</div>
      <h2>{s.outline.skill}</h2>
      <p>{s.outline.tryIt}</p>
      <p className="small">
        {drum
          ? 'Listen for a thump, a tick and a bit of noise. Cut each one onto its own key. Leave the same gap between them even when you swap sounds.'
          : 'Choose one clear sound. Trim away the wait before it starts. Middle C plays it at its recorded pitch. Try the same rhythm on a lower key.'}
      </p>
      <div className="row wrap">
        {clip && (
          <>
            <button className="chip" disabled={busy} onClick={() => player.play('excerpt', clip)}>
              {playing ? <Square /> : <Play />} {playing ? 'Stop' : 'Hear excerpt'}
            </button>
            <SampleLink record={s} clip={clip} />
          </>
        )}
        <button className={clip ? 'chip' : 'btn primary'} disabled={busy} onClick={() => sampleLesson(s)}>
          {clip ? 'Use another sound' : 'Open Sampler'} <ArrowRight />
        </button>
        <button className="chip" onClick={() => showRecipe(s.outline.recipe)}>
          <BookOpen /> On my OP-1
        </button>
      </div>
      <p className="micro">
        Choose a spare {drum ? 'Drum' : 'Synth'} slot in the sampler. After trimming, choose “Use this sound
        in my take”.
      </p>
      <div className="between wrap">
        <button className="text-link" onClick={notes}>
          Practice the notes
        </button>
        <button className="text-link" disabled={busy} onClick={() => goStage(2)}>
          Make it yours <ArrowRight />
        </button>
      </div>
    </section>
  )
}
