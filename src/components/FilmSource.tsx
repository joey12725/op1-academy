import { useEffect, useState, useRef } from 'react'
import { ArrowLeft, Camera, Clapperboard, Focus, RefreshCcw, Square, Video } from 'lucide-react'
import { clipLength, panelReader, ScreenRecorder, type ScreenFilm } from '../instrument/screenFilm'
import { readPanel, type PanelFrame } from '../instrument/panelPhoto'
import { rectangle, type Corners } from '../instrument/panelCrop'
import { getBook } from '../lib/progress'
import { capture, stopTracks } from '../audio/record'
import { CornerEditor } from './ScreenCompare'

export function FilmSource({ back, accept }: { back: () => void; accept: (clip: ScreenFilm) => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const stream = useRef<MediaStream | undefined>(undefined)
  const url = useRef('')
  const version = useRef(0)
  const raf = useRef(0)
  const [state, step] = useState<'choose' | 'opening' | 'ready' | 'crop' | 'record'>('choose')
  const [error, show] = useState('')
  const [first, freeze] = useState<PanelFrame>()
  const [corners, adjust] = useState<Corners>(rectangle())
  const [elapsed, clock] = useState(0)
  const [duration, total] = useState(0)
  const [start, seek] = useState(0)
  const [seeking, waiting] = useState(false)
  const [local, file] = useState(false)
  const finish = useRef<() => void>(() => {})
  const release = () => {
    version.current++
    cancelAnimationFrame(raf.current)
    const v = ref.current
    if (v) {
      v.pause()
      v.onloadeddata = null
      v.onerror = null
      v.onended = null
      v.onseeked = null
      v.srcObject = null
      v.removeAttribute('src')
      v.load()
    }
    stopTracks(stream.current)
    stream.current = undefined
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = ''
    finish.current = () => {}
  }
  const clear = (message = '') => {
    release()
    step('choose')
    freeze(undefined)
    clock(0)
    seek(0)
    total(0)
    waiting(false)
    show(message)
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) clear('Recording stopped when the app was hidden.')
    }
    const end = () => clear()
    window.addEventListener('pagehide', end)
    window.addEventListener('stop-players', end)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('pagehide', end)
      window.removeEventListener('stop-players', end)
      document.removeEventListener('visibilitychange', hide)
      release()
    }
  }, [])
  const open = async (original?: File) => {
    if (capture.busy) {
      show('Finish recording your take first.')
      return
    }
    clear()
    file(Boolean(original))
    step('opening')
    const ticket = version.current,
      v = ref.current!
    v.muted = true
    v.onloadeddata = () => {
      if (version.current !== ticket) return
      if (original && Number.isFinite(v.duration)) total(v.duration)
      step('ready')
    }
    v.onerror = () => {
      if (version.current === ticket) clear('This browser could not open the video. Try MP4 or WebM.')
    }
    if (original) {
      if (original.type && !original.type.startsWith('video/')) {
        clear('Choose a video of your display.')
        return
      }
      url.current = URL.createObjectURL(original)
      v.src = url.current
      return
    }
    try {
      const id = getBook().preferences.cameraId
      const media = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          ...(id ? { deviceId: { ideal: id } } : { facingMode: { ideal: 'environment' } }),
        },
      })
      if (ticket !== version.current || document.hidden) {
        stopTracks(media)
        return
      }
      stream.current = media
      v.srcObject = media
      await v.play()
    } catch {
      if (ticket === version.current)
        clear('The camera is unavailable. Check browser permission or choose a local video.')
    }
  }
  function frame() {
    const v = ref.current!
    try {
      const image = readPanel(v, v.videoWidth, v.videoHeight)
      freeze(image)
      adjust(image.guess)
      step('crop')
      show('')
    } catch (e) {
      show((e as Error).message)
    }
  }
  async function record() {
    const v = ref.current!,
      ticket = version.current
    try {
      const read = panelReader(v.videoWidth, v.videoHeight, corners)
      const recorder = new ScreenRecorder(local ? 'file' : 'camera', () => read(v))
      const startAt = v.currentTime
      let t = 0
      const stop = () => {
        if (ticket !== version.current) return
        try {
          const result = recorder.finish(t)
          release()
          accept(result)
        } catch (e) {
          clear((e as Error).message)
        }
      }
      finish.current = stop
      v.onended = stop
      step('record')
      freeze(undefined)
      show('')
      recorder.push(0)
      if (local) await v.play()
      if (ticket !== version.current) return
      const before = performance.now()
      let last = -1
      const tick = (now: number) => {
        if (ticket !== version.current) return
        t = Math.max(0, v.currentTime - startAt)
        try {
          if (now - before > (clipLength + 6) * 1000 || v.ended || !recorder.push(t)) {
            stop()
            return
          }
          if (Math.floor(t * 10) !== last) {
            clock(t)
            last = Math.floor(t * 10)
          }
          raf.current = requestAnimationFrame(tick)
        } catch (e) {
          clear((e as Error).message)
        }
      }
      raf.current = requestAnimationFrame(tick)
    } catch (e) {
      if (ticket === version.current) clear((e as Error).message)
    }
  }
  return (
    <div className="film-source">
      <div className="between wrap">
        <button
          className="chip"
          onClick={() => {
            release()
            back()
          }}
        >
          <ArrowLeft />
          Back
        </button>
        <strong>
          {state === 'record'
            ? 'Recording the display'
            : local && state !== 'choose'
              ? 'Local video'
              : 'Screen motion'}
        </strong>
        {state !== 'choose' && (
          <button className="chip" onClick={() => clear()}>
            <RefreshCcw />
            Cancel
          </button>
        )}
      </div>
      {state === 'choose' && (
        <div className="film-start">
          <span className="camera-ring">
            <Video />
          </span>
          <h4>Show what changes</h4>
          <p>
            Keep the camera steady with the display in view. Choose four corners, then move the OP-1
            controls. Up to eight seconds of the cropped screen stay here.
          </p>
          <div className="row wrap">
            <button className="btn primary small" onClick={() => open()}>
              <Camera />
              Open camera
            </button>
            <button className="chip" onClick={() => picker.current?.click()}>
              <Clapperboard />
              Use video file
            </button>
            <input
              ref={picker}
              type="file"
              hidden
              aria-label="Display video"
              accept="video/*"
              onChange={(e) => {
                const f = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (f) void open(f)
              }}
            />
          </div>
        </div>
      )}
      {state === 'opening' && <p role="status">{local ? 'Opening video…' : 'Opening camera…'}</p>}
      {state === 'ready' && (
        <p>
          {local
            ? 'Choose the first moment you want to compare.'
            : 'Get close to the display, avoid reflections and keep the camera in place.'}
        </p>
      )}
      <video
        muted
        playsInline
        preload="auto"
        ref={ref}
        aria-label="Display source"
        hidden={state !== 'record' && state !== 'ready'}
      />
      {state === 'ready' && (
        <>
          {local && duration > 0.2 && (
            <label>
              Start at {start.toFixed(2)} s
              <input
                type="range"
                aria-label="Start of display video"
                min={0}
                max={Math.max(0, duration - 0.2)}
                step={0.02}
                value={start}
                onChange={(e) => {
                  const n = e.currentTarget.valueAsNumber,
                    v = ref.current!
                  seek(n)
                  waiting(true)
                  v.onseeked = () => waiting(false)
                  v.currentTime = n
                }}
              />
            </label>
          )}
          <button className="btn primary small" disabled={seeking} onClick={frame}>
            <Focus />
            Frame the display
          </button>
        </>
      )}
      {state === 'crop' && first && (
        <>
          <p>Drag the four dots onto the lit corners. The same crop applies to every frame.</p>
          <CornerEditor frame={first} corners={corners} change={adjust} />
          <div className="between wrap">
            <div className="row wrap">
              <button className="chip" onClick={() => step('ready')}>
                Reframe
              </button>
              <button className="chip" onClick={() => adjust(first.guess)}>
                Reset corners
              </button>
              <button className="chip" onClick={() => adjust(rectangle())}>
                Whole picture
              </button>
            </div>
            <button className="btn primary small" onClick={record}>
              <Video />
              {local ? 'Capture selection' : 'Record display'}
            </button>
          </div>
        </>
      )}
      {state === 'record' && (
        <div className="between wrap">
          <strong aria-live="off">
            {elapsed.toFixed(1)} / {clipLength} s
          </strong>
          <button className="btn primary small" onClick={() => finish.current()} disabled={elapsed < 0.2}>
            <Square />
            Stop and review
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="error-message">
          {error}
        </div>
      )}
      <p className="setting-hint">
        No sound is recorded. Nothing is sent until you select and review specific frames.
      </p>
    </div>
  )
}
