import { useState, useEffect, useMemo, useRef } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Check,
  Play,
  Square,
  Repeat2,
  Metronome,
  EyeOff,
  Eye,
  Camera,
  AudioLines,
  ArrowRight,
  RotateCcw,
  Clapperboard,
  Timer,
  SlidersHorizontal,
  Volume2,
  Hand,
  BookOpen,
} from 'lucide-react'
import { getBook, useBook, setBook, logAttempt, progress, nextLesson } from '../lib/progress'
import { course, lessonById, stages, projects, warmup, type Lesson } from '../course/course'
import { contrast, contrastHint, simplify, genres } from '../course/patterns'
import { machine } from '../instrument/machine'
import { engine } from '../audio/engine'
import { Trade } from './Trade'
import { Instrument } from '../instrument/Instrument'
import { type Phrase } from '../lib/music'
import { useTransport, transport, type Backing } from '../lib/transport'
import { prompts, firstInBar } from '../lib/practice'
import { type Score, feedback } from '../lib/scoring'
import { useCapture } from '../audio/record'
import { stopSpeech, tutor } from '../lib/teacher'
import {
  arrangeLoop,
  study,
  goStage,
  ui,
  useUI,
  panel,
  navigate,
  showRecipe,
  watch,
  notify,
} from '../lib/ui'
import { recipes } from '../course/recipes'
import { studioFirst, toolFor, missions } from '../course/studio'
import { buildLessonBeat, openLessonTool } from '../studio/state'
import { earTask } from '../course/pieces'
import { openPiece } from '../lib/pieceSession'
import { Harmony } from './Harmony'
import { midi } from '../lib/midi'
import { Invention } from './Invention'
import { StepExample } from './StepExample'
import { clips } from '../course/videos'
import { Timer as SessionTimer, Tempo, BackingPicker } from './Controls'
import { Lane, TimingReport } from './Lane'
import { Coach, AskShortcut, recipeGuide } from './Coach'
import { Revisit } from './Revisit'
import { TakePreview, TakeList, RecordingBar } from './Takes'

export function Practice() {
  const id = useBook((s) => s.lessonId),
    lesson = lessonById(id)
  const stage = useBook((s) => s.stage),
    warm = useBook((s) => s.warm)
  const recall = useUI((s) => s.recall)
  if (recall === id) return <Revisit lesson={lesson} />
  return <Study key={lesson.id + '-' + stage + '-' + warm} lesson={lesson} stage={stage} warm={warm} />
}

