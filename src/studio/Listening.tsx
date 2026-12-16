import { useEffect, useState } from 'react'
import { Plus, Square, Trash2, Volume2 } from 'lucide-react'
import { engine } from '../audio/engine'
import {
  destinations,
  elementSources,
  lfoHz,
  shapeNames,
  parameter,
  parameters,
  routeGroup,
} from '../audio/targets'
import { useMachine } from '../instrument/machine'
import type { Engine, Fx, Lfo, Quad } from '../instrument/patches'
import { stopSpeech } from '../lib/teacher'

export const engineTips: Record<Engine, string> = {
  FM: 'Hold a high note. Bring blue up from zero, then turn white one click. Watch the cubes change. Which shape sounds more like a bell?',
  Cluster:
    'Hold C. Blue stacks voices and white spreads them apart. Stop where a single note starts to sound like a choir.',
  'Dr Wave':
    'Move blue a little at a time, playing the same key. Listen for the point where a smooth sound turns grainy.',
  Digital:
    'Pick two notes a fifth apart. Move orange, then play the same pair. Listen for the new rough edge.',
  String:
    'Play four short notes. Lengthen the ringing tail with green. Then hold one note and raise white until you hear two strings beating against each other.',
  Pulse:
    'Turn blue down as you hold a low note. Hear the bright edge disappear. Bring it back on the first beat.',
  Phase:
    'Play C twice, with green low and then high. Does the second sound have more bite at the same volume?',
  'D-Synth':
    'Hold one note. Turn blue to make the two voices swell or fade against one another. Hold Shift and turn blue to move the pitch of the second voice.',
  Voltage:
    'Play two low notes, then raise orange a little. Listen for a slow wobble as the tones move apart.',
  DNA: 'Turn orange down and play one key. Change green until you hear a tone you like. Bring orange back for a layer of noise behind your drums.',
  Sampler:
    'Start with a sound you can hum. Trim the silence at the front first. Middle C is the original pitch.',
  Drum: 'Choose a key, then nudge green until the hit begins exactly when you press it. Move white to shorten the tail.',
  'D-Box':
    'Choose a low key. Bring the pitch down with blue, then shorten its tail with white. Try a second key for contrast.',
}
export const fxTips: Record<Fx, string> = {
  Delay:
    'Play one short note and wait. White sets how much of each echo comes back. Turn it up a little and count again.',
  Grid: 'The echoes overlap in different places. Turn one size knob at a time and listen for an extra rhythm after each hit.',
  Nitro:
    'Play a bright note. Close blue until the edge disappears, then raise orange until it sounds thin. Find the space in between.',
  Phone:
    'Green roughens the signal and white adds a rattling edge. Try it on a spoken sample and answer with the clean version.',
  Punch:
    'Use a short kick. Sweep blue until you find its body, then compare a little green with a lot. Keep the master level steady.',
  Spring:
    'Tap once. Green stretches the metallic tail. White softens its high end. Try leaving one empty beat for the tail.',
  CWO: 'Play a bell. Move orange from one end to the other. Do the repeats fall or climb? Try a tiny blue setting to hear a shimmer.',
}
export const lfoTips: Record<Lfo, string> = {
  Tremolo:
    'Hold a note. Green moves the pitch and white moves the level. Set one to 50 to hear the other by itself. Shift + orange changes the shape.',
  Value:
    'Pick Engine with white and choose one colored knob with orange. Turn green up and hold a note. Press T1 and watch that setting move. Try one cycle per beat.',
  Random:
    'Choose Engine with white. All its controls move together. Keep blue low and turn green up. Try it on a repeated hi-hat.',
  Crank:
    'Hold a note and slowly turn blue through a full cycle. Do it again in time with the beat, then double your speed.',
  Bender:
    'Hold a note. Turn orange away from 50, then come back to center. White controls the size of the bend. Shift + orange reverses it.',
  MIDI: 'Each encoder points one incoming control change (CC) at a setting. Turn blue to choose what CC 1 moves. Hold a note and sweep its Test slider to play the part of a controller.',
  Element:
    'Choose a source and hold a note. Tilt uses the slider below. Input follows the level of a connected Tape input. Envelope and Level follow a new note.',
}

