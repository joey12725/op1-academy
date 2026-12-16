import { RunStrip, SectionPractice } from '../lessons/SectionPractice'
import {
  type PracticeSection,
  performanceBars,
  phraseWindow,
  sectionPlan,
  sectionRange,
  transitionTip,
} from '../lessons/sections'
import { KeepPlaying } from '../lessons/ContinueSong'
import { ShapeSong } from '../lessons/ShapeSong'
import { PlayBand, type PracticeMix } from '../lessons/SongParts'
import { pulseGrid, silentBar } from '../lib/meter'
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
import { simulatedInput } from '../audio/simulatedInput'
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

import { useShelf } from '../lessons/shelf'
import { myLessons, reviewStudy } from '../lessons/launch'
import { Performance, ReturnToVersion } from '../lessons/Performance'
import { VersionButton, useSongRun } from '../lessons/ReplayVersion'
import { TryReturn } from '../lessons/TryReturn'
import { preferredLoop } from '../lessons/returnPair'
import { SampleStudy } from '../lessons/SampleStudy'
import { ListenFirst, PersonalCreative } from '../lessons/Creative'
import { StudyLink } from '../lessons/StudyLink'
import { schoolPatch } from '../lessons/passage'
import { needsEarCheck, studyTempo } from '../lessons/types'
export function Practice() {
  useShelf((s) => s.studies)
  const id = useBook((s) => s.lessonId),
    lesson = lessonById(id)
  const stage = useBook((s) => s.stage),
    warm = useBook((s) => s.warm)
  const recall = useUI((s) => s.recall)
  if (id.startsWith('my-') && !lesson.personal)
    return (
      <main className="page stack">
        <h1>Saved lesson unavailable</h1>
        <p>Restore your backup in My takes, or choose a different lesson.</p>
        <div className="row">
          <button className="btn" onClick={myLessons}>
            My lessons
          </button>
          <button className="chip" onClick={() => navigate('course')}>
            Course
          </button>
        </div>
      </main>
    )
  if (recall === id) return <Revisit lesson={lesson} />
  return (
    <SessionMix
      key={lesson.id + '-' + (lesson.personal?.savedAt ?? '')}
      lesson={lesson}
      stage={stage}
      warm={warm}
    />
  )
}

type StageProps = { lesson: Lesson; stage: number; warm: number }

function SessionMix(props: StageProps) {
  // Keep the learner's balance when going from the demo to a recording.
  // Each stage still gets fresh transport, count-in and assessment state.
  const [songMix, setSongMix] = useState<PracticeMix>(() => ({
    level: 0.58,
    parts: props.lesson.personal?.source.companions?.map((p) => p.part) ?? [],
  }))
  return <Study key={props.stage + '-' + props.warm} {...props} songMix={songMix} setSongMix={setSongMix} />
}

