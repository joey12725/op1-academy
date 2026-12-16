import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { RotateCcw, Trash2, Undo2 } from 'lucide-react'
import { backtrack, drawSketch, sketchPoints } from '../instrument/sketch'
import { machine as m } from '../instrument/machine'
import { drawDisplay } from '../instrument/display'
import { clamp, LOW } from '../lib/music'

export function SketchPad() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [confirm, check] = useState(false)
  const active = useRef<number | undefined>(undefined)
  const s = m.seq,
    points = sketchPoints(s)
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext('2d', { alpha: false })!
    let timer = 0,
      last = 0,
      version = -1
    const frame = (t: number) => {
      if (version !== m.revision || (m.running && t - last >= 32)) {
        drawDisplay(ctx, t)
        version = m.revision
        last = t
      }
      timer = requestAnimationFrame(frame)
    }
    timer = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(timer)
  }, [])
  const place = (e: PointerEvent<HTMLCanvasElement>, first = false) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const u = ((e.clientX - rect.left) * 320) / rect.width
    const v = ((e.clientY - rect.top) * 160) / rect.height
    const x = clamp(Math.round((u - 20) / 4.44), 0, 63)
    const y = clamp(LOW + (112 - v) / 4.27, LOW, LOW + 23)
    drawSketch(s, x, y, first)
    m.changed()
  }
  const start = (e: PointerEvent<HTMLCanvasElement>) => {
    if (active.current !== undefined) return
    const r = e.currentTarget.getBoundingClientRect()
    const y = (e.clientY - r.top) / r.height
    if (y > 0.755) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    active.current = e.pointerId
    place(e, true)
  }
  const end = (e: PointerEvent<HTMLCanvasElement>) => {
    if (active.current === e.pointerId) {
      active.current = undefined
      s.penLifted = true
      m.changed()
    }
  }
  return (
    <section className="sketch-pad stack" aria-label="Sketch drawing">
      <div className="between wrap">
        <b>Draw a line, then play it</b>
        <div className="row wrap">
          <button
            className="chip"
            aria-pressed={s.grid}
            onClick={() => {
              s.grid = !s.grid
              m.changed()
            }}
          >
            {s.grid ? 'Hide dots' : 'Show dots'}
          </button>
          <button
            className="chip"
            disabled={!points.length}
            onClick={() => {
              const i = points.findLastIndex((p) => p[2] === 1)
              backtrack(s, points.length - Math.max(0, i))
              m.changed()
            }}
          >
            <Undo2 />
            Last stroke
          </button>
          {m.canRestoreSequence && (
            <button className="chip" onClick={() => m.restoreSequence()}>
              <RotateCcw />
              Swap previous
            </button>
          )}
          <button
            className="icon"
            disabled={!points.length}
            aria-label="Clear sketch"
            onClick={() => check(!confirm)}
          >
            <Trash2 />
          </button>
        </div>
      </div>
      {confirm && (
        <div className="row wrap small">
          Clear all strokes?
          <button
            className="btn small danger"
            onClick={() => {
              m.clearSequence()
              check(false)
            }}
          >
            Clear
          </button>
          <button className="chip" onClick={() => check(false)}>
            Cancel
          </button>
        </div>
      )}
      <canvas
        width={960}
        height={480}
        ref={canvas}
        role="img"
        aria-label={
          'Sketch sequencer · ' +
          points.filter((p) => p[2]).length +
          (points.filter((p) => p[2]).length === 1 ? ' stroke' : ' strokes')
        }
        style={{
          display: 'block',
          width: '100%',
          maxWidth: 680,
          marginInline: 'auto',
          touchAction: 'none',
          cursor: 'crosshair',
          borderRadius: 14,
        }}
        onPointerDown={start}
        onPointerMove={(e) => {
          if (e.pointerId === active.current) place(e)
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      />
      <p className="small">
        Left to right is time.{' '}
        {m.kind === 'synth'
          ? 'Draw uphill to bend a note higher. Lift your finger for a gap, then cross the first line with a second voice.'
          : 'Move up or down to switch drum keys. Leave an empty space before the next hit.'}{' '}
        Try the same move with blue and green on your OP-1. Hold Shift and turn blue left to retrace it.
      </p>
    </section>
  )
}
