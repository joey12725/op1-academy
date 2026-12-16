import { create } from 'zustand'
import { read, write } from '../lib/storage'
import { getBook, setBook } from '../lib/progress'
import type { Lesson } from '../course/course'
import { toolFor } from '../course/studio'
import { ui, useUI, navigate, notify, type JamTool } from '../lib/ui'
import { machine } from '../instrument/machine'
import { transport, type Backing, type SessionOptions } from '../lib/transport'
import { makeGrid, type BeatGrid } from '../course/patterns'
import { stopSpeech } from '../lib/teacher'
import { type Phrase } from '../lib/music'
type Rhythm = {
  ownKit?: boolean
  genre: number
  grid: BeatGrid
  mute: number[]
  solo?: number
  backing: Backing
  drop: NonNullable<SessionOptions['drop']>
  click: boolean
  ghost: boolean
  includeBacking: boolean
  extra: boolean
}
type Desk = Rhythm & { beforeTeacher?: Rhythm & { tempo: number } }
const defaults: Desk = {
  genre: 0,
  grid: makeGrid(0),
  mute: [],
  backing: 'drums',
  drop: 'off',
  click: false,
  ghost: false,
  includeBacking: true,
  extra: false,
}
export const useDesk = create<Desk>(() => ({ ...defaults, ...read<Partial<Desk>>('desk', {}) }))
export const setDesk = useDesk.setState
export function applyOffer() {
  const o = useUI.getState().offer
  if (!o) return
  if (transport.options?.preview) transport.stop()
  const { beforeTeacher: _, ...prior } = useDesk.getState()
  const beforeTeacher = { ...structuredClone(prior), tempo: machine.tempo }
  setDesk({
    ownKit: false,
    grid: structuredClone(o.grid),
    genre: o.genre,
    mute: [],
    solo: undefined,
    ghost: false,
    extra: o.grid.rows.slice(4).some((r) => r.some(Boolean)),
    backing: 'drums',
    drop: o.drop,
    beforeTeacher,
  })
  machine.setBpm(o.tempo)
  ui({ offer: undefined })
  notify('Your new beat is ready to edit. You can still restore the previous one.')
}
export function startBuilding() {
  transport.stop()
  const { beforeTeacher: _, ...prior } = useDesk.getState()
  const beforeTeacher = { ...structuredClone(prior), tempo: machine.tempo }
  const grid = makeGrid(0)
  for (const row of grid.rows) row.fill(false)
  grid.name = 'My rhythm'
  grid.tempo = machine.tempo
  setDesk({ ...defaults, grid, beforeTeacher })
}
export function restoreBeat() {
  const backup = useDesk.getState().beforeTeacher
  if (!backup) return
  transport.stop()
  const { tempo, ...prior } = backup
  setDesk({ ownKit: false, ...prior, beforeTeacher: undefined })
  machine.setBpm(tempo)
}
export const audibleGrid = (s: Desk) => ({
  ...s.grid,
  rows: s.grid.rows.map((r, i) =>
    (s.solo === undefined ? !s.mute.includes(i) : s.solo === i) ? r : r.map(() => false),
  ),
})
export function backingOptions(s: Desk) {
  return {
    ownKit: s.ownKit,
    backing: s.backing,
    grid: audibleGrid(s),
    genre: s.genre,
    drop: s.drop,
    click: s.click,
    ghost: s.ghost,
  }
}
export function jamBacking(count = 0) {
  stopSpeech()
  transport.start({
    mode: 'jam',
    bpm: machine.tempo,
    phrase: { kind: 'drum', beats: 32, hits: [] },
    loop: true,
    count,
    ...backingOptions(useDesk.getState()),
  })
}
useDesk.subscribe((s) => {
  write('desk', s)
  if (
    transport.mode === 'jam' &&
    useUI.getState().page === 'jam' &&
    transport.options?.grid &&
    !transport.options.home &&
    !transport.options.preview
  )
    transport.changeBacking(backingOptions(s))
})
export function jumpTo(tool: JamTool) {
  const current = useUI.getState().jam
  if (current === 'ear') machine.leavePractice()
  if (transport.live && transport.mode !== 'jam') transport.stop()
  if (transport.options?.preview) transport.stop()
  ui({
    jam: tool,
    offer: undefined,
    jamPhrase: undefined,
    jamHidden: false,
    jamContext: undefined,
    jamNotes: undefined,
    jamHook: false,
    jamDrums:
      tool === 'hands' &&
      transport.mode === 'jam' &&
      ['drums', 'both'].includes(transport.options?.backing ?? ''),
  })
  if (tool === 'hands') machine.mode('synth', true)
  // Keep the bar clock running across tools. Subtract drops and the
  // C-rooted bass under scales, then restore the learner's beat on exit.
  if (transport.mode === 'jam' && transport.options?.loop && transport.options?.grid) {
    if (tool === 'hands')
      transport.changeBacking({
        ...scaleGroove(),
        backing: useUI.getState().jamDrums ? 'drums' : 'off',
        home: undefined,
        ghost: false,
        click: false,
        drop: 'off',
      })
    else if (current === 'hands')
      transport.changeBacking({ ...backingOptions(useDesk.getState()), home: undefined })
  }
  if (tool === 'sequence') machine.pickSeq(machine.seq.name)
  if (tool === 'tape') machine.tap('tape')
  if (tool === 'synth') machine.mode(machine.kind)
  if (tool === 'ear') machine.mode(machine.kind, true)
}
export function scaleGroove() {
  const s = useDesk.getState()
  return { grid: audibleGrid(s), genre: s.genre, ownKit: s.ownKit, backing: 'drums' as const }
}
export function playJamPhrase(phrase: Phrase, mode: 'watch' | 'play' | 'wait' = 'watch', hidden = false) {
  if (!phrase.hits.length) return
  stopSpeech()
  machine.mode(phrase.kind, true)
  ui({ jamPhrase: phrase, jamHidden: hidden, recipe: undefined })
  transport.start({
    mode,
    phrase,
    bpm: machine.tempo,
    count: mode === 'play' ? 4 : 0,
    click: mode === 'play',
    ...(mode !== 'wait' && useUI.getState().jam === 'hands' && useUI.getState().jamDrums
      ? scaleGroove()
      : {}),
  })
}
/** A lesson may move to the actual instrument editor. Keep the teacher conversation, clock
 * and take ownership intact. Do not overwrite an existing sequence or choose a new preset. */
