import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, ExternalLink, FileMusic, Search } from 'lucide-react'
import { api } from '../lib/teacher'
import { clamp, timeText } from '../lib/music'
import { bandOptions, savedSong, recoverAddress, type OriginalParts } from './band'
import { FindPassage } from './FindPassage'
import { ChooseBand } from './SongParts'
import { firstBar, arrangePart, type PartSettings } from './passage'
import {
  rankedParts,
  instrumentName,
  secondsAt,
  suggestedRole,
  type MidiSong,
  type PartRole,
  midiLimit,
} from './midi'
import { openScore, loadScore } from './scoreFile'
import { publicLink, type LessonSource } from './types'
import type { Prepared } from './author'
import { Comparison, Timeline } from './common'
import { catalogLink, type RequestSeed } from './request'
import { useListen } from './listen'

type Match = {
  id: number
  name: string
  match: 'title' | 'possible'
  page?: string
  catalog?: 'score'
  author?: string
}
type Selected = {
  song: MidiSong
  source: LessonSource
  saved?: { track: number; role: PartRole; base: number; start: number; original?: OriginalParts }
}
type Update = (p?: Prepared) => void
const reduction = (role: PartRole) =>
  role === 'Chords' || role === 'Drums' ? 'full' : role === 'Bass' ? 'low' : 'top'
