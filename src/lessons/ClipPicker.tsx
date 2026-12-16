import { useState, useEffect, useRef, useMemo } from 'react'
import { FileMusic, AudioLines, CircleStop, ExternalLink, Film, MonitorPlay, Video } from 'lucide-react'
import { useBook } from '../lib/progress'
import { api, useTutor } from '../lib/teacher'
import { captureError, getTake, type Take } from '../audio/record'
import { SourcePicker, Level, fileTypes } from '../components/Attach'
import { movementReader } from './movement'
import { FrameLens } from './FrameLens'
import type { FrameCrop, ReviewRange } from '../audio/signal'
import { ClipEditor } from '../components/Excerpt'
import { timeText } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { type RequestSeed, scoreFromVideo, readTime, youtubeLink, videoURL } from './request'
import {
  inspectClip,
  startRecording,
  tailSeconds,
  readClip,
  type Recording,
  type LocalMedia,
  type ExcerptData,
} from './media'
import type { PartRole } from './midi'
import type { Prepared, Focus } from './author'
import { recordedPart } from './performance'
import { heardPart } from './hearing'
import { adapt } from './passage'
import { TapTempo, Timeline, AudioChoice } from './common'
import { useListen, playable } from './listen'

type Transfer = {
  role: PartRole
  onChange: (v?: Prepared) => void
  valid?: boolean
  video?: string
  at: number
  title: string
}

