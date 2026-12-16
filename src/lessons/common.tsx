import { PresetGuide } from './PresetGuide'
import { useLibrary } from '../instrument/factory'
import { useRef } from 'react'
import { pulseGrid } from '../lib/meter'
import { Drum, Hand, Play, Square } from 'lucide-react'
import { timeText, clamp, colorFor } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { playable, referencePart, type Listener } from './listen'
import type { Passage, LessonSource } from './types'
import { patchChoice, schoolPatch, positionText } from './passage'

export function TapTempo({ change }: { change: (n: number) => void }) {
  const taps = useRef<number[]>([])
  return (
    <button
      className="chip"
      type="button"
      onClick={() => {
        const now = performance.now()
        if (now - (taps.current.at(-1) ?? now) > 2000) taps.current = []
        taps.current.push(now)
        taps.current = taps.current.slice(-7)
        if (taps.current.length >= 2)
          change(clamp(Math.round((60000 * (taps.current.length - 1)) / (now - taps.current[0])), 35, 220))
      }}
    >
      <Hand />
      Tap tempo
    </button>
  )
}
export function AudioChoice({
  player,
  id,
  children,
  play,
}: {
  player: Listener
  id: string
  children: React.ReactNode
  play: () => void
}) {
  const on = player.playing === id
  return (
    <button type="button" className="chip audio-choice" aria-pressed={on} onClick={play}>
      {on ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
      {children}
      {on && <i style={{ width: player.fraction * 100 + '%' }} />}
    </button>
  )
}
export function Timeline({
  value,
  split,
  select,
  index,
  fraction,
  offset = 0,
}: {
  value: Passage
  split?: number
  select?: (index: number) => void
  index?: number
  fraction?: number
  offset?: number
}) {
  const { label } = useNoteNames()
  const { hits, beats, kind } = value
  const { bar, pulse } = pulseGrid(value.meter)
  const pitches = [...new Set(hits.map((n) => n.note))].sort((a, b) => b - a)
  const low = Math.min(...pitches),
    high = Math.max(...pitches)
  const top = (n: number) =>
    kind === 'drum' ? (pitches.indexOf(n) + 0.5) / pitches.length : (high - n + 1) / (high - low + 2)
  return (
    <div className="my-line" aria-label="Practice notes">
      <svg
        role="img"
        aria-label={hits.length + ' notes over ' + beats + ' beats'}
        viewBox="0 0 640 92"
        preserveAspectRatio="none"
      >
        {!!split && (
          <rect
            x={(640 * split) / beats}
            y="0"
            width={(640 * (beats - split)) / beats}
            height="92"
            rx="4"
            fill="#e1f0ff"
          />
        )}
        {Array.from({ length: Math.ceil(beats / pulse) }, (_, i) => i * pulse).map((i) => (
          <line
            key={i}
            x1={(640 * i) / beats}
            x2={(640 * i) / beats}
            y1="0"
            y2="92"
            stroke={i % bar ? '#e0e1dc' : '#c4c5bf'}
            strokeWidth={i % bar ? 1 : 2}
          />
        ))}
        {!!split && (
          <line
            x1={(640 * split) / beats}
            x2={(640 * split) / beats}
            y1="0"
            y2="92"
            stroke="#0a6cb7"
            strokeWidth="2"
            strokeDasharray="5 4"
          />
        )}
        {hits.map((n, i) => (
          <rect
            key={i}
            x={(640 * n.beat) / beats}
            y={top(n.note) * 72 + 5}
            width={Math.max(
              4,
              (640 * (kind === 'drum' ? Math.min(n.length, 0.125) : n.length)) / beats - 2,
            )}
            height="10"
            rx="3"
            fill={colorFor(n.note, kind)}
            stroke={index === i ? '#222' : '#0000'}
            strokeWidth={2}
            onClick={() => select?.(i)}
          />
        ))}
        {fraction !== undefined && (
          <line x1={640 * fraction} x2={640 * fraction} y1="0" y2="92" stroke="#ff542e" strokeWidth="2" />
        )}
      </svg>
      <div className="my-note-list">
        {hits.map((h, i) => {
          const name = label(h.note, kind, true)
          const words = (
            <>
              <small>{+(h.beat + 1 + offset).toFixed(2)}</small>
              {name}
            </>
          )
          return select ? (
            <button
              type="button"
              key={i}
              aria-label={'Note ' + (i + 1) + ', ' + name}
              aria-pressed={index === i}
              onClick={() => select(i)}
            >
              {words}
            </button>
          ) : (
            <span key={i}>{words}</span>
          )
        })}
      </div>
    </div>
  )
}
export function SoundOptions({
  value,
  player,
  change,
}: {
  value: Passage
  player: Listener
  change: (patch: number, factory?: Passage['factory']) => void
}) {
  const choices = patchChoice(value)
  const library = useLibrary((s) => s[value.kind])
  const selected =
    value.factory &&
    library.some((p) => p.name === value.factory?.name && p.engine === value.factory.engine)
  const alt = schoolPatch(value, value.alternate)
  return (
    <>
      <div className="my-sounds">
        <label>
          Practice sound
          <select
            aria-label="Practice sound"
            value={value.factory ? 'os:' + value.factory.name : value.patch}
            onChange={(e) => {
              player.stop()
              const v = e.target.value
              const stock = library.find((p) => 'os:' + p.name === v)
              if (stock) change(value.patch, { name: stock.name, engine: stock.engine })
              else change(+v)
            }}
          >
            {value.factory && !selected && (
              <option value={'os:' + value.factory.name} disabled>
                {value.factory.name} · unavailable
              </option>
            )}
            {choices.map((c) => (
              <option key={c.index} value={c.index}>
                {c.name} · {c.engine}
              </option>
            ))}
            {library.length > 0 && (
              <optgroup label="Original OP-1 · OS 246">
                {library.map((p) => (
                  <option key={p.name} value={'os:' + p.name}>
                    {p.engine} · {p.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <AudioChoice
          player={player}
          id="alt"
          play={() => player.play('alt', playable(value, value.alternate))}
        >
          Try {alt.name}
        </AudioChoice>
        <button
          type="button"
          className="chip"
          onClick={() => {
            player.stop()
            change(value.alternate)
          }}
        >
          Use {alt.name}
        </button>
      </div>
      <PresetGuide value={value} controls={{ change, player }} />
    </>
  )
}
export function Comparison({
  value,
  player,
  source,
  clip,
}: {
  value: Passage
  player: Listener
  source: LessonSource
  clip?: Blob
}) {
  const { noteName } = useNoteNames()
  const ref = source.reference
  return (
    <>
      <div className="row wrap">
        {clip && (
          <AudioChoice id="clip" player={player} play={() => player.play('clip', clip, source.region)}>
            Hear clip
          </AudioChoice>
        )}
        {ref && (
          <AudioChoice id="score" player={player} play={() => player.play('score', referencePart(ref))}>
            Hear score part
          </AudioChoice>
        )}
        <AudioChoice id="target" player={player} play={() => player.play('target', playable(value))}>
          Hear OP-1 study
        </AudioChoice>
        {clip && (
          <button
            type="button"
            className="chip"
            aria-pressed={player.pair}
            onClick={() =>
              player.pair ? player.stop() : player.compare(clip, playable(value), source.region)
            }
          >
            {player.pair ? (
              <>
                <Square /> Stop comparison
              </>
            ) : (
              <>
                <Play /> Hear both in order
              </>
            )}
          </button>
        )}
        <span className="small">
          {value.bpm} BPM · {timeText((value.beats * 60) / value.bpm)}
        </span>
      </div>
      {source.region && clip && (
        <p className="small">
          Comparing {source.region.from.toFixed(2)}–{source.region.to.toFixed(2)} s of your excerpt.{' '}
          <button type="button" className="mini-link" onClick={() => player.play('whole', clip)}>
            {player.playing === 'whole' ? 'Stop' : 'Hear full excerpt'}
          </button>
        </p>
      )}
      {player.problem && <p role="alert">{player.problem}</p>}
      {ref && (
        <p className="small">
          Score preview uses the file’s notes and tempo on {ref.drum ? 'a neutral kit' : 'a dry synth'}.
        </p>
      )}
      <p className="small">
        {value.kind === 'drum' && <Drum />} {positionText(value, noteName)}
      </p>
    </>
  )
}
