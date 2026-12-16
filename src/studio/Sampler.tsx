import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  Download,
  FolderOpen,
  Mic,
  Play,
  RotateCcw,
  Scissors,
  Square,
  Volume2,
} from 'lucide-react'
import { fileTypes, Level, SourcePicker } from '../components/Attach'
import { useCapture, getTake, openInput, captureError, stopTracks } from '../audio/record'
import { sampleInput, type SampleProgress } from '../audio/sampleInput'
import { simulatedInput, triggerSimulation } from '../audio/simulatedInput'
import { thresholdDb } from '../audio/sampling'
import { practiceRadio, radioFrequency, reception, seekStation } from '../audio/radio'
import { engine } from '../audio/engine'
import { prepareSample } from '../audio/samplePatch'
import { resample44100, samplePatch, patchName } from '../audio/aiff'
import { decode, wave } from '../audio/files'
import { objects, foley, splitSample } from '../audio/crate'
import { machine, useMachine } from '../instrument/machine'
import type { Slice, Patch } from '../instrument/patches'
import { clamp, LOW, keyIndex, shortcutKeys, type Voice } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { useBook } from '../lib/progress'
import { useDevices } from '../lib/devices'
import { useUI, ui, panel, showRecipe, notify, navigate } from '../lib/ui'
import { stopSpeech, quietForMusic } from '../lib/teacher'
import { download } from '../lib/storage'
import { jumpTo, backToLesson } from './state'
import { lessonById } from '../course/course'
import { DisplayActions } from '../components/ScreenLoop'
import { DiskButton } from '../components/Op1Disk'
import { ClipEditor, type DecodedClip } from '../components/Excerpt'
import { Waveform, type Crop } from '../components/Waveform'
export async function installSample(
  blob: Blob,
  name: string,
  kind: Voice,
  slot: number,
  split: 'whole' | 'equal' | 'hits' = 'hits',
) {
  const { patch, duration, restored } = await prepareSample(blob, name, kind, split)
  machine.mode(kind, true)
  machine.chooseSound(slot)
  machine.replacePatch(patch)
  if (restored)
    notify(
      kind === 'drum'
        ? 'Restored 24 OP-1 slice positions and available drum settings.'
        : 'Restored the recorded pitch and sampler points.',
    )
  machine.current = kind === 'drum' ? LOW : 60
  machine.syncSound()
  return duration
}
function SampleEditor({ buf }: { buf: AudioBuffer }) {
  const { noteName } = useNoteNames()
  const m = useMachine(),
    p = m.patch,
    sl = m.slice
  const drum = p.engine === 'Drum'
  const [count, setCount] = useState(8)
  const [exportIssue, exportError] = useState('')
  const [exporting, setExporting] = useState(false)
  const saveFile = async (print: boolean) => {
    setExporting(true)
    exportError('')
    try {
      const patch = structuredClone(p)
      const mono = await resample44100(buf.getChannelData(0), buf.sampleRate)
      download(samplePatch(mono, patch, print), patchName(patch.name) + '.aif')
    } catch (e) {
      exportError(captureError(e))
    } finally {
      setExporting(false)
    }
  }
  const [clipboard, copy] = useState<Slice>()
  const start = drum ? sl.start : p.params[0] / 99,
    end = drum ? sl.end : p.params[3] / 99
  const setRange = (a: Crop) => {
    if (drum) Object.assign(sl, a)
    else {
      const hadLoop = p.params[2] - p.params[1] > 0.05 && (p.params[1] > 0.01 || p.params[2] < 98.99)
      const left = a.start * 99,
        right = a.end * 99
      p.params = [
        left,
        hadLoop ? clamp(p.params[1], left, right) : left,
        hadLoop ? clamp(p.params[2], left, right) : left,
        right,
      ]
    }
    m.syncSound()
  }
  const reverse = drum ? sl.reverse : p.alt[0] > 50
  const play = (n: number) => {
    m.current = n
    engine.play('audition-sample', n, 0.86, undefined, Math.min(6, buf.duration))
    m.emit()
  }
  const split = (method: 'hits' | 'equal' | 'whole') => {
    p.slices = splitSample(buf.getChannelData(0), buf.sampleRate, method, count)
    m.current = LOW
    m.syncSound()
  }
  const i = keyIndex(m.current)
  const slide = (
    name: string,
    value: number,
    change: (v: number) => void,
    min = 0,
    max = 1,
    step = 0.0005,
    suffix = '',
  ) => (
    <label className="field">
      {name}{' '}
      <span className="mono">
        {suffix ? +value.toFixed(2) + suffix : (value * buf.duration).toFixed(3) + ' s'}
      </span>
      <input
        type="range"
        aria-label={name}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          change(+e.target.value)
          m.syncSound()
        }}
      />
    </label>
  )
  return (
    <div className="stack sample-editor">
      <div className="between wrap">
        <div>
          <h3>{p.name}</h3>
          <div className="micro">
            {p.source?.startsWith('factory246:')
              ? 'Original OP-1 sample'
              : p.source
                ? 'Your sample'
                : 'Academy sample'}{' '}
            · {drum ? 'Drum' : 'Synth'} slot {m.settings.slot[m.kind] + 1}
          </div>
          <div className="micro">
            {buf.duration.toFixed(2)} s ·{' '}
            {drum
              ? 'Drum sampler · slice ' + (i + 1) + ' · ' + noteName(m.current)
              : 'Synth sampler · ' +
                (p.sampleRoot === undefined ? 'middle C' : noteName(Math.round(p.sampleRoot))) +
                ' plays the original pitch'}
          </div>
        </div>
        <div className="row">
          <button className="chip" onClick={() => play(drum ? m.current : Math.round(p.sampleRoot ?? 60))}>
            <Play />
            Hear {drum ? 'slice' : 'note'}
          </button>
          <button
            className="icon"
            aria-label="Download sample"
            title="Download sample"
            onClick={() => download(wave([buf.getChannelData(0)], buf.sampleRate), 'sample.wav')}
          >
            <Download />
          </button>
        </div>
      </div>
      <Waveform
        mono={buf.getChannelData(0)}
        start={start}
        end={end}
        onMove={setRange}
        color={drum ? '#e96430' : '#247edc'}
      />
      {drum && (
        <div className="note-bank sample-bank">
          {p.slices.map((_, j) => (
            <button
              key={j}
              className={j === i ? 'lit' : ''}
              title={noteName(LOW + j) + ' · ' + shortcutKeys[j]}
              onClick={() => play(LOW + j)}
            >
              {j + 1}
              <span>{shortcutKeys[j]}</span>
            </button>
          ))}
        </div>
      )}
      <div className="slice-controls">
        {slide('In point', start, (v) => setRange({ start: v, end }), 0, end - 0.0005)}
        {slide('Out point', end, (v) => setRange({ start, end: v }), start + 0.0005)}
        {drum
          ? slide(
              'Pitch',
              sl.pitch,
              (v) => {
                sl.pitch = v
              },
              -24,
              24,
              1,
              ' st',
            )
          : slide(
              'Loop in',
              p.params[1] / 99,
              (v) => {
                p.params[1] = v * 99
              },
              start,
              p.params[2] / 99,
            )}
        {drum
          ? slide(
              'Level',
              sl.gain * 100,
              (v) => {
                sl.gain = v / 100
              },
              0,
              150,
              1,
              '%',
            )
          : slide(
              'Loop out',
              p.params[2] / 99,
              (v) => {
                p.params[2] = v * 99
              },
              p.params[1] / 99,
              end,
            )}
      </div>
      <div className="row wrap">
        <button
          className={'chip ' + (reverse ? 'on' : '')}
          aria-pressed={reverse}
          onClick={() => {
            if (drum) sl.reverse = !reverse
            else p.alt[0] = reverse ? 0 : 99
            m.syncSound()
          }}
        >
          <RotateCcw />
          Reverse
        </button>
        {drum ? (
          <>
            <select
              aria-label="Slice play mode"
              value={sl.mode}
              onChange={(e) => {
                sl.mode = +e.target.value
                m.syncSound()
              }}
            >
              <option value="0">One shot</option>
              <option value="1">While held</option>
              <option value="2">Loop</option>
            </select>
            <button className="chip" onClick={() => copy({ ...sl })}>
              Copy slice
            </button>
            <button
              className="chip"
              disabled={!clipboard}
              onClick={() => {
                Object.assign(sl, clipboard)
                m.syncSound()
              }}
            >
              Paste here
            </button>
          </>
        ) : (
          <>
            <button
              className="chip"
              onClick={() => {
                p.params[1] = start * 99
                p.params[2] = start * 99
                m.syncSound()
              }}
            >
              Stop looping
            </button>
            <p className="micro">Move the two loop points inside the sample, then hold a key.</p>
          </>
        )}
      </div>
      {drum && (
        <details>
          <summary>Re-slice the kit</summary>
          <div className="stack">
            <p className="small">
              This resets slice edits. If you have fewer than 24 hits they repeat across the keyboard.
            </p>
            <div className="row wrap">
              <button className="chip" onClick={() => split('hits')}>
                Find attacks
              </button>
              <button className="chip" onClick={() => split('whole')}>
                Whole clip on every key
              </button>
              <select
                aria-label="Number of slices"
                value={count}
                onChange={(e) => setCount(+e.target.value)}
              >
                {[2, 3, 4, 6, 8, 12, 16, 24].map((v) => (
                  <option key={v} value={v}>
                    {v} parts
                  </option>
                ))}
              </select>
              <button className="chip" onClick={() => split('equal')}>
                <Scissors />
                Split evenly
              </button>
            </div>
          </div>
        </details>
      )}
      <details>
        <summary>Take this sound to my OP-1</summary>
        <div className="stack">
          <p className="small">
            {drum
              ? 'Keep the original recording with all 24 slice positions, or print pitch, reverse and gain into the hits. Printed hits must fit in 12 seconds.'
              : 'Save the trimmed audio, direction, pitch reference, level and sustain loop.'}{' '}
            Check playback on the instrument and set envelopes and effects there.
          </p>
          <div className="row wrap">
            <button disabled={exporting} className="chip" onClick={() => saveFile(false)}>
              <Download />
              {drum ? 'Export slice positions' : 'Export trimmed sample'}
            </button>
            {drum && (
              <button disabled={exporting} className="chip" onClick={() => saveFile(true)}>
                <Download />
                Print edited hits
              </button>
            )}
          </div>
          <p className="micro">
            Experimental AIFF · 44.1 kHz · {patchName(p.name)}.aif. Back up your OP-1 first. In Disk mode
            (Shift + COM, then T3) make a new folder inside {drum ? 'Drum' : 'Synth'}, copy the file there
            and eject safely. This browser never writes to the device.
          </p>
          {exportIssue && (
            <p className="error-message" role="alert">
              {exportIssue}
            </p>
          )}
        </div>
      </details>
    </div>
  )
}

