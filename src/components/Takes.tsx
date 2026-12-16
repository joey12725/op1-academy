import type { PanelLoop } from '../instrument/screenFilm'
import { MovePopup } from './MoveReview'
import { SavedMoves } from './SavedMoves'
import { pulseGrid } from '../lib/meter'
import { simulatedInput } from '../audio/simulatedInput'
import { ReplayVersion } from '../lessons/ReplayVersion'
import { BandPlayer } from '../lessons/BandPlayer'
import { recordedBand } from '../lessons/remix'
import { useShelf } from '../lessons/shelf'
import { pieceTakeTarget } from '../lib/pieceSession'
import { useBlobURL } from '../lib/useBlobURL'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  ArrowRight,
  ArrowUp,
  AudioLines,
  BookOpen,
  Camera,
  ChevronDown,
  Download,
  Drum,
  FileMusic,
  Mic,
  Music2,
  Pencil,
  Radio,
  Repeat2,
  Save,
  Search,
  Square,
  Star,
  Trash2,
  Video,
} from 'lucide-react'
import { capture, useCapture, getTake, removeTake, updateTake, type Take } from '../audio/record'
import { useBook, getBook, type TakeMeta } from '../lib/progress'
import { navigate, notify, panel, study, ui, useUI, startTrade } from '../lib/ui'
import { useTutor, ask, stopSpeech } from '../lib/teacher'
import { download } from '../lib/storage'
import { timeText, type Phrase } from '../lib/music'
import { playbackBuffer, wave, saveMidi } from '../audio/files'
import { engine } from '../audio/engine'
import { machine } from '../instrument/machine'
import { transport, useTransport } from '../lib/transport'
import { course, lessonById, projects, warmup } from '../course/course'
import { DialogBox } from './Controls'
import { ReviewFrames, frameKey, type FrameChoice } from './ReviewFrames'
import { Excerpt } from './Excerpt'
import { FinishedPieces } from './ProjectPractice'
import { CompareTakes } from './CompareTakes'
import { BackupPanel } from './Backup'
import { AudioTiming } from './AudioTiming'
import { reviewLimit, type ReviewRange } from '../audio/signal'

function fileName(name: string) {
  return (
    name
      .replace(/[^\p{L}\d_. -]/gu, '')
      .trim()
      .slice(0, 96) || 'OP1 take'
  )
}
export async function downloadTake(t: Take) {
  try {
    const audio = await playbackBuffer(engine.start(), await t.audio.arrayBuffer())
    download(
      wave(
        Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)),
        audio.sampleRate,
      ),
      fileName(t.meta.name) + '.wav',
    )
  } catch {
    download(t.audio, fileName(t.meta.name) + (t.audio.type.includes('mp4') ? '.m4a' : '.webm'))
  }
}
function midiFile(t: TakeMeta) {
  download(saveMidi(t.notes, t.bpm, t.kind === 'drum'), fileName(t.name) + '.mid')
}
export function useSavedTake(meta?: TakeMeta) {
  const [take, setTake] = useState<Take>()
  const [error, setError] = useState('')
  useEffect(() => {
    let valid = true
    setTake(undefined)
    setError('')
    if (meta)
      void getTake(meta.id)
        .then((audio) => {
          if (!valid) return
          if (audio) setTake({ meta, audio })
          else setError('The recording is missing from this browser. Your note data is still available.')
        })
        .catch(() => {
          if (valid) setError('Could not open this recording in browser storage.')
        })
    return () => {
      valid = false
    }
  }, [meta?.id])
  return { take: take && meta && take.meta.id === meta.id ? { ...take, meta } : undefined, error }
}

