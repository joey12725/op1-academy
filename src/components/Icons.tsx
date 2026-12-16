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
/** Draw the seven sounds heard in the pattern editor. Always pair with a
 * plain-language name so colour and icon recognition remain optional. */
export function DrumIcon({ note }: { note: number }) {
  if (note === 53 || note === 54 || note === 55 || note === 56) return <DrumArt snare={note >= 55} />
  if (note === 61 || note === 63 || note === 66 || note === 68) {
    const open = note === 63
    return (
      <svg viewBox="0 0 92 74" aria-hidden="true">
        <g stroke="#52401c" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M43 35h6v22h-6zM46 55 27 67m19-12v14m0-14 20 12" fill="#dce7ee" />
          <path d="M7 34q39 13 78 0v5q-38 15-78 0Z" fill="#f4b344" />
          <ellipse cx="46" cy="34" rx="39" ry="9" fill="#ffe49c" />
          <g transform={open ? 'translate(0,-11) rotate(-7,46,27)' : 'translate(0,0)'}>
            <path d="M7 29q39 13 78 0v5q-39 15-78 0Z" fill="#f79f36" />
            <ellipse cx="46" cy="29" rx="39" ry="9" fill="#ffc750" />
            <path d="M34 28q12-16 24 0-12 5-24 0Z" fill="#ffe7a6" />
            <path d="M46 15v9m-4-7h8M15 29l11-2" />
          </g>
        </g>
      </svg>
    )
  }
  if (note === 58 || note === 69) {
    return (
      <svg viewBox="0 0 92 74" aria-hidden="true">
        <g stroke="#512b43" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path
            d="m38 56-8-10-2-15q1-5 6-2l5 8 18-22c3-4 8 0 6 4l-10 14 17-16c4-3 8 0 5 5L59 39l13-10c4-3 7 2 4 5L62 49q-8 9-24 7Z"
            fill="#ff9fb7"
          />
          <path
            d="M13 53 28 33l1-14q4-5 7 0l1 9 16-15q6-2 6 4L45 32l17-11q6 0 5 5L48 42l14-7q6 1 3 6L45 55l-18 1-7 8Z"
            fill="#ffd0d8"
          />
          <path d="m30 38 7-10m-12 29-10-9m12-38L21 4m-5 14-8-3m51 44 3 7m6-13 8 2" fill="none" />
        </g>
      </svg>
    )
  }
  if (note === 57) {
    return (
      <svg viewBox="0 0 92 74" aria-hidden="true">
        <g stroke="#333050" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 38v13c3 20 71 20 74 0V38Z" fill="#968ded" />
          <ellipse cx="46" cy="40" rx="37" ry="13" fill="#d7d1ff" />
          <ellipse cx="46" cy="40" rx="31" ry="9" fill="#fff9fa" />
          <path d="m19 49 1 10m52-10-1 10m-26-6v10" fill="none" />
          <path d="M20 32 74 6c6-2 9 4 4 7L22 37q-10 2-2-5Z" fill="#ffc36e" />
          <path d="m14 25-6-6m16 0 1-8M10 33H4" fill="none" />
        </g>
      </svg>
    )
  }
  if (note === 67 || note === 59) {
    return (
      <svg viewBox="0 0 92 74" aria-hidden="true">
        <g stroke="#18483e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <g transform="rotate(-34,46,38)">
            <rect x="12" y="19" width="68" height="38" rx="13" fill="#60caa7" />
            <path d="M24 19v38m44-38v38M29 19v38m34-38v38" fill="none" />
            <path d="m29 39 6-8 6 8 6-8 6 8 6-8 4 7" fill="none" />
            <path d="M35 24h20m-20 27h20" stroke="#f4fff7" />
          </g>
          <path d="M10 20Q16 9 28 6M5 13l5-5m72 45Q76 64 64 67m22-7-5 6" fill="none" />
        </g>
      </svg>
    )
  }
  return <DrumArt snare={note % 2 === 0} />
}