export function Sampler() {
  const m = useMachine(),
    cap = useCapture()
  const diskSample = useUI((s) => s.diskSample)
  const workshop = useUI((s) => s.workshop)
  const study = workshop ? lessonById(workshop.id).personal : undefined
  const [kind, setKind] = useState(diskSample?.kind ?? m.kind)
  useEffect(() => {
    if (diskSample?.kind) setKind(diskSample.kind)
  }, [diskSample])
  const audioId = useBook((s) => s.preferences.audioId)
  const samplerPort = useDevices((s) => s.samplerPort)
  const [which, frequency, threshold, gain] = m.settings.input
  const selectedSource =
    which === 3 ? 'practice-radio' : which === 4 ? '' : samplerPort || audioId || 'default'
  const [source, setSource] = useState(selectedSource)
  const [editing, editPatch] = useState<Patch>()
  const [slot, setSlot] = useState(() => {
    if (study) {
      const free = m.settings.bank[kind].findLastIndex((p) => !p.source)
      if (free >= 0) return free
    }
    return m.patch.source ? m.settings.slot[m.kind] : 7
  })
  const [issue, setIssue] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState(false)
  const [stream, setStream] = useState<MediaStream>()
  const takes = useBook((s) => s.takes)
  const [crop, setCrop] = useState<{ name: string; data: DecodedClip; range: Crop }>()
  const file = useRef<HTMLInputElement>(null)
  const ticket = useRef(0)
  const rec = useRef<Awaited<ReturnType<typeof sampleInput>> | undefined>(undefined)
  const owned = useRef<MediaStream | undefined>(undefined)
  const drum = kind === 'drum',
    seconds = drum ? 12 : 6
  const buffer = m.patch.engine === 'Drum' || m.patch.engine === 'Sampler' ? engine.sample : undefined
  const install = async (blob: Blob, name: string, whole = false, select = false) => {
    off()
    setBusy(true)
    setIssue('')
    setMessage('')
    try {
      if (blob.size > 70e6) throw new Error('Try a shorter sample below 70 MB.')
      if (select) {
        const data = await decode(engine.start(), blob)
        const duration = data.mono.length / data.rate
        if (duration > seconds + 0.001) {
          setCrop({ name, data, range: { start: 0, end: seconds } })
          return
        }
      }
      const time = await installSample(blob, name, kind, slot, whole ? 'whole' : 'hits')
      setCrop(undefined)
      setMessage(
        'Loaded ' +
          time.toFixed(2) +
          ' seconds' +
          ' in ' +
          (drum ? 'Drum' : 'Synth') +
          ' slot ' +
          (slot + 1) +
          '. Try the keys.',
      )
    } catch (e) {
      setIssue(
        e instanceof DOMException
          ? 'Use a WAV, uncompressed AIFF or a supported audio file.'
          : captureError(e),
      )
    } finally {
      setBusy(false)
    }
  }
  const [meter, level] = useState<SampleProgress>()
  const [armed, arm] = useState(false)
  const [listening, listen] = useState(false)
  const monitor = useRef<ReturnType<typeof practiceRadio> | undefined>(undefined)
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const gate = useRef<((id: string) => void) | undefined>(undefined)
  const radio = source === 'practice-radio'
  const { name: station } = reception(frequency)
  const off = () => {
    monitor.current?.stop()
    monitor.current = undefined
    listen(false)
  }
  const on = () => {
    stopSpeech()
    if (!monitor.current) monitor.current = practiceRadio(engine.start())
    monitor.current.tune(m.settings.input[1])
    listen(true)
    return monitor.current.stream
  }
  const disarm = () => {
    clearTimeout(pending.current)
    if (m.sampleTrigger === gate.current) m.sampleTrigger = undefined
    gate.current = undefined
    arm(false)
  }
  const close = () => {
    disarm()
    rec.current?.cancel()
    rec.current = undefined
    stopTracks(owned.current)
    owned.current = undefined
    setStream(undefined)
    setRecording(false)
    off()
    level(undefined)
  }
  const stop = () => {
    if (!rec.current) return
    setBusy(true)
    rec.current.stop()
  }
  const cancel = () => {
    ticket.current++
    close()
    setBusy(false)
  }
  useEffect(() => {
    window.addEventListener('stop-players', cancel)
    return () => {
      window.removeEventListener('stop-players', cancel)
      cancel()
    }
  }, [])
  useEffect(() => {
    monitor.current?.tune(frequency)
  }, [frequency])
  useEffect(() => {
    rec.current?.set(gain, threshold)
  }, [gain, threshold])
  useEffect(() => {
    if (recording || busy || selectedSource === source) return
    // Never let a previously armed microphone fire after switching inputs in Connect.
    if (armed) cancel()
    if (radio) off()
    setSource(selectedSource)
  }, [selectedSource, source, recording, busy, armed])
  const choose = (s: string) => {
    off()
    if (s && s !== 'practice-radio') useDevices.setState({ samplerPort: s })
    setSource(s)
    const n = s === 'practice-radio' ? 3 : s === '' ? 4 : s === 'default' ? Number(m.lineIn) : 2
    if (n === 3 && m.settings.input[0] !== 3) m.settings.input[1] = seekStation(m.settings.input[1])
    m.settings.input[0] = n
    if (n === 3 || m.page === 'input') {
      m.inputFromTape = undefined
      m.page = 'input'
    }
    m.changed()
  }
  const record = async (hold: boolean) => {
    const n = ++ticket.current
    stopSpeech()
    const ctx = engine.start()
    setBusy(true)
    setIssue('')
    setMessage('')
    try {
      const external = !!source && !radio
      const s = radio ? on() : external ? await openInput(source, 'armed') : engine.stream
      if (ticket.current !== n) {
        if (external) stopTracks(s)
        return
      }
      if (external) owned.current = s
      setStream(s)
      const ctrl = await sampleInput(ctx, s, seconds, level, (audio) => {
        if (n !== ticket.current) return
        const name = radio
          ? reception(m.settings.input[1]).name
          : (simulatedInput(source)?.name ?? (source ? 'Found sound' : 'Resample'))
        close()
        if (audio instanceof Error) {
          setIssue(audio.message)
          setBusy(false)
        } else void install(audio, name)
      })
      if (n !== ticket.current) {
        ctrl.cancel()
        return
      }
      rec.current = ctrl
      if (external)
        s.getAudioTracks().forEach((track) => {
          track.onended = () => {
            if (n === ticket.current) {
              cancel()
              setIssue('Audio input disconnected.')
            }
          }
        })
      const start = () => {
        disarm()
        ctrl.start(m.settings.input[3], m.settings.input[2])
        triggerSimulation(s)
        setRecording(true)
      }
      if (hold) {
        arm(true)
        gate.current = (id) => {
          m.onSampleRelease(id, () => {
            if (ctrl === rec.current) stop()
          })
          start()
        }
        m.sampleTrigger = gate.current
        pending.current = setTimeout(() => {
          if (n === ticket.current) {
            cancel()
            setIssue('No key pressed for 30 seconds. The input has closed.')
          }
        }, 30000)
      } else start()
    } catch (e) {
      if (n === ticket.current) {
        setIssue(captureError(e))
        close()
      }
    } finally {
      if (n === ticket.current) setBusy(false)
    }
  }
  const locked = recording || armed
  const target = m.settings.bank[kind][slot]
  const editingThis = m.kind === kind && m.patch === target && (m.patch.source || editing === m.patch)
  const editable = target.engine === (drum ? 'Drum' : 'Sampler')
  useEffect(() => {
    quietForMusic('sampler', locked || listening)
    return () => quietForMusic('sampler', false)
  }, [locked, listening])
  const gainControl = (index: number, v: number) => {
    m.settings.input[index] = v
    m.changed()
  }
  return (
    <div className="stack sampler">
      <div className="between wrap">
        <h3>Turn a noise into an instrument</h3>
        <button className="text-link" onClick={() => showRecipe(drum ? 'sample' : 'melodicSample')}>
          <BookOpen />
          On my OP-1
        </button>
      </div>
      <p className="small">
        Record three different taps on one object. Trim right up to the start of a hit, pitch one copy low
        and leave another short and bright.
      </p>
      <div className="row wrap">
        <div className="segmented">
          {(['drum', 'synth'] as const).map((k) => (
            <button
              className={k === kind ? 'selected' : ''}
              disabled={busy || locked}
              key={k}
              onClick={() => {
                setKind(k)
                setCrop(undefined)
              }}
            >
              {k === 'drum' ? 'Drum · 12 s' : 'Synth · 6 s'}
            </button>
          ))}
        </div>
        <label className="row small">
          Replace
          <select
            aria-label="Destination sound slot"
            value={slot}
            disabled={busy || locked}
            onChange={(e) => setSlot(+e.target.value)}
          >
            {m.settings.bank[kind].map((p, i) => (
              <option key={i} value={i}>
                {i + 1} · {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {diskSample && (
        <div className="tool-inset stack">
          <b>{diskSample.name}</b>
          <p className="small">
            Choose Drum or Synth and a destination above. Longer clips open in the trimmer. Whole OP-1
            patches can restore slice settings or synth pitch and loop points.
            {study &&
              ' A copy stays on this device in the chosen slot, even if you remove the lesson reference.'}
          </p>
          <div className="row wrap">
            <button
              className="btn ink small"
              disabled={busy || locked}
              onClick={() => {
                ui({ diskSample: undefined })
                void install(diskSample.blob, diskSample.name, false, true)
              }}
            >
              Use in {drum ? 'Drum' : 'Synth'} slot {slot + 1}
            </button>
            <button className="chip" onClick={() => ui({ diskSample: undefined })}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <div className="tool-inset stack">
        {crop ? (
          <>
            <ClipEditor
              data={crop.data}
              seconds={crop.data.mono.length / crop.data.rate}
              range={crop.range}
              change={(range) => setCrop(range ? { ...crop, range } : undefined)}
              limit={seconds}
            />
            <div className="row wrap">
              <button
                className="btn small ink"
                disabled={busy}
                onClick={() => {
                  const { mono, rate } = crop.data
                  const audio = mono.subarray(
                    Math.ceil(crop.range.start * rate),
                    Math.floor(crop.range.end * rate),
                  )
                  void install(wave([audio], rate), crop.name)
                }}
              >
                <Scissors />
                Use selection
              </button>
              <button className="chip" disabled={busy} onClick={() => setCrop(undefined)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <SourcePicker value={source} onChange={choose} disabled={busy || locked} radio />
            {radio && (
              <div className="radio-tuner stack">
                <div className="between wrap">
                  <span className="mono">
                    {radioFrequency(frequency)} MHz · {station}
                  </span>
                  <div className="row wrap">
                    <button
                      className="chip"
                      disabled={busy || locked}
                      onClick={() => (listening ? off() : on())}
                    >
                      {listening ? (
                        <>
                          <Square />
                          Stop radio
                        </>
                      ) : (
                        <>
                          <Volume2 />
                          Tune in
                        </>
                      )}
                    </button>
                    <button className="chip" onClick={() => m.seek()}>
                      Seek next
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={99}
                  aria-label="Practice radio tuning"
                  value={frequency}
                  onChange={(e) => gainControl(1, +e.target.value)}
                />
                <p className="micro">
                  Five original loops simulate FM reception locally. Turn green to tune. Press it to seek.
                  Sample a short sound near the edge of a station.
                </p>
              </div>
            )}
            <details className="sample-trigger">
              <summary>Threshold & gain</summary>
              <div className="slice-controls">
                <label className="field">
                  White · {threshold ? thresholdDb(threshold).toFixed(1) + ' dB' : 'trigger immediately'}
                  <input
                    type="range"
                    aria-label="Sample threshold"
                    min={0}
                    max={99}
                    value={threshold}
                    onChange={(e) => gainControl(2, +e.target.value)}
                  />
                </label>
                <label className="field">
                  Orange · {Math.round((gain / 75) * 100)}%
                  <input
                    type="range"
                    aria-label="Sample gain"
                    min={0}
                    max={99}
                    value={gain}
                    onChange={(e) => gainControl(3, +e.target.value)}
                  />
                </label>
              </div>
              <p className="micro">
                Raise white just above room noise to wait for your first tap. Lower orange if loud hits
                sound crunchy.
              </p>
            </details>
            {locked && <Level stream={stream} />}
            {armed && (
              <p className="small" role="status">
                Ready. Hold any OP-1 key or Z to sample, then release to load it.
              </p>
            )}
            {recording && (
              <span className="mono micro" role="status">
                {meter?.started
                  ? meter.seconds.toFixed(1) +
                    ' / ' +
                    seconds +
                    ' s' +
                    (meter.peak > 0.99 ? ' · lower gain' : '')
                  : 'Waiting for sound…'}
              </span>
            )}
            <div className="row wrap">
              <button
                className={'btn small ' + (recording ? 'danger' : 'ink')}
                disabled={busy || cap.busy}
                onClick={
                  recording
                    ? stop
                    : armed
                      ? () => {
                          disarm()
                          rec.current?.start(gain, threshold)
                          triggerSimulation(owned.current)
                          setRecording(true)
                        }
                      : () => record(false)
                }
              >
                {recording ? (
                  <>
                    <Square />
                    Stop & load
                  </>
                ) : (
                  <>
                    <i className="rec-dot" />
                    {armed
                      ? 'Start now'
                      : radio
                        ? 'Record radio'
                        : source
                          ? 'Record sample'
                          : 'Resample OP-1'}
                  </>
                )}
              </button>
              {!locked && !!source && (
                <button className="chip" disabled={busy || cap.busy} onClick={() => record(true)}>
                  Arm for key hold
                </button>
              )}
              {locked ? (
                <button className="chip" onClick={cancel}>
                  Cancel
                </button>
              ) : (
                <>
                  <button className="chip" disabled={busy} onClick={() => file.current?.click()}>
                    <FolderOpen />
                    Audio file
                  </button>
                  <DiskButton disabled={busy} />
                  <input
                    hidden
                    ref={file}
                    type="file"
                    aria-label="Choose sample file"
                    accept={fileTypes}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) void install(f, f.name.replace(/\.[^.]+$/, ''), false, true)
                      e.target.value = ''
                    }}
                  />
                  {(!!takes.length || cap.preview) && (
                    <select
                      disabled={busy}
                      aria-label="Sample a take"
                      value=""
                      onChange={async (e) => {
                        const id = e.target.value
                        if (id === 'preview' && cap.preview) {
                          void install(cap.preview.audio, cap.preview.meta.name, false, true)
                          return
                        }
                        const t = takes.find((v) => v.id === id)
                        if (!t) return
                        const audio = await getTake(id).catch(() => undefined)
                        if (audio) void install(audio, t.name, false, true)
                        else setIssue('Could not find this recording.')
                      }}
                    >
                      <option value="" disabled>
                        From a take…
                      </option>
                      {cap.preview && <option value="preview">Latest unsaved take</option>}
                      {takes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}
                </>
              )}
            </div>
            <p className="micro">
              {radio
                ? 'Practice radio uses no microphone.'
                : source
                  ? 'The input opens while armed or recording.'
                  : 'Samples your virtual sound and Tape without the click. Play some notes or start Tape.'}{' '}
              Long files open a trimmer. Save the destination slot in Sound before replacing it if you want
              to recall it later.
            </p>
          </>
        )}
      </div>
      {!crop && (
        <div className="row wrap">
          <b className="small">Try a sound</b>
          {objects.map((name, i) => (
            <button
              key={name}
              className="chip"
              disabled={busy || locked}
              onClick={async () => {
                await install(foley(i), name, true)
                engine.play('crate', drum ? LOW : 60, 0.81, undefined, 2)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      {(message || issue) && (
        <p role="status" className={issue ? 'error-message' : 'small success'}>
          {issue || message}
        </p>
      )}
      {!crop && !diskSample && !editingThis && editable && (
        <div className="tool-inset between wrap">
          <span className="small">
            Already in {drum ? 'Drum' : 'Synth'} slot {slot + 1} · {target.name}
          </span>
          <button
            className="chip"
            disabled={locked || busy}
            onClick={() => {
              m.mode(kind)
              m.chooseSound(slot)
              editPatch(m.patch)
            }}
          >
            Edit this {drum ? 'kit' : 'sound'}
          </button>
        </div>
      )}
      {!crop && !diskSample && m.kind === kind && buffer && (m.patch.source || editing === m.patch) && (
        <>
          {study &&
            m.patch.source &&
            (study.target.kind === kind ? (
              <button
                className="btn primary"
                disabled={busy || locked}
                onClick={() => {
                  off()
                  const patch = structuredClone(m.patch)
                  if (kind === 'synth') patch.studyOctave = study.target.octave
                  backToLesson(2)
                  machine.prepareStudy(study.id + '-' + study.savedAt, kind, patch, true)
                }}
              >
                Use this sound in my take <ArrowRight />
              </button>
            ) : (
              <p className="micro">
                Choose the {study.target.kind === 'synth' ? 'Synth' : 'Drum'} sampler to play this lesson
                with your own sound.
              </p>
            ))}
          <SampleEditor buf={buffer} />
          <DisplayActions sampler />
          <div className="row wrap">
            <button className="chip" onClick={() => m.savePatch()}>
              Save sound
            </button>
            <button
              className="chip"
              onClick={() => {
                panel()
                if (useUI.getState().page === 'jam') jumpTo('sequence')
                else navigate('jam', { jam: 'sequence' })
                m.pickSeq(m.kind === 'drum' ? 'Pattern' : 'Endless')
              }}
            >
              Sequence it
              <ArrowRight />
            </button>
            <button
              className="chip"
              onClick={() => {
                ui({ modal: 'record', clipSource: '' })
              }}
            >
              <Mic />
              Play it for Astra
            </button>
          </div>
        </>
      )}
    </div>
  )
}
