import { ChevronLeft, ChevronRight, RefreshCw, Square, Volume2 } from 'lucide-react'
import { memo } from 'react'
import { radioFrequency, reception, receptionAt } from '../audio/radio'
import { bandSize } from '../audio/radioDial.mjs'
import { radioBand, stationPosition, useRadio, type RadioDial } from '../lib/radio'
import { useMachine } from '../instrument/machine'
import { ChooseRadio, setDial } from './RadioSettings'

// Tape updates the playhead many times per second. Keep the directory
// stable while recording or dragging green, even with six full dials.
const Stations = memo(function Stations({ dial }: { dial: RadioDial }) {
  return Array.from({ length: Math.ceil(dial.stations.length / bandSize) }, (_, group) => (
    <optgroup key={group} label={'Dial ' + (group + 1)}>
      {radioBand(dial, group).stations.map((s) => (
        <option key={s.id} value={s.id}>
          {radioFrequency(s.index) + ' · ' + s.name}
        </option>
      ))}
    </optgroup>
  ))
})

export function RadioTuner({
  tape = false,
  listening,
  locked,
  toggle,
}: {
  tape?: boolean
  listening: boolean
  locked: boolean
  toggle?: () => void
}) {
  const m = useMachine()
  const frequency = m.settings.input[1]
  const { dial, band, state, retry, bank } = useRadio()
  const station = band && receptionAt(frequency, band).nearest
  const name = station?.name ?? reception(frequency).name
  const status = listening && state?.id === station?.id ? state : undefined
  const change = (n: number) => {
    m.settings.input[1] = n
    m.changed()
  }
  const showDials = () => {
    if (tape) m.tap('tape')
    m.openInputPage()
  }
  return (
    <div className="radio-tuner stack">
      <ChooseRadio disabled={locked} />
      <div className={band ? 'radio-face' : 'stack'}>
        <div className="between wrap">
          <span className="mono">
            {radioFrequency(frequency)} MHz{station ? ' · virtual' : ' · ' + name}
          </span>
          {station && (
            <span role="status" className={'radio-signal ' + (status?.phase ?? '')}>
              {status?.phase === 'live'
                ? 'Live'
                : status?.phase === 'connecting'
                  ? 'Tuning…'
                  : status?.phase === 'failed'
                    ? 'No signal'
                    : 'Ready to tune'}
            </span>
          )}
        </div>
        {station && band && dial && (
          <>
            <strong>{name}</strong>
            <span className="radio-tags">
              {[
                station.area === 'country'
                  ? 'Country listing'
                  : station.area === 'region'
                    ? 'Regional'
                    : station.area === 'nearby'
                      ? 'Nearby'
                      : 'Local listing',
                station.region || band.place.country,
                station.tags,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </>
        )}
        <div className="radio-range">
          {band && (
            <div aria-hidden="true" className="radio-ticks">
              {band.stations.map((s) => (
                <i
                  key={s.id}
                  className={s.id === station?.id ? 'on' : ''}
                  style={{ left: s.index + '%' }}
                />
              ))}
            </div>
          )}
          <input
            aria-label={tape ? 'Tape radio tuning' : band ? 'World radio tuning' : 'Practice radio tuning'}
            aria-valuetext={radioFrequency(frequency) + ' megahertz · ' + name}
            type="range"
            min="0"
            max="99"
            value={frequency}
            onChange={(e) => change(+e.target.value)}
          />
        </div>
      </div>
      {status?.issue && (
        <div className="row wrap small" role="alert">
          {status.issue}
          <button className="chip" onClick={retry}>
            <RefreshCw />
            Retry station
          </button>
        </div>
      )}
      <div className="row wrap">
        {toggle && (
          <button
            className={band && !listening ? 'btn small ink' : 'chip'}
            disabled={locked}
            onClick={toggle}
          >
            {listening ? (
              <>
                <Square />
                Stop radio
              </>
            ) : (
              <>
                <Volume2 />
                Tune in
              </>
            )}
          </button>
        )}
        {band && (
          <button className="chip" aria-label="Seek previous" onClick={() => m.seek(-1)}>
            <ChevronLeft />
          </button>
        )}
        <button className="chip" onClick={() => m.seek()}>
          Seek next{band && <ChevronRight />}
        </button>
        {(tape || m.page !== 'input') && (
          <button className="chip" onClick={showDials}>
            Show input dials
          </button>
        )}
      </div>
      {dial && band && station && (
        <label className="field radio-list">
          <span>
            {band.place.name} · {dial.stations.length} {dial.stations.length === 1 ? 'station' : 'stations'}
            {dial.stations.length > bandSize &&
              ' · Dial ' + (bank + 1) + ' of ' + Math.ceil(dial.stations.length / bandSize)}
          </span>
          <select
            aria-label="Choose station"
            value={station.id}
            onChange={(e) => {
              const next = stationPosition(dial, e.target.value)
              if (!next) return
              if (next.bank === bank) change(next.index)
              else setDial(dial, next.bank, true, next.index)
            }}
          >
            <Stations dial={dial} />
          </select>
        </label>
      )}
      <p className="micro">
        {band
          ? 'Sweep with green or press it to seek across dials. Wait for Live before recording. '
          : 'Five original loops simulate FM reception locally. Turn green to tune. Press it to seek. '}
        {tape
          ? 'Tap Overdub on an empty track. Stop after one bar.'
          : 'Sample a short sound near the edge of a station.'}
      </p>
    </div>
  )
}
