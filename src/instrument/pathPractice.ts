import { clamp, type Voice } from '../lib/music'
import { movieActor } from './movieActor'
import type { PracticeInput } from './entryPractice'
import { screenMovie, type Movie, type ScreenSpec } from './movie'
import type { DisplayState } from './machine'
import { pathFrame, screenPath, type PathPart } from './screenPath'

/** Rehearse a menu route on a private panel. Only visited states are
 * shown. Overshooting a selection leaves it highlighted until corrected. */
export class PathPractice {
  readonly movie: Movie
  readonly path: PathPart[]
  readonly voice: Voice
  readonly held = new Map<string, string>()
  readonly latched = new Set<string>()
  private consumed = new Set<string>()
  index = 0
  position = 0
  notice = ''
  hints = true
  constructor(
    readonly spec: ScreenSpec,
    readonly deck = false,
  ) {
    this.movie = deck ? screenMovie(spec) : screenPath(spec)
    this.path = deck ? deckPractice(this.movie) : this.movie.path!
    this.voice = this.movie.sample(this.movie.duration).state.kind
    this.reset()
  }
  get part(): PathPart | undefined {
    return this.path[this.index]
  }
  get done() {
    return !this.part
  }
  get pressed() {
    return new Set([...this.held.values(), ...this.latched])
  }
  get view(): DisplayState {
    const current = this.part
    if (!current) {
      const last = this.path.at(-1)!
      return last.state(last.change?.end ?? 1)
    }
    const m = current.state(this.position)
    return { ...m, shift: this.pressed.has('shift') }
  }
  reset() {
    this.held.clear()
    this.latched.clear()
    this.consumed.clear()
    this.index = 0
    this.position = this.part?.change?.start ?? 0
    this.notice = ''
  }
  private advance() {
    this.index++
    this.notice = ''
    this.position = this.part?.change?.start ?? 0
    this.latched.clear()
    for (const button of this.held.keys()) this.consumed.add(button)
  }
  private warn(text: string) {
    this.notice = this.hints ? text : 'Try a different move, or turn on hints.'
  }
  private press(key: string, delta?: number) {
    let step = this.part
    if (!step) return
    // A turn can continue after first reaching the highlighted item.
    const last = this.path[this.index - 1]
    if (delta && last?.change && last.grip.keys.at(-1) === key && this.view.browser) {
      this.index--
      this.position = last.change.end
      step = last
    }
    const keys = step.grip.keys
    const modifier = keys.length > 1 ? keys[0] : undefined
    const target = keys.at(-1)!
    if (key === modifier) {
      this.notice = ''
      return
    }
    if (key !== target) {
      this.warn(step.change ? 'Stay on this screen. ' + step.hint : 'Look for ' + step.label + '.')
      return
    }
    if (modifier && !this.pressed.has(modifier)) {
      this.warn(
        modifier === 'shift'
          ? 'Hold Shift first. You can tap it once to latch.'
          : modifier === 'rec'
            ? 'Hold Record while you tap Play.'
            : modifier === 'stop'
              ? 'Keep Stop down while you press the arrow.'
              : 'Keep Help down while you play that key.',
      )
      return
    }
    if (this.deck && ['stop', 'rec'].some((k) => this.pressed.has(k) && !keys.includes(k))) {
      this.warn('Let go of the previous buttons first.')
      return
    }
    if (!keys.includes('shift') && this.pressed.has('shift')) {
      this.warn('Release Shift before this move.')
      return
    }
    if (step.change) {
      if (this.deck) {
        if (!delta || Math.sign(delta) !== step.grip.direction) {
          this.warn(step.hint)
          return
        }
        this.advance()
        return
      }
      if (!delta) {
        this.warn('Drag the dial, or use the + and − buttons.')
        return
      }
      const m = step.state(this.position)
      const limit = m.browser ? m.browser.items.length - 1 : m.page === 'input' ? 3 : 2
      this.position = clamp(this.position + delta, 0, limit)
      this.notice = ''
      if (this.position !== step.change.end) return
    }
    this.advance()
  }
  input(e: PracticeInput) {
    if ('reset' in e) {
      this.held.clear()
      this.latched.clear()
      this.consumed.clear()
      return
    }
    if ('dial' in e) {
      if (!this.done && Number.isFinite(e.delta) && Math.round(e.delta))
        this.press('k' + e.dial, Math.round(e.delta))
      return
    }
    if (e.down) {
      if (this.done || this.held.has(e.source)) return
      this.held.set(e.source, e.key)
      if (this.latched.delete(e.key)) {
        this.consumed.add(e.source)
        this.notice = ''
        return
      }
      this.press(e.key)
    } else {
      const key = this.held.get(e.source)
      this.held.delete(e.source)
      if (this.consumed.delete(e.source) || !key || this.done) return
      // Click-to-latch only for the modifier requested by this step.
      const keys = this.part!.grip.keys
      if (/^(tap|touch):/.test(e.source) && keys.length > 1 && key === keys[0]) this.latched.add(key)
    }
  }
  tap(key: string) {
    this.input({ source: 'tap:' + key, key, down: true })
    this.input({ source: 'tap:' + key, key, down: false })
  }
  pose(hands: boolean, notes: boolean) {
    const hints = this.hints && !this.done
    const step = this.part ?? this.path.at(-1)!
    const pose = movieActor(this.movie, pathFrame(step), hints && hands, notes)
    pose.preview = this.view
    if (pose.plug !== undefined) pose.plug = this.done ? 1 : hints ? 0 : undefined
    pose.fixedFrame = true
    pose.pressed = this.pressed
    if (!hints) {
      pose.dial = undefined
      pose.lit = []
      for (const mark of pose.marks.values()) mark.active = false
      if (!notes) pose.marks.clear()
    }
    for (const g of pose.gestures) if (!pose.pressed.has(g.key)) g.touch *= 0.36
    if (pose.dial && step.change) {
      pose.dial.angle = (this.position - step.change.start) * 0.24
      for (const g of pose.gestures) if (g.angle !== undefined) g.angle = pose.dial.angle
    }
    return pose
  }
}
/** A button-order rehearsal has no clock. Show the moment just before
 * contact, then the result of that move. A correct turn stands in for
 * the full dial travel. The sounding example teaches duration. */
function deckPractice(movie: Movie): PathPart[] {
  const moves = movie.deck
  if (!moves?.length) throw new Error('No tape gestures in this example.')
  return moves.map((step, i) => {
    const { grip, at, lift, label, hint } = step
    const before = Math.max(0, at - 0.16)
    const after =
      i === moves.length - 1 ? movie.duration - 0.001 : Math.min(moves[i + 1].at - 0.05, lift + 0.1)
    const state = (position: number) => movie.sample(position === 0 ? before : after).state
    return {
      grip,
      label,
      hint,
      from: at,
      until: lift,
      state,
      ...(grip.direction ? { change: { start: 0, end: 1 } } : {}),
    }
  })
}
