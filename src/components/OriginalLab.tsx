import { hosted } from '../lib/storage'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Check,
  Cpu,
  Download,
  FileKey2,
  Focus,
  Film,
  Square,
  HardDrive,
  Power,
  ShieldCheck,
} from 'lucide-react'
import { deviceSizes, LocalGuest, type Phase } from '../instrument/emulator'
import { ScreenRecorder, clipLength, type ScreenFilm } from '../instrument/screenFilm'
import { useMidi } from '../instrument/machine'
import { panelShortcut } from '../instrument/panelKeys'
import type { Movie } from '../instrument/movie'
import { api, quietForMusic } from '../lib/teacher'
import { ScreenInstrument } from './ScreenInstrument'
import './original-lab.css'

type Props = {
  movie: Movie
  back: () => void
  freeze: (image: string) => void
  record: (clip: ScreenFilm) => void
  children: ReactNode
}
type Status = { ready: boolean; release: string }
type Device = keyof typeof deviceSizes
type Step = 'loading' | 'missing' | 'ready' | 'installing' | 'failed' | Phase

function DevicePicker({ item, file, change }: { item: Device; file?: File; change: (f?: File) => void }) {
  const storage = item === 'nand'
  const Icon = storage ? HardDrive : FileKey2
  const [wrong, set] = useState(false)
  return (
    <label className="guest-file">
      <Icon aria-hidden />
      <span>
        <b>{storage ? 'NAND image' : 'Matching OTP'}</b>
        <small>
          {wrong ? 'Incorrect size. ' : ''}
          {storage ? '528 MiB · raw pages with spare area' : '8 KiB · same device'}
        </small>
      </span>
      <span className="chip">
        {file ? (
          <>
            <Check />
            Ready
          </>
        ) : (
          'Choose'
        )}
      </span>
      <input
        type="file"
        aria-label={storage ? 'NAND image' : 'Matching OTP'}
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (!f) return
          const valid = f.size === deviceSizes[item]
          set(!valid)
          change(valid ? f : undefined)
        }}
      />
    </label>
  )
}

/** Sample the same display that is blitted onto the panel. Stopping the
 * emulator is a separate, explicit choice even at the eight-second cap. */
function GuestCapture({
  screen,
  review,
}: {
  screen: HTMLCanvasElement
  review: (clip: ScreenFilm) => void
}) {
  const [taking, start] = useState(false)
  const [elapsed, mark] = useState(0)
  const [film, save] = useState<ScreenFilm>()
  const [error, show] = useState('')
  const stop = useRef<() => void>(() => {})
  const onReview = useRef(review)
  onReview.current = review
  useEffect(() => {
    if (!taking) return
    const recorder = new ScreenRecorder('guest', () => screen.toDataURL('image/jpeg', 0.95))
    const began = performance.now()
    let id = 0
    const finish = (watch: boolean) => {
      cancelAnimationFrame(id)
      start(false)
      try {
        const clip = recorder.finish((performance.now() - began) / 1000)
        if (watch) onReview.current(clip)
        else save(clip)
      } catch (e) {
        show((e as Error).message)
      }
    }
    stop.current = () => finish(true)
    const frame = () => {
      const t = (performance.now() - began) / 1000
      try {
        if (!recorder.push(t)) {
          finish(false)
          return
        }
        mark(Math.floor(10 * t) / 10)
        id = requestAnimationFrame(frame)
      } catch (e) {
        show((e as Error).message)
        start(false)
      }
    }
    frame()
    return () => cancelAnimationFrame(id)
  }, [screen, taking])
  return (
    <>
      {error && (
        <small className="error-message" role="alert">
          {error}
        </small>
      )}
      {taking || film ? (
        <>
          <button
            className="chip"
            disabled={taking && elapsed < 0.2}
            onClick={() => (film ? review(film) : stop.current())}
          >
            {taking ? <Square /> : <Film />}
            {taking && (
              <span
                style={{
                  fontVariantNumeric: 'tabular-nums',
                  fontFamily: 'var(--mono)',
                  display: 'inline-block',
                  width: '10ch',
                  textAlign: 'center',
                }}
              >
                {elapsed.toFixed(1)} / {clipLength} s
              </span>
            )}
            Review loop &amp; stop
          </button>
          <button
            className="chip"
            onClick={() => {
              start(false)
              save(undefined)
            }}
          >
            Discard loop
          </button>
        </>
      ) : (
        <button
          className="chip"
          onClick={() => {
            show('')
            mark(0)
            start(true)
          }}
        >
          <Film /> Record screen loop
        </button>
      )}
    </>
  )
}

