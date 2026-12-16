import { useEffect, useState } from 'react'
import { Check, Play, Square, X } from 'lucide-react'
import { roles } from '../course/patterns'
import { DrumArt } from '../components/Icons'
import { ui } from '../lib/ui'
import { stopSpeech } from '../lib/teacher'
import { useTransport, transport } from '../lib/transport'
import { colorFor, mod } from '../lib/music'
import type { BeatOffer } from '../lib/proposals'
import { applyOffer } from './state'

type Side = 'own' | 'teacher'
export function BeatComparison({ offer }: { offer: BeatOffer }) {
  const t = useTransport()
  const [view, show] = useState<Side>('teacher')
  const other = view === 'teacher' ? offer.before : offer
  const selected = view === 'teacher' ? offer : offer.before
  const { tempo, drop, grid } = selected
  const playing = !!t.options?.preview && t.live
  const index = playing ? Math.floor(mod(t.beat, 4) * 4) : -1
  const close = () => {
    if (playing) t.stop()
    ui({ offer: undefined })
  }
  useEffect(
    () => () => {
      if (transport.options?.preview) transport.stop()
    },
    [offer],
  )
  function audition(side: Side) {
    const candidate = side === 'teacher' ? offer : offer.before
    stopSpeech()
    show(side)
    if (playing && candidate.tempo === tempo)
      t.changeBacking({ genre: candidate.genre, grid: candidate.grid, drop: candidate.drop })
    else
      t.start({
        mode: 'jam',
        preview: side,
        phrase: { beats: 32, kind: 'drum', hits: [] },
        backing: 'drums',
        grid: candidate.grid,
        genre: candidate.genre,
        drop: candidate.drop,
        bpm: candidate.tempo,
        loop: true,
      })
  }
  const changes = grid.rows.map((row, i) => row.filter((v, j) => v !== other.grid.rows[i][j]).length)
  return (
    <div className="stack beat-comparison">
      <div className="between wrap">
        <div>
          <div className="eyebrow">Try a change with Astra</div>
          <h3>{offer.label}</h3>
        </div>
        <button className="icon" aria-label="Close beat comparison" onClick={close}>
          <X />
        </button>
      </div>
      <div className="row wrap">
        <div className="segmented">
          {(['own', 'teacher'] as const).map((side) => (
            <button
              className={view === side ? 'selected' : ''}
              key={side}
              aria-pressed={view === side}
              onClick={() => audition(side)}
            >
              <Play />
              {side === 'own' ? 'A · My beat' : 'B · Astra'}
            </button>
          ))}
        </div>
        {playing && (
          <button className="chip" onClick={() => t.stop()}>
            <Square />
            Stop comparison
          </button>
        )}
        <span className="micro mono">
          {tempo} BPM · {grid.swing}% swing ·{' '}
          {drop === 'off'
            ? 'No drop'
            : drop === 'break'
              ? '2 beats out'
              : drop === 'half'
                ? '½ beat out'
                : 'Riser'}
        </span>
      </div>
      <div className="preview-notes" aria-label="Two versions of your drum pattern">
        {grid.rows.map((row, i) =>
          !row.some(Boolean) && !changes[i] ? null : (
            <div className="compare-row" key={i}>
              <span className="row" title={roles[i]}>
                {i < 2 ? <DrumArt snare={i === 1} /> : null}
                {roles[i]}
              </span>
              {row.map((on, k) => (
                <i
                  key={k}
                  aria-hidden="true"
                  className={
                    (k === index ? 'cursor ' : '') + (on !== other.grid.rows[i][k] ? 'changed' : '')
                  }
                  style={{ background: on ? colorFor(grid.notes[i], 'drum') : undefined }}
                />
              ))}
              <span className="sr-only">
                {changes[i]} changes. Plays on steps{' '}
                {row.flatMap((on, k) => (on ? [k + 1] : [])).join(', ') || 'none'}.
              </span>
            </div>
          ),
        )}
      </div>
      <p className="small">
        {changes.some(Boolean)
          ? 'Outlined steps change between the two versions. Which one leaves more room for you?'
          : 'Keep tapping while you switch. What changes the way the beat feels?'}{' '}
        {playing && drop !== 'off' ? 'Listen for the return on bar five.' : ''}
      </p>
      <div className="row wrap">
        <button className="btn small ink" onClick={applyOffer}>
          <Check />
          Use B and edit
        </button>
        <button className="chip" onClick={close}>
          Keep my beat
        </button>
      </div>
      <p className="micro">
        These previews play in the browser. Your own beat stays intact until you choose B.
      </p>
    </div>
  )
}
