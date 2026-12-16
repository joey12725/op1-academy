import { useLibrary } from '../instrument/factory'
import { patches } from '../instrument/patches'
import { LOW, drumMap } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { kitOrder, needsPoly, suggestedPreset, swapKeys } from './stock'
import { playable, type Listener } from './listen'
import type { Passage } from './types'

type SoundChange = (patch: number, factory?: Passage['factory']) => void
type Controls = { player: Listener; change: SoundChange }
export function PresetGuide({ value: t, controls }: { value: Passage; controls?: Controls }) {
  const { noteName } = useNoteNames()
  const chosen = suggestedPreset(t)
  const items = useLibrary((s) => s[t.kind])
  const local = items.find((p) => p.name === chosen.name && p.engine === chosen.engine)
  const isDrum = t.kind === 'drum'
  const roles = isDrum ? [...new Set(t.hits.map((h) => h.note - LOW))].sort((a, b) => a - b) : []
  const layout = t.factory?.keys ?? kitOrder
  const fallback = patches[t.kind][t.patch]
  const other = suggestedPreset({ ...t, patch: t.alternate, factory: undefined })
  return (
    <div className="preset-guide">
      <span className="micro">{t.factory ? 'Your original OP-1 preset' : 'Try on the original OP-1'}</span>
      <div className="between wrap">
        <strong>
          {chosen.engine} · {chosen.name}
        </strong>
        {controls && !t.factory && local && (
          <button type="button" className="chip" onClick={() => controls.change(t.patch, chosen)}>
            Use {chosen.name}
          </button>
        )}
      </div>
      <p className="small">
        Press {isDrum ? 'Drum' : 'Synth'}, then Shift + a spare sound slot (1–8). Use blue to find{' '}
        {chosen.engine.toLowerCase().replace('-', '')}, green for {chosen.name}. Play a key.{' '}
        {needsPoly(t) ? 'Use Poly for overlapping notes. ' : ''}
        {!t.factory && other.name !== chosen.name && (
          <>
            Compare it with {other.engine} · {other.name}.
          </>
        )}
      </p>
      {!local && (t.factory || controls) && (
        <p className="small">
          {t.factory ? 'This browser is using ' + fallback.name + ' as a substitute. ' : ''}Load OS 246
          under Settings → Practice → Original OP-1 sounds to hear the imported version here.
        </p>
      )}
      {isDrum && !t.factory && (
        <p className="small">
          Kits vary. Find the low and sharp hits by ear, then match them in Connect OP-1.
        </p>
      )}
      {t.factory && isDrum && (
        <details className="my-details">
          <summary>
            {controls ? 'Choose sounds for this beat' : 'Keys in this kit'} · {roles.length}
          </summary>
          <p className="small">
            The lights show Academy’s drum roles.{' '}
            {controls && local
              ? 'Choose the original key that sounds best for each role. Picking an occupied key swaps the sounds. '
              : ''}
            To use this layout on the real instrument, teach these keys in Connect OP-1.
          </p>
          {roles.map((i) => (
            <div className="row wrap kit-swap" key={i}>
              <b>{drumMap[i]}</b>
              {controls && local ? (
                <>
                  <select
                    aria-label={'Original key for ' + drumMap[i]}
                    value={layout[i]}
                    onChange={(e) =>
                      controls.change(t.patch, { ...t.factory!, keys: swapKeys(t, i, +e.target.value) })
                    }
                  >
                    {kitOrder.map((key) => (
                      <option key={key} value={key}>
                        {noteName(LOW + key)} · key {key + 1}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={controls.player.playing === 'hit' + i}
                    onClick={() =>
                      controls.player.play(
                        'hit' + i,
                        playable({
                          ...t,
                          bpm: 80,
                          beats: 1.5,
                          hits: [{ note: LOW + i, beat: 0, length: 1 }],
                        }),
                      )
                    }
                  >
                    Hear {drumMap[i].toLowerCase()}
                  </button>
                </>
              ) : (
                <span>
                  {noteName(LOW + layout[i])} · key {layout[i] + 1}
                </span>
              )}
            </div>
          ))}
        </details>
      )}
    </div>
  )
}
