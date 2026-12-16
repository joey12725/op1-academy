import { type Movie, type ScreenSpec } from '../instrument/movie'
import { rateNames, masks, triggerNames, speedNames, rotationSpeed } from '../instrument/sequencers'
import { screenGroups, encoderColors } from '../instrument/displayProtocol.mjs'
import { NotePad, RangeSelect } from './StepEditor'
import { useNoteNames } from '../instrument/noteNames'

type Options = { spec: ScreenSpec; scene: Movie; choose: (v: ScreenSpec) => void }

function Options({
  name,
  value,
  items,
  set,
}: {
  name: string
  value: number
  items: string[]
  set: (n: number) => void
}) {
  return (
    <label>
      {name}
      <select aria-label={name} value={value} onChange={(e) => set(+e.target.value)}>
        {items.map((v, i) => (
          <option key={v} value={i}>
            {v}
          </option>
        ))}
      </select>
    </label>
  )
}

export function SequenceOptions({ spec, scene, choose }: Options) {
  const { label } = useNoteNames()
  const screen = spec.screen
  if (spec.recipe) return null
  const set = (values: Partial<ScreenSpec>) => choose({ ...spec, ...values })
  const seq = screenGroups.Sequencers.includes(screen)
  const tape = screenGroups.Recording.includes(screen)
  const mix = screenGroups.Mixer.includes(screen)
  if (!seq && !tape && !mix) return null
  const m = (scene.run ?? scene).sample(0).state
  const s = m.seq
  const phases = spec.phases ?? [12, 10, 10]
  const register = m.octave ?? 0
  const notes = (
    spec.hits?.length
      ? [...new Set(spec.hits.map((hit) => hit.note))].slice(0, screen === 'Arpeggio' ? 8 : 7)
      : [60, 64, 67]
  ).map((n) => n + 12 * register)
  const tombola = screen === 'Tombola'
  const physics = spec.values ?? s.physics
  const dial = encoderColors.indexOf(spec.turn ?? '')
  const arp = screen === 'Arpeggio'
  const endless = screen === 'Endless'
  const track = screen === 'Levels' || screen === 'Pan'
  const changePhase = (i: number, n: number) => {
    const next: [number, number, number] = [...phases]
    next[i] = n
    set({ phases: next })
  }
  return (
    <details className="example-options">
      <summary>{seq ? 'Timing and keys' : 'Playback settings'}</summary>
      <div className="row wrap">
        {!tombola && (
          <RangeSelect
            name="Tempo"
            value={spec.bpm ?? 88}
            low={35}
            high={260}
            suffix=" BPM"
            change={(bpm) => set({ bpm })}
          />
        )}
        {((tape && screen !== 'Album') || track) && (
          <RangeSelect
            name="Track"
            high={4}
            value={track && spec.turn ? encoderColors.indexOf(spec.turn) + 1 : (spec.track ?? 2)}
            change={(n) => set({ track: n, turn: track ? encoderColors[n - 1] : undefined })}
          />
        )}
        {screen === 'Album' && (
          <Options name="Side" value={spec.side ?? 0} set={(side) => set({ side })} items={['A', 'B']} />
        )}
        {screen === 'Master effect' && (
          <label>
            Effect
            <select
              value={spec.effect ?? 'Punch'}
              onChange={(e) =>
                set({ effect: e.target.value, turn: undefined, values: undefined, from: undefined })
              }
            >
              {screenGroups.Effects.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        )}
        {screen === 'Master effect' && (
          <label>
            <input
              type="checkbox"
              checked={!!spec.bypass}
              onChange={(e) => set({ bypass: e.target.checked })}
            />
            Tap T3 on bar 2
          </label>
        )}
        {screen === 'Finger' && (
          <Options
            name="Play"
            items={['Both keys', 'Key 1 alone', 'Key 2 alone']}
            value={spec.solo ?? 0}
            set={(n) => set({ solo: n || undefined })}
          />
        )}
        {(arp || endless) && (
          <>
            <Options name="Division" items={rateNames} value={s.rate} set={(rate) => set({ rate })} />
            <Options
              name="Rhythm"
              items={masks}
              value={s.pattern}
              set={(rhythm) => set({ rhythm, rotation: 0 })}
            />
          </>
        )}
        {endless && masks[s.pattern].length > 1 && (
          <RangeSelect
            name="Rotate"
            low={0}
            high={masks[s.pattern].length - 1}
            value={s.rotation % masks[s.pattern].length}
            change={(rotation) => set({ rotation })}
          />
        )}
        {arp && (
          <>
            <Options
              name="Trigger"
              items={triggerNames}
              value={s.arpTrig}
              set={(trigger) => set({ trigger })}
            />
            <RangeSelect
              name="Type"
              low={0}
              high={3}
              value={s.arpType}
              change={(arpType) => set({ arpType })}
            />
            <RangeSelect name="Length" high={64} value={s.gate} change={(gate) => set({ gate })} />
            <RangeSelect
              name="Swing"
              low={50}
              high={75}
              suffix="%"
              value={s.swing}
              change={(swing) => set({ swing })}
            />
            <Options
              name="Gaps"
              items={['Pause', 'Skip']}
              value={Number(s.skip)}
              set={(n) => set({ skip: !!n })}
            />
          </>
        )}
        {screen === 'Sketch' && (
          <>
            <Options name="Speed" items={speedNames} value={s.rate} set={(rate) => set({ rate })} />
            <button className="chip" aria-pressed={s.grid} onClick={() => set({ grid: !s.grid })}>
              Grid
            </button>
          </>
        )}
        {(screen === 'Pattern' || endless) && (
          <button className="chip" aria-pressed={s.hold} onClick={() => set({ hold: !s.hold })}>
            Hold
          </button>
        )}
      </div>
      {screen === 'Finger' && !spec.solo && (
        <>
          <p className="setting-hint">How many steps does each gesture last? Four steps make one beat.</p>
          <div className="row wrap">
            {['First key', 'Both down', s.direction === 1 ? 'Second alone' : 'First again'].map(
              (name, i) => (
                <RangeSelect
                  key={i}
                  name={name}
                  high={64}
                  value={phases[i]}
                  change={(n) => changePhase(i, n)}
                />
              ),
            )}
            <button className="chip" onClick={() => set({ phases: [16, 4, 12] })}>
              One beat on bar 2
            </button>
          </div>
        </>
      )}
      {arp && (
        <p className="setting-hint">
          {s.arpTrig === 4
            ? 'Trig keeps the first key on the beat. No notes are added.'
            : s.arpTrig === 0
              ? 'None uses your notes alone. Try Once to add to the last key you pressed.'
              : 'Type ' +
                s.arpType +
                ' adds ' +
                [
                  'an octave up',
                  'an octave up and down',
                  '7, 9 and −5 semitones',
                  '2, 4, 5, 7 and 9 semitones',
                ][s.arpType] +
                '.'}
        </p>
      )}
      {tombola && (
        <>
          <div className="display-sliders">
            {['Rotation', 'Gravity', 'Open', 'Bounce'].map((name, i) => (
              <label key={name} data-dial={i}>
                <span>{name}</span>
                <input
                  type="range"
                  aria-label={name}
                  value={physics[i]}
                  min={0}
                  max={100}
                  onChange={(e) => {
                    const values: [number, number, number, number] = [...physics]
                    values[i] = +e.target.value
                    set({ values })
                  }}
                />
                <output>{i === 0 ? rotationSpeed(physics[0]) : physics[i]}</output>
              </label>
            ))}
          </div>
          <div className="row wrap">
            <Options
              name="After the notes"
              value={dial + 1}
              items={['Keep still', 'Turn blue', 'Turn green', 'Turn white', 'Turn orange']}
              set={(n) =>
                set({ values: [...physics], turn: n ? encoderColors[n - 1] : undefined, from: undefined })
              }
            />
            {dial >= 0 && (
              <label>
                From{' '}
                <input
                  type="range"
                  aria-label="Starting setting"
                  min={0}
                  max={100}
                  value={s.physics[dial]}
                  onChange={(e) => set({ from: Number(e.target.value) })}
                />
                <output>{dial === 0 ? rotationSpeed(s.physics[dial]) : s.physics[dial]}</output>
              </label>
            )}
            <button
              className="chip"
              onClick={() =>
                set({ turn: 'white', from: 0, values: [physics[0], physics[1], 100, physics[3]] })
              }
            >
              Open the tumbler
            </button>
          </div>
        </>
      )}
      {(arp || tombola) && (
        <>
          <p className="setting-hint">
            {arp ? 'Press in order and hold' : 'Drop in order'} ·{' '}
            {notes.map((n) => label(n, m.kind, true)).join(' · ')}
          </p>
          <NotePad
            kind={m.kind}
            register={register}
            notes={notes}
            disabled={notes.length >= (arp ? 8 : 7)}
            toggle={(n) => {
              const next = notes.includes(n) ? notes.filter((key) => key !== n) : [...notes, n]
              if (next.length)
                set({ hits: next.map((note, i) => ({ step: i + 1, note: note - register * 12 })) })
            }}
          />
        </>
      )}
    </details>
  )
}
