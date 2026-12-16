import { pulseGrid, silentBar } from '../lib/meter'
import { useMemo } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { type Phrase, clamp, colorFor } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { useTransport } from '../lib/transport'
import { machine } from '../instrument/machine'
import type { Score } from '../lib/scoring'
import { Pulse } from './Icons'

export function Lane({
  phrase,
  hidden = false,
  firstOnly = false,
  ghost = false,
  score,
  offset = 0,
  onOffset,
}: {
  phrase: Phrase
  hidden?: boolean
  firstOnly?: boolean
  ghost?: boolean
  score?: Score
  offset?: number
  onOffset?: (n: number) => void
}) {
  const { label, shortLabel } = useNoteNames()
  const t = useTransport()
  const playing = t.live && t.mode !== 'wait',
    wait = t.mode === 'wait'
  const { bar, pulse, count } = pulseGrid(phrase.meter)
  const span = Math.min((count > 7 ? 1 : 2) * bar, phrase.beats)
  const pos = t.beat
  const first =
    playing || wait
      ? Math.floor(Math.max(0, pos) / span) * span
      : clamp(offset, 0, Math.max(0, Math.ceil(phrase.beats / span) - 1) * span)
  const cols = useMemo(
    () => Array.from({ length: Math.ceil(span / pulse) }, (_, i) => i * pulse),
    [span, pulse],
  )
  const positions = phrase.hits.map((h) => h.note)
  const unique = [...new Set(positions)].sort((a, b) => a - b)
  const dense = phrase.hits.some((h, i) => i > 0 && h.beat - phrase.hits[i - 1].beat < 1)
  const poly = phrase.hits.some((h, i) => i > 0 && h.beat === phrase.hits[i - 1].beat)
  const bounds = Math.max(1, unique.length - 1)
  const pointer = pos < 0 ? 0 : clamp((pos - first) / span, 0, 1) * 100
  const quiet = ghost && t.mode === 'play' && silentBar(pos, bar)
  const showLane = !quiet && !(hidden && t.mode !== 'watch')
  const firstHit = new Map<number, number>()
  if (firstOnly)
    for (const h of phrase.hits)
      if (!firstHit.has(Math.floor(h.beat / bar))) firstHit.set(Math.floor(h.beat / bar), h.beat)
  return (
    <div
      className={
        'lane ' +
        (dense ? 'dense ' : '') +
        (poly ? 'poly ' : '') +
        (playing ? 'running ' : '') +
        (span < 6 ? 'short ' : '')
      }
    >
      <div className="lane-inner">
        {cols.map((i) => (
          <div
            key={i}
            className={
              'column ' +
              (i && i % bar === 0 ? 'bar ' : '') +
              (!quiet && (playing || wait) && Math.floor(pos / pulse) * pulse === first + i ? 'at' : '')
            }
            style={{ left: (i * 100) / span + '%', width: (Math.min(pulse, span - i) * 100) / span + '%' }}
          >
            <span>{((i + first) % bar) / pulse + 1}</span>
          </div>
        ))}
        {showLane &&
          phrase.hits.map((h, i) => {
            if (
              h.beat < first ||
              h.beat >= first + span ||
              (firstOnly && h.beat !== firstHit.get(Math.floor(h.beat / bar)))
            )
              return null
            const mark = score?.marks[i]
            const state = wait
              ? t.waitDone.has(i)
                ? 'hit'
                : t.beat === h.beat
                  ? 'aim'
                  : ''
              : (mark?.state ?? '')
            const on = playing && pos >= h.beat && pos < h.beat + h.length
            const next = phrase.hits.find((j) => j.beat > h.beat)
            const width = dense
              ? Math.min(next ? next.beat - h.beat : 1, Math.max(0.25, h.length + 0.1))
              : Math.ceil(h.length)
            const top = poly
              ? 70 - (52 * unique.indexOf(h.note)) / bounds
              : dense
                ? 64 - (36 * unique.indexOf(h.note)) / bounds
                : 50
            const note = shortLabel(h.note, phrase.kind)
            return (
              <button
                key={i}
                aria-label={'Beat ' + (h.beat + 1) + ', ' + label(h.note, phrase.kind, true)}
                className={'note-tile ' + state + ' ' + (on ? 'playing' : '')}
                title={
                  label(h.note, phrase.kind, true) +
                  (mark?.error !== undefined
                    ? ' · ' + (mark.error > 0 ? '+' : '') + mark.error + ' ms'
                    : '')
                }
                style={
                  {
                    '--note': colorFor(h.note, phrase.kind),
                    '--size': (width * 100) / span + '%',
                    left: ((h.beat - first) * 100) / span + '%',
                    width: 'calc(' + (width * 100) / span + '% - ' + (dense ? 3 : 12) + 'px)',
                    top: top + '%',
                  } as React.CSSProperties
                }
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId)
                  machine.key(h.note, 'lane' + i, true)
                }}
                onPointerUp={() => machine.key(h.note, 'lane' + i, false)}
                onLostPointerCapture={() => machine.key(h.note, 'lane' + i, false)}
                onClick={(e) => {
                  if (e.detail === 0) {
                    machine.key(h.note, 'lane' + i, true)
                    machine.key(h.note, 'lane' + i, false)
                  }
                }}
              >
                {state === 'hit' ? (
                  <Check />
                ) : !dense && phrase.kind === 'drum' ? (
                  label(h.note, 'drum')
                ) : (
                  note
                )}
              </button>
            )
          })}
        {!showLane && (
          <div className="ear-cover">
            {quiet ? (
              'Keep the pulse'
            ) : (
              <>
                <Pulse active={playing} /> Follow by ear
              </>
            )}
          </div>
        )}
        {playing && !quiet && <div className="playhead" style={{ left: pointer + '%' }} />}
        {pos < 0 && playing && <span className="count-in">{Math.ceil(-pos / pulse)}</span>}
      </div>
      {phrase.beats > span && !t.live && onOffset && (
        <div className="lane-paging">
          <button
            aria-label="Earlier bars"
            disabled={first <= 0}
            onClick={() => onOffset(Math.max(0, first - span))}
          >
            <ChevronLeft />
          </button>
          <span>
            Bars {first / bar + 1}–{Math.ceil(Math.min(first + span, phrase.beats) / bar)}
          </span>
          <button
            aria-label="Later bars"
            disabled={first + span >= phrase.beats}
            onClick={() => onOffset(first + span)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  )
}

export function TimingReport({ score }: { score: Score }) {
  const s = score
  return (
    <div className="timing-result">
      <div className="timing-bar" aria-label="Timing compared to the beat">
        <div className="pocket" style={{ width: clamp(s.window / 3, 12, 45) + '%' }} />
        <i className="line" />
        {s.marks
          .filter((m) => m.error !== undefined)
          .map((m, i) => (
            <i
              key={m.index}
              className={'dot ' + m.state}
              style={{ left: clamp(50 + m.error! / 6, 1, 99) + '%', top: 30 + (i % 3) * 19 + '%' }}
              title={(m.error! > 0 ? '+' : '') + m.error + ' ms'}
            />
          ))}
      </div>
      <div className="between micro">
        <span>Early</span>
        <b>
          {s.steady} / {s.total} in time
        </b>
        <span>Late</span>
      </div>
      <details>
        <summary>Timing details</summary>
        <p className="small">
          {s.matched} matched · {s.misses} missed · {s.extra} extra
        </p>
        {s.matched > 0 && (
          <p className="small">
            Median {Math.abs(s.median)} ms {s.median < 0 ? 'early' : s.median > 0 ? 'late' : 'from target'}.
            Typical variation {s.spread} ms. Timing window ±{s.window} ms.
          </p>
        )}
      </details>
    </div>
  )
}
