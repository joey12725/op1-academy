import { useEffect, useRef, useState } from 'react'
import { Circle, Square, Check } from 'lucide-react'
import { machine } from '../instrument/machine'
import { useCapture } from '../audio/record'
import { decode } from '../audio/files'
import { engine } from '../audio/engine'
import { TakePreview, useSavedTake } from '../components/Takes'
import { pulseGrid } from '../lib/meter'
import { progress, useBook } from '../lib/progress'
import { notify, stopEverything, study } from '../lib/ui'
import { transport, useTransport } from '../lib/transport'
import { stopSpeech } from '../lib/teacher'
import type { Lesson } from '../course/course'
import { schoolPatch } from './passage'
import type { PersonalStudy } from './types'
import { genres } from '../course/patterns'

export function Reuse({
  record: s,
  next,
  peeked,
}: {
  record: PersonalStudy
  next: Lesson
  peeked: boolean
}) {
  const [opened] = useState(Date.now)
  const live = useTransport()
  const cap = useCapture()
  const [reflection, write] = useState('')
  const [alternative, change] = useState(false)
  const [band, accompany] = useState(true)
  const [energy, heard] = useState<string>()
  const latest = useBook((b) =>
    b.takes.find((t) => t.lesson === s.id && t.guide === 'New idea' && t.date >= opened),
  )
  const { take } = useSavedTake(latest)
  const active = useRef(true)
  const kind = s.target.kind,
    grid = pulseGrid(s.target.meter)
  const groove = (s.outline.genre + 1) % genres.length
  const backing = grid.common && band ? (kind === 'drum' ? 'bass' : 'drums') : 'off'
  const played = !!(latest && (latest.notes.length || energy === latest.id))
  useEffect(() => {
    if (!take || take.meta.notes.length) return
    let canceled = false
    void decode(new OfflineAudioContext(1, 1, 24000), take.audio)
      .then(({ mono }) => {
        // An isolated capture with a non-silent sound is evidence that the
        // learner made a take. It cannot establish which musical idea they used.
        if (!canceled && mono.some((v) => Math.abs(v) > 0.005)) heard(take.meta.id)
      })
      .catch(() => {})
    return () => {
      canceled = true
    }
  }, [take])
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
      stopEverything()
    }
  }, [])
  function setPatch(alt: boolean) {
    change(alt)
    machine.prepareStudy(
      s.id + '-' + s.savedAt,
      kind,
      schoolPatch(s.target, alt ? s.target.alternate : s.target.patch),
      true,
    )
  }
  async function record() {
    if (cap.busy || live.live) {
      stopEverything()
      return
    }
    stopSpeech()
    engine.start()
    window.dispatchEvent(new Event('stop-players'))
    const bpm = machine.tempo
    if (
      !(await cap.arm({
        lesson: s.id,
        guide: 'New idea',
        intent: s.outline.transfer,
        name: s.outline.title.slice(0, 100) + ' · New idea',
        tempo: bpm,
        includeBacking: false,
        band: { backing, genre: groove },
        maxSeconds: Math.min(180, (8 * grid.bar * 60) / bpm + 1),
      }))
    ) {
      if (active.current && cap.error) notify(cap.error)
      return
    }
    if (!active.current) {
      cap.cancel()
      return
    }
    transport.start({
      mode: 'jam',
      bpm,
      count: grid.bar,
      phrase: { kind, beats: 8 * grid.bar, hits: [], meter: s.target.meter },
      click: true,
      backing,
      genre: groove,
      onStart: (zero) => {
        if (cap.options) cap.options.downbeat = zero
        cap.begin()
      },
      onEnd: () => {
        if (cap.recording) void cap.finish()
      },
    })
  }
  function finish(how: 'hardware' | 'take' | 'again') {
    if (how === 'take' && (!played || !reflection.trim())) return
    const at = Date.now()
    progress(s.id, {
      revisit: {
        at,
        note: reflection.trim(),
        reminder: peeked,
        again: how === 'again',
        evidence: how === 'take' ? 'recording' : how === 'hardware' ? 'self' : undefined,
        takeId: how === 'take' ? latest?.id : undefined,
      },
      ...(how === 'take' ? { transfer: at } : {}),
    })
    study(next)
  }
  const busy = live.live || cap.busy
  return (
    <div className="stack">
      <div className="row wrap">
        <button className="chip" disabled={busy} onClick={() => setPatch(!alternative)}>
          {alternative ? 'Restore lesson sound' : 'Try a different sound'}
        </button>
        {grid.common && (
          <label className="my-check">
            <input
              type="checkbox"
              checked={band}
              disabled={busy}
              onChange={(e) => accompany(e.target.checked)}
            />
            {genres[groove].name} · {kind === 'drum' ? 'bass' : 'drums'}
          </label>
        )}
      </div>
      {cap.preview ? (
        <TakePreview />
      ) : (
        <div className="row wrap">
          <button className="btn primary" onClick={() => void record()}>
            {busy ? (
              <>
                <Square />
                {cap.mode === 'opening'
                  ? 'Opening input…'
                  : cap.mode === 'stopping'
                    ? 'Saving preview…'
                    : !cap.recording || live.beat < 0
                      ? 'Count in · ' +
                        (live.live ? Math.max(1, Math.ceil(-live.beat / grid.pulse)) : grid.count)
                      : 'Stop · bar ' + Math.min(8, 1 + Math.floor(live.beat / grid.bar))}
              </>
            ) : (
              <>
                <Circle />
                Record eight bars
              </>
            )}
          </button>
          <span className="micro">The backing stays out of the take.</span>
        </div>
      )}
      {cap.error && !cap.preview && <p role="alert">{cap.error}</p>}
      {latest && (
        <p className="small">
          {played
            ? 'Saved “' + latest.name + '”. What connects it to the lesson?'
            : 'Recording saved. Check for audible playing before marking a new use.'}
        </p>
      )}
      <label className="field">
        What did you keep, and what did you change?
        <input
          placeholder="I kept the rhythm and changed the last note."
          value={reflection}
          maxLength={250}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="row wrap">
        {played && (
          <button className="btn ink" disabled={busy || !reflection.trim()} onClick={() => finish('take')}>
            <Check />
            Used it in new music
          </button>
        )}
        <button className="chip" disabled={busy} onClick={() => finish('hardware')}>
          I tried it on hardware
        </button>
        <button className="text-link" disabled={busy} onClick={() => finish('again')}>
          Try this again later
        </button>
      </div>
      <p className="micro">
        A hardware note saves your reflection. Save a new take and name one detail to mark a new use.
      </p>
    </div>
  )
}