function Study({
  lesson: l,
  stage,
  warm,
  songMix,
  setSongMix,
}: StageProps & {
  songMix: PracticeMix
  setSongMix: (mix: PracticeMix) => void
}) {
  const { recipe, step, custom, trade, performance: performing } = useUI()
  const personal = l.personal
  const performance = useSongRun(
    performing?.lesson === l.id && !performing.drill && stage === 2 && !custom && !trade
      ? personal
      : undefined,
  )
  const unchecked = !!(personal && needsEarCheck(personal) && !personal.matchedAt)
  const sampling = !!personal && l.project === 1
  const creative = sampling || personal?.role === 'Sound' || personal?.role === 'Arrangement'
  const [found, showKeys] = useState(false)
  const firstListen = !!personal && stage === 0 && warm === 0 && !found && !custom && !recipe
  const preset = personal ? schoolPatch(personal.target) : undefined
  const recordButton = useRef<HTMLButtonElement>(null)
  const [hands, setHands] = useState(getBook().preferences.handHints)
  const [mistake, setMistake] = useState(false)
  const [metronome, setClick] = useState(true)
  const grid = pulseGrid(l.phrase.meter)
  const companions = personal?.source.companions
  const join = personal && !custom && !creative ? sectionPlan(personal) : undefined
  const [section, setSection] = useState<PracticeSection>(() =>
    join && stage === 1 ? (join.repeated || performing?.drill === l.id ? 'join' : 'B') : -1,
  )
  const { from: range, beats: span } = sectionRange(section, grid.bar, join)
  const fromScore = personal?.source.kind === 'midi' || personal?.source.kind === 'score'
  const songControls = !!companions && !custom && (stage === 1 || stage === 2)
  const song = useMemo(
    () =>
      songControls && !songMix.muted && songMix.parts.length
        ? { lesson: l.id, parts: songMix.parts, level: songMix.level, offset: Math.max(0, range) }
        : undefined,
    [songMix, songControls, range, l.id],
  )
  const [backing, setBacking] = useState<Backing>(
    !grid.common || !!companions || fromScore
      ? 'off'
      : l.id === 'p3-8' && stage >= 1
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
  const [includeBacking, setInclude] = useState(!companions && !fromScore)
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
  const songBars = companions || fromScore ? Math.max(1, Math.round(l.phrase.beats / grid.bar)) : 0
  const [bars, setBars] = useState(() =>
    join ? performanceBars(join, machine.tempo) : songBars || (l.project === 5 ? 0 : 4),
  )
  const [genre, setGenre] = useState(l.genre)
  useEffect(() => {
    tutor({ band: { backing, genre, song } })
    return () => {
      tutor({ band: undefined })
    }
  }, [backing, genre, song])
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
  const formerIds =
    personal && stage === 3
      ? new Set(
          useShelf
            .getState()
            .studies.filter((s) => s.family === personal.family && s.version < personal.version)
            .map((s) => s.id),
        )
      : undefined
  const former = formerIds ? book.takes.filter((t) => formerIds.has(t.lesson)) : []
  const prompt = takeMode === 0 ? l.takeA : l.takeB
  const maxSecs = l.project === 5 || join ? 120 : 90
  const base = useMemo(() => custom ?? (stage === 0 ? warmup(l, warm) : l.phrase), [l, warm, custom, stage])
  const phrase = useMemo(() => phraseWindow(base, range, span), [base, range, span])
  const chooseSection = (next: PracticeSection) => {
    setSection(next)
    setScore(undefined)
    setOffset(0)
    setTries(0)
    setHidden(false)
    setOne(false)
    if (next === 'join') setLoop(!book.preferences.audioId || !!midi.input)
    else if (next === -1 && join) setLoop(false)
  }
  const joinTip =
    score &&
    join &&
    !unchecked &&
    section !== 'B' &&
    section !== 'A' &&
    (section === 'join' || section === -1)
      ? transitionTip(phrase, join.split - Math.max(0, range), score)
      : undefined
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
  const hints = t.mode === 'wait' || (demo && mistake) ? 'full' : prompts(hidden, one, faded, t.passes)
  const quiet = ghost && t.mode === 'play' && silentBar(t.beat, grid.bar)
  const resultAdvice = score ? feedback(score, phrase, tries - 1, lastEar) : undefined
  const response =
    join && section !== -1 && resultAdvice?.action === 'create'
      ? {
          ...resultAdvice,
          text:
            section === 'join'
              ? 'You carried the change by ear. Start at the beginning now, and play through the ending.'
              : 'You know that section by ear. Try the last bar of A into the beginning of B.',
          label: section === 'join' ? 'Play through once' : 'Practice the transition',
        }
      : resultAdvice
  const noKeys = !!score && !score.matched && !score.extra
  const testSignal = simulatedInput(book.preferences.audioId)
  const tryAudio = noKeys && !!book.preferences.audioId && !testSignal
  const firstHint = response?.action === 'ear' && !one && !lastEar && !loop
  const credit = (result: Score, ear: boolean, whole: boolean) => {
    if (unchecked || creative) {
      setPracticed(true)
      tutor({ result: undefined, lastLesson: l.id })
      return
    }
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
    if (personal && preset && stage < 3)
      machine.prepareStudy(personal.id + '-' + personal.savedAt, l.phrase.kind, preset)
    else if (stage < 2) machine.practiceMode(l.phrase.kind, true)
    else if (!member.length && !machine.seq.on) machine.mode(l.phrase.kind, true)
    if (!book.workTime[l.id] && stage === 0 && warm === 0)
      machine.setBpm(personal ? studyTempo(personal) : l.bpm)
    return () => {
      transport.stop()
      stopSpeech()
    }
  }, [])
  useEffect(() => {
    if (custom) {
      setScore(undefined)
      setSection(-1)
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
    window.dispatchEvent(new Event('stop-players'))
    stopSpeech()
    engine.start()
    setOnlyAudio(false)
    setScore(undefined)
    setWaited(false)
    setMistake(wrong)
    const source = options.phrase ?? phrase
    const target = wrong ? contrast(source) : source
    if (personal && preset && standard && source.kind === l.phrase.kind)
      machine.prepareStudy(personal.id + '-' + personal.savedAt, l.phrase.kind, preset)
    else machine.practiceMode(source.kind, standard)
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
        band: {
          song,
          backing: options.role && !songControls ? 'both' : backing,
          genre,
          chordOffset: Math.max(0, range),
        },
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
        cap.options.practice = {
          beats: target.hits.map((h) => h.beat),
          ghost,
          bar: grid.bar,
          bpm: machine.tempo,
          zero,
        }
        cap.begin()
      }
    }
    t.start({
      mode,
      preRoll: record ? 0.21 : 0,
      phrase: target,
      bpm: machine.tempo,
      count: mode === 'play' ? pulseGrid(target.meter).bar : 0,
      click: metronome,
      loop: repeat,
      countBetween: !!join && section === 'join' && repeat,
      maxPasses: repeat && book.preferences.autoFade ? 4 : undefined,
      chordOffset: Math.max(0, range),
      song,
      backing: options.role && !songControls ? 'both' : backing,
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
    window.dispatchEvent(new Event('stop-players'))
    stopSpeech()
    engine.start()
    ui({ timer: true })
    if (
      !(await cap.arm({
        lesson: l.id,
        project: l.project,
        intent: prompt,
        guide: 'Free take',
        band: { backing, genre, song },
        tempo: machine.tempo,
        includeBacking: includeBacking && (!!song || backing !== 'off'),
        maxSeconds: maxSecs,
        name:
          l.title + ' · ' + (takeMode ? 'B' : 'A') + (member.length >= 2 ? ' ' + (member.length + 1) : ''),
      }))
    )
      return
    t.start({
      mode: 'jam',
      bpm: machine.tempo,
      phrase: {
        kind: machine.kind,
        meter: l.phrase.meter,
        beats: bars ? bars * grid.bar : (maxSecs * machine.tempo) / 60,
        hits: [],
      },
      click: metronome,
      count: grid.bar,
      backing,
      song,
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
      else if (
        !firstListen &&
        !isKeep &&
        !practical &&
        !arrangeStudy &&
        !(creative && stage === 1 && !byHand && !custom)
      )
        void begin('play')
    }
    if (performance) return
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
        if (join && section !== -1) chooseSection(section === 'join' ? -1 : 'join')
        else goStage(2)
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
        const role = response.action === 'role' && grid.common && !songControls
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
        ? 'Play the same key ' +
          grid.count +
          ' times per bar. The click drops out in bar three and returns in bar four. Keep your hand moving.'
        : 'Try the example twice. Keep your wrist loose and listen to the difference between the sounds.'
      : stage === 1
        ? l.tryIt
        : isCreate
          ? 'I’ll stay quiet while you play. Try a second take with one change, then listen to both.'
          : (personal?.outline.transfer ?? projects[l.project].probe)
  if (personal && stage === 0 && warm === 0) {
    intro = personal.outline.listen
    tip = 'Try the two starting keys below, then hum the sound you want to carry into your take.'
  }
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
      ? 'Record one pass after the count-in. You can hear it back and check the rhythm here before deciding whether to share it.'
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
  if (firstListen && personal) {
    intro =
      l.phrase.kind === 'drum'
        ? 'Try to find the beat you’d move to. You can use one finger for all the sounds.'
        : 'Let’s find the rhythm first. Listen once and hum along, even if you miss the pitches.'
    tip = 'Tap along, then play your taps back. You can always hear the phrase again.'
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
    blind: hints === 'ear' && stage < 2,
    hide:
      hints === 'ear' || quiet || (hints === 'one' && t.mode === 'play' && t.beat % grid.bar >= grid.pulse),
    ...recipeGuide(recipe, step),
  }
  return (
    <main className="workspace">
      <div className="lesson-main">
        <div className="lesson-head">
          <div className="eyebrow">
            <span className="accent-dot" />
            {personal ? (
              <>
                My lessons <span className="slash">/</span> {personal.role} · v{personal.version}
              </>
            ) : (
              <>
                Project {String(l.project + 1).padStart(2, '0')}
                <span className="slash">/</span>
                {l.advanced ? 'Deep dive' : 'Lesson'}{' '}
                {String(l.advanced ? l.order - 3 : l.order).padStart(2, '0')}
              </>
            )}
          </div>
          <div className="between title-row">
            <h1>
              <button onClick={() => (personal ? myLessons() : navigate('course'))} title="Choose a lesson">
                {performance && personal
                  ? personal.source.title.replace(/\.midi?$/i, '') +
                    ' · ' +
                    Math.round(performance.target.beats / performance.bar) +
                    ' bars'
                  : l.title}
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
              {i === 1 && (inStudio || creative || mission !== undefined) ? 'Try it' : s.name}
            </button>
          ))}
        </nav>
        {personal && !firstListen && <StudyLink record={personal} stage={stage} />}
        {trade && <Trade key={trade.session} source={trade} />}
        {!recipe && !firstListen && (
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
        {firstListen && personal ? (
          <ListenFirst record={personal} ready={() => showKeys(true)} />
        ) : creative && personal && stage === 1 && !custom && !byHand ? (
          <div className="practice-board">
            <Instrument
              guide={{ ...guide, phrase: undefined, original: undefined, hide: true }}
              hands={hands}
              onHands={setHands}
              onHelp={() => panel('controls')}
            />
            {sampling ? (
              <SampleStudy record={personal} notes={() => playByHand(true)} />
            ) : (
              <PersonalCreative record={personal} notes={() => playByHand(true)} />
            )}
          </div>
        ) : practical ? (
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
        ) : performance && personal ? (
          <div className="practice-board">
            <Instrument
              guide={{ ...guide, phrase: undefined, original: undefined, hide: true }}
              hands={hands}
              onHands={setHands}
              onHelp={() => panel('controls')}
            />
            <Performance
              key={performing?.restore ?? 0}
              record={personal}
              run={performance}
              initial={songMix}
              project={l.project}
            />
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
                    Back to {creative ? personal?.role : lab.label}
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
                        machine.practiceMode(l.phrase.kind, standard, preset)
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
              {join && stage === 1 && (
                <SectionPractice
                  plan={join}
                  which={section}
                  choose={chooseSection}
                  disabled={doing || cap.busy}
                  tip={joinTip}
                />
              )}
              {personal && stage === 1 && performing?.drill === l.id && (
                <ReturnToVersion id={performing.lesson} disabled={doing || cap.busy} />
              )}
              {songControls && (
                <PlayBand
                  parts={companions}
                  settings={songMix}
                  set={setSongMix}
                  disabled={doing || cap.busy}
                />
              )}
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
                  {join && personal && <VersionButton record={personal} disabled={doing || cap.busy} />}
                  {join && (
                    <RunStrip
                      p={join}
                      bars={bars}
                      position={doing && t.mode === 'jam' ? t.beat : undefined}
                      change={takeMode === 1}
                    />
                  )}
                  {!inStudio && mission === undefined && (
                    <Invention
                      lesson={l}
                      last={member[0]}
                      band={{ backing, genre, song }}
                      onClose={() => {
                        requestAnimationFrame(() => {
                          recordButton.current?.focus()
                          recordButton.current?.scrollIntoView({ block: 'nearest' })
                        })
                      }}
                      buildBeat={
                        !personal && l.project === 0 ? () => buildLessonBeat(l, takeMode) : undefined
                      }
                    />
                  )}
                  <div className="row wrap">
                    {songControls ? null : grid.common ? (
                      <BackingPicker value={backing} set={setBacking} />
                    ) : (
                      <span className="small">
                        {l.phrase.meter} · {grid.count} pulses per bar
                      </span>
                    )}
                    {grid.common && !songControls && (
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
                    )}
                    <select
                      className="select"
                      aria-label="Recording length"
                      value={bars}
                      onChange={(e) => setBars(+e.target.value)}
                    >
                      {(songBars
                        ? [
                            ...new Set([
                              songBars,
                              songBars * 2,
                              ...(join ? [performanceBars(join, machine.tempo), bars] : []),
                              4,
                              8,
                              16,
                              0,
                            ]),
                          ].filter((n) => n <= 32)
                        : [4, 8, 16, 0]
                      ).map((n) => (
                        <option key={n} value={n}>
                          {n
                            ? n + (n === 1 ? ' bar' : ' bars') + (n === songBars ? ' · one pass' : '')
                            : 'Free length'}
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
                  {(song || backing !== 'off') && (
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
                      score={unchecked || creative ? undefined : t.score}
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
                  score={unchecked || creative ? undefined : doing ? t.score : score}
                  offset={offset}
                  onOffset={setOffset}
                />
              )}
              {!isCreate &&
                !doing &&
                !!book.preferences.audioId &&
                !testSignal &&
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
              {!isCreate && !doing && testSignal && (
                <button className="mini-link" onClick={() => panel('connect')}>
                  Simulated input · {testSignal.name} · Change input to record your playing
                </button>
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
                    {songControls ? null : grid.common ? (
                      <BackingPicker value={backing} set={setBacking} />
                    ) : (
                      <span className="small">
                        {l.phrase.meter} · {grid.count} pulses per bar
                      </span>
                    )}
                    {base.beats > grid.bar && (
                      <select
                        className="select"
                        aria-label="Practice section"
                        value={section}
                        disabled={doing}
                        onChange={(e) => {
                          const v = e.target.value
                          chooseSection(v === 'A' || v === 'B' || v === 'join' ? v : +v)
                        }}
                      >
                        <option value={-1}>Whole phrase</option>
                        {join && stage === 1 && (
                          <>
                            {join.hasA && <option value="A">A alone</option>}
                            <option value="B">B alone</option>
                            <option value="join">Loop the join</option>
                          </>
                        )}
                        {Array.from({ length: Math.ceil(base.beats / grid.bar) }, (_, i) => (
                          <option
                            key={i}
                            value={i * grid.bar}
                            disabled={
                              !base.hits.some((h) => h.beat >= i * grid.bar && h.beat < (i + 1) * grid.bar)
                            }
                          >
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
                        machine.practiceMode(phrase.kind, e.target.checked, preset)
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
                          score={unchecked || creative ? undefined : t.score}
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
                {personal && <TryReturn takes={book.takes} lesson={l.id} />}
                {!companions && preferredLoop(member) && (
                  <button className="chip" onClick={() => arrangeLoop(1, preferredLoop(member)?.id)}>
                    Turn this loop into a song
                    <ArrowRight />
                  </button>
                )}
              </>
            ) : (
              <p>
                You can finish a session you played on hardware. Add a note about the sound you want to
                remember, or go back and record a take.
              </p>
            )}
            {personal && (
              <div className="row wrap">
                <VersionButton record={personal} disabled={doing || cap.busy} />
                <KeepPlaying record={personal} />
              </div>
            )}
            {personal && companions && <ShapeSong record={personal} takes={member} />}
            {former.length > 0 && (
              <details>
                <summary>
                  Earlier versions · {former.length} {former.length === 1 ? 'take' : 'takes'}
                </summary>
                <TakeList takes={former} compare />
              </details>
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
                {personal && confidence !== 'again' ? (
                  <button className="btn ink" onClick={myLessons}>
                    My lessons <ArrowRight />
                  </button>
                ) : confidence !== 'again' && course.every((item) => book.history[item.id]?.finished) ? (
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
            <button onClick={() => (personal ? reviewStudy(l.id) : watch(l.clip))}>
              <Clapperboard />
              {personal ? 'Reference & notes' : clips[l.clip].by}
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
        {!personal && stage === 1 && practiced && !doing && (
          <button className="clip-link" onClick={() => watch(l.clip)}>
            <Clapperboard />
            Try a video workshop
          </button>
        )}
        {isCreate && l.project === 1 && (
          <button className="chip" onClick={() => panel('sample')}>
            <AudioLines />
            Sampler settings
          </button>
        )}
      </Coach>
    </main>
  )
}
function XIcon() {
  return <RotateCcw />
}
