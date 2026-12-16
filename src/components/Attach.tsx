import { inputBus, disconnectInput } from '../audio/inputBus'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, AudioLines, Camera, FolderOpen, RefreshCw, Video } from 'lucide-react'
import { captureError, openInput, stopTracks, useCapture } from '../audio/record'
import { useRadio } from '../lib/radio'
import { listDevices, useDevices } from '../lib/devices'
import { getBook, prefs, useBook } from '../lib/progress'
import { clamp } from '../lib/music'
import { lessonById } from '../course/course'
import { useUI, ui, panel } from '../lib/ui'
import { useTutor, stopSpeech } from '../lib/teacher'
import { transport } from '../lib/transport'
import { engine } from '../audio/engine'
import { simulatedInput } from '../audio/simulatedInput'
import { SimulatedOptions, SimulatedPreview } from './SimulatedInput'
import { DiskButton } from './Op1Disk'
import { DialogBox } from './Controls'
import { TakePreview } from './Takes'

export function SourcePicker({
  value,
  onChange,
  camera = false,
  virtual = true,
  disabled = false,
  radio = false,
}: {
  radio?: boolean
  value: string
  onChange: (value: string) => void
  camera?: boolean
  virtual?: boolean
  disabled?: boolean
}) {
  const { inputs, cameras } = useDevices()
  const stationPlace = useRadio((s) => s.band?.place.name)
  const cameraId = useBook((s) => s.preferences.cameraId)
  const [listing, setListing] = useState(false)
  const [issue, setIssue] = useState('')
  const ticket = useRef(0)
  useEffect(() => {
    void listDevices().catch(() => {})
    return () => {
      ticket.current++
    }
  }, [])
  const list = async () => {
    const request = ++ticket.current
    setListing(true)
    setIssue('')
    try {
      const s = await openInput('default')
      try {
        if (request !== ticket.current) return
        await listDevices()
        const port = useDevices.getState().inputs.find((d) => /\bop[- ]?1\b/i.test(d.label))
        if (request === ticket.current && port) onChange(port.deviceId)
      } finally {
        stopTracks(s)
      }
    } catch (e) {
      if (request === ticket.current) setIssue(captureError(e))
    } finally {
      if (request === ticket.current) setListing(false)
    }
  }
  return (
    <div className="stack input-picker">
      <label className="field">
        Record from
        <select disabled={disabled || listing} value={value} onChange={(e) => onChange(e.target.value)}>
          {virtual && <option value="">Virtual OP-1 · no mic</option>}
          {radio && (
            <option value="practice-radio">
              {stationPlace ? 'World radio · ' + stationPlace : 'Practice radio · original loops'}
            </option>
          )}
          <SimulatedOptions />
          <option value="default">Default audio input · mic or line in</option>
          {value &&
            value !== 'default' &&
            value !== 'practice-radio' &&
            !simulatedInput(value) &&
            !inputs.some((v) => v.deviceId === value) && <option value={value}>Saved audio input</option>}
          {inputs
            .filter((d) => d.deviceId !== 'default')
            .map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || 'Audio input ' + (i + 1)}
              </option>
            ))}
        </select>
      </label>
      <SimulatedPreview id={value} key={value} disabled={disabled} />
      {!disabled && value !== 'practice-radio' && !simulatedInput(value) && (
        <button className="text-link" disabled={listing} onClick={list}>
          <RefreshCw />
          {listing ? 'Finding inputs…' : 'Allow audio and find USB OP-1'}
        </button>
      )}
      {camera && (
        <label className="field">
          Camera
          <select
            disabled={disabled}
            value={cameraId}
            onChange={(e) => prefs({ cameraId: e.target.value })}
          >
            <option value="">Default camera</option>
            {cameras.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || 'Camera ' + (i + 1)}
              </option>
            ))}
          </select>
        </label>
      )}
      {issue && (
        <p role="alert" className="error-message">
          {issue}
        </p>
      )}
    </div>
  )
}

