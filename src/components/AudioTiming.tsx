import { useEffect, useState } from 'react'
import { analyze } from '../audio/signal'
import { decode } from '../audio/files'
import type { Take } from '../audio/record'
import { engine } from '../audio/engine'
import { clamp } from '../lib/music'
import { estimatePulse, pulseAdvice, type PulseTiming } from '../lib/audioTiming'

export function AudioTiming({ take }: { take: Take }) {
  const [result, update] = useState<PulseTiming | string>('Finding attacks in your recording…')
  const guide = take.meta.practice
  useEffect(() => {
    if (!guide) return
    let active = true
    void decode(engine.start(), take.audio)
      .then(({ mono, rate }) => {
        if (!active) return
        const { onsetMs, peakDb } = analyze(mono, rate)
        if (peakDb < -63) {
          update('This recording is very quiet. Check the selected input and record another pass.')
          return
        }
        const pulse = estimatePulse(guide, onsetMs)
        update(
          pulse ??
            'I couldn’t isolate a clear pulse. Try single, short sounds with headphones, or use MIDI for key timing.',
        )
      })
      .catch(() => {
        if (active) update('The recording could not be analyzed here. Try MIDI timing.')
      })
    return () => {
      active = false
    }
  }, [guide, take.audio])
  if (!guide) return null
  return (
    <section className="audio-estimate stack">
      <h4>Audio timing estimate</h4>
      {typeof result === 'string' ? (
        <p className="small">{result}</p>
      ) : (
        <>
          <p className="small">{pulseAdvice(result)}</p>
          <div className="onset-trace" aria-label="Changes in timing from the first hit to the last">
            {result.deviation.map((n, i) => (
              <div key={i}>
                {n === null ? null : (
                  <i
                    style={{ bottom: clamp(50 - n / 3, 5, 95) + '%' }}
                    title={'Attack ' + (i + 1) + ' · ' + n + ' ms from your usual timing'}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="micro">
            Typical variation {result.spread} ms across {result.count} likely attacks. Relative to your own
            timing. The click, room noise and slow sounds can affect this estimate.
          </div>
        </>
      )}
    </section>
  )
}