function Live({
  phase,
  guest,
  movie,
  screen,
  stop,
  freeze,
  record,
  children,
}: Props & {
  phase: Step
  guest: LocalGuest
  screen: HTMLCanvasElement
  stop: () => void
}) {
  const bridge = useMidi()
  const keys = guest.controls
  const [locked, lock] = useState(false)
  const [com, setCom] = useState(keys.held.has('startup'))
  const [volume, update] = useState(keys.volume)
  const [tilt, setTilt] = useState(0)
  const [dial, select] = useState(0)
  const current = useRef(dial)
  current.current = dial
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const parent = panel.current!
    parent.appendChild(screen)
    return () => screen.remove()
  }, [screen])
  useEffect(() => {
    window.dispatchEvent(new Event('quiet-screen-loops'))
    quietForMusic('original OS', true)
    const release = bridge.rehearse(() => keys.voice, keys.input)
    const reset = () => {
      keys.release()
      lock(false)
      setCom(false)
    }
    const keypress = (event: KeyboardEvent) => {
      const down = event.type === 'keydown'
      if (down && (event.ctrlKey || event.metaKey || event.altKey)) return
      if (event.target instanceof HTMLInputElement && event.code.startsWith('Arrow')) return
      if (['BracketLeft', 'BracketRight'].includes(event.code)) {
        if (down) keys.turn(current.current, event.code === 'BracketLeft' ? -1 : 1)
      } else {
        const id = panelShortcut(event.code)
        if (!id) return
        if (!event.repeat) keys.hold(id, down, 'keyboard:' + event.code)
      }
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('keydown', keypress, true)
    window.addEventListener('keyup', keypress, true)
    window.addEventListener('blur', reset)
    window.addEventListener('stop-players', reset)
    return () => {
      release()
      keys.release()
      window.removeEventListener('keydown', keypress, true)
      window.removeEventListener('keyup', keypress, true)
      window.removeEventListener('blur', reset)
      window.removeEventListener('stop-players', reset)
      quietForMusic('original OS', false)
    }
  }, [bridge, keys])
  const ready = phase === 'playing'
  return (
    <div className="guest-running">
      <div className="between wrap">
        <span className="guest-state" role="status">
          {ready
            ? 'Live screen'
            : phase === 'starting'
              ? 'Starting processor…'
              : 'Waiting for the first frame…'}
        </span>
        <div className="row wrap">
          {ready && <GuestCapture screen={screen} review={record} />}
          <button
            className="chip"
            disabled={!ready}
            onClick={() => {
              const still = screen.toDataURL('image/jpeg', 0.95)
              stop()
              freeze(still)
            }}
          >
            <Focus />
            Freeze screen &amp; stop
          </button>
          <button className="chip" onClick={stop}>
            <Power />
            Stop &amp; clear
          </button>
        </div>
      </div>
      <div className="guest-instrument">
        <div>
          <ScreenInstrument
            movie={movie}
            head={{ playing: true, fraction: 0 }}
            interaction={{
              live: true,
              volume: true,
              hold: keys.hold,
              turn: (i, n) => {
                keys.turn(i, n)
                if (i === 4) update(keys.volume)
                else select(i)
              },
              tap: (id) => {
                if (!/^k[0-3]$/.test(id)) return
                select(+id[1])
                const ref = 'tap:' + performance.now()
                keys.hold(id, true, ref)
                setTimeout(() => keys.hold(id, false, ref), 110)
              },
              pose: (hands, notes) => keys.pose(screen, hands, notes),
            }}
          />
          <div className="row wrap guest-controls">
            {com && (
              <button
                className="chip"
                aria-pressed
                onClick={() => {
                  keys.hold('album', false, 'startup')
                  setCom(false)
                }}
              >
                Release COM
              </button>
            )}
            <button
              className="chip"
              aria-pressed={locked}
              onClick={() => {
                keys.hold('shift', !locked, 'shift-lock')
                lock(!locked)
              }}
            >
              Hold Shift
            </button>
            <label>
              Level{' '}
              <input
                aria-label="Emulated volume"
                type="range"
                min={0}
                max={255}
                value={volume}
                onChange={(e) => {
                  keys.setVolume(e.currentTarget.valueAsNumber)
                  update(keys.volume)
                }}
              />
            </label>
            <label>
              Tilt{' '}
              <input
                aria-label="Emulated tilt"
                type="range"
                min={-90}
                max={90}
                value={tilt}
                onChange={(e) => {
                  const n = e.currentTarget.valueAsNumber
                  keys.tilt(n)
                  setTilt(n)
                }}
              />
            </label>
          </div>
          <p className="setting-hint">
            Hold keys together. Drag or scroll a dial to turn it. Click to press. Brackets [ ] turn the{' '}
            {['blue', 'green', 'white', 'orange'][dial]} dial.
            {bridge.input ? ' MIDI input plays this panel only.' : ''}
          </p>
          <p className="setting-hint">
            Closing clears all changes. Freeze a frame or record up to eight seconds of the display for
            comparison. No audio is captured.
          </p>
        </div>
        <div>
          <div ref={panel} className="guest-display" />
          <h4>Example · {movie.title}</h4>
          {children}
        </div>
      </div>
    </div>
  )
}

