import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Cable, Volume2 } from 'lucide-react'
import { useMachine } from '../instrument/machine'
import { breaks, diagnosis, stopName, stopPoints, type BreakPoint } from '../instrument/signalFlow'
import { newPatch } from '../instrument/patches'
import { gain, sound } from '../audio/sound'
import { engine } from '../audio/engine'
import { useCapture } from '../audio/record'
import { panel } from '../lib/ui'
import { quietForMusic } from '../lib/teacher'
import { DialogBox } from './Controls'
import { ScreenLoop } from './ScreenLoop'
import './sound-check.css'

function BrowserTone() {
  const [playing, play] = useState(false)
  const [failed, show] = useState(false)
  const release = useRef<() => void>(() => {})
  const cap = useCapture()
  useEffect(() => {
    const stop = () => release.current()
    window.addEventListener('stop-players', stop)
    window.addEventListener('quiet-screen-loops', stop)
    return () => {
      window.removeEventListener('stop-players', stop)
      window.removeEventListener('quiet-screen-loops', stop)
      stop()
    }
  }, [])
  const listen = () => {
    if (playing) {
      release.current()
      return
    }
    if (cap.busy) return
    window.dispatchEvent(new Event('quiet-screen-loops'))
    show(false)
    try {
      const c = engine.start()
      // Isolate the browser output from the volume knob, patch, routing,
      // virtual microphone, tape, backing, MIDI and saved recordings.
      const output = gain(c, c.destination, 0.22)
      const patch = newPatch('FM', 'Browser check', [26, 31, 12, 25], [1, 10, 53, 9])
      const note = sound(c, output, patch, 60, 0.48, c.currentTime + 0.018)
      note.stop(c.currentTime + 0.55)
      quietForMusic('browser test', true)
      play(true)
      const timer = setTimeout(() => release.current(), 960)
      release.current = () => {
        clearTimeout(timer)
        output.disconnect()
        quietForMusic('browser test', false)
        play(false)
        release.current = () => {}
      }
    } catch {
      show(true)
    }
  }
  return (
    <section className="browser-test">
      <div className="row wrap">
        <button className="btn ink small" disabled={cap.busy} onClick={listen}>
          <Volume2 />
          {playing ? 'Stop test' : 'Test browser audio'}
        </button>
        <button className="btn outline small" onClick={() => panel('connect')}>
          <Cable />
          Connect OP-1
        </button>
      </div>
      <p>
        {failed
          ? 'Check your system output device and browser permission for sound.'
          : 'A quiet middle C goes straight to the browser output, even if the virtual volume is down.'}
      </p>
    </section>
  )
}

export function Troubleshoot() {
  const m = useMachine()
  const stops = stopPoints(m)
  const [choice, choose] = useState<BreakPoint>()
  const selected = choice ?? stops[0]
  const spec = useMemo(() => ({ screen: 'Signal flow', silent: selected }), [selected])
  const master = m.settings.mix.master
  const side = !master[0] ? 'left' : 'right'
  return (
    <DialogBox title="Find the sound" sub="Quick checks" large>
      <BrowserTone />
      <div className="sound-check">
        <div>
          <div className="micro">
            <AudioLines size={15} /> Virtual instrument
          </div>
          <p role="status">
            {stops.length
              ? stops.map((k) => stopName[k]).join(' · ') + ' at zero or muted.'
              : m.ctrl
                ? 'Controller mode is on. Press Shift + Album to leave it before playing the synth.'
                : !master[0] || !master[1]
                  ? 'The ' + side + ' master level is down. Check Mixer, T4.'
                  : 'No zero-level warning on the virtual sound path. For your OP-1, press Shift + Mixer and look for a red triangle.'}
          </p>
          <div className="row wrap" role="group" aria-label="Watch a sound check">
            {breaks.map((k) => (
              <button
                key={k}
                onClick={() => choose(k)}
                className="chip"
                data-silent={stops.includes(k)}
                aria-pressed={selected === k}
              >
                {stopName[k]}
              </button>
            ))}
          </div>
          <p>
            {selected
              ? stops.includes(selected)
                ? 'Virtual OP-1 · ' + diagnosis[selected]
                : 'Example — ' + diagnosis[selected]
              : 'Pick what went quiet. Watch the warning appear, then see which control brings the sound back.'}
          </p>
          {selected === 'volume' && (
            <label>
              Virtual volume{' '}
              <input
                type="range"
                min="0"
                max="100"
                step="2"
                aria-label="Virtual volume"
                value={m.settings.mix.volume}
                onChange={(e) => m.turn(4, (e.currentTarget.valueAsNumber - m.settings.mix.volume) / 2)}
              />
              {Math.round(m.settings.mix.volume)}%
            </label>
          )}
        </div>
        <div>
          <ScreenLoop spec={spec} key={selected ?? 'default'} guide />
          <p className="setting-hint">Example only. Enlarge it to see the hand movements.</p>
        </div>
      </div>
      <details className="sound-help">
        <summary>My original OP-1 or USB recording is quiet</summary>
        <ol className="help-list">
          <li>
            Check your headphones and start with a low volume. Choose a familiar Synth sound and turn the
            sequencer off.
          </li>
          <li>
            For Tape, check mutes and Mixer levels, then the loop and speed. Leave Record off during the
            check.
          </li>
          <li>
            MIDI carries key presses. Choose the OP-1 audio device or interface separately in Connect. Use
            Check level while playing. Try a USB data cable.
          </li>
          <li>
            If you want MIDI notes to sound in the browser, turn on simulator monitoring in Connect and
            check the channel.
          </li>
        </ol>
      </details>
    </DialogBox>
  )
}
