import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  AudioLines,
  ChartNoAxesCombined,
  CassetteTape,
  ChevronLeft,
  ChevronRight,
  Download,
  FileAudio,
  FolderOpen,
  HardDrive,
  Headphones,
  LocateFixed,
  MessagesSquare,
  Mic2,
  Minus,
  Plus,
  Repeat2,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  diskGroups,
  diskMix,
  diskRange,
  diskStems,
  soundIslands,
  type DiskGroup,
  type DiskPart,
  type Span,
} from '../audio/disk'
import { scanGroup } from '../audio/scanDisk'
import { DiskPreview } from '../audio/diskPreview'
import { inferBars } from '../audio/arrange'
import { engine } from '../audio/engine'
import { capture, captureError, useCapture } from '../audio/record'
import { wave } from '../audio/files'
import { machine } from '../instrument/machine'
import { externalClock } from '../instrument/clock'
import { stopSpeech } from '../lib/teacher'
import { getBook } from '../lib/progress'
import { lessonById } from '../course/course'
import { clamp } from '../lib/music'
import { download } from '../lib/storage'
import { ui, useUI, navigate, notify, stopEverything } from '../lib/ui'
import { DiskTimeline, diskClock } from './DiskTimeline'
import './disk.css'

export function DiskButton({ disabled = false }: { disabled?: boolean }) {
  const cap = useCapture()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        className="chip"
        disabled={disabled || cap.busy}
        onClick={() => {
          stopSpeech()
          stopEverything()
          setOpen(true)
        }}
      >
        <HardDrive />
        Open OP-1 folder
      </button>
      {open && <DiskDialog close={() => setOpen(false)} />}
    </>
  )
}

function DiskDialog({ close }: { close: () => void }) {
  const el = useRef<HTMLDialogElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const direct = useRef<HTMLInputElement>(null)
  const [groups, setGroups] = useState<DiskGroup[]>([])
  const [index, select] = useState(0)
  const [parts, setParts] = useState<DiskPart[]>()
  const [issue, warn] = useState('')
  const [count, progress] = useState(0)
  const [locked, lock] = useState(false)
  const group = groups[index]
  useEffect(() => {
    const modal = el.current!
    folder.current!.setAttribute('webkitdirectory', '')
    modal.showModal()
    return () => modal.close()
  }, [])
  useEffect(() => {
    if (!group) return
    const controller = new AbortController()
    const signal = controller.signal
    void scanGroup(group, signal, progress)
      .then((items) => {
        if (!signal.aborted) setParts(items)
      })
      .catch((e) => {
        if (!signal.aborted) warn(captureError(e))
      })
    return () => controller.abort()
  }, [group])
  const load = (files: File[]) => {
    if (!files.length || locked) return
    setParts(undefined)
    setGroups([])
    select(0)
    warn('')
    try {
      setGroups(diskGroups(files))
    } catch (e) {
      warn(captureError(e))
    }
  }
  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    load([...(e.target.files ?? [])])
    e.target.value = ''
  }
  return createPortal(
    <dialog
      className="wide op-disk"
      aria-label="Open an OP-1 backup"
      ref={el}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault()
        if (!locked) close()
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        load([...e.dataTransfer.files])
      }}
    >
      <div className="disk-box">
        <header className="between">
          <div>
            <span className="eyebrow">Original OP-1 · Disk mode</span>
            <h2>{group ? 'Find your loop' : 'Bring a groove from your OP-1'}</h2>
          </div>
          <button className="icon" disabled={locked} aria-label="Close Disk browser" onClick={close}>
            <X />
          </button>
        </header>
        {!group && (
          <div className="disk-onboard">
            <HardDrive />
            <div>
              <b>Start with a copy</b>
              <p>
                Connect with mini-USB. Hold <kbd>Shift</kbd> and tap <kbd>COM</kbd> (Album), then press{' '}
                <kbd>T3</kbd> for Disk. Copy the OP-1 folders to your computer, eject the drive and open the
                copy here.
              </p>
              <p>
                Already have a backup? Its <strong>tape</strong> folder is enough. You can also drop
                individual AIFFs here.
              </p>
            </div>
          </div>
        )}
        <input
          hidden
          aria-label="Choose backup directory"
          type="file"
          ref={folder}
          multiple
          onChange={choose}
        />
        <input
          hidden
          aria-label="Choose OP-1 files"
          type="file"
          ref={direct}
          accept=".aif,.aiff,.aifc"
          multiple
          onChange={choose}
        />
        <div className="row wrap disk-open">
          {group && (
            <select
              aria-label="OP-1 audio"
              disabled={locked}
              value={index}
              onChange={(e) => {
                setParts(undefined)
                warn('')
                progress(0)
                select(+e.target.value)
              }}
            >
              {groups.map((g, i) => (
                <option value={i} key={i}>
                  {g.kind === 'tape'
                    ? 'Tape · ' + g.items.length + ' track' + (g.items.length > 1 ? 's' : '')
                    : (g.kind === 'drum' ? 'Drum · ' : g.kind === 'synth' ? 'Synth · ' : '') + g.name}
                </option>
              ))}
            </select>
          )}
          <button
            className={group ? 'chip' : 'btn ink'}
            disabled={locked}
            onClick={() => folder.current?.click()}
          >
            <FolderOpen />
            {group ? 'Change folder' : 'Choose folder'}
          </button>
          <button className="chip" disabled={locked} onClick={() => direct.current?.click()}>
            <FileAudio />
            Choose AIFFs
          </button>
        </div>
        {issue ? (
          <p className="error-message" role="alert">
            {issue}
          </p>
        ) : group && !parts ? (
          <div role="status" className="disk-scan">
            <AudioLines />
            Reading {group.name} · {Math.min(group.items.length, count + 1)} of {group.items.length}
          </div>
        ) : null}
        {group && parts && (
          <PickLoop group={group} parts={parts} close={close} locked={locked} lock={lock} />
        )}
        <p className="disk-foot">
          Your files stay in this browser. Nothing is written to the OP-1. Sharing with Astra takes a
          separate Send.
        </p>
      </div>
    </dialog>,
    document.body,
  )
}

