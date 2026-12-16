import { useEffect, useMemo, useState, useRef } from 'react'
import {
  AudioLines,
  ArrowRight,
  ChevronDown,
  Drum,
  Headphones,
  Music,
  Plus,
  Minus,
  Play,
  Square,
  Redo2,
  Volume2,
  VolumeX,
  Repeat2,
  Trash2,
} from 'lucide-react'
import { genres, gridPhrase, makeGrid, roleNotes, roles, type BeatGrid } from '../course/patterns'
import { repeat } from '../course/patterns'
import { engine } from '../audio/engine'
import { useMachine } from '../instrument/machine'
import { useTransport } from '../lib/transport'
import { notify, showRecipe, ui, useUI } from '../lib/ui'
import { colorFor, mod } from '../lib/music'
import { BeatBuilder, suggested } from './BeatBuilder'
import { BeatComparison } from './BeatComparison'
import {
  useDesk,
  restoreBeat,
  startBuilding,
  setDesk,
  audibleGrid,
  jamBacking,
  jumpTo,
  playJamPhrase,
} from './state'
import { Harmony } from '../components/Harmony'
import { BackingPicker } from '../components/Controls'
import { TapePass } from './TapePass'
import { DrumArt } from '../components/Icons'

export function BeatLab() {
  const s = useDesk(),
    t = useTransport(),
    m = useMachine()
  const { grid, genre, solo, mute } = s
  const offer = useUI((s) => s.offer)
  const [compare, setCompare] = useState<BeatGrid>()
  const [passOpen, showPass] = useState(false)
  const passPanel = useRef<HTMLDivElement>(null)
  const [build, guide] = useState(useUI.getState().buildGuide ? 0 : -1)
  useEffect(() => {
    ui({ buildGuide: undefined })
  }, [])
  useEffect(() => {
    if (s.ownKit && engine.time > 0) void engine.preparePatch(m.drumPatch)
  }, [s.ownKit, m.drumPatch.source])
  const [lockTempo, setLock] = useState(false)
  const [open, setOpen] = useState(false)
  const playing = t.mode === 'jam' && !!t.options?.grid
  const pattern = useMemo(() => gridPhrase(audibleGrid(s)), [s])
  const step = playing && t.beat >= 0 ? Math.floor(mod(t.beat, 4) * 4) : -1
  const style = genres[genre]
  useEffect(() => {
    ui({
      jamContext: {
        grid: audibleGrid(s),
        genre: style.name,
        backing: s.backing,
        drop: s.drop,
        ghost: s.ghost,
      },
    })
  }, [s])
  if (offer) return <BeatComparison offer={offer} />
  const setGenre = (n: number) => {
    guide(-1)
    setCompare(grid)
    setDesk({ genre: n, grid: makeGrid(n), solo: undefined, mute: [] })
    if (!lockTempo && !t.live) m.setBpm(genres[n].tempo)
  }
  const edit = (i: number, k: number) => {
    const rows = grid.rows.map((row, j) => (j === i ? row.map((v, n) => (n === k ? !v : v)) : row))
    setDesk({ grid: { ...grid, rows } })
    if (!t.live && rows[i][k]) audition(i)
  }
  const audition = (i: number) =>
    engine.play('bg:audition', roleNotes[i], 0.84, undefined, 0.23, s.ownKit ? m.drumPatch : 'drum')
  const kit = async (enabled: boolean) => {
    if (enabled && !(await engine.preparePatch(m.drumPatch))) {
      notify('Load a drum sample first. Your reference kit is still playing.')
      return
    }
    setDesk({ ownKit: enabled })
  }
  const swap = () => {
    if (compare) {
      setCompare(grid)
      setDesk({
        grid: compare,
        genre: Math.max(
          0,
          genres.findIndex((v) => v.name === compare.name),
        ),
        mute: [],
        solo: undefined,
      })
    } else {
      setCompare(structuredClone(grid))
      notify('A saved. Change a hit, then swap to hear the first version.')
    }
  }
  const openPattern = () => {
    t.stop()
    m.putPhrase(pattern)
    m.seq.swing = grid.swing
    m.changed()
    jumpTo('sequence')
    notify('Loaded the audible rows into Drum → Pattern. Press Run or hold C.')
  }
  return (
    <div className="stack">
      {s.beforeTeacher && (
        <div className="between wrap">
          <span className="micro">Editing your new beat</span>
          <button
            className="chip"
            onClick={() => {
              guide(-1)
              setCompare(undefined)
              restoreBeat()
            }}
          >
            <Redo2 />
            Restore previous beat
          </button>
        </div>
      )}
      <div className="between wrap">
        <div className="row wrap">
          <button
            className={'btn small ' + (playing ? 'ink' : 'primary')}
            onClick={() => (playing ? t.stop() : jamBacking())}
          >
            {playing ? (
              <>
                <Square />
                Stop beat
              </>
            ) : (
              <>
                <Play fill="currentColor" />
                Start beat
              </>
            )}
          </button>
          <select aria-label="Genre" value={genre} onChange={(e) => setGenre(+e.target.value)}>
            {genres.map((g, i) => (
              <option key={g.name} value={i}>
                {g.name} · {g.tempo}
              </option>
            ))}
          </select>
          <BackingPicker value={s.backing} set={(backing) => setDesk({ backing })} />
        </div>
        <div className="row">
          <button className="chip" onClick={swap}>
            <Repeat2 />
            {compare ? 'Swap A/B' : 'Keep A'}
          </button>
          <button
            className="icon"
            title="Restore genre"
            aria-label="Restore genre"
            onClick={() => setGenre(genre)}
          >
            <Redo2 />
          </button>
          <button
            className="icon"
            title="Clear grid"
            aria-label="Clear grid"
            onClick={() => {
              setCompare(grid)
              setDesk({ grid: { ...grid, rows: grid.rows.map((row) => row.map(() => false)) } })
            }}
          >
            <Trash2 />
          </button>
        </div>
      </div>
      <div className="between wrap">
        {build < 0 && (
          <button
            className="chip"
            onClick={() => {
              startBuilding()
              guide(0)
              setCompare(undefined)
            }}
          >
            Build from silence
          </button>
        )}
        <label className="check small">
          <input type="checkbox" checked={!!s.ownKit} onChange={(e) => kit(e.target.checked)} />
          Use my drum slot · {m.drumPatch.name}
        </label>
      </div>
      {build >= 0 && (
        <BeatBuilder
          stage={build}
          advance={guide}
          remember={setCompare}
          swap={swap}
          hasA={!!compare}
          close={() => guide(-1)}
          transfer={() => {
            t.stop()
            showPass(true)
            requestAnimationFrame(() => passPanel.current?.scrollIntoView({ block: 'start' }))
          }}
        />
      )}
      {s.backing === 'chords' && <Harmony />}
      <div className="step-scroll">
        <div className="drum-grid">
          <div className="measure-count">
            {playing ? <b>Bar {Math.floor(Math.max(0, t.beat) / 4) + 1} / 8</b> : 'One bar'}
          </div>
          {Array.from({ length: 16 }, (_, i) => (
            <span
              className={'sub-count ' + (i === step ? 'now ' : '') + (i % 4 === 0 ? 'main' : '')}
              key={i}
            >
              {i % 4 === 0 ? i / 4 + 1 : ['', 'e', '&', 'a'][i % 4]}
            </span>
          ))}
          {grid.rows.slice(0, s.extra ? 7 : 4).map((row, i) => {
            const silent = solo !== undefined ? solo !== i : mute.includes(i)
            return (
              <div
                className={'drum-row ' + (silent ? 'silent' : '')}
                key={i}
                style={{ '--hit': colorFor(grid.notes[i], 'drum') } as React.CSSProperties}
              >
                <div className="instruments">
                  <button title={'Hear ' + roles[i]} className="row drum-name" onClick={() => audition(i)}>
                    {i < 2 ? <DrumArt snare={i === 1} /> : <i />}
                    {roles[i]}
                  </button>
                  <button
                    className="small-icon"
                    title={'Solo ' + roles[i]}
                    aria-label={'Solo ' + roles[i]}
                    aria-pressed={solo === i}
                    onClick={() => setDesk({ solo: solo === i ? undefined : i })}
                  >
                    <Headphones />
                  </button>
                  <button
                    className="small-icon"
                    title={'Mute ' + roles[i]}
                    aria-label={'Mute ' + roles[i]}
                    aria-pressed={mute.includes(i)}
                    onClick={() =>
                      setDesk({
                        solo: undefined,
                        mute: mute.includes(i) ? mute.filter((n) => n !== i) : [...mute, i],
                      })
                    }
                  >
                    {mute.includes(i) ? <VolumeX /> : <Volume2 />}
                  </button>
                </div>
                {row.map((on, k) => (
                  <button
                    className={
                      'grid-hit ' +
                      (suggested(build, i, k) ? 'invite ' : '') +
                      (on ? 'lit ' : '') +
                      (k === step ? 'now ' : '') +
                      (k % 4 === 0 ? 'downbeat' : '')
                    }
                    key={k}
                    aria-label={roles[i] + ' step ' + (k + 1)}
                    aria-pressed={on}
                    onClick={() => edit(i, k)}
                  />
                ))}
              </div>
            )
          })}
        </div>
      </div>
      <div className="between wrap">
        <button className="text-link" onClick={() => setDesk({ extra: !s.extra })}>
          {s.extra ? <Minus /> : <Plus />}
          {s.extra ? 'Less percussion' : 'Clap, rim & shaker'}
        </button>
        <label className="row small">
          Swing{' '}
          <input
            aria-label="Beat swing"
            type="range"
            min="50"
            max="75"
            value={grid.swing}
            onChange={(e) => setDesk({ grid: { ...grid, swing: +e.target.value } })}
          />
          <span className="mono">{grid.swing}%</span>
        </label>
        <button
          className={'chip ' + (open ? 'on' : '')}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Drops & pulse
          <ChevronDown />
        </button>
      </div>
      {open && (
        <div className="tool-inset stack">
          <div className="row wrap">
            <label className="check">
              <input type="checkbox" checked={lockTempo} onChange={(e) => setLock(e.target.checked)} />
              Keep BPM when switching
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={s.click}
                onChange={(e) => setDesk({ click: e.target.checked })}
              />
              Click
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={s.ghost}
                onChange={(e) => setDesk({ ghost: e.target.checked })}
              />
              Silent bar 3
            </label>
          </div>
          <label className="row wrap small">
            Before bar five
            <select
              aria-label="Bass drop"
              value={s.drop}
              onChange={(e) => setDesk({ drop: e.target.value as typeof s.drop })}
            >
              <option value="off">Steady groove</option>
              <option value="half">Half-beat gap + bass</option>
              <option value="break">Two-beat gap + bass</option>
              <option value="reverse">Rising pickup + bass</option>
            </select>
          </label>
          <p className="small">
            Drop the backing just before the fifth bar. Play a low C on the return. Try the same phrase over
            a shorter gap, keeping the volume fixed.
          </p>
        </div>
      )}
      <div className="studio-hint">
        <Drum />
        <p>
          {grid.name === 'My rhythm' ? 'Try each part with your own recorded sounds.' : style.feel}{' '}
          {playing
            ? 'Switch styles here to compare them at the same speed.'
            : 'Each group of four squares is one beat. Count “one e and a”.'}
        </p>
      </div>
      <div className="row wrap">
        <button
          className="chip"
          disabled={!pattern.hits.length}
          onClick={() => playJamPhrase(repeat(pattern, 2), 'play')}
        >
          <Music />
          Play along
        </button>
        <button className="chip" disabled={!pattern.hits.length} onClick={openPattern}>
          <AudioLines />
          Load Pattern
          <ArrowRight />
        </button>
        <button className="text-link" onClick={() => showRecipe('pattern')}>
          On my OP-1
        </button>
      </div>
      <div ref={passPanel}>
        <TapePass drums={pattern} genre={genre} open={passOpen} show={showPass} />
      </div>
    </div>
  )
}
