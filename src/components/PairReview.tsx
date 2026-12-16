import { useState, useEffect } from 'react'
import { stopEverything, navigate, panel, ui, useUI } from '../lib/ui'
import { useTutor, ask } from '../lib/teacher'
import {
  audioComparison,
  maxEach,
  sectionTimes,
  type PairAudio,
  type ListeningSource,
} from '../audio/compare'
import { useBlobURL } from '../lib/useBlobURL'

type Props = { a: ListeningSource; b: ListeningSource; matched: boolean; stop: () => void }
export function PairReview({ a, b, matched, stop }: Props) {
  const [starts, change] = useState([0, 0])
  const [size, limit] = useState(20)
  const [rendered, review] = useState<PairAudio>()
  const [problem, fail] = useState('')
  const [question, write] = useState(
    'What difference can you hear between A and B? How could I use it to make the return feel stronger?',
  )
  const { busy, config } = useTutor()
  const url = useBlobURL(rendered?.audio)
  const durations = [a.clip.duration, b.clip.duration]
  const sections = sectionTimes(durations, starts, size)
  useEffect(() => {
    let live = true
    review(undefined)
    fail('')
    const tick = setTimeout(() => {
      void audioComparison([a, b], starts, size, matched)
        .then((data) => {
          if (live) review(data)
        })
        .catch((e) => {
          if (live) fail(e instanceof Error ? e.message : 'Choose different excerpts.')
        })
    }, 150)
    return () => {
      live = false
      clearTimeout(tick)
    }
  }, [a, b, matched, starts, size])
  const send = () => {
    if (!rendered) return
    if (!config?.audio) {
      panel('settings')
      return
    }
    stopEverything()
    if (!['practice', 'jam'].includes(useUI.getState().page)) navigate('jam')
    ui({ recipe: undefined, reviewId: undefined })
    void ask(question, rendered)
    if (window.innerWidth < 981)
      setTimeout(() => document.querySelector('.coach')?.scrollIntoView({ block: 'start' }), 100)
  }
  return (
    <div className="pair-review stack">
      <strong>Let Astra hear both</strong>
      <label className="row wrap small">
        Excerpt length
        <select value={size} onChange={(e) => limit(+e.target.value)}>
          {[5, 10, 20, 40, maxEach].map((s) => (
            <option key={s} value={s}>
              Up to {s} seconds each
            </option>
          ))}
        </select>
      </label>
      {sections.map((s, i) => (
        <label className="small row wrap" key={s.label}>
          <b>{s.label}</b>
          <span className="mono">
            {s.sourceOffset.toFixed(1)} – {(s.sourceOffset + s.end - s.start).toFixed(1)} s
          </span>
          {durations[i] > size && (
            <input
              type="range"
              aria-label={'Start of ' + s.label + ' in seconds'}
              value={s.sourceOffset}
              min={0}
              max={durations[i] - size}
              step=".1"
              onChange={(e) => change(starts.map((x, j) => (i === j ? +e.target.value : x)))}
            />
          )}
        </label>
      ))}
      {problem ? (
        <p role="alert" className="error-message">
          {problem}
        </p>
      ) : rendered && url ? (
        <audio aria-label="Audio preview for Astra" controls src={url} onPlay={stop} />
      ) : (
        <span className="micro">Preparing your preview…</span>
      )}
      <label className="field">
        What should Astra listen for?
        <textarea rows={3} maxLength={3000} value={question} onChange={(e) => write(e.target.value)} />
      </label>
      <p className="micro">
        The preview plays A, one second of silence, then B. Your provider receives this audio, your question
        and the lesson title. Your pick and earlier messages stay private.
      </p>
      <button
        className="btn ink small"
        disabled={!url || !rendered || !question.trim() || busy}
        onClick={send}
      >
        {config?.audio ? 'Send A and B to Astra' : 'Set up audio review'}
      </button>
    </div>
  )
}
