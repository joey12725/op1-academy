import { hosted } from '../lib/storage'
import { HardwarePlayer } from './HardwarePlayer'
import { handContent } from '../lib/handShow'
import type { HardwareContent } from '../instrument/hardwareDemo'
import { requestsHands } from '../instrument/displayProtocol.mjs'
import { engine } from '../audio/engine'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  ArrowRight,
  ArrowUp,
  AudioLines,
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Ellipsis,
  Mic,
  Play,
  RotateCcw,
  Settings2,
  Square,
  Volume2,
  VolumeX,
  X,
  LoaderCircle,
  Music2,
  Plus,
  FolderOpen,
  Hand,
  Video,
} from 'lucide-react'
import { ScreenLoop, ScreenPicker, ChatFilm } from './ScreenLoop'
import { KeyboardMusic } from 'lucide-react'
import { recentKeys as recent, type KeyClip } from '../lib/keyHistory'
import { useBook, prefs } from '../lib/progress'
import {
  ask,
  cancelSpeechInput,
  cancelReview,
  dictate,
  resetConversation,
  postScreen,
  say,
  stopSpeech,
  suggest,
  threadKey,
  tutor,
  useTutor,
} from '../lib/teacher'
import { notify, panel, ui, useUI, showRecipe, startTrade } from '../lib/ui'
import { machine, controls } from '../instrument/machine'
import chapters from '../course/manual.json'
import { transport } from '../lib/transport'
import { useCapture, capture } from '../audio/record'
import { keyIndex, shortcutKeys } from '../lib/music'
import { useNoteNames } from '../instrument/noteNames'
import { stepMatched } from '../instrument/demonstration'
import { recipes, recipeVoice, type RecipeId } from '../course/recipes'
import { MovementReplay } from './MovementReplay'
import { Astra, DrumArt, Pulse } from './Icons'

export function jumpToInstrument() {
  const target =
    document.querySelector<HTMLElement>('.practice-board') ??
    document.querySelector<HTMLElement>('.lesson-main')
  if (!target) return
  target.setAttribute('tabindex', '-1')
  target.focus({ preventScroll: true })
  target.scrollIntoView({ block: 'start' })
}
export function AskShortcut() {
  const busy = useTutor((s) => s.busy)
  return (
    <button
      className="text-link ask-shortcut"
      aria-controls="astra-coach"
      onClick={() => {
        const coach = document.getElementById('astra-coach')
        coach?.scrollIntoView({ block: 'start' })
        coach?.focus({ preventScroll: true })
      }}
    >
      {busy ? (
        <>
          <LoaderCircle />
          Thinking…
        </>
      ) : (
        <>
          Ask Astra
          <ArrowRight />
        </>
      )}
    </button>
  )
}
function RecipeCoach({ id }: { id: RecipeId }) {
  const { label } = useNoteNames()
  const step = useUI((s) => s.step),
    recipe = recipes[id]
  const move = recipe.moves[step] ?? recipe.moves[0]
  const [performed, setPerformed] = useState(false)
  useEffect(() => {
    setPerformed(false)
    let index = 0
    return machine.actions((a) => {
      const grip = move.grips[index]
      if (!grip) return
      const down = new Set(machine.held)
      if (a.shift) down.add('shift')
      if (machine.tapeArmed) down.add('rec')
      for (const n of machine.keys.values()) down.add('n' + keyIndex(n - machine.octave * 12))
      if (stepMatched(grip, a.id, a.amount, down) && ++index === move.grips.length) setPerformed(true)
    })
  }, [step, id])
  return (
    <section className="recipe-coach">
      <div className="between">
        <span className="eyebrow">On the OP-1</span>
        <button
          className="small-icon"
          aria-label="Close guide"
          onClick={() => ui({ recipe: undefined, step: 0 })}
        >
          <X />
        </button>
      </div>
      <h3>{recipe.title}</h3>
      <div className="step-marks">
        {recipe.moves.map((_, i) => (
          <button
            aria-label={'Step ' + (i + 1)}
            key={i}
            className={step === i ? 'current' : step > i ? 'past' : ''}
            onClick={() => ui({ step: i })}
          />
        ))}
      </div>
      <div className="button-names">
        {move.grips.map((g, i) => (
          <span key={i}>
            {i > 0 && <span aria-label="then"> → </span>}
            {g.keys.map((k, j) => (
              <span key={k}>
                {j > 0 && (g.choice ? ' / ' : ' + ')}
                <kbd>
                  {k[0] === 'n'
                    ? label(53 + Number(k.slice(1)), recipeVoice(id))
                    : id === 'memo' && k === 's7'
                      ? '7 · M1'
                      : id === 'memo' && k === 's8'
                        ? '8 · M2'
                        : controls[k]}
                  {g.direction && k.startsWith('k') ? (g.direction === 1 ? ' ↻' : ' ↺') : ''}
                  {g.hold ? ' · ' + g.hold + ' s' : ''}
                </kbd>
              </span>
            ))}
          </span>
        ))}
      </div>
      <p>{move.text}</p>
      <ScreenLoop guide spec={{ screen: 'Guide', recipe: id, step: step + 1 }} />
      {performed && (
        <div className="micro success">
          <Check />
          Tried on the simulator
        </div>
      )}
      <div className="between">
        <button className="btn small" disabled={!step} onClick={() => ui({ step: step - 1 })}>
          <ChevronLeft />
          Back
        </button>
        <span className="micro">
          {step + 1} / {recipe.moves.length}
        </span>
        <button
          className="btn small ink"
          onClick={() =>
            step < recipe.moves.length - 1 ? ui({ step: step + 1 }) : ui({ recipe: undefined, step: 0 })
          }
        >
          {step === recipe.moves.length - 1 ? 'Done' : 'Next'}
          <ChevronRight />
        </button>
      </div>
    </section>
  )
}
export function recipeGuide(id: RecipeId | undefined, step: number) {
  if (!id) return {}
  return { move: recipes[id].moves[step] }
}

