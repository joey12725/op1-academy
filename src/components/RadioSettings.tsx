import { radioFormats } from '../audio/worldRadio'
import { useEffect, useId, useRef, useState } from 'react'
import { ArrowRight, Earth, MapPin, Radio, Search } from 'lucide-react'
import { api } from '../lib/api'
import { machine } from '../instrument/machine'
import { dialSchema } from '../audio/radioDial.mjs'
import { receptionAt } from '../audio/radio'
import {
  radioBand,
  selectRadio,
  stationPosition,
  useRadio,
  type RadioDial,
  type RadioPlace,
} from '../lib/radio'
import { notify } from '../lib/ui'
import './radio.css'

const cities: RadioPlace[] = [
  {
    name: 'Tokyo',
    region: 'Tokyo',
    code: 'JP',
    country: 'Japan',
    latitude: 35.6895,
    longitude: 139.6917,
    countryWide: false,
  },
  {
    name: 'Nairobi',
    region: 'Nairobi County',
    code: 'KE',
    country: 'Kenya',
    latitude: -1.2864,
    longitude: 36.8172,
    countryWide: false,
  },
  {
    name: 'São Paulo',
    region: 'São Paulo',
    code: 'BR',
    country: 'Brazil',
    latitude: -23.55,
    longitude: -46.63,
    countryWide: false,
  },
  {
    name: 'Chicago',
    region: 'Illinois',
    code: 'US',
    country: 'United States',
    latitude: 41.85,
    longitude: -87.65,
    countryWide: false,
  },
]
function placeName(p: RadioPlace) {
  return p.countryWide
    ? p.country + ' · All regions'
    : [...new Set([p.name, p.region, p.country].filter(Boolean))].join(', ')
}

export function setDial(dial: RadioDial | undefined, bank = 0, enabled = !!dial, position?: number) {
  machine.settings.input[1] = position ?? (dial && enabled ? radioBand(dial, bank).stations[0].index : 29)
  if (!selectRadio(dial, bank, enabled)) notify('The dial changed for this visit. Browser storage is full.')
  machine.changed()
}

