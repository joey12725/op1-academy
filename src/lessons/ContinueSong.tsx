import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, ArrowRightLeft, ChevronLeft, FileMusic, ListMusic, LoaderCircle } from 'lucide-react'
import { study } from '../lib/ui'
import type { PersonalStudy } from './types'
import { sectionNames, connectPassages, entryBar, handoff } from './connect'
import { cachedScore, loadScore, openScore } from './scoreFile'
import { type MidiSong, midiLimit } from './midi'
import { openWorkshop, reviewStudy, useWorkspace } from './launch'
import { practiceLesson, saveStudy, useShelf } from './shelf'
import { Timeline, AudioChoice } from './common'
import { playable, useListen } from './listen'
import { changeCue } from './songRun'
import { HearBand } from './SongParts'

export function KeepPlaying({ record: s }: { record: PersonalStudy }) {
  const span = handoff(s)
  if (!span || span.last <= span.barsA || s.archived) return null
  return (
    <button type="button" className="chip" onClick={() => openWorkshop({ page: 'connect', id: s.id })}>
      <ArrowRightLeft /> Connect another section
    </button>
  )
}

function nextStart(s: PersonalStudy) {
  const span = handoff(s)!
  if (span.next <= span.last) return span.next
  return span.first === 1 ? Math.min(span.last, span.first + span.barsA) : 1
}

const barText = (first: number, bars: number) =>
  bars === 1 ? 'Bar ' + first : 'Bars ' + first + '–' + (first + bars - 1)
const message = (err: unknown) =>
  err instanceof Error && err.name !== 'ZodError'
    ? err.message
    : 'Choose a shorter section or try different bars.'
