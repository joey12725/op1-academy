import {
  destinations,
  midiOptions,
  midiRows,
  parameter,
  parameters,
  routeGroup,
  shapeNames,
} from '../audio/targets'
import { engines, drumEngines, effects, type Patch } from '../instrument/patches'
import type { ScreenSpec } from '../instrument/movie'

export function ModulationOptions({
  spec,
  patch: p,
  choose,
  slide,
  dial,
}: {
  spec: ScreenSpec
  patch: Patch
  choose: (v: ScreenSpec, goal?: boolean) => void
  slide: (i: number, v: number) => void
  dial: number
}) {
  const { lfo } = p
  const change = (part: Partial<ScreenSpec>) => choose({ ...spec, ...part }, true)
  const dest = lfo === 'Bender' ? 0 : 2
  const midi = lfo === 'MIDI'
  const route = midi ? (midiRows(p)[dial] ?? p.mod) : p.mod
  const group = routeGroup(p, route)
  const setTarget = (section: number, pos: number) => {
    if (!midi) {
      if (section !== group) slide(dest, section * 33)
      else slide(dest + 1, pos)
      return
    }
    const options = midiOptions(p)
    const index = options.findIndex((o) => o.group === section && o.position === pos)
    if (index !== -1) slide(dial, Math.round((99 * index) / (options.length - 1)))
  }
  return (
    <div className="modulation-options">
      <label>
        Practice sound
        <select
          aria-label="Practice sound"
          value={p.engine}
          onChange={(e) => change({ engine: e.target.value })}
        >
          {[...engines, ...drumEngines].map((name) => (
            <option value={name} key={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {lfo !== 'Tremolo' && (
        <>
          <label>
            {midi ? 'CC ' + route[0] + ' · ' : ''}Destination
            <select
              aria-label="Example destination"
              value={group}
              onChange={(e) => setTarget(+e.target.value, 0)}
            >
              {destinations.map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          {group === 2 && (
            <label>
              Effect
              <select
                aria-label="Practice effect"
                value={p.effect}
                onChange={(e) => change({ effect: e.target.value })}
              >
                {effects.map((name) => (
                  <option value={name} key={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {lfo !== 'Random' && lfo !== 'Crank' && !(spec.shift && lfo === 'Value') && (
            <label>
              Parameter
              <select
                aria-label="Example parameter"
                value={parameter(p, route).position}
                onChange={(e) => setTarget(group, +e.target.value)}
              >
                {parameters(p, group).map((t) => (
                  <option key={t.slot} value={t.position}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {['Value', 'Tremolo'].includes(lfo) && (
        <>
          <label>
            Cycle
            <select
              aria-label="Example cycle"
              value={p.cycle ?? 0}
              onChange={(e) => change({ cycle: +e.target.value })}
            >
              <option value={0}>Free speed</option>
              {[0.25, 0.5, 1, 2, 4, 8, 16].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'beat' : 'beats'}
                </option>
              ))}
            </select>
          </label>
          <label>
            Shape
            <select
              aria-label="Example waveform"
              value={p.shape}
              onChange={(e) =>
                spec.shift ? slide(3, +e.target.value) : change({ shape: +e.target.value })
              }
            >
              {shapeNames.map((s, i) => (
                <option key={s} value={i}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={!!p.freeLfo}
              onChange={(e) => change({ free: e.target.checked })}
            />
            Keep phase between notes
          </label>
        </>
      )}
    </div>
  )
}
