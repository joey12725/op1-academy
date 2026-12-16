import { useEffect, useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  ExternalLink,
  Film,
  Hand,
  Headphones,
  Link2,
  Play,
  Search,
  Star,
  Trash2,
} from 'lucide-react'
import { clips, videoURL, type ClipId, type Video } from '../course/videos'
import { recipes, type RecipeId } from '../course/recipes'
import chapters from '../course/manual.json'
import { course, lessonById } from '../course/course'
import { studioFirst, missions } from '../course/studio'
import { setBook, useBook, getBook } from '../lib/progress'
import {
  arrangeLoop,
  ui,
  useUI,
  watch,
  navigate,
  showRecipe,
  panel,
  study,
  notify,
  rehearseReturn,
} from '../lib/ui'
import { api, stopSpeech } from '../lib/teacher'
import { read, write } from '../lib/storage'
import { timeText } from '../lib/music'
import { transport } from '../lib/transport'
import { DialogBox } from './Controls'
import {
  readPlaylist,
  parseTime,
  marks,
  storeMarks,
  changes,
  labForClip,
  type MarkedMove,
  type Change,
} from '../lib/video'
import { jumpTo, openLessonTool } from '../studio/state'
import { machine } from '../instrument/machine'

import { openWorkshop } from '../lessons/launch'
import { roleFrom } from '../lessons/request'
export const official = 'https://teenage.engineering/guides/op-1/original/'
type Chapter = (typeof chapters)[number]
const entries = Object.entries(clips) as [ClipId, Video][]
const topics = [...new Set(entries.map(([, v]) => v.tag))]
const techniques = Object.entries(recipes) as [RecipeId, (typeof recipes)[RecipeId]][]
const personalKey = 'videos.personal'
function openPersonal(v: Video, mark?: MarkedMove) {
  const id =
    mark?.clipId ??
    entries.find(([, clip]) => clip.id === v.id && (!mark || clip.title === mark.title))?.[0]
  ui({ modal: 'video', clip: id ?? 'personal', videoOverride: { video: v, markedTime: mark?.time } })
}
function borrow(m: Pick<MarkedMove, 'title' | 'signal' | 'change'> & { time?: number }) {
  const title = m.title + (m.time === undefined ? '' : ' · ' + timeText(m.time))
  const prompt =
    changes[m.change][1] + (m.signal ? ' You noticed “' + m.signal + '” in ' + title + '.' : '')
  arrangeLoop(m.change === 'Busier' || m.change === 'Brighter' ? 3 : 1, undefined, undefined, {
    clip: title,
    move: m.change,
    prompt,
  })
}
function MarkMoment({
  v,
  replay,
  id,
}: {
  v: Video
  replay: (seconds: number) => void
  id: ClipId | 'personal'
}) {
  const markedTime = useUI((s) => s.videoOverride?.markedTime)
  const [time, setTime] = useState(
    markedTime !== undefined ? timeText(markedTime) : v.start ? timeText(v.start) : '',
  )
  const [change, choose] = useState<Change>('Other')
  const [signal, observe] = useState('')
  const [saved, setSaved] = useState(false)
  const seconds = parseTime(time)
  const save = () => {
    if (seconds === undefined) return
    const key = v.id + '-' + seconds + '-' + change
    const move = {
      key,
      video: v,
      clipId: id === 'personal' ? undefined : id,
      time: seconds,
      title: v.title,
      change,
      signal: signal.trim(),
      date: Date.now(),
    }
    if (!storeMarks([move, ...marks().filter((x) => x.key !== key)])) {
      notify('Storage full. Save your idea outside the app.')
      return
    }
    setSaved(true)
    return move
  }
  return (
    <details className="watch-mark" open={v.tag === 'Jam' || v.tag === 'Mine'}>
      <summary>Borrow one move</summary>
      <div className="stack">
        <p className="small">
          Pause when something makes you lean in. What changed? Try the move now, or add the player time to
          save and replay it.
        </p>
        <div className="row wrap">
          <label className="field">
            Moment
            <input
              value={time}
              onChange={(e) => {
                setSaved(false)
                setTime(e.target.value)
              }}
              placeholder="1:27"
              maxLength={8}
              aria-invalid={!!time && seconds === undefined}
            />
          </label>
          <label className="field">
            What happened?
            <select
              value={change}
              onChange={(e) => {
                setSaved(false)
                choose(e.target.value as Change)
              }}
            >
              {Object.entries(changes).map(([k, [name]]) => (
                <option key={k} value={k}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <button
            className="chip"
            disabled={seconds === undefined}
            onClick={() => {
              if (seconds !== undefined) replay(seconds)
            }}
          >
            <Play />
            Replay the lead-in
          </button>
        </div>
        {!!time && seconds === undefined && (
          <p role="alert" className="error-message">
            Enter minutes and seconds like 1:27, or a number of seconds.
          </p>
        )}
        <label className="field">
          What told you it was coming?
          <input
            value={signal}
            placeholder="The hi-hat sped up just before…"
            maxLength={180}
            onChange={(e) => {
              setSaved(false)
              observe(e.target.value)
            }}
          />
        </label>
        <p className="small">{changes[change][1]}</p>
        <div className="row wrap">
          <button
            className="btn small ink"
            onClick={() => {
              const m = seconds === undefined ? undefined : save()
              borrow(m ?? { title: v.title, signal: signal.trim(), change, time: seconds })
            }}
            disabled={!!time.trim() && seconds === undefined}
          >
            Try on my groove
            <ArrowRight />
          </button>
          <button className="chip" disabled={seconds === undefined} onClick={save}>
            <Star />
            {saved ? 'Saved in My moves' : 'Save moment'}
          </button>
        </div>
      </div>
    </details>
  )
}
function MarkShelf({ query }: { query: string }) {
  const [data, reload] = useState(marks)
  useEffect(() => {
    const refresh = () => reload(marks())
    window.addEventListener('studio-marks', refresh)
    return () => window.removeEventListener('studio-marks', refresh)
  }, [])
  const filtered = data.filter((m) =>
    [m.title, m.video.by, m.signal, changes[m.change][0]].join(' ').toLowerCase().includes(query),
  )
  if (!filtered.length)
    return (
      <p>
        {data.length
          ? 'No moves match that search.'
          : 'Open a jam and mark the moment you lean in. Your favorite moves will live here.'}
      </p>
    )
  return (
    <div className="video-list">
      {filtered.map((m) => (
        <article className="card stack marked" key={m.key}>
          <div className="between">
            <div className="eyebrow">
              {changes[m.change][0]} · {timeText(m.time)}
            </div>
            <button
              className="icon"
              aria-label={'Remove moment from ' + m.title}
              onClick={() => storeMarks(marks().filter((x) => x.key !== m.key))}
            >
              <Trash2 />
            </button>
          </div>
          <h3>{m.title}</h3>
          <span className="micro">{m.video.by}</span>
          {m.signal && <p>{m.signal}</p>}
          <p className="small">{changes[m.change][1]}</p>
          <div className="row wrap">
            <button
              className="chip"
              onClick={() =>
                openPersonal({ ...m.video, start: Math.max(0, m.time - 10), end: m.time + 8 }, m)
              }
            >
              <Play />
              Hear the lead-in
            </button>
            <button className="text-link" onClick={() => borrow(m)}>
              Try on my groove
              <ArrowRight />
            </button>
          </div>
        </article>
      ))}
    </div>
  )
}
function PracticeVideo({ v, id }: { v: Video; id: ClipId | 'personal' }) {
  const transcript =
    id === 'feral' ? 'feral-transcript-97789096' : id === 'instinct' ? 'instinct-97788846' : undefined
  const [embed, setEmbed] = useState(false)
  const [excerpt, part] = useState<{ start: number; end: number; key: number }>()
  const play = () => {
    stopSpeech()
    transport.stop()
    machine.stopTape()
    setEmbed(true)
  }
  const tryKeys = () => {
    const book = getBook()
    const lesson = lessonById(book.lessonId)
    const mission = missions[lesson.id]
    if (
      page === 'practice' &&
      (mission !== undefined || studioFirst(lesson)) &&
      book.stage !== 0 &&
      !useUI.getState().custom
    ) {
      if (mission !== undefined) arrangeLoop(mission, undefined, lesson.id)
      else openLessonTool(lesson)
      if (transcript) {
        machine.mode('drum', true)
        machine.pickSeq('Finger')
        jumpTo('sequence')
      }
      ui({ teacherPrompt: v.challenge, jamIntent: v.challenge })
      window.scrollTo(0, 0)
      return
    }
    if (transcript) {
      if (page !== 'jam') navigate('jam')
      else panel()
      machine.mode('drum', true)
      machine.pickSeq('Finger')
      jumpTo('sequence')
      ui({ teacherPrompt: v.challenge, jamIntent: v.challenge })
      window.scrollTo(0, 0)
      return
    }
    if (page === 'practice') {
      panel()
      ui({ teacherPrompt: v.challenge })
      return
    }
    const tool = labForClip(id)
    if (tool === 'arrange') arrangeLoop(1)
    else {
      if (page === 'jam') panel()
      else navigate('jam')
      jumpTo(tool)
    }
    ui({ teacherPrompt: v.challenge, jamIntent: v.challenge })
  }
  const related = course.filter((l) => l.clip === id)
  const page = useUI((s) => s.page)
  const duration = v.end && v.start !== undefined ? v.end - v.start : null
  const params = new URLSearchParams({
    playsinline: '1',
    rel: '0',
    autoplay: '1',
    start: String(excerpt?.start ?? v.start ?? 0),
    ...(excerpt || v.end ? { end: String(excerpt?.end ?? v.end) } : {}),
  })
  return (
    <>
      <div className="video-card">
        {!embed ? (
          <div className="poster">
            <div className="eyebrow">
              {v.by} · {v.tag}
            </div>
            <h2>{v.title}</h2>
            <button className="btn light" onClick={play}>
              <Play fill="currentColor" />
              Watch {duration ? duration + ' seconds' : 'on YouTube'}
            </button>
            <small>Loads the embedded YouTube player</small>
          </div>
        ) : (
          <iframe
            key={excerpt?.key ?? 0}
            title={v.title}
            referrerPolicy="strict-origin-when-cross-origin"
            allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            src={'https://www.youtube-nocookie.com/embed/' + v.id + '?' + params}
          />
        )}
      </div>
      <div className="between wrap">
        <h3>{v.by}</h3>
        <button
          type="button"
          className="chip"
          onClick={() =>
            openWorkshop({
              page: 'create',
              seed: {
                tab: 'video',
                link: videoURL(excerpt ? { ...v, ...excerpt } : v),
                videoTitle: v.title,
                question: v.challenge,
                role: roleFrom(v.challenge),
              },
            })
          }
        >
          Make a lesson from this
        </button>
        <a
          className="text-link"
          href={videoURL(excerpt ? { ...v, ...excerpt } : v)}
          target="_blank"
          rel="noreferrer"
        >
          Open on YouTube
          <ExternalLink />
        </a>
      </div>
      <div className="aside-note">
        <Headphones />
        <div>
          <b>Listen for one thing</b>
          <p>{v.question}</p>
        </div>
      </div>
      {v.title.includes('OP-1 Field') && (
        <p className="small">
          This performance uses the Field. Borrow the musical move on your original OP-1. Sounds and effects
          can differ.
        </p>
      )}
      {transcript && (
        <a
          className="text-link"
          target="_blank"
          rel="noreferrer"
          href={'https://www.patreon.com/redmeansrecording/posts/' + transcript}
        >
          Read the artist’s transcript
          <ExternalLink />
        </a>
      )}
      {excerpt && (
        <button className="text-link" onClick={() => part(undefined)}>
          Back to original video
        </button>
      )}
      <MarkMoment
        id={id}
        v={v}
        replay={(second) => {
          play()
          part({ start: Math.max(0, second - 10), end: second + 6, key: Date.now() })
          document.querySelector('.video-card')?.scrollIntoView({ block: 'start' })
        }}
      />
      <div className="stack">
        <h3>Now try it</h3>
        <p>{v.challenge}</p>
      </div>
      <div className="row wrap">
        <button className="btn primary" onClick={tryKeys}>
          {transcript ? 'Try with Finger' : 'Try on keys'}
          <ArrowRight />
        </button>
        {related[0] && (
          <button className="btn outline" onClick={() => study(related[0], 1)}>
            <BookOpen />
            {related[0].title}
          </button>
        )}
      </div>
    </>
  )
}
export function VideoDialog() {
  const key = useUI((s) => s.clip),
    override = useUI((s) => s.videoOverride),
    v = override?.video ?? (key === 'personal' ? clips.intro : clips[key])
  return (
    <DialogBox title="Watch and play" large sub="Video workshop">
      <PracticeVideo v={v} id={key} />
    </DialogBox>
  )
}

function Videos({ query }: { query: string }) {
  const [topic, setTopic] = useState('All')
  const [adding, setAdding] = useState(false)
  const [urls, setUrls] = useState('')
  const starred = useBook((s) => s.starred)
  const [personal, setPersonal] = useState<Video[]>(() => read(personalKey, []))
  const save = (items: Video[]) => {
    setPersonal(items)
    write(personalKey, items)
  }
  const items: [string, Video][] = [
    ...personal.map((v): [string, Video] => ['my-' + v.id + '-' + v.start, v]),
    ...entries,
  ]
  const list = items.filter(
    ([k, v]) =>
      (topic === 'All' || topic === v.tag || (topic === 'Starred' && starred.includes(k))) &&
      [v.by, v.title, v.question, v.challenge, v.tag].join(' ').toLowerCase().includes(query),
  )
  return (
    <div className="stack">
      <div className="row wrap tabs">
        {['All', ...topics, 'Starred', 'Mine', 'My moves'].map((t) => (
          <button key={t} className={'chip ' + (topic === t ? 'on' : '')} onClick={() => setTopic(t)}>
            {t === 'Starred' && <Star />}
            {t}
          </button>
        ))}
        <button className="chip" onClick={() => setAdding(!adding)}>
          <Link2 />
          Add a link
        </button>
      </div>
      {!query && (topic === 'Jam' || topic === 'All') && (
        <div className="listen-study between wrap">
          <div>
            <strong>How to end a loop</strong>
            <p className="small">Hear two endings. Try the break and return in six bars.</p>
          </div>
          <button className="chip" onClick={() => rehearseReturn()}>
            <Headphones />
            Play the return
          </button>
        </div>
      )}
      {adding && (
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const parsed = readPlaylist(urls)
            if (!parsed.length) {
              notify(
                'Paste individual YouTube video links or choose a playlist CSV. A playlist URL alone has no video IDs.',
              )
              return
            }
            const next = parsed.map((v, i) => ({
              ...v,
              by: 'My inspiration',
              title: String(form.get('name') || 'Saved jam') + (parsed.length > 1 ? ' ' + (i + 1) : ''),
              tag: 'Mine',
              question: 'What is one move you could borrow?',
              challenge: String(form.get('try') || 'Change one detail in your last take using this idea.'),
            }))
            save([
              ...next,
              ...personal.filter((v) => !next.some((m) => m.id === v.id && m.start === v.start)),
            ])
            setTopic('Mine')
            setAdding(false)
            setUrls('')
            notify('Saved ' + parsed.length + ' ' + (parsed.length === 1 ? 'video' : 'videos') + ' here.')
          }}
        >
          <h3>Turn a saved jam into a workshop</h3>
          <label className="field">
            YouTube video links
            <textarea
              name="url"
              placeholder="https://youtu.be/…"
              value={urls}
              onChange={(e) => setUrls(e.target.value)}
              rows={3}
              required
            />
          </label>
          <p className="small">
            One video per line. Or choose a playlist CSV from Google Takeout. The first 500 video IDs stay
            here on your device. You can keep your playlist private.
          </p>
          <label className="field small">
            Import playlist CSV
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              onChange={async (e) => {
                const file = e.target.files?.[0]
                if (!file) return
                if (file.size > 5e6) {
                  notify('Choose a playlist under 5 MB.')
                  return
                }
                try {
                  const vs = readPlaylist(await file.text())
                  setUrls(
                    vs.map((v) => 'https://youtu.be/' + v.id + (v.start ? '?t=' + v.start : '')).join('\n'),
                  )
                  notify(vs.length + ' video IDs found.')
                } catch {
                  notify('Could not open that file.')
                }
              }}
            />
          </label>
          <label className="field">
            Title
            <input name="name" maxLength={96} placeholder="A jam I love" />
          </label>
          <label className="field">
            What do you want to try?
            <input name="try" maxLength={256} placeholder="Recreate the pause before the bass comes back" />
          </label>
          <button className="btn ink small">Save locally</button>
        </form>
      )}
      {topic === 'OP-1 series' && (
        <a
          className="text-link"
          rel="noreferrer"
          target="_blank"
          href="https://www.youtube.com/playlist?list=PLcaEIjiwaCmS4RmJKZkLRIngREV8o_BCz"
        >
          Red Means Recording · full playlist
          <ExternalLink />
        </a>
      )}
      {topic === 'My moves' ? (
        <MarkShelf query={query} />
      ) : (
        <>
          <div className="video-list">
            {list.map(([k, v]) => {
              const saved = starred.includes(k)
              return (
                <article className="clip-entry" key={k}>
                  <button
                    className="play-clip"
                    onClick={() => (v.tag === 'Mine' ? openPersonal(v) : watch(k as ClipId))}
                  >
                    <span className={'clip-symbol tint-' + ((topics.indexOf(v.tag) + 1) % 6)}>
                      <Play fill="currentColor" />
                    </span>
                    <div>
                      <span className="eyebrow">{v.by}</span>
                      <strong>{v.title}</strong>
                      <p>{v.question}</p>
                      <span className="micro">
                        {v.tag}
                        {v.start !== undefined
                          ? ' · ' + timeText(v.start) + (v.end ? '–' + timeText(v.end) : '')
                          : ''}
                      </span>
                    </div>
                  </button>
                  <div className="row">
                    {v.tag === 'Mine' && (
                      <button
                        className="icon"
                        aria-label="Remove link"
                        onClick={() => save(personal.filter((e) => e !== v))}
                      >
                        <Trash2 />
                      </button>
                    )}
                    <button
                      className={'icon favorite ' + (saved ? 'active' : '')}
                      aria-label={saved ? 'Unstar' : 'Star'}
                      aria-pressed={saved}
                      onClick={() =>
                        setBook({ starred: saved ? starred.filter((s) => s !== k) : [...starred, k] })
                      }
                    >
                      <Star fill={saved ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
          {!list.length && (
            <p>
              {topic === 'Mine'
                ? 'Paste a video link to start your own collection.'
                : 'No matching workshops. Try another search or category.'}
            </p>
          )}
        </>
      )}
    </div>
  )
}
export function ChapterReader({ chapter: c, query = '' }: { chapter: Chapter; query?: string }) {
  const [text, setText] = useState('')
  const [pending, setPending] = useState(false)
  const [missing, setMissing] = useState(false)
  const load = async () => {
    if (text) {
      setText('')
      return
    }
    setPending(true)
    try {
      const result = await api<{ text: string }>('guide/' + c.slug)
      setText(result.text)
    } catch {
      setMissing(true)
    } finally {
      setPending(false)
    }
  }
  const lines = text.split('\n')
  return (
    <article className="chapter card stack">
      <h3>{c.title}</h3>
      <p>{c.summary}</p>
      <div className="row wrap">
        {!missing && (
          <button className="chip" onClick={load} disabled={pending}>
            <BookOpen />
            {text ? 'Hide chapter' : 'Read locally'}
          </button>
        )}
        <a className="text-link" href={official + c.slug} target="_blank" rel="noreferrer">
          Official guide
          <ExternalLink />
        </a>
        {techniques
          .filter(([, r]) => r.manual === c.slug)
          .map(([k, r]) => (
            <button key={k} onClick={() => showRecipe(k)} className="text-link">
              <Hand />
              {r.title}
            </button>
          ))}
      </div>
      {missing && (
        <p className="small">
          The local manual is optional. Use the official guide or run <code>npm run guide</code> on this
          computer to save a reading copy.
        </p>
      )}
      {text && (
        <div className="chapter-reader" tabIndex={0}>
          <p className="micro">
            Teenage Engineering · local reading copy · images and layout on the official site
          </p>
          {lines.map((line, i) =>
            /^\d+\.\d*\s/.test(line) ? (
              <h4 key={i}>{line}</h4>
            ) : (
              <p key={i}>{query && line.toLowerCase().includes(query) ? <mark>{line}</mark> : line}</p>
            ),
          )}
        </div>
      )}
    </article>
  )
}
function Guide({ query }: { query: string }) {
  const [matching, setMatching] = useState<string[]>([])
  useEffect(() => {
    const ac = new AbortController()
    if (query.length < 2) {
      setMatching([])
      return
    }
    const timer = setTimeout(
      () =>
        api<{ matches: string[] }>('guide-search?q=' + encodeURIComponent(query), undefined, ac.signal)
          .then((r) => setMatching(r.matches))
          .catch(() => {}),
      200,
    )
    return () => {
      clearTimeout(timer)
      ac.abort()
    }
  }, [query])
  const list = chapters.filter(
    (c) =>
      [c.title, c.summary, c.slug].join(' ').toLowerCase().includes(query) || matching.includes(c.slug),
  )
  return (
    <div className="stack">
      <div className="aside-note">
        <BookOpen />
        <div>
          <b>Original OP-1</b>
          <p>
            These notes cover the original mini-USB model. Check the{' '}
            <a href="https://teenage.engineering/downloads/op-1/original" target="_blank" rel="noreferrer">
              official software releases
            </a>{' '}
            for changes since the printed guide.
          </p>
        </div>
      </div>
      {list.map((c) => (
        <ChapterReader key={c.slug} chapter={c} query={query} />
      ))}
      {!list.length && <p>No matching chapters. Try another phrase.</p>}
    </div>
  )
}
export function Library() {
  const key = useUI((s) => s.library)
  const [q, setQ] = useState('')
  const query = q.trim().toLowerCase()
  const moves = techniques.filter(([, r]) =>
    [r.title, ...r.moves.map((m) => m.text)].join(' ').toLowerCase().includes(query),
  )
  return (
    <main className="page stack">
      <header className="page-head between">
        <div>
          <div className="eyebrow">Watch, listen, try</div>
          <h1>Library</h1>
        </div>
        <label className="search">
          <Search />
          <input
            aria-label="Search library"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search this collection"
          />
        </label>
      </header>
      <div className="segmented" role="group" aria-label="Collection">
        {(['videos', 'moves', 'manual'] as const).map((v, i) => (
          <button
            key={v}
            className={key === v ? 'selected' : ''}
            onClick={() => {
              ui({ library: v })
              setQ('')
            }}
          >
            {[<Film />, <Hand />, <BookOpen />][i]}
            {['Video workshops', 'Walkthroughs', 'Manual'][i]}
          </button>
        ))}
      </div>
      {key === 'videos' ? (
        <Videos query={query} />
      ) : key === 'manual' ? (
        <Guide query={query} />
      ) : (
        <div className="recipe-grid">
          {moves.map(([id, r]) => (
            <button className="card stack" key={id} onClick={() => showRecipe(id)}>
              <div className="eyebrow">{r.moves.length} steps</div>
              <h3>{r.title}</h3>
              <p>{r.moves[0].text}</p>
              <span className="text-link">
                Show on OP-1
                <ArrowRight />
              </span>
            </button>
          ))}
          {!moves.length && <p>No matching walkthroughs.</p>}
        </div>
      )}
    </main>
  )
}