export function ContinueSong({ record: s }: { record: PersonalStudy }) {
  const span = handoff(s)
  if (!span)
    return (
      <button type="button" className="chip" onClick={() => reviewStudy(s.id)}>
        Back to your lesson
      </button>
    )
  return <Connect record={s} span={span} />
}
function Connect({
  record: s,
  span: whole,
}: {
  record: PersonalStudy
  span: NonNullable<ReturnType<typeof handoff>>
}) {
  const player = useListen()
  const [lastOnly, roll] = useState(false)
  const short = handoff(s, true)!
  const span = lastOnly ? short : whole
  const [song, select] = useState<MidiSong | undefined>(() => cachedScore(span.plan))
  const [first, move] = useState(() => nextStart(s))
  const [length, resize] = useState(Math.min(span.maxB, 2))
  const bars = Math.min(span.last - first + 1, length, span.maxB)
  const [pending, busy] = useState('')
  const [error, report] = useState('')
  const [numberText, setNumberText] = useState(String(first))
  const loading = useRef<AbortController>(undefined)
  const selected = useMemo(() => {
    if (!song) return {}
    try {
      return { lesson: connectPassages(s, song, first, bars, lastOnly) }
    } catch (e) {
      return { problem: message(e) }
    }
  }, [s, song, first, bars, lastOnly])
  const work = selected.lesson
  const existing = useShelf((store) =>
    store.studies.find(
      (v) =>
        !v.archived &&
        v.source.join?.previous === s.id &&
        v.source.join.barB === first &&
        v.source.join.barsA === span.barsA &&
        (v.source.bars ?? 0) - v.source.join.barsA === bars,
    ),
  )
  const catalog = s.source.catalog
  async function read(file?: File) {
    loading.current?.abort()
    const ctrl = new AbortController()
    loading.current = ctrl
    report('')
    busy('Checking the arrangement…')
    try {
      if (file && file.size > midiLimit) throw Error('Choose the original score, up to 4 MB.')
      const score = file
        ? await openScore(await file.arrayBuffer(), s.source.kind === 'score', span.plan)
        : catalog
          ? await loadScore(catalog.id, catalog.kind === 'score', ctrl.signal, span.plan)
          : undefined
      if (!ctrl.signal.aborted) select(score)
    } catch (err) {
      if (!ctrl.signal.aborted) report(message(err))
    } finally {
      if (!ctrl.signal.aborted) busy('')
    }
  }
  useEffect(() => {
    if (!song && catalog) void read()
    return () => loading.current?.abort()
  }, [])
  const change = (n: number, l = length) => {
    player.stop()
    report('')
    const bar = Math.min(span.last, Math.max(1, n))
    move(bar)
    setNumberText(String(bar))
    resize(l)
  }
  const save = async () => {
    if (!work || pending) return
    player.stop()
    busy('Saving both sections…')
    try {
      const lesson = await saveStudy(work)
      if (stillOpen(s.id)) {
        openWorkshop()
        study(practiceLesson(lesson), 1)
      }
    } catch {
      report('Could not save in this browser. Free some local storage or back up your takes and try again.')
    } finally {
      busy('')
    }
  }
  const entry = song && entryBar(song, first, span)
  const repeat = work?.source.join?.repeated
  const where = first === span.next ? 'Next in the score' : 'Your own jump'
  const nextDifferent = () => {
    if (!song) return
    let bar = first + bars
    const limit = Math.min(span.last, first + 64)
    while (bar <= limit) {
      try {
        const candidate = connectPassages(
          s,
          song,
          bar,
          Math.min(length, span.maxB, span.last - bar + 1),
          lastOnly,
        )
        if (!candidate.source.join?.repeated) {
          change(bar)
          return
        }
      } catch {
        // Moving to an unplayable range or a rest needs an explanation.
        change(bar)
        return
      }
      bar += length
    }
    report('No different phrase found nearby. Try another bar or listen for changes in the backing.')
  }
  return (
    <div className="my-stack">
      <button
        type="button"
        className="mini-link"
        disabled={pending.startsWith('Saving')}
        onClick={() => reviewStudy(s.id)}
      >
        <ChevronLeft /> Back to the first lesson
      </button>
      <div className="my-title">
        <span className="eyebrow">
          {s.source.title} · {s.role}
        </span>
        <h2>Keep playing into B</h2>
        <p>
          Start with the part you know. Hum the start of B, then try crossing the line without losing the
          pulse.
        </p>
      </div>
      <div className="join-cards">
        <div>
          <b>A</b>
          <div>
            <strong>{barText(span.first, span.barsA)}</strong>
            <span className="small">{span.offset ? 'End of your last lesson' : 'Your part'}</span>
          </div>
        </div>
        <ArrowRight />
        <div>
          <b>B</b>
          <div>
            <strong>{barText(first, bars)}</strong>
            <span className="small">{where}</span>
          </div>
        </div>
      </div>
      {!song && !pending && (
        <div className="my-stack">
          <p>
            Your lesson keeps the selected bars. Open the same score to hear more. The file stays in this
            tab.
          </p>
          <div className="row wrap">
            <label className="chip">
              <FileMusic /> Choose original score
              <input
                type="file"
                hidden
                aria-label="Original score file"
                accept=".mid,.midi,.kar,.sequence"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void read(f)
                }}
              />
            </label>
            {catalog && (
              <button className="chip" type="button" onClick={() => void read()}>
                Retry catalog
              </button>
            )}
          </div>
        </div>
      )}
      {song && (
        <>
          {work && (
            <>
              {work.source.companions ? (
                <HearBand player={player} target={work.target} parts={work.source.companions} />
              ) : (
                <AudioChoice
                  player={player}
                  id="pair"
                  play={() => player.play('pair', playable(work.target))}
                >
                  Hear A into B
                </AudioChoice>
              )}
              {work.source.companions && changeCue(work.source.companions, span.split, span.pulse) && (
                <p className="small">
                  {changeCue(work.source.companions, span.split, span.pulse)} in B. Listen for the change
                  before putting your hands on the keys.
                </p>
              )}
              <Timeline
                value={work.target}
                split={span.split}
                fraction={player.playing ? player.fraction : undefined}
              />
              <p className="small">
                {work.outline.identity} {work.target.bpm} BPM. Keep your sound and octave.
              </p>
              {repeat && (
                <div className="row wrap">
                  <strong>You know this part. It repeats.</strong>
                  {first + bars <= span.last && (
                    <button type="button" className="chip" onClick={nextDifferent}>
                      Find the next change
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {selected.problem && (
            <div role="status" className="my-caution">
              {selected.problem}
              {entry && entry >= first + bars && (
                <button
                  type="button"
                  className="chip"
                  onClick={() =>
                    change(Math.max(1, entry - (span.maxB > 1 ? 1 : 0)), Math.min(2, span.maxB))
                  }
                >
                  Count into bar {entry}
                </button>
              )}
            </div>
          )}
          {short.barsA !== whole.barsA && (
            <button
              type="button"
              className="mini-link"
              onClick={() => {
                player.stop()
                roll(!lastOnly)
                report('')
              }}
            >
              {lastOnly
                ? 'Include the earlier bars'
                : s.source.join
                  ? 'Start fresh from B'
                  : 'Use just the last few bars of A'}
            </button>
          )}
          <details className="my-further">
            <summary>Choose a different section</summary>
            <p className="small">
              Jump to a chorus or return to the opening. The score has {span.last} bars.
            </p>
            <div className="row wrap">
              <label>
                Start B at bar
                <input
                  type="number"
                  aria-label="Start B at bar"
                  min="1"
                  max={span.last}
                  value={numberText}
                  onBlur={() => setNumberText(String(first))}
                  onChange={(e) => {
                    const v = e.target.valueAsNumber
                    if (!e.target.value) setNumberText('')
                    else if (Number.isInteger(v)) change(v)
                  }}
                />
              </label>
              <label>
                Length of B
                <select
                  className="select"
                  aria-label="Length of B"
                  value={bars}
                  onChange={(e) => change(first, +e.target.value)}
                >
                  {Array.from({ length: Math.min(span.maxB, span.last - first + 1) }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1}
                      {i ? ' bars' : ' bar'}
                    </option>
                  ))}
                </select>
              </label>
              {first !== span.next && span.next <= span.last && (
                <button type="button" className="chip" onClick={() => change(span.next)}>
                  Next in the score
                </button>
              )}
            </div>
          </details>
          <p className="small">
            This saves a new local lesson. The first lesson, edits and recordings stay available.{' '}
            {first !== span.next ? 'Your jump skips or reorders bars.' : ''}
          </p>
        </>
      )}
      {pending && (
        <p className="row" role="status">
          <LoaderCircle className="spin" />
          {pending}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {work && (
        <div className="my-actions row wrap">
          {existing && (
            <button
              type="button"
              className="btn ink"
              disabled={!!pending}
              onClick={() => reviewStudy(existing.id)}
            >
              <ListMusic />
              Open {sectionNames(existing.source)}
            </button>
          )}
          <button
            type="button"
            className={existing ? 'chip' : 'btn primary'}
            disabled={!!pending}
            onClick={() => void save()}
          >
            {existing ? 'Save another copy' : 'Save & practice'} <ArrowRight />
          </button>
        </div>
      )}
    </div>
  )
}

function stillOpen(id: string) {
  const here = useWorkspace.getState().screen
  return here?.page === 'connect' && here.id === id
}