export function MediaPlayer({
  take,
  replay,
  choose,
}: {
  take: Take
  replay?: RefObject<HTMLVideoElement | null>
  choose?: (mix?: Blob) => void
}) {
  const record = useShelf((s) =>
    take.meta.band?.song ? s.studies.find((l) => l.id === take.meta.lesson) : undefined,
  )
  const band = useMemo(
    () => !take.video && recordedBand(take.meta, record),
    [take.video, take.meta, record],
  )
  const url = useBlobURL(band ? undefined : (take.video ?? take.audio))
  const onPlay = (element: HTMLMediaElement) => {
    stopSpeech()
    transport.stop()
    document.querySelectorAll<HTMLMediaElement>('audio,video').forEach((a) => {
      if (a !== element && a.dataset.keep !== 'true') a.pause()
    })
  }
  const attributes = {
    controls: true,
    src: url,
    preload: 'metadata',
    onPlay: (event: { currentTarget: HTMLMediaElement }) => onPlay(event.currentTarget),
  }
  return (
    <div className="take-player">
      {take.video ? (
        <video {...attributes} playsInline ref={replay} />
      ) : band ? (
        <BandPlayer
          key={take.meta.id}
          take={take}
          band={band}
          filename={fileName(take.meta.name)}
          choose={choose}
          onPlay={onPlay}
        />
      ) : (
        <audio {...attributes} />
      )}
      <div className="micro">
        {timeText(take.meta.seconds)} · {take.meta.bpm} BPM · {take.meta.notes.length} key{' '}
        {take.meta.notes.length === 1 ? 'press' : 'presses'} · {take.meta.device}
      </div>
    </div>
  )
}
import { openWorkshop } from '../lessons/launch'
function TakeLessonButton({ take, disabled }: { take?: Take; disabled?: boolean }) {
  return (
    <button
      type="button"
      className="chip"
      disabled={disabled || !take}
      onClick={() =>
        take &&
        openWorkshop({
          page: 'create',
          seed: {
            tab: 'video',
            take,
            role: take.meta.kind === 'drum' ? 'Drums' : 'Melody',
            question: 'Teach me one idea from this take and help me develop it.',
          },
        })
      }
    >
      Build a lesson from this take
    </button>
  )
}
function ReviewForm({
  take,
  mix,
  replay,
  name,
}: {
  take: Take
  mix?: Blob
  name?: string
  replay?: RefObject<HTMLVideoElement | null>
}) {
  const selectionTake = mix ? { ...take, audio: mix, meta: { ...take.meta, includesBacking: true } } : take
  const [question, setQuestion] = useState(
    () =>
      useTutor.getState().draft.trim() ||
      (take.video
        ? 'Look at my reach and hand position. What is one thing I could try?'
        : 'Listen to my take. What works, and what one change could I try next?'),
  )
  const [range, selection] = useState<ReviewRange | undefined>(
    take.meta.seconds > reviewLimit ? { start: 0, end: reviewLimit } : undefined,
  )
  const [frames, setFrames] = useState(!!take.video)
  const [choice, pick] = useState<FrameChoice>()
  // A frame edit, focus change or trim creates a new choice and revokes permission.
  const [permission, approve] = useState<FrameChoice>()
  const frameId = frameKey(take, range)
  const selected = frames && choice?.key === frameId ? choice.images : undefined
  const motion = !!selected?.length && choice?.overview === true && choice === permission
  const { config, busy } = useTutor()
  const send = () => {
    if (!config?.audio) {
      panel('settings')
      return
    }
    if (!['jam', 'practice'].includes(useUI.getState().page)) navigate('jam')
    else panel()
    ui({ reviewId: undefined, recipe: undefined })
    approve(undefined)
    void ask(
      question,
      { ...selectionTake, video: frames ? take.video : undefined },
      { range, frames: selected, motion },
    )
    if (window.innerWidth < 975)
      setTimeout(() => document.querySelector('.coach')?.scrollIntoView({ behavior: 'smooth' }), 100)
  }
  return (
    <div className="stack">
      <Excerpt
        take={selectionTake}
        range={range}
        change={(v) => {
          pick(undefined)
          selection(v)
        }}
      />
      {take.video && (
        <label className="check">
          <input
            type="checkbox"
            checked={frames}
            onChange={(e) => {
              pick(undefined)
              setFrames(e.target.checked)
            }}
          />
          Include up to 10 still frames from {range ? 'this excerpt' : 'this clip'}
        </label>
      )}
      {take.video && frames && (
        <>
          <ReviewFrames key={frameId} take={take} range={range} replay={replay} pick={pick} />
          {config?.audio && !!selected?.length && choice?.overview && (
            <div>
              <label className="check">
                <input
                  type="checkbox"
                  checked={motion}
                  onChange={(e) => approve(e.target.checked ? choice : undefined)}
                />
                Let Astra take a closer look at one movement
              </label>
              <p className="micro">
                Allows up to 18 additional frames from any two seconds of{' '}
                {range ? 'this excerpt' : 'this clip'}. A second request with the same audio may cost extra.
                Editing the selection turns this off.
              </p>
            </div>
          )}
        </>
      )}
      {!take.video && !busy && (
        <button className="chip" onClick={() => startTrade({ take, name, at: range?.start })}>
          <Repeat2 />
          Trade two bars
        </button>
      )}
      <label className="field">
        What should Astra listen for?
        <textarea
          value={question}
          maxLength={3000}
          rows={3}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </label>
      <p className="micro">
        {config?.audio
          ? 'Your configured AI provider will receive ' +
            (mix ? 'the mix with song tracks' : 'the audio') +
            ', key events, lesson context' +
            (frames ? ', selected camera frames' : '') +
            ' and your question.'
          : 'Choose an audio-capable API in Settings to share a recording.'}
      </p>
      <button
        className="btn ink"
        disabled={busy || !question.trim() || (!!config?.audio && frames && !selected?.length)}
        onClick={send}
      >
        {config?.audio ? (
          <>
            <ArrowUp />
            {motion
              ? 'Send for motion review'
              : frames
                ? 'Send audio + frames to Astra'
                : mix
                  ? 'Send mix to Astra'
                  : 'Send audio to Astra'}
          </>
        ) : (
          'Set up audio review'
        )}
      </button>
      <TakeLessonButton take={take} disabled={busy} />
    </div>
  )
}
export function TakePreview({
  review = false,
  onName,
}: {
  review?: boolean
  onName?: (name: string) => void
}) {
  const cap = useCapture(),
    take = cap.preview
  if (!take) return null
  return <PreviewContents key={take.meta.id} take={take} review={review} onName={onName} />
}
function PreviewContents({
  take,
  review,
  onName,
}: {
  take: Take
  review: boolean
  onName?: (name: string) => void
}) {
  const [mix, choose] = useState<Blob>()
  const [name, setName] = useState(take.meta.name)
  const replay = useRef<HTMLVideoElement>(null)
  const [saving, setSaving] = useState(false)
  const [discard, setDiscard] = useState(false)
  const keep = async () => {
    if (saving) return
    setSaving(true)
    const link = pieceTakeTarget()
    const result = await capture.keep(name)
    if (result) {
      notify(
        'Saved “' +
          result.name +
          (link?.(result.id) ? '” in My takes and linked it to your piece.' : '” in My takes.'),
      )
      if (review) panel()
    }
    setSaving(false)
  }
  return (
    <section className="take-preview stack">
      <div className="between">
        <h3>
          {take.video ? (take.meta.guide === 'Camera clip' ? 'Camera clip' : 'Hand check') : 'Your take'}
        </h3>
        <span className="badge">Local preview</span>
      </div>
      <MediaPlayer take={take} replay={replay} choose={review ? choose : undefined} />
      {take.meta.practice && !take.meta.notes.length && <AudioTiming take={take} />}
      {take.video && (
        <p className="small">
          Review now for camera feedback. Saving keeps only audio and key events. The local video is cleared
          when you save, discard or reload.
        </p>
      )}
      <div className="row wrap save-take">
        <input
          aria-label="Name this take"
          value={name}
          maxLength={90}
          onChange={(e) => {
            setName(e.target.value)
            onName?.(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void keep()
          }}
        />
        <button className="btn primary small" disabled={saving} onClick={keep}>
          <Save />
          Save take
        </button>
        <button
          className="icon"
          title="Download audio"
          aria-label="Download audio"
          onClick={() => downloadTake(take)}
        >
          <Download />
        </button>
        <button
          className="icon"
          title="Discard take"
          aria-label="Discard take"
          onClick={() => setDiscard(!discard)}
        >
          <Trash2 />
        </button>
      </div>
      {discard && (
        <div className="row wrap">
          <p>Discard this unsaved take?</p>
          <button
            className="btn small danger"
            onClick={() => {
              capture.clear()
              if (review) panel()
            }}
          >
            Discard
          </button>
          <button className="btn small" onClick={() => setDiscard(false)}>
            Cancel
          </button>
        </div>
      )}
      {capture.error && <p className="error-message">{capture.error}</p>}
      {review ? (
        <ReviewForm take={take} replay={replay} name={name} mix={mix} />
      ) : (
        <div className="row wrap">
          <button className="chip" onClick={() => ui({ modal: 'review', reviewId: undefined })}>
            <AudioLines />
            Ask Astra to {take.video ? 'review my hands' : 'listen'}
          </button>
          <TakeLessonButton take={take} disabled={saving} />
          {!take.video && (
            <button className="chip" onClick={() => startTrade({ take, name })}>
              <Repeat2 />
              Trade two bars
            </button>
          )}
          {take.meta.notes.length > 0 && (
            <button className="chip" onClick={() => midiFile(take.meta)}>
              <FileMusic />
              MIDI
            </button>
          )}
        </div>
      )}
    </section>
  )
}

export function RecordingBar() {
  const c = useCapture(),
    input = useBook((s) => s.preferences.audioId)
  const t = useTransport()
  if (c.busy)
    return (
      <div className="recording-bar row" role="status">
        <span className="red-dot" />
        {c.options?.camera && <Camera />}
        {c.recording
          ? 'Recording · ' + timeText(c.seconds)
          : c.mode === 'armed'
            ? 'Count in · ' + Math.max(1, Math.ceil(-t.beat / pulseGrid(t.options?.phrase.meter).pulse))
            : c.mode === 'opening'
              ? 'Opening input…'
              : 'Finishing…'}
        <button
          className="text-link"
          disabled={c.mode === 'stopping'}
          onClick={() => {
            t.stop()
            if (c.recording) void c.finish()
            else c.cancel()
          }}
        >
          <Square fill="currentColor" />
          Stop
        </button>
      </div>
    )
  return (
    <div className="recording-source">
      {c.error && (
        <p role="alert" className="error-message">
          {c.error}
        </p>
      )}
      <button className="mini-link" onClick={() => panel('connect')}>
        {input && !simulatedInput(input) ? <Mic /> : <AudioLines />}Record from{' '}
        {simulatedInput(input) ? 'simulated input' : input ? 'audio input' : 'virtual OP-1'}
        <ChevronDown />
      </button>
    </div>
  )
}

function SavedReview({ take }: { take: Take }) {
  const [mix, choose] = useState<Blob>()
  return (
    <>
      <MediaPlayer take={take} choose={choose} />
      {take.meta.practice && !take.meta.notes.length && <AudioTiming take={take} />}
      <ReviewForm take={take} mix={mix} />
    </>
  )
}
export function ReviewDialog() {
  const { reviewId } = useUI()
  const cap = useCapture()
  const takes = useBook((s) => s.takes)
  const [id, select] = useState(reviewId ?? (cap.preview ? '' : takes[0]?.id))
  const meta = takes.find((t) => t.id === id)
  const { take, error } = useSavedTake(meta)
  return (
    <DialogBox title="Listen together" sub="Take review" onClose={() => ui({ reviewId: undefined })}>
      {takes.length > 0 && (
        <select
          className="select"
          value={id ?? ''}
          aria-label="Choose a take"
          onChange={(e) => select(e.target.value)}
        >
          {cap.preview && <option value="">Unsaved take</option>}
          {takes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
      {id && take ? (
        <SavedReview key={id} take={take} />
      ) : id ? (
        <p>{error || 'Opening recording…'}</p>
      ) : cap.preview ? (
        <TakePreview review />
      ) : (
        <p>
          Record a take in Jam or Make it yours. You can play it back here before deciding whether to send
          it.
        </p>
      )}
    </DialogBox>
  )
}

export function CameraDialog() {
  const c = useCapture()
  const { page, custom, jamPhrase } = useUI()
  const b = getBook(),
    l = lessonById(b.lessonId)
  const [error, setError] = useState('')
  const preview = useRef<HTMLVideoElement>(null)
  const started = useRef(false)
  const phrase: Phrase =
    page === 'jam'
      ? (jamPhrase ?? { hits: [], kind: machine.kind, beats: 16 })
      : (custom ?? (b.stage === 0 ? warmup(l, b.warm) : l.phrase))
  const withGuide = phrase.hits.length > 0
  useEffect(() => {
    if (preview.current && c.videoStream) preview.current.srcObject = c.videoStream
  }, [c.videoStream])
  useEffect(
    () => () => {
      if (!started.current && c.options?.guide === 'Hand check' && c.busy) c.cancel()
    },
    [],
  )
  const arm = async () => {
    stopSpeech()
    transport.stop()
    setError('')
    const ok = await c.arm({
      lesson: page === 'jam' ? 'jam' : l.id,
      project: page === 'jam' ? undefined : l.project,
      guide: 'Hand check',
      intent: page === 'jam' ? 'Free jam · hand position' : l.tryIt,
      camera: true,
      maxSeconds: 65,
    })
    if (!ok) setError(c.error || 'Camera setup canceled.')
  }
  const start = () => {
    started.current = true
    if (withGuide) machine.mode(phrase.kind, true)
    ui({ modal: undefined, recipe: undefined })
    transport.start({
      mode: withGuide ? 'play' : 'jam',
      phrase,
      bpm: machine.tempo,
      count: 4,
      click: true,
      onStart: () => c.begin(),
      onEnd: async () => {
        const t = await c.finish()
        if (t) ui({ modal: 'review', reviewId: undefined })
      },
    })
  }
  return (
    <DialogBox title="Check my hands" sub="Optional camera">
      {c.preview ? (
        <>
          <p>Save or discard your current take before starting a hand check.</p>
          <TakePreview />
        </>
      ) : (
        <>
          <p>
            Point the camera down at your hands and keys. Keep faces and private details out of frame. Use
            headphones if your mic is the input.
          </p>
          <p className="small">
            After a four-beat count, play {withGuide ? 'the guided phrase' : 'four bars freely'}. The camera
            stops at the end. Watch the local replay before choosing to send audio and selected frames.
            Frames can show reach and posture. Key events measure timing.
          </p>
          <video
            className="camera-setup"
            muted
            autoPlay
            playsInline
            hidden={!c.videoStream}
            ref={preview}
          />
          {error && <p className="error-message">{error}</p>}
          {c.mode === 'armed' ? (
            <div className="row wrap">
              <button className="btn primary" onClick={start}>
                <Video />
                Record one pass
              </button>
              <button className="btn" onClick={() => panel()}>
                Cancel
              </button>
            </div>
          ) : (
            <button disabled={c.busy} onClick={arm} className="btn ink">
              <Camera />
              {c.busy ? 'Opening…' : 'Preview camera'}
            </button>
          )}
          <button className="text-link" onClick={() => panel('connect')}>
            Change audio or camera
            <ArrowRight />
          </button>
        </>
      )}
    </DialogBox>
  )
}

function SavedTake({ meta: t, compare, letter }: { meta: TakeMeta; compare?: boolean; letter?: string }) {
  const [open, setOpen] = useState(false)
  const [rename, setRename] = useState(false)
  const [name, setName] = useState(t.name)
  const [deleting, setDeleting] = useState(false)
  const shouldLoad = open || compare
  const { take, error } = useSavedTake(shouldLoad ? t : undefined)
  const lesson = course.find((l) => l.id === t.lesson)
  const personal = useShelf((v) =>
    t.lesson.startsWith('my-') ? v.studies.find((s) => s.id === t.lesson) : undefined,
  )
  return (
    <article className={'saved-take ' + (t.keeper ? 'chosen' : '')}>
      <div className="between">
        <button className="expand-take" aria-expanded={!!shouldLoad} onClick={() => setOpen(!open)}>
          <span className={'take-icon ' + (t.kind === 'drum' ? 'drum' : '')}>
            {letter ?? (t.kind === 'drum' ? <Drum /> : <Music2 />)}
          </span>
          <span>
            <strong>{t.name}</strong>
            <small>
              {new Date(t.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ·{' '}
              {timeText(t.seconds)} · {t.bpm} BPM ·{' '}
              {personal?.outline.title ?? lesson?.title ?? (t.lesson === 'album' ? 'Album' : 'Jam')}
            </small>
          </span>
        </button>
        <div className="row">
          <button
            className={'icon favorite ' + (t.keeper ? 'active' : '')}
            title={t.keeper ? 'Unmark keeper' : 'Mark as keeper'}
            aria-label={t.keeper ? 'Unmark keeper' : 'Mark as keeper'}
            aria-pressed={!!t.keeper}
            onClick={() =>
              updateTake(t.id, { keeper: !t.keeper }).catch(() =>
                notify('Could not update your keeper. Check available space.'),
              )
            }
          >
            <Star fill={t.keeper ? 'currentColor' : 'none'} />
          </button>
          {!compare && (
            <button
              className="icon"
              aria-label={open ? 'Collapse take' : 'Expand take'}
              onClick={() => setOpen(!open)}
            >
              <ChevronDown className={open ? 'rotate' : ''} />
            </button>
          )}
        </div>
      </div>
      {shouldLoad && (
        <div className="take-body stack">
          {error ? (
            <p className="error-message">{error}</p>
          ) : take ? (
            <MediaPlayer take={take} />
          ) : (
            <span>Loading…</span>
          )}
          {rename && (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim()) {
                  void updateTake(t.id, { name: name.trim() })
                    .then(() => setRename(false))
                    .catch(() => notify('Could not rename this take.'))
                }
              }}
            >
              <input
                aria-label="New take name"
                maxLength={90}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <button className="btn small">Save</button>
            </form>
          )}
          <div className="row wrap">
            {t.performance ? (
              <ReplayVersion take={t} />
            ) : (
              <button
                className="chip"
                disabled={!take}
                onClick={() => {
                  machine.setBpm(t.bpm)
                  navigate('jam', { resume: t.id, jam: 'beat' })
                }}
              >
                <Repeat2 />
                Jam over it
              </button>
            )}
            <TakeLessonButton take={take} />
            <button
              className="chip"
              disabled={!take}
              onClick={() => ui({ modal: 'review', reviewId: t.id })}
            >
              <AudioLines />
              Ask Astra
            </button>
            {!t.performance && (
              <button
                className="chip"
                disabled={!take}
                onClick={() => navigate('jam', { jam: 'arrange', arrangeSource: t.id, resume: undefined })}
              >
                Arrange
                <ArrowRight />
              </button>
            )}
            {lesson && !compare && (
              <button className="chip" onClick={() => study(lesson, 2)}>
                <BookOpen />
                Lesson
              </button>
            )}
            <button
              className="icon"
              disabled={!take}
              aria-label="Download audio"
              title="Download audio"
              onClick={() => take && downloadTake(take)}
            >
              <Download />
            </button>
            {t.notes.length > 0 && (
              <button
                className="icon"
                title="Download MIDI"
                aria-label="Download MIDI"
                onClick={() => midiFile(t)}
              >
                <FileMusic />
              </button>
            )}
            <button className="icon" aria-label="Rename" title="Rename" onClick={() => setRename(!rename)}>
              <Pencil />
            </button>
            <button
              className="icon"
              aria-label="Delete take"
              title="Delete take"
              onClick={() => setDeleting(!deleting)}
            >
              <Trash2 />
            </button>
          </div>
          {deleting && (
            <div className="row wrap">
              <p>Delete “{t.name}” from this browser?</p>
              <button
                className="btn small danger"
                onClick={() => removeTake(t.id).catch(() => notify('Could not delete this take.'))}
              >
                Delete
              </button>
              <button className="btn small" onClick={() => setDeleting(false)}>
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  )
}
export function TakeList({ takes, compare = false }: { takes: TakeMeta[]; compare?: boolean }) {
  return (
    <div className="take-list">
      {compare && takes.length > 1 && <CompareTakes key={takes[0].id + takes[1].id} takes={takes} latest />}
      {takes.map((t, i) => (
        <SavedTake
          meta={t}
          key={t.id}
          compare={compare && i < 2}
          letter={compare && i < 2 ? (takes.length === 1 ? 'A' : i === 0 ? 'B' : 'A') : undefined}
        />
      ))}
    </div>
  )
}
export function MyTakes() {
  const [recording, replay] = useState<PanelLoop>()
  const b = useBook(),
    c = useCapture()
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const takes = b.takes.filter(
    (t) =>
      (filter === 'all' ||
        (filter === 'keepers' && t.keeper) ||
        filter === t.lesson ||
        String(t.project) === filter) &&
      [t.name, t.intent, t.patch].join(' ').toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <main className="page slim stack">
      <header className="page-head between">
        <div>
          <div className="eyebrow">On this device</div>
          <h1>My takes</h1>
        </div>
        <button className="btn ink" onClick={() => navigate('jam')}>
          <Radio />
          New jam
        </button>
      </header>
      <p className="muted">
        Recordings live in this browser. Download your favorites before clearing site data or changing
        computers.
      </p>
      <SavedMoves open={replay} />
      {recording && <MovePopup loop={recording} close={() => replay(undefined)} saved />}
      <FinishedPieces />
      <BackupPanel selection={takes} />
      {c.preview && <TakePreview />}
      {b.takes.length ? (
        <>
          <div className="search-row">
            <label className="search">
              <Search />
              <input
                type="search"
                placeholder="Find a take"
                aria-label="Find a take"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <select
              className="select"
              aria-label="Filter takes"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">All takes</option>
              <option value="keepers">Keepers</option>
              <option value="jam">Jam</option>
              <option value="album">Album</option>
              {projects.map((p, i) => (
                <option value={i} key={i}>
                  {p.short}
                </option>
              ))}
            </select>
          </div>
          {takes.length > 1 && <CompareTakes key={filter + search} takes={takes} />}
          <TakeList takes={takes} />
          {!takes.length && <p>No takes here yet. Try another filter.</p>}
        </>
      ) : (
        <div className="empty card">
          <span className="large-icon">
            <AudioLines />
          </span>
          <h2>Keep a sound you made</h2>
          <p>Play a beat, a melody or just a strange noise. Record a pass and give it a name.</p>
          <button className="btn primary" onClick={() => navigate('practice')}>
            Go to practice
            <ArrowRight />
          </button>
        </div>
      )}
    </main>
  )
}
