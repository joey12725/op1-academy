import { create } from 'zustand'
import { preferredLoop } from '../lessons/returnPair'
import { machine } from '../instrument/machine'
import { transport } from './transport'
import { engine } from '../audio/engine'
import { midi } from './midi'
import { shortcutKeys, LOW, type Phrase } from './music'
import { capture } from '../audio/record'
import { chooseLesson, getBook, setBook } from './progress'
import type { Lesson } from '../course/course'
import { studioFirst, missions } from '../course/studio'
import type { RecipeId } from '../course/recipes'
import type { ClipId, Video } from '../course/videos'
import type { BeatOffer } from './proposals'
export type Page = 'practice' | 'course' | 'jam' | 'library' | 'takes'
export type Dialog =
  | 'return-practice'
  | 'example'
  | 'settings'
  | 'connect'
  | 'video'
  | 'controls'
  | 'setup'
  | 'review'
  | 'sample'
  | 'radio-settings'
  | 'camera'
  | 'display'
  | 'files'
  | 'timing'
  | 'reference'
  | 'help'
  | 'album'
  | 'ear'
  | 'sound'
  | 'session'
  | 'record'
  | 'film'
  | 'import'
export type JamTool =
  'beat' | 'arrange' | 'tape' | 'sample' | 'synth' | 'sequence' | 'ear' | 'hands' | 'album'
export type TradeSource =
  | { take: import('../audio/record').Take; name?: string; at?: number }
  | { keys: import('./keyHistory').KeyClip }
