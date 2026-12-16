import { useEffect, useRef, useState } from 'react'
import { Download, Play, Scissors, Square } from 'lucide-react'
import type { Take } from '../audio/record'
import { engine } from '../audio/engine'
import { decode, wave } from '../audio/files'
import { reviewLimit, type ReviewRange } from '../audio/signal'
import { download } from '../lib/storage'
import { stopSpeech } from '../lib/teacher'
import { clamp } from '../lib/music'
import { transport } from '../lib/transport'
import { Waveform } from './Waveform'

export function Excerpt({
  take,
  range,
  change,
}: {
  take: Take
  range?: ReviewRange
  change: (v?: ReviewRange) => void
}) {
  return <ClipEditor audio={take.audio} seconds={take.meta.seconds} range={range} change={change} />
}

export type DecodedClip = { mono: Float32Array; rate: number }
export function ClipEditor({
  audio,
  data,
  seconds,
  range,
  change,
  limit = reviewLimit,
}: {
  audio?: Blob
  data?: DecodedClip
  seconds: number
  range?: ReviewRange
  change: (v?: ReviewRange) => void
  limit?: number
}) {
  const needed = seconds > limit
  const [file, loaded] = useState<DecodedClip | undefined>(data)
  const [head, setHead] = useState<number>()
  const [error, fail] = useState('')
  const playing = useRef<AudioBufferSourceNode | undefined>(undefined)
  const timer = useRef<number | undefined>(undefined)
  const stop = () => {
    clearInterval(timer.current)
    playing.current?.stop()
    playing.current = undefined
    setHead(undefined)
  }
  useEffect(() => {
    if (!range) return
    let keep = true
    if (data) loaded(data)
    else if (audio)
      void decode(engine.start(), audio)
        .then((data) => {
          if (keep) loaded(data)
        })
        .catch(() => {
          if (keep) fail('Could not read the local recording.')
        })
    return () => {
      keep = false
      stop()
    }
  }, [audio, data, !!range])
  useEffect(() => {
    window.addEventListener('stop-players', stop)
    return () => window.removeEventListener('stop-players', stop)
  }, [])
  if (!range)
    return seconds > 0.3 ? (
      <button className="text-link" onClick={() => change({ start: 0, end: Math.min(limit, seconds) })}>
        <Scissors />
        Choose an excerpt
      </button>
    ) : null
  const { start, end } = range
  const adjust = (a: number, b: number, last: 'start' | 'end') => {
    stop()
    a = clamp(a, 0, seconds - 0.1)
    b = clamp(b, 0.1, seconds)
    if (last === 'start') b = clamp(b, a + 0.1, Math.min(seconds, a + limit))
    else a = clamp(a, Math.max(0, b - limit), b - 0.1)
    if (last === 'end' && b <= start) a = Math.max(0, b - limit)
    if (last === 'start' && a >= end) b = Math.min(seconds, a + limit)
    change({ start: a, end: b })
  }
  const snippet = () => file?.mono.subarray(Math.ceil(file.rate * start), Math.floor(file.rate * end))
  const play = () => {
    const data = snippet()
    if (!file || !data?.length) {
      fail('The selected part is empty. Move the start earlier.')
      return
    }
    window.dispatchEvent(new Event('stop-players'))
    stopSpeech()
    transport.stop()
    stop()
    document.querySelectorAll<HTMLMediaElement>('audio,video').forEach((el) => el.pause())
    const ctx = engine.start()
    const buffer = ctx.createBuffer(1, data.length, file.rate)
    buffer.getChannelData(0).set(data)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.connect(ctx.destination)
    playing.current = src
    const at = ctx.currentTime
    src.onended = () => {
      src.disconnect()
      if (playing.current === src) {
        playing.current = undefined
        stop()
      }
    }
    setHead(start)
    src.start()
    timer.current = window.setInterval(() => setHead(start + ctx.currentTime - at), 60)
  }
  return (
    <section className="excerpt stack">
      <div className="between wrap">
        <strong>{data ? 'Pick a sound' : 'Share this excerpt'}</strong>
        {data ? (
          <span className="micro">Up to {limit} seconds</span>
        ) : needed ? (
          <span className="micro">Up to two minutes</span>
        ) : (
          <button className="text-link" onClick={() => change(undefined)}>
            Use full take
          </button>
        )}
      </div>
      {file && (
        <Waveform
          mono={file.mono}
          start={start / seconds}
          end={end / seconds}
          playhead={head === undefined ? undefined : head / seconds}
          onMove={(p) =>
            adjust(
              p.start * seconds,
              p.end * seconds,
              Math.abs(p.start * seconds - start) > 1e-6 ? 'start' : 'end',
            )
          }
        />
      )}
      <div className="row wrap">
        {(['start', 'end'] as const).map((k) => (
          <label className="field" key={k}>
            {k === 'start' ? 'Start' : 'End'} (s)
            <input
              aria-label={k === 'start' ? 'Excerpt start in seconds' : 'Excerpt end in seconds'}
              type="number"
              step=".1"
              min="0"
              max={Math.ceil(seconds * 100) / 100}
              key={range[k].toFixed(3)}
              defaultValue={+range[k].toFixed(2)}
              onBlur={(e) => {
                const n = e.target.valueAsNumber
                if (Number.isFinite(n)) adjust(k === 'start' ? n : start, k === 'end' ? n : end, k)
                else e.target.value = range[k].toFixed(2)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
              }}
            />
          </label>
        ))}
        <button className="chip" disabled={!file} onClick={head === undefined ? play : stop}>
          {head === undefined ? (
            <>
              <Play />
              Hear {(end - start).toFixed(1)} s
            </>
          ) : (
            <>
              <Square />
              Stop
            </>
          )}
        </button>
        <button
          disabled={!file}
          className="icon"
          aria-label="Download excerpt"
          title="Download excerpt"
          onClick={() => {
            const data = snippet()
            if (file && data?.length) download(wave([data], file.rate), 'excerpt.wav')
          }}
        >
          <Download />
        </button>
      </div>
      {data && (
        <label className="field">
          Move selection
          <input
            type="range"
            min={0}
            max={Math.max(0, seconds - end + start)}
            step={0.01}
            value={start}
            onChange={(e) => {
              stop()
              const a = Number(e.target.value)
              change({ start: a, end: Math.min(seconds, a + end - start) })
            }}
          />
        </label>
      )}
      <p className="micro">
        {data
          ? 'Drag either edge to trim, or slide the whole selection to find another sound.'
          : 'Drag either edge to choose what Astra hears.'}{' '}
        Your original stays intact.
      </p>
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
