import { playbackBuffer } from '../audio/files'
import { useEffect, useRef, useState } from 'react'
import { PairReview } from './PairReview'
import { AudioLines, Headphones, Play, Shuffle, Square, Star } from 'lucide-react'
import { type TakeMeta } from '../lib/progress'
import { engine } from '../audio/engine'
import { getTake, updateTake } from '../audio/record'
import { activeLevel } from '../audio/arrange'
import { stopEverything, notify } from '../lib/ui'

type Pair = [TakeMeta, TakeMeta]
type Player = ReturnType<typeof engine.playBuffer>
type Source = { clip: AudioBuffer; volume: number }

async function load(pair: Pair) {
  const c = engine.start()
  const clips = await Promise.all(
    pair.map(async (t) => {
      const audio = await getTake(t.id)
      if (!audio) throw new Error('Missing take')
      return playbackBuffer(c, await audio.arrayBuffer())
    }),
  )
  const levels = clips.map((clip) => {
    const channels = Array.from({ length: clip.numberOfChannels }, (_, i) =>
      activeLevel(clip.getChannelData(i), clip.sampleRate),
    )
    return Math.sqrt(channels.reduce((a, b) => a + b * b, 0) / channels.length)
  })
  const quiet = Math.min(...levels)
  return clips.map((clip, i) => ({ clip, volume: quiet ? quiet / levels[i] : 1 }))
}

function BlindPair({ pair, exit }: { pair: Pair; exit: () => void }) {
  const [order, shuffle] = useState(() => (Math.random() < 0.5 ? [0, 1] : [1, 0]))
  const [heard, mark] = useState<number[]>([])
  const [playing, set] = useState<number>()
  const [picked, choose] = useState<number>()
  const [preparing, wait] = useState(false)
  const [matched, match] = useState(true)
  const [compare, openComparison] = useState(false)
  const task = useRef(0)
  const cached = useRef<Source[] | undefined>(undefined)
  const player = useRef<Player | undefined>(undefined)
  const stop = () => {
    task.current++
    player.current?.stop()
    player.current = undefined
    set(undefined)
    wait(false)
  }
  useEffect(() => {
    window.addEventListener('stop-players', stop)
    return () => {
      window.removeEventListener('stop-players', stop)
      stop()
    }
  }, [])
  const play = async (index: number) => {
    if (index === playing) {
      stop()
      return
    }
    stopEverything()
    const ticket = ++task.current
    try {
      wait(true)
      cached.current ??= await load(pair)
      if (ticket !== task.current) return
      const item = cached.current[order[index]]
      player.current = engine.playBuffer(item.clip, { volume: matched ? item.volume : 1 })
      set(index)
      mark((v) => (v.includes(index) ? v : [...v, index]))
      player.current.source.addEventListener('ended', () => {
        if (task.current === ticket) {
          set(undefined)
          player.current = undefined
        }
      })
    } catch {
      if (ticket === task.current) notify('One take could not be opened. Try a different pair.')
    } finally {
      if (ticket === task.current) wait(false)
    }
  }
  const winner = picked === undefined ? undefined : pair[order[picked]]
  return (
    <section className="blind-takes stack" aria-label="Blind comparison">
      <div className="between wrap">
        <strong>Which version pulls you back?</strong>
        <button className="text-link" onClick={exit}>
          Show takes
        </button>
      </div>
      <p className="small">
        Listen for one change. Where did you start nodding, or want the music to come back?
      </p>
      <div className="blind-switch">
        {['A', 'B'].map((letter, i) => (
          <div className="stack" key={i}>
            <button
              className={'btn ' + (playing === i ? 'ink' : 'outline')}
              disabled={preparing}
              onClick={() => play(i)}
            >
              {playing === i ? (
                <>
                  <Square />
                  Stop
                </>
              ) : (
                <>
                  <Play />
                  Hear
                </>
              )}{' '}
              {letter}
            </button>
            {winner ? (
              <strong>{pair[order[i]].name}</strong>
            ) : (
              <button
                className="text-link"
                disabled={heard.length < 2}
                onClick={() => {
                  stop()
                  choose(i)
                }}
              >
                I prefer {letter}
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="between wrap">
        <label className="check small">
          <input
            type="checkbox"
            checked={matched}
            onChange={(e) => {
              stop()
              match(e.target.checked)
            }}
          />
          Match listening levels
        </label>
        <button
          className="chip"
          onClick={() => {
            stop()
            openComparison(false)
            mark([])
            choose(undefined)
            shuffle(Math.random() < 0.5 ? [0, 1] : [1, 0])
          }}
        >
          <Shuffle />
          Mix up the order
        </button>
      </div>
      {winner && (
        <div className="row wrap">
          <span className="small">You chose “{winner.name}”. What made it work?</span>
          <button
            className="btn small ink"
            disabled={winner.keeper}
            onClick={() => {
              void updateTake(winner.id, { keeper: true }).catch(() =>
                notify('Could not save the keeper choice.'),
              )
            }}
          >
            <Star />
            {winner.keeper ? 'Your keeper' : 'Mark as keeper'}
          </button>
          <button
            className="chip"
            aria-expanded={compare}
            onClick={() => {
              stop()
              openComparison(!compare)
            }}
          >
            <AudioLines />
            {compare ? 'Close A/B review' : 'Ask Astra to compare'}
          </button>
        </div>
      )}
      {winner && compare && cached.current && (
        <PairReview
          a={cached.current[order[0]]}
          b={cached.current[order[1]]}
          matched={matched}
          stop={stop}
        />
      )}
    </section>
  )
}
export function CompareTakes({ takes, latest = false }: { takes: TakeMeta[]; latest?: boolean }) {
  const [a, first] = useState(takes[1]?.id)
  const [b, second] = useState(takes[0]?.id)
  const [phase, change] = useState<'offer' | 'select' | 'listen'>('offer')
  const left = takes.find((t) => t.id === a) ?? takes[1],
    right = takes.find((t) => t.id === b) ?? takes[0]
  if (!left || !right) return null
  if (phase === 'listen')
    return <BlindPair key={left.id + right.id} pair={[left, right]} exit={() => change('offer')} />
  if (phase === 'select')
    return (
      <div className="stack blind-takes">
        <b>Pick two takes</b>
        {[left, right].map((take, i) => (
          <select
            key={i}
            aria-label={i ? 'Second recording' : 'First recording'}
            value={take.id}
            onChange={(e) => (i ? second : first)(e.target.value)}
          >
            {takes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {new Date(t.date).toLocaleDateString()}
              </option>
            ))}
          </select>
        ))}
        <div className="row wrap">
          <button
            className="btn small ink"
            disabled={left.id === right.id}
            onClick={() => change('listen')}
          >
            Hide names and compare
          </button>
          <button className="chip" onClick={() => change('offer')}>
            Cancel
          </button>
        </div>
      </div>
    )
  return (
    <button
      className="chip"
      onClick={() => {
        stopEverything()
        change(latest ? 'listen' : 'select')
      }}
    >
      <Headphones />
      {latest ? 'Blind A/B · last two takes' : 'Compare two takes'}
    </button>
  )
}
