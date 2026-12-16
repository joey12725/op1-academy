import { useEffect, useState, useRef } from 'react'
import {
  AudioLines,
  Cable,
  ExternalLink,
  FileAudio,
  MonitorPlay,
  Play,
  Scissors,
  Square,
  Trash2,
} from 'lucide-react'
import {
  chooseLine,
  forgetLoop,
  lineData,
  lineLimit,
  lineName,
  openLine,
  recordTabLoop,
  saveLoop,
  useAux,
  type LoopData,
} from '../audio/auxiliary'
import { captureTab } from '../lessons/media'
import { decode } from '../audio/files'
import { engine } from '../audio/engine'
import { captureError, getTake, stopTracks } from '../audio/record'
import { parseYoutube } from '../lib/video'
import { useBook } from '../lib/progress'
import { useSampling, closeSampler } from '../lib/samplerInput'
import { closeTapeInput, setPort, setSamplerMic, setSamplerUSB, useDevices } from '../lib/devices'
import { useMachine } from '../instrument/machine'
import { useRadio } from '../lib/radio'
import { inputBus } from '../audio/inputBus'
import { thresholdDb } from '../audio/sampling'
import { quietForMusic, stopSpeech } from '../lib/teacher'
import { SourcePicker } from './Attach'
import { ClipEditor } from './Excerpt'
import { RadioTuner } from './RadioTuner'
import type { Crop } from './Waveform'
import { Sampler } from '../studio/Sampler'
import type { OpenPort } from '../lib/devices'

