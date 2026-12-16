import { useId } from 'react'
import { timeText } from '../lib/music'
import type { Listener } from './listen'

// The tape shows elapsed listening time, never the notes to come. The
// student can keep listening without a moving target to play against.
export function EarTape({ player, seconds, hits }: { player: Listener; seconds: number; hits: number[] }) {
  const id = useId()
  const fraction = player.fraction
  const tape = player.playing === 'taps'
  const dots = hits.map((h) => h - hits[0])
  const length = (dots.at(-1) ?? 0) + 0.48
  function reel(right: boolean) {
    const x = right ? 182 : 66,
      y = 61
    const amount = right ? fraction : 1 - fraction
    const speed = (1 - Math.sqrt(1 - amount * 0.62)) * 1700 * (right ? 1 : -1)
    return (
      <g>
        <circle cx={x} cy={y + 2} r="49" fill="#869295" opacity=".23" />
        <circle cx={x} cy={y} r="49" fill="#f7f8f8" stroke="#667479" strokeWidth="1.2" />
        <circle cx={x} cy={y} r={Math.sqrt(21 * 21 + amount * (45 * 45 - 21 * 21))} fill="#25272b" />
        <g transform={'rotate(' + speed + ' ' + x + ' ' + y + ')'}>
          <circle cx={x} cy={y} r="20" fill="#eaeeed" stroke="#1d2021" />
          <circle cx={x} cy={y} r="4.5" fill="#333637" />
          {Array.from({ length: 6 }, (_, i) => (
            <g key={i} transform={'rotate(' + i * 60 + ' ' + x + ' ' + y + ')'}>
              <circle cx={x} cy={y - 13} r="3" fill={i === 0 ? '#f45e22' : '#333637'} />
              <rect x={x - 2.5} y={y - 43} width="5" height="19" fill="#f1f5f5" opacity=".94" rx="2.5" />
            </g>
          ))}
        </g>
      </g>
    )
  }
  return (
    <div className="ear-tape" aria-hidden="true">
      <svg viewBox="0 0 248 132" className="ear-reels">
        <path
          fill="none"
          stroke="#202324"
          strokeWidth="2"
          d="M20 63 12 111Q9 119 18 119H230Q239 119 236 111L228 63"
        />
        {[14, 234].map((x) => (
          <circle key={x} cx={x} cy={115} r="5" fill="#393f43" />
        ))}
        {reel(false)}
        {reel(true)}
        <path d="M103 126v-10h42v10" stroke="#44494b" strokeWidth="2" fill="#e4e5e4" />
        <rect x={120} y={111} width="8" height="12" fill="#fa662b" />
      </svg>
      <div className="ear-time">
        <div className="between">
          <b>
            {tape
              ? 'Your rhythm'
              : player.playing === 'source'
                ? 'Reference'
                : player.playing
                  ? 'OP-1 study'
                  : 'Listen first'}
          </b>
          <span>
            {timeText(fraction * seconds)} / {timeText(Math.round(seconds))}
          </span>
        </div>
        <svg viewBox="0 0 340 63" preserveAspectRatio="none">
          <defs>
            <pattern id={id} width="10" height="63" patternUnits="userSpaceOnUse">
              <path d="M1 0v7 M1 56v7" stroke="#a1adaf" />
            </pattern>
          </defs>
          <rect width="340" height="63" fill={'url(#' + id + ')'} />
          <path d="M0 31.5H340" stroke="#8b9da0" />
          <path d={'M0 31.5H' + fraction * 340} stroke="#0e7bc3" strokeWidth="2" />
          {dots.map((n, i) => (
            <rect
              key={i}
              x={2 + (333 * n) / length}
              y={16}
              width={5}
              height={31}
              rx="2.5"
              fill={tape && n / length < fraction ? '#1d7ed2' : '#159864'}
            />
          ))}
          {player.playing && (
            <path d={'M' + (fraction * 337 + 1) + ' 1v61'} stroke="#f05a22" strokeWidth="2.5" />
          )}
        </svg>
        <div className="between">
          <span>
            {hits.length ? hits.length + (hits.length === 1 ? ' tap' : ' taps') : 'Tap back what you hear'}
          </span>
          {hits.length > 1 && <span>{(length - 0.48).toFixed(2)} s</span>}
        </div>
      </div>
    </div>
  )
}
