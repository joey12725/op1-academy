import { useEffect, useRef } from 'react'
import { clamp } from '../lib/music'
export type Crop = { start: number; end: number }
export function Waveform({
  mono,
  start = 0,
  end = 1,
  onMove,
  playhead,
  color = '#3388f6',
}: {
  mono: Float32Array
  start?: number
  end?: number
  onMove?: (v: Crop) => void
  playhead?: number
  color?: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const adjust = useRef<keyof Crop | undefined>(undefined)
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const draw = () => {
      const w = (el.width = Math.max(1, el.clientWidth * 2)),
        h = (el.height = Math.max(1, el.clientHeight * 2))
      const c = el.getContext('2d')!
      c.fillStyle = color
      for (let x = 0; x < w; x += 4) {
        let mag = 0.012
        const stop = Math.min(mono.length, Math.ceil(((x + 4) * mono.length) / w))
        for (let i = Math.floor((x * mono.length) / w); i < stop; i++)
          mag = Math.max(mag, Math.abs(mono[i]))
        const bar = Math.min(1, mag) * h * 0.91
        c.fillRect(x, (h - bar) * 0.5, 2.9, Math.max(2, bar))
      }
    }
    const ro = new ResizeObserver(draw)
    ro.observe(el)
    draw()
    return () => ro.disconnect()
  }, [mono, color])
  const pointer = (e: React.PointerEvent<HTMLDivElement>, begin = false) => {
    if (!onMove) return
    const rect = e.currentTarget.getBoundingClientRect()
    const f = clamp((e.clientX - rect.x) / rect.width)
    if (begin) {
      e.currentTarget.setPointerCapture(e.pointerId)
      adjust.current = Math.abs(f - start) < Math.abs(f - end) ? 'start' : 'end'
    }
    if (adjust.current === 'start') onMove({ start: clamp(f, 0, end - 0.0005), end })
    if (adjust.current === 'end') onMove({ start, end: clamp(f, start + 0.0005, 1) })
  }
  return (
    <div
      className={'crop-wave ' + (onMove ? 'editable' : '')}
      onPointerDown={(e) => pointer(e, true)}
      onPointerMove={(e) => pointer(e)}
      onLostPointerCapture={() => {
        adjust.current = undefined
      }}
    >
      <canvas ref={canvas} />
      <i className="crop-shade in" style={{ width: start * 100 + '%' }} />
      <i className="crop-shade out" style={{ width: (1 - end) * 100 + '%' }} />
      {playhead !== undefined && (
        <i className="sample-head" style={{ left: clamp(playhead) * 100 + '%' }} />
      )}
    </div>
  )
}
