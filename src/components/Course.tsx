import { ReplayVersion } from '../lessons/ReplayVersion'
import { ProjectPractice } from './ProjectPractice'
import { useState } from 'react'
import { ArrowRight, Check, ChevronRight, Clock3, Ear, Medal, Repeat2, Search } from 'lucide-react'
import { earned, recallLesson, useBook, type Evidence } from '../lib/progress'
import { course, corePath, lessonById, projects, type Lesson } from '../course/course'
import { arrangeLoop, study, ui, navigate } from '../lib/ui'
import { machine } from '../instrument/machine'
import { recallsPhrase, revisit } from '../course/revisit'

export function Motif({ index }: { index: number }) {
  return (
    <svg
      className="motif"
      viewBox="0 0 130 100"
      fill="none"
      stroke="currentColor"
      strokeWidth={6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {index === 0 ? (
        <>
          {[0, 1, 2, 3].map((i) => (
            <g key={i} transform={'translate(' + (i * 28 + 12) + ' 0)'}>
              <rect
                y={i % 2 ? 39 : 25}
                width="22"
                height={i % 2 ? 22 : 50}
                fill={i % 2 ? 'white' : 'currentColor'}
                strokeWidth={3}
                rx={5}
              />
            </g>
          ))}
        </>
      ) : index === 1 ? (
        <>
          {[15, 34, 60, 36, 16, 48, 72, 48, 24, 12, 38, 24].map((v, i) => (
            <path
              key={i}
              d={'M' + (16 + i * 9) + ' ' + (50 - v / 2) + 'v' + v}
              stroke={i === 6 ? 'white' : 'currentColor'}
            />
          ))}
        </>
      ) : index === 2 ? (
        <>
          <path d="M8 30Q23 10 42 30T77 30T112 30" stroke="white" />
          <path d="M8 54Q23 34 42 54T77 54T112 54M8 78Q23 58 42 78T77 78T112 78" />
        </>
      ) : index === 3 ? (
        <>
          <path d="M13 68h25v-21h28v-22h25v19h26" />
          {[
            [13, 68],
            [38, 47],
            [66, 25],
            [91, 44],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={9} fill="white" strokeWidth={4} />
          ))}
        </>
      ) : index === 4 ? (
        <>
          <path d="M10 77L63 21v56H118" />
          <path d="M77 19V47l-9-10m9 10 10-10" stroke="white" />
        </>
      ) : (
        <>
          {[0, 1, 2, 3].map((i) => (
            <g key={i} strokeWidth="11">
              <path d={'M16 ' + (23 + i * 18) + 'h' + [56, 24, 76, 45][i]} />
              <path stroke="white" d={'M' + [88, 58, 107, 79][i] + ' ' + (23 + i * 18) + 'H115'} />
            </g>
          ))}
        </>
      )}
    </svg>
  )
}
export function SkillMarks({ marks }: { marks?: Evidence }) {
  const entries = [
    ['Guided', marks?.guided],
    ['By ear', marks?.ear],
    ['Created', marks?.created],
    ['Remembered phrase', marks?.recall],
    ['Used in new music', marks?.transfer],
    ...(marks?.revisit
      ? [[marks.revisit.again ? 'Revisit again' : 'Revisited', marks.revisit.at] as const]
      : []),
  ] as const
  return (
    <div className="skill-marks">
      {entries.map(([name, time]) => (
        <span
          className={time ? 'met' : ''}
          key={name}
          title={time ? new Date(time).toLocaleDateString() : 'No evidence yet'}
        >
          {time && <Check />}
          {name}
        </span>
      ))}
    </div>
  )
}