type UI = {
  trade?: TradeSource & { session: string }
  page: Page
  modal?: Dialog
  chapter?: string
  rehearsal?: { source?: import('../audio/arrange').LoopSource; lesson?: string; remove?: number }
  clip: ClipId | 'personal'
  videoOverride?: { video: Video; markedTime?: number }
  recipe?: RecipeId
  step: number
  library: 'videos' | 'manual' | 'moves'
  independent?: boolean
  earTask?: number
  earSource?: string
  buildGuide?: boolean
  workshop?: { id: string; variant: number; creating: boolean }
  jam: JamTool
  clipSource?: string
  arrangeSource?: string
  arrangeImport?: import('../audio/arrange').LoopSource
  performance?: {
    lesson: string
    drill?: string
    restore?: number
    controls?: {
      mix: import('../lessons/SongParts').PracticeMix
      from: number
      leave?: number
      click: boolean
    }
  }
  diskSample?: { blob: Blob; name: string; kind?: 'synth' | 'drum' }
  arrangeMission?: number
  arrangeLesson?: string
  inspiration?: { move: string; prompt: string; clip: string }
  showArrangerKeys?: boolean
  jamHook?: boolean
  jamNotes?: number[]
  jamDrums?: boolean
  jamHidden?: boolean
  jamIntent?: string
  jamContext?: Record<string, unknown>
  timer: boolean
  notice?: string
  showTeacher: boolean
  resume?: string
  reviewId?: string
  jamPhrase?: Phrase
  offer?: BeatOffer
  custom?: Phrase
  teacherPrompt?: string
  automaticGuide?: boolean
  shareNext?: boolean
  recall?: string
  afterRecall?: string
}
const pages: Page[] = ['practice', 'course', 'jam', 'library', 'takes']
export function pageFromHash(): Page {
  const page = location.hash.slice(1) as Page
  return pages.includes(page) ? page : 'practice'
}
export const useUI = create<UI>(() => ({
  page: pageFromHash(),
  clip: 'intro',
  step: 0,
  library: 'videos',
  jam: 'beat',
  timer: false,
  showTeacher: true,
}))
export const ui = useUI.setState
export const panel = (modal?: Dialog) => ui({ modal, clipSource: undefined, rehearsal: undefined })
export function rehearseReturn(
  source?: import('../audio/arrange').LoopSource,
  lesson?: string,
  remove?: number,
) {
  if (capture.busy) {
    notify('Finish the current recording first.')
    return
  }
  stopEverything()
  ui({ modal: 'return-practice', rehearsal: { source, lesson, remove } })
}
let noticeTimer: ReturnType<typeof setTimeout>
export function notify(message: string) {
  clearTimeout(noticeTimer)
  ui({ notice: message })
  noticeTimer = setTimeout(() => ui({ notice: undefined }), 4200)
}
export function stopEverything() {
  transport.stop()
  machine.panic()
  if (capture.recording) void capture.finish()
  else if (capture.mode === 'opening' || capture.mode === 'armed') capture.cancel()
  window.dispatchEvent(new CustomEvent('stop-players'))
}
export function navigate(page: Page, patch: Partial<UI> = {}) {
  if (page !== useUI.getState().page) {
    stopEverything()
    machine.leavePractice()
    window.scrollTo(0, 0)
  }
  if (page !== pageFromHash()) history.pushState(null, '', '#' + page)
  ui({
    page,
    modal: undefined,
    recall: undefined,
    afterRecall: undefined,
    timer: false,
    recipe: undefined,
    step: 0,
    custom: undefined,
    jamPhrase: undefined,
    jamHidden: false,
    jamNotes: undefined,
    jamHook: false,
    jamDrums: undefined,
    jamContext: undefined,
    offer: undefined,
    arrangeImport: undefined,
    performance: undefined,
    diskSample: undefined,
    arrangeMission: undefined,
    arrangeLesson: undefined,
    independent: undefined,
    earTask: undefined,
    earSource: undefined,
    buildGuide: undefined,
    inspiration: undefined,
    rehearsal: undefined,
    trade: undefined,
    workshop: undefined,
    ...patch,
  })
}
export function startTrade(source: TradeSource) {
  if (capture.busy) return notify('Finish the current recording before trading bars.')
  stopEverything()
  engine.start()
  const trade = {
    ...('take' in source
      ? { ...source, take: { meta: source.take.meta, audio: source.take.audio } }
      : source),
    session: crypto.randomUUID(),
  }
  if (!['practice', 'jam'].includes(useUI.getState().page)) navigate('jam', { trade })
  else ui({ trade, modal: undefined, recipe: undefined, reviewId: undefined })
  requestAnimationFrame(() => document.getElementById('trade-bars')?.scrollIntoView({ block: 'start' }))
}
export function arrangeLoop(
  mission = 1,
  source?: string,
  lesson?: string,
  inspiration?: UI['inspiration'],
) {
  const b = getBook()
  const last = preferredLoop(b.takes)
  if (source && b.takes.some((t) => t.id === source && t.performance)) source = undefined
  stopEverything()
  navigate('jam', {
    jam: 'arrange',
    arrangeSource: source ?? (mission === 5 ? undefined : last?.id),
    arrangeMission: mission,
    arrangeLesson: lesson,
    resume: undefined,
    inspiration,
    showArrangerKeys: false,
  })
}
import { studyTempo } from '../lessons/types'
export function study(
  l: Lesson,
  step = studioFirst(l) || missions[l.id] !== undefined ? 1 : 0,
  continuing = false,
) {
  stopEverything()
  chooseLesson(l, step)
  if (!continuing) setBook((b) => ({ workTime: { ...b.workTime, [l.id]: 0 } }))
  machine.mode(l.phrase.kind, true)
  if (!continuing) machine.setBpm(l.personal ? studyTempo(l.personal) : l.bpm)
  navigate('practice', { recall: undefined, recipe: undefined, custom: undefined, step: 0 })
  window.scrollTo(0, 0)
}
export function watch(clip: ClipId) {
  transport.stop()
  ui({ modal: 'video', clip, videoOverride: undefined })
}
export function showRecipe(recipe: RecipeId) {
  const page = useUI.getState().page
  if (page === 'jam' || page === 'practice')
    ui({ trade: undefined, recipe, step: 0, modal: undefined, showTeacher: true })
  else navigate('jam', { recipe, step: 0, showTeacher: true })
}
export function goStage(stage: number) {
  if (capture.recording) void capture.finish()
  else if (capture.mode === 'armed' || capture.mode === 'opening') capture.cancel()
  transport.stop()
  machine.releaseAll()
  ui({
    trade: undefined,
    recall: undefined,
    afterRecall: undefined,
    custom: undefined,
    recipe: undefined,
    step: 0,
  })
  setBook({ stage, warm: 0 })
}
export function setupGlobalKeys() {
  const down = new Map<string, string>()
  const keyUp = (e: KeyboardEvent) => {
    const id = down.get(e.code)
    if (!id) return
    if (id.startsWith('n')) machine.key(LOW + Number(id.slice(1)), e.code, false, 0, e.timeStamp)
    else machine.release(id)
    down.delete(e.code)
  }
  const keyDown = (e: KeyboardEvent) => {
    const { page, modal } = useUI.getState()
    if (e.key === 'Escape') {
      if (document.querySelector('.place-popover:popover-open')) return
      if (modal) panel()
      else if (machine.browser) machine.cancelMenu()
      else stopEverything()
      return
    }
    const target = e.target as HTMLElement | null
    // Numbers 2–4 are also musical keys. Preserve shifted note entry on
    // the sequencer and never turn these shortcuts into Tape commands.
    const slot = /^Digit[1-8]$/.test(e.code) && machine.page === machine.kind ? 's' + e.code.slice(5) : ''
    const selectSound = slot && (machine.shift || machine.browser?.button === slot)
    // A mixer slider keeps focus after a drag. Continue to accept Shift
    // and the sound shortcuts there, but leave arrows to the slider.
    const sliderShortcut =
      target?.matches('input[type=range]') &&
      (e.key === 'Shift' || selectSound || (e.code === 'Enter' && machine.browser))
    if (
      e.defaultPrevented ||
      (!sliderShortcut && target?.closest('input,textarea,select,[contenteditable=true]')) ||
      e.repeat ||
      e.metaKey ||
      e.altKey ||
      e.ctrlKey ||
      down.has(e.code)
    )
      return
    if (
      (page !== 'practice' && page !== 'jam') ||
      (modal &&
        ![
          'timing',
          'connect',
          'display',
          'controls',
          'camera',
          'record',
          'film',
          'sample',
          'sound',
          'album',
        ].includes(modal))
    )
      return
    const name = e.code.startsWith('Key')
      ? e.code.slice(3)
      : e.code.startsWith('Digit')
        ? e.code.slice(5)
        : e.code === 'Semicolon'
          ? ';'
          : e.key.toUpperCase()
    if (machine.browser && e.code === 'Enter' && !target?.closest('a,button,summary')) {
      e.preventDefault()
      machine.confirmMenu()
      return
    }
    if (selectSound) {
      e.preventDefault()
      machine.press(slot)
      down.set(e.code, slot)
      return
    }
    const i = shortcutKeys.indexOf(name)
    if (i >= 0) {
      e.preventDefault()
      machine.key(LOW + i, e.code, true, 0.83, e.timeStamp)
      down.set(e.code, 'n' + i)
      return
    }
    if (e.code === 'Space' && target?.tagName !== 'BUTTON') {
      e.preventDefault()
      if (transport.live) {
        transport.stop()
        if (capture.recording) void capture.finish()
        else if (capture.mode === 'armed' || capture.mode === 'opening') capture.cancel()
      } else if (useUI.getState().trade) return
      else if (page === 'jam') machine.tap(machine.tape.playing ? 'stop' : 'play')
      else window.dispatchEvent(new Event('toggle-practice'))
      return
    }
    const controls: Record<string, string> = {
      ShiftLeft: 'shift',
      ShiftRight: 'shift',
      ArrowLeft: 'left',
      ArrowRight: 'right',
      Backquote: 'help',
    }
    const id = controls[e.code]
    if (id) {
      e.preventDefault()
      machine.press(id)
      down.set(e.code, id)
    }
  }
  const blur = () => {
    down.clear()
    machine.releaseAll()
    if (transport.options?.midiPass) transport.stop()
    midi.panic()
  }
  const unload = (event: PageTransitionEvent) => {
    machine.save()
    midi.panic()
    if (machine.inputEnabled) engine.connectInput()
    // End the audio render thread before the worklet realm is torn down
    // on reload. A page in the back/forward cache can still be resumed.
    const context = engine.context
    if (!event.persisted && context && context.state !== 'closed') void context.close().catch(() => {})
  }
  const pop = () => navigate(pageFromHash())
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', blur)
  window.addEventListener('pagehide', unload)
  window.addEventListener('popstate', pop)
  return () => {
    window.removeEventListener('keydown', keyDown)
    window.removeEventListener('keyup', keyUp)
    window.removeEventListener('blur', blur)
    window.removeEventListener('pagehide', unload)
    window.removeEventListener('popstate', pop)
  }
}