export function RadioSettings({ done }: { done?: () => void }) {
  const { dial, bank, band } = useRadio()
  const searchId = useId()
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<RadioPlace[]>([])
  const [busy, setBusy] = useState('')
  const [issue, setIssue] = useState('')
  const active = useRef<AbortController | undefined>(undefined)
  function cancel() {
    active.current?.abort()
    active.current = undefined
    setBusy('')
  }
  useEffect(() => () => active.current?.abort(), [])
  async function request(description: string, task: (signal: AbortSignal) => Promise<void>) {
    cancel()
    const c = new AbortController()
    active.current = c
    setBusy(description)
    setIssue('')
    try {
      await task(c.signal)
    } catch (e) {
      if (!c.signal.aborted)
        setIssue(
          e instanceof Error && !(e instanceof TypeError)
            ? e.message
            : 'Can’t reach the radio service. Check the connection or use Practice radio.',
        )
    } finally {
      if (active.current === c) {
        active.current = undefined
        setBusy('')
      }
    }
  }
  function choose(next: RadioDial | undefined, enabled: boolean, keepStation?: string) {
    cancel()
    const found = next && keepStation ? stationPosition(next, keepStation) : undefined
    setDial(next, found?.bank ?? (next === dial ? bank : 0), enabled, found?.index)
    setPlaces([])
    setQuery('')
    setIssue('')
    done?.()
  }
  function search() {
    const q = query.trim()
    if (q.length < 2) return
    setPlaces([])
    void request('Looking for ' + q + '…', async (signal) => {
      const results = await api<{ places: RadioPlace[] }>('radio-places', { query: q }, signal)
      if (signal.aborted) return
      setPlaces(results.places)
      if (!results.places.length) setIssue('No place found. Try a nearby city or just the country.')
    })
  }
  function load(place: RadioPlace, refresh = false) {
    void request('Finding stations in ' + place.name + '…', async (signal) => {
      const formats = await radioFormats()
      if (!formats.mp3 && !formats.aac && !formats.ogg) {
        setIssue(
          'This browser needs an audio decoder for live radio. Use Practice radio, or try another browser.',
        )
        return
      }
      const payload = { place, refresh, ...formats }
      const result = await api('radio-dial', payload, signal)
      if (signal.aborted) return
      const current = useRadio.getState().band
      const keep =
        refresh && current ? receptionAt(machine.settings.input[1], current).nearest.id : undefined
      choose(dialSchema.parse(result), !refresh || !!current, keep)
    })
  }
  return (
    <div className="stack radio-settings">
      {!done && (
        <div>
          <h3>FM radio</h3>
          <p className="small">
            Choose what you hear when you tune the virtual OP-1. Use the radio as an input in Jam → Sample
            or Jam → Tape.
          </p>
        </div>
      )}
      <div className="radio-location" aria-live="polite">
        {band ? <Earth /> : <Radio />}
        <div>
          <strong>{band ? placeName(band.place) : 'Practice radio'}</strong>
          <span className="micro">
            {band && dial
              ? dial.stations.length +
                ' station' +
                (dial.stations.length === 1 ? '' : 's') +
                ' · World radio'
              : 'Five original loops · Works offline'}
          </span>
        </div>
        {dial && (
          <button type="button" className="chip" onClick={() => choose(dial, !band)}>
            {band ? 'Use Practice radio' : 'Use ' + dial.place.name}
          </button>
        )}
      </div>
      {band && dial && !dial.place.countryWide && dial.stations[0].area !== 'local' && (
        <p className="micro">
          No local stations found for {band.place.name}. Showing{' '}
          {dial.stations[0].area === 'country'
            ? 'stations from across ' + band.place.country
            : 'the closest available listings'}
          .
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          search()
        }}
        className="stack"
      >
        <div className="field">
          <label htmlFor={searchId}>World radio · City or country</label>
          <span className="row">
            <input
              id={searchId}
              type="search"
              autoComplete="off"
              placeholder="Try Paris, France"
              value={query}
              maxLength={100}
              onChange={(e) => {
                cancel()
                setQuery(e.target.value)
                setPlaces([])
                setIssue('')
              }}
            />
            <button type="submit" className="btn small ink" disabled={query.trim().length < 2 || !!busy}>
              <Search />
              Search
            </button>
          </span>
        </div>
        {!places.length && !busy && (
          <div className="row wrap">
            {cities.map((p) => (
              <button type="button" className="chip" key={p.code} onClick={() => load(p)}>
                <MapPin />
                {p.name}
              </button>
            ))}
          </div>
        )}
        {busy && (
          <div className="between wrap small" role="status">
            <span>{busy}</span>
            <button type="button" className="text-link" onClick={cancel}>
              Cancel
            </button>
          </div>
        )}
        {issue && (
          <p role="alert" className="small">
            {issue}
          </p>
        )}
        {!busy && !!places.length && (
          <div className="radio-places" aria-label="Matching places">
            {places.map((p) => (
              <button type="button" key={placeName(p)} onClick={() => load(p)}>
                <MapPin />
                <span>{placeName(p)}</span>
                <ArrowRight />
              </button>
            ))}
          </div>
        )}
      </form>
      {dial && (
        <div className="row wrap">
          <button
            className="text-link"
            type="button"
            disabled={!!busy}
            onClick={() => load(dial.place, true)}
          >
            Refresh stations
          </button>
          <button className="text-link" type="button" onClick={() => choose(undefined, false)}>
            Forget location
          </button>
        </div>
      )}
      <p className="micro">
        The dial uses virtual frequencies. Where local coverage is thin, you’ll also see nearby or national
        stations. Your selection stays in this browser. Place searches go to{' '}
        <a href="https://open-meteo.com/en/docs/geocoding-api" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>{' '}
        (
        <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">
          GeoNames
        </a>
        ).{' '}
        <a href="https://www.radio-browser.info/" target="_blank" rel="noreferrer">
          Radio Browser
        </a>{' '}
        lists stations by area and counts plays. Listening connects to the broadcaster. No GPS or mic
        needed.
      </p>
    </div>
  )
}

export function ChooseRadio({ disabled = false }: { disabled?: boolean }) {
  const band = useRadio((s) => s.band)
  const [edit, setEdit] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-expanded={edit}
        disabled={disabled}
        className="text-link"
        onClick={() => setEdit(!edit)}
      >
        <Earth />
        {edit
          ? 'Close radio settings'
          : band
            ? band.place.name + ' · Change location'
            : 'World radio · Choose a location'}
      </button>
      {edit && !disabled && <RadioSettings done={() => setEdit(false)} />}
    </>
  )
}
