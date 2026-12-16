import { useId } from 'react'
export function Logo() {
  return (
    <svg viewBox="0 0 42 42" className="brand-icon" fill="none" aria-hidden="true">
      <circle cx={10.5} cy={10.5} r={9} fill="#409bfa" />
      <circle cx={31.5} cy={10.5} r={9} fill="#2ebe81" />
      <circle cx={10.5} cy={31.5} r={9} fill="#272a2b" />
      <circle cx={31.5} cy={31.5} r={9} fill="#ff632b" />
      <path
        d="m7 14 7-7m14 0 7 7M10.5 26.5v10m16-5h10"
        stroke="#fff"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  )
}
export function Astra({ speaking = false }: { speaking?: boolean }) {
  const id = useId()
  return (
    <svg className={'mascot ' + (speaking ? 'talking' : '')} viewBox="0 0 80 80" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" x2="0.75" y1="0" y2="1">
          <stop stopColor="#ff9d43" />
          <stop offset="1" stopColor="#ff571c" />
        </linearGradient>
      </defs>
      <g className="mascot-shape" fill={'url(#' + id + ')'}>
        {Array.from({ length: 12 }, (_, i) => (
          <rect
            key={i}
            x={31}
            y={2}
            rx={9}
            width={18}
            height={47}
            transform={'rotate(' + i * 30 + ' 40 40)'}
          />
        ))}
        <circle cx={40} cy={40} r={30} />
      </g>
      <g fill="#171718" className="eyes">
        <rect x={26} y={29} width={6.8} height={14} rx={3.4} />
        <rect x={47} y={29} width={6.8} height={14} rx={3.4} />
      </g>
      <path
        className="smile"
        d="M32 49Q40 57 48 49"
        stroke="#171718"
        strokeWidth="3.7"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  )
}
export function DrumArt({ snare = false }: { snare?: boolean }) {
  return snare ? (
    <svg viewBox="0 0 92 74" aria-hidden="true">
      <g stroke="#20384c" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 32V50a32 13 0 0 0 64 0V32" fill="#67adff" />
        <path d="M17 41L33 60L46 44L60 60L74 41" fill="none" />
        <path d="M14 49a32 13 0 0 0 64 0v6a32 13 0 0 1-64 0z" fill="#f5f8fb" />
        <path d="M14 29a32 13 0 0 0 64 0v6a32 13 0 0 1-64 0z" fill="#c4def7" />
        <ellipse cx="46" cy="29" rx="32" ry="13" fill="#fff" />
        <path d="m46 32 31-27q4-2 6 2L50 33q-2 2-4-1zM42 29 11 6Q7 4 6 9l33 23q4 1 3-3z" fill="#ffbc60" />
      </g>
    </svg>
  ) : (
    <svg viewBox="0 0 92 74" aria-hidden="true">
      <g stroke="#4c291e" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M24 20Q42 0 63 10Q80 15 80 38Q80 56 59 60L40 65Z" fill="#fd8c54" />
        <ellipse cx="37" cy="39" rx="26" ry="28" fill="#ffa16e" />
        <ellipse cx="37" cy="39" rx="22" ry="24" fill="#fff7ee" />
        <path d="M65 11L54 18M78 25L62 31M79 43L64 46M21 60L18 69M70 55L77 65" />
        <circle cx="37" cy="40" r="8" fill="#ff8449" />
        <path d="M37 40V64L56 69L59 65L41 59V39Z" fill="#ffe1bf" />
      </g>
    </svg>
  )
}
export function Pulse({ active = false }: { active?: boolean }) {
  return (
    <span aria-hidden="true" className={'wave-icon ' + (active ? 'active' : '')}>
      {[7, 16, 11, 21, 12, 6].map((h, i) => (
        <i key={i} style={{ height: h, animationDelay: i * -0.21 + 's' }} />
      ))}
    </span>
  )
}