type Draft = { name: string; data: LoopData; range: Crop }
type Recording = Awaited<ReturnType<typeof recordTabLoop>>
function LineSource({ disabled }: { disabled: boolean }) {
  const aux = useAux()
  const input = useRef<HTMLInputElement>(null)
  const takes = useBook((s) => s.takes)
  const [link, paste] = useState('')
  const [youtube, showYoutube] = useState(false)
  const video = parseYoutube(link)
  const [draft, edit] = useState<Draft>()
  const [error, fail] = useState('')
  const [note, confirm] = useState('')
  const [busy, wait] = useState('')
  const [seconds, update] = useState<number>()
  const [preview, listen] = useState(false)
  const [remove, askRemove] = useState(false)
  const listening = useRef<OpenPort | undefined>(undefined)
  const recording = useRef<Recording | undefined>(undefined)
  const interval = useRef<number | undefined>(undefined)
  const serial = useRef(0)
  const locked = disabled || !!busy || seconds !== undefined
  const stop = () => {
    const l = listening.current
    if (!l) return
    listening.current = undefined
    l.stop()
    quietForMusic('line-loop', false)
    listen(false)
  }
  const cancel = () => {
    serial.current++
    stop()
    clearInterval(interval.current)
    const r = recording.current
    recording.current = undefined
    if (r) void r.stop().catch(() => {})
    quietForMusic('line-capture', false)
    update(undefined)
    wait('')
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    window.addEventListener('stop-players', cancel)
    document.addEventListener('visibilitychange', hide)
    return () => {
      window.removeEventListener('stop-players', cancel)
      document.removeEventListener('visibilitychange', hide)
      cancel()
    }
  }, [])
  const operation = async (label: string, job: (current: () => boolean) => Promise<void>) => {
    stop()
    const ticket = ++serial.current
    const current = () => serial.current === ticket
    fail('')
    confirm('')
    askRemove(false)
    wait(label)
    try {
      await job(current)
    } catch (e) {
      if (!current()) return
      fail(
        e instanceof DOMException && e.name === 'QuotaExceededError'
          ? 'Storage is full. Free some space or use a shorter loop.'
          : e instanceof DOMException && e.name === 'NotAllowedError'
            ? 'Tab sharing was cancelled. You can also load an audio file.'
            : captureError(e),
      )
    } finally {
      if (current()) wait('')
    }
  }
  function prepare(data: LoopData, name: string) {
    const end = Math.min(lineLimit, data.mono.length / data.rate)
    if (end < 0.1) throw Error('Choose a longer sound.')
    edit({ data, name, range: { start: 0, end } })
  }
  async function load(blob: Blob, name: string, current: () => boolean) {
    if (blob.size > 150e6) throw Error('Choose a file under 150 MB.')
    let data
    try {
      data = await decode(engine.start(), blob)
    } catch {
      throw Error('No readable audio. Try a WAV or MP3, or capture the playing tab.')
    }
    if (current()) prepare(data, name)
  }
  function finish() {
    const r = recording.current
    if (!r) return
    recording.current = undefined
    clearInterval(interval.current)
    update(undefined)
    void operation('Preparing audio…', async (current) => {
      const file = await r.stop().finally(() => quietForMusic('line-capture', false))
      if (!current()) return
      if (file.size < 100) throw Error('No sound captured. Turn on “Share tab audio” and play the video.')
      await load(file, video ? 'YouTube · ' + video.id : 'Tab audio', current)
    })
  }
  function record() {
    closeSampler()
    stopSpeech()
    void operation('Waiting for the audio tab…', async (current) => {
      const c = engine.start()
      const stream = await captureTab()
      if (!current()) {
        stopTracks(stream)
        return
      }
      try {
        const r = await recordTabLoop(c, stream)
        if (!current()) {
          await r.stop()
          return
        }
        recording.current = r
        quietForMusic('line-capture', true)
        update(0)
        const ended = () => {
          if (recording.current === r) finish()
        }
        for (const track of stream.getTracks()) track.addEventListener('ended', ended, { once: true })
        interval.current = window.setInterval(() => {
          update(r.elapsed)
          if (r.elapsed >= lineLimit) ended()
        }, 250)
        if (stream.getAudioTracks()[0]?.readyState === 'ended') ended()
      } catch (e) {
        stopTracks(stream)
        throw e
      }
    })
  }
  function connected(saved: boolean) {
    if (useDevices.getState().tapeSource !== undefined) closeTapeInput()
    setPort(1)
    confirm(
      saved
        ? 'Connected to line in. Press Mic on a sampler to hear the loop.'
        : 'Connected for this visit. Browser storage is full.',
    )
  }
  return (
    <div className="stack line-source">
      <div className="radio-location">
        <Cable />
        <div>
          <strong>{lineName(aux)}</strong>
          <span className="micro">
            Line in · {aux.choice === 'local' ? aux.clip?.duration.toFixed(1) : '2.0'} s loop
          </span>
        </div>
        <button
          type="button"
          className="chip"
          disabled={locked}
          onClick={() => {
            if (preview) {
              stop()
              return
            }
            closeSampler()
            stopSpeech()
            void operation('Opening…', async (current) => {
              const c = engine.start()
              const port = await openLine(c)
              if (!current()) {
                port.stop()
                return
              }
              const out = c.createGain()
              out.gain.value = 0.6
              inputBus(c, port.stream).connect(out)
              out.connect(engine.listeningBus)
              listening.current = {
                stream: port.stream,
                stop() {
                  port.stop()
                  out.disconnect()
                },
              }
              quietForMusic('line-loop', true)
              listen(true)
            })
          }}
        >
          {preview ? (
            <>
              <Square />
              Stop loop
            </>
          ) : (
            <>
              <Play />
              Preview loop
            </>
          )}
        </button>
      </div>
      {!draft && (
        <div className="row wrap">
          <button
            type="button"
            className="btn ink small"
            disabled={locked}
            onClick={() => input.current?.click()}
          >
            <FileAudio />
            Load MP3 or audio
          </button>
          <input
            ref={input}
            type="file"
            hidden
            accept="audio/*,video/mp4,video/webm,.mp3,.wav,.ogg,.m4a,.aif,.aiff,.flac"
            aria-label="Load line-in audio file"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f)
                void operation('Reading sound…', (current) =>
                  load(f, f.name.replace(/\.[^.]+$/, ''), current),
                )
            }}
          />
          <button
            type="button"
            className="chip"
            aria-expanded={youtube}
            disabled={locked}
            onClick={() => {
              stop()
              showYoutube(!youtube)
            }}
          >
            <MonitorPlay />
            YouTube or tab
          </button>
          {!!takes.length && (
            <select
              aria-label="Use a take for line in"
              value=""
              disabled={locked}
              onChange={(e) => {
                const t = takes.find((t) => t.id === e.target.value)
                if (t)
                  void operation('Reading take…', async (current) => {
                    const blob = await getTake(t.id)
                    if (!blob) throw Error('That take is unavailable.')
                    await load(blob, t.name, current)
                  })
              }}
            >
              <option disabled value="">
                From a take…
              </option>
              {takes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {youtube && !draft && (
        <div className="tool-inset stack">
          <label className="field">
            YouTube link
            <input
              type="url"
              disabled={locked}
              value={link}
              onChange={(e) => paste(e.target.value)}
              placeholder="Paste a link or use an open tab"
            />
          </label>
          {link.trim() && !video && <p className="micro">Paste a YouTube watch, share or Shorts link.</p>}
          {video && (
            <a
              className="text-link"
              href={
                'https://www.youtube.com/watch?v=' +
                video.id +
                (video.start ? '&t=' + video.start + 's' : '')
              }
              target="_blank"
              rel="noreferrer"
            >
              Open video in a new tab <ExternalLink />
            </a>
          )}
          {seconds === undefined ? (
            <>
              <p className="small">
                Play the part in another tab, then choose it here with <b>Share tab audio</b> on. You can
                trim the recording before it loops.
              </p>
              <button type="button" className="btn small ink" disabled={locked} onClick={record}>
                <AudioLines />
                Capture tab audio
              </button>
            </>
          ) : (
            <div className="row wrap">
              <span className="red-dot" />
              <b role="timer">{Math.floor(seconds)} s</b>
              <button type="button" className="btn small danger" onClick={finish}>
                <Square />
                Stop &amp; trim
              </button>
              <button type="button" className="chip" onClick={cancel}>
                Cancel
              </button>
            </div>
          )}
          <p className="micro">
            Use desktop Chrome or Edge. Your browser asks to share the tab. Only its sound is used. Stops at
            ten minutes.
          </p>
        </div>
      )}
      {busy && (
        <p role="status" className="small">
          {busy}
        </p>
      )}
      {draft && (
        <div className="tool-inset stack">
          <label className="field">
            Loop name
            <input
              maxLength={72}
              value={draft.name}
              onChange={(e) => edit({ ...draft, name: e.target.value })}
            />
          </label>
          <ClipEditor
            data={draft.data}
            range={draft.range}
            seconds={draft.data.mono.length / draft.data.rate}
            limit={lineLimit}
            change={(range) => edit(range ? { ...draft, range } : undefined)}
          />
          <div className="row wrap">
            <button
              className="btn ink small"
              disabled={locked}
              type="button"
              onClick={() => {
                void operation('Saving loop…', async (current) => {
                  const saved = await saveLoop(draft.name, draft.data, draft.range)
                  if (current()) {
                    edit(undefined)
                    connected(saved)
                    showYoutube(false)
                  }
                })
              }}
            >
              Use loop
            </button>
            <button
              type="button"
              className="chip"
              disabled={locked}
              onClick={() => {
                edit(undefined)
                fail('')
              }}
            >
              Cancel
            </button>
          </div>
          <p className="micro">
            This replaces your line loop on this device. Sounds you’ve sampled into slots stay in place.
          </p>
        </div>
      )}
      {!draft && (
        <div className="row wrap">
          <select
            disabled={locked}
            aria-label="Line input loop"
            value={aux.choice}
            onChange={(e) => {
              stop()
              fail('')
              askRemove(false)
              connected(chooseLine(e.target.value as typeof aux.choice))
            }}
          >
            {aux.clip && <option value="local">{aux.clip.name}</option>}
            <option value="sim:kitchen">Kitchen kit</option>
            <option value="sim:glass">Glass note</option>
          </select>
          {aux.choice === 'local' && (
            <button
              disabled={locked}
              type="button"
              className="text-link"
              onClick={() =>
                void operation('Opening…', async (current) => {
                  const data = await lineData(engine.start())
                  if (current()) prepare(data, lineName())
                })
              }
            >
              <Scissors />
              Trim
            </button>
          )}
          {aux.clip && (
            <button
              type="button"
              className="text-link"
              disabled={locked}
              onClick={() => {
                if (!remove) {
                  askRemove(true)
                  return
                }
                void operation('Removing…', async () => {
                  await forgetLoop()
                  confirm('Local recording removed.')
                })
              }}
            >
              <Trash2 />
              {remove ? 'Remove saved loop?' : 'Remove'}
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      {note && (
        <p role="status" className="small success">
          {note}
        </p>
      )}
    </div>
  )
}

export function SamplerSettings({ radio }: { radio: () => void }) {
  const m = useMachine()
  const { micEnabled, usb } = useDevices()
  const mode = useSampling((s) => s.mode)
  const { band, state } = useRadio()
  const [editor, showEditor] = useState(false)
  const music = useBook((s) => s.preferences.audioId)
  const [source, , threshold, gain] = m.settings.input
  const locked = m.tape.recording || mode === 'recording' || mode === 'loading'
  const select = (port: number) => {
    if (m.inputEnabled || m.inputPending) closeTapeInput()
    if (port === 0) setSamplerMic(true)
    setPort(port)
  }
  function change(index: number, n: number) {
    m.settings.input[index] = n
    if (index === 3) engine.setInputGain(n / 75)
    m.changed()
  }
  return (
    <div className="stack sampler-settings">
      <div>
        <h3>Sampler input</h3>
        <p className="small">
          Choose once for both the sampler and Tape. Press Shift + Mic on the OP-1 to switch sources with
          blue.
        </p>
      </div>
      <label className="field">
        Input source
        <select disabled={locked} value={source} onChange={(e) => select(+e.target.value)}>
          <option value={1}>Line in · loop</option>
          <option value={3}>FM radio{band ? ' · ' + band.place.name : ''}</option>
          <option value={0}>Microphone</option>
          <option value={2}>USB audio</option>
          <option value={4}>Ear · resample the OP-1</option>
        </select>
      </label>
      {source === 3 && (
        <div className="stack">
          <button type="button" disabled={locked} onClick={radio} className="text-link">
            {band ? 'Change radio location' : 'Choose a location in Settings → Radio'}
          </button>
          {band && <RadioTuner listening={!!state} locked={locked} />}
        </div>
      )}
      {source === 0 && (
        <label className="row small">
          <input
            type="checkbox"
            checked={micEnabled}
            disabled={locked}
            onChange={(e) => setSamplerMic(e.target.checked)}
          />
          Allow the sampler to open the default microphone. Your browser may ask for access.
        </label>
      )}
      {source === 2 && (
        <div className="stack">
          <SourcePicker
            virtual={false}
            value={usb || music || ''}
            disabled={locked}
            onChange={setSamplerUSB}
          />
          <button
            type="button"
            className="text-link"
            disabled={locked || !usb}
            onClick={() => setSamplerUSB('')}
          >
            Follow Connect’s music input
          </button>
          {!usb && !music && <p className="micro">Choose an input here or in Connect before using USB.</p>}
        </div>
      )}
      {source === 4 && (
        <p className="small">
          Capture virtual sound and Tape. On Tape, the ear adds the other audible tracks to the selected
          track. Keep a spare track for the mix.
        </p>
      )}
      <div className="between wrap">
        <h4>Aux loop</h4>
        {source !== 1 && (
          <button className="chip" disabled={locked} type="button" onClick={() => select(1)}>
            Plug into line in
          </button>
        )}
      </div>
      <LineSource disabled={locked} />
      <details className="sample-trigger">
        <summary>Threshold &amp; gain</summary>
        <div className="slice-controls">
          <label className="field">
            White · {threshold ? thresholdDb(threshold).toFixed(1) + ' dB' : 'trigger immediately'}
            <input
              aria-label="Sample threshold"
              type="range"
              min="0"
              max="99"
              value={threshold}
              onChange={(e) => change(2, +e.target.value)}
            />
          </label>
          <label className="field">
            Orange · {Math.round((gain / 75) * 100)}%
            <input
              aria-label="Sample gain"
              type="range"
              min="0"
              max="99"
              value={gain}
              onChange={(e) => change(3, +e.target.value)}
            />
          </label>
        </div>
      </details>
      <details onToggle={(e) => showEditor(e.currentTarget.open)}>
        <summary>Import, record or edit a sound slot</summary>
        {editor && <Sampler settings />}
      </details>
      <p className="micro">
        Select a Synth Sampler or a sampled Drum kit, press Mic, then hold a key. Release to play the
        sample. On Tape, Mic turns the input on or off. Recordings and files stay in this browser.
      </p>
    </div>
  )
}