import { ShelfLink } from '../lessons/StudyLink'
export function Course() {
  const b = useBook()
  const current = lessonById(b.lessonId)
  const [project, setProject] = useState(current.project)
  const [search, setSearch] = useState('')
  const [depth, setDepth] = useState(0)
  const chosen = projects[project],
    last = b.takes.find((t) => t.keeper) ?? b.takes[0]
  const completed = corePath.filter((l) => b.history[l.id]?.finished).length
  const reviews = recallLesson(b)
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const options = course.filter((l) =>
    words.length
      ? words.every((w) =>
          [l.title, l.skill, l.idea, l.tryIt, l.takeA, l.takeB, l.recipe, projects[l.project].name]
            .join(' ')
            .toLowerCase()
            .includes(w),
        )
      : l.project === project && (!depth || l.advanced),
  )
  const featured = options.find((l) => !b.history[l.id]?.finished) ?? options[0]
  const visit = (l: Lesson, recall = false) => {
    if (!recall && l === current && !b.history[l.id]?.finished) navigate('practice')
    else study(l, recall ? 1 : undefined)
    if (recall) ui({ recall: l.id, afterRecall: current.id })
  }
  return (
    <main className="page course-page">
      <header className="page-head between">
        <div>
          <div className="eyebrow">Your course</div>
          <h1>Make six projects</h1>
        </div>
        <label className="search">
          <Search />
          <input
            aria-label="Search lessons"
            type="search"
            value={search}
            placeholder="Scales, drops, sampling…"
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </header>
      <p className="page-desc">
        Each project has three core sessions and six deep dives. Start anywhere, then bring a sound you like
        into your next project.
      </p>
      <ShelfLink />
      {!words.length && <ProjectPractice />}
      {!words.length && (
        <div className="project-picker">
          {projects.map((p, i) => {
            const done = corePath.filter((l) => l.project === i && b.history[l.id]?.finished).length
            return (
              <button
                key={p.name}
                aria-pressed={project === i}
                onClick={() => {
                  setProject(i)
                  setDepth(0)
                }}
                className={project === i ? 'current' : ''}
              >
                <div className="art" style={{ background: p.color }}>
                  <Motif index={i} />
                </div>
                <span>
                  {p.short}
                  <small>{done}/3</small>
                </span>
              </button>
            )
          })}
        </div>
      )}
      <div className="course-layout">
        <section className="stack">
          {!words.length ? (
            <div className="course-brief card">
              <div>
                <div className="eyebrow">Project 0{project + 1}</div>
                <h2>{chosen.name}</h2>
                <p>{chosen.result}</p>
              </div>
              {featured && (
                <button className="btn ink small" onClick={() => visit(featured)}>
                  {featured === current ? 'Continue' : 'Start here'}
                  <ArrowRight />
                </button>
              )}
            </div>
          ) : (
            <h2>
              {options.length} matching {options.length === 1 ? 'session' : 'sessions'}
            </h2>
          )}
          {!words.length && (
            <div className="row wrap">
              <button className={'chip ' + (!depth ? 'on' : '')} onClick={() => setDepth(0)}>
                All sessions
              </button>
              <button className={'chip ' + (depth ? 'on' : '')} onClick={() => setDepth(1)}>
                Deep dives
              </button>
            </div>
          )}
          <div className="lesson-catalog">
            {options.map((l) => {
              const e = b.history[l.id]
              return (
                <article key={l.id}>
                  <button className="lesson-item" onClick={() => visit(l)}>
                    <span
                      className="lesson-index"
                      style={{ '--tint': projects[l.project].color } as React.CSSProperties}
                    >
                      {e?.finished ? <Check /> : l.project + 1 + '.' + l.order}
                    </span>
                    <span className="lesson-details">
                      <span className="eyebrow">
                        {l.advanced ? 'Deep dive' : 'Core'} · {l.skill}
                      </span>
                      <strong>{l.title}</strong>
                      <small>{l.takeA}</small>
                      {e && <SkillMarks marks={e} />}
                    </span>
                    <span className="duration">
                      <Clock3 />
                      20 min
                    </span>
                    <ChevronRight />
                  </button>
                  {e?.reflection && <p className="your-note">“{e.reflection}”</p>}
                </article>
              )
            })}
          </div>
          {!words.length && (
            <div className="card stack">
              <div className="eyebrow">Play it your way</div>
              <h3>A different setting</h3>
              <p>{chosen.probe}</p>
              {project === 5 ? (
                <button className="text-link" onClick={() => arrangeLoop(1)}>
                  Shape your loop
                  <ArrowRight />
                </button>
              ) : (
                <button
                  className="text-link"
                  onClick={() =>
                    navigate('jam', {
                      jam: (['beat', 'sample', 'synth', 'hands', 'beat', 'tape'] as const)[project],
                    })
                  }
                >
                  Try in Jam
                  <ArrowRight />
                </button>
              )}
            </div>
          )}
        </section>
        <aside className="stack">
          <div className="card stack">
            <div className="eyebrow">Your progress</div>
            <h3>{completed} of 18 core sessions</h3>
            <div className="progress-track">
              <i style={{ width: (completed / 18) * 100 + '%' }} />
            </div>
            <p className="small">
              {b.takes.length} saved takes · {Math.floor(b.activity / 60)} min of practice
            </p>
            <div className="earned">
              {earned(b)
                .filter(([, ok]) => ok)
                .map(([name]) => (
                  <span className="badge" key={name}>
                    <Medal />
                    {name}
                  </span>
                ))}
            </div>
            <details>
              <summary>How progress works</summary>
              <p className="small">
                Guided and by-ear marks come from matching most of a whole phrase in time with or without
                hints. Created means you saved a take. Remembered phrase means you played it on your first
                try from memory at least two days later. A revisit records your own reflection. A fresh,
                unprompted arrangement on a different loop shows transfer. Finish any session on your own
                terms.
              </p>
            </details>
          </div>
          {reviews && (
            <div className="card stack">
              <div className="eyebrow">Quick recall</div>
              <h3>{reviews.title}</h3>
              <p className="small">
                {recallsPhrase(reviews, b.history[reviews.id])
                  ? 'Try it from memory for a minute. Bring the lights back when you need them.'
                  : revisit(reviews)}
              </p>
              <button className="text-link" onClick={() => visit(reviews, true)}>
                <Ear />
                One-minute return
              </button>
            </div>
          )}
          {last && (
            <div className="card stack">
              <div className="eyebrow">Pick up a sound</div>
              <h3>{last.name}</h3>
              {b.drafts[last.lesson] && <p className="small">“{b.drafts[last.lesson]}”</p>}
              {last.performance ? (
                <ReplayVersion take={last} />
              ) : (
                <>
                  <button
                    className="text-link"
                    onClick={() => {
                      machine.setBpm(last.bpm)
                      navigate('jam', { resume: last.id })
                    }}
                  >
                    Use as backing
                    <Repeat2 />
                  </button>
                  <button className="text-link" onClick={() => arrangeLoop(1, last.id)}>
                    Shape this loop
                    <ArrowRight />
                  </button>
                </>
              )}
              <button className="text-link" onClick={() => navigate('takes')}>
                Hear your takes
                <ArrowRight />
              </button>
            </div>
          )}
          <div className="card stack">
            <div className="eyebrow">Arrangement</div>
            <h3>Have a loop you like?</h3>
            <p className="small">
              Turn 15 seconds into a song. Try leaving a part out, then bringing it back.
            </p>
            <button className="text-link" onClick={() => arrangeLoop(1)}>
              Build an energy curve
              <ArrowRight />
            </button>
          </div>
          <div className="card stack">
            <div className="eyebrow">Take a detour</div>
            <h3>Find a strange sound</h3>
            <p className="small">The click of a pen. The ring of a bowl. Pick one and make a whole kit.</p>
            <button className="text-link" onClick={() => visit(lessonById('p2-1'))}>
              Go sampling
              <ArrowRight />
            </button>
          </div>
        </aside>
      </div>
    </main>
  )
}