export function ModulationControls() {
  const m = useMachine(),
    p = m.patch
  const mod = p.lfo
  const [tilt, tiltTo] = useState(engine.modulation.tilt)
  const [tests, setTests] = useState(0)
  const update = () => m.syncSound()
  const cycle = mod === 'Tremolo' || mod === 'Value'
  const group = routeGroup(p)
  const destIndex = mod === 'Bender' ? 0 : 2
  const targetTab = group === 0 ? 0 : group === 2 ? 2 : group === 3 ? 1 : undefined
  return (
    <>
      {mod !== 'Tremolo' && mod !== 'MIDI' && (
        <div className="tool-inset stack">
          <div className="row wrap">
            <label className="row small">
              {mod === 'Bender' ? 'Blue' : 'White'} · Destination
              <select
                aria-label="LFO destination"
                value={group}
                onChange={(e) => {
                  p.mod[destIndex] = +e.target.value * 33
                  update()
                }}
              >
                {destinations.map((d, i) => (
                  <option key={d} value={i}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            {mod !== 'Random' && mod !== 'Crank' && (
              <label className="row small">
                {mod === 'Bender' ? 'Green' : 'Orange'} · Parameter
                <select
                  aria-label="LFO parameter"
                  value={parameter(p).position}
                  onChange={(e) => {
                    p.mod[destIndex + 1] = +e.target.value
                    update()
                  }}
                >
                  {parameters(p).map((t) => (
                    <option key={t.slot} value={t.position}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {group === 2 && !p.fxOn && (
              <button
                className="chip"
                onClick={() => {
                  p.fxOn = true
                  update()
                }}
              >
                Enable {p.effect}
              </button>
            )}
          </div>
          <div className="setting-hint small">
            {targetTab === undefined
              ? 'Listen for movement in the note itself.'
              : 'T' +
                (targetTab + 1) +
                ' · ' +
                [p.engine, 'Envelope', p.effect][targetTab] +
                (group === 2 && !p.fxOn
                  ? ' is bypassed. Enable it to hear this route.'
                  : group === 3
                    ? ' · Repeat the key to hear each new envelope.'
                    : mod === 'Random'
                      ? ' · Each continuous control takes its own path.'
                      : ' · ' + parameter(p).label + '.')}{' '}
          </div>
        </div>
      )}
      {cycle && (
        <div className="row wrap">
          <label className="row small">
            One cycle
            <select
              value={p.cycle ?? 0}
              onChange={(e) => {
                p.cycle = +e.target.value
                update()
              }}
            >
              <option value={0}>Free speed</option>
              {[0.25, 0.5, 1, 2, 4, 8, 16].map((v) => (
                <option key={v} value={v}>
                  {v} {v === 1 ? 'beat' : 'beats'}
                </option>
              ))}
            </select>
          </label>
          <label className="row small">
            Shape
            <select
              value={p.shape}
              onChange={(e) => {
                p.shape = +e.target.value
                update()
              }}
            >
              {shapeNames.map((s, i) => (
                <option value={i} key={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="row small">
            <input
              type="checkbox"
              checked={!!p.freeLfo}
              onChange={(e) => {
                p.freeLfo = e.target.checked
                update()
              }}
            />
            Keep phase between notes
          </label>
          <span className="micro mono">{lfoHz(p, m.tempo).toFixed(2)} Hz</span>
        </div>
      )}
      {mod === 'Element' && (
        <div className="row wrap">
          <label className="row small">
            Source
            <select
              value={Math.round(p.mod[0] / 33)}
              onChange={(e) => {
                p.mod[0] = +e.target.value * 33
                update()
              }}
            >
              {elementSources.map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          {p.mod[0] === 0 && (
            <label className="row small">
              Virtual tilt
              <input
                type="range"
                min={-1}
                max={1}
                step={0.01}
                value={tilt}
                onChange={(e) => {
                  tiltTo(+e.target.value)
                  engine.modulation.tilt = +e.target.value
                  engine.refreshModulation()
                }}
              />
            </label>
          )}
        </div>
      )}
      {mod === 'MIDI' && (
        <div className="tool-inset stack">
          {[p.mod, ...(p.extraCC ?? [])].map((r, i) => {
            const cc = Math.round(r[0])
            const edit = (j: number, value: number) => {
              r[j] = value
              update()
            }
            return (
              <div className="row wrap" key={i}>
                <label className="row small">
                  CC
                  <input
                    aria-label={'Route ' + (i + 1) + ' CC'}
                    type="number"
                    min={0}
                    max={127}
                    value={cc}
                    style={{ width: 72 }}
                    onChange={(e) => edit(0, Math.max(0, Math.min(127, Math.round(+e.target.value))))}
                  />
                </label>
                <select
                  aria-label={'Route ' + (i + 1) + ' destination'}
                  value={Math.round(r[2] / 33)}
                  onChange={(e) => {
                    r[3] = 0
                    edit(2, +e.target.value * 33)
                  }}
                >
                  {destinations.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={'Route ' + (i + 1) + ' parameter'}
                  value={parameter(p, r).position}
                  onChange={(e) => edit(3, +e.target.value)}
                >
                  {parameters(p, routeGroup(p, r)).map((t) => (
                    <option key={t.slot} value={t.position}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <label className="row small">
                  Amount
                  <input
                    type="range"
                    min={0}
                    max={99}
                    value={r[1]}
                    onChange={(e) => edit(1, +e.target.value)}
                  />
                </label>
                <label className="row small">
                  Test
                  <input
                    type="range"
                    min={0}
                    max={127}
                    value={Math.round(engine.modulation.cc[cc] * 127)}
                    onChange={(e) => {
                      engine.modulation.cc[cc] = +e.target.value / 127
                      engine.refreshModulation()
                      setTests(tests + 1)
                    }}
                  />
                </label>
                {i > 0 && (
                  <button
                    className="icon"
                    aria-label={'Remove route ' + (i + 1)}
                    onClick={() => {
                      p.extraCC?.splice(i - 1, 1)
                      update()
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            )
          })}
          {(p.extraCC?.length ?? 0) < 3 && (
            <button
              className="chip"
              onClick={() => {
                const extra = p.extraCC ?? []
                const candidate: Quad = [2 + extra.length, 52, 33 * (extra.length + 1), 32]
                p.extraCC = [...extra, candidate]
                update()
              }}
            >
              <Plus />
              Add MIDI route
            </button>
          )}
          <p className="micro">
            Test moves the virtual control locally. Play the key again after adding a route.
          </p>
        </div>
      )}
    </>
  )
}

export function Audition() {
  const m = useMachine(),
    p = m.patch
  const [playing, play] = useState(false)
  const note = m.kind === 'drum' ? m.current : 60
  useEffect(() => {
    play(false)
    return () => engine.release('listen-held')
  }, [p.engine, m.kind, p.lfo, m.page, m.settings.slot[m.kind]])
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => {
      engine.release('listen-held')
      play(false)
    }, 15000)
    return () => clearTimeout(timer)
  }, [playing])
  return (
    <div className="row wrap">
      <button
        className="btn small ink"
        onClick={() => {
          stopSpeech()
          engine.play('hear-patch', note, 0.79, undefined, 0.8)
        }}
      >
        <Volume2 />
        Audition
      </button>
      {m.kind === 'synth' && (
        <button
          className="chip"
          aria-pressed={playing}
          onClick={() => {
            if (playing) engine.release('listen-held')
            else {
              stopSpeech()
              engine.play('listen-held', note, 0.72)
            }
            play(!playing)
          }}
        >
          {playing ? (
            <>
              <Square />
              Release C
            </>
          ) : (
            'Hold C'
          )}
        </button>
      )}
    </div>
  )
}
