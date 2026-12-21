import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, FolderOpen, Piano, RotateCcw } from 'lucide-react'
import { drawDisplay } from '../instrument/display'
import { settingFraction } from '../instrument/dialTrace'
import { screenMovie, type ScreenSpec } from '../instrument/movie'
import { samplePath } from '../audio/readHead'
import { reviewSound, type ReviewedSample } from '../audio/sampleReview'
import { useBlobURL } from '../lib/useBlobURL'
import { ask, quietForMusic, useTutor } from '../lib/teacher'
import { panel, ui } from '../lib/ui'
import { useNoteNames } from '../instrument/noteNames'
import { engine } from '../audio/engine'
import { decode } from '../audio/files'
import { captureError, useCapture } from '../audio/record'
import { machine, useMachine } from '../instrument/machine'
import { isolateHit, sampleEdit } from '../instrument/sampleEdit'
import { analyze } from '../audio/signal'
import { ClipEditor, type DecodedClip } from './Excerpt'
import { fileTypes } from './Attach'
import type { Crop } from './Waveform'
import './screen-sound.css'

/** The local preview never uploads. Review requires a separate send action. */
export function ScreenSound({
  spec,
  audition,
  sound,
  select,
  pause,
  review,
}: {
  spec: ScreenSpec
  audition: (v: ScreenSpec) => void
  sound?: AudioBuffer
  select: (clip?: AudioBuffer) => void
  pause: () => void
  review: () => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const cap = useCapture()
  const screen = spec.screen
  const max = screen === 'Drum' ? 12 : 6
  const voice = screen === 'Drum' ? 'drum' : 'synth'
  const slot = machine.settings.slot[voice]
  const patch = machine.kind === voice ? machine.patch : machine.settings.bank[voice][slot]
  const [issue, warn] = useState('')
  const [busy, wait] = useState(false)
  const [crop, set] = useState<{ data: DecodedClip; range: Crop }>()
  const request = useRef(0)
  const [open, show] = useState(false)
  useEffect(
    () => () => {
      request.current++
    },
    [],
  )
  const useRange = ({ mono, rate }: DecodedClip, range?: Crop) => {
    const from = range ? Math.ceil(range.start * rate) : 0
    const until = range ? Math.floor(range.end * rate) : mono.length
    const samples = mono.subarray(from, Math.min(until, from + Math.floor(max * rate)))
    if (!samples.length) throw Error('Choose a longer sound.')
    const clip = engine.start().createBuffer(1, samples.length, rate)
    clip.getChannelData(0).set(samples)
    set(undefined)
    select(clip)
  }
  const load = async (file?: Blob) => {
    const token = ++request.current
    warn('')
    wait(true)
    pause()
    try {
      if (file) {
        if (file.size > 70e6) throw Error('Choose a shorter file under 70 MB.')
        const data = await decode(engine.start(), file)
        if (token !== request.current) return
        if (data.mono.length > data.rate * max) set({ data, range: { start: 0, end: max } })
        else useRange(data)
      } else {
        await engine.preparePatch(patch)
        if (token !== request.current) return
        const buf = engine.soundFor(patch)
        if (!buf) throw Error('This sound is unavailable. Try a sample file.')
        select(buf)
      }
    } catch (e) {
      if (token === request.current) warn(captureError(e))
    } finally {
      if (token === request.current) wait(false)
    }
  }
  return (
    <details className="screen-sound" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>
        <AudioLines size={16} />{' '}
        {sound ? 'My sample · ' + sound.duration.toFixed(2) + ' s · this tab' : 'Try this with my sample'}
      </summary>
      {crop ? (
        <>
          <ClipEditor
            data={crop.data}
            range={crop.range}
            seconds={crop.data.mono.length / crop.data.rate}
            limit={max}
            change={(range) => set(range ? { ...crop, range } : undefined)}
          />
          <div className="row wrap">
            <button
              className="chip"
              onClick={() => {
                try {
                  useRange(crop.data, crop.range)
                } catch (e) {
                  warn(captureError(e))
                }
              }}
            >
              Use excerpt here
            </button>
            <button className="chip" onClick={() => set(undefined)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Try the markers on up to {max} seconds of your sound. The chat copy lasts until reload. Audio
            stays here unless you review and send it.
          </p>
          <div className="row wrap">
            {patch.engine === screen && (
              <button className="chip" disabled={busy} onClick={() => void load()}>
                <Piano />
                Use {voice === 'drum' ? 'Drum' : 'Synth'} slot {slot + 1}
              </button>
            )}
            {cap.preview && (
              <button
                className="chip"
                disabled={busy}
                onClick={() => {
                  if (cap.preview) void load(cap.preview.audio)
                }}
              >
                Use latest take
              </button>
            )}
            <input
              ref={ref}
              aria-label="Local audio for screen example"
              hidden
              type="file"
              accept={fileTypes}
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void load(f)
              }}
            />
            <button className="chip" disabled={busy} onClick={() => ref.current?.click()}>
              <FolderOpen />
              Choose audio
            </button>
            {sound && (
              <button
                className="chip"
                disabled={busy || cap.busy}
                onClick={() => {
                  pause()
                  review()
                }}
              >
                Review audio for Astra
              </button>
            )}
            {sound && (
              <button
                className="chip"
                disabled={busy}
                onClick={() => {
                  pause()
                  select()
                }}
              >
                <RotateCcw />
                Practice sound
              </button>
            )}
          </div>
          {open && sound && (
            <MarkerTools
              spec={spec}
              sound={sound}
              busy={busy || cap.busy}
              pause={pause}
              audition={audition}
            />
          )}
        </>
      )}
      {busy && <p role="status">Preparing your sound…</p>}
      {issue && <p role="alert">{issue}</p>}
    </details>
  )
}
function MarkerTools({
  spec,
  sound,
  busy,
  pause,
  audition,
}: {
  spec: ScreenSpec
  sound: AudioBuffer
  busy: boolean
  pause: () => void
  audition: (v: ScreenSpec) => void
}) {
  const { noteName } = useNoteNames()
  const m = useMachine()
  const patch = m.patch
  const [status, tell] = useState('')
  const hits = useMemo(() => analyze(sound.getChannelData(0), sound.sampleRate).onsetMs, [sound])
  const attached = patch.engine === spec.screen && !m.isLessonSound && engine.soundFor(patch) === sound
  const edit = useMemo(
    () => (attached ? sampleEdit(spec, sound, patch, sound) : undefined),
    [spec, sound, patch, attached, m.revision],
  )
  const slot = m.settings.slot[m.kind] + 1
  const target = edit?.after.drum
    ? noteName(edit.key) + ' · Drum ' + slot
    : 'Synth ' + slot + ' · all notes'
  function update(fn: (() => boolean) | undefined, undo = false) {
    pause()
    if (!fn || m.patch !== patch || m.isLessonSound || engine.soundFor(patch) !== sound || !fn()) {
      tell('The sound changed. Reopen this example to try again.')
      return
    }
    m.syncSound()
    tell(
      undo
        ? 'Previous settings restored.'
        : 'Applied to ' + target + '. Your original recording is intact.',
    )
  }
  return (
    <div className="marker-tools">
      {hits.length > 0 && (
        <>
          <p>Pick a hit by ear. These are estimated starts. Try one, then fine-tune its edges.</p>
          <div className="hit-choices" role="group" aria-label="Detected attacks">
            {hits.map((ms, i) => (
              <button
                className="chip"
                key={ms}
                disabled={busy}
                onClick={() => {
                  const v = isolateHit(spec, hits, i, sound.duration)
                  if (v) {
                    pause()
                    tell('')
                    audition(v)
                  } else tell('That hit is too close to the end of the sample.')
                }}
              >
                Hit {i + 1}
                <small>{(ms / 1000).toFixed(3)} s</small>
              </button>
            ))}
          </div>
        </>
      )}
      {edit && (
        <>
          <p>
            {edit.after.drum
              ? 'This copies just the trim, pitch, direction, mode and level of one virtual key.'
              : 'This updates the trim, loop, direction and level across the virtual pitched sample.'}
          </p>
          <div className="row wrap">
            <button className="chip" disabled={busy || !edit.apply} onClick={() => update(edit.apply)}>
              Use on virtual {target}
            </button>
            {edit.undo && (
              <button className="chip" disabled={busy} onClick={() => update(edit.undo, true)}>
                <RotateCcw /> Undo sample change
              </button>
            )}
          </div>
        </>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  )
}
export function SoundReview({
  spec,
  sound,
  back,
  finish,
}: {
  spec: ScreenSpec
  sound: AudioBuffer
  back: () => void
  finish: () => void
}) {
  const { noteName } = useNoteNames()
  const [whole, change] = useState(false)
  const [ready, set] = useState<ReviewedSample>()
  const [error, warn] = useState('')
  const [sending, send] = useState(false)
  const [question, askAbout] = useState(
    'What do you hear? Show me one change I could try with these controls.',
  )
  const player = useRef<HTMLAudioElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const config = useTutor((s) => s.config)
  const busy = useTutor((s) => s.busy)
  const cap = useCapture()
  const target = useMemo(() => {
    const m = screenMovie(spec)
    return m.sample(m.duration * settingFraction(spec)).state
  }, [spec])
  const path = useMemo(() => samplePath(target.patch, target.current), [target])
  const clip = ready?.detail.scope === (whole ? 'whole recording' : 'played key') ? ready : undefined
  const url = useBlobURL(clip?.take.audio)
  useEffect(() => {
    let active = true
    warn('')
    set(undefined)
    void reviewSound(spec, sound, whole).then(
      (r) => {
        if (active) set(r)
      },
      (e) => {
        if (active) warn(captureError(e))
      },
    )
    return () => {
      active = false
      quietForMusic('review sample', false)
    }
  }, [spec, sound, whole])
  useEffect(() => {
    const c = canvas.current?.getContext('2d')
    if (!c) return
    let frame = 0
    const audio = player.current
    const paint = () => {
      cancelAnimationFrame(frame)
      const t = audio?.currentTime ?? 0
      const read = whole
        ? { ...path, reverse: false, start: 0, end: 1, loopIn: 0, loopOut: 0, speed: 1 }
        : path
      drawDisplay(c, t * 1000, {
        ...target,
        sampleAudio: sound,
        sampleRead: { path: read, elapsed: t, gate: Infinity },
      })
      if (audio && !audio.paused) frame = requestAnimationFrame(paint)
    }
    const triggers = ['playing', 'pause', 'seeked']
    triggers.forEach((event) => audio?.addEventListener(event, paint))
    paint()
    return () => {
      triggers.forEach((event) => audio?.removeEventListener(event, paint))
      cancelAnimationFrame(frame)
    }
  }, [target, path, sound, whole, url])
  const submit = async () => {
    if (!clip || !url || busy || sending || !config?.audio || !question.trim() || cap.busy) return
    player.current?.pause()
    send(true)
    warn('')
    const reply = await ask(question, clip.take, { sampler: clip.detail })
    send(false)
    if (reply) {
      finish()
      panel()
      ui({ showTeacher: true })
    } else warn(useTutor.getState().error || 'Sample review cancelled.')
  }
  const edge = (v: number) => (v * sound.duration).toFixed(3)
  return (
    <div className="stack sound-review">
      <div className="segmented" role="group" aria-label="Audio to share">
        {[false, true].map((v) => (
          <button
            key={String(v)}
            disabled={sending}
            aria-pressed={whole === v}
            className={whole === v ? 'selected' : ''}
            onClick={() => change(v)}
          >
            {v ? 'Whole recording' : 'Only this key'}
          </button>
        ))}
      </div>
      <div className="review-instrument">
        <canvas aria-label="Sampler at the chosen settings" width={800} height={400} ref={canvas} />
        <div>
          <b>
            {spec.screen} · {noteName(target.current)}
          </b>
          <p>
            {whole
              ? 'All audio in the local sample, including anything outside the markers.'
              : 'One strike using the final settings. Only the marked region is used.'}
          </p>
          <small>
            {whole
              ? '0.000 – ' + edge(1)
              : edge(path.reverse ? 1 - path.end : path.start) +
                ' – ' +
                edge(path.reverse ? 1 - path.start : path.end)}{' '}
            s of source audio
          </small>
        </div>
      </div>
      {url ? (
        <audio
          key={url}
          ref={player}
          aria-label="Listen before sending"
          controls
          src={url}
          onPlay={() => quietForMusic('review sample', true)}
          onPause={() => quietForMusic('review sample', false)}
        />
      ) : (
        !error && <p>Preparing a preview…</p>
      )}
      <label>
        Ask about this sound
        <textarea
          value={question}
          rows={2}
          disabled={sending}
          maxLength={1800}
          onChange={(e) => askAbout(e.target.value)}
        />
      </label>
      <p className="small">
        Sending shares the preview above, timing and level measurements, screen settings and this question.
        The request excludes your other messages and the file name.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="between wrap">
        <button className="chip" disabled={sending} onClick={back}>
          Back to markers
        </button>
        {config?.audio ? (
          <button
            className="btn primary small"
            disabled={!clip || !url || sending || busy || !question.trim() || cap.busy}
            onClick={() => void submit()}
          >
            {sending ? 'Listening…' : whole ? 'Send whole recording' : 'Send played key'}
          </button>
        ) : (
          <button
            className="chip"
            onClick={() => {
              finish()
              panel('settings')
            }}
          >
            Set up audio feedback
          </button>
        )}
      </div>
    </div>
  )
}
