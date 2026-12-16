import { keyIndex, LOW, mod, shortcutKeys, type Voice } from '../lib/music'
import { currentNames } from './noteNames'
import { screenMovie, type Movie, type ScreenSpec } from './movie'
import type { EntryAction } from './entryMovie'
import { editSeq, emptyStep, putStep, seqArrow, selectFinger, type SeqState } from './sequencers'
import { draftPattern, savePattern } from './exampleDraft'

export type PracticeInput =
  { key: string; down: boolean; source: string } | { dial: number; delta: number } | { reset: true }

/** Stopped sequencer on its own. Use the actual editing operations, not
 * the finished demonstration as the learner's result. Incomplete grips
 * can be retried from the same place without erasing earlier answers. */
export class EntryPractice {
  readonly movie: Movie
  readonly steps: EntryAction[]
  readonly kind: Voice
  readonly seq: SeqState
  readonly held = new Map<string, string>()
  index = 0
  octave = 0
  onSynth = false
  error = ''
  hints = true
  private checkpoint?: { bank: number; grid: SeqState['steps'][0]; cursor: number }
  private drawn: number[] = []
  private ties = 0
  private retry = false

  constructor(readonly spec: ScreenSpec) {
    this.movie = screenMovie({ ...spec, enter: true })
    if (!this.movie.entry) throw new Error('This screen has no entry demonstration.')
    this.steps = this.movie.entry
    const initial = this.movie.sample(0).state
    this.kind = initial.kind
    this.seq = structuredClone(initial.seq)
    this.seq.steps = this.seq.steps.map((grid) => (this.seq.name === 'Endless' ? [] : grid.map(emptyStep)))
    this.seq.cursor = 0
    this.skipRelease()
  }

  get action(): EntryAction | undefined {
    return this.steps[this.index]
  }
  get done() {
    return !this.action
  }
  get pressed() {
    return new Set(this.held.values())
  }
  get shift() {
    return this.pressed.has('shift')
  }
  get notes() {
    return [...this.pressed]
      .filter((id) => /^n\d+$/.test(id))
      .map((k) => LOW + Number(k.slice(1)) + this.octave * 12)
  }
  get remaining() {
    return Math.max(0, (this.action?.extra ?? 0) - this.ties)
  }
  get needsTie() {
    return !!this.remaining && this.drawn.length === this.action?.notes.length
  }
  get needsLift() {
    const a = this.action
    return (
      (a?.kind === 'keys' || a?.kind === 'bank') && this.drawn.length === a.notes.length && !this.remaining
    )
  }
  get guideText() {
    const a = this.action
    if (!a) return 'Play what you entered.'
    if (a.kind === 'release') return 'Let go of Shift to finish.'
    if (this.needsLift) return 'Lift the notes.'
    if (this.needsTie)
      return (
        'Keep Shift and the notes down. Press → ' +
        (this.remaining === 1 ? 'once.' : this.remaining + ' more times.')
      )
    if (a.kind === 'move')
      return (this.shift ? 'Release Shift. ' : '') + 'Turn blue to step ' + (a.step + 1) + '.'
    if (a.kind === 'keys' && this.drawn.length) {
      return (
        'Keep holding. Add ' +
        a.notes
          .filter((n) => !this.drawn.includes(n))
          .map((n) => currentNames().label(n, this.kind, true))
          .join(' + ') +
        '.'
      )
    }
    return a.cue
  }
  get shortcuts() {
    const a = this.action
    if (!a) return ''
    if (a.kind === 'release' || this.needsLift) return ''
    if (a.button) return { left: '←', right: '→', synth: 'Synth', seq: 'Sequencer' }[a.button]
    if (a.kind === 'move') return 'Blue dial · now at ' + (this.seq.cursor + 1)
    if (a.kind === 'rest' || this.needsTie) return 'Shift + →'
    return (
      (a.kind === 'keys' ? 'Shift + ' : '') +
      a.notes.map((n) => shortcutKeys[keyIndex(n - this.octave * 12)]).join(' + ')
    )
  }
  private skipRelease() {
    if (this.action?.kind === 'release' && !this.shift && !this.notes.length) this.index++
  }
  private advance() {
    this.checkpoint = undefined
    this.drawn = []
    this.ties = 0
    this.retry = false
    this.error = ''
    this.index++
    this.skipRelease()
  }
  /** Restore just the current edit, even after a partially extended chord. */
  private restore() {
    if (this.checkpoint) {
      const { bank, grid, cursor } = this.checkpoint
      this.seq.steps[bank] = grid
      this.seq.cursor = cursor
      this.checkpoint = undefined
    }
    this.drawn = []
    this.ties = 0
    this.retry = false
  }
  private fail(message: string) {
    this.error = message
  }
  private move(d: number, arrow = false) {
    const a = this.action
    if (!a || !d) return
    if (this.shift) return this.fail('Let go of Shift first. Shift and blue erase steps on the OP-1.')
    if (this.notes.length) return this.fail('Lift the notes before moving the cursor.')
    if (a.kind !== 'move') return this.fail('Leave the cursor here for this move.')
    const width = this.seq.steps[a.bank].length
    if (arrow) seqArrow(this.seq, d, false, false)
    else editSeq(this.seq, 0, mod(d, width), false)
    if (this.seq.cursor === a.step) this.advance()
    else this.error = ''
  }
  private arrow(d: number) {
    const a = this.action
    if (!a) return
    if (!this.shift && a.kind === 'move' && this.seq.name === 'Pattern') return this.move(d, true)
    if (this.seq.name !== 'Endless')
      return this.fail('Move through the spaces with blue, after releasing Shift.')
    if (!this.shift) return this.fail('Hold Shift before pressing the arrow.')
    if (d < 0) return this.fail('Shift and ← would remove the last entry. Try → here.')
    if (a.kind === 'rest') {
      if (this.notes.length) return this.fail('Lift every note. Shift and → on their own make the gap.')
      seqArrow(this.seq, 1, true, false)
      this.advance()
      return
    }
    if (a.kind !== 'keys' || !this.remaining) return this.fail('This step needs no extra length.')
    if (!this.needsTie || !a.notes.every((n) => this.notes.includes(n)))
      return this.fail('Hold all the notes while you press → to lengthen them.')
    seqArrow(this.seq, 1, true, true)
    this.ties++
    this.error = ''
  }
  private keyDown(note: number) {
    const a = this.action
    if (!a) return
    if (this.retry) return this.fail('Lift all the notes and try this step together.')
    if (a.kind === 'bank') {
      if (this.shift)
        return this.fail('Release Shift to choose the pattern. With Shift you would write a hit.')
      if (a.notes[0] !== note) return this.fail('Choose the white key that holds this pattern.')
      selectFinger(this.seq, a.bank)
      this.seq.cursor = 0
    } else {
      if (a.button) return this.fail('Change the register before playing the next note.')
      if (a.kind === 'move') return this.fail('Move the cursor before entering the next sound.')
      if (a.kind === 'rest') return this.fail('This is a rest. Leave all the musical keys up.')
      if (a.kind !== 'keys') return this.fail('Lift the keys to finish.')
      if (!this.shift) return this.fail('Hold Shift to enter notes. A key on its own starts playback.')
      if (!a.notes.includes(note))
        return this.fail(
          'You played ' + currentNames().label(note, this.kind, true) + '. Try this step again.',
        )
      if (this.drawn.includes(note)) return
      if (!this.checkpoint)
        this.checkpoint = {
          bank: a.bank,
          grid: structuredClone(this.seq.steps[a.bank]),
          cursor: this.seq.cursor,
        }
      putStep(this.seq, note, this.drawn.length > 0)
    }
    this.drawn.push(note)
    this.error = ''
  }
  private keyUp(note: number) {
    if (!this.drawn.length) return
    if (!this.needsLift && this.drawn.includes(note)) {
      this.retry = true
      this.fail(
        this.remaining && this.drawn.length === this.action?.notes.length
          ? 'Hold the notes through the arrow press. Try that step again.'
          : 'Keep the notes down together to make a chord. Try that step again.',
      )
    }
    if (this.notes.length) return
    if (this.retry) this.restore()
    else if (this.needsLift) this.advance()
  }