export function OriginalLab(props: Props) {
  if (hosted)
    return (
      <p>
        The optional original OS emulator runs in the local installation. The simulated OP-1 and
        demonstrations are available here.
      </p>
    )
  return <LocalLab {...props} />
}
function LocalLab(props: Props) {
  const [step, stage] = useState<Step>('loading')
  const [error, show] = useState('')
  const [nand, setImage] = useState<File>()
  const [otp, setId] = useState<File>()
  const [sound, hear] = useState(true)
  const [com, toggle] = useState(false)
  const [guest] = useState(
    () =>
      new LocalGuest({
        stage,
        fault: (m) => {
          stage('failed')
          show(m)
          setImage(undefined)
          setId(undefined)
        },
      }),
  )
  const [screen] = useState(() => {
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 200
    c.setAttribute('aria-label', 'Emulated OP-1 screen')
    c.setAttribute('role', 'img')
    return c
  })
  useEffect(() => {
    let active = true
    api<Status>('emulator')
      .then(({ ready }) => {
        if (active) stage(ready ? 'ready' : 'missing')
      })
      .catch(() => {
        if (active) {
          stage('failed')
          show('Restart the local Academy server to check this installation.')
        }
      })
    const hide = () => {
      guest.close()
      setImage(undefined)
      setId(undefined)
      stage('ready')
    }
    window.addEventListener('pagehide', hide)
    return () => {
      active = false
      guest.close()
      window.removeEventListener('pagehide', hide)
    }
  }, [guest])
  const install = async () => {
    stage('installing')
    show('')
    try {
      const { ready } = await api<Status>('emulator', { install: true })
      stage(ready ? 'ready' : 'missing')
    } catch (e) {
      stage('failed')
      show(e instanceof Error ? e.message : 'Could not install the engine.')
    }
  }
  const stop = () => {
    guest.close()
    screen.getContext('2d')?.clearRect(0, 0, 400, 200)
    setImage(undefined)
    setId(undefined)
    toggle(false)
    stage('verified')
  }
  if (step === 'starting' || step === 'booting' || step === 'playing')
    return <Live {...props} guest={guest} screen={screen} phase={step} stop={stop} />
  const pending = step === 'loading' || step === 'installing' || step === 'checking'
  return (
    <div className="guest-setup">
      <div>
        <div className="row guest-id">
          <Cpu />
          Experimental · original OP-1
        </div>
        <h4>Try the same move in your own OS.</h4>
        <p>
          Use a temporary copy of the instrument with{' '}
          <a href="https://github.com/op1emu/op1emu" rel="noopener noreferrer" target="_blank">
            op1emu
          </a>
          . You need two compatible files from your own device. A Tape backup or firmware update won’t work.
        </p>
        <p>
          All lessons and screen demos work without this. The emulator can run slowly or behave differently
          from hardware. External inputs and USB storage are unavailable here.
        </p>
        <div className="guest-private">
          <ShieldCheck />
          <span>
            The device files stay in this browser session. Nothing is written back, saved in backups or
            shared with Astra.
          </span>
        </div>
        <div className="guest-actions" aria-live="polite">
          {step === 'loading' ? (
            'Checking this computer…'
          ) : step === 'installing' ? (
            'Downloading and verifying the engine…'
          ) : step === 'checking' ? (
            'Running a short program without device files…'
          ) : step === 'verified' ? (
            <>
              <div className="row guest-ready">
                <Check />
                Processor test passed
              </div>
              <DevicePicker item="nand" file={nand} change={setImage} />
              <DevicePicker item="otp" file={otp} change={setId} />
              <div className="row wrap">
                <label>
                  <input type="checkbox" checked={sound} onChange={(e) => hear(e.currentTarget.checked)} />{' '}
                  Stereo sound
                </label>
                <label>
                  <input type="checkbox" checked={com} onChange={(e) => toggle(e.currentTarget.checked)} />{' '}
                  Hold COM at power-on
                </label>
              </div>
              <button
                className="btn small primary"
                disabled={!otp || !nand}
                onClick={() => {
                  if (otp && nand) void guest.boot({ nand, otp }, screen, sound, com)
                }}
              >
                <Power />
                Start temporary session
              </button>
            </>
          ) : (
            <>
              {error && <p role="alert">{error}</p>}
              <div className="row wrap">
                {(step === 'ready' || step === 'failed') && (
                  <button
                    className="btn small primary"
                    onClick={() => {
                      show('')
                      guest.test()
                    }}
                  >
                    Test engine
                  </button>
                )}
                {(step === 'missing' || step === 'failed') && (
                  <button className="btn small" onClick={install}>
                    <Download />
                    {step === 'failed' ? 'Repair' : 'Install'} engine · 32 MB
                  </button>
                )}
              </div>
              <span className="setting-hint">
                {step === 'ready'
                  ? 'Engine installed. Run the browser test before selecting files.'
                  : 'Optional download from GitHub. About 75 MB on disk. No OP-1 firmware included.'}
              </span>
            </>
          )}
        </div>
        <button className="chip" onClick={props.back}>
          <ArrowLeft />
          {pending ? 'Back to example' : 'Back to ' + props.movie.title}
        </button>
      </div>
      <div>{props.children}</div>
    </div>
  )
}
