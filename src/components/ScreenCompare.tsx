import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  Camera,
  Crop,
  ImagePlus,
  Film,
  RotateCcw,
  Scan,
  Send,
  ArrowLeft,
  CameraOff,
  Eye,
  RefreshCcw,
} from 'lucide-react'
import { boundedCorner, rectangle, sourceWidth, type Corners } from '../instrument/panelCrop'
import { cropPanel, photoFile, readPanel, renderTarget, type PanelFrame } from '../instrument/panelPhoto'
import type { Movie, ScreenSpec } from '../instrument/movie'
import { capture, stopTracks } from '../audio/record'
import { ask, useTutor, cancelReview } from '../lib/teacher'
import { panel } from '../lib/ui'
import { getBook } from '../lib/progress'
import './screen-compare.css'

export function CornerEditor({
  frame,
  corners,
  change,
}: {
  frame: PanelFrame
  corners: Corners
  change: (corners: Corners) => void
}) {
  const area = useRef<HTMLDivElement>(null)
  const [focus, setFocus] = useState<Corners | undefined>(frame.detected ? corners : undefined)
  const range = (axis: 'x' | 'y') => {
    const values = focus?.map((p) => p[axis]) ?? [0, 1]
    const lo = Math.min(...values),
      hi = Math.max(...values)
    const margin = (hi - lo) * 0.25
    const a = Math.max(0, lo - margin),
      b = Math.min(1, hi + margin)
    return { a, b, width: b - a }
  }
  const vx = range('x'),
    vy = range('y')
  const visible = corners.every((p) => p.x >= vx.a && p.x <= vx.b && p.y >= vy.a && p.y <= vy.b)
  useEffect(() => {
    if (!visible) setFocus(undefined)
  }, [visible])
  const ratio = (frame.pixels.width * vx.width) / (frame.pixels.height * vy.width)
  const screenPoints = corners.map((p) => ({ x: (p.x - vx.a) / vx.width, y: (p.y - vy.a) / vy.width }))
  const grab = useRef<{ id: number; i: number; dx: number; dy: number } | null>(null)
  const locate = (e: PointerEvent) => {
    const box = area.current!.getBoundingClientRect()
    return {
      x: vx.a + (vx.width * (e.clientX - box.left)) / box.width,
      y: vy.a + (vy.width * (e.clientY - box.top)) / box.height,
    }
  }
  const move = (e: PointerEvent) => {
    const held = grab.current
    if (!held || held.id !== e.pointerId) return
    const p = locate(e)
    change(boundedCorner(corners, held.i, p.x - held.dx, p.y - held.dy))
  }
  const key = (e: KeyboardEvent, i: number) => {
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    if (!dx && !dy) return
    e.preventDefault()
    const n = e.shiftKey ? 10 : 1
    const p = corners[i],
      { width, height } = frame.pixels
    change(boundedCorner(corners, i, p.x + (n * dx) / width, p.y + (n * dy) / height))
  }
  const path = screenPoints.map(({ x, y }) => x * 100 + ' ' + y * 100).join('L')
  return (
    <div className="corner-space">
      <div
        className="corner-stage"
        ref={area}
        style={{ aspectRatio: ratio, width: 'min(100%, ' + ratio * 49 + 'dvh)' }}
      >
        <div className="corner-photo">
          <img
            src={frame.preview}
            alt="Local preview of the photo"
            draggable={false}
            style={{
              width: 100 / vx.width + '%',
              height: 100 / vy.width + '%',
              left: (-100 * vx.a) / vx.width + '%',
              top: (-100 * vy.a) / vy.width + '%',
            }}
          />
        </div>
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path fillRule="evenodd" fill="rgba(5,9,16,.59)" d={'M0 0H100V100H0ZM' + path + 'Z'} />
          <path
            stroke="#39f1bb"
            vectorEffect="non-scaling-stroke"
            strokeWidth="2"
            fill="none"
            d={'M' + path + 'Z'}
          />
        </svg>
        {screenPoints.map(({ x, y }, i) => (
          <button
            key={i}
            aria-label={'Move ' + ['top left', 'top right', 'bottom right', 'bottom left'][i] + ' corner'}
            className="screen-corner"
            style={{ left: x * 100 + '%', top: y * 100 + '%' }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              const p = locate(e)
              grab.current = { id: e.pointerId, i, dx: p.x - corners[i].x, dy: p.y - corners[i].y }
            }}
            onPointerMove={move}
            onLostPointerCapture={() => {
              grab.current = null
            }}
            onKeyDown={(e) => key(e, i)}
          />
        ))}
      </div>
      <button className="chip photo-zoom" onClick={() => setFocus(focus ? undefined : corners)}>
        {focus ? 'Show whole photo' : 'Zoom to corners'}
      </button>
    </div>
  )
}
function PhotoSource({ onFrame, motion }: { onFrame: (frame: PanelFrame) => void; motion: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | undefined>(undefined)
  const generation = useRef(0)
  const [live, setLive] = useState(false),
    [error, setError] = useState(''),
    [opening, open] = useState(false)
  const stop = () => {
    generation.current++
    stopTracks(stream.current)
    stream.current = undefined
    if (video.current) video.current.srcObject = null
  }
  const close = () => {
    stop()
    setLive(false)
    open(false)
  }
  useEffect(() => {
    const blur = () => {
      if (document.hidden) close()
    }
    document.addEventListener('visibilitychange', blur)
    window.addEventListener('pagehide', close)
    return () => {
      stop()
      window.removeEventListener('pagehide', close)
      document.removeEventListener('visibilitychange', blur)
    }
  }, [])
  async function camera() {
    setError('')
    if (capture.busy) {
      setError('Finish recording before checking the screen.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('This browser cannot open a camera here. Choose a local photo.')
      return
    }
    stop()
    const ticket = generation.current
    open(true)
    try {
      const cameraId = getBook().preferences.cameraId
      const source = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          ...(cameraId ? { deviceId: { ideal: cameraId } } : { facingMode: { ideal: 'environment' } }),
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      })
      if (!video.current || ticket !== generation.current) {
        stopTracks(source)
        return
      }
      stream.current = source
      video.current.srcObject = source
      await video.current.play()
      if (ticket === generation.current) {
        setLive(true)
        open(false)
      }
    } catch {
      if (ticket === generation.current) {
        close()
        setError('Could not open the camera. Check camera access or use a photo instead.')
      }
    }
  }
  const snap = () => {
    const el = video.current
    if (!el) return
    try {
      const frame = readPanel(el, el.videoWidth, el.videoHeight)
      close()
      onFrame(frame)
    } catch {
      setError('Hold still until the screen comes into focus, then try again.')
    }
  }
  return (
    <div className="photo-source">
      <video ref={video} hidden={!live} muted playsInline autoPlay />
      {live || opening ? (
        <div className="row wrap">
          <button className="btn primary small" disabled={!live} onClick={snap}>
            <Camera />
            {live ? 'Freeze photo' : 'Opening camera…'}
          </button>
          <button className="chip" onClick={close}>
            <CameraOff />
            Cancel camera
          </button>
        </div>
      ) : (
        <>
          <span className="camera-ring">
            <Scan />
          </span>
          <strong>Line up your OP-1 screen</strong>
          <p>
            Move close enough to read the smallest dots. Avoid glare and keep all four corners in the
            picture.
          </p>
          <div className="row wrap">
            <button className="btn primary small" onClick={camera}>
              <Camera />
              Use camera
            </button>
            <button className="chip" onClick={() => input.current?.click()}>
              <ImagePlus />
              Choose photo
            </button>
            <input
              hidden
              ref={input}
              type="file"
              aria-label="OP-1 photo"
              accept="image/png,image/webp,image/jpeg,image/avif"
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!file) return
                const ticket = ++generation.current
                setError('')
                try {
                  const frame = await photoFile(file)
                  if (ticket === generation.current) onFrame(frame)
                } catch (err) {
                  if (ticket === generation.current) setError((err as Error).message)
                }
              }}
            />
          </div>
          <button className="chip" onClick={motion}>
            <Film />
            Compare motion
          </button>
          <small>Camera only · no microphone · local preview</small>
        </>
      )}
      {error && (
        <div role="alert" className="error-message">
          {error}
        </div>
      )}
    </div>
  )
}
export function ScreenCompare({
  movie,
  spec,
  fraction,
  initialCrop = '',
  motion,
  back,
  finish,
}: {
  movie: Movie
  spec: ScreenSpec
  fraction: number
  initialCrop?: string
  motion: () => void
  back: () => void
  finish: () => void
}) {
  const [frame, setFrame] = useState<PanelFrame>()
  const [corners, setCorners] = useState<Corners>(rectangle())
  const [crop, setCrop] = useState(initialCrop)
  const [slide, showSlide] = useState(false)
  const [split, setSplit] = useState(50)
  const [question, update] = useState('What looks different on my screen? Show me one change to try.')
  const [cursor, seek] = useState(fraction)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const seconds = movie.duration * cursor
  const target = useMemo(() => renderTarget(movie, seconds), [movie, seconds])
  const config = useTutor((s) => s.config)
  const busy = useTutor((s) => s.busy)
  const draft = useTutor((s) => s.draft)
  const selected = (photo: PanelFrame) => {
    setFrame(photo)
    setCorners(photo.guess)
    setCrop('')
    setError('')
  }
  const send = async () => {
    if (sending || busy || !crop || !question.trim() || !config?.teacher) return
    setError('')
    setSending(true)
    const response = await ask(question, undefined, {
      displayCheck: { visual: spec, seconds, target: target.url, crop },
    })
    setSending(false)
    if (response) finish()
    else setError(useTutor.getState().error || 'Screen comparison cancelled.')
  }
  const retake = () => {
    setFrame(undefined)
    setCrop('')
    setError('')
    showSlide(false)
  }
  const sourcePixels = frame && sourceWidth(corners, frame.pixels.width, frame.pixels.height)
  const frozenTarget = (
    <div className="display-proof">
      <div className="between">
        <strong>{movie.title} · Example</strong>
        <span>{seconds.toFixed(2)} s</span>
      </div>
      <img alt="Selected example frame" src={target.url} />
      <label>
        <span>{target.cue}</span>
        <input
          aria-label="Example moment"
          type="range"
          value={Math.round(cursor * 1000)}
          min={0}
          max={999}
          step={1}
          onChange={(e) => seek(e.currentTarget.valueAsNumber / 1000)}
          disabled={sending}
        />
      </label>
    </div>
  )
  return (
    <div className="screen-compare">
      <div className="compare-intro between wrap">
        <button className="chip" disabled={sending} onClick={back}>
          <ArrowLeft />
          Back to loop
        </button>
        <strong>
          {crop ? 'Compare the two screens' : !frame ? 'Choose a moment' : 'Frame the display'}
        </strong>
        {frame && (
          <button className="chip" onClick={retake} disabled={sending}>
            <RefreshCcw />
            New photo
          </button>
        )}
      </div>
      {frame && !crop ? (
        <>
          <p>
            {frame.detected ? 'Check the suggested crop. ' : ''}Drag a dot to each corner of the lit
            display. Arrow keys fine-tune a selected dot.
          </p>
          <CornerEditor frame={frame} corners={corners} change={setCorners} />
          <div className="row wrap">
            <button className="chip" onClick={() => setCorners(frame.guess)}>
              <RotateCcw />
              Reset corners
            </button>
            <button className="chip" onClick={() => setCorners(rectangle())}>
              Whole picture
            </button>
            <button
              className="btn primary small"
              onClick={() => {
                try {
                  setCrop(cropPanel(frame.pixels, corners))
                  setError('')
                } catch (err) {
                  setError((err as Error).message)
                }
              }}
            >
              <Crop />
              Preview crop
            </button>
          </div>
          <div className="setting-hint">
            The whole photo stays on this device. Check the crop before sharing anything.
          </div>
        </>
      ) : (
        <>
          {crop && slide ? (
            <div className="display-wipe">
              <div className="between">
                <strong>Example</strong>
                <strong>{frame ? 'My crop' : 'My session'}</strong>
              </div>
              <div className="wipe-images">
                <img alt="My crop" src={crop} />
                <img
                  alt="Example"
                  src={target.url}
                  style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
                />
                <i style={{ left: split + '%' }} />
              </div>
              <input
                aria-label="Reveal example"
                type="range"
                min={0}
                max={100}
                value={split}
                onChange={(e) => setSplit(e.currentTarget.valueAsNumber)}
              />
            </div>
          ) : (
            <div className="display-pair">
              {frozenTarget}
              {crop ? (
                <div className="display-proof">
                  <div className="between">
                    <strong>{frame ? 'My crop' : 'My session'}</strong>
                    <span>{frame ? 'Still photo' : 'Emulator still'}</span>
                  </div>
                  <img src={crop} alt={frame ? 'Photo crop to compare' : 'Emulator still to compare'} />
                  <span className="setting-hint">
                    Compare the symbols and dial values. A moving cursor may be in a different spot.
                  </span>
                </div>
              ) : (
                <PhotoSource onFrame={selected} motion={motion} />
              )}
            </div>
          )}
          {!!crop && (
            <>
              <div className="row wrap">
                <button className="chip" onClick={() => showSlide(!slide)} aria-pressed={slide}>
                  <Eye />
                  {slide ? 'Side by side' : 'Slide to compare'}
                </button>
                {frame && (
                  <button
                    className="chip"
                    disabled={sending}
                    onClick={() => {
                      setCrop('')
                      showSlide(false)
                    }}
                  >
                    <Crop />
                    Adjust corners
                  </button>
                )}
                {sourcePixels && sourcePixels < 160 && (
                  <span className="setting-hint">Small display. A closer photo may help.</span>
                )}
              </div>
              {config?.teacher ? (
                <div className="display-ask">
                  <label>
                    Ask Astra about these two stills
                    <textarea
                      value={question}
                      rows={2}
                      maxLength={1500}
                      disabled={sending}
                      onChange={(e) => update(e.target.value)}
                    />
                  </label>
                  <div className="between wrap">
                    <small>
                      {config.mode === 'chatgpt' ? 'ChatGPT plan' : config.model} receives this question,
                      the example with its settings and the cropped image. No audio, original photo or chat
                      history is attached.
                    </small>
                    {sending ? (
                      <button className="chip" onClick={cancelReview}>
                        Cancel request
                      </button>
                    ) : (
                      <button
                        className="btn primary small"
                        disabled={!question.trim() || busy}
                        onClick={send}
                      >
                        <Send />
                        Send both screens
                      </button>
                    )}
                  </div>
                  {draft.trim() && <small>Your existing chat draft stays in the composer.</small>}
                </div>
              ) : (
                <div className="compare-intro between wrap">
                  <small>Local comparison · images stay in this window.</small>
                  <button
                    className="chip"
                    onClick={() => {
                      finish()
                      panel('settings')
                    }}
                  >
                    Set up Astra
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <div role="alert" className="error-message">
          {error}
        </div>
      )}
    </div>
  )
}
