import { recordAlbum, playAlbum, stopAlbum } from './audio/album'
import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react'
import {
  AudioLines,
  BookOpen,
  Cable,
  Disc3,
  Layers3,
  Music2,
  Radio,
  Settings,
  Square,
  X,
} from 'lucide-react'
import { ReturnCard } from './components/Return'
import { Practice } from './components/Session'
import { Course } from './components/Course'
import { MyTakes, ReviewDialog, CameraDialog, RecordingBar } from './components/Takes'
import { Logo } from './components/Icons'
import { useRadio } from './lib/radio'
import { closeTapeInput, useDevices, toggleTapeInput } from './lib/devices'
import { AttachDialog } from './components/Attach'
import { machine, useMidi } from './instrument/machine'
import { useCapture } from './audio/record'
import { simulationName } from './audio/simulatedInput'
import { rememberTurns } from './instrument/rememberTurns'
import { recentTurn } from './instrument/dialTrace'
import { recentKeys } from './lib/keyHistory'
import { checkProviders, stopSpeech, useTutor } from './lib/teacher'
import { useUI, ui, notify, panel, navigate, setupGlobalKeys } from './lib/ui'
import { useBook } from './lib/progress'
import { useWorkspace } from './lessons/launch'
const Workspace = lazy(() => import('./lessons/Workspace'))
const Dialogs = lazy(() => import('./components/Dialogs').then((m) => ({ default: m.Dialogs })))
const Library = lazy(() => import('./components/Library').then((m) => ({ default: m.Library })))
const VideoDialog = lazy(() => import('./components/Library').then((m) => ({ default: m.VideoDialog })))
const Jam = lazy(() => import('./components/Jam').then((m) => ({ default: m.Jam })))
const nav = [
  ['practice', 'Practice', AudioLines],
  ['course', 'Course', Layers3],
  ['jam', 'Jam', Radio],
  ['library', 'Library', BookOpen],
  ['takes', 'My takes', Disc3],
] as const
function Header() {
  const page = useUI((s) => s.page),
    midi = useMidi()
  return (
    <header className="app-header">
      <div className="header-inner">
        <button className="brand" aria-label="OP1 Academy home" onClick={() => navigate('practice')}>
          <Logo />
          <span>OP1 Academy</span>
        </button>
        <nav aria-label="Main">
          {nav.map(([id, name, Icon]) => (
            <button
              key={id}
              className={page === id ? 'active' : ''}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => {
                if (page !== id) navigate(id)
              }}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="connections">
          <button className={'connect ' + (midi.input ? 'linked' : '')} onClick={() => panel('connect')}>
            <Cable />
            {midi.input || midi.live ? (
              <>
                <i className="online" />
                {midi.remote !== 'off' ? 'CTRL input' : midi.live ? 'Live MIDI' : 'Connected'}
              </>
            ) : (
              'Connect OP-1'
            )}
          </button>
          <button
            className="icon settings-btn"
            aria-label="Settings"
            title="Settings"
            onClick={() => panel('settings')}
          >
            <Settings />
          </button>
        </div>
      </div>
    </header>
  )
}
function TapeRadioStatus() {
  const { band, state, retry } = useRadio()
  if (!band || !state) return <>Radio to Tape</>
  const station = band.stations.find((s) => s.id === state.id)
  return (
    <>
      <span className="tape-station-name" title={station?.name} role="status">
        {state.phase === 'live' ? 'Tape' : state.phase === 'failed' ? 'No signal' : 'Tuning…'} ·{' '}
        {station?.name}
      </span>
      {state.phase === 'failed' && (
        <button className="text-link" onClick={retry}>
          Retry
        </button>
      )}
      <button className="text-link" onClick={() => machine.seek()} aria-label="Seek next station on Tape">
        Seek
      </button>
    </>
  )
}

function Overlays() {
  const lessonScreen = useWorkspace((s) => s.screen)
  const { modal, notice, teacherPrompt, page } = useUI()
  const c = useCapture()
  const tapeInput = useDevices((s) => s.tapeStream)
  const tapeRadio = useDevices((s) => s.radio)
  const isClip = c.options?.guide === 'Camera clip' || c.options?.guide === 'Astra sample'
  useEffect(() => {
    if (!c.preview || !['Astra sample', 'Camera clip', 'Hand check'].includes(c.preview.meta.guide)) return
    if (!useUI.getState().modal) ui({ modal: 'review', reviewId: undefined })
  }, [c.preview?.meta.id])
  const showBar =
    c.busy &&
    c.mode !== 'opening' &&
    (isClip ||
      c.options?.camera ||
      c.options?.guide === 'Cues' ||
      c.options?.guide === 'By ear' ||
      c.options?.lesson === 'album')
  return (
    <>
      {teacherPrompt && (page === 'practice' || page === 'jam') && (
        <div className="experiment">
          <Music2 />
          <span>{teacherPrompt}</span>
          <button
            className="icon"
            aria-label="Dismiss suggestion"
            onClick={() => ui({ teacherPrompt: undefined })}
          >
            <X />
          </button>
        </div>
      )}
      {tapeInput && (
        <div className="tape-input-live">
          <span className="red-dot" />
          {tapeRadio ? (
            <TapeRadioStatus />
          ) : simulationName(tapeInput) ? (
            simulationName(tapeInput) + ' → Tape'
          ) : (
            'Tape input live'
          )}
          <button className="text-link" onClick={closeTapeInput}>
            <Square />
            Stop
          </button>
        </div>
      )}
      {showBar && !modal && (
        <div className="record-floating">
          <RecordingBar />
        </div>
      )}
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button aria-label="Dismiss" className="small-icon" onClick={() => ui({ notice: undefined })}>
            <X />
          </button>
        </div>
      )}
      <Suspense
        fallback={
          <div className="toast" role="status">
            Opening…
          </div>
        }
      >
        {lessonScreen ? (
          <Workspace screen={lessonScreen} />
        ) : modal === 'record' || modal === 'film' || modal === 'import' ? (
          <AttachDialog key={modal} mode={modal} />
        ) : modal === 'review' ? (
          <ReviewDialog />
        ) : modal === 'camera' ? (
          <CameraDialog />
        ) : modal === 'video' ? (
          <VideoDialog />
        ) : modal ? (
          <Dialogs key={modal} id={modal} />
        ) : null}
      </Suspense>
    </>
  )
}
function SyncStatus() {
  const active = useSyncExternalStore(machine.subscribe, () => machine.splitOutput)
  if (!active) return null
  return (
    <div
      className="row wrap"
      role="status"
      style={{ padding: 10, justifyContent: 'center', background: '#fff1db' }}
    >
      <b>PO sync output · clock left, music right</b>
      <button className="chip" onClick={() => machine.setSplitOutput(false)}>
        Restore stereo output
      </button>
    </div>
  )
}
export function App() {
  const page = useUI((s) => s.page)
  const reduced = useBook((s) => s.preferences.reduceMotion)
  useEffect(() => {
    const cleanup = setupGlobalKeys()
    const forget = rememberTurns()
    machine.canRemote = () => {
      const state = useUI.getState()
      return (
        !document.hidden &&
        !state.modal &&
        !document.querySelector('dialog[open]') &&
        (state.page === 'jam' || state.page === 'practice')
      )
    }
    const stop = () => {
      if (useDevices.getState().radio || simulationName(useDevices.getState().tapeStream)) closeTapeInput()
      recentKeys.clear()
      stopSpeech()
      document.querySelectorAll<HTMLMediaElement>('audio,video').forEach((e) => e.pause())
    }
    window.addEventListener('stop-players', stop)
    const hide = () => {
      if (document.hidden) {
        if (machine.splitOutput) machine.setSplitOutput(false)
        recentKeys.clear()
        recentTurn.clear()
        if (useDevices.getState().radio || simulationName(useDevices.getState().tapeStream))
          closeTapeInput()
      }
    }
    document.addEventListener('visibilitychange', hide)
    const trim = setInterval(() => recentKeys.trim(performance.now()), 10_000)
    // Subscribe with the keyboard itself, before lazy Jam and Coach panels mount.
    const unsub = machine.listen((e) => {
      const page = useUI.getState().page
      if (!document.hidden && (page === 'jam' || page === 'practice')) recentKeys.push(e)
      if (e.down && useTutor.getState().speaking) stopSpeech()
    })
    window.addEventListener('stop-players', stopAlbum)
    machine.onMedia = (id) => {
      if (id === 'audioInput') {
        if (useDevices.getState().tapeStream || useDevices.getState().opening) closeTapeInput()
        else if (machine.settings.input[0] === 3) void toggleTapeInput(true)
        else if (machine.settings.input[0] === 4) {
          if (useUI.getState().page !== 'jam' || useUI.getState().jam !== 'tape')
            navigate('jam', { jam: 'tape' })
          requestAnimationFrame(() => {
            const bounce = document.querySelector<HTMLDetailsElement>('.tape-bounce')
            if (bounce) {
              bounce.open = true
              bounce.scrollIntoView({ block: 'center' })
            }
          })
          notify('Output to input · Choose a free track to combine one loop.')
        } else panel('connect')
      } else if (id === 'album') void recordAlbum()
      else if (id === 'playAlbum') void playAlbum()
      else if (id === 'stopAlbum') stopAlbum()
      else panel(id)
    }
    void checkProviders().then(() => {
      const result = new URL(location.href).searchParams.get('signin')
      if (result) {
        history.replaceState(null, '', location.pathname + location.hash)
        if (result === 'ok') {
          panel('settings')
          notify('Connected to ChatGPT.')
        } else notify('Could not complete ChatGPT sign-in. Check Settings and try again.')
      }
    })
    return () => {
      machine.canRemote = () => false
      cleanup()
      forget()
      unsub()
      window.removeEventListener('stop-players', stopAlbum)
      stopAlbum()
      clearInterval(trim)
      recentKeys.clear()
      if (useDevices.getState().opening || useDevices.getState().tapeStream) closeTapeInput()
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('stop-players', stop)
    }
  }, [])
  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reduced)
  }, [reduced])
  return (
    <>
      <Header />
      <SyncStatus />
      <ReturnCard />
      <Suspense
        fallback={
          <main className="page" role="status">
            Opening {page === 'jam' ? 'the studio' : 'the library'}…
          </main>
        }
      >
        {page === 'practice' ? (
          <Practice />
        ) : page === 'course' ? (
          <Course />
        ) : page === 'jam' ? (
          <Jam />
        ) : page === 'library' ? (
          <Library />
        ) : (
          <MyTakes />
        )}
      </Suspense>
      <Overlays />
    </>
  )
}