  input(event: PracticeInput) {
    if (this.done) return
    if ('reset' in event) {
      this.held.clear()
      this.restore()
      this.skipRelease()
      this.error = ''
      return
    }
    if ('dial' in event) {
      if (event.dial === 0) this.move(event.delta)
      else this.fail('Leave the other controls as they are.')
      return
    }
    const { source, down } = event
    const key = down ? event.key : this.held.get(source)
    if (!key) return
    if (down) {
      if (this.held.has(source)) return
      const duplicate = this.pressed.has(key)
      this.held.set(source, key)
      if (duplicate) return
    } else {
      this.held.delete(source)
      if (this.pressed.has(key)) return
    }
    if (key === 'shift') {
      this.error = ''
      if (!down && this.drawn.length && !this.needsLift) {
        this.retry = true
        this.fail('Keep Shift down while you enter the whole step.')
      }
      this.skipRelease()
    } else if (/^n\d+$/.test(key)) {
      const note = LOW + Number(key.slice(1)) + this.octave * 12
      if (down) this.keyDown(note)
      else this.keyUp(note)
    } else if (down) {
      if (this.action?.button) {
        if (this.shift || this.notes.length)
          return this.fail('Release Shift and the notes before changing octaves.')
        if (this.action.button !== key)
          return this.fail(
            this.seq.name === 'Pattern' && !this.onSynth
              ? 'In Pattern the arrows move the cursor. Tap Synth first.'
              : 'Try the other control for this move.',
          )
        if (key === 'synth' || key === 'seq') this.onSynth = key === 'synth'
        else this.octave += key === 'right' ? 1 : -1
        this.advance()
        return
      }
      if (key === 'right' || key === 'left') this.arrow(key === 'right' ? 1 : -1)
      else this.fail('This control is outside the example. Your instrument is unchanged.')
    }
  }
  /** Single-pointer alternative to a held grip. Only latched touch keys
   * are lifted automatically. A physical chord must be released by hand. */
  tap(key: string) {
    const source = 'tap:' + key
    const down = !this.held.has(source)
    this.input({ key, down, source })
    if (!down || key === 'shift') return
    const n = LOW + Number(key.slice(1)) + this.octave * 12
    if (!this.drawn.includes(n) || !key.startsWith('n') || this.needsLift)
      this.input({ key, down: false, source })
    if (this.needsLift || this.retry) {
      for (const [source, id] of this.held)
        if (source.startsWith('tap:n')) this.input({ key: id, down: false, source })
    }
  }

  result() {
    if (!this.done) return
    const draft = draftPattern(this.spec)
    draft.banks.forEach((bank, i) => {
      bank.steps = this.seq.steps[i]
    })
    return { ...savePattern(draft), enter: false }
  }
}
