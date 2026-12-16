import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Scan, ScanSearch, StepBack, StepForward } from 'lucide-react'
import { clamp } from '../lib/music'
import type { FrameCrop, ReviewRange } from '../audio/signal'
import { useBlobURL } from '../lib/useBlobURL'
import type { LocalMedia } from './media'

type Point = { x: number; y: number }
const point = (e: PointerEvent<HTMLDivElement>): Point => {
  const r = e.currentTarget.getBoundingClientRect()
  return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) }
}
function rect(a: Point, b: Point) {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  }
}
const percent = (v: number) => 100 * v + '%'
export function FrameLens({
  media,
  seconds,
  range,
  crop,
  frame,
  trim,
}: {
  media: LocalMedia
  seconds: number
  range: ReviewRange
  crop?: FrameCrop
  frame: (value?: FrameCrop) => void
  trim: (range: ReviewRange) => void
}) {
  const [open, expand] = useState(false)
  const [position, seek] = useState(range.start)
  const [bad, fail] = useState(false)
  const [area, drag] = useState<FrameCrop>()
  const start = useRef<Point>(undefined)
  const video = useRef<HTMLVideoElement>(null)
  const src = useBlobURL(open ? media.video : undefined)
  const items = media.liveFrames
  const nearest =
    items?.reduce(
      (best, f, i) =>
        Math.abs(f.seconds - position) < Math.abs(items[best].seconds - position) ? i : best,
      0,
    ) ?? 0
  const shot = items?.[nearest]
  const here = position
  const size = Math.max(0.1, range.end - range.start)
  const update = () => {
    if (video.current && video.current.readyState >= 1)
      video.current.currentTime = Math.max(0, Math.min(position, video.current.duration - 0.025))
  }
  useEffect(() => {
    update()
  }, [position, open, src])
  useEffect(() => {
    seek(range.start)
  }, [range.start])
  const outline = area ?? crop
  const previous = () => {
    if (shot && items) seek(items[Math.max(0, nearest - 1)].seconds)
    else seek(Math.max(0, position - 1 / 24))
  }
  const next = () => {
    if (shot && items) seek(items[Math.min(items.length - 1, nearest + 1)].seconds)
    else seek(Math.min(seconds, position + 1 / 24))
  }
  return (
    <details className="my-lens" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        <ScanSearch /> Find a frame {crop ? '· Cropped' : 'or crop the view'}
      </summary>
      {open && (
        <div className="my-stack">
          <p className="small">
            Scrub the original, then set the start or end. Drag a box around the hands or display. Only the
            area inside the box appears in the stills below.
          </p>
          <div
            className="frame-canvas"
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              start.current = point(e)
              drag(undefined)
            }}
            onPointerMove={(e) => {
              if (start.current && e.currentTarget.hasPointerCapture(e.pointerId))
                drag(rect(start.current, point(e)))
            }}
            onPointerUp={(e) => {
              if (!start.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
              const box = rect(start.current, point(e))
              start.current = undefined
              drag(undefined)
              if (box.width >= 0.055 && box.height >= 0.055) frame(box)
            }}
            onLostPointerCapture={() => {
              start.current = undefined
              drag(undefined)
            }}
          >
            {shot ? (
              <img src={shot.url} alt="Current frame of local capture" draggable={false} />
            ) : (
              <video
                ref={video}
                src={src}
                onError={() => fail(true)}
                aria-label="Scrub video"
                onLoadedMetadata={update}
                muted
                preload="auto"
                playsInline
              />
            )}
            {outline && (
              <div
                className="lens-crop"
                style={{
                  top: percent(outline.y),
                  left: percent(outline.x),
                  width: percent(outline.width),
                  height: percent(outline.height),
                }}
              />
            )}
          </div>
          {bad && (
            <small role="alert">
              This browser could not show the video. Use the waveform or select another file.
            </small>
          )}
          <div className="lens-control">
            <button type="button" className="icon" aria-label="Earlier frame" onClick={previous}>
              <StepBack />
            </button>
            <input
              type="range"
              aria-label="Scrub local recording"
              value={position}
              min={0}
              max={seconds}
              step={0.01}
              onChange={(e) => seek(+e.target.value)}
            />
            <button type="button" className="icon" aria-label="Later frame" onClick={next}>
              <StepForward />
            </button>
            <b>{here.toFixed(2)} s</b>
          </div>
          {shot && Math.abs(shot.seconds - here) > 0.14 && (
            <small>Closest still at {shot.seconds.toFixed(2)} s. Trimming uses the audio position.</small>
          )}
          <div className="row wrap">
            <button
              type="button"
              className="chip"
              disabled={here > seconds - 0.1}
              onClick={() => trim({ start: here, end: Math.min(seconds, here + size) })}
            >
              Start here
            </button>
            <button
              type="button"
              className="chip"
              disabled={here < 0.1}
              onClick={() =>
                trim({
                  start:
                    here > range.start + 0.1 ? Math.max(range.start, here - 30) : Math.max(0, here - size),
                  end: here,
                })
              }
            >
              End here
            </button>
            <button
              type="button"
              className="chip"
              aria-pressed={!!crop}
              onClick={() => frame(crop ? undefined : { x: 0.2, y: 0.2, width: 0.6, height: 0.6 })}
            >
              <Scan />
              {crop ? 'Use whole frame' : 'Crop to center'}
            </button>
          </div>
          {crop && (
            <details>
              <summary>Adjust crop</summary>
              <div className="lens-adjust">
                {(['x', 'y', 'width', 'height'] as const).map((k, i) => (
                  <label key={k}>
                    {['Left', 'Top', 'Width', 'Height'][i]}
                    <input
                      type="range"
                      aria-label={'Crop ' + k}
                      value={crop[k]}
                      min={i < 2 ? 0 : 0.055}
                      max={1 - [crop.width, crop.height, crop.x, crop.y][i]}
                      step={0.005}
                      onChange={(e) => frame({ ...crop, [k]: +e.target.value })}
                    />
                  </label>
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </details>
  )
}
