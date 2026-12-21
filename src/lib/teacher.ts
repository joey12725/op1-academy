import type { HardwareContent } from '../instrument/hardwareDemo'
import { handRequest, previousShow } from './handShow'
import { api } from './api'
export { api }
import { create } from 'zustand'
import { type Turn, type TradeReply, tradeRequest, variations } from '../course/trade'
import { getBook, type Accompaniment } from './progress'
import type { KeyClip } from './keyHistory'
import { engine } from '../audio/engine'
import { pcmRecorder } from '../audio/pcm'
import { capture, captureError, makeRecorder, openInput, stopTracks, type Take } from '../audio/record'
import { useVisual } from '../instrument/preferences'
import { machine } from '../instrument/machine'
import { recentDisplays, validNextScreens } from '../instrument/walkthrough'
import { validVisual, type ScreenSpec } from '../instrument/movie'
import { midi } from './midi'
import { transport } from './transport'
import { lessonById, stages } from '../course/course'
import { type SeqName } from '../instrument/sequencers'
import { useDesk, audibleGrid, jumpTo } from '../studio/state'
import { compactBeat, proposeBeat, type BeatOffer, type GrooveRequest } from './proposals'
import { useUI, notify, panel, ui, showRecipe, navigate, arrangeLoop, type JamTool } from './ui'
import { chatFingering } from './handPlan'
import { type Phrase } from './music'
import { type RecipeId, recipes } from '../course/recipes'
import type { Score } from './scoring'
import { accountHeaders, hosted, read, write } from './storage'
import { pairMedia, type PairAudio } from '../audio/compare'
import { motionWindow } from './motion.mjs'
import {
  mediaForReview,
  extractFrames,
  excerptMeta,
  type ReviewRange,
  type CameraFrame,
} from '../audio/signal'
export type ProviderStatus = {
  teacher: boolean
  model: string
  mode: 'api' | 'chatgpt'
  speech: boolean
  cleanup: boolean
  transcription: boolean
  endpoint: string
  apiModel: string
  audioCapable: boolean
  cleanupModel: string
  transcriptionModel: string
  sendSpeech: boolean
  voiceId: string
  active?: string
  accounts: { id: string; label: string; connected: boolean }[]
  user?: string
  canSignIn?: boolean
  voice?: string
  hasKey?: boolean
  hasAccount?: boolean
  audio: boolean
  status?: string
}
export type Suggestion = { label: string; band?: Accompaniment } & (
  | {
      type: 'demo' | 'recipe' | 'tempo' | 'practice'
      phrase?: Phrase
      technique?: boolean
      recipe?: RecipeId
      bpm?: number
    }
  | { type: 'studio'; tool: JamTool; sequence?: SeqName; tab?: 'engine' | 'envelope' | 'effect' | 'lfo' }
  | ({ type: 'groove'; offer?: BeatOffer } & GrooveRequest)
)
export type ChatMessage = {
  hardware?: HardwareContent
  showHands?: boolean
  showIssue?: string
  studyId?: string
  panelLoop?: import('../instrument/screenFilm').PanelLoop
  references?: string[]
  role: 'student' | 'coach'
  text: string
  tone?: string
  action?: Suggestion
  visual?: ScreenSpec
  nextScreens?: ScreenSpec[]
  source?: string
  example?: { phrase: Phrase; bpm: number; change?: string }
  movement?: { take: string; start: number; end: number }
}
type TutorState = {
  config?: ProviderStatus
  messages: Record<string, ChatMessage[]>
  busy: boolean
  inspecting?: string
  error: string
  talking: boolean
  speaking: boolean
  transcribing: boolean
  draft: string
  band?: Accompaniment
  result?: Score
  lastLesson?: string
  mic?: MediaStream
  recorder?: ReturnType<typeof makeRecorder>
}
// Normalize only once at the chat boundary. Play/Stop uses the identity
// of the same phrase object, even across re-renders and subsequent replies.
function prepareReply(message: ChatMessage) {
  const { action, example } = message
  if (action && 'phrase' in action && action.phrase)
    action.phrase = chatFingering(action.phrase, action.technique)
  if (example?.phrase) example.phrase = chatFingering(example.phrase)
}
function storedChat() {
  const saved = read<Record<string, ChatMessage[]>>('dialogue', {})
  for (const thread of Object.values(saved)) {
    if (Array.isArray(thread)) for (const m of thread) if (m?.role === 'coach') prepareReply(m)
  }
  return saved
}
export const useTutor = create<TutorState>(() => ({
  messages: storedChat(),
  busy: false,
  error: '',
  talking: false,
  speaking: false,
  transcribing: false,
  draft: '',
}))
export const tutor = useTutor.setState
export function threadKey() {
  const { page, workshop, arrangeLesson } = useUI.getState()
  return page === 'jam' ? (workshop?.id ?? arrangeLesson ?? 'jam') : getBook().lessonId
}
export async function checkProviders() {
  try {
    const config = await api<ProviderStatus>('status')
    tutor({ config })
    return config
  } catch {
    tutor({ config: undefined })
    return undefined
  }
}
let speaking: HTMLAudioElement | undefined
let speechTicket = 0
let speechRequest: AbortController | undefined
let micOpening = false
let voiceAbort: AbortController | undefined, request: AbortController | undefined
const quiet = new Set<string>()
export function quietForMusic(source: string, playing: boolean) {
  if (playing) {
    quiet.add(source)
    if (useTutor.getState().speaking) stopSpeech()
  } else quiet.delete(source)
}
export function canSpeak() {
  return (
    !quiet.size &&
    !transport.live &&
    !capture.busy &&
    !machine.tape.playing &&
    !machine.running &&
    !machine.keys.size &&
    !engine.playingBuffers &&
    !engine.liveNotes &&
    !useTutor.getState().talking &&
    !Array.from(document.querySelectorAll<HTMLMediaElement>('audio,video')).some((a) => !a.paused)
  )
}
export function stopSpeech() {
  voiceAbort?.abort()
  speaking?.pause()
  if (speaking) URL.revokeObjectURL(speaking.src)
  speaking = undefined
  tutor({ speaking: false })
}
export async function say(text: string, tone = 'warmly', automatic = false) {
  stopSpeech()
  if (!useTutor.getState().config?.speech) {
    panel('settings')
    return
  }
  const controller = new AbortController()
  voiceAbort = controller
  tutor({ speaking: true })
  try {
    const r = await fetch('/api/speech', {
      method: 'POST',
      headers: { 'X-Academy': '1', ...accountHeaders(), 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({ text, tone }),
    })
    if (!r.ok) throw new Error((await r.json()).error ?? 'Voice is unavailable.')
    const blob = await r.blob()
    if (controller.signal.aborted) return
    if (automatic && !canSpeak()) {
      stopSpeech()
      return
    }
    speaking = new Audio(URL.createObjectURL(blob))
    speaking.volume = getBook().preferences.volume
    speaking.onended = stopSpeech
    speaking.onerror = stopSpeech
    await speaking.play()
  } catch (e) {
    if (!controller.signal.aborted) {
      notify((e as Error).message)
      stopSpeech()
    }
  }
}
export function cancelSpeechInput() {
  clearTimeout(autoStop)
  speechTicket++
  micOpening = false
  speechRequest?.abort()
  const { mic, recorder } = useTutor.getState()
  if (recorder) void recorder.stop().catch(() => {})
  stopTracks(mic)
  tutor({ mic: undefined, recorder: undefined, talking: false, transcribing: false })
}
let autoStop: ReturnType<typeof setTimeout>
export async function dictate() {
  const state = useTutor.getState()
  if (micOpening || state.transcribing) return
  const token = ++speechTicket
  if (!state.config?.transcription) {
    panel('settings')
    return
  }
  stopSpeech()
  try {
    if (state.talking && state.recorder) {
      clearTimeout(autoStop)
      tutor({ talking: false, transcribing: true })
      const audio = await state.recorder.stop()
      stopTracks(state.mic)
      if (token !== speechTicket) return
      tutor({ mic: undefined, recorder: undefined })
      const form = new FormData()
      form.set(
        'file',
        audio,
        audio.type.includes('mp4')
          ? 'question.m4a'
          : audio.type.includes('wav')
            ? 'question.wav'
            : 'question.webm',
      )
      form.set('cleanup', String(getBook().preferences.cleanup))
      speechRequest = new AbortController()
      const r = await api<{ text: string }>('transcribe', form, speechRequest.signal)
      if (token !== speechTicket) return
      tutor({ draft: (state.draft + ' ' + r.text).trim(), transcribing: false })
      return
    }
    micOpening = true
    const stream = await openInput(getBook().preferences.micId, 'voice')
    if (token !== speechTicket) {
      stopTracks(stream)
      return
    }
    micOpening = false
    tutor({ mic: stream })
    const rec = window.MediaRecorder
      ? makeRecorder(stream)
      : await pcmRecorder(engine.start(), [engine.start().createMediaStreamSource(stream)], 1)
    if (token !== speechTicket) {
      void rec.stop().catch(() => {})
      stopTracks(stream)
      return
    }
    rec.start()
    tutor({ talking: true, recorder: rec, error: '' })
    autoStop = setTimeout(() => {
      if (useTutor.getState().talking) void dictate()
    }, 45_000)
  } catch (e) {
    if (token !== speechTicket) return
    cancelSpeechInput()
    tutor({ error: captureError(e), transcribing: false })
  }
}
function withoutClip(entry: ChatMessage): ChatMessage[] {
  if (!entry.panelLoop) return [entry]
  if (!entry.text) return []
  const saved = { ...entry }
  delete saved.panelLoop
  return [saved]
}
function setConversation(key: string, list: ChatMessage[]) {
  const messages = { ...useTutor.getState().messages, [key]: list.slice(hosted ? -100 : -24) }
  tutor({ messages })
  // Only the local tab holds cropped recordings. Neither stored chat nor a
  // later question contains the frames, even after a subsequent chat write.
  const saved = write(
    'dialogue',
    Object.fromEntries(Object.entries(messages).map(([key, list]) => [key, list.flatMap(withoutClip)])),
  )
  if (!saved) notify('Could not save the latest chat. Check browser storage before leaving.')
}
export function postLesson(
  key: string,
  record: import('../lessons/types').PersonalStudy,
  question: string,
) {
  const state = useTutor.getState()
  const spec = record.screens[0]
  setConversation(key, [
    ...(state.messages[key] ?? []),
    ...(question ? [{ role: 'student' as const, text: question }] : []),
    {
      role: 'coach',
      source: 'Saved in My lessons · ' + record.role,
      text: record.outline.title + ' — ' + record.outline.identity,
      studyId: record.id,
      visual: spec,
      nextScreens: spec ? record.screens.slice(1) : undefined,
    },
  ])
}
export function postPanelLoop(loop: NonNullable<ChatMessage['panelLoop']>) {
  const key = threadKey(),
    state = useTutor.getState()
  if (state.busy) return false
  setConversation(key, [
    ...(state.messages[key] ?? []),
    { role: 'student', text: '', source: 'My screen · this session only', panelLoop: loop },
  ])
  panel()
  ui({ showTeacher: true })
  return true
}
export function removePanelLoop(loop: NonNullable<ChatMessage['panelLoop']>) {
  const key = threadKey(),
    state = useTutor.getState()
  if (!state.busy)
    setConversation(
      key,
      (state.messages[key] ?? []).flatMap((v) => (v.panelLoop === loop ? withoutClip(v) : [v])),
    )
}
import { localSound, rememberSound } from '../instrument/localSound'
export function postScreen(visual: ScreenSpec, next?: ScreenSpec[]) {
  const key = threadKey(),
    state = useTutor.getState()
  const spec = validVisual(visual)
  if (!spec || state.busy) return
  const nextScreens = validNextScreens(next)
  rememberSound(spec, localSound(visual))
  nextScreens?.forEach((entry, i) => rememberSound(entry, localSound(next?.[i])))
  setConversation(key, [
    ...(state.messages[key] ?? []),
    {
      role: 'coach',
      text: '',
      source: spec.trace ? 'OP-1 · my dial turn' : 'OP-1 · local example',
      visual: spec,
      nextScreens,
    },
  ])
}
function screenFor(action?: Suggestion): ScreenSpec | undefined {
  if (!action) return
  if (action.type === 'tempo') return { screen: 'Tempo', bpm: action.bpm }
  if (action.type === 'recipe' && action.recipe) {
    const id = action.recipe
    if (['pattern', 'finger', 'endless', 'arpeggio', 'tombola', 'sketch'].includes(id))
      return validVisual({ screen: id })
    return validVisual({ recipe: id, step: 1 })
  }
  if (action.type === 'studio') {
    if (action.tool === 'sequence' && action.sequence) return { screen: action.sequence }
    if (action.tool === 'synth' && action.tab === 'envelope') return { screen: 'Envelope' }
    if (action.tool === 'tape') return { screen: 'Tape' }
  }
}
export function cancelReview() {
  request?.abort('cancel')
}
export function resetConversation() {
  request?.abort()
  stopSpeech()
  setConversation(threadKey(), [])
  tutor({ error: '', draft: '', busy: false, inspecting: undefined })
}
export type DisplayCheck =
  | { moves: import('../instrument/moveFilm').MoveMark[] }
  | { visual: ScreenSpec; seconds: number; target: string; crop: string }
  | { visual: ScreenSpec; pairs: import('../instrument/screenFilm').Pair[] }
export async function ask(
  text: string,
  attachment?: Take | PairAudio,
  {
    range,
    frames,
    keys,
    motion,
    trade,
    displayCheck,
    sampler,
    localFilm,
  }: {
    displayCheck?: DisplayCheck
    sampler?: import('../audio/sampleReview').SampleReview
    localFilm?: ChatMessage['panelLoop']
    trade?: Turn
    range?: ReviewRange
    frames?: CameraFrame[]
    keys?: KeyClip
    motion?: boolean
  } = {},
) {
  const question = text.trim(),
    state = useTutor.getState()
  const comparison = attachment && 'comparison' in attachment ? attachment : undefined
  const take = attachment && 'meta' in attachment ? attachment : undefined
  if (!question || state.busy) return
  if (question.length > 3000) {
    tutor({ error: 'Try a shorter question, up to 3,000 characters.' })
    return
  }
  if (!state.config?.teacher) {
    tutor({ draft: question })
    panel('settings')
    return
  }
  if (attachment && !state.config.audio) {
    tutor({
      error: 'Audio review requires an audio-capable API endpoint. Choose the API option in Settings.',
    })
    return
  }
  const book = getBook(),
    key = threadKey()
  const studio = useUI.getState(),
    desk = useDesk.getState()
  const beat = {
    grid: structuredClone(audibleGrid(desk)),
    genre: desk.genre,
    tempo: machine.tempo,
    drop: desk.drop,
  }
  const history = state.messages[key] ?? []
  stopSpeech()
  const controller = new AbortController()
  request = controller
  const entry: ChatMessage = {
    role: 'student',
    text: question,
    panelLoop: localFilm,
    visual: sampler?.screen,
    source: sampler
      ? 'Sampler · ' + sampler.scope
      : displayCheck
        ? 'moves' in displayCheck
          ? 'Virtual OP-1 · ' + displayCheck.moves.length + ' moments'
          : 'pairs' in displayCheck
            ? displayCheck.pairs.length +
              (displayCheck.pairs.length === 1
                ? ' selected pair · screen only'
                : ' selected pairs · screen only')
            : 'Cropped display + example'
        : comparison
          ? 'Audio comparison · A then B'
          : take
            ? (take.video ? 'Audio + camera frames' : 'Audio take') +
              (range ? ' · ' + range.start.toFixed(1) + '–' + range.end.toFixed(1) + ' s' : '')
            : trade
              ? trade.bar.hits.length + ' played keys · no audio'
              : keys
                ? keys.notes.length + ' key presses · no audio'
                : undefined,
  }
  setConversation(key, [...history, entry])
  tutor({
    busy: true,
    draft: displayCheck || sampler ? state.draft : '',
    error: '',
    inspecting: motion ? 'Finding a movement…' : undefined,
  })
  ui({ showTeacher: true })
  try {
    const meta = take ? excerptMeta(take.meta, range) : undefined
    const media = comparison
      ? await pairMedia(comparison)
      : take
        ? await mediaForReview(take, range, frames)
        : undefined
    controller.signal.throwIfAborted()
    const exercise = key === 'jam' ? undefined : lessonById(key)
    const recipe = studio.recipe ?? exercise?.recipe
    const deck = machine.tape
    // Keep the context useful for coaching without exporting the sound blocks
    // that a player can now store on virtual Tape, or a long edit history.
    const tape = {
      track: deck.track + 1,
      position: deck.position,
      speed: deck.speed,
      loop: deck.loop,
      inPoint: deck.inPoint,
      outPoint: deck.outPoint,
      playing: deck.playing,
      recording: deck.recording,
      manual: deck.manual,
      volume: deck.volumes,
      pan: deck.pans,
      mute: deck.mute,
      tracks: deck.regions.map((row) => ({
        takes: row.length,
        nearHead: row
          .filter((r) => r.start <= deck.position + 10 && r.end >= deck.position - 10)
          .slice(0, 12)
          .map((r) => ({ start: r.start, end: r.end, soundBlock: !!r.sound })),
      })),
    }
    const context = {
      noteNames: useVisual.getState().accidentals,
      lesson: exercise
        ? {
            title: exercise.title,
            idea: exercise.idea,
            tryIt: exercise.tryIt,
            phrase: exercise.personal
              ? {
                  ...exercise.phrase,
                  hits: exercise.phrase.hits.map(({ note, length, beat }) => ({ note, length, beat })),
                }
              : exercise.phrase,
            personal: exercise.personal
              ? {
                  role: exercise.personal.role,
                  register: exercise.personal.target.octave,
                  version: exercise.personal.version,
                  adaptation: exercise.personal.outline.adaptation,
                  focus: exercise.personal.outline.identity,
                  checkedByEar: !!exercise.personal.matchedAt,
                }
              : undefined,
            stage: stages[book.stage].name,
            a: exercise.takeA,
            b: exercise.takeB,
            history: book.history[exercise.id],
          }
        : { title: 'Open Jam', tool: studio.jam, intent: studio.jamIntent },
      studio:
        studio.page === 'jam'
          ? {
              tool: studio.jam,
              variant: studio.workshop?.variant,
              intent: studio.jamIntent,
              beat: compactBeat(beat),
              settings:
                studio.jam === 'beat' ? { backing: desk.backing, ghost: desk.ghost } : studio.jamContext,
            }
          : undefined,
      hardwareGuide: recipe
        ? { ...recipes[recipe], currentStep: studio.recipe ? studio.step + 1 : undefined }
        : undefined,
      virtualOnly: {
        page: machine.page,
        mode: machine.kind,
        patch: machine.patch.name,
        engine: machine.patch.engine,
        slot: machine.settings.slot[machine.kind] + 1,
        controls: machine.dials,
        panelInput: midi.remote === 'off' ? 'virtual' : 'OP-1 CTRL · ' + midi.remote,
        sequence: machine.seq.on ? machine.seq.name : 'Off',
        bpm: machine.tempo,
        tape,
      },
      // Preserve what Astra offered on previous turns. No recordings, frame
      // URLs or local IDs cross this boundary. A blind comparison is separate.
      trade: trade ? tradeRequest(trade, !!media?.audio) : undefined,
      ...recentDisplays(history),
      previousHardware: previousShow(history),
      previousExamples: history
        .slice(-8)
        .flatMap<unknown>(({ role, action, example }) => {
          if (example) return [example]
          if (role !== 'coach' || !action) return []
          if (action.type === 'groove') {
            const { offer, ...proposal } = action
            return [{ ...proposal, ...(offer ? { example: compactBeat(offer) } : {}) }]
          }
          return [action]
        })
        .slice(-3),
      comparison: comparison?.comparison,
      recentKeys: keys,
      midi: { connected: !!midi.input, latency: midi.prefs.latency, channel: midi.prefs.inChannel },
      timing: state.lastLesson === key ? state.result : undefined,
      take: meta
        ? {
            ...meta,
            performance: undefined,
            notes: meta.notes.slice(0, 320),
            device: undefined,
            id: undefined,
            date: undefined,
          }
        : undefined,
      previousChoices: comparison
        ? undefined
        : book.takes
            .filter((t) => t.keeper && t.lesson === key)
            .slice(0, 3)
            .map((t) => ({ name: t.name, intent: t.intent })),
      nextMove: exercise ? book.drafts[exercise.id] : studio.page === 'jam' ? book.drafts.jam : undefined,
      voice: book.preferences.voice,
    }
    type Answer = {
      hardware?: HardwareContent
      showHands?: boolean
      showIssue?: string
      reply: string
      tone: string
      turn?: TradeReply
      action?: Suggestion
      visual?: ScreenSpec
      nextScreens?: ScreenSpec[]
      grounding: string
      references?: string[]
    }
    const body = sampler
      ? { question, history: [], context: { sampler }, ...media }
      : displayCheck
        ? {
            question,
            displayCheck,
            context: {},
            history: [],
          }
        : {
            question,
            context: comparison
              ? {
                  comparison: comparison.comparison,
                  lesson: { title: exercise?.title ?? 'Open Jam' },
                  voice: book.preferences.voice,
                }
              : context,
            history: comparison
              ? []
              : history
                  .filter((v) => v.text)
                  .slice(-8)
                  .map(({ role, text }) => ({ role, text })),
            ...media,
          }
    const allowLook = motion && take?.video && meta && frames?.length
    const first = await api<Answer | { inspect_motion: number }>(
      'teacher',
      allowLook ? { ...body, motion: { phase: 'overview', duration: meta!.seconds } } : body,
      controller.signal,
    )
    controller.signal.throwIfAborted()
    let response: Answer
    let movement: ChatMessage['movement']
    if ('inspect_motion' in first) {
      if (!allowLook || !take?.video || !meta) throw new Error('Extra camera frames were not approved.')
      const center = first.inspect_motion
      const window = motionWindow(center, meta.seconds)
      const offset = range?.start ?? 0
      movement = { take: take.meta.id, start: window.start + offset, end: window.end + offset }
      tutor({
        inspecting: 'Reviewing ' + movement.start.toFixed(1) + '–' + movement.end.toFixed(1) + ' s…',
      })
      const detail = await extractFrames(
        take.video,
        meta.seconds,
        [],
        offset,
        controller.signal,
        center,
        true,
      )
      controller.signal.throwIfAborted()
      const current = useTutor.getState().config
      if (
        capture.preview?.video !== take.video ||
        current?.endpoint !== state.config.endpoint ||
        current?.model !== state.config.model ||
        !current?.audio
      )
        throw new Error('The clip or teacher changed. No additional frames were sent.')
      response = await api<Answer>(
        'teacher',
        { ...body, frames: detail, motion: { phase: 'detail', duration: meta.seconds, center } },
        controller.signal,
      )
      if (!response.reply)
        throw new Error('Only one closer look is allowed. Try asking again with a focused selection.')
    } else response = first
    controller.signal.throwIfAborted()
    if (response.action && 'phrase' in response.action && response.action.phrase && meta) {
      if (meta.band) response.action.band = meta.band
      response.action.bpm ??= meta.bpm
    }
    if (response.action?.type === 'groove')
      response.action.offer = proposeBeat(response.action, response.action.label, beat)
    let example: ChatMessage['example']
    if (trade) {
      const twist = variations(trade.bar).find((v) => v.change === response.turn?.change)
      const phrase = trade.bar.hits.length ? twist?.phrase : response.turn?.answer
      if (!phrase || phrase.kind !== trade.kind || phrase.beats !== 4)
        throw new Error('Try a local answer or request another variation.')
      example = { phrase, bpm: trade.bpm, change: twist?.cue }
    }
    const message: ChatMessage = {
      role: 'coach',
      text: response.reply,
      hardware: response.hardware,
      showHands: response.showHands,
      showIssue: response.showIssue,
      tone: response.tone,
      action: response.action,
      visual: response.visual ? validVisual(response.visual) : screenFor(response.action),
      nextScreens: response.visual ? validNextScreens(response.nextScreens) : undefined,
      source: response.grounding,
      movement,
      example,
      references: response.references,
    }
    if (sampler) {
      // A returned trim can audition against this tab's original recording.
      // Only the explicitly reviewed audio was put on the wire.
      for (const step of [message.visual, ...(message.nextScreens ?? [])]) {
        if (step && step.screen === sampler.screen.screen) rememberSound(step, localSound(sampler.screen))
      }
    }
    prepareReply(message)
    if (!trade) handRequest(question, message, history, machine.tempo)
    setConversation(key, [...history, entry, message])
    if (!trade && !message.showHands && key === threadKey() && getBook().preferences.voice && canSpeak())
      void say(message.text, message.tone, true)
    return message
  } catch (e) {
    if (!controller.signal.aborted || controller.signal.reason === 'cancel') {
      setConversation(key, history)
      tutor({
        draft: displayCheck || sampler ? state.draft : question,
        error: controller.signal.aborted ? '' : captureError(e),
      })
    }
  } finally {
    if (request === controller) tutor({ busy: false, inspecting: undefined })
  }
}
export function suggest(action: Suggestion) {
  stopSpeech()
  if (action.type === 'recipe' && action.recipe && Object.hasOwn(recipes, action.recipe)) {
    showRecipe(action.recipe)
    return
  }
  if (capture.busy) {
    notify('Finish the current take before switching exercises.')
    return
  }
  if (useUI.getState().trade) {
    transport.stop()
    ui({ trade: undefined })
  }
  if (action.type === 'groove' || action.type === 'studio') {
    const view = useUI.getState(),
      key = threadKey()
    const tool = action.type === 'groove' ? 'beat' : action.tool
    transport.stop()
    if (tool === 'arrange') {
      if (view.page !== 'jam' || view.jam !== 'arrange')
        arrangeLoop(1, undefined, key === 'jam' ? undefined : key)
    } else {
      if (view.page !== 'jam')
        navigate('jam', {
          timer: view.timer,
          jam: tool,
          workshop: { id: key, variant: 0, creating: getBook().stage >= 2 },
        })
      jumpTo(tool)
      ui({ recipe: undefined, showTeacher: true })
      if (action.type === 'groove') {
        if (action.offer) ui({ offer: action.offer })
      } else if (tool === 'sequence' && action.sequence) machine.pickSeq(action.sequence)
      else if (tool === 'synth' && action.tab) {
        machine.tab = ['engine', 'envelope', 'effect', 'lfo'].indexOf(action.tab)
        machine.emit()
      }
    }
    requestAnimationFrame(() =>
      document.querySelector('.lab-switch')?.scrollIntoView({ block: 'start', behavior: 'instant' }),
    )
    return
  }
  if (action.type === 'tempo' && action.bpm) machine.setBpm(Math.round(action.bpm))
  if (action.phrase) {
    const jam = useUI.getState().page === 'jam'
    if ((!jam && getBook().stage >= 2) || (jam && action.type === 'demo')) {
      // Audition in place while creating or comparing. A teacher reply must
      // never reset the learner's patch, accompaniment, stage or active take.
      const band = action.band ?? useTutor.getState().band
      ui({ recipe: undefined })
      transport.start({
        mode: 'watch',
        audition: true,
        phrase: action.phrase,
        bpm: action.bpm ?? machine.tempo,
        ...band,
        click: true,
        count: 2,
      })
      return
    }
    if (action.bpm) machine.setBpm(Math.round(action.bpm))
    machine.mode(action.phrase.kind, true)
    ui(
      jam
        ? { jamPhrase: action.phrase, jamHidden: false, recipe: undefined }
        : { custom: action.phrase, recipe: undefined },
    )
    if (action.type === 'demo') {
      const phrase = action.phrase
      const start = () => {
        if ((jam ? useUI.getState().jamPhrase : useUI.getState().custom) !== phrase) return
        if (machine.kind !== phrase.kind) machine.practiceMode(phrase.kind)
        transport.start({
          mode: 'watch',
          phrase,
          bpm: machine.tempo,
          ...(action.band ?? useTutor.getState().band),
          click: true,
          count: 2,
        })
      }
      start()
    }
  }
}