function NumberBox({
  label,
  value,
  min,
  max,
  step = 1,
  set,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  set: (v: number) => void
}) {
  const round = (x: number) => String(+x.toFixed(3))
  const [field, edit] = useState(round(value))
  useEffect(() => {
    edit(round(value))
  }, [value])
  const commit = () => {
    const next = field.trim() && Number.isFinite(+field) ? clamp(+field, min, max) : value
    set(next)
    edit(round(next))
  }
  return (
    <label>
      {label}
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={field}
        onChange={(e) => edit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        onBlur={commit}
      />
    </label>
  )
}

type Action = 'tape' | 'arrange' | 'review' | 'download' | 'sample'
function PickLoop({
  parts,
  group,
  close,
  lock,
  locked,
}: {
  parts: DiskPart[]
  group: DiskGroup
  close: () => void
  locked: boolean
  lock: (v: boolean) => void
}) {
  const [audio] = useState(() => new DiskPreview())
  const [playing, play] = useState(false)
  const head = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const cap = useCapture()
  const [error, warn] = useState('')
  const [enabled, levels] = useState(() => parts.map((p) => p.first >= 0 || parts.length === 1))
  const islands = useMemo(() => soundIslands(parts), [parts])
  const duration = Math.max(...parts.map((p) => p.seconds))
  const [initialTempo] = useState(() => clamp(machine.tempo, 35, 260))
  const [tempo, bpm] = useState(initialTempo)
  const [span, setSpan] = useState(() =>
    duration <= 16 || group.kind === 'drum' || group.kind === 'synth'
      ? { start: 0, end: duration }
      : diskRange(islands[0]?.start ?? 0, 960 / tempo, duration),
  )
  const [zoom, focus] = useState<Span>()
  const area = zoom ?? { start: 0, end: duration }
  const length = span.end - span.start
  const valid = enabled.some(Boolean)
  const chosen = parts.filter((_, i) => enabled[i])
  const bars = inferBars(length, tempo)
  const exact = (bars * 240) / length
  const [nudge, step] = useState(0.01)
  const [taps, tap] = useState<number[]>([])
  const patch = group.kind === 'drum' || group.kind === 'synth'
  const tempoOk = exact >= 35 - 1e-6 && exact <= 260 + 1e-6
  const active = useRef(false)
  const stop = () => {
    audio.stop()
    if (head.current) head.current.hidden = true
    play(false)
  }
  useEffect(() => {
    active.current = true
    window.addEventListener('stop-players', stop)
    return () => {
      active.current = false
      window.removeEventListener('stop-players', stop)
      audio.stop()
    }
  }, [audio])
  const change = (next: Span) => {
    if (locked) return
    stop()
    if (zoom && (next.start < zoom.start || next.end > zoom.end)) focus(undefined)
    setSpan(next)
  }
  const preview = async () => {
    if (playing) return stop()
    play(true)
    warn('')
    try {
      await audio.play(parts, span, enabled, (t) => {
        if (!head.current) return
        head.current.hidden = false
        head.current.style.left = 100 * clamp((t - area.start) / (area.end - area.start)) + '%'
      })
    } catch (e) {
      if (active.current) {
        stop()
        warn(captureError(e))
      }
    }
  }
  // A tempo edit changes the bar estimate. Only explicit bar buttons trim
  // the actual audio, just like tapping the beat over the current selection.
  const pickBarCount = (count: number) => change(diskRange(span.start, (240 * count) / tempo, duration))
  const tapBeat = () => {
    const time = performance.now()
    const recent = taps.length && time - taps.at(-1)! < 1900 ? [...taps, time].slice(-9) : [time]
    tap(recent)
    if (recent.length >= 3) {
      const guess = Math.round((60000 * (recent.length - 1)) / (time - recent[0]))
      if (guess >= 35 && guess <= 260) bpm(guess)
    }
  }
  const act = async (which: Action) => {
    if (busy.current) return
    stop()
    warn('')
    busy.current = true
    lock(true)
    try {
      if (!chosen.length) throw new Error('Enable a track to use this selection.')
      if (capture.busy) throw new Error('Finish the current recording first.')
      if (which === 'review' && capture.preview)
        throw new Error('Keep or discard the last take before opening a new review.')
      const { page, jam, arrangeLesson, workshop, independent } = useUI.getState()
      const name =
        (chosen.length === 1 ? chosen[0].name : 'OP-1 Tape') + (patch ? '' : ' · ' + diskClock(span.start))
      if (which === 'arrange' && !tempoOk)
        throw new Error('Choose a bar count at this tempo or shorten the excerpt first.')
      const original =
        which === 'sample' &&
        chosen.length === 1 &&
        span.start === 0 &&
        Math.abs(span.end - chosen[0].seconds) < 0.00001
      const stems = original ? [] : await diskStems(chosen, span)
      if (!active.current) return
      if (which === 'tape') {
        await engine.appendTape(stems.map((stem, i) => ({ ...stem, track: (chosen[i].track ?? 1) - 1 })))
        if (active.current) {
          close()
          if (page === 'jam' && jam === 'tape') ui({ modal: undefined })
          else navigate('jam', { jam: 'tape' })
          machine.tap('tape')
          if (!patch && tempo !== initialTempo && !externalClock(machine.settings.clock))
            machine.setBpm(tempo)
          notify('Loop added after your last recording. Undo edit removes the whole import.')
        }
        return
      }
      if (which === 'arrange') {
        const source = { id: 'file:' + crypto.randomUUID(), stems, name, bars, start: 0, seconds: length }
        close()
        if (page === 'jam' && jam === 'arrange') ui({ modal: undefined, arrangeImport: source })
        else navigate('jam', { jam: 'arrange', arrangeMission: 1, arrangeImport: source })
        return
      }
      const mix = original ? undefined : diskMix(stems)
      const blob = mix ? wave([mix.mono], mix.rate) : chosen[0].file
      if (which === 'download') download(blob, name.replaceAll(':', '-') + '.wav')
      if (which === 'sample') {
        const diskSample = {
          blob,
          name,
          kind:
            group.kind === 'drum'
              ? ('drum' as const)
              : group.kind === 'synth'
                ? ('synth' as const)
                : undefined,
        }
        close()
        if (page === 'jam' && jam === 'sample') ui({ modal: undefined, diskSample })
        else navigate('jam', { jam: 'sample', diskSample })
      }
      if (which === 'review') {
        engine.start()
        const id = workshop?.id ?? arrangeLesson
        const free = !id && (page === 'jam' || !!independent)
        const lesson = lessonById(id ?? getBook().lessonId)
        await capture.importAudio(blob, name, free ? 'jam' : lesson.id, free ? undefined : lesson.project)
        if (active.current) {
          close()
          ui({ modal: 'review', reviewId: undefined })
        }
      }
    } catch (e) {
      if (active.current) warn(captureError(e))
    } finally {
      busy.current = false
      if (active.current) lock(false)
    }
  }
  return (
    <div className="disk-pick">
      <div className="between wrap disk-title">
        <div>
          <b>
            {diskClock(span.start)} — {diskClock(span.end)}
          </b>{' '}
          <span>{+length.toFixed(3)} s</span>
        </div>
        <div className="row">
          <button
            className="chip"
            disabled={locked}
            onClick={() => {
              stop()
              focus(zoom ? undefined : diskRange(span.start - length * 0.24, length * 1.48, duration))
            }}
          >
            {zoom ? (
              <>
                <ZoomOut />
                Full view
              </>
            ) : (
              <>
                <ZoomIn />
                Zoom
              </>
            )}
          </button>
          <button className="btn small ink" disabled={locked || (!playing && !valid)} onClick={preview}>
            {playing ? (
              <>
                <Square />
                Stop
              </>
            ) : (
              <>
                <Repeat2 />
                Loop selection
              </>
            )}
          </button>
        </div>
      </div>
      <DiskTimeline
        {...{ parts, span, area, duration, enabled, change, playhead: head }}
        levels={(next) => {
          if (locked) return
          levels(next)
          audio.levels(next)
        }}
      />
      <p className="disk-hint">
        {parts.length > 1
          ? 'Tap T to mute or S for solo. '
          : parts[0].info.channels > 1
            ? 'Stereo is folded to mono for study. '
            : ''}
        Drag the selection or either edge. {islands.length === 0 ? 'No sound found in these files.' : ''}
      </p>
      <div className="disk-edit row wrap">
        <NumberBox
          label="Start (s)"
          value={span.start}
          min={0}
          max={span.end - 0.01}
          step={0.001}
          set={(v) => {
            if (Math.abs(v - span.start) > 0.00051) change({ ...span, start: v })
          }}
        />
        <NumberBox
          label="End (s)"
          value={span.end}
          min={span.start + 0.01}
          max={duration}
          step={0.001}
          set={(v) => {
            if (Math.abs(v - span.end) > 0.00051) change({ ...span, end: v })
          }}
        />
        <div className="row disk-nudge">
          <button
            className="icon"
            aria-label="Nudge earlier"
            disabled={locked || !span.start}
            onClick={() => change(diskRange(span.start - nudge, length, duration))}
          >
            <ChevronLeft />
          </button>
          <select aria-label="Nudge by" value={nudge} onChange={(e) => step(+e.target.value)}>
            {[0.001, 0.01, 0.1, 1].map((v) => (
              <option key={v} value={v}>
                {v * 1000} ms
              </option>
            ))}
          </select>
          <button
            className="icon"
            aria-label="Nudge later"
            disabled={locked || span.end >= duration}
            onClick={() => change(diskRange(span.start + nudge, length, duration))}
          >
            <ChevronRight />
          </button>
        </div>
        {islands.length > 0 && (
          <button
            className="chip"
            disabled={locked}
            onClick={() =>
              change(
                diskRange(
                  (islands.find((v) => v.start > span.start + 0.01) ?? islands[0]).start,
                  length,
                  duration,
                ),
              )
            }
          >
            <LocateFixed />
            {islands.length > 1 ? 'Next sound' : 'Find sound'}
          </button>
        )}
        <button className="chip" disabled={locked} onClick={() => change({ start: 0, end: duration })}>
          Select all
        </button>
      </div>
      {!patch && (
        <div className="disk-tempo">
          <div className="row wrap disk-edit">
            <button className="chip" onClick={tapBeat} disabled={locked}>
              <Headphones />
              Tap beat
            </button>
            <NumberBox label="BPM" min={35} max={260} step={0.1} value={tempo} set={bpm} />
            <div className="disk-bars">
              <button
                aria-label="One fewer bar"
                disabled={locked || bars <= 1}
                onClick={() => pickBarCount(bars - 1)}
              >
                <Minus />
              </button>
              {[1, 2, 4, 8, 16].map((n) => (
                <button
                  key={n}
                  disabled={locked || (240 * n) / tempo > duration + 0.0001}
                  aria-pressed={Math.abs((240 * n) / tempo - length) < 0.001}
                  onClick={() => pickBarCount(n)}
                >
                  {n}
                </button>
              ))}
              <button
                aria-label="One more bar"
                disabled={locked || bars >= 32 || (240 * (bars + 1)) / tempo > duration + 0.0001}
                onClick={() => pickBarCount(bars + 1)}
              >
                <Plus />
              </button>
            </div>
            <span>bars</span>
          </div>
          <p className="disk-hint">
            {taps.length && taps.length < 3
              ? 'Tap each beat at least three times, then pick a bar count.'
              : tempoOk
                ? 'Count four beats per bar. This selection fits ' +
                  bars +
                  (bars === 1 ? ' bar' : ' bars') +
                  ' at ' +
                  +exact.toFixed(1) +
                  ' BPM.'
                : 'Choose a loop between one and 32 bars to arrange.'}{' '}
            Changing BPM keeps the audio. Pick a bar count to trim it.
            {tempo !== initialTempo &&
              !externalClock(machine.settings.clock) &&
              ' Append also sets the studio tempo.'}
          </p>
        </div>
      )}
      {error && (
        <p role="alert" className="error-message">
          {error}
        </p>
      )}
      <div className="disk-actions row wrap">
        <button className="btn ink" disabled={locked || !valid || !tempoOk} onClick={() => act('arrange')}>
          <ChartNoAxesCombined />
          Arrange {chosen.length > 1 ? chosen.length + ' tracks' : 'loop'}
          <ArrowRight />
        </button>
        <button
          className="chip"
          disabled={locked || !valid || !!cap.preview || length < 0.12}
          onClick={() => act('review')}
        >
          <MessagesSquare />
          Review for Astra
        </button>
        <button className="chip" disabled={locked || !valid} onClick={() => act('sample')}>
          <Mic2 />
          To sampler
        </button>
        {group.kind === 'tape' && (
          <button
            className="chip"
            disabled={locked || !valid || length > 60.00001}
            onClick={() => act('tape')}
          >
            <CassetteTape />
            Append to Tape
          </button>
        )}
        <button className="chip" disabled={locked || !valid} onClick={() => act('download')}>
          <Download />
          WAV
        </button>
      </div>
      {group.kind === 'tape' && (
        <p className="disk-hint">
          Append adds up to a minute after your last virtual Tape recording. It keeps track numbers and sets
          a new loop.
        </p>
      )}
      {cap.preview && (
        <p className="disk-hint">Keep or discard your pending take before reviewing new audio.</p>
      )}
    </div>
  )
}
