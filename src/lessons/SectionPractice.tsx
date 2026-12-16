import { ArrowRight } from 'lucide-react'
import type { PracticeSection, SectionPlan } from './sections'

export function SectionPractice({
  plan,
  which,
  choose,
  disabled,
  tip,
}: {
  plan: SectionPlan
  which: PracticeSection
  choose: (v: PracticeSection) => void
  disabled: boolean
  tip?: string
}) {
  return (
    <div className="section-practice">
      <div role="group" className="row wrap" aria-label="Connect the song">
        {(
          [
            ['A', 'A alone'],
            ['B', 'B alone'],
            ['join', 'Loop the join'],
            [-1, 'Play A into B'],
          ] as const
        ).map(([key, name]) => (
          <button
            key={key}
            type="button"
            className="chip"
            aria-pressed={which === key}
            disabled={disabled || (key === 'A' && !plan.hasA)}
            onClick={() => choose(key)}
          >
            {name}
          </button>
        ))}
      </div>
      {!disabled && (
        <p className="small">
          {tip ??
            (which === 'join'
              ? 'Keep going through the change. A bar of clicks separates each loop.'
              : which === 'B'
                ? 'Learn where B comes in. Then try the join.'
                : which === 'A'
                  ? 'Play the part you remember. Listen for what comes next.'
                  : which === -1
                    ? 'Keep going through a missed note. Try the same change without looking.'
                    : 'Try two bars together when you’re ready.')}
        </p>
      )}
    </div>
  )
}

export function RunStrip({
  p,
  bars,
  position,
  change,
}: {
  p: SectionPlan
  bars: number
  position?: number
  change: boolean
}) {
  const beats = bars * p.bar
  const count = Math.ceil(beats / p.beats)
  const current = position ?? -1
  const limit = bars ? beats : Infinity
  const i = Math.max(0, Math.floor(current / p.beats))
  const within = current - i * p.beats
  const inB = within >= p.split
  const edge = Math.min(limit, i * p.beats + (inB ? p.beats : p.split))
  const cue = edge === limit ? 'End' : inB ? 'A' : change && i === count - 1 ? 'Your ending' : 'B'
  const index = Math.min(bars || Infinity, Math.floor(current / p.bar) + 1)
  return (
    <div className="song-run">
      <div className="between wrap">
        <strong>
          {current < 0
            ? position === undefined
              ? 'Play through'
              : 'Count in'
            : (inB ? 'B' : 'A') + ' · Bar ' + index + (bars ? ' of ' + bars : '')}
        </strong>
        {current >= 0 ? (
          <span className="row">
            <ArrowRight />
            {cue} · {Math.max(1, Math.ceil((edge - current) / p.bar))}{' '}
            {edge - current > p.bar ? 'bars' : 'bar'} left
          </span>
        ) : (
          <span>{bars ? bars + ' bars' : 'Free length'}</span>
        )}
      </div>
      {bars > 0 && (
        <div className="song-road" aria-hidden="true">
          {Array.from({ length: bars }, (_, b) => {
            const bPart = (b * p.bar) % p.beats >= p.split
            const label = b === 0 || (b * p.bar) % p.beats === 0 || (b * p.bar) % p.beats === p.split
            return (
              <div
                key={b}
                className={(bPart ? 'song-b ' : '') + (b === index - 1 && current >= 0 ? 'song-now' : '')}
              >
                {label ? (bPart ? 'B' : 'A') : ''}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
