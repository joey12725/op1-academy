import { useEffect, useRef, type PointerEvent, type RefObject } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { diskRange, peakRate, type DiskPart, type Span } from '../audio/disk'
import { clamp } from '../lib/music'

const inks = ['#50a6ff', '#38db90', '#fbfbef', '#ff8349']
export function diskClock(t: number) {
  const ms = Math.round(t * 1000)
  return (
    Math.floor(ms / 60000) +
    ':' +
    String(Math.floor(ms / 1000) % 60).padStart(2, '0') +
    '.' +
    String(ms % 1000).padStart(3, '0')
  )
}
function Peaks({ part, area }: { part: DiskPart; area: Span }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const draw = () => {
      const c = el.getContext('2d')
      if (!c) return
      const w = (el.width = Math.max(1, el.clientWidth * 2))
      const h = (el.height = Math.max(1, el.clientHeight * 2))
      c.fillStyle = inks[(part.track ?? 1) - 1]
      const index = (x: number) => (area.start + ((area.end - area.start) * x) / w) * peakRate
      for (let x = 0; x < w; x += 3) {
        const last = Math.min(part.peaks.length, Math.ceil(index(x + 3)))
        let y = 0
        for (let k = Math.floor(index(x)); k < last; k++) y = Math.max(y, part.peaks[k])
        const height = Math.max(2, h * 0.88 * Math.sqrt(y))
        c.fillRect(x, (h - height) * 0.5, 2.5, height)
      }
    }
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    draw()
    return () => ro.disconnect()
  }, [part, area.start, area.end])
  return <canvas aria-hidden="true" ref={canvas} />
}

export function DiskTimeline({
  parts,
  span,
  area,
  duration,
  enabled,
  levels,
  change,
  playhead,
}: {
  parts: DiskPart[]
  span: Span
  area: Span
  duration: number
  enabled: boolean[]
  levels: (next: boolean[]) => void
  change: (value: Span) => void
  playhead: RefObject<HTMLDivElement | null>
}) {
  const drag = useRef<{ where: 'start' | 'end' | 'move'; origin: number; span: Span } | null>(null)
  const pct = (t: number) => 100 * clamp((t - area.start) / (area.end - area.start))
  const pointer = (e: PointerEvent<HTMLDivElement>, first = false) => {
    const box = e.currentTarget.getBoundingClientRect()
    const x = clamp((e.clientX - box.left) / box.width)
    const time = clamp(Math.round(1000 * (area.start + x * (area.end - area.start))) / 1000, 0, duration)
    if (first) {
      e.currentTarget.setPointerCapture(e.pointerId)
      const here = x * 100,
        radius = Math.min((14 / box.width) * 100, (pct(span.end) - pct(span.start)) / 3)
      const where =
        Math.abs(pct(span.start) - here) < radius
          ? 'start'
          : Math.abs(pct(span.end) - here) < radius
            ? 'end'
            : 'move'
      const origin = where === 'move' && (time < span.start || time > span.end) ? span.start : time
      drag.current = { where, origin, span }
    }
    if (!drag.current) return
    const { where, span: base, origin } = drag.current
    const delta = time - origin
    if (where === 'move') change(diskRange(base.start + delta, base.end - base.start, duration))
    else if (where === 'start')
      change({ start: clamp(base.start + delta, 0, base.end - 0.01), end: base.end })
    else change({ start: base.start, end: clamp(base.end + delta, base.start + 0.01, duration) })
  }
  const multiple = parts.length > 1
  return (
    <div className="disk-rail">
      <div className="disk-choices">
        {parts.map((p, i) => (
          <div key={i}>
            <button
              title={p.name}
              aria-label={(enabled[i] ? 'Mute ' : 'Enable ') + p.name}
              aria-pressed={enabled[i]}
              disabled={!multiple}
              onClick={() => levels(enabled.map((v, j) => (i === j ? !v : v)))}
            >
              <i style={{ background: inks[(p.track ?? 1) - 1] }} />
              {p.track ? 'T' + p.track : parts[0].info.channels === 2 ? 'L+R' : '1'}
              {enabled[i] ? <Volume2 /> : <VolumeX />}
            </button>
            {multiple && (
              <button
                className="disk-solo"
                aria-label={'Solo ' + p.name}
                aria-pressed={enabled[i] && enabled.filter(Boolean).length === 1}
                onClick={() =>
                  levels(
                    enabled.map((_, j) => (enabled[i] && enabled.filter(Boolean).length === 1) || j === i),
                  )
                }
              >
                S
              </button>
            )}
          </div>
        ))}
      </div>
      <div
        className="disk-waves"
        onPointerDown={(e) => pointer(e, true)}
        onPointerMove={(e) => {
          if (drag.current) pointer(e)
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        {parts.map((p, i) => (
          <div key={i} style={{ opacity: enabled[i] ? 1 : 0.24 }}>
            <Peaks part={p} area={area} />
          </div>
        ))}
        <div
          className="disk-tint"
          style={{ left: pct(span.start) + '%', width: pct(span.end) - pct(span.start) + '%' }}
        >
          <i />
          <i />
        </div>
        <div className="disk-head" ref={playhead} hidden />
      </div>
      <div className="disk-times">
        <span>{diskClock(area.start)}</span>
        <span>{diskClock(area.end)}</span>
      </div>
    </div>
  )
}