function ClipReview({
  role,
  onChange,
  valid,
  video,
  at,
  title,
  media,
  reset,
}: Transfer & { media: LocalMedia; reset: () => void }) {
  const { noteName } = useNoteNames()
  const seconds = media.audio.mono.length / media.audio.rate
  const [range, trim] = useState({
    start: 0,
    end: Math.min(media.behind === undefined ? 6 : tailSeconds, seconds),
  })
  const offset = video ? at : (media.behind ?? 0)
  const [crop, frame] = useState<FrameCrop>()
  const omit = useRef<number[] | 'all'>([])
  const [selection, set] = useState<ExcerptData>()
  const [watching, allow] = useState<ExcerptData>()
  const [moment, confirmMoment] = useState<{
    focus: Focus
    selection: ExcerptData
    previous: typeof range
    muted: number[] | 'all'
  }>()
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (moment) notice.current?.scrollIntoView({ block: 'start' })
  }, [moment])
  const [keepPictures, retain] = useState(false)
  const [muted, exclude] = useState<number[]>([])
  const [keep, remember] = useState(false)
  const updateRange = (next?: ReviewRange) => {
    if (!next) return
    if (muted.length || moment?.muted.length) omit.current = 'all'
    onChange(undefined)
    confirmMoment(undefined)
    trim(next)
  }
  const updateCrop = (next?: FrameCrop) => {
    omit.current = moment?.muted.length || (moment && muted.length) ? 'all' : muted
    onChange(undefined)
    confirmMoment(undefined)
    frame(next)
  }
  const [useAudio, include] = useState(true),
    [useKeys, playLine] = useState<boolean>()
  const [tempo, tune] = useState(96)
  const [start, downbeat] = useState<number>()
  const zero = start ?? selection?.hearing.tones[0]?.seconds ?? 0
  const [error, report] = useState('')
  const config = useTutor((s) => s.config)
  const player = useListen()
  useEffect(() => {
    const c = new AbortController()
    set(undefined)
    allow(undefined)
    onChange(undefined)
    exclude([])
    retain(false)
    playLine(undefined)
    downbeat(undefined)
    report('')
    player.stop()
    const timer = setTimeout(() => {
      void (moment ? Promise.resolve(moment.selection) : inspectClip(media, range, c.signal, false, crop))
        .then((data) => {
          if (c.signal.aborted) return
          set(data)
          exclude(omit.current === 'all' ? data.frames.map((_, i) => i) : omit.current)
          omit.current = []
          tune(data.hearing.bpm)
        })
        .catch((e) => {
          if (!c.signal.aborted) report(captureError(e))
        })
    }, 200)
    return () => {
      clearTimeout(timer)
      c.abort()
    }
  }, [media, range, onChange, moment, crop])
  const permitted = !!config?.audio && useAudio && !!selection && !selection.silent
  const keyPart = useMemo(() => {
    if (!media.take?.notes.length) return
    try {
      return recordedPart(media.take, range, role)
    } catch (e) {
      return e instanceof Error && !('issues' in e) ? e.message : 'Choose a different section of this take.'
    }
  }, [role, range, media])
  const played = typeof keyPart === 'string' ? undefined : keyPart
  const line = useMemo(() => {
    if (played) return
    if (!selection?.hearing.clean || !['Melody', 'Bass', 'Sound'].includes(role)) return
    try {
      return adapt({
        role,
        ...heardPart(selection.hearing.tones, range.end - range.start, tempo, zero),
        grid: 4,
      })
    } catch (e) {
      return e instanceof Error && !('issues' in e)
        ? e.message
        : 'Select a shorter passage, or ask Astra to simplify the line.'
    }
  }, [selection, role, range, tempo, zero, played])
  const estimate = typeof line === 'string' ? undefined : line
  const fromKeys = useKeys ?? (!!played || !permitted)
  const locked = fromKeys ? (played ?? estimate) : undefined
  useEffect(() => {
    if (!selection || !valid) {
      onChange(undefined)
      return
    }
    const frames = selection.frames.filter((_, i) => !muted.includes(i))
    const changes = [
      ...(locked
        ? [...(played ? [] : ['Pitch estimate from the clip. Check each note by ear.']), ...locked.changes]
        : []),
    ]
    const duration = range.end - range.start
    const selected = moment?.focus
    const focus =
      selected &&
      selected.role === role &&
      (selected.basis === 'seen' || permitted) &&
      (selected.basis === 'heard' || frames.length)
        ? { role: selected.role, basis: selected.basis, idea: selected.idea }
        : undefined
    const inside = (f: Focus) => ({
      start: range.start + f.from,
      end: Math.min(range.end, range.start + f.to),
    })
    onChange({
      watch:
        watching === selection && permitted && frames.length && !muted.length && !moment?.muted.length
          ? movementReader(media, range, (selection.blob.size - 44) / 48000, crop)
          : undefined,
      keepPictures: keep && keepPictures && !!frames.length,
      narrow: async (idea, signal) => {
        // After an exclusion, only already approved images may be included
        // in a narrower range. Never repopulate frames that were removed.
        const limited = muted.length || moment?.muted.length
        const subset = limited
          ? {
              ...media,
              video: undefined,
              liveFrames: frames.map((f) => ({ ...f, seconds: range.start + f.seconds })),
            }
          : media
        return inspectClip(subset, inside(idea), signal, true, limited ? undefined : crop)
      },
      confirm: (idea, excerpt) => {
        onChange(undefined)
        confirmMoment({
          focus: idea,
          selection: excerpt,
          previous: moment?.previous ?? range,
          muted: moment ? (muted.length ? 'all' : moment.muted) : muted,
        })
        trim(inside(idea))
      },
      source: {
        title: title.trim() || 'My excerpt',
        focus,
        kind: video ? 'youtube' : 'clip',
        video,
        start: offset + range.start,
        end: offset + range.end,
        changes,
        region: locked
          ? (played?.region ?? (zero < duration ? { from: zero, to: duration } : undefined))
          : undefined,
        ...(locked ? { bpm: locked.target.bpm, keyed: !!played } : {}),
      },
      target: locked?.target,
      audio: permitted ? selection.blob : undefined,
      frames,
      observations: permitted ? selection.hearing.observations : undefined,
      keep,
      preview: selection.blob,
    })
  }, [
    selection,
    watching,
    permitted,
    muted,
    keep,
    keepPictures,
    moment,
    crop,
    locked,
    played,
    range,
    at,
    role,
    video,
    title,
    tempo,
    onChange,
    valid,
    zero,
  ])
  const frames = selection?.frames ?? []
  return (
    <div className="my-stack">
      <div className="between wrap">
        <strong>{media.title}</strong>
        <button className="chip" type="button" onClick={reset}>
          Choose another clip
        </button>
      </div>
      {moment && (
        <div ref={notice} className="my-focus-note">
          <strong>{moment.focus.role} · Your chosen moment</strong>
          <p>{moment.focus.idea}</p>
          <button
            className="mini-link"
            type="button"
            onClick={() => {
              onChange(undefined)
              omit.current = muted.length ? 'all' : moment.muted
              trim(moment.previous)
              confirmMoment(undefined)
            }}
          >
            Back to the wider selection
          </button>
        </div>
      )}
      {media.behind !== undefined && (
        <p className="my-caution">
          Kept the last {seconds.toFixed(1)} s. Earlier sound and images were discarded.
          {video &&
            ' Check YouTube time against the start of the kept clip, especially if you paused or skipped.'}
        </p>
      )}
      {video && (
        <p className="small">
          Selected music starts at <strong>{timeText(offset + range.start)}</strong> on YouTube, counting
          from the time above.
        </p>
      )}
      {(!!media.liveFrames?.length || media.video) && (
        <FrameLens
          media={media}
          range={range}
          seconds={seconds}
          crop={crop}
          frame={updateCrop}
          trim={updateRange}
        />
      )}
      <ClipEditor data={media.audio} seconds={seconds} range={range} change={updateRange} limit={30} />
      {error && <p role="alert">{error}</p>}
      {!selection && !error && <p role="status">Checking the clip on this device…</p>}
      {selection && (
        <>
          {selection.issue && <p className="my-caution">{selection.issue}</p>}
          {selection.silent && (
            <p role="alert">
              The audio is nearly silent. Check the selected tab or input. No audio will be sent.
            </p>
          )}
          {!!frames.length && (
            <>
              <div className="between wrap">
                <strong>Frames to share</strong>
                <button
                  className="mini-link"
                  type="button"
                  onClick={() => {
                    allow(undefined)
                    exclude(muted.length === frames.length ? [] : frames.map((_, i) => i))
                  }}
                >
                  {muted.length === frames.length ? 'Include all' : 'Remove all'}
                </button>
              </div>
              <div className="my-frames">
                {frames.map((f, i) => (
                  <button
                    type="button"
                    key={i}
                    aria-pressed={!muted.includes(i)}
                    onClick={() => {
                      allow(undefined)
                      exclude(muted.includes(i) ? muted.filter((n) => n !== i) : [...muted, i])
                    }}
                  >
                    <img src={f.url} alt="" />
                    <span>{f.seconds.toFixed(2)} s</span>
                  </button>
                ))}
              </div>
              <p className="small">Tap a frame to leave it out. The original video stays on this device.</p>
              {permitted && range.end - range.start >= 0.31 && !muted.length && !moment?.muted.length && (
                <>
                  <label className="my-check">
                    <input
                      type="checkbox"
                      aria-describedby="lesson-motion-details"
                      checked={watching === selection}
                      onChange={(e) => allow(e.target.checked ? selection : undefined)}
                    />
                    Let Astra look closer at movements
                  </label>
                  <p id="lesson-motion-details" className="small">
                    {watching === selection
                      ? 'Astra can request up to two close looks within this trim and crop. Each can send 18 more frames and repeat the approved audio and frames in another billable request. Removing a frame turns this off.'
                      : 'Only the selected stills will be sent. Turn this on for a quick hand change or dial move.'}
                  </p>
                </>
              )}
            </>
          )}
          {config?.audio && !selection.silent ? (
            <label className="my-check">
              <input
                type="checkbox"
                checked={useAudio}
                onChange={(e) => {
                  allow(undefined)
                  include(e.target.checked)
                }}
              />
              Share the selected audio with Astra
            </label>
          ) : (
            !selection.silent && (
              <p className="my-caution">
                This connection cannot send music. Use a description
                {frames.length ? ', selected frames' : ''}
                {played ? ' or your key presses' : estimate ? ' or the estimated notes' : ''}. An
                audio-capable API lets Astra hear it.
              </p>
            )
          )}
          <label className="my-check">
            <input type="checkbox" checked={keep} onChange={(e) => remember(e.target.checked)} />
            Keep this audio excerpt on this device for comparison
          </label>
          {keep && frames.length > muted.length && (
            <label className="my-check">
              <input type="checkbox" checked={keepPictures} onChange={(e) => retain(e.target.checked)} />
              Also keep up to three selected stills with this lesson
            </label>
          )}
          {typeof line === 'string' && <p className="my-caution">Local note estimate · {line}</p>}
          {typeof keyPart === 'string' && <p className="my-caution">{keyPart}</p>}
          {played && (
            <div className="my-stack my-sub">
              <div className="between wrap">
                <strong>Your key presses</strong>
                <span className="small">
                  {played.target.hits.length} notes · {played.target.bpm} BPM
                </span>
              </div>
              <div className="row wrap">
                <AudioChoice
                  id="clip"
                  player={player}
                  play={() => player.play('clip', selection.blob, played.region)}
                >
                  Hear clip
                </AudioChoice>
                <AudioChoice
                  id="keys"
                  player={player}
                  play={() => player.play('keys', playable(played.target))}
                >
                  Hear my keys
                </AudioChoice>
              </div>
              <Timeline
                value={played.target}
                fraction={player.playing === 'keys' ? player.fraction : undefined}
              />
              <label className="my-check">
                <input type="checkbox" checked={fromKeys} onChange={(e) => playLine(e.target.checked)} />
                Use my recorded notes and timing
              </label>
              <p className="small">{played.changes.join(' ')}</p>
            </div>
          )}
          {estimate && (
            <div className="my-stack my-sub">
              <div className="between wrap">
                <strong>Possible solo line</strong>
                <span className="small">{selection.hearing.tones.length} notes</span>
              </div>
              <p className="small">
                {selection.hearing.tones
                  .slice(0, 20)
                  .map((n) => noteName(n.pitch))
                  .join(' · ')}
                {selection.hearing.tones.length > 20 ? ' …' : ''}
              </p>
              <div className="row wrap">
                <AudioChoice id="clip" player={player} play={() => player.play('clip', selection.blob)}>
                  Hear clip
                </AudioChoice>
                <AudioChoice
                  id="estimate"
                  player={player}
                  play={() => player.play('estimate', playable(estimate.target))}
                >
                  Hear estimated notes
                </AudioChoice>
                <TapTempo
                  change={(v) => {
                    player.stop()
                    tune(v)
                  }}
                />
                <span className="small">{tempo} BPM</span>
                <label>
                  This is beat one
                  <select
                    aria-label="This is beat one"
                    value={zero}
                    onChange={(e) => {
                      player.stop()
                      downbeat(+e.target.value)
                    }}
                  >
                    <option value={0}>Clip start · keep lead-in</option>
                    {selection.hearing.tones
                      .filter((t) => t.seconds > 0)
                      .map((t) => (
                        <option value={t.seconds} key={t.seconds}>
                          {noteName(t.pitch)} at {t.seconds.toFixed(2)} s
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <Timeline
                value={estimate.target}
                fraction={player.playing === 'estimate' ? player.fraction : undefined}
              />
              <label className="my-check">
                <input type="checkbox" checked={fromKeys} onChange={(e) => playLine(e.target.checked)} />
                Use these notes. I can adjust them after saving.
              </label>
              <p className="small">
                {fromKeys
                  ? 'The local estimate sets the keys and rhythm. You can edit them after saving.'
                  : 'Astra can work from the sound. Choose these notes to use the local estimate instead.'}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function CaptureInputs({ accept, initial }: { accept: (media: LocalMedia) => void; initial?: Take }) {
  const input = useRef<HTMLInputElement>(null)
  const takes = useBook((s) => s.takes)
  const [id, choose] = useState(useBook.getState().preferences.audioId || 'default')
  const [recording, record] = useState<Recording>()
  const [rolling, roll] = useState(false)
  const controller = useRef<AbortController>(undefined)
  const [error, report] = useState(''),
    [busy, pending] = useState('')
  const [count, tick] = useState(0)
  const cancel = () => {
    controller.current?.abort()
    controller.current = undefined
    record(undefined)
    pending('')
  }
  useEffect(() => {
    const close = () => cancel()
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      controller.current?.abort()
    }
  }, [])
  const run = async (action: (signal: AbortSignal) => Promise<LocalMedia | Recording>) => {
    cancel()
    window.dispatchEvent(new Event('stop-players'))
    const current = new AbortController()
    controller.current = current
    pending('Opening…')
    report('')
    try {
      const item = await action(current.signal)
      if (current.signal.aborted) return
      if ('stream' in item) {
        record(item)
        tick(0)
      } else accept(item)
    } catch (e) {
      if (!current.signal.aborted) report(captureError(e))
    } finally {
      if (!current.signal.aborted) pending('')
    }
  }
  const take = async (t: Take) => ({
    ...(await readClip(t.audio, t.meta.name || 'My take', 'take', t.video)),
    take: t.meta,
  })
  useEffect(() => {
    if (initial) void run(() => take(initial))
  }, [initial])
  const finish = async (item: Recording) => {
    const c = controller.current
    if (!c || c.signal.aborted || !item) return
    pending('Preparing your recording…')
    record(undefined)
    try {
      const clip = await item.finish()
      if (!c.signal.aborted) accept(clip)
    } catch (e) {
      if (!c.signal.aborted) report(captureError(e))
    } finally {
      if (!c.signal.aborted) pending('')
    }
  }
  const preview = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (!recording) return
    const start = performance.now()
    if (preview.current) preview.current.srcObject = recording.stream
    const timer = setInterval(() => tick(Math.floor((performance.now() - start) / 1000)), 250)
    const end = () => void finish(recording)
    const timeout = setTimeout(end, recording.rolling ? 120000 : 25000)
    const tracks = recording.stream.getTracks()
    tracks.forEach((t) => t.addEventListener('ended', end, { once: true }))
    return () => {
      clearInterval(timer)
      clearTimeout(timeout)
      tracks.forEach((t) => t.removeEventListener('ended', end))
    }
  }, [recording])
  if (recording)
    return (
      <div className="my-stack">
        {recording.stream.getVideoTracks().length > 0 && (
          <video className="my-window" ref={preview} muted playsInline autoPlay />
        )}
        <Level stream={recording.stream} />
        <div className="row wrap">
          <button type="button" className="btn" onClick={() => finish(recording)}>
            <CircleStop />
            {recording.rolling ? 'Keep last 10 s' : 'Stop & review'}
          </button>
          <strong role="status">
            {recording.rolling ? 'Listening · ' + count + ' / 120 s' : 'Recording · ' + count + ' / 25 s'}
          </strong>
          <button type="button" className="chip" onClick={cancel}>
            Discard
          </button>
        </div>
      </div>
    )
  if (busy)
    return (
      <div className="row">
        <span role="status">{busy}</span>
        <button type="button" className="chip" onClick={cancel}>
          Cancel
        </button>
      </div>
    )
  return (
    <>
      <div className="row wrap">
        <input
          ref={input}
          type="file"
          hidden
          aria-label="Video or audio file"
          accept={fileTypes + ',video/*,.mp4,.mkv,.mov'}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file)
              void run(() =>
                readClip(
                  file,
                  file.name,
                  'file',
                  file.type.startsWith('video/') || /\.(mp4|mov|mkv|webm)$/i.test(file.name)
                    ? file
                    : undefined,
                ),
              )
          }}
        />
        <button type="button" className="chip" onClick={() => input.current?.click()}>
          <Film />
          Import video or audio
        </button>
        {typeof navigator.mediaDevices?.getDisplayMedia === 'function' && (
          <button
            type="button"
            className="chip"
            onClick={() => run((signal) => startRecording(undefined, signal, rolling))}
          >
            <MonitorPlay />
            Record a tab
          </button>
        )}
      </div>
      {typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
        'MediaStreamTrackProcessor' in window && (
          <label className="my-check">
            <input type="checkbox" checked={rolling} onChange={(e) => roll(e.target.checked)} />
            Keep only the last 10 seconds while I watch
          </label>
        )}
      <p className="small">
        In desktop Chrome, start the video in another tab. Choose that tab and enable “Share tab audio”.{' '}
        {rolling
          ? 'Watch for up to two minutes. When you hear something you like, choose Keep last 10 s or stop sharing. Older sound and images drop out as you watch.'
          : 'Recording starts when you share and stops after 25 seconds.'}
      </p>
      {error && <p role="alert">{error}</p>}
      <details>
        <summary>Record the OP-1, use a mic or choose a take</summary>
        <SourcePicker value={id} onChange={choose} virtual={false} />
        <div className="row wrap">
          <button
            type="button"
            className="chip"
            onClick={() => run((signal) => startRecording(id, signal))}
          >
            <AudioLines />
            Record input
          </button>
          {!!takes.length && (
            <select
              aria-label="My recorded takes"
              value=""
              onChange={(e) => {
                const key = e.target.value
                if (key)
                  void run(async () => {
                    const t = await getTake(key)
                    const m = takes.find((n) => n.id === key)
                    if (!t || !m) throw Error('That take is unavailable.')
                    return take({ audio: t, meta: m })
                  })
              }}
            >
              <option value="">Choose a saved take</option>
              {takes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {timeText(t.seconds)}
                </option>
              ))}
            </select>
          )}
        </div>
      </details>
    </>
  )
}
export function ClipPicker({
  seed,
  role,
  onChange,
  request,
  searchSong,
}: {
  request: string
  searchSong: (seed: RequestSeed) => void
  seed: RequestSeed
  role: PartRole
  onChange: Transfer['onChange']
}) {
  const [link, setLink] = useState(seed.link ?? '')
  const video = youtubeLink(link)
  const [title, rename] = useState(seed.videoTitle ?? '')
  const [start, mark] = useState('' + (video?.at ?? 0)),
    at = readTime(start)
  const [media, replace] = useState<LocalMedia>()
  const [show, display] = useState(false),
    [description, skip] = useState(false)
  const [problem, report] = useState('')
  const last = useRef<AbortController>(undefined)
  useEffect(() => () => last.current?.abort(), [])
  const [finding, waitForTitle] = useState(false)
  const lookup = async (forSong = false) => {
    if (!video) return
    const ctrl = new AbortController()
    last.current?.abort()
    last.current = ctrl
    report('')
    if (forSong) waitForTitle(true)
    else display(true)
    let found = title.trim()
    try {
      if (!found) {
        const info = await api<{ title: string }>('video-title', { video: video.id }, ctrl.signal)
        found = info.title?.slice(0, 190) ?? ''
      }
      if (!ctrl.signal.aborted) rename(found)
    } catch {
      if (!ctrl.signal.aborted) report('The title was unavailable. Add your own title or use a local clip.')
    } finally {
      if (!ctrl.signal.aborted) {
        waitForTitle(false)
        if (forSong) searchSong(scoreFromVideo(found, request, role, video.id, at ?? 0))
      }
    }
  }
  const valid = !link.trim() || (!!video && at !== undefined && at <= 360000)
  const videoId = video?.id
  useEffect(() => {
    if (media && valid) return
    onChange(
      description && valid
        ? {
            source: {
              kind: videoId ? 'youtube' : 'request',
              title: title.trim() || 'My video study',
              video: videoId,
              start: videoId ? at : undefined,
              changes: [],
            },
          }
        : undefined,
    )
  }, [media, valid, description, videoId, at, title, onChange])
  return (
    <div className="my-stack">
      <div className="my-link">
        <label>
          YouTube link <small>optional</small>
          <input
            aria-label="YouTube link"
            type="url"
            maxLength={1300}
            placeholder="Paste a YouTube video or timestamp"
            value={link}
            onChange={(e) => {
              last.current?.abort()
              waitForTitle(false)
              setLink(e.target.value)
              display(false)
              rename('')
              report('')
              mark('' + (youtubeLink(e.target.value)?.at ?? 0))
            }}
          />
        </label>
        {video && (
          <label>
            YouTube time
            <input
              aria-label="YouTube time"
              value={start}
              onChange={(e) => mark(e.target.value)}
              placeholder="0:00"
            />
          </label>
        )}
      </div>
      {!valid && (
        <p role="alert">
          Use a YouTube video link and a position like 1:14, or clear the link to use a file.
        </p>
      )}
      {video && valid && (
        <>
          <div className="row wrap">
            <a href={videoURL(video.id, at)} rel="noreferrer" target="_blank" className="chip">
              Open at {timeText(at ?? 0)} <ExternalLink />
            </a>
            <button
              type="button"
              className="chip"
              disabled={finding}
              onClick={() => (show ? display(false) : lookup())}
            >
              <Video />
              {show ? 'Close player' : 'Preview on YouTube'}
            </button>
            {!media && (
              <button className="chip" type="button" disabled={finding} onClick={() => void lookup(true)}>
                <FileMusic />
                {finding ? 'Reading video title…' : 'Find MIDI by title'}
              </button>
            )}
          </div>
          {show && (
            <iframe
              className="my-window"
              title="YouTube preview"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
              src={
                'https://www.youtube-nocookie.com/embed/' +
                video.id +
                '?rel=0&playsinline=1&start=' +
                Math.floor(at ?? 0)
              }
            />
          )}
          {problem && <p className="small">{problem}</p>}
          <p className="small">
            Look for the score by title or share a clip you have permission to use. Set YouTube time to the
            start of your recording. Trimming moves the bookmark with the music.
          </p>
        </>
      )}
      {(media || video || description) && (
        <label>
          Reference title
          <input
            value={title}
            maxLength={190}
            placeholder="My jam"
            onChange={(e) => rename(e.target.value)}
          />
        </label>
      )}
      {media ? (
        <ClipReview
          valid={valid}
          key={media.title}
          media={media}
          title={title}
          role={role}
          video={video?.id}
          at={at ?? 0}
          onChange={onChange}
          reset={() => {
            replace(undefined)
            onChange(undefined)
          }}
        />
      ) : (
        <>
          {!description && (
            <CaptureInputs
              initial={seed.take}
              accept={(v) => {
                if (video && at !== undefined && v.behind) {
                  const ms = Math.round((at + v.behind) * 1000)
                  mark(Math.floor(ms / 60000) + ':' + ((ms % 60000) / 1000).toFixed(3))
                }
                replace(v)
                display(false)
                onChange(undefined)
                if (!title.trim() && v.origin === 'take') rename(v.title)
              }}
            />
          )}
          <label className="my-check">
            <input type="checkbox" checked={description} onChange={(e) => skip(e.target.checked)} />
            Skip the clip and use my description only
          </label>
        </>
      )}
    </div>
  )
}
