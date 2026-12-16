import { useEffect, useState } from 'react'
import { ArrowRight, Ear, Hand, Play, Square } from 'lucide-react'
import { machine, useMachine } from '../instrument/machine'
import { goStage, navigate, ui } from '../lib/ui'
import { useCapture } from '../audio/record'
import { protectWorking } from '../studio/resume'
import { HearBand } from './SongParts'
import { EarTape } from './EarTape'
import { engine } from '../audio/engine'
import { patchFor } from '../instrument/patches'
import { referenceFor } from './shelf'
import type { PersonalStudy } from './types'
import { SameKey } from '../instrument/SameKey'
import { playable, referencePart, useListen, renderStudy, type Listener } from './listen'
import { schoolPatch } from './passage'

function Listen({
  player,
  id,
  children,
  onClick,
  primary = false,
}: {
  player: Listener
  id: string
  children: React.ReactNode
  onClick: () => void
  primary?: boolean
}) {
  const active = player.playing === id
  return (
    <button
      className={primary ? 'btn primary' : 'chip'}
      aria-pressed={active}
      onClick={() => {
        ui({ timer: true })
        onClick()
      }}
    >
      {active ? <Square /> : <Play />}
      {active ? 'Stop' : children}
    </button>
  )
}

export function ListenFirst({ record: s, ready }: { record: PersonalStudy; ready: () => void }) {
  const [clip, set] = useState<Blob>()
  const [taps, tap] = useState<number[]>([])
  const [duration, setDuration] = useState(0)
  const player = useListen()
  useEffect(() => {
    let alive = true
    void referenceFor(s)
      .then((blob) => {
        if (alive) {
          set(blob)
          if (blob && blob.type.includes('wav')) setDuration(Math.max(0, (blob.size - 44) / 48000))
        }
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [s])
  const original = s.source.reference
  const study = playable(s.target)
  const rhythm = {
    patch: patchFor('drum', 0),
    drum: true,
    seconds: (taps.length ? taps.at(-1)! - taps[0] : 0) + 0.48,
    notes: taps.map((n) => ({ at: n - taps[0], note: 57, gate: 0.1, level: 0.8 })),
  }
  const region = s.source.region
  const referenceTime = region ? region.to - region.from : (original?.seconds ?? duration)
  const split = s.outline.listen.match(/^(.{1,106}?[?.!])\s+(.+)$/)
  const drumTap = () => {
    const at = performance.now() / 1000
    if (player.playing === 'taps') player.stop()
    tap((hits) => (hits.length >= 48 || (hits.length && at - hits.at(-1)! > 3) ? [at] : [...hits, at]))
    const c = engine.start()
    engine.click(c.currentTime, false)
    ui({ timer: true })
  }
  const start = () => {
    player.stop()
    ready()
  }
  return (
    <section className="card stack section-brief listen-first">
      <div className="eyebrow">
        <Ear /> Warm up · Listen first
      </div>
      <h2>{split?.[1] ?? s.outline.listen}</h2>
      <SameKey text={s.outline.listen} />
      {split && <p>{split[2]}</p>}
      {s.source.companions && (
        <HearBand target={s.target} parts={s.source.companions} player={player} warm />
      )}
      <EarTape
        player={player}
        hits={taps}
        seconds={
          player.playing === 'taps'
            ? rhythm.seconds
            : player.playing === 'source'
              ? referenceTime
              : study.seconds
        }
      />
      <div className="row wrap">
        {(clip || original) && (
          <Listen
            primary
            player={player}
            id="source"
            onClick={() =>
              player.play('source', clip ?? referencePart(original!), clip ? s.source.region : undefined)
            }
          >
            {clip ? 'Hear clip' : 'Hear source part'}
          </Listen>
        )}
        <Listen
          primary={!clip && !original}
          player={player}
          id="study"
          onClick={() => player.play('study', study)}
        >
          Hear full phrase
        </Listen>
        <button
          type="button"
          className="chip tap-back"
          onPointerDown={(e) => {
            if (e.isPrimary && e.button === 0) drumTap()
          }}
          onClick={(e) => {
            if (!e.detail) drumTap()
          }}
        >
          <Hand />
          Tap along
        </button>
        {taps.length > 0 && (
          <>
            <Listen player={player} id="taps" onClick={() => player.play('taps', rhythm)}>
              Hear my taps
            </Listen>
            <button
              className="mini-link"
              onClick={() => {
                if (player.playing === 'taps') player.stop()
                tap([])
              }}
            >
              Clear taps
            </button>
          </>
        )}
      </div>
      <progress className="study-progress" aria-label="Playback" value={player.fraction} max={1} />
      {player.problem && <p role="alert">{player.problem}</p>}
      <div className="between wrap">
        <span className="small">
          {player.heard.includes('taps')
            ? 'Did the spaces sound the way you expected?'
            : taps.length
              ? 'Your taps stay here. Start again after a three-second pause.'
              : 'Listen as often as you like.'}
        </span>
        <button className="text-link" onClick={start}>
          Find the keys <ArrowRight />
        </button>
      </div>
    </section>
  )
}

export function PersonalCreative({ record: s, notes }: { record: PersonalStudy; notes: () => void }) {
  const player = useListen()
  const m = useMachine()
  const t = { ...s.target, bpm: m.tempo }
  const sound = s.role === 'Sound'
  const original = playable(t)
  const current = m.kind === t.kind ? structuredClone(m.patch) : schoolPatch(t)
  const isDrum = t.kind === 'drum'
  const index = isDrum ? 2 : 0
  const heard = { ...original, patch: current }
  const [gap, setGap] = useState(1)
  const section = original.seconds
  const [busy, setBusy] = useState(false)
  const [problem, warn] = useState('')
  const capture = useCapture()
  const test = (leave: boolean) => ({
    ...heard,
    seconds: section * 3,
    notes: Array.from({ length: 3 }, (_, i) =>
      heard.notes.flatMap((n) => {
        const end = i === 1 && leave ? Math.max(0, section - (60 / t.bpm) * gap) : section
        return n.at >= end ? [] : [{ ...n, gate: Math.min(n.gate, end - n.at), at: n.at + i * section }]
      }),
    ).flat(),
  })
  const shape = (value: number) => {
    player.stop()
    m.prepareStudy(s.id + '-' + s.savedAt, t.kind, schoolPatch(t))
    if (m.page !== t.kind || m.shift || m.browser) m.mode(t.kind, true)
    if (m.tab !== 1) m.tap('t2')
    m.turn(index, value - m.patch.adsr[index])
  }
  const open = async () => {
    player.stop()
    setBusy(true)
    warn('')
    try {
      const loop = await renderStudy(s, heard)
      if (!mounted.current) return
      await protectWorking()
      if (!mounted.current) return
      navigate('jam', {
        jam: 'arrange',
        arrangeImport: loop,
        arrangeLesson: s.id,
        arrangeMission: 1,
        showArrangerKeys: false,
      })
    } catch (e) {
      warn(
        e instanceof Error
          ? e.message
          : 'The loop could not be rendered. Try the original sound or record your version.',
      )
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  const [mounted] = useState(() => ({ current: true }))
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [mounted])
  const part = player.playing && ['a', 'b'].includes(player.playing) ? Math.floor(player.fraction * 3) : -1
  return (
    <section className="practice-controls stack creative-study">
      <div className="eyebrow">{sound ? 'One sound, two versions' : 'A return you can hear'}</div>
      <h3>{s.outline.tryIt}</h3>
      {sound ? (
        <>
          <p>{s.outline.patchWhy}</p>
          <label className="my-dial">
            <span>{isDrum ? 'T2 · White · Release' : 'T2 · Blue · Attack'}</span>
            <input
              type="range"
              min="0"
              max="99"
              value={current.adsr[index]}
              disabled={capture.busy}
              onChange={(e) => shape(+e.target.value)}
            />
            <output>{current.adsr[index]}</output>
          </label>
          <p className="small">
            {isDrum
              ? 'Change how the end of the hit fades. Does a shorter sound make space for the next hit?'
              : 'Turn blue to change how fast a note reaches full volume. Where does the first note start to feel late?'}
          </p>
          <div className="row wrap">
            <Listen player={player} id="a" onClick={() => player.play('a', original)}>
              A · Original sound
            </Listen>
            <Listen player={player} id="b" onClick={() => player.play('b', heard)}>
              B · My sound
            </Listen>
            <button
              className="mini-link"
              onClick={() => {
                player.stop()
                machine.prepareStudy(s.id + '-' + s.savedAt, t.kind, schoolPatch(t), true)
              }}
            >
              Choose A
            </button>
            <button className="mini-link" onClick={() => goStage(2)}>
              Play my version <ArrowRight />
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="study-sections">
            {['Groove', 'Leave', 'Return'].map((v, i) => (
              <span key={v} aria-current={i === part ? 'step' : undefined}>
                {v}
              </span>
            ))}
          </div>
          <p>
            Hear the same loop three times. In B, drop the last notes of the middle loop. Play one new note
            when the phrase returns.
          </p>
          <div className="row wrap">
            <label>
              Space before the return{' '}
              <select
                value={gap}
                onChange={(e) => {
                  player.stop()
                  setGap(+e.target.value)
                }}
              >
                {[0.5, 1, 2, 4]
                  .filter((v) => v <= t.beats)
                  .map((v) => (
                    <option key={v} value={v}>
                      {v} {v === 1 ? 'beat' : 'beats'}
                    </option>
                  ))}
              </select>
            </label>
            <Listen player={player} id="a" onClick={() => player.play('a', test(false))}>
              A · Play through
            </Listen>
            <Listen player={player} id="b" onClick={() => player.play('b', test(true))}>
              B · Leave and return
            </Listen>
          </div>
          <div className="row wrap">
            {(t.meter || t.beats % 4 !== 0) && (
              <span className="small">
                Arrange uses whole bars of 4/4. You can still try the return here.
              </span>
            )}
            {!t.meter && t.beats % 4 === 0 && (
              <button className="btn primary" disabled={busy || capture.busy} onClick={() => void open()}>
                {busy ? 'Preparing loop…' : 'Shape this loop'}
                <ArrowRight />
              </button>
            )}
            <button className="chip" onClick={() => goStage(2)}>
              Record my return
            </button>
          </div>
        </>
      )}
      {(problem || player.problem) && <p role="alert">{problem || player.problem}</p>}
      <div className="between wrap">
        <span className="small">Which version would you keep? Listen for one difference.</span>
        <button className="text-link" onClick={notes}>
          Practice the notes <Play />
        </button>
      </div>
    </section>
  )
}
