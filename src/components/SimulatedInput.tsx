import { useEffect, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import { engine } from '../audio/engine'
import { signalBuffer, simulatedInput, simulatedInputs } from '../audio/simulatedInput'

export function SimulatedOptions() {
  return (
    <optgroup label="Simulated audio · no mic">
      {simulatedInputs.map((s) => (
        <option key={s.id} value={s.id}>
          Simulated · {s.name}
        </option>
      ))}
    </optgroup>
  )
}

export function SimulatedPreview({ id, disabled = false }: { id: string; disabled?: boolean }) {
  const signal = simulatedInput(id)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!signal || !playing || disabled) {
      setPlaying(false)
      return
    }
    const sound = engine.playBuffer(signalBuffer(engine.start(), signal), { volume: 0.65 })
    const end = () => setPlaying(false)
    sound.source.addEventListener('ended', end)
    window.addEventListener('stop-players', end)
    return () => {
      window.removeEventListener('stop-players', end)
      sound.source.removeEventListener('ended', end)
      sound.stop()
    }
  }, [signal, disabled, playing])
  if (!signal) return null
  return (
    <div className="stack">
      <p className="small">{signal.detail} This loop runs locally without a microphone.</p>
      <div className="row">
        <button
          className="chip"
          disabled={disabled}
          onClick={() => {
            engine.start()
            setPlaying(!playing)
          }}
        >
          {playing ? (
            <>
              <Square />
              Stop preview
            </>
          ) : (
            <>
              <Volume2 />
              Hear test input
            </>
          )}
        </button>
      </div>
    </div>
  )
}