export function suggestPassage(song: MidiSong, role: PartRole, track?: number, bar?: number): PartSettings {
  const index = track ?? rankedParts(song, role)[0],
    p = song.parts[index]
  const use =
    role === 'Arrangement' || role === 'Sound'
      ? role
      : p.drum
        ? 'Drums'
        : role === 'Drums'
          ? suggestedRole(p)
          : role
  const first = bar !== undefined && bar < song.bars.length ? bar : firstBar(song, p)
  const settings: PartSettings = {
    track: index,
    role: use,
    reduction: reduction(use),
    grid: 0,
    first,
    bars: Math.min(2, song.bars.length - first),
  }
  return settings
}
export function distribution(song: MidiSong, index: number) {
  const notes = song.parts[index].notes
  const count = Math.min(122, song.bars.length),
    bins = new Array<number>(count).fill(0)
  let b = 0
  for (const note of notes) {
    while (b + 1 < song.bars.length && song.bars[b + 1].beat <= note.beat) b++
    bins[Math.floor((b * count) / song.bars.length)]++
  }
  return bins
}
function PartPicker({
  excerpt,
  choice,
  role,
  setRole,
  onChange,
  clear,
  bar,
}: {
  choice: Selected
  excerpt?: Blob
  role: PartRole
  setRole: (role: PartRole) => void
  onChange: Update
  clear: () => void
  bar?: number
}) {
  const { song, source, saved } = choice
  const base = saved?.base ?? 0
  const [pick, set] = useState(() => {
    const initial = suggestPassage(song, role, saved?.track, saved ? 0 : bar)
    if (saved) initial.bars = song.bars.length
    return initial
  })
  const part = song.parts[pick.track],
    player = useListen()
  const bars = song.bars.length
  const update = (changes: Partial<PartSettings>) => {
    player.stop()
    set((old) => {
      const next = { ...old, ...changes }
      return { ...next, bars: Math.min(next.bars, bars - next.first) }
    })
  }
  const choose = (index: number) => {
    const next = suggestPassage(song, role, index, pick.first)
    next.bars = pick.bars
    next.grid = pick.grid
    player.stop()
    select(undefined)
    set(next)
    setRole(next.role)
  }
  useEffect(() => {
    if (role !== pick.role) {
      player.stop()
      if (role === 'Sound' || role === 'Arrangement') {
        set({ ...pick, role })
        return
      }
      select(undefined)
      const next = suggestPassage(song, role, undefined, pick.first)
      set({ ...next, bars: pick.bars, grid: pick.grid })
    }
  }, [role])
  const [selection, select] = useState<number[] | undefined>(() =>
    saved ? song.parts.map((_, i) => i).filter((i) => i !== saved.track) : undefined,
  )
  const band = useMemo(() => bandOptions(song, pick), [song, pick])
  const options = useMemo(() => rankedParts(song, role), [song, role])
  const shape = useMemo(() => distribution(song, pick.track), [song, pick.track])
  const max = Math.max(1, ...shape)
  const result = useMemo(() => {
    if (pick.role !== role)
      return {
        error:
          role === 'Drums'
            ? 'No drum channel in this file. Choose a pitched role or another arrangement.'
            : 'Only drum notes here. Choose Drums or another arrangement.',
      }
    try {
      const value = arrangePart(song, pick, source)
      const others = selection ? band.available.filter((p) => selection.includes(p.part)) : band.suggested
      if (saved) {
        value.source.bar = base + pick.first + 1
        value.source.start = (value.source.start ?? 0) + saved.start
        value.source.end = (value.source.end ?? 0) + saved.start
        value.source.anchors = value.source.anchors?.map((t) => t + saved.start)
        value.source.part = instrumentName(song.parts[pick.track])
        value.source.changes.unshift('From your saved bars at the lesson tempo.')
      }
      if (others.length) value.source.companions = others
      if (saved?.original) recoverAddress(value, saved.original, pick)
      if (value.source.scorePlan) {
        value.source.scorePlan.players = value.source.companions?.map((p) => p.part) ?? []
        value.source.scorePlan.fixedBand = !!selection && !saved?.original
      }
      return { value }
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Try another part.' }
    }
  }, [pick, source, song, role, band, selection, saved, base])
  useEffect(() => {
    onChange(result.value)
  }, [result, onChange])
  const entry = firstBar(song, part)
  const chosen = result.value,
    link = publicLink(source)
  const shift = (d: number) => update({ first: clamp(pick.first + d, 0, bars - 1) })
  return (
    <div className="my-stack">
      <div className="between wrap">
        <div>
          <div className="eyebrow">
            {saved ? 'Your saved passage' : source.kind === 'midi' ? 'MIDI' : 'Community score'} ·{' '}
            {timeText(song.seconds)} · {bars} bars
          </div>
          <strong>{source.title}</strong>{' '}
          {link && (
            <a className="mini-link" href={link} rel="noreferrer" target="_blank">
              Source <ExternalLink />
            </a>
          )}
        </div>
        <button className="chip" type="button" onClick={clear}>
          Change file
        </button>
      </div>
      {excerpt && !saved && (
        <FindPassage
          song={song}
          clip={excerpt}
          pick={pick}
          choose={(next) => {
            player.stop()
            if (next.track !== pick.track) select(undefined)
            set(next)
          }}
        />
      )}
      <div className="my-fields">
        <label>
          Instrument part
          <select aria-label="Instrument part" value={pick.track} onChange={(e) => choose(+e.target.value)}>
            {options.map((i) => {
              const p = song.parts[i]
              return (
                <option key={i} value={i}>
                  {i + 1}. {instrumentName(p)} · {suggestedRole(p)} · {p.notes.length} hits
                </option>
              )
            })}
          </select>
        </label>
        <label>
          How much to play
          <select
            aria-label="How much to play"
            value={pick.reduction}
            onChange={(e) => update({ reduction: e.target.value as PartSettings['reduction'] })}
          >
            <option value="full">{part.drum ? 'All drums' : 'Full part'}</option>
            {part.drum ? (
              <option value="core">Kick, snare &amp; clap</option>
            ) : (
              <>
                <option value="top">Top line</option>
                <option value="low">Lowest line</option>
              </>
            )}
          </select>
        </label>
      </div>
      {chosen && (
        <>
          {' '}
          <ChooseBand
            target={chosen.target}
            parts={chosen.source.companions ?? []}
            player={player}
            change={select}
            {...band}
          />
          {!chosen.source.companions && (
            <Comparison value={chosen.target} source={chosen.source} player={player} />
          )}
        </>
      )}
      {bars > 2 && (
        <div className="my-density" title="Drag to a bar. Taller marks have more notes.">
          <svg viewBox="0 0 640 66" preserveAspectRatio="none" aria-hidden="true">
            {shape.map((n, i) => {
              const h = 2 + 60 * Math.sqrt(n / max)
              return (
                <rect
                  key={i}
                  x={(640 * i) / shape.length}
                  y={64 - h}
                  width={(638 / shape.length) * 0.85}
                  height={h}
                  rx={1.4}
                  fill={n ? '#7e96b0' : '#d7dce0'}
                />
              )
            })}
            <rect
              x={(640 * pick.first) / bars}
              y={0}
              width={Math.max(3, (640 * pick.bars) / bars)}
              height={66}
              fill="#ff632a"
              fillOpacity=".68"
            />
          </svg>
          <input
            type="range"
            aria-label="Find a passage by bar"
            min={1}
            max={bars}
            value={pick.first + 1}
            onChange={(e) => update({ first: +e.target.value - 1 })}
          />
        </div>
      )}
      <div className="my-bar-fields">
        <label>
          Start bar
          <input
            aria-label="Start bar"
            type="number"
            min={base + 1}
            max={base + bars}
            key={pick.first}
            defaultValue={pick.first + 1 + base}
            onBlur={(e) => update({ first: clamp(Math.round(+e.target.value || 1) - base, 1, bars) - 1 })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }}
          />
        </label>
        <label>
          Bars
          <select
            aria-label="Bars to practice"
            value={pick.bars}
            onChange={(e) => update({ bars: +e.target.value })}
          >
            {Array.from({ length: Math.min(8, bars - pick.first) }, (_, i) => (
              <option key={i}>{i + 1}</option>
            ))}
          </select>
        </label>
        <label>
          Timing
          <select
            aria-label="Timing grid"
            value={pick.grid}
            onChange={(e) => update({ grid: +e.target.value })}
          >
            <option value={0}>As written</option>
            <option value={4}>Sixteenths</option>
            <option value={3}>Triplets</option>
            <option value={2}>Eighths</option>
          </select>
        </label>
        <div className="row">
          <button type="button" className="chip" disabled={!pick.first} onClick={() => shift(-pick.bars)}>
            Earlier
          </button>
          <button
            type="button"
            className="chip"
            disabled={pick.first + pick.bars >= bars}
            onClick={() => shift(pick.bars)}
          >
            Later
          </button>
        </div>
      </div>
      <div className="between wrap">
        <span className="small">
          Bar {pick.first + base + 1} starts at{' '}
          {timeText((saved?.start ?? 0) + secondsAt(song.tempo, song.bars[pick.first].beat))} ·{' '}
          {song.bars[pick.first].meter}
        </span>
        <button className="mini-link" type="button" onClick={() => update({ first: firstBar(song, part) })}>
          First notes
        </button>
      </div>
      {result.error && (
        <div className="row wrap">
          <p role="alert">{result.error}</p>
          {role === pick.role && pick.first !== entry && (
            <button type="button" className="chip" onClick={() => update({ first: entry, bars: 1 })}>
              First notes · bar {entry + 1 + base}
            </button>
          )}
        </div>
      )}
      {chosen && (
        <>
          <Timeline value={chosen.target} fraction={player.playing ? player.fraction : undefined} />
          {bars > 2 && (
            <p className="small">
              Is this the part you remember? Move along the strip to try a different passage.
            </p>
          )}
          {chosen.source.companions && (
            <Comparison value={chosen.target} source={chosen.source} player={player} />
          )}
          {chosen.source.changes.length > 0 && (
            <p className="my-caution">{chosen.source.changes.join(' ')}</p>
          )}
        </>
      )}
    </div>
  )
}
export async function arrangement(m: Match, signal: AbortSignal) {
  return loadScore(m.id, m.catalog === 'score', signal)
}
export function SongPicker({
  excerpt,
  seed,
  role,
  setRole,
  onChange,
}: {
  seed: RequestSeed
  excerpt?: Blob
  role: PartRole
  setRole: (r: PartRole) => void
  onChange: Update
}) {
  const [title, name] = useState(seed.title?.slice(0, 280) ?? ''),
    [artist, by] = useState(seed.artist?.slice(0, 100) ?? '')
  const [selected, select] = useState<Selected | undefined>(() =>
      seed.savedBars ? savedSong(seed.savedBars.record, seed.savedBars.track) : undefined,
    ),
    [matches, setResults] = useState<Match[]>(),
    [more, showMore] = useState(false)
  const [error, report] = useState(''),
    [pending, status] = useState('')
  const current = useRef<AbortController>(undefined)
  const file = useRef<HTMLInputElement>(null)
  const [textOnly, skip] = useState(false)
  const active = seed.source?.catalog
  const direct = catalogLink(title)
  const titleIsURL = /https?:\/\//i.test(title)
  useEffect(() => () => current.current?.abort(), [])
  useEffect(() => {
    if (!selected)
      onChange(
        textOnly && title.trim() && !titleIsURL
          ? {
              source: {
                kind: 'song',
                title: title.trim(),
                artist: artist.trim() || undefined,
                changes: [],
              },
            }
          : undefined,
      )
  }, [textOnly, title, artist, selected, onChange])
  const start = async (msg: string, exec: (s: AbortSignal) => Promise<void>) => {
    current.current?.abort()
    const c = new AbortController()
    current.current = c
    report('')
    status(msg)
    skip(false)
    try {
      await exec(c.signal)
    } catch (err) {
      if (!c.signal.aborted) report(err instanceof Error ? err.message : 'Choose another source.')
    } finally {
      if (!c.signal.aborted) status('')
    }
  }
  const load = (item?: Match) =>
    start(item ? 'Opening ' + item.name + '…' : 'Opening the score…', async (signal) => {
      if (!item && !direct) return
      const m = item ?? (await api<Match>('linked-score', direct!.ref, signal))
      const song = await arrangement(m, signal)
      signal.throwIfAborted()
      const type = m.catalog === 'score' ? 'score' : 'midi'
      select({
        song,
        source: {
          kind: type,
          title: m.name.slice(0, 220),
          artist: artist.trim() || undefined,
          catalog: {
            kind: m.catalog ?? 'bitmidi',
            id: m.id,
            page: m.page,
            credit: m.author?.slice(0, 160) || undefined,
          },
          changes: [],
        },
      })
    })
  const upload = (f: File) =>
    start('Reading the file on this device…', async (signal) => {
      if (f.size > midiLimit) throw Error('Choose a MIDI or score file up to 4 MB.')
      const raw = await f.arrayBuffer()
      const score = /\.sequence$/i.test(f.name)
      const song = await openScore(raw, score)
      signal.throwIfAborted()
      select({
        song,
        source: {
          kind: score ? 'score' : 'midi',
          title: ((!titleIsURL && title.trim()) || f.name.replace(/\.[^.]+$/, '') || 'My music').slice(
            0,
            220,
          ),
          artist: artist.trim() || undefined,
          changes: [],
        },
      })
    })
  const search = (scores = false) =>
    start('Finding arrangements…', async (signal) => {
      const query = { title: title.trim(), artist: artist.trim() }
      const find = async (path: string) => (await api<{ matches: Match[] }>(path, query, signal)).matches
      let list: Match[] = []
      let failed = false
      if (!scores) {
        try {
          list = await find('find-midi')
        } catch {
          failed = true
        }
      }
      if (scores || !list.some((r) => r.match === 'title')) {
        try {
          list.push(...(await find('find-scores')))
        } catch (err) {
          if ((!scores && failed) || scores) throw err
          if (!signal.aborted) report('Online Sequencer didn’t respond. You can still import a file.')
        }
        showMore(false)
      } else showMore(true)
      signal.throwIfAborted()
      setResults(scores ? [...(matches ?? []), ...list] : list)
    })
  const reset = () => {
    current.current?.abort()
    status('')
    report('')
    setResults(undefined)
    skip(false)
    showMore(false)
  }
  if (selected)
    return (
      <PartPicker
        excerpt={excerpt}
        role={role}
        choice={selected}
        setRole={setRole}
        onChange={onChange}
        bar={
          active?.id === selected.source.catalog?.id && seed.source?.bar ? seed.source.bar - 1 : undefined
        }
        clear={() => {
          onChange(undefined)
          select(undefined)
        }}
      />
    )
  return (
    <div className="my-stack">
      {active && (
        <button
          type="button"
          className="btn"
          disabled={!!pending}
          onClick={() =>
            load({
              id: active.id,
              catalog: active.kind === 'score' ? 'score' : undefined,
              name: seed.source!.title,
              page: active.page,
              author: active.credit,
              match: 'title',
            })
          }
        >
          Reopen the same arrangement
        </button>
      )}
      <form
        className="my-search"
        onSubmit={(e) => {
          e.preventDefault()
          if (!pending && title.trim()) {
            if (direct) void load()
            else if (titleIsURL)
              report(
                'Use an Online Sequencer or BitMidi score link. YouTube links go under Video or audio.',
              )
            else if (title.trim().length > 140) report('Use a song title up to 140 characters.')
            else void search()
          }
        }}
      >
        <label>
          Song title
          <input
            placeholder="Title or score link"
            maxLength={280}
            value={title}
            onChange={(e) => {
              reset()
              name(e.target.value)
            }}
          />
        </label>
        <label>
          Artist <small>optional</small>
          <input
            placeholder="Artist or composer"
            maxLength={100}
            value={artist}
            onChange={(e) => {
              reset()
              by(e.target.value)
            }}
          />
        </label>
        <button className="btn" type="submit" disabled={!title.trim() || !!pending}>
          <Search />
          {direct ? 'Open this score' : 'Find arrangements'}
        </button>
      </form>
      <div className="row wrap">
        <input
          ref={file}
          type="file"
          hidden
          accept=".mid,.midi,.kar,.sequence,audio/midi"
          aria-label="MIDI or score file"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f) void upload(f)
          }}
        />
        <button type="button" className="chip" disabled={!!pending} onClick={() => file.current?.click()}>
          <FileMusic />
          Import MIDI or score
        </button>
        <span className="small">.mid, .midi, .kar or .sequence · 4 MB</span>
      </div>
      <p className="small">
        Search sends the title and artist to BitMidi and looks on Online Sequencer when needed. These are
        community arrangements. Listen before you pick one.
      </p>
      {pending && <p role="status">{pending}</p>}
      {error && <p role="alert">{error}</p>}
      {matches && (
        <div className="my-results">
          {matches.map((m) => (
            <button
              key={(m.catalog ?? 'b') + m.id}
              type="button"
              disabled={!!pending}
              onClick={() => load(m)}
            >
              <FileMusic />
              <span>
                <b>{m.name}</b>
                <small>
                  {m.catalog ? 'Online Sequencer' + (m.author ? ' · ' + m.author : '') : 'BitMidi'}
                  {m.match !== 'title' ? ' · possible match' : ''}
                </small>
              </span>
              <ChevronRight />
            </button>
          ))}
          {!matches.length && (
            <p>
              No matching arrangement found. Try another spelling, import a MIDI file or teach Astra from a
              short clip.
            </p>
          )}
        </div>
      )}
      {more && (
        <button type="button" className="mini-link" disabled={!!pending} onClick={() => search(true)}>
          Also search Online Sequencer
        </button>
      )}
      {!!title.trim() && !titleIsURL && title.trim().length <= 140 && (
        <label className="my-check">
          <input type="checkbox" checked={textOnly} onChange={(e) => skip(e.target.checked)} />
          Use the title as inspiration for an original exercise
        </label>
      )}
    </div>
  )
}
