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
/** Shared drawings for the 24-key practice kit. Always pair with a
 * plain-language name so colour and icon recognition remain optional. */
export function DrumIcon({ note }: { note: number }) {
  if (note === 53 || note === 55) return <DrumArt snare={note === 55} />
  if (note === 54 || note === 56)
    return (
      <svg viewBox="0 0 92 74" aria-hidden="true">
        <g transform="translate(2 5) scale(.87)">
          <DrumArt snare={note === 56} />
        </g>
        <circle cx="73" cy="50" r="15" fill="#ffe39c" stroke="#542714" strokeWidth="2.4" />
        <path
          d="M68 47c0-8 12-7 10 0-1 4-8 6-10 10h11"
          stroke="#542714"
          strokeWidth="3.5"
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
    )
  if (note === 61 || note === 63) {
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
  if (note === 58) {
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
  if (note === 67) {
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
  return <Percussion note={note} />
}
function Percussion({ note }: { note: number }) {
  const high = note === 62 || note === 71
  const impact = <path d="m15 17-6-6m14 0-1-7m-12 22-7-1" fill="none" />
  return (
    <svg viewBox="0 0 92 74" aria-hidden="true">
      <g stroke="#333042" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" fill="none">
        {note === 59 ? (
          <g transform="rotate(-23 46 37)">
            <path d="M11 26v17c0 27 70 27 70 0V26" fill="#e47762" />
            <ellipse cx="46" cy="26" rx="35" ry="20" fill="#ff9d6d" />
            <ellipse cx="46" cy="26" rx="27" ry="14" fill="#fff9ed" />
            {[21, 44, 69].map((x, i) => (
              <g key={x} transform={'translate(' + x + ' ' + (i === 1 ? 52 : 46) + ')'}>
                <ellipse rx="9" ry="4" fill="#b2c6e5" />
                <ellipse cy="-4" rx="9" ry="4" fill="#edf4ff" />
                <path d="M0-10v13" />
              </g>
            ))}
            <path d="m75 20-12 10m18-5 7 1M11 19 4 13" />
          </g>
        ) : note === 60 || note === 62 ? (
          <g transform={high ? 'translate(11,-1) scale(.82) rotate(12,46,38)' : 'rotate(-8,46,38)'}>
            <path d="M15 21V50c0 23 62 23 62 0V21" fill={high ? '#a5e5c9' : '#3bb593'} />
            <path d="M15 47c0 20 62 20 62 0v5c0 20-62 20-62 0Z" fill="#e2ecf4" />
            <path d="M15 20c0 20 62 20 62 0v5c0 20-62 20-62 0Z" fill="#d1d6e4" />
            <ellipse cx="46" cy="21" rx="31" ry="14" fill="#f0fff9" />
            <path d="M25 37v18m41-18v18M46 42v18" strokeWidth="4" />
            {high && <path d="M83 23V3m-6 7 6-7 6 7" />}
          </g>
        ) : note === 64 ? (
          <g>
            <path d="m22 14 59 34q8 5 2 14-3 4-8 2L17 24Z" fill="#ffa563" />
            <ellipse cx="19" cy="18" rx="6" ry="7" fill="#ffdc8a" />
            <path d="M13 53 66 8q10-4 12 8L23 65Z" fill="#ffbd6c" />
            <ellipse cx="18" cy="59" rx="6" ry="8" transform="rotate(-43,18,59)" fill="#ffe4a7" />
            <path d="M22 52 64 17" stroke="#fff5bd" />
            <path d="m42 15-3-9m4 46 3 12M28 39l-12 2" />
          </g>
        ) : note === 65 ? (
          <g transform="rotate(17 46 37)">
            <path d="M39 13V7Q46 -2 53 7V13" strokeWidth="4" />
            <path fill="#ffe282" d="M29 12Q45 8 63 12L80 55H12Z" />
            <path fill="#ffa356" d="M56 12L67 55H80L63 12Z" />
            <ellipse cx="46" cy="55" rx="34" ry="10" fill="#a25b42" />
            <path d="M41 53v7q5 8 10 0v-7Z" fill="#f4c269" />
            <path d="M27 40 33 21" stroke="#fffdd7" strokeWidth="5" />
            {impact}
          </g>
        ) : note === 66 || note === 68 ? (
          <g>
            <path d="M43 31v24L28 69m21-38v24l15 14M46 58v11" strokeWidth="3" />
            <g transform={note === 68 ? 'rotate(24 46 32)' : 'rotate(-9 46 32)'}>
              <ellipse cx="46" cy="32" rx="41" ry="13" fill={note === 68 ? '#ffa053' : '#ffd368'} />
              <ellipse cx="46" cy="30" rx="31" ry="8" strokeWidth="1.5" />
              <path d="M32 30q2-9 14-10t14 10q-12 7-28 0" fill="#f9b446" />
              <path d="M46 13v12m-4-9h8" />
            </g>
            {note === 68 ? <path d="m14 45-8 4m14 2-3 9m61-41 4-8m0 15 7-1m-19-9-2-9" /> : null}
          </g>
        ) : note === 69 ? (
          <g>
            <path
              d="M32 68l-2-9-14-14q-7-9 1-11l14 8 8-24q3-9 10-4l-4 20 16-13c7-5 12 1 7 7L55 42l11-7c8-3 13 4 6 10l-7 5q10-1 7 7l-12 9-2 4"
              fill="#ffafb7"
            />
            <path d="M30 42q9 2 14 12m4-17q-1 7 7 6l-6 5q0 9 10 6l6-4m-13 5q0 5 7 6" />
            <path d="M21 8v10m-7-7 4 5m-11 5 9 1m12-12-3 7" strokeWidth="3.5" />
          </g>
        ) : note === 70 || note === 71 ? (
          <g transform={high ? 'translate(11 -1) scale(.8 1)' : 'rotate(-8 46 38)'}>
            <path d="M20 17Q19 47 29 63q16 11 34 0 9-20 9-46Z" fill={high ? '#ed927e' : '#d97750'} />
            <path d="m27 27 6 34m33-34-7 34M43 27l1 37" stroke="#ffe7b0" strokeWidth="3" />
            <path d="M17 15V22c3 16 55 16 58 0v-7Z" fill="#a4bacf" />
            <ellipse cx="46" cy="15" rx="29" ry="11" fill="#ffe6b7" />
            <path d="M25 25v9m42-9v9M46 33v11" strokeWidth="4" />
            <path d="M28 61q17 10 36 0v4q-17 9-36 0Z" fill="#ffb679" />
          </g>
        ) : (
          <g>
            <rect x="7" y="10" width="78" height="54" rx="10" fill="#9a91f4" />
            <rect x="12" y="15" width="68" height="35" rx="6" fill="#302b47" />
            <path
              d={Array.from(
                { length: 61 },
                (_, i) =>
                  (i ? 'L' : 'M') + (16 + i) + ' ' + (33 - Math.sin((Math.PI * i * (note - 70)) / 60) * 11),
              ).join(' ')}
              stroke="#b7fce7"
              strokeWidth="3.5"
            />
            {Array.from({ length: 5 }, (_, i) => (
              <circle
                key={i}
                cx={22 + i * 12}
                cy={57}
                r="3.6"
                strokeWidth="1.3"
                fill={note === 72 + i ? '#fff6ad' : '#575481'}
              />
            ))}
          </g>
        )}
      </g>
    </svg>
  )
}
