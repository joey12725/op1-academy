import { useEffect, useState } from 'react'
import { Check, Play, Save, Trash2 } from 'lucide-react'
import type { PanelLoop } from '../instrument/screenFilm'
import { timeText } from '../lib/music'
import { mediaStore, updateMediaIndex } from '../lib/storage'
import { notify } from '../lib/ui'

type Recording = { id: string; name: string; time: number; sound: boolean; seconds: number; image: string }
const index = 'panel-recordings.index'
const key = (id: string) => 'panel-recording:' + id

// Keep just the small cover and playback facts in the list. Load the full
// sequence, including any recorded mix, only when the learner requests it.
export function SaveMoves({ loop, pause }: { loop: PanelLoop; pause: () => void }) {
  const [name, rename] = useState(loop.spec.screen + ' · ' + new Date().toLocaleDateString())
  const [editing, edit] = useState(false)
  const [saving, busy] = useState(false)
  const [saved, done] = useState<PanelLoop>()
  const [error, warn] = useState('')
  if (loop === saved)
    return (
      <small className="row">
        <Check size={15} /> Saved in My takes
      </small>
    )
  if (!editing)
    return (
      <button
        className="chip"
        onClick={() => {
          pause()
          edit(true)
        }}
      >
        <Save />
        Save replay
      </button>
    )
  async function keep() {
    if (!name.trim() || saving) return
    busy(true)
    warn('')
    try {
      const entry: Recording = {
        id: crypto.randomUUID(),
        name: name.trim(),
        time: Date.now(),
        sound: !!loop.film.sound,
        seconds: loop.end - loop.start,
        image: loop.film.frames.find((f) => f.at >= loop.start)?.url ?? loop.film.frames[0].url,
      }
      await updateMediaIndex<Recording>(index, [], (list, store) => {
        store.put(loop, key(entry.id))
        return [entry, ...list]
      })
      done(loop)
      edit(false)
    } catch {
      warn('Could not save in this browser. Check available space and try again.')
    } finally {
      busy(false)
    }
  }
  return (
    <div className="move-save">
      <form
        className="row wrap"
        onSubmit={(e) => {
          e.preventDefault()
          void keep()
        }}
      >
        <input
          type="text"
          placeholder="Name your replay"
          aria-label="Replay name"
          maxLength={96}
          value={name}
          onChange={(e) => rename(e.target.value)}
          disabled={saving}
        />
        <button type="submit" className="btn small ink" disabled={!name.trim() || saving}>
          Save to My takes
        </button>
        <button type="button" className="chip" disabled={saving} onClick={() => edit(false)}>
          Cancel
        </button>
      </form>
      <small>
        Stores the full recording and your loop points in this browser. Hand replays are separate from take
        backups.
      </small>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

export function SavedMoves({ open }: { open: (loop: PanelLoop) => void }) {
  const [items, show] = useState<Recording[]>([])
  const [removing, confirm] = useState('')
  const [loading, load] = useState('')
  useEffect(() => {
    let current = true
    const refresh = () =>
      void mediaStore<Recording[]>(index)
        .then((list) => {
          if (current) show(list ?? [])
        })
        .catch(() => {})
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      current = false
      window.removeEventListener('focus', refresh)
    }
  }, [])
  if (!items.length) return null
  async function play(id: string) {
    load(id)
    try {
      const loop = await mediaStore<PanelLoop>(key(id))
      if (!loop) throw Error('Missing recording')
      open(loop)
    } catch {
      notify('Could not open this replay. It may have been removed in another tab.')
    } finally {
      load('')
    }
  }
  async function remove(id: string) {
    try {
      show(
        await updateMediaIndex<Recording>(index, [], (list, store) => {
          store.delete(key(id))
          return list.filter((item) => item.id !== id)
        }),
      )
      confirm('')
    } catch {
      notify('Could not delete that replay.')
    }
  }
  return (
    <details className="move-shelf" open>
      <summary>Hand replays · {items.length}</summary>
      {items.map((item) => (
        <div key={item.id} className="move-item">
          <img src={item.image} width="64" height="32" alt="" />
          <div>
            <b>{item.name}</b>
            <small>
              {timeText(item.seconds)} · {item.sound ? 'With sound' : 'Silent'} ·{' '}
              {new Date(item.time).toLocaleDateString()}
            </small>
          </div>
          {removing === item.id ? (
            <div className="row wrap">
              <button className="btn small danger" onClick={() => void remove(item.id)}>
                Delete replay
              </button>
              <button className="chip" onClick={() => confirm('')}>
                Cancel
              </button>
            </div>
          ) : (
            <div className="row">
              <button
                className="chip"
                disabled={!!loading}
                aria-label={'Watch ' + item.name}
                onClick={() => void play(item.id)}
              >
                <Play />
                {loading === item.id ? 'Opening…' : 'Watch'}
              </button>
              <button
                className="icon"
                aria-label={'Delete replay ' + item.name}
                onClick={() => confirm(item.id)}
              >
                <Trash2 />
              </button>
            </div>
          )}
        </div>
      ))}
    </details>
  )
}