export function openLessonTool(lesson: Lesson, variant = 0) {
  const focus = toolFor(lesson),
    book = getBook()
  const creating = book.stage >= 2
  navigate('jam', {
    jam: focus.tool,
    timer: true,
    resume: undefined,
    jamIntent: undefined,
    workshop: { id: lesson.id, variant, creating },
  })
  machine.mode(lesson.phrase.kind, true)
  if (focus.tool === 'synth') {
    machine.tab = focus.tab ?? 0
    machine.emit()
  }
  if (focus.sequence) machine.pickSeq(focus.sequence)
}
export function makeHook(lesson?: Lesson) {
  if (lesson) {
    navigate('jam', {
      jam: 'hands',
      jamHook: true,
      timer: true,
      resume: undefined,
      jamIntent: undefined,
      workshop: { id: lesson.id, variant: 0, creating: true },
    })
  } else {
    ui({
      jam: 'hands',
      jamHook: true,
      jamNotes: undefined,
      jamPhrase: undefined,
      jamHidden: true,
      recipe: undefined,
    })
  }
  machine.mode('synth', true)
}
export function buildLessonBeat(lesson: Lesson, variant: number) {
  navigate('jam', {
    jam: 'beat',
    timer: true,
    resume: undefined,
    jamIntent: undefined,
    workshop: { id: lesson.id, variant, creating: true },
    buildGuide: true,
  })
  machine.mode('drum', true)
  startBuilding()
}
export function backToLesson(stage: number) {
  const { workshop, timer } = useUI.getState()
  if (!workshop) return
  setBook({ lessonId: workshop.id, stage, warm: 0 })
  navigate('practice', { timer })
}
