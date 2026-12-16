import { useEffect, useRef } from 'react'
import { Check, RotateCcw, X } from 'lucide-react'
import { handLength } from './dimensions'
import { skinTones, useVisual, initialVisuals, visual } from './preferences'

export function HandMenu({ close }: { close: () => void }) {
  const p = useVisual(),
    ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (
        ref.current &&
        !ref.current.contains(e.target as Node) &&
        !(e.target as Element).closest?.('.hand-control')
      )
        close()
    }
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [])
  return (
    <div className="hand-menu" ref={ref} role="group" aria-label="Hand and key appearance">
      <div className="between">
        <strong>Hands & keys</strong>
        <div className="row">
          <button
            className="small-icon"
            title="Reset appearance"
            aria-label="Reset appearance"
            onClick={() => visual({ ...initialVisuals, place: p.place })}
          >
            <RotateCcw />
          </button>
          <button className="small-icon" aria-label="Close appearance" onClick={close}>
            <X />
          </button>
        </div>
      </div>
      <div className="row wrap">
        <div className="segmented">
          {(['female', 'male'] as const).map((s, i) => (
            <button
              key={s}
              className={p.style === s && !p.tips ? 'selected' : ''}
              aria-pressed={p.style === s && !p.tips}
              onClick={() => visual({ style: s, tips: false })}
            >
              {i ? 'Male' : 'Female'}
            </button>
          ))}
          <button
            className={p.tips ? 'selected' : ''}
            aria-pressed={p.tips}
            onClick={() => visual({ tips: true })}
          >
            Dots
          </button>
        </div>
      </div>
      {!p.tips && (
        <>
          <div className="tone-row">
            {skinTones.map((tone, i) => (
              <button
                aria-label={'Skin tone ' + (i + 1)}
                key={tone}
                aria-pressed={p.skin === tone}
                style={{ background: tone, color: i < 3 ? '#282422' : '#fff' }}
                onClick={() => visual({ skin: tone })}
              >
                {p.skin === tone && <Check />}
              </button>
            ))}
          </div>
          <label>
            Opacity
            <input
              type="range"
              min="8"
              max="100"
              value={p.opacity}
              onChange={(e) => visual({ opacity: +e.target.value })}
            />
            <span>{p.opacity}%</span>
          </label>
          <label>
            Size
            <input
              type="range"
              min="65"
              max="115"
              value={p.handScale}
              onChange={(e) => visual({ handScale: +e.target.value })}
            />
            <span>{p.handScale}%</span>
          </label>
          <small>Wrist to fingertip · {(handLength(p) / 10).toFixed(1)} cm at OP-1 scale</small>
          <div className="row">
            <label>
              <input
                type="checkbox"
                checked={p.numbers}
                onChange={(e) => visual({ numbers: e.target.checked })}
              />
              Finger numbers
            </label>
            <label>
              <input
                type="checkbox"
                checked={p.shadow}
                onChange={(e) => visual({ shadow: e.target.checked })}
              />
              Shadows
            </label>
          </div>
        </>
      )}
      {!p.tips && (
        <label>
          <input
            type="checkbox"
            checked={p.clearLabels}
            onChange={(e) => visual({ clearLabels: e.target.checked })}
          />
          Keep notes clear through transparent hands
        </label>
      )}
      <div className="between">
        <label>
          <input
            type="checkbox"
            checked={p.octaves}
            onChange={(e) => visual({ octaves: e.target.checked, notes: true })}
          />
          Octaves
        </label>
        <div className="segmented">
          {(['sharp', 'flat'] as const).map((v) => (
            <button
              key={v}
              aria-pressed={p.accidentals === v}
              className={p.accidentals === v ? 'selected' : ''}
              onClick={() => visual({ accidentals: v, notes: true })}
            >
              {v === 'sharp' ? '♯ Sharps' : '♭ Flats'}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
