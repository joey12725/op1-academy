import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Layers } from 'lucide-react'
import type { TakeMeta } from '../lib/progress'
import { navigate } from '../lib/ui'
import { engine } from '../audio/engine'
import { decode } from '../audio/files'
import { getTake, useCapture } from '../audio/record'
import { protectWorking, workingName } from '../studio/resume'
import { bandNames } from './band'
import { onePass, recordedPass } from './layers'
import { playable, renderStudy } from './listen'
import type { PersonalStudy } from './types'

export function ShapeSong({ record: s, takes }: { record: PersonalStudy; takes: TakeMeta[] }) {
  const [busy, set] = useState(false)
  const [problem, warn] = useState('')
  const [selected, select] = useState<string>()
  const cap = useCapture()
  const ref = useRef(true)
  useEffect(() => {
    ref.current = true
    return () => {
      ref.current = false
    }
  }, [])
  const [other] = useState(workingName)
  if (!s.source.companions) return null
  if (s.target.meter || s.target.beats % 4 !== 0)
    return (
      <p className="small">
        You can practise this meter with the other parts. Arrange uses whole bars of 4/4.
      </p>
    )
  const choices = takes.filter((t) => onePass(s, t))
  const take =
    selected !== undefined
      ? choices.find((t) => t.id === selected)
      : (choices.find((t) => t.keeper) ?? choices[0])
  const open = async () => {
    if (busy || cap.busy) return
    set(true)
    warn('')
    try {
      window.dispatchEvent(new Event('stop-players'))
      const player = engine.start()
      const target = take ? { ...s.target, bpm: take.bpm } : s.target
      let lead
      if (take) {
        const blob = await getTake(take.id)
        if (!blob) throw Error('This recording is unavailable. Choose another pass or the lesson notes.')
        lead = recordedPass(s, take, await decode(player, blob))
      }
      const loop = await renderStudy(s, playable(target), lead)
      if (!ref.current) return
      await protectWorking()
      if (!ref.current) return
      navigate('jam', {
        jam: 'arrange',
        arrangeImport: loop,
        arrangeMission: 1,
        arrangeLesson: s.id,
        showArrangerKeys: false,
      })
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not prepare the layers. Your take is safe.')
    } finally {
      if (ref.current) set(false)
    }
  }
  return (
    <section className="song-arrange">
      <div className="eyebrow">
        <Layers /> Your part in a song
      </div>
      <h3>Which part could disappear for one pass?</h3>
      <p className="small">
        Keep the groove, take one sound away, then bring it back. Try a different ending as it returns.
      </p>
      <div className="row wrap">
        <label>
          First layer{' '}
          <select
            className="select"
            aria-label="First layer in Arrange"
            value={take?.id ?? ''}
            onChange={(e) => select(e.target.value)}
            disabled={busy}
          >
            {choices.map((t) => (
              <option key={t.id} value={t.id}>
                {t.keeper ? '★ ' : ''}
                {t.name} · {t.bpm} BPM
              </option>
            ))}
            <option value="">Lesson notes · {s.target.bpm} BPM</option>
          </select>
        </label>
        <button
          className="btn ink"
          disabled={busy || cap.busy || !!cap.preview}
          onClick={() => void open()}
        >
          {busy ? 'Preparing tracks…' : 'Arrange these parts'}
          <ArrowRight />
        </button>
      </div>
      <p className="small">
        {take
          ? 'Use the first ' +
            s.target.beats / 4 +
            (s.target.beats === 4 ? ' bar' : ' bars') +
            ' of your take'
          : 'Use the lesson example'}{' '}
        with {bandNames(s.source.companions)} on separate tracks.{' '}
        {cap.preview
          ? 'Save or discard the take above first.'
          : !choices.length
            ? 'To put yourself on track 1, record a full pass with “Record the backing too” off.'
            : ''}
      </p>
      {other && (
        <p className="small">Your current sketch “{other}” will stay in Arrange’s saved sketches.</p>
      )}
      {problem && <p role="alert">{problem}</p>}
    </section>
  )
}
