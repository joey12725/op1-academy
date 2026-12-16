import { useMemo, useState } from 'react'
import { engine } from '../audio/engine'
import { useBook, prefs } from '../lib/progress'
import { SaveMoves } from './SavedMoves'
import { ChevronLeft, ChevronRight, Film, Eye, Send, X, Plus, Volume2, VolumeX } from 'lucide-react'
import { useFilm, Controls } from './ScreenFilm'
import { ScreenInstrument } from './ScreenInstrument'
import { screenMovie } from '../instrument/movie'
import { markMove, moveCaption, movePose, suggestedFrames } from '../instrument/moveFilm'
import { limitPairs, type PanelLoop, type ScreenStill } from '../instrument/screenFilm'
import { ask, cancelReview, postPanelLoop, useTutor } from '../lib/teacher'
import { notify, panel, ui } from '../lib/ui'
import './move-review.css'

export function MoveReview({
  initial,
  saved,
  posted,
  close,
}: {
  initial: PanelLoop
  saved?: boolean
  posted: boolean
  close: () => void
}) {
  const [loop, set] = useState(initial)
  const { film, start, end } = loop
  const [marks, mark] = useState(() => suggestedFrames(film, start, end))
  const [review, show] = useState(false)
  const [sending, send] = useState(false)
  const [error, warn] = useState('')
  const [question, edit] = useState('What changed here? Show me the next move and what to listen for.')
  const [audio, load] = useState<AudioBuffer>()
  const [decoding, wait] = useState(false)
  const [audible, sound] = useState(false)
  const captureSound = useBook((s) => s.preferences.moveSound)
  const clock = useFilm(loop, audible ? audio : undefined)
  async function toggleSound() {
    if (!film.sound || decoding) return
    if (audible) return sound(false)
    wait(true)
    try {
      const context = engine.listen()
      if (!audio) {
        const buffer = await context.decodeAudioData(film.sound.slice(0))
        // A recorder may end slightly before the final captured frame.
        // Keep that fraction of a second as silence on every repeat.
        if (buffer.duration < film.duration) {
          const padded = context.createBuffer(
            buffer.numberOfChannels,
            Math.ceil(film.duration * buffer.sampleRate),
            buffer.sampleRate,
          )
          for (let i = 0; i < buffer.numberOfChannels; i++)
            padded.getChannelData(i).set(buffer.getChannelData(i))
          load(padded)
        } else load(buffer)
      }
      sound(true)
      clock.play(true)
    } catch {
      notify('Could not play the sound in this browser. The hand replay is still available.')
    } finally {
      wait(false)
    }
  }
  const { still } = clock
  const busy = useTutor((s) => s.busy),
    configured = useTutor((s) => !!s.config?.teacher)
  const movie = useMemo(() => screenMovie(initial.spec), [initial])
  const display = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 200
    return c
  }, [])
  const pin = (frame: ScreenStill) => {
    clock.jump(frame.at)
    mark(
      marks.includes(frame)
        ? marks.filter((f) => f !== frame)
        : [...marks, frame].sort((a, b) => a.at - b.at).slice(0, limitPairs),
    )
  }
  const submit = async () => {
    if (!marks.length || sending || busy || !question.trim() || !configured) return
    warn('')
    send(true)
    const reply = await ask(question, undefined, {
      displayCheck: { moves: marks.map(markMove) },
      localFilm: posted ? undefined : loop,
    })
    send(false)
    if (reply) {
      close()
      panel()
      ui({ showTeacher: true })
    } else warn(useTutor.getState().error || 'Move review cancelled.')
  }
  const chosen = marks.includes(still)
  const range = (a: number, b: number) => {
    clock.play(false)
    set({ ...loop, start: a, end: b })
    mark(marks.filter((f) => f.at >= a && f.at < b))
  }
  return (
    <div ref={clock.box} className="film-review move-review">
      {review ? (
        <>
          <div className="between wrap">
            <button className="chip" onClick={() => show(false)} disabled={sending}>
              Back to replay
            </button>
            <b>
              Review {marks.length} {marks.length === 1 ? 'moment' : 'moments'}
            </b>
          </div>
          <p>
            Check these screens for patch names or anything private. Only the pictures shown, their time and
            control labels, and this question go to Astra.
          </p>
          <div className="marked-moves">
            {marks.map((frame) => (
              <div key={frame.at}>
                <img src={frame.url} alt={'Virtual display at ' + frame.at.toFixed(2) + ' seconds'} />
                <span>
                  {frame.at.toFixed(2)} s · {moveCaption(frame)}
                </span>
                <button
                  className="icon"
                  disabled={sending}
                  aria-label={'Remove moment at ' + frame.at.toFixed(2)}
                  onClick={() => {
                    pin(frame)
                    if (marks.length === 1) show(false)
                  }}
                >
                  <X />
                </button>
              </div>
            ))}
          </div>
          <textarea
            aria-label="Ask about my moves"
            rows={2}
            value={question}
            onChange={(e) => edit(e.target.value)}
            disabled={sending}
            maxLength={3000}
          />
          {error && <p role="alert">{error}</p>}
          <footer className="between wrap">
            <small>
              {configured
                ? 'No audio, webcam, other frames or chat history.'
                : 'Set up a teacher in Settings to send.'}
            </small>
            {sending ? (
              <button className="chip" onClick={cancelReview}>
                Cancel review
              </button>
            ) : (
              <button
                className="btn small primary"
                disabled={!marks.length || !configured || busy || !question.trim()}
                onClick={() => void submit()}
              >
                <Send />
                Send selected moments to Astra
              </button>
            )}
          </footer>
        </>
      ) : (
        <>
          <ScreenInstrument
            movie={movie}
            head={{ fraction: clock.at / film.duration, playing: clock.playing }}
            replay={(hands, notes) => movePose(film, clock.at, display, hands, notes)}
          />
          <div className="move-panels">
            <div className="oled-bezel">
              <img
                src={still.url}
                alt="Recorded virtual OLED"
                width={400}
                height={200}
                onLoad={(e) => display.getContext('2d')?.drawImage(e.currentTarget, 0, 0)}
              />
              <Controls clock={clock} />
            </div>
            <div className="move-picks">
              <p className="move-readout">
                <b>{still.at.toFixed(2)} s</b> · {moveCaption(still)}
              </p>
              <div className="row wrap">
                {film.sound && (
                  <button
                    className="chip"
                    disabled={decoding}
                    aria-pressed={audible}
                    aria-label={audible ? 'Mute replay' : 'Listen to replay'}
                    onClick={() => void toggleSound()}
                  >
                    {audible ? <Volume2 /> : <VolumeX />}
                    {decoding ? 'Loading…' : audible ? 'Sound on' : 'Listen'}
                  </button>
                )}
                <button
                  className="chip"
                  aria-label="Previous recorded frame"
                  onClick={() => clock.move(-1)}
                >
                  <ChevronLeft />
                </button>
                <button className="chip" aria-label="Next recorded frame" onClick={() => clock.move(1)}>
                  <ChevronRight />
                </button>
                <button
                  className="chip"
                  aria-pressed={chosen}
                  disabled={!chosen && marks.length >= limitPairs}
                  onClick={() => pin(still)}
                >
                  {chosen ? <X /> : <Plus />}
                  {chosen ? 'Unmark' : 'Mark moment'}
                </button>
              </div>
              <p>
                Pick up to six moments for feedback. Tap a picture to jump to it. The hands suggest a grip
                for the controls you used.
              </p>
              <div className="move-rail">
                {marks.map((f) => (
                  <button
                    key={f.at}
                    aria-pressed={still === f}
                    title={moveCaption(f)}
                    onClick={() => clock.jump(f.at)}
                  >
                    <img src={f.url} alt="" />
                    {f.at.toFixed(2)} s
                  </button>
                ))}
              </div>
              <div className="row wrap">
                <button
                  className="text-link"
                  onClick={() => mark(marks.length ? [] : suggestedFrames(film, start, end))}
                >
                  {marks.length ? 'Clear marks' : 'Suggest moments'}
                </button>
                {!posted && (
                  <>
                    <button
                      className="text-link"
                      disabled={still.at + 0.25 >= end}
                      onClick={() => range(still.at, end)}
                    >
                      Start here
                    </button>
                    <button
                      className="text-link"
                      disabled={still.at - 0.25 <= start}
                      onClick={() =>
                        range(start, film.frames[film.frames.indexOf(still) + 1]?.at ?? film.duration)
                      }
                    >
                      End here
                    </button>
                    {(start !== 0 || end !== film.duration) && (
                      <button className="text-link" onClick={() => range(0, film.duration)}>
                        Reset trim
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
          {film.limitReached && (
            <p role="status">
              The panel recording reached its memory limit. You can save everything up to this point.
            </p>
          )}
          {film.soundUnavailable && (
            <p role="status">Sound capture was interrupted. The controls and display are intact.</p>
          )}
          {audible && clock.rate !== 1 && <small>Slowing the recording also lowers its pitch.</small>}
          <footer className="between wrap">
            {!saved && <SaveMoves loop={loop} pause={() => clock.play(false)} />}
            {!posted ? (
              <button
                className="chip"
                disabled={busy}
                onClick={() => {
                  if (postPanelLoop(loop)) {
                    close()
                    notify('Private loop added. It clears on reload.')
                  }
                }}
              >
                <Film />
                Add private loop to chat
              </button>
            ) : (
              <span />
            )}
            <button
              className="btn primary small"
              disabled={!marks.length || busy}
              onClick={() => {
                clock.play(false)
                show(true)
              }}
            >
              <Eye />
              Review moments ({marks.length})
            </button>
          </footer>
          <p className="setting-hint">
            Replays leave the instrument untouched. Only the screen moments you review and send go to Astra.{' '}
            {!film.sound && !captureSound && (
              <button
                className="text-link"
                onClick={() => {
                  prefs({ moveSound: true })
                  notify('The next move recording will include the virtual mix.')
                }}
              >
                Include the virtual mix next time
              </button>
            )}
          </p>
        </>
      )}
    </div>
  )
}
import { Sheet } from './Sheet'
export function MovePopup({
  loop,
  close,
  posted = false,
  saved,
}: {
  loop: PanelLoop
  close: () => void
  saved?: boolean
  posted?: boolean
}) {
  return (
    <Sheet title="My OP-1 moves" wide close={close}>
      <MoveReview initial={loop} posted={posted} saved={saved} close={close} />
    </Sheet>
  )
}
