import { Drum, Headphones, ListMusic, Music2, Play, SlidersHorizontal, Square, Volume2 } from 'lucide-react'
import { type Companion, type Passage } from './types'
import { bandNames, bandVoice, songBand, type BandSettings } from './band'
import { playable, type Listener } from './listen'

const modes = [
  ['everyone', 'Everyone'],
  ['solo', 'Just my part'],
  ['without', 'Without me'],
] as const
export function HearBand({
  target,
  parts,
  player,
  warm,
}: {
  target: Passage
  parts: Companion[]
  player: Listener
  warm?: boolean
}) {
  const here = player.playing === 'mix'
  if (!parts.length) return null
  return (
    <div className={'listen-band' + (warm ? ' lesson-band' : '')}>
      <div className="row wrap">
        <span className="band-title">
          <Headphones /> {warm ? 'Find your part' : 'Hear these bars'}
        </span>
        <div className="band-modes" role="group" aria-label="Listen to song parts">
          {modes.map(([mode, name]) => (
            <button
              key={mode}
              type="button"
              aria-pressed={here && player.mixMode === mode}
              onClick={() => {
                player.setMix(mode)
                if (!here) player.play('mix', playable(target, target.patch, songBand(target, parts)))
              }}
            >
              {!here && mode === 'everyone' && <Play />}
              {name}
            </button>
          ))}
          {here && (
            <button type="button" aria-label="Stop song preview" onClick={player.stop}>
              <Square />
            </button>
          )}
        </div>
      </div>
      <p className="small">
        {here
          ? player.mixMode === 'without'
            ? 'Hum or tap what you would put back. Switch to Everyone to check.'
            : 'Switch parts while it plays. Which sound disappears in “Without me”?'
          : 'Your part with ' + bandNames(parts) + '. Listen, then try “Without me”.'}
      </p>
    </div>
  )
}

export function ChooseBand({
  target,
  parts,
  available,
  suggested,
  change,
  player,
  dense,
}: {
  target: Passage
  parts: Companion[]
  available: Companion[]
  suggested: Companion[]
  change: (parts: number[] | undefined) => void
  player: Listener
  dense: number
}) {
  if (!available.length && !dense) return null
  return (
    <div className="song-options">
      <HearBand target={target} parts={parts} player={player} />
      <details>
        <summary className="band-title">
          <ListMusic /> Choose other parts <small>{parts.length} of 3</small>
        </summary>
        <p className="small">
          Save just these bars with the lesson. The other parts stay in this browser and your backups. Only
          your part goes to Astra.
        </p>
        <div className="band-checklist">
          {available.map((p) => {
            const checked = parts.some((q) => p.part === q.part)
            const id = 'test-' + p.part
            const solo = player.playing === id
            return (
              <div key={p.part} className="band-choice">
                <label className="my-check">
                  <input
                    type="checkbox"
                    disabled={!checked && parts.length >= 3}
                    checked={checked}
                    onChange={() => {
                      player.stop()
                      change(
                        (checked ? parts.filter((q) => q.part !== p.part) : [...parts, p]).map(
                          (x) => x.part,
                        ),
                      )
                    }}
                  />
                  <span>
                    <b>{p.role}</b> · {p.name}{' '}
                    <small>
                      #{p.part + 1} · {p.hits.length} {p.hits.length === 1 ? 'note' : 'notes'}
                    </small>
                  </span>
                </label>
                <button
                  type="button"
                  aria-label={(solo ? 'Stop ' : 'Hear ') + p.name + ' part ' + (p.part + 1)}
                  className="chip"
                  onClick={() => {
                    const { patch, hits } = bandVoice(p, target)
                    const unit = 60 / target.bpm
                    player.play(id, {
                      patch,
                      drum: p.role === 'Drums',
                      seconds: unit * target.beats,
                      notes: hits.map((h) => ({
                        note: h.note,
                        at: h.beat * unit,
                        gate: h.length * unit,
                        level: h.velocity,
                      })),
                    })
                  }}
                >
                  {solo ? <Square /> : <Volume2 />}
                  {solo ? 'Stop' : 'Solo'}
                </button>
              </div>
            )
          })}
        </div>
        {dense > 0 && (
          <p className="small">Some parts have over 192 notes. Choose fewer bars to hear them.</p>
        )}
        <div className="row wrap">
          {!!suggested.length && (
            <button
              className="mini-link"
              type="button"
              onClick={() => {
                player.stop()
                change(undefined)
              }}
            >
              Suggested parts
            </button>
          )}
          {!!parts.length && (
            <button
              className="mini-link"
              type="button"
              onClick={() => {
                player.stop()
                change([])
              }}
            >
              My part alone
            </button>
          )}
        </div>
      </details>
    </div>
  )
}

export type PracticeMix = Pick<BandSettings, 'level' | 'parts'> & { muted?: boolean }
export function PlayBand({
  parts,
  settings,
  set,
  disabled,
}: {
  parts: Companion[]
  settings: PracticeMix
  set: (s: PracticeMix) => void
  disabled: boolean
}) {
  const on = !settings.muted && !!settings.parts.length
  return (
    <div className="band-practice">
      <div className="row wrap">
        <button
          className="chip"
          type="button"
          disabled={disabled}
          aria-pressed={on}
          onClick={() =>
            set({
              ...settings,
              muted: on,
              parts: settings.parts.length ? settings.parts : parts.map((p) => p.part),
            })
          }
        >
          <Volume2 />
          {on ? 'Song tracks on' : 'Song tracks off'}
        </button>
        <span className="small">{on ? 'You play the missing part.' : 'Just your keys and the click.'}</span>
      </div>
      <details>
        <summary className="band-title">
          <SlidersHorizontal /> Band level & parts
        </summary>
        <div className="row wrap">
          {parts.map((p) => {
            const checked = settings.parts.includes(p.part)
            return (
              <button
                className="chip"
                key={p.part}
                aria-pressed={checked}
                disabled={disabled}
                onClick={() =>
                  set({
                    ...settings,
                    muted: false,
                    parts: checked
                      ? settings.parts.filter((i) => i !== p.part)
                      : [...settings.parts, p.part],
                  })
                }
              >
                {p.role === 'Drums' ? <Drum /> : <Music2 />}
                {p.name}
              </button>
            )
          })}
          <label className="small row">
            Band level{' '}
            <input
              aria-label="Band level"
              type="range"
              min="5"
              max="100"
              step="1"
              disabled={disabled}
              value={Math.round(settings.level * 100)}
              onChange={(e) => set({ ...settings, level: Number(e.target.value) / 100 })}
            />{' '}
            {Math.round(settings.level * 100)}%
          </label>
        </div>
        <p className="small">
          Other tracks play through the browser. Headphones keep them out of a microphone take.
        </p>
      </details>
    </div>
  )
}