function Study({ lesson: l, stage, warm }: { lesson: Lesson; stage: number; warm: number }) {
  const { recipe, step, custom, trade } = useUI()
  const recordButton = useRef<HTMLButtonElement>(null)
  const [hands, setHands] = useState(getBook().preferences.handHints)
  const [mistake, setMistake] = useState(false)
  const [metronome, setClick] = useState(true)
  const [backing, setBacking] = useState<Backing>(
    l.id === 'p3-8' && stage >= 1
      ? 'chords'
      : stage === 2
        ? l.phrase.kind === 'drum'
          ? 'bass'
          : 'drums'
        : 'off',
  )
  const [loop, setLoop] = useState(
    () => stage === 1 && getBook().preferences.autoFade && (!getBook().preferences.audioId || !!midi.input),
  )
  const [includeBacking, setInclude] = useState(true)
  const [lastEar, setLastEar] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [one, setOne] = useState(false)
  const [score, setScore] = useState<Score>()
  const [tries, setTries] = useState(0)
  const [offset, setOffset] = useState(0)
  const [waited, setWaited] = useState(false)
  const [mapRuns, setRuns] = useState(0)
  const [practiced, setPracticed] = useState(false)
  const [showOptions, setShowOptions] = useState(false)
  const [takeMode, setTakeMode] = useState(0)
  const [byHand, playByHand] = useState(false)
  const [recordPass, setRecordPass] = useState(false)
  const [onlyAudio, setOnlyAudio] = useState(false)
  const [standard, setStandard] = useState(true)
  const [bars, setBars] = useState(l.project === 5 ? 0 : 4)
  const [genre, setGenre] = useState(l.genre)
  useEffect(() => {
    tutor({ band: { backing, genre } })
    return () => {
      tutor({ band: undefined })
    }
  }, [backing, genre])
  const [range, setRange] = useState(-1)
  const [final, setFinal] = useState(
    !!getBook().history[l.id]?.finished &&
      getBook().lastSession === l.id &&
      stage === 3 &&
      !getBook().workTime[l.id],
  )
  const [confidence, setConfidence] = useState<'ready' | 'again'>(
    getBook().history[l.id]?.confidence ?? 'ready',
  )
  const t = useTransport(),
    cap = useCapture()
  const book = useBook(),
    first = l.id === 'p1-1' && stage === 0 && warm === 0 && !custom
  const member = book.takes.filter((v) => v.lesson === l.id)
  const prompt = takeMode === 0 ? l.takeA : l.takeB
  const maxSecs = l.project === 5 ? 120 : 90
  const base = useMemo(() => custom ?? (stage === 0 ? warmup(l, warm) : l.phrase), [l, warm, custom, stage])
  const phrase = useMemo(
    () =>
      range < 0
        ? base
        : {
            ...base,
            beats: 4,
            hits: base.hits
              .filter((h) => h.beat >= range && h.beat < range + 4)
              .map((h) => ({ ...h, beat: h.beat - range })),
          },
    [range, base],
  )
  const ghost = (stage === 0 && warm === 1) || l.id === 'p1-4'
  const isCreate = stage === 2,
    isKeep = stage === 3
  const doing = t.live
  const mission = missions[l.id]
  const arrangeStudy = mission !== undefined && stage === 1 && !custom
  const lab = toolFor(l),
    inStudio = studioFirst(l)
  const practical = inStudio && !byHand && stage === 1 && !custom
  const demo = t.mode === 'watch'
  const game = t.mode === 'play' || t.mode === 'wait'
  const faded = t.options?.maxPasses === 4 && t.mode === 'play'
  const hints = demo || t.mode === 'wait' ? 'full' : prompts(hidden, one, faded, t.passes)
  const quiet = ghost && t.mode === 'play' && t.beat >= 8 && t.beat < 12
  const response = score ? feedback(score, phrase, tries - 1, lastEar) : undefined
  const noKeys = !!score && !score.matched && !score.extra
  const tryAudio = noKeys && !!book.preferences.audioId
  const firstHint = response?.action === 'ear' && !one && !lastEar && !loop
  const credit = (result: Score, ear: boolean, whole: boolean) => {
    setScore(result)
    if (!result.matched && !result.extra) {
      setPracticed(true)
      tutor({ result: undefined, lastLesson: l.id })
      return
    }
    setTries((n) => n + 1)
    setPracticed(true)
    setLastEar(ear)
    if (stage === 1) logAttempt(l.id, result, ear, whole && !inStudio && mission === undefined)
    tutor({ result, lastLesson: l.id })
  }
  useEffect(() => {
    if (stage < 2) machine.practiceMode(l.phrase.kind)
    else if (!member.length && !machine.seq.on) machine.mode(l.phrase.kind, true)
    if (!book.workTime[l.id] && stage === 0 && warm === 0) machine.setBpm(l.bpm)
    return () => {
      transport.stop()
      stopSpeech()
    }
  }, [])
  useEffect(() => {
    if (custom) {
      setScore(undefined)
      setRange(-1)
      setHidden(false)
    }
  }, [custom])
  const stop = () => {
    t.stop()
    setMistake(false)
    if (cap.recording) void cap.finish()
    else if (cap.mode === 'armed' || cap.mode === 'opening') cap.cancel()
  }
  const begin = async (
    mode: 'watch' | 'wait' | 'play',
    wrong = false,
    options: { phrase?: Phrase; byEar?: boolean; role?: boolean; record?: boolean } = {},
  ) => {
    if (cap.busy || !phrase.hits.length) return
    stopSpeech()
    engine.start()
    setOnlyAudio(false)
    setScore(undefined)
    setWaited(false)
    setMistake(wrong)
    const source = options.phrase ?? phrase
    const target = wrong ? contrast(source) : source
    machine.practiceMode(source.kind, standard)
    ui({ timer: true, recipe: undefined, step: 0 })
    if (options.byEar !== undefined) setHidden(options.byEar)
    const record = (options.record || recordPass) && mode === 'play'
    const useEar = options.byEar ?? hidden
    const repeat = loop && !record && mode === 'play'
    const fade = repeat && book.preferences.autoFade && !useEar
    const earPass = () => prompts(useEar, one, fade, t.passes) === 'ear'
    const whole = !custom && range === -1 && !options.phrase && target === l.phrase
    if (record) setRecordPass(false)
    if (record) {
      const ready = await cap.arm({
        lesson: l.id,
        project: l.project,
        guide: useEar ? 'By ear' : 'Cues',
        band: { backing: options.role ? 'both' : backing, genre, chordOffset: Math.max(0, range) },
        intent: l.tryIt,
        maxSeconds: maxSecs,
      })
      if (!ready) {
        notify(cap.error || 'Recording canceled')
        return
      }
    }
    const act = (zero: number) => {
      if (record && cap.options) {
        cap.options.practice = { beats: target.hits.map((h) => h.beat), ghost, bpm: machine.tempo, zero }
        cap.begin()
      }
    }
    t.start({
      mode,
      preRoll: record ? 0.21 : 0,
      phrase: target,
      bpm: machine.tempo,
      count: mode === 'play' ? 4 : 0,
      click: metronome,
      loop: repeat,
      maxPasses: repeat && book.preferences.autoFade ? 4 : undefined,
      chordOffset: Math.max(0, range),
      backing: options.role ? 'both' : backing,
      genre,
      ghost: ghost && mode === 'play',
      mistake: wrong,
      onStart: act,
      onPass: (result) => credit(result, earPass(), whole),
      onEnd: (result) => {
        if (record && cap.recording) void cap.finish()
        if (result && record && !result.matched && !result.extra) {
          setOnlyAudio(true)
          setPracticed(true)
          tutor({ result: undefined, lastLesson: l.id })
        } else if (result) credit(result, earPass(), whole)
        if (mode === 'wait') {
          setWaited(true)
          setRuns((n) => n + 1)
        }
        setMistake(false)
      },
    })
  }
  const create = async () => {
    if (doing || cap.busy) {
      stop()
      return
    }
    if (cap.preview) {
      panel('review')
      return
    }
    stopSpeech()
    engine.start()
    ui({ timer: true })
    if (
      !(await cap.arm({
        lesson: l.id,
        project: l.project,
        intent: prompt,
        guide: 'Free take',
        band: { backing, genre },
        tempo: machine.tempo,
        includeBacking: includeBacking && backing !== 'off',
        maxSeconds: maxSecs,
        name:
          l.title + ' · ' + (takeMode ? 'B' : 'A') + (member.length >= 2 ? ' ' + (member.length + 1) : ''),
      }))
    )
      return
    t.start({
      mode: 'jam',
      bpm: machine.tempo,
      phrase: { kind: machine.kind, beats: bars ? bars * 4 : (maxSecs * machine.tempo) / 60, hits: [] },
      click: metronome,
      count: 4,
      backing,
      genre,
      onStart: (zero) => {
        if (cap.options) cap.options.downbeat = zero
        cap.begin()
      },
      onEnd: () => {
        void cap.finish()
      },
    })
  }
  useEffect(() => {
    const toggle = () => {
      if (doing || cap.busy) stop()
      else if (isCreate) void create()
      else if (!isKeep && !practical && !arrangeStudy) void begin('play')
    }
    window.addEventListener('toggle-practice', toggle)
    return () => window.removeEventListener('toggle-practice', toggle)
  })
  const rescue = () => {
    if (!response) return
    if (tryAudio) {
      void begin('play', false, { record: true })
      return
    }
    if (firstHint) {
      setOne(true)
      void begin('play', false, { byEar: false })
      return
    }
    switch (response.action) {
      case 'find':
        void begin('wait')
        break
      case 'slower':
        machine.setBpm(machine.tempo * 0.8)
        void begin('play')
        break
      case 'ear':
        setOne(false)
        void begin('play', false, { byEar: true })
        break
      case 'create':
        goStage(2)
        break
      case 'again':
        if (lastEar) {
          setHidden(false)
          setOne(true)
        }
        void begin('play', false, { byEar: false })
        break
      case 'role':
      case 'simplify': {
        const role = response.action === 'role'
        const next = role
          ? {
              ...phrase,
              hits: Array.from({ length: Math.ceil(phrase.beats / 4) }, (_, i) => ({
                ...phrase.hits[0],
                beat: Math.min(i * 4 + 3, phrase.beats - 1),
              })),
            }
          : simplify(phrase, 'pulse')
        ui({ custom: next })
        setHidden(false)
        setOne(false)
        if (role) setBacking('both')
        void begin('play', false, { phrase: next, role })
        break
      }
    }
  }
  const move = () => {
    stop()
    if (stage === 0 && warm === 0) {
      setBook({ warm: 1 })
      ui({ custom: undefined, recipe: undefined })
    } else goStage(stage + 1)
  }
  const next = nextLesson(l.id)
  const finish = () => {
    progress(l.id, { finished: Date.now(), confidence, reflection: book.drafts[l.id] })
    setBook((s) => ({ practices: s.practices + 1, lastSession: l.id }))
    ui({ timer: false })
    setFinal(true)
  }
  let intro = first
    ? 'Let’s make a beat with just two sounds. Tap the kick and snare below to hear them.'
    : stage === 0
      ? warm === 1
        ? 'Keep a steady pulse, even when the click disappears.'
        : 'Find your starting sounds. Play the lit keys in order, with no rush.'
      : stage === 1
        ? l.idea
        : isCreate
          ? l.idea
          : 'Play back your work. What would you keep if you could only keep one thing?'
  let tip = first
    ? 'Try Z and X here. On your OP-1, find a low thud and a sharp crack in Drum mode. Match those keys in Connect. I’ll count you in.'
    : stage === 0
      ? warm === 1
        ? 'Play the same key four times per bar. The click drops out in bar three and returns in bar four. Keep your hand moving.'
        : 'Try the example twice. Keep your wrist loose and listen to the difference between the sounds.'
      : stage === 1
        ? l.tryIt
        : isCreate
          ? 'I’ll stay quiet while you play. Try a second take with one change, then listen to both.'
          : projects[l.project].probe
  if (demo) {
    intro = mistake ? 'Hear what changed.' : 'Listen first. I’ll play it once.'
    tip = mistake
      ? contrastHint(phrase)
      : 'Listen for the spaces. Can you hear where the pattern starts again?'
  }
  if (waited && !doing) {
    intro = mapRuns > 1 ? 'Let’s keep the clock moving this time.' : 'You found the keys.'
    tip = 'Now try the same sounds with a moving beat. Keep counting even if a note slips by.'
  }
  if (response && !doing) {
    intro = tryAudio
      ? 'I didn’t get any key presses. Let’s check your timing from the audio input you selected.'
      : firstHint
        ? 'You found the notes. Keep the pulse with just one clue per bar.'
        : response.text
    tip = tryAudio
      ? 'Record one pass after four clicks. You can hear it back and check the rhythm here before deciding whether to share it.'
      : ''
  }
  if (onlyAudio && !doing) {
    intro = 'Let’s check the rhythm from your recording.'
    tip =
      'I didn’t receive keyboard notes. Check the local timing estimate under your take, then choose whether you want to send me the sound.'
  }
  if (custom && !response && !doing && !onlyAudio) {
    intro = 'Here’s a phrase to try.'
    tip = 'Listen once and then play it back. Go back to the lesson whenever you like.'
  }
  const guided = t.phrase ?? phrase
  const sparse = useMemo(() => firstInBar(guided), [guided])
  const guide = {
    original: isCreate && (demo || game) ? guided : stage < 2 || custom ? phrase : undefined,
    phrase:
      isCreate && (demo || game)
        ? guided
        : stage < 2 || custom
          ? hints === 'one'
            ? sparse
            : guided
          : undefined,
    playing: demo || t.mode === 'play',
    beat: t.beat,
    targets: t.mode === 'wait' ? t.expected : undefined,
    mistake: mistake || t.options?.mistake,
    onlyFirst: hints === 'one',
    hide: hints === 'ear' || quiet || (hints === 'one' && t.mode === 'play' && t.beat % 4 >= 1),
    ...recipeGuide(recipe, step),
  }
  return (
    <main className="workspace">
      <div className="lesson-main">
        <div className="lesson-head">
          <div className="eyebrow">
            <span className="accent-dot" />
            Project {String(l.project + 1).padStart(2, '0')}
            <span className="slash">/</span>
            {l.advanced ? 'Deep dive' : 'Lesson'}{' '}
            {String(l.advanced ? l.order - 3 : l.order).padStart(2, '0')}
          </div>
          <div className="between title-row">
            <h1>
              <button onClick={() => navigate('course')} title="Choose a lesson">
                {l.title}
                <ChevronDown />
              </button>
            </h1>
            <SessionTimer id={l.id} />
          </div>
        </div>
        <nav className="stages" aria-label="Lesson stages">
          {stages.map((s, i) => (
            <button
              key={s.name}
              className={i === stage ? 'active' : i < stage ? 'passed' : ''}
              aria-current={stage === i ? 'step' : undefined}
              title={s.minutes + ' min'}
              onClick={() => goStage(i)}
            >
              <span>{i < stage ? <Check /> : i + 1}</span>
              {i === 1 && (inStudio || mission !== undefined) ? 'Try it' : s.name}
            </button>
          ))}
        </nav>
        {trade && <Trade key={trade.session} source={trade} />}
        {!recipe && (
          <div className="mobile-idea">
            <p>{first ? 'Low sound on 1 and 3. Sharp sound on 2 and 4.' : stage === 1 ? l.tryIt : intro}</p>
            <AskShortcut />
          </div>
        )}
        {!recipe && first && !doing && !score && (
          <div className="mobile-start row wrap">
            <button className="chip" onClick={() => arrangeLoop(1)}>
              Shape a loop
            </button>
            <button className="chip" onClick={() => navigate('jam', { jam: 'sample' })}>
              Use a sound
            </button>
          </div>
        )}
        {practical ? (
          <section className="card stack section-brief practical">
            <div className="eyebrow">Try it · {lab.label}</div>
            <h2>{l.skill}</h2>
            <p>{l.tryIt}</p>
            <StepExample lesson={l} />
            {recipe && (
              <Instrument guide={guide} hands={hands} onHands={setHands} onHelp={() => panel('controls')} />
            )}
            <div className="row wrap">
              <button className="btn primary" onClick={() => openLessonTool(l)}>
                Open {lab.label}
                <ArrowRight />
              </button>
              <button className="chip" onClick={() => showRecipe(l.recipe)}>
                <BookOpen />
                On my OP-1
              </button>
              <button className="text-link" onClick={() => playByHand(true)}>
                Practice the notes
                <Play />
              </button>
            </div>
            <div className="between wrap">
              <span className="micro">Your studio recordings stay with this lesson.</span>
              <button className="text-link" onClick={() => goStage(2)}>
                Make it yours
                <ArrowRight />
              </button>
            </div>
          </section>
        ) : arrangeStudy ? (
          <div className="card stack section-brief">
            {recipe && (
              <Instrument guide={guide} hands={hands} onHands={setHands} onHelp={() => panel('controls')} />
            )}
            <div className="eyebrow">Play with your own music</div>
            <h2>{l.tryIt}</h2>
            <p>{l.takeA}</p>
            <div className="row wrap">
              <button className="btn primary" onClick={() => arrangeLoop(mission, undefined, l.id)}>
                Open arrangement workshop
                <ArrowRight />
              </button>
              <button className="chip" onClick={() => goStage(2)}>
                I’ll play on hardware
              </button>
            </div>
            <button className="text-link" onClick={() => watch(l.clip)}>
              <Clapperboard />
              Hear an example
            </button>
          </div>
        ) : !isKeep ? (
          <div className="practice-board">
            <Instrument guide={guide} hands={hands} onHands={setHands} onHelp={() => panel('controls')} />
            <section className="practice-controls">
              {byHand && (
                <div className="between wrap">
                  <span className="micro">Note practice · independent of the studio task</span>
                  <button
                    className="text-link"
                    onClick={() => {
                      stop()
                      playByHand(false)
                    }}
                  >
                    Back to {lab.label}
                    <ArrowRight />
                  </button>
                </div>
              )}
              <div className="between lane-head">
                <div className="row">
                  <h3>
                    {custom
                      ? 'Custom practice'
                      : stage === 0
                        ? warm === 0
                          ? 'Meet the sounds'
                          : 'Keep the pulse'
                        : isCreate
                          ? 'Make a version'
                          : l.skill}
                  </h3>
                  {stage === 0 && !custom && <span className="badge">{warm + 1} of 2</span>}
                  {custom && (
                    <button
                      className="chip"
                      onClick={() => {
                        stop()
                        ui({ custom: undefined })
                        setScore(undefined)
                        machine.practiceMode(l.phrase.kind, standard)
                      }}
                    >
                      <XIcon /> Lesson
                    </button>
                  )}
                </div>
                <div className="row control-icons">
                  <button
                    className={'icon ' + (metronome ? 'active' : '')}
                    aria-label="Metronome"
                    aria-pressed={metronome}
                    title="Metronome"
                    disabled={doing}
                    onClick={() => setClick(!metronome)}
                  >
                    <Metronome />
                  </button>
                  {!isCreate && (
                    <button
                      className={'icon ' + (loop ? 'active' : '')}
                      aria-pressed={loop}
                      aria-label="Loop practice"
                      title="Loop practice"
                      disabled={doing}
                      onClick={() => setLoop(!loop)}
                    >
                      <Repeat2 />
                    </button>
                  )}
                  <Tempo />
                </div>
              </div>
              {backing === 'chords' && <Harmony practice={isCreate} />}
              {isCreate ? (
                <div className="creation">
                  <div className="segmented">
                    <button className={!takeMode ? 'selected' : ''} onClick={() => setTakeMode(0)}>
                      Take A
                    </button>
                    <button className={takeMode ? 'selected' : ''} onClick={() => setTakeMode(1)}>
                      Take B
                    </button>
                  </div>
                  <p>{prompt}</p>
                  {!inStudio && mission === undefined && (
                    <Invention
                      lesson={l}
                      last={member[0]}
                      band={{ backing, genre }}
                      onClose={() => {
                        requestAnimationFrame(() => {
                          recordButton.current?.focus()
                          recordButton.current?.scrollIntoView({ block: 'nearest' })
                        })
                      }}
                      buildBeat={l.project === 0 ? () => buildLessonBeat(l, takeMode) : undefined}
                    />
                  )}
                  <div className="row wrap">
                    <BackingPicker value={backing} set={setBacking} />
                    <select
                      className="select"
                      aria-label="Genre"
                      value={genre}
                      onChange={(e) => setGenre(+e.target.value)}
                    >
                      {genres.map((g, i) => (
                        <option key={g.name} value={i}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      aria-label="Recording length"
                      value={bars}
                      onChange={(e) => setBars(+e.target.value)}
                    >
                      {[4, 8, 16, 0].map((n) => (
                        <option key={n} value={n}>
                          {n ? n + ' bars' : 'Free length'}
                        </option>
                      ))}
                    </select>
                    <button
                      className="chip"
                      onClick={() =>
                        mission !== undefined
                          ? arrangeLoop(mission, undefined, l.id)
                          : openLessonTool(l, takeMode)
                      }
                    >
                      {mission !== undefined ? 'Shape your loop' : 'Open ' + lab.label}
                      <ArrowRight />
                    </button>
                  </div>
                  {backing !== 'off' && (
                    <label className="check small">
                      <input
                        type="checkbox"
                        checked={includeBacking}
                        disabled={cap.busy}
                        onChange={(e) => setInclude(e.target.checked)}
                      />
                      Record the backing too
                    </label>
                  )}
                  {game && (
                    <Lane
                      phrase={guided}
                      hidden={false}
                      firstOnly={false}
                      ghost={false}
                      score={t.score}
                      offset={offset}
                      onOffset={setOffset}
                    />
                  )}
                  <RecordingBar />
                </div>
              ) : (
                <Lane
                  phrase={phrase}
                  hidden={hints === 'ear'}
                  firstOnly={hints === 'one'}
                  ghost={ghost}
                  score={doing ? t.score : score}
                  offset={offset}
                  onOffset={setOffset}
                />
              )}
              {!isCreate &&
                !doing &&
                !!book.preferences.audioId &&
                !midi.input &&
                !noKeys &&
                !cap.preview && (
                  <div className="row wrap small">
                    <button
                      className="chip"
                      disabled={cap.busy}
                      onClick={() => begin('play', false, { record: true })}
                    >
                      <span className="rec-dot" />
                      Record audio pass
                    </button>
                    Audio input ready · four clicks, then play once.
                  </div>
                )}
              {loop && !isCreate && !recordPass && !t.options?.preRoll && (
                <div className="micro loop-note">
                  {game
                    ? 'Pass ' +
                      (t.passes + 1) +
                      ' · ' +
                      (hints === 'ear'
                        ? 'No lights'
                        : hints === 'one'
                          ? 'First hit of each bar'
                          : 'Full cues')
                    : book.preferences.autoFade
                      ? hidden
                        ? 'Four passes by ear.'
                        : one
                          ? 'Three passes with one hint per bar, then play by ear.'
                          : 'Two guided passes, then one hint per bar, then play by ear.'
                      : 'Loop practice'}
                </div>
              )}
              <div className="transport-row">
                <div className="row main-buttons">
                  {isCreate ? (
                    <button ref={recordButton} className="btn primary" onClick={create}>
                      {cap.busy || doing ? (
                        <>
                          <Square fill="currentColor" />
                          {cap.busy ? 'Stop take' : 'Stop playback'}
                        </>
                      ) : (
                        <>
                          <span className="rec-dot" />
                          Record take
                        </>
                      )}
                    </button>
                  ) : (
                    <>
                      <button
                        className="btn primary"
                        disabled={demo || cap.mode === 'opening'}
                        onClick={() => (game ? stop() : begin('play'))}
                      >
                        {game ? (
                          <>
                            <Square fill="currentColor" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play fill="currentColor" />
                            Start practice
                          </>
                        )}
                      </button>
                      <button
                        className="btn outline"
                        disabled={game}
                        onClick={() => (demo ? stop() : begin('watch'))}
                      >
                        {demo ? (
                          <>
                            <Square />
                            Stop demo
                          </>
                        ) : (
                          <>
                            <Volume2 />
                            Hear demo
                          </>
                        )}
                      </button>
                    </>
                  )}
                  {!isCreate && (
                    <button
                      className={'icon ' + (showOptions ? 'active' : '')}
                      title="Practice options"
                      aria-label="Practice options"
                      aria-expanded={showOptions}
                      onClick={() => setShowOptions(!showOptions)}
                    >
                      <SlidersHorizontal />
                    </button>
                  )}
                </div>
                <button className="text-link next" disabled={cap.busy || doing} onClick={move}>
                  {isCreate
                    ? 'Listen back'
                    : stage === 0 && !warm
                      ? 'Next warm-up'
                      : stage === 0
                        ? 'Play along'
                        : 'Make it yours'}
                  <ArrowRight />
                </button>
              </div>
              {showOptions && !isCreate && (
                <div className="practice-options">
                  <div className="row wrap">
                    <button disabled={doing} className="chip" onClick={() => begin('wait')}>
                      <Hand />
                      Wait for my keys
                    </button>
                    <button
                      disabled={doing}
                      className={'chip ' + (hidden ? 'on' : '')}
                      onClick={() => {
                        setOne(false)
                        setHidden(!hidden)
                      }}
                    >
                      {hidden ? <Eye /> : <EyeOff />}
                      {hidden ? 'Show hints' : 'Play by ear'}
                    </button>
                    <button
                      disabled={doing}
                      className="chip"
                      onClick={() => {
                        setHands(true)
                        void begin('watch', true)
                      }}
                    >
                      <RotateCcw />
                      Compare mistake
                    </button>
                    <button disabled={doing} className="chip" onClick={() => panel('timing')}>
                      <Timer />
                      Calibrate
                    </button>
                    <BackingPicker value={backing} set={setBacking} />
                    {base.beats > 4 && (
                      <select
                        className="select"
                        aria-label="Practice section"
                        value={range}
                        disabled={doing}
                        onChange={(e) => {
                          setRange(+e.target.value)
                          setScore(undefined)
                        }}
                      >
                        <option value={-1}>Whole phrase</option>
                        {Array.from({ length: Math.ceil(base.beats / 4) }, (_, i) => (
                          <option key={i} value={i * 4}>
                            Bar {i + 1}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={standard}
                      disabled={doing}
                      onChange={(e) => {
                        setStandard(e.target.checked)
                        machine.practiceMode(phrase.kind, e.target.checked)
                      }}
                    />
                    Use the lesson sound on the virtual OP-1
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={recordPass}
                      onChange={(e) => setRecordPass(e.target.checked)}
                    />
                    Record audio on my next pass for review
                  </label>
                  {recordPass && (
                    <>
                      {game && (
                        <Lane
                          phrase={guided}
                          hidden={false}
                          firstOnly={false}
                          ghost={false}
                          score={t.score}
                          offset={offset}
                          onOffset={setOffset}
                        />
                      )}
                      <RecordingBar />
                      <p className="micro">
                        For timing from audio, use a direct input or headphones. A mic can pick up the
                        click. The estimate uses attacks and cannot check pitch.
                      </p>
                    </>
                  )}
                </div>
              )}
            </section>
          </div>
        ) : (
          <section className="finish-card card">
            <div className="eyebrow">{final ? 'Session complete' : 'Your recordings'}</div>
            <h2>{final ? 'That’s a wrap.' : 'Choose your keeper'}</h2>
            {cap.preview && <TakePreview />}
            {member.length ? (
              <>
                <TakeList takes={member} compare />
                <button
                  className="chip"
                  onClick={() => arrangeLoop(1, member.find((v) => v.keeper)?.id ?? member[0].id)}
                >
                  Turn this loop into a song
                  <ArrowRight />
                </button>
              </>
            ) : (
              <p>
                You can finish a session you played on hardware. Add a note about the sound you want to
                remember, or go back and record a take.
              </p>
            )}
            {!final ? (
              <>
                <label className="field">
                  What would you try next?
                  <textarea
                    value={book.drafts[l.id] ?? ''}
                    placeholder="Next time, I want to…"
                    onChange={(e) => setBook({ drafts: { ...book.drafts, [l.id]: e.target.value } })}
                  />
                </label>
                <div className="row wrap">
                  {(['again', 'ready'] as const).map((x, i) => (
                    <button
                      key={x}
                      className={'chip ' + (confidence === x ? 'on' : '')}
                      onClick={() => setConfidence(x)}
                    >
                      {i ? 'Ready to move on' : 'Revisit this'}
                    </button>
                  ))}
                </div>
                <button className="btn primary" onClick={finish}>
                  Finish session
                  <Check />
                </button>
              </>
            ) : (
              <>
                <p>
                  {confidence === 'again'
                    ? 'Next time, try this with one small change.'
                    : 'When you’re ready, use today’s idea in a new way.'}
                </p>
                {confidence !== 'again' && course.every((item) => book.history[item.id]?.finished) ? (
                  <button className="btn ink" onClick={() => openPiece()}>
                    Start a new musical challenge
                    <ArrowRight />
                  </button>
                ) : (
                  <button className="btn ink" onClick={() => study(confidence === 'again' ? l : next)}>
                    {confidence === 'again' ? 'Revisit ' + l.title : next.title}
                    <ArrowRight />
                  </button>
                )}
                <button className="btn outline" onClick={() => navigate('jam')}>
                  Keep jamming
                </button>
                <button
                  className="chip"
                  onClick={() => navigate('jam', { jam: 'ear', earTask: earTask(l) })}
                >
                  Try it by ear
                </button>
                <button className="chip" onClick={() => openPiece()}>
                  {book.piece ? 'Continue my piece' : 'Make an independent piece'}
                </button>
              </>
            )}
          </section>
        )}
        {!isKeep && cap.preview && <TakePreview />}
        {!isKeep && (
          <div className="lesson-links">
            <button onClick={() => showRecipe(l.recipe)}>
              <BookOpen />
              {recipes[l.recipe].title}
              <ChevronRight />
            </button>
            <button onClick={() => watch(l.clip)}>
              <Clapperboard />
              {clips[l.clip].by}
              <ChevronRight />
            </button>
            {l.technique && (
              <button onClick={() => panel('camera')}>
                <Camera />
                Check my hands
                <ChevronRight />
              </button>
            )}
          </div>
        )}
      </div>
      <Coach
        intro={trade ? 'I’ll leave you room to answer. Try one version, then listen back.' : intro}
        tip={trade ? '' : tip}
        first={!trade && first && !response && !demo}
        recipe={l.recipe}
      >
        {!trade && first && !doing && !score && (
          <div className="start-from">
            <span>Already have something?</span>
            <button onClick={() => arrangeLoop(1)}>
              I have a loop
              <ChevronRight />
            </button>
            <button onClick={() => navigate('jam', { jam: 'sample' })}>
              I have an odd sound
              <ChevronRight />
            </button>
          </div>
        )}
        {t.mode === 'wait' && (
          <p>{t.waitMiss || 'The next note waits for you. No timing is measured here.'}</p>
        )}
        {score && !doing && response && (
          <>
            {!noKeys && <TimingReport score={score} />}
            <button className="btn ink small" onClick={rescue}>
              {tryAudio ? 'Record audio pass' : firstHint ? 'Try first hit only' : response.label}
              <ArrowRight />
            </button>
          </>
        )}
        {l.technique && !score && !doing && stage === 1 && (
          <button className="chip" onClick={() => panel('camera')}>
            <Camera />
            Optional hand check
          </button>
        )}
        {stage === 1 && practiced && !doing && (
          <button className="clip-link" onClick={() => watch(l.clip)}>
            <Clapperboard />
            Try a video workshop
          </button>
        )}
        {isCreate && l.project === 1 && (
          <button className="chip" onClick={() => panel('sample')}>
            <AudioLines />
            Open sampler
          </button>
        )}
      </Coach>
    </main>
  )
}
function XIcon() {
  return <RotateCcw />
}