export function Level({ stream }: { stream?: MediaStream }) {
  const [level, setLevel] = useState(0)
  useEffect(() => {
    if (!stream) return
    const c = engine.start(),
      src = inputBus(c, stream),
      fft = c.createAnalyser()
    src.connect(fft)
    const data = new Float32Array(512)
    const timer = setInterval(() => {
      fft.getFloatTimeDomainData(data)
      const peak = data.reduce((a, n) => Math.max(a, Math.abs(n)), 0)
      setLevel(clamp((60 + 20 * Math.log10(peak || 0.000001)) / 60))
    }, 65)
    return () => {
      clearInterval(timer)
      disconnectInput(src, fft)
      fft.disconnect()
    }
  }, [stream])
  if (!stream) return null
  return (
    <div className="row">
      <AudioLines />
      <div
        className="input-meter"
        role="meter"
        aria-label="Recording input"
        aria-valuenow={Math.round(level * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <i style={{ width: level * 100 + '%', background: level > 0.97 ? '#ee612c' : undefined }} />
      </div>
      <span className="micro">{level > 0.97 ? 'Hot' : level > 0.05 ? 'Signal' : 'Quiet'}</span>
    </div>
  )
}
export const fileTypes = 'audio/*,.aif,.aiff,.aifc,.wav,.mp3,.webm,.m4a,.ogg,.flac'
export function AttachDialog({ mode }: { mode: 'record' | 'film' | 'import' }) {
  const c = useCapture()
  const camera = mode === 'film',
    file = mode === 'import'
  const jam = useUI((s) => s.page === 'jam')
  const [source, setSource] = useState(
    () =>
      useUI.getState().clipSource ??
      (getBook().preferences.audioId ||
        useDevices.getState().inputs.find((d) => /\bop[- ]?1\b/i.test(d.label))?.deviceId ||
        (camera ? '' : 'default')),
  )
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const started = useRef(false),
    mounted = useRef(true)
  const preview = useRef<HTMLVideoElement>(null)
  const guide = camera ? 'Camera clip' : 'Astra sample'
  const courseId = useUI((s) => s.workshop?.id ?? s.arrangeLesson)
  const l = lessonById(courseId ?? getBook().lessonId)
  const free = (jam || useUI.getState().independent) && !courseId
  const project = free ? undefined : l.project,
    lesson = free ? 'jam' : l.id
  useEffect(() => {
    if (preview.current && c.videoStream) preview.current.srcObject = c.videoStream
  }, [c.videoStream])
  useEffect(
    () => () => {
      mounted.current = false
      if (!started.current && c.busy && c.options?.guide === guide) c.cancel()
    },
    [],
  )
  const open = async () => {
    stopSpeech()
    transport.stop()
    setError('')
    const ready = await c.arm({
      lesson,
      project,
      source,
      camera,
      guide,
      intent: useTutor.getState().draft || guide,
      maxSeconds: camera ? 45 : 90,
    })
    if (ready && mounted.current) {
      void listDevices().catch(() => {})
      if (!camera) begin()
    } else if (mounted.current) setError(c.error || 'Recording canceled.')
  }
  const begin = () => {
    started.current = true
    c.begin()
    if (c.recording) panel()
    else setError(c.error)
  }
  const importFile = async (audio?: File) => {
    if (!audio) return
    setLoading(true)
    setError('')
    try {
      await c.importAudio(audio, audio.name.replace(/\.[^.]+$/, ''), lesson, project)
      if (mounted.current) ui({ modal: 'review', reviewId: undefined })
    } catch (e) {
      setError(
        e instanceof DOMException
          ? 'Could not decode that audio. Try an uncompressed AIFF or WAV.'
          : captureError(e),
      )
    } finally {
      setLoading(false)
    }
  }
  return (
    <DialogBox
      title={file ? 'Import a sound' : camera ? 'Record a camera clip' : 'Record a sample'}
      sub="Ask Astra"
    >
      {c.preview ? (
        <>
          <p>Save or discard your last recording first.</p>
          <TakePreview />
        </>
      ) : file ? (
        <>
          <p>
            Open up to six minutes of music and choose the part to share. Try a WAV, MP3 or AIFF from the
            OP-1’s Disk mode.
          </p>
          <div className="row">
            <DiskButton disabled={loading} />
          </div>
          <label className="field">
            <span className="row">
              <FolderOpen />
              {loading ? 'Opening audio…' : 'Choose audio'}
            </span>
            <input
              type="file"
              disabled={loading}
              accept={fileTypes}
              onChange={(e) => {
                void importFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
        </>
      ) : (
        <>
          <p>
            {camera
              ? 'Frame the keys, your hands or the screen. Leave faces and private details out. Record up to 45 seconds, then choose whether to include still frames.'
              : 'Play the OP-1 over USB audio, plug in a line input or sample something in the room. Stop whenever you like, up to 90 seconds.'}
          </p>
          <SourcePicker value={source} onChange={setSource} disabled={c.busy} camera={camera} />
          {camera && (
            <video
              className="camera-setup"
              muted
              autoPlay
              playsInline
              hidden={!c.videoStream}
              ref={preview}
            />
          )}
          {c.mode === 'armed' ? (
            <>
              <Level stream={c.liveSource} />
              <div className="row wrap">
                <button className="btn primary" onClick={begin}>
                  <Video />
                  Start clip
                </button>
                <button className="btn" onClick={() => c.cancel()}>
                  Change inputs
                </button>
              </div>
            </>
          ) : (
            <button className="btn primary" disabled={c.busy} onClick={open}>
              {c.busy ? (
                'Opening input…'
              ) : camera ? (
                <>
                  <Camera />
                  Preview camera
                </>
              ) : (
                <>
                  <span className="rec-dot" />
                  Start recording
                </>
              )}
            </button>
          )}
          {!camera && !c.busy && (
            <button className="text-link" onClick={() => panel('import')}>
              <FolderOpen />
              Import an audio file
              <ArrowRight />
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      <p className="micro">
        You’ll get a local replay first. Only Send shares your recording with the teacher.
      </p>
    </DialogBox>
  )
}
