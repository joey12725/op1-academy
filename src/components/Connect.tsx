import { useState, useRef, useEffect } from 'react'
import {
  Cable,
  Check,
  CircleHelp,
  ExternalLink,
  Headphones,
  Keyboard,
  Mic,
  Music2,
  Play,
  Square,
  Timer,
  Unplug,
  Video,
  Volume2,
} from 'lucide-react'
import { machine, useMidi } from '../instrument/machine'
import { ccButton, type RemoteStyle } from '../lib/controller'
import { mapMidi } from '../lib/midi'
import { engine } from '../audio/engine'
import { openInput, stopTracks, captureError, useCapture } from '../audio/record'
import { listDevices, useDevices, toggleTapeInput, closeTapeInput } from '../lib/devices'
import { useBook, prefs } from '../lib/progress'
import { useTransport, transport } from '../lib/transport'
import { notify, panel } from '../lib/ui'
import { median } from '../lib/scoring'
import { LOW, label, clamp, type Voice } from '../lib/music'
import { DialogBox, Toggle } from './Controls'
import { official } from './Library'

function Channel({ output = false }: { output?: boolean }) {
  const b = useMidi()
  return (
    <label className="field">
      {output ? 'Send on' : 'Listen to'}
      <select
        value={output ? b.prefs.channel : b.prefs.inChannel}
        onChange={(e) =>
          b.configure(output ? { channel: +e.target.value } : { inChannel: +e.target.value })
        }
      >
        {!output && <option value="0">All channels</option>}
        {Array.from({ length: 16 }, (_, i) => (
          <option key={i} value={i + 1}>
            Channel {i + 1}
          </option>
        ))}
      </select>
    </label>
  )
}
function Mapping() {
  const b = useMidi(),
    p = b.prefs
  const [kind, setKind] = useState<Voice>(machine.kind)
  const learn = (index: number) => b.learnNote(index, kind)
  const [all, setAll] = useState(false)
  useEffect(() => () => b.learnNote(-1, kind), [])
  return (
    <div className="stack">
      <div className="between wrap">
        <h3>Match your keys</h3>
        <div className="segmented">
          {(['drum', 'synth'] as const).map((v) => (
            <button
              key={v}
              className={v === kind ? 'selected' : ''}
              onClick={() => {
                learn(-1)
                setKind(v)
              }}
            >
              {v === 'drum' ? 'Drum' : 'Synth'}
            </button>
          ))}
        </div>
      </div>
      <p className="small">
        Set a starting point with your lowest white key at the normal octave. Then assign individual sounds
        if your kit differs from the guide.
      </p>
      {b.last && (
        <div className="badge">
          <Music2 />
          MIDI {b.last.note} · Ch {b.last.channel} → {label(mapMidi(b.last.note, p, kind), kind, true)}
        </div>
      )}
      {b.learn ? (
        <div className="aside-note">
          <Keyboard />
          <div>
            <b>
              Play{' '}
              {b.learn.index === -2 ? 'your leftmost white key' : label(LOW + b.learn.index, kind, true)}{' '}
              once
            </b>
            <p>Waiting for a MIDI note…</p>
            <button className="text-link" onClick={() => learn(-1)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="row wrap">
          <button className="chip" onClick={() => learn(-2)}>
            Set lowest key
          </button>
          {(all || kind === 'synth' ? Array.from({ length: 24 }, (_, i) => i) : [0, 2, 8, 10, 5]).map(
            (i) => {
              const mapped = (kind === 'synth' ? p.pianoMap : p.drumMap)[i]
              return (
                <button key={i} className={'chip ' + (mapped != null ? 'on' : '')} onClick={() => learn(i)}>
                  {label(LOW + i, kind, true)}
                  {mapped != null ? ' · ' + mapped : ''}
                </button>
              )
            },
          )}
          {kind === 'drum' && (
            <button className="text-link" onClick={() => setAll(!all)}>
              {all ? 'Fewer' : 'All 24'}
            </button>
          )}
        </div>
      )}
      <div className="between">
        <span className="micro">Transpose {p.transpose} semitones</span>
        <button
          className="text-link"
          onClick={() => {
            b.configure({ transpose: 0, pianoMap: [], drumMap: [] })
            learn(-1)
          }}
        >
          Reset mapping
        </button>
      </div>
    </div>
  )
}
function ControlRoutes() {
  const b = useMidi()
  const value = b.lastCC
  const button = value && ccButton(value.number)
  return (
    <details>
      <summary>OP-1 buttons and live MIDI</summary>
      <div className="stack">
        <p className="small">
          Use the original OP-1 as a control surface, or play an external sound from the simulator. Choose
          one route. Both reset when the port closes.
        </p>
        {b.input && (
          <>
            <label className="field">
              Drive the simulator from CTRL
              <select value={b.remote} onChange={(e) => b.setRemote(e.target.value as RemoteStyle)}>
                <option value="off">Off · regular MIDI input</option>
                <option value="relative">Relative · REL knobs</option>
                <option value="absolute">Absolute · ABS knobs</option>
              </select>
            </label>
            <p className="small">
              On your OP-1, press Shift + COM, then T2. Hold Shift and set blue to REL and white to CC.
              Select Relative above. Close this panel to try Synth, Drum or Sequencer. The browser plays the
              sound. Return to Shift + COM, T1 on your OP-1 when finished.
            </p>
            {b.remote !== 'off' && (
              <p className="small">
                <b>Physical controls active.</b> Buttons can change the virtual patch and edit virtual Tape.
                Use a spare track.{' '}
                {b.remote === 'absolute' ? 'The first turn sets the reference position for each knob.' : ''}
              </p>
            )}
            <output className="mono small" aria-label="Latest MIDI control">
              {value
                ? 'CH ' +
                  value.channel +
                  ' · CC ' +
                  value.number +
                  ' = ' +
                  value.value +
                  (button
                    ? ' · ' + button.toUpperCase()
                    : value.number > 0 && value.number <= 4
                      ? ' · ' + ['Blue', 'Green', 'White', 'Orange'][value.number - 1]
                      : '')
                : 'Turn an encoder or tap a button to check its MIDI number.'}
            </output>
          </>
        )}
        {b.output && (
          <Toggle
            title="Send live virtual keys and controls"
            description={
              'Play virtual keys or sequencers through ' +
              (b.output.name || 'the MIDI output') +
              '. Virtual CTRL mode sends MIDI notes and control changes. Check the receiving instrument and channel first.'
            }
            active={b.live}
            change={(flag) => b.setLive(flag)}
          />
        )}
        <p className="micro">
          Only button and encoder messages sent in CTRL mode can mirror controls. Academy cannot read the
          OP-1 screen or Tape over MIDI.
        </p>
      </div>
    </details>
  )
}
function MidiSetup() {
  const b = useMidi(),
    p = b.prefs
  const c = useCapture()
  return (
    <>
      <p>
        Plug in a mini-USB data cable. Press <kbd>Shift</kbd> + <kbd>COM</kbd>, then <kbd>T1</kbd> for
        normal OP-1 mode. Turn on a sound and play a key.
      </p>
      <div className="aside-note">
        <Cable />
        <div>
          <b>
            {b.input
              ? 'Listening to ' + b.input.name
              : b.access
                ? 'MIDI access enabled'
                : 'MIDI carries key presses'}
          </b>
          <p>
            {b.status || 'Select audio separately to record what your synth or tape actually sounds like.'}
          </p>
        </div>
      </div>
      {!b.access ? (
        <button
          className="btn ink"
          onClick={() => {
            engine.start()
            void b.connect()
          }}
        >
          <Cable />
          Enable MIDI
        </button>
      ) : (
        <>
          <div className="field-grid">
            <label className="field">
              MIDI input
              <select value={p.input} onChange={(e) => b.configure({ input: e.target.value })}>
                <option value="">Auto · OP-1</option>
                <option value="none">Off</option>
                {b.inputs.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              MIDI output
              <select value={p.output} onChange={(e) => b.configure({ output: e.target.value })}>
                <option value="">Auto · OP-1</option>
                <option value="none">Off</option>
                {b.outputs.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {b.input && <Mapping />}
          {b.input && b.remote === 'off' && (
            <Toggle
              title="Hear MIDI on the simulator"
              description="Leave this off when the hardware already makes sound. Turn it on to record MIDI playing into the virtual instrument."
              active={p.monitor}
              change={(monitor) => b.configure({ monitor })}
            />
          )}
          {b.output && (
            <>
              <Toggle
                title="Send demos to hardware"
                description="Set the correct drum or synth sound first. The OP-1 plays the current sound and does not move its keys."
                active={p.demos}
                change={(demos) => b.configure({ demos })}
              />
              <Toggle
                title="Send backing notes to hardware"
                description="Use with a matching sound. For drums under a live synth line, keep the drum backing in the browser."
                active={p.backing}
                change={(backing) => b.configure({ backing })}
              />
              <div className="row wrap">
                <button
                  className="chip"
                  onClick={() =>
                    b.sendNote(machine.kind === 'synth' ? 60 : 53, 0.55, 0, 0.26, machine.kind)
                  }
                >
                  <Play />
                  Send test note
                </button>
                <button
                  className="chip"
                  onClick={() => {
                    machine.panic()
                    transport.stop()
                  }}
                >
                  <Square />
                  Stop all notes
                </button>
              </div>
            </>
          )}
          {(b.input || b.output) && <ControlRoutes />}
          <details>
            <summary>Channels and clock</summary>
            <div className="stack">
              <div className="field-grid">
                <Channel />
                <Channel output />
              </div>
              <label className="field">
                Virtual Tape clock
                <select
                  value={p.clock}
                  onChange={(e) => machine.setMidiClock(e.target.value as typeof p.clock)}
                >
                  <option value="off">Independent clocks</option>
                  <option value="out">Send MIDI clock and transport</option>
                  <option value="in">Follow incoming tempo and transport</option>
                </select>
              </label>
              <p className="small">
                Test sync on an empty loop first. Clock follow estimates tempo and follows start and stop.
                Practice uses its own count-in.
              </p>
            </div>
          </details>
          <div className="row wrap">
            <button className="chip" disabled={c.busy} onClick={() => panel('timing')}>
              <Timer />
              Calibrate timing
            </button>
            <button className="chip" onClick={() => b.disconnect()}>
              <Unplug />
              Disconnect MIDI
            </button>
          </div>
        </>
      )}
      <a
        className="text-link"
        target="_blank"
        rel="noreferrer"
        href={official + 'song-rendering-and-connectivity'}
      >
        Original OP-1 connection guide
        <ExternalLink />
      </a>
    </>
  )
}
function InputSetup() {
  const { inputs, cameras, tapeStream, opening, radio } = useDevices()
  const p = useBook((s) => s.preferences)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [meter, setMeter] = useState<MediaStream>()
  const [level, setLevel] = useState(0)
  const request = useRef(0)
  const active = useRef<MediaStream | undefined>(undefined)
  const stop = () => {
    request.current++
    stopTracks(active.current)
    active.current = undefined
    setMeter(undefined)
    setBusy(false)
  }
  useEffect(() => {
    void listDevices().catch(() => {})
    navigator.mediaDevices?.addEventListener('devicechange', listDevices)
    return () => {
      stop()
      navigator.mediaDevices?.removeEventListener('devicechange', listDevices)
    }
  }, [])
  const start = async (mode: 'preview' | 'list' | 'video') => {
    stop()
    const n = request.current
    setBusy(true)
    setError('')
    try {
      engine.start()
      const s =
        mode === 'video'
          ? await navigator.mediaDevices.getUserMedia({ audio: false, video: true })
          : await openInput(mode === 'preview' ? p.audioId : 'default')
      if (n !== request.current) {
        stopTracks(s)
        return
      }
      active.current = s
      await listDevices()
      if (n !== request.current) return
      if (mode === 'preview') {
        setMeter(s)
        setBusy(false)
      } else stop()
    } catch (e) {
      if (n === request.current) {
        setError(captureError(e))
        stop()
      }
    }
  }
  useEffect(() => {
    if (!meter) return
    const c = engine.start(),
      src = c.createMediaStreamSource(meter),
      fft = c.createAnalyser()
    src.connect(fft)
    const data = new Float32Array(512)
    const timer = setInterval(() => {
      fft.getFloatTimeDomainData(data)
      const peak = data.reduce((a, n) => Math.max(a, Math.abs(n)), 0)
      setLevel(clamp((60 + 20 * Math.log10(peak || 0.000001)) / 60))
    }, 68)
    return () => {
      clearInterval(timer)
      src.disconnect()
      fft.disconnect()
    }
  }, [meter])
  const selectAudio = (value: string, title: string, set: (v: string) => void, studio = false) => (
    <label className="field">
      {title}
      <select
        value={value}
        onChange={(e) => {
          stop()
          set(e.target.value)
        }}
      >
        {studio && <option value="">Virtual OP-1 · no mic</option>}
        <option value={studio ? 'default' : ''}>Default audio input</option>
        {inputs
          .filter((i) => i.deviceId !== 'default')
          .map((i, j) => (
            <option value={i.deviceId} key={i.deviceId}>
              {i.label || 'Input ' + (j + 1)}
            </option>
          ))}
        {value && value !== 'default' && !inputs.some((v) => v.deviceId === value) && (
          <option value={value}>Saved device · check access</option>
        )}
      </select>
    </label>
  )
  return (
    <>
      <div className="aside-note">
        <Headphones />
        <div>
          <b>Record the actual OP-1</b>
          <p>
            On OS 243 or later, choose the OP-1 USB input below. You can also connect the headphone output
            to a line input on an audio interface. Use headphones for the click.
          </p>
        </div>
      </div>
      <button className="btn outline small" disabled={busy} onClick={() => start('list')}>
        <Mic />
        Allow and list audio inputs
      </button>
      {selectAudio(
        p.audioId,
        'Music and sampling',
        (v) => {
          closeTapeInput()
          prefs({ audioId: v })
        },
        true,
      )}
      {p.audioId && (
        <>
          <div className="row wrap">
            <button className="chip" disabled={busy} onClick={() => (meter ? stop() : start('preview'))}>
              {meter ? (
                <>
                  <Square />
                  Stop check
                </>
              ) : (
                <>
                  <AudioIcon />
                  Check level
                </>
              )}
            </button>
            {meter && (
              <div
                className="input-meter"
                role="meter"
                aria-label="Input level"
                aria-valuenow={Math.round(level * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <i style={{ width: level * 100 + '%', background: level > 0.97 ? '#ee612c' : undefined }} />
              </div>
            )}
          </div>
          <Toggle
            title="Route input to virtual Tape"
            active={(!!tapeStream && !radio) || opening}
            change={() => {
              stop()
              void toggleTapeInput()
            }}
            description="Keeps this input open until you turn it off. It feeds the record head without playing through your speakers."
          />
        </>
      )}
      <Toggle
        title="Record lossless WAV"
        description="Save stereo music at the browser’s sample rate, about 11 MB per minute. Turn off for smaller compressed takes where available."
        active={p.lossless}
        change={(lossless) => prefs({ lossless })}
      />
      {selectAudio(p.micId, 'Spoken questions', (v) => prefs({ micId: v }))}
      <div className="stack">
        <label className="field">
          Hand camera
          <select value={p.cameraId} onChange={(e) => prefs({ cameraId: e.target.value })}>
            <option value="">Default camera</option>
            {cameras.map((v, i) => (
              <option key={v.deviceId} value={v.deviceId}>
                {v.label || 'Camera ' + (i + 1)}
              </option>
            ))}
          </select>
        </label>
        <button className="chip" disabled={busy} onClick={() => start('video')}>
          <Video />
          Allow and list cameras
        </button>
      </div>
      {error && <p className="error-message">{error}</p>}
      <p className="micro">
        Listing opens the device briefly, then stops it. Level checks are local. Camera recording always
        requires a separate action.
      </p>
    </>
  )
}
function AudioIcon() {
  return <Volume2 />
}
export function Connect() {
  const [tab, setTab] = useState(0)
  return (
    <DialogBox title="Connect OP-1" sub="Original model · mini-USB">
      <div className="segmented">
        <button className={!tab ? 'selected' : ''} onClick={() => setTab(0)}>
          <Cable />
          MIDI
        </button>
        <button className={tab ? 'selected' : ''} onClick={() => setTab(1)}>
          <Mic />
          Audio & camera
        </button>
      </div>
      {!tab ? <MidiSetup /> : <InputSetup />}
      <div className="between">
        <button className="text-link" onClick={() => panel('help')}>
          <CircleHelp />
          No sound?
        </button>
        <button className="btn ink small" onClick={() => panel()}>
          Done
          <Check />
        </button>
      </div>
    </DialogBox>
  )
}
export function Calibration() {
  const t = useTransport(),
    b = useMidi()
  const [offset, setOffset] = useState(b.prefs.latency)
  const [note, setNote] = useState('')
  const ticks = 8,
    interval = 600
  useEffect(
    () => () => {
      if (t.mode === 'calibrate') t.stop()
    },
    [],
  )
  const run = () => {
    setNote('Listen to four clicks. Tap on the next eight with one finger.')
    t.start({
      mode: 'calibrate',
      bpm: 100,
      count: 4,
      click: true,
      phrase: { hits: [], kind: machine.kind, beats: ticks },
      onEnd: () => {
        const near = new Map<number, number>()
        for (const p of t.played) {
          const i = Math.round(p.at / interval),
            error = p.at - i * interval
          if (
            i < 0 ||
            i >= ticks ||
            Math.abs(error) > 240 ||
            Math.abs(near.get(i) ?? Infinity) < Math.abs(error)
          )
            continue
          near.set(i, error)
        }
        const values = [...near.values()]
        if (values.length < 4) {
          setNote('Fewer than four taps lined up. Check MIDI or use the tap pad and try again.')
          return
        }
        const ms = Math.round(median(values)),
          spread = Math.round(median(values.map((t) => Math.abs(t - ms))))
        setOffset(ms)
        setNote(
          'From ' +
            values.length +
            ' taps, the middle tap was ' +
            Math.abs(ms) +
            ' ms ' +
            (ms < 0 ? 'early' : 'late') +
            '. Typical variation was ' +
            spread +
            ' ms.' +
            (spread > 65 ? ' Try again for a closer estimate.' : ''),
        )
      },
    })
  }
  const hit = () => {
    const stamp = performance.now()
    machine.key(53, 'calibration', true, 0.2, stamp)
    setTimeout(() => machine.key(53, 'calibration', false), 65)
  }
  return (
    <DialogBox title="Check your timing" sub="Personal tap offset">
      <p>
        Use the keys or MIDI setup you practice with. Keep the same audio output. Bluetooth can add
        noticeable delay.
      </p>
      <button
        className="tap-target"
        onPointerDown={hit}
        onClick={(e) => {
          if (e.detail === 0) hit()
        }}
      >
        {t.live
          ? t.beat < 0
            ? 'Get ready · ' + Math.ceil(-t.beat)
            : 'Tap · ' + (Math.floor(t.beat) + 1) + ' / ' + ticks
          : 'Tap here'}
      </button>
      <p aria-live="polite" className="small">
        {note ||
          'This estimates the combined effect of your device and how you tend to tap. It only changes the timing comparison.'}
      </p>
      <div className="row wrap">
        <button className="btn outline" onClick={() => (t.live ? t.stop() : run())}>
          {t.live ? (
            <>
              <Square />
              Stop
            </>
          ) : (
            <>
              <Play />
              Start check
            </>
          )}
        </button>
        <button className="chip" onClick={() => setOffset(0)}>
          Reset to zero
        </button>
      </div>
      <label className="field">
        Offset · {offset} ms
        <input
          type="range"
          min={-240}
          max={240}
          value={offset}
          onChange={(e) => setOffset(+e.target.value)}
        />
      </label>
      <button
        className="btn ink"
        disabled={t.live}
        onClick={() => {
          b.configure({ latency: offset })
          panel()
          notify('Timing offset saved for this browser.')
        }}
      >
        Apply offset
        <Check />
      </button>
    </DialogBox>
  )
}
export function Troubleshoot() {
  return (
    <DialogBox title="Find the sound" sub="Quick checks">
      <ol className="help-list">
        <li>
          Check the headphone cable and start with a low volume. Click a key on the virtual OP-1 to let the
          browser start sound.
        </li>
        <li>
          On the instrument, press Synth, choose a known slot and return to the normal octave with the
          arrows. Turn the sequencer off.
        </li>
        <li>
          For Tape, check track levels and mutes in Mixer, then check speed and loop position. Avoid
          pressing Record during a sound check.
        </li>
        <li>
          For MIDI, use a USB data cable, normal OP-1 mode and the right channel. Try Connect and press one
          key. Enable simulator monitoring if you want to hear incoming MIDI here.
        </li>
        <li>
          For a quiet recording, choose the OP-1 audio input, then check its level. Some systems show a USB
          audio device first. Try wired headphones.
        </li>
      </ol>
      <div className="row wrap">
        <button
          className="btn ink small"
          onClick={() => {
            machine.panic()
            machine.mode('synth', true)
            machine.chooseSound(0)
            machine.settings.mix.volume = 55
            engine.setMix(machine.settings.mix)
            machine.key(60, 'soundcheck', true, 0.64)
            setTimeout(() => machine.key(60, 'soundcheck', false), 560)
          }}
        >
          <Volume2 />
          Test virtual synth
        </button>
        <button className="btn outline small" onClick={() => panel('connect')}>
          <Cable />
          Connect
        </button>
      </div>
    </DialogBox>
  )
}