function SoundCard({ note }: { note: number }) {
  const isSnare = note === 55,
    id = 'pad:' + note
  return (
    <button
      className={'sound-card ' + (isSnare ? 'snare' : 'kick')}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        machine.key(note, id, true)
      }}
      onLostPointerCapture={() => machine.key(note, id, false)}
      onClick={(e) => {
        if (!e.detail) {
          machine.key(note, id, true)
          setTimeout(() => machine.key(note, id, false), 180)
        }
      }}
    >
      <DrumArt snare={isSnare} />
      <span>
        {isSnare ? 'Snare' : 'Kick'}
        <kbd>{shortcutKeys[keyIndex(note)]}</kbd>
      </span>
    </button>
  )
}
import { SameKey } from '../instrument/SameKey'
import { chatRequest, fromReply } from '../lessons/fromChat'
import { openWorkshop, reviewStudy } from '../lessons/launch'
import { BookPlus } from 'lucide-react'
export function Coach({
  intro,
  tip,
  first = false,
  recipe,
  children,
}: {
  intro: string
  tip?: string
  first?: boolean
  recipe?: RecipeId
  children?: React.ReactNode
}) {
  const { config, error, busy, inspecting, talking, transcribing, speaking, draft, messages } = useTutor()
  const key = threadKey(),
    conversation = messages[key] ?? []
  const { voice } = useBook((s) => s.preferences)
  const { page, recipe: guide, step: guideStep } = useUI()
  const [handPlayer, showPerformance] = useState<{ content: HardwareContent; thread: string }>()
  const watch = (content?: HardwareContent) => {
    if (!content || capture.busy || machine.tape.recording || machine.recordingSample) return
    if (transport.live) transport.stop()
    if (machine.tape.playing) {
      notify('Stop virtual Tape before watching a demonstration.')
      return
    }
    engine.start()
    showPerformance({ content, thread: key })
  }
  const [menu, setMenu] = useState(false)
  const [extras, setExtras] = useState(false)
  const [keys, chooseKeys] = useState<KeyClip>()
  useEffect(() => {
    const forget = () => chooseKeys(undefined)
    const hide = () => {
      if (document.hidden) forget()
    }
    window.addEventListener('stop-players', forget)
    document.addEventListener('visibilitychange', hide)
    return () => {
      forget()
      window.removeEventListener('stop-players', forget)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [key])
  const attachKeys = () => {
    setExtras(false)
    const snap = recent.snapshot(performance.now(), machine.tempo)
    if (!snap) {
      notify('Play a few keys on the OP-1 or simulator, then attach your recent keys.')
      return
    }
    chooseKeys(snap)
    if (!draft.trim()) tutor({ draft: 'What pattern did I just play? Show me one way to develop it.' })
    textarea.current?.focus()
  }
  const [prompt, setPrompt] = useState(false)
  const cap = useCapture()
  const body = useRef<HTMLDivElement>(null),
    textarea = useRef<HTMLTextAreaElement>(null)
  const guidePosition = guide ? key + '/' + guide + '/' + guideStep : ''
  const lastPosition = useRef('')
  useEffect(() => {
    const el = body.current
    if (!el) return
    const openedStep = guidePosition && lastPosition.current !== guidePosition
    lastPosition.current = guidePosition
    el.scrollTop = openedStep || (!conversation.length && !error) ? 0 : el.scrollHeight
  }, [key, conversation.length, busy, guidePosition, tip, error])
  useEffect(
    () => () => {
      cancelSpeechInput()
      stopSpeech()
    },
    [],
  )
  const audition = useSyncExternalStore(transport.subscribe, () =>
    transport.options?.audition ? transport.phrase : undefined,
  )
  const spoken = conversation.findLast((v) => v.role === 'coach' && v.text)
  const voiceLine = guide
    ? recipes[guide].moves[useUI.getState().step]?.text
    : (spoken?.text ?? [intro, tip].filter(Boolean).join(' '))
  const jam = page === 'jam'
  const send = async (q: string) => {
    setPrompt(false)
    setExtras(false)
    const lesson = !keys && chatRequest(q, conversation, machine.tempo)
    if (lesson && !busy && !cap.busy && !talking) {
      openWorkshop({ page: 'create', seed: lesson, fromChat: true })
      return
    }
    if (requestsHands(q)) engine.start()
    const message = await ask(q, undefined, { keys })
    if (
      message?.showHands &&
      message.hardware &&
      key === threadKey() &&
      !document.hidden &&
      !document.querySelector('dialog[open]') &&
      !transport.live &&
      !machine.tape.playing &&
      !machine.keys.size
    )
      watch(message.hardware)
    if (!useTutor.getState().error && config?.teacher) chooseKeys(undefined)
  }
  const attach = (id: 'record' | 'film' | 'import' | 'camera' | 'review' | 'connect') => {
    setExtras(false)
    setPrompt(false)
    chooseKeys(undefined)
    ui({ modal: id, reviewId: undefined })
  }
  const hint = (question: string) => {
    tutor({ draft: question })
    setPrompt(false)
    textarea.current?.focus()
  }
  const toggleVoice = () => {
    if (!config?.speech) {
      panel('settings')
      return
    }
    if (voice) stopSpeech()
    prefs({ voice: !voice })
    setMenu(false)
    if (!voice && voiceLine) void say(voiceLine, spoken?.tone)
  }
  return (
    <aside
      id="astra-coach"
      tabIndex={-1}
      className={'coach ' + (jam ? 'jam-coach' : '')}
      aria-label="Astra music teacher"
    >
      {handPlayer?.thread === key && (
        <HardwarePlayer content={handPlayer.content} autoplay close={() => showPerformance(undefined)} />
      )}
      <header className="coach-head between">
        <div className="teacher-id">
          <Astra speaking={speaking || busy} />
          <div>
            <div className="teacher-name">
              Astra {config?.teacher && <i title="Connected" className="online" />}
            </div>
            <div className="teacher-sub">Your music teacher</div>
          </div>
        </div>
        <div className="row">
          <button
            className="icon back-to-keys"
            aria-label="Back to the instrument"
            onClick={jumpToInstrument}
          >
            <ArrowUp />
          </button>
          <button
            className={'icon ' + (speaking ? 'speaking' : '')}
            title={speaking ? 'Stop reading' : 'Read aloud'}
            aria-label={speaking ? 'Stop reading' : 'Read aloud'}
            onClick={() => (speaking ? stopSpeech() : voiceLine && say(voiceLine, spoken?.tone))}
          >
            {speaking ? <Square /> : <Volume2 />}
          </button>
          <button className="icon" aria-label="Teacher options" onClick={() => setMenu(!menu)}>
            <Ellipsis />
          </button>
          {menu && (
            <div className="popover teacher-menu">
              <button onClick={toggleVoice}>
                {voice ? <VolumeX /> : <Volume2 />} {voice ? 'Mute replies' : 'Speak replies'}
              </button>
              <button
                onClick={() => {
                  panel('settings')
                  setMenu(false)
                }}
              >
                <Settings2 />
                Teacher settings
              </button>
              <button
                onClick={() => {
                  resetConversation()
                  setMenu(false)
                }}
              >
                <RotateCcw />
                Clear conversation
              </button>
            </div>
          )}
        </div>
      </header>
      <div className="coach-body" ref={body} aria-live="polite">
        {guide ? (
          <RecipeCoach id={guide} />
        ) : (
          <>
            <p className="lead">{intro}</p>
            {first && (
              <div className="sound-grid">
                <SoundCard note={53} />
                <SoundCard note={55} />
              </div>
            )}
            {tip && <p>{tip}</p>}
            <SameKey text={intro + ' ' + (tip ?? '')} />
            {children}
            {jam && (
              <div className="rescue">
                {['Sounds muddy', 'Feels flat', 'I’m stuck'].map((v, i) => (
                  <button
                    className="chip"
                    key={v}
                    onClick={() =>
                      hint(
                        [
                          'My mix sounds muddy. Give me one OP-1 experiment.',
                          'This loop feels flat. Help me build tension and show a variation.',
                          'I’m stuck. Suggest a way to use a weird sample in this jam.',
                        ][i],
                      )
                    }
                  >
                    {v}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {conversation.map((v, i) => (
          <div key={i} className={'chat message-' + v.role}>
            {v.source && <div className="source">{v.source}</div>}
            {v.text && <p>{v.text}</p>}
            {v.role === 'coach' && v.text && <SameKey text={v.text} />}
            {v.studyId && (
              <button className="chip action" onClick={() => reviewStudy(v.studyId!)}>
                <BookOpen />
                Open lesson
              </button>
            )}
            {v.panelLoop && <ChatFilm loop={v.panelLoop} />}
            {v.showIssue && <p className="setting-hint">{v.showIssue}</p>}
            {v.role === 'coach' &&
              (v.hardware ||
                v.visual ||
                v.example ||
                (v.action && 'phrase' in v.action && v.action.phrase)) && (
                <button
                  type="button"
                  className="chip action watch-hands"
                  disabled={cap.busy || machine.tape.recording || machine.recordingSample}
                  onClick={() => watch(handContent(v, machine.tempo, conversation.slice(0, i)))}
                >
                  <Hand />
                  {v.nextScreens?.length ||
                  v.hardware?.steps?.some((step) => 'screen' in step && step.screen === 'Tape')
                    ? 'Watch the whole sequence'
                    : v.visual && v.action && 'phrase' in v.action
                      ? 'Watch setup & play'
                      : 'Watch hands'}
                </button>
              )}
            {v.visual && !v.hardware && (
              <ScreenLoop owner={v} spec={v.visual} add={busy ? undefined : postScreen} />
            )}
            {v.movement && cap.preview?.video && v.movement.take === cap.preview.meta.id && (
              <MovementReplay video={cap.preview.video} movement={v.movement} />
            )}
            {v.references?.map((slug) => {
              const chapter = chapters.find((c) => c.slug === slug)
              return chapter ? (
                <button
                  key={slug}
                  className="mini-link"
                  onClick={() => ui({ chapter: slug, modal: 'reference' })}
                >
                  <BookOpen />
                  {chapter.title}
                </button>
              ) : null
            })}
            {v.action && !(v.hardware && v.action.type === 'demo') && (
              <button
                className="chip action"
                onClick={() => {
                  if (audition && v.action && 'phrase' in v.action && v.action.phrase === audition) {
                    transport.stop()
                    return
                  }
                  suggest(v.action!)
                  if (
                    matchMedia('(max-width:980px)').matches &&
                    v.action?.type !== 'studio' &&
                    v.action?.type !== 'groove' &&
                    v.action?.type !== 'recipe'
                  )
                    requestAnimationFrame(jumpToInstrument)
                }}
              >
                {audition && 'phrase' in v.action && v.action.phrase === audition ? (
                  <Square />
                ) : v.action.type === 'groove' ? (
                  <Music2 />
                ) : v.action.type === 'studio' ? (
                  <ArrowRight />
                ) : (
                  <Play />
                )}
                {audition && 'phrase' in v.action && v.action.phrase === audition
                  ? 'Stop reply'
                  : v.action.label}
              </button>
            )}
            {v.role === 'coach' &&
              !v.studyId &&
              (v.action || v.visual || v.example || i === conversation.length - 1) && (
                <button
                  type="button"
                  className="mini-link chat-to-lesson"
                  disabled={talking || cap.busy || busy}
                  onClick={() => {
                    const seed = fromReply(conversation, i, machine.tempo)
                    if (seed) openWorkshop({ page: 'create', seed, fromChat: true })
                  }}
                >
                  <BookPlus />
                  Make this a lesson
                </button>
              )}
          </div>
        ))}
        {busy && (
          <div className="thinking">
            <Pulse active />
            {inspecting ??
              (conversation.at(-1)?.source?.startsWith('Audio')
                ? 'Astra is listening…'
                : 'Astra is thinking…')}
            {inspecting && (
              <button className="mini-link" onClick={cancelReview}>
                Cancel
              </button>
            )}
          </div>
        )}
        {error && <div className="error-message">{error}</div>}
        {cap.preview && !cap.recording && (
          <button className="chip" onClick={() => panel('review')}>
            <AudioLines />
            Review your take
          </button>
        )}
      </div>
      <div className="composer">
        {config?.mode === 'chatgpt' && (
          <div className="plan-label between micro">
            <span>Using ChatGPT plan</span>
            <a href="https://chatgpt.com/settings/usage" rel="noreferrer" target="_blank">
              Manage usage
            </a>
          </div>
        )}
        {config && !config.teacher && (
          <button className="setup-teacher" onClick={() => panel('settings')}>
            {hosted ? 'Set up Astra in Settings' : 'Set up Astra or sign in with ChatGPT'}
            <ChevronRight />
          </button>
        )}
        {!guide && (
          <div className="coach-shortcuts">
            <button
              className="chip"
              disabled={talking || cap.busy || busy}
              onClick={() =>
                openWorkshop({
                  page: 'create',
                  seed: chatRequest(draft, conversation, machine.tempo, true)!,
                  fromChat: true,
                })
              }
            >
              <BookPlus />
              Create lesson
            </button>
            {recipe && (
              <button className="chip" onClick={() => showRecipe(recipe)}>
                <BookOpen />
                Show me how
              </button>
            )}
            <button className="chip" onClick={() => setPrompt(!prompt)}>
              <CircleHelp />
              Ask a question
            </button>
          </div>
        )}
        {prompt && !extras && (
          <div className="coach-questions">
            {['How do I find these keys?', 'Play me a simpler example.', 'What should I listen for?'].map(
              (q) => (
                <button key={q} onClick={() => send(q)}>
                  {q}
                </button>
              ),
            )}
          </div>
        )}
        {extras && (
          <div className="coach-questions">
            <button disabled={talking || cap.busy} onClick={() => attach('record')}>
              <AudioLines />
              Record OP-1 or mic
            </button>
            <button disabled={talking || cap.busy} onClick={() => attach('import')}>
              <FolderOpen />
              Import an audio file
            </button>
            <button disabled={talking || cap.busy} onClick={() => attach('film')}>
              <Video />
              Record a camera clip
            </button>
            <button disabled={talking || cap.busy} onClick={() => attach('camera')}>
              <Camera />
              Play a guided hand check
            </button>
            <button disabled={busy || cap.busy} onClick={attachKeys}>
              <KeyboardMusic />
              Attach recent keys
            </button>
            <button onClick={() => attach('review')}>
              <Music2 />
              Choose a saved take
            </button>
          </div>
        )}
        {keys && (
          <div className="recent-keys">
            <div className="between">
              <strong>
                {keys.notes.length} key {keys.notes.length === 1 ? 'press' : 'presses'} · no audio
              </strong>
              <button
                className="small-icon"
                aria-label="Remove recent keys"
                disabled={busy}
                onClick={() => chooseKeys(undefined)}
              >
                <X />
              </button>
            </div>
            <button
              className="mini-link"
              type="button"
              disabled={busy || cap.busy}
              onClick={() => {
                startTrade({ keys })
                chooseKeys(undefined)
                tutor({ draft: '' })
              }}
            >
              Trade two bars
            </button>
            <details>
              <summary>Notes and timing to send</summary>
              <ol>
                {keys.notes.map((n, i) => (
                  <li key={i}>
                    {n.time.toFixed(2)} s · {n.label} · {n.length.toFixed(2)} s ·{' '}
                    {n.origin === 'midi' ? 'MIDI' : n.origin === 'seq' ? 'sequence' : 'virtual'}
                  </li>
                ))}
              </ol>
            </details>
          </div>
        )}
        <form
          className={'ask-form ' + (talking ? 'listening' : '')}
          onSubmit={(e) => {
            e.preventDefault()
            send(draft)
          }}
        >
          {talking || transcribing ? (
            <div className="mic-status">
              {talking ? <Pulse active /> : <LoaderCircle className="spin" />}
              {talking ? 'Listening to your question…' : 'Transcribing…'}
            </div>
          ) : (
            <textarea
              ref={textarea}
              aria-label="Ask Astra"
              placeholder="Ask Astra or paste a video…"
              rows={2}
              maxLength={3000}
              value={draft}
              onChange={(e) => tutor({ draft: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send(draft)
                }
              }}
            />
          )}
          <div className="between">
            <div className="row add-media">
              <button
                type="button"
                className="icon"
                aria-label="Attach a take or use camera"
                title="Import a file, take or hand check"
                aria-expanded={extras}
                onClick={() => setExtras(!extras)}
              >
                <Plus />
              </button>
              {!cap.recording && <ScreenPicker disabled={busy} add={postScreen} />}
              {cap.recording ? (
                <button
                  type="button"
                  className="chip recording"
                  onClick={() => {
                    transport.stop()
                    void cap.finish()
                  }}
                >
                  <Square />
                  Stop take
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={talking || cap.busy}
                    className="icon"
                    aria-label="Record an OP-1 sample"
                    title="Record an OP-1 sample"
                    onClick={() => attach('record')}
                  >
                    <AudioLines />
                  </button>
                  <button
                    type="button"
                    disabled={talking || cap.busy}
                    className="icon"
                    aria-label="Record a camera clip"
                    title="Record a camera clip"
                    onClick={() => attach('film')}
                  >
                    <Video />
                  </button>
                </>
              )}
            </div>
            <div className="row">
              <button
                type="button"
                className={'icon ' + (talking ? 'recording' : '')}
                disabled={transcribing || cap.busy}
                title={talking ? 'Stop and transcribe' : 'Dictate a question'}
                aria-label={talking ? 'Stop and transcribe' : 'Dictate a question'}
                onClick={() => dictate()}
              >
                {talking ? <Square /> : <Mic />}
              </button>
              <button
                type="submit"
                aria-label="Send to Astra"
                className="submit icon"
                disabled={busy || !draft.trim() || talking || transcribing || cap.busy}
              >
                <ArrowUp />
              </button>
            </div>
          </div>
        </form>
      </div>
    </aside>
  )
}
