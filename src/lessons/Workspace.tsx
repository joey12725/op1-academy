import { songGroups } from './songRun'
import { Fragment, useMemo, useState } from 'react'
import { ChevronRight, Plus, Search, Music2 } from 'lucide-react'
import { Sheet } from '../components/Sheet'
import { useBook } from '../lib/progress'
import { evidence } from './types'
import { ContinueSong } from './ContinueSong'
import { newStudy, openWorkshop, reviewStudy, type Workspace as Location } from './launch'
import { useShelf } from './shelf'
import { Review } from './Review'
import { CreateLesson } from './CreateLesson'
import './lessons.css'

function MyLessons() {
  const [q, search] = useState('')
  const [all, versions] = useState(false)
  const records = useShelf((s) => s.studies)
  const marks = useBook((s) => s.history)
  const groups = useMemo(() => songGroups(records), [records])
  const filter = all || q.trim().length > 0
  const shown = filter
    ? records
        .filter(
          (s) =>
            (!s.archived || all) &&
            [s.role, s.outline.title, s.outline.skill, s.source.title, s.source.artist, s.source.part]
              .join(' ')
              .toLowerCase()
              .includes(q.toLowerCase().trim()),
        )
        .map((current) => ({ current, prior: [] as typeof records }))
    : groups
  return (
    <div className="my-stack">
      <div className="between wrap">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Find my lessons"
            value={q}
            onChange={(e) => search(e.target.value)}
            placeholder="Song, skill or instrument"
          />
        </label>
        <button type="button" className="btn primary" onClick={() => newStudy()}>
          <Plus />
          Create a lesson
        </button>
      </div>
      {records.some((r) => r.archived) && (
        <label className="my-check">
          <input type="checkbox" checked={all} onChange={(e) => versions(e.target.checked)} />
          Show archived lessons and previous versions
        </label>
      )}
      <div className="my-list">
        {shown.map(({ current: s, prior }) => {
          const e = marks[s.id]
          const status = e?.transfer
            ? 'Used in new music'
            : e?.revisit?.evidence === 'self'
              ? 'Tried on hardware'
              : e?.recall
                ? 'Recalled'
                : e?.ear
                  ? 'Played by ear'
                  : e?.guided
                    ? 'Played with cues'
                    : e?.created
                      ? 'Variation made'
                      : e?.finished
                        ? 'Visited'
                        : undefined
          return (
            <Fragment key={s.id}>
              <button onClick={() => reviewStudy(s.id)} type="button">
                <span className={'my-tile ' + s.role}>
                  <Music2 />
                </span>
                <span>
                  <small>
                    {s.role} · {evidence(s)} · v{s.version}
                    {s.archived ? ' · archived' : ''}
                  </small>
                  <b>{s.outline.title}</b>
                  <small>
                    {s.source.title.slice(0, 86)} · {s.target.bpm} BPM{status ? ' · ' + status : ''}
                  </small>
                </span>
                <ChevronRight />
              </button>
              {prior.length > 0 && (
                <details className="earlier-bars">
                  <summary>Earlier sections · {prior.length}</summary>
                  <div className="my-list">
                    {prior.map((p) => (
                      <button key={p.id} type="button" onClick={() => reviewStudy(p.id)}>
                        <Music2 />
                        <span>
                          <b>{p.outline.title}</b>
                          <small>
                            {p.target.bpm} BPM · {p.outline.skill}
                          </small>
                        </span>
                        <ChevronRight />
                      </button>
                    ))}
                  </div>
                </details>
              )}
            </Fragment>
          )
        })}
      </div>
      {!shown.length && (
        <p>
          {records.length
            ? 'No lessons in this view. Change the search or show all versions.'
            : 'Pick a song, bring a clip or describe a sound you want to make. Your saved lessons will appear here.'}
        </p>
      )}
      <p className="small">
        Your lessons, notes and progress live in this browser. Include them in a backup from My takes.
        Reference recordings stay on this device.
      </p>
    </div>
  )
}
export default function Workspace({ screen }: { screen: Location }) {
  const record = useShelf((s) =>
    screen.page === 'review' || screen.page === 'connect'
      ? s.studies.find((r) => r.id === screen.id)
      : undefined,
  )
  return (
    <Sheet
      lesson
      title={
        screen.page === 'create'
          ? 'Create a lesson'
          : screen.page === 'connect' && record
            ? 'Connect two sections'
            : screen.page === 'review' && record
              ? 'Lesson studio'
              : 'My lessons'
      }
      close={() => openWorkshop()}
    >
      {screen.page === 'create' ? (
        <CreateLesson seed={screen.seed} fromChat={screen.fromChat} />
      ) : screen.page === 'connect' && record ? (
        <ContinueSong key={record.id} record={record} />
      ) : screen.page === 'review' && record ? (
        <Review
          key={record.id + record.savedAt}
          record={record}
          temporary={screen.clip}
          fresh={screen.fresh}
          looks={screen.looks}
        />
      ) : (
        <MyLessons />
      )}
    </Sheet>
  )
}
