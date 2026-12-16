import { MovementReplay } from './MovementReplay'
import { useEffect, useMemo, useState, useRef } from 'react'
import {
  Archive,
  ArrowRight,
  Check,
  ChevronLeft,
  Copy,
  ExternalLink,
  Headphones,
  ListMusic,
  LoaderCircle,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { useTutor } from '../lib/teacher'
import { useBook } from '../lib/progress'
import { study, ui, navigate } from '../lib/ui'
import { clamp } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { VersionButton } from './ReplayVersion'
import { KeepPlaying } from './ContinueSong'
import { sectionNames } from './connect'
import { VideoMoment } from './VideoMoment'
import { HearBand } from './SongParts'
import { useListen } from './listen'
import { useSpot, SpotCheck } from './SpotCheck'
import { author } from './author'
import {
  evidence,
  needsEarCheck,
  publicLink,
  type Passage,
  type PersonalStudy,
  type StudyWork,
} from './types'
import { checkedEdit, selectSound, simplifyPassage, updateTarget } from './edit'
import {
  saveStudy,
  referenceFor,
  picturesFor,
  forgetPictures,
  restoreVersion,
  useShelf,
  updateStudy,
  forgetReference,
  keepReference,
  sameMusic,
  undoLessonEdit,
  practiceLesson,
} from './shelf'
import { myLessons, openWorkshop } from './launch'
import { SampleLink } from './SampleStudy'
import { Timeline, Comparison, TapTempo, SoundOptions } from './common'
import { Panel } from './Panel'

type Event = Passage['hits'][number]
export function EventEditor({
  target: t,
  at,
  select,
  update,
  fail,
}: {
  target: Passage
  at: number
  select: (n: number) => void
  update: (t: Passage) => void
  fail: (s: string) => void
}) {
  const { label } = useNoteNames()
  const h = t.hits[at] ?? t.hits[0]
  const change = (delta: Partial<Event>, method: 'add' | 'edit' | 'delete' = 'edit') => {
    const notes = t.hits.slice()
    const v = { ...h, ...delta }
    if (method === 'delete') notes.splice(at, 1)
    else if (method === 'add') notes.push({ note: v.note, beat: v.beat, length: v.length })
    else notes[at] = v
    try {
      const next = checkedEdit(t, notes)
      update(next)
      const idx = next.hits.findIndex((n) => Math.abs(n.beat - v.beat) < 0.0001 && n.note === v.note)
      select(idx >= 0 ? idx : Math.min(at, next.hits.length - 1))
    } catch (e) {
      fail((e as Error).message)
    }
  }
  const add = () => {
    let beat = Math.round((h.beat + 0.25) * 4) / 4
    for (let i = 0; i < 128; i++) {
      if (beat >= t.beats) beat = 0
      if (!t.hits.some((n) => n.note === h.note && Math.abs(beat - n.beat) < 0.001)) break
      beat += 0.25
    }
    change({ beat, length: 0.25 }, 'add')
  }
  return (
    <div className="my-stack my-sub">
      <div className="between">
        <button type="button" className="chip" disabled={!at} onClick={() => select(at - 1)}>
          Previous
        </button>
        <b>
          Note {at + 1} of {t.hits.length}
        </b>
        <button
          type="button"
          className="chip"
          disabled={at >= t.hits.length - 1}
          onClick={() => select(at + 1)}
        >
          Next
        </button>
      </div>
      <div className="my-bar-fields">
        <label>
          OP-1 key
          <select aria-label="OP-1 key" value={h.note} onChange={(e) => change({ note: +e.target.value })}>
            {Array.from({ length: 24 }, (_, i) => (
              <option key={i} value={53 + i}>
                {label(53 + i, t.kind, true)}
              </option>
            ))}
          </select>
        </label>
        {(['beat', 'length'] as const).map((k) => {
          const offset = k === 'beat' ? 1 : 0,
            n = +(h[k] + offset).toFixed(5)
          return (
            <label key={k}>
              {k === 'beat' ? 'Start beat' : 'Length in beats'}
              <input
                type="number"
                aria-label={k === 'beat' ? 'Start beat' : 'Length in beats'}
                min={offset || 0.015625}
                max={offset ? t.beats + 1 - 0.015625 : t.beats - h.beat}
                defaultValue={n}
                key={at + '-' + n}
                step="any"
                onBlur={(e) => {
                  const next = e.target.valueAsNumber
                  if (Number.isFinite(next) && next !== n) change({ [k]: next - offset })
                  e.target.value = '' + n
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
              />
            </label>
          )
        })}
        <div className="row">
          <button type="button" className="chip" disabled={t.hits.length >= 96} onClick={add}>
            <Plus />
            Insert
          </button>
          <button
            type="button"
            aria-label="Remove note"
            className="chip"
            disabled={t.hits.length === 1}
            onClick={() => change({}, 'delete')}
          >
            <Trash2 />
          </button>
        </div>
      </div>
      <div className="row wrap">
        <button
          className="chip"
          type="button"
          onClick={() => change({ beat: h.beat - 0.25 })}
          disabled={!h.beat}
        >
          ¼ beat earlier
        </button>
        <button
          className="chip"
          type="button"
          onClick={() => change({ beat: h.beat + 0.25 })}
          disabled={h.beat + 0.25 >= t.beats}
        >
          ¼ beat later
        </button>
        <button
          className="mini-link"
          type="button"
          onClick={() => {
            try {
              update(simplifyPassage(t))
              select(0)
            } catch (e) {
              fail((e as Error).message)
            }
          }}
        >
          Simplify to eighth notes
        </button>
      </div>
    </div>
  )
}

export function Review({
  record: s,
  temporary,
  looks,
  fresh,
}: {
  record: PersonalStudy
  temporary?: Blob
  looks?: import('./movement').CloseLook[]
  fresh?: boolean
}) {
  const rows = useShelf((s) => s.studies)
  const history = useBook((b) => b.history[s.id])
  const previous = rows.find((v) => v.id === s.prior)
  const [working, edit] = useState(s.target),
    [index, point] = useState(-1)
  const [text, revise] = useState(''),
    [proposed, preview] = useState<StudyWork>()
  const [error, fail] = useState(''),
    [pending, busy] = useState('')
  const [title, rename] = useState(s.outline.title)
  const [clip, load] = useState(temporary)
  const suggested = useSpot(s, clip)
  const [checking, showCheck] = useState(false)
  const hadReference = useRef(s.audioRef)
  const [stills, showStills] = useState<import('../audio/signal').CameraFrame[]>([])
  useEffect(() => {
    let live = true
    showStills([])
    if (s.audioRef)
      void picturesFor(s)
        .then((items) => {
          if (live) showStills(items)
        })
        .catch(() => {})
    return () => {
      live = false
    }
  }, [s.audioRef])
  const teacher = useTutor((s) => s.config?.teacher)
  const player = useListen()
  const controller = useRef<AbortController>(undefined)
  const link = publicLink(s.source)
  const plan = useMemo(() => {
    const current = updateTarget(s, working)
    return (
      proposed ?? { ...current, outline: { ...current.outline, title: title.trim() || s.outline.title } }
    )
  }, [s, working, title, proposed])
  const changes =
    !!proposed ||
    JSON.stringify(s.target) !== JSON.stringify(working) ||
    plan.outline.title !== s.outline.title
  const update = (target: Passage) => {
    edit(target)
    preview(undefined)
    player.stop()
    player.clear()
    fail('')
  }
  const tap = (bpm: number) => update({ ...working, bpm })
  const select = (n: number) => {
    showCheck(false)
    point(n)
    fail('')
  }
  useEffect(() => {
    let live = true
    if (hadReference.current && !s.audioRef) {
      load(undefined)
      player.stop()
      player.clear()
    }
    hadReference.current = s.audioRef
    if (!temporary)
      void referenceFor(s)
        .then((c) => {
          if (live) load(c)
        })
        .catch(() => {
          if (live) fail('The saved reference is unavailable.')
        })
    return () => {
      live = false
      controller.current?.abort()
    }
  }, [s.id, s.audioRef, temporary])
  const run = async (msg: string, action: () => Promise<void>) => {
    if (pending) return
    busy(msg)
    fail('')
    player.stop()
    try {
      await action()
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        fail((e as Error).message || 'Could not save. Check available space on this device.')
    } finally {
      busy('')
    }
  }
  const save = (copy: boolean, play = false) =>
    run('Saving…', async () => {
      const next = await saveStudy(plan, s, undefined, copy)
      if (play) {
        openWorkshop()
        study(practiceLesson(next))
      } else openWorkshop({ page: 'review', id: next.id, clip, fresh: true })
    })
  const practice = () => {
    if (changes) {
      void save(false, true)
      return
    }
    openWorkshop()
    study(practiceLesson(s))
  }
  const request = () =>
    run('Astra is revising the teaching steps…', async () => {
      const c = new AbortController()
      controller.current = c
      const draft = await author(
        { question: text, role: s.role, prepared: { source: s.source, target: working }, prior: plan },
        c.signal,
      )
      if (!c.signal.aborted) preview(draft)
    })
  const needs = needsEarCheck(s)
  const compared = player.heard.includes('target') && (!clip || player.heard.includes('clip'))
  const continuing = useBook((b) => (b.lessonId === s.id ? b.stage : 0))
  const memory = !!(history?.guided || history?.created || history?.ear || history?.finished)
  const recall = () => {
    openWorkshop()
    study(practiceLesson(s), 1)
    ui({ recall: s.id, afterRecall: s.id })
  }
  return (
    <div className="my-stack">
      <div className="between wrap">
        <button type="button" className="mini-link" onClick={myLessons}>
          <ChevronLeft /> My lessons
        </button>
        <span className="my-badge">
          <Check />
          {fresh ? 'Saved on this device' : 'Saved'} · v{s.version}
          {s.archived ? ' · archived' : ''}
        </span>
      </div>
      <div className="my-title">
        <span className="eyebrow">
          {s.author === 'Local' ? 'Local study' : 'Astra'} · {s.role} · {evidence(s)}
        </span>
        <h2>{plan.outline.title}</h2>
        <p>{plan.outline.identity}</p>
      </div>
      <div className="my-source">
        <div>
          <strong>{s.source.title}</strong>
          {s.source.catalog?.credit && <span> · {s.source.catalog.credit}</span>}
          {s.source.part && (
            <p>
              {s.source.part} · {s.source.meter} · {sectionNames(s.source)}
            </p>
          )}
        </div>
        {link && (
          <a className="mini-link" target="_blank" rel="noreferrer" href={link}>
            {s.source.video ? 'Video bookmark' : 'Source'} <ExternalLink />
          </a>
        )}
      </div>
      {s.source.bookmark && <VideoMoment mark={s.source.bookmark} />}
      {s.source.focus && (
        <p className="small">
          <strong>Your chosen moment · </strong>
          {s.source.focus.idea}
        </p>
      )}
      <MovementReplay clip={clip} looks={looks} history={s.source.inspections} player={player} />
      {!!stills.length && (
        <div className="my-stack">
          <div className="moment-stills saved-stills">
            {stills.map((f, i) => (
              <figure key={i}>
                <img src={f.url} alt={'Reference at ' + f.seconds.toFixed(2) + ' seconds'} />
                <figcaption>{f.seconds.toFixed(2)} s</figcaption>
              </figure>
            ))}
          </div>
          <button
            type="button"
            className="mini-link"
            onClick={() =>
              run('Removing…', async () => {
                await forgetPictures(s)
                showStills([])
              })
            }
          >
            Remove stills from all versions
          </button>
        </div>
      )}
      <p className="small">
        {plan.outline.adaptation} {plan.source.changes.join(' ')}
      </p>
      <div className="between wrap">
        <b className="row">
          <Headphones />
          Compare by ear
        </b>
        <button
          type="button"
          className="chip"
          aria-pressed={index >= 0}
          onClick={() => select(index >= 0 ? -1 : 0)}
        >
          <SlidersHorizontal />
          {index >= 0 ? 'Done editing' : 'Edit notes'}
        </button>
      </div>
      <Timeline
        value={working}
        split={
          s.source.join && s.source.bars ? (working.beats * s.source.join.barsA) / s.source.bars : undefined
        }
        select={select}
        index={index}
        fraction={player.playing ? player.fraction : undefined}
      />
      {checking && suggested && clip && !changes && !s.matchedAt && (
        <SpotCheck
          spot={suggested}
          study={s}
          clip={clip}
          accept={() => {
            update(suggested.proposed)
            select(suggested.index)
          }}
          close={() => showCheck(false)}
        />
      )}
      {index >= 0 && (
        <EventEditor target={working} at={index} select={select} update={update} fail={fail} />
      )}
      {s.source.companions && (
        <HearBand player={player} target={working} parts={s.source.companions} warm />
      )}
      <Comparison value={working} source={s.source} player={player} clip={clip} />
      {clip && !s.archived && (
        <div className="row wrap">
          <SampleLink record={s} clip={clip} blocked={changes || !!pending} />
          <span className="micro">
            {changes ? 'Save your edits first.' : 'Choose a slot and trim one sound from this recording.'}
          </span>
        </div>
      )}
      <div className="row wrap my-tune">
        <button
          type="button"
          className="chip"
          aria-label="Slower"
          disabled={working.bpm <= 35}
          onClick={() => tap(working.bpm - 1)}
        >
          −
        </button>
        <input
          aria-label="Practice BPM"
          type="number"
          min={35}
          max={220}
          key={working.bpm}
          defaultValue={working.bpm}
          onBlur={(e) => tap(clamp(Math.round(+e.target.value || working.bpm), 35, 220))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />
        <button
          type="button"
          className="chip"
          aria-label="Faster"
          disabled={working.bpm >= 220}
          onClick={() => tap(working.bpm + 1)}
        >
          +
        </button>
        <TapTempo change={tap} />
        {working.kind === 'synth' && (
          <label>
            Octave{' '}
            <select
              aria-label="Practice octave"
              value={working.octave}
              onChange={(e) => update({ ...working, octave: +e.target.value })}
            >
              {Array.from({ length: 9 }, (_, i) => (
                <option key={i} value={i - 4}>
                  {i > 4 ? '+' : ''}
                  {i - 4}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <SoundOptions
        value={working}
        player={player}
        change={(patch, factory) => update(selectSound(working, patch, factory))}
      />
      <p className="small">{plan.outline.patchWhy}</p>
      {needs && !changes && (
        <div className="my-check-row">
          <span>
            {s.matchedAt
              ? 'You marked this version as close by ear.'
              : !compared
                ? clip
                  ? player.heard.includes('clip')
                    ? 'Play the OP-1 study through to the end to compare.'
                    : player.heard.includes('target')
                      ? 'Play the clip through to the end to compare.'
                      : 'Play both versions through to the end, separately or with “Hear both in order”.'
                  : 'Hear the study and compare it with your own reference. This is an adaptation.'
                : working.kind === 'drum'
                  ? 'Are the strong hits and the gaps in the same places?'
                  : 'Does the line rise and fall in the same places? Does it leave the same gaps?'}
          </span>
          <button
            type="button"
            className="chip"
            aria-pressed={!!s.matchedAt}
            disabled={!s.matchedAt && !compared}
            onClick={() =>
              run('Updating…', () => updateStudy(s.id, { matchedAt: s.matchedAt ? undefined : Date.now() }))
            }
          >
            {s.matchedAt ? 'Check again' : 'Sounds close'}
          </button>
          {!s.matchedAt && (
            <button
              type="button"
              className="mini-link"
              onClick={() => {
                const spot = compared && suggested
                select(spot ? spot.index : 0)
                showCheck(!!spot)
                requestAnimationFrame(() =>
                  document.querySelector('.lesson-sheet .my-line')?.scrollIntoView({ block: 'center' }),
                )
              }}
            >
              One note is off
            </button>
          )}
        </div>
      )}
      <details className="my-details">
        <summary>OP-1 sound &amp; step entry</summary>
        <Panel study={plan} />
      </details>
      <details open={!!proposed || undefined} className="my-details">
        <summary>{proposed ? 'Review Astra’s changes · notes kept' : 'Your 20-minute lesson'}</summary>
        <ol className="my-steps">
          {[
            ['Listen', plan.outline.listen],
            ['Play', plan.outline.tryIt],
            ['Take A', plan.outline.takeA],
            ['Take B', plan.outline.takeB],
            ['Next time', plan.outline.transfer],
          ].map(([k, v]) => (
            <li key={k}>
              <b>{k}</b> {v}
            </li>
          ))}
        </ol>
      </details>
      <details className="my-details">
        <summary>Rename, revise or copy</summary>
        <div className="my-stack">
          <label>
            Lesson name
            <input
              value={title}
              maxLength={120}
              onChange={(e) => {
                preview(undefined)
                rename(e.target.value)
              }}
            />
          </label>
          {teacher && (
            <>
              <label>
                Revise with Astra
                <textarea
                  maxLength={1800}
                  value={text}
                  onChange={(e) => revise(e.target.value)}
                  placeholder="Keep the notes. Give me a simpler warm-up and show the filter move."
                />
              </label>
              <p className="small">
                Sends the lesson text, current notes and your request. The sounds, notes and tempo stay
                fixed. No recording or frames are sent.
              </p>
              <button type="button" className="chip" disabled={!text.trim() || !!pending} onClick={request}>
                Preview new instructions
              </button>
            </>
          )}
          <button type="button" className="chip" disabled={!!pending} onClick={() => save(true)}>
            <Copy />
            Save as copy
          </button>
          {s.undo && (
            <button
              type="button"
              className="chip"
              onClick={() =>
                run('Restoring…', async () => {
                  await undoLessonEdit(s)
                })
              }
            >
              <RotateCcw />
              Undo last edit
            </button>
          )}
          {previous && !s.archived && (
            <button
              type="button"
              className="chip"
              onClick={() =>
                run('Restoring…', async () => {
                  await restoreVersion(s, previous)
                  openWorkshop({ page: 'review', id: previous.id })
                })
              }
            >
              <RotateCcw />
              Restore version {previous.version}
            </button>
          )}
          {clip && !s.audioRef && (
            <button
              type="button"
              className="chip"
              onClick={() => run('Keeping…', () => keepReference(s, clip))}
            >
              Keep reference audio on this device
            </button>
          )}
          {s.audioRef && (
            <button
              type="button"
              className="mini-link"
              onClick={() =>
                run('Removing…', async () => {
                  player.stop()
                  await forgetReference(s)
                  openWorkshop({ page: 'review', id: s.id })
                  load(undefined)
                })
              }
            >
              {stills.length
                ? 'Remove audio and stills from all versions'
                : 'Remove saved audio from all versions'}
            </button>
          )}
          <button
            type="button"
            className="mini-link"
            onClick={() =>
              run('Updating…', async () => {
                await updateStudy(s.id, { archived: !s.archived })
                myLessons()
              })
            }
          >
            <Archive />
            {s.archived ? 'Put back in My lessons' : 'Archive this lesson'}
          </button>
        </div>
      </details>
      {s.source.companions && (
        <details className="my-further">
          <summary>Learn one of the other parts</summary>
          <p className="small">
            Keep this lesson. Start a new one from these same bars, with your line in the backing.
          </p>
          <div className="row wrap">
            {s.source.companions.map((part, i) => (
              <button
                className="chip"
                type="button"
                key={i}
                onClick={() =>
                  openWorkshop({
                    page: 'create',
                    seed: {
                      tab: 'song',
                      source: s.source,
                      title: s.source.title,
                      artist: s.source.artist,
                      role: part.role,
                      question:
                        'Help me play the ' +
                        part.role.toLowerCase() +
                        ' in these bars. What can I listen for in the other parts?',
                      savedBars: { record: s, track: i },
                    },
                  })
                }
              >
                <ListMusic />
                {part.role} · {part.name}
              </button>
            ))}
          </div>
        </details>
      )}
      {s.source.catalog && (
        <button
          className="mini-link"
          type="button"
          onClick={() =>
            openWorkshop({
              page: 'create',
              seed: {
                tab: 'song',
                role: s.role === 'Drums' ? 'Melody' : 'Drums',
                title: s.source.title,
                artist: s.source.artist,
                source: s.source,
                question:
                  'Teach me another part over these same bars, then show me how the parts fit together.',
              },
            })
          }
        >
          <ListMusic />
          Learn another part of this song
        </button>
      )}
      {history?.finished && !history.guided && !history.ear && (
        <p className="small">Visited. Try the passage with the guide, then by ear.</p>
      )}
      {changes && (
        <p className="small">
          {sameMusic(s, plan)
            ? 'This keeps your takes and progress. You can undo the edit.'
            : 'A new phrase keeps earlier takes and progress with their version. New practice starts fresh.'}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {pending ? (
        <p role="status" className="row">
          <LoaderCircle className="spin" />
          {pending}
        </p>
      ) : (
        <div className="my-actions row wrap">
          {memory && !changes && (
            <button type="button" className="btn ink" onClick={recall}>
              Try it from memory
            </button>
          )}
          {continuing > 0 && !changes && (
            <button
              type="button"
              className="chip"
              onClick={() => {
                openWorkshop()
                navigate('practice')
              }}
            >
              Continue
            </button>
          )}
          <button type="button" className="btn primary" onClick={practice}>
            {changes ? 'Save & practice' : memory ? 'Start over' : 'Start lesson'}
            <ArrowRight />
          </button>
          {!changes && <VersionButton record={s} disabled={!!pending} />}
          {!changes && <KeepPlaying record={s} />}
          {changes && (
            <>
              <button type="button" className="chip" onClick={() => save(false)}>
                <Save />
                Save revision
              </button>
              <button
                type="button"
                className="mini-link"
                onClick={() => {
                  rename(s.outline.title)
                  update(s.target)
                  select(-1)
                }}
              >
                Reset changes
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
