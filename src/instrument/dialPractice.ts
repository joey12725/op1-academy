import { withLocalSound } from './localSound'
import { settingFraction } from './dialTrace'
import { midiPositions, turnTarget } from '../audio/targets'
import { clamp } from '../lib/music'
import { encoderColors, screenGroups } from './displayProtocol.mjs'
import { ratioIndex, fmPosition, fmLayout } from '../audio/fm'
import { dialLimits, dialValue, isSampler, otherPosition, toggleDial } from './dialLimits'
import type { PracticeInput } from './entryPractice'
import { screenDials } from './machine'
import { screenMovie, type Movie, type ScreenSpec } from './movie'
import type { Quad } from './patches'
import { movieActor } from './movieActor'

const targetTime = (movie: Movie) => movie.duration * settingFraction(movie.request)
export function canRehearseDial(movie: Movie) {
  return (
    !!movie.targets && !!movie.request && movie.request.screen !== 'Clock' && movie.startValue !== undefined
  )
}

export function dialQuestion(name: string, i: number, voice?: string) {
  if (name === 'Envelope' && voice === 'drum')
    return [
      'Which hit has the sharper first click?',
      'Which setting brings the whole kit forward?',
      'How much body can you hear just after the first click?',
      'How long does the first part of the hit stand out?',
    ][i]
  const choices: Record<string, string[]> = {
    Envelope: [
      'Which note starts more slowly?',
      'Does the first peak linger or fall away?',
      'Which sound stays louder while you hold the key?',
      'How long does the note hang in the air after you let go?',
    ],
    Drum: [
      'Does the hit get heavier or thinner?',
      'Can you still hear the first click of the hit?',
      'Did the tail get cut off?',
      'What changes when the finger comes up?',
    ],
    Sampler: [
      'Is the attack still there?',
      'Where does the repetition begin?',
      'Is there a bump where the loop wraps around?',
      'How much of the tail is left?',
    ],
    Spring: [
      'Which room sounds darker?',
      'How does the tail move?',
      'Which tail fades faster?',
      'How far away does the note feel?',
    ],
    Delay: [
      'How far apart are the echoes?',
      'Are the echoes crowding the next beat?',
      'How many repeats can you hear?',
      'Can you still pick out the dry note?',
    ],
    Equalizer: [
      'Which version has more weight?',
      'Is the middle clearer or more crowded?',
      'How much sparkle is on the hats?',
      'How strong is the change in tone?',
    ],
    'Play mode': ['Can you hear both notes at once?', 'Does the pitch step or slide?'],
  }
  if (name === 'Pan') return 'Use headphones. Which side did the part move toward?'
  if (name === 'Levels') return 'Which part moved closer to the front?'
  if (name === 'Drive') return 'What happens to the kick and the sound right after it?'
  if (screenGroups.Modulation.includes(name))
    return 'Which part of the sound moves, and how fast does it change?'
  if (name === 'Master effect') return 'Which part of the loop gives away the effect?'
  return choices[name]?.[i] ?? 'Listen for one change. Is it in the attack, the color or the tail?'
}

export class DialPractice {
  readonly goal: Movie
  readonly spec: ScreenSpec
  readonly index: number
  readonly targets: Quad
  readonly start: number
  readonly want: number
  readonly name: string
  readonly color: string
  readonly shiftNeeded: boolean
  readonly range: [number, number]
  readonly question: string
  readonly desired: string | number
  readonly voice: 'synth' | 'drum'
  readonly shiftKeys = new Set<string>()
  value: number
  own: Movie
  hints = true
  message = ''
  moved = false
  tapped = false
  private readonly audio?: AudioBuffer
  constructor(movie: Movie) {
    this.audio = movie.sampleAudio
    if (!canRehearseDial(movie)) throw Error('This screen has no dial exercise.')
    this.spec = movie.request!
    const aim = movie.sample(targetTime(movie))
    this.voice = aim.state.kind
    this.index = aim.dial ?? 0
    this.color = encoderColors[this.index]
    this.targets = movie.targets!
    this.want = this.targets[this.index]
    this.range = dialLimits(this.spec, this.index, this.targets)
    this.shiftNeeded = aim.state.shift
    const dials = screenDials(aim.state)
    this.name = dials.labels[this.index]
    this.desired = dials.values[this.index]
    this.question = dialQuestion(
      this.spec.effect && this.spec.screen === 'Master effect' ? this.spec.effect : this.spec.screen,
      this.index,
      this.voice,
    )
    this.goal = this.fixed(this.want)
    let start = movie.startValue!
    if (this.same(start)) start = otherPosition(this.spec, this.index, this.targets)
    if (this.same(start)) start = this.same(this.range[0]) ? this.range[1] : this.range[0]
    this.start = this.value = start
    this.own = this.fixed(this.value)
  }
  get needsShift() {
    return this.shiftNeeded !== !!this.shiftKeys.size
  }
  get done() {
    return this.matched && (!this.spec.bypass || this.tapped)
  }
  get colorLabel() {
    return this.color[0].toUpperCase() + this.color.slice(1)
  }
  get reading() {
    return this.read(this.own)
  }
  private read(movie: Movie) {
    return screenDials(movie.sample(0).state).values[this.index]
  }
  private fixed(n: number) {
    const values = [...this.targets] as Quad
    values[this.index] = n
    if (this.spec.screen === 'Drive' && this.shiftNeeded && this.index < 2) {
      const other = 1 - this.index
      values[other] = clamp(this.targets[other] + n - this.want, 0, 99)
    }
    return withLocalSound(
      screenMovie({ ...this.spec, trace: undefined, bypass: false, turn: this.color, values, from: n }),
      this.audio,
    )
  }
  private same(n: number) {
    if (typeof this.desired === 'string') return this.read(this.fixed(n)) === this.desired
    if (isSampler(this.spec)) {
      if (this.spec.screen === 'Drum' && this.index === 0) return this.read(this.fixed(n)) === this.desired
      const window = this.range[1] - this.range[0]
      return (
        Math.abs(n - this.want) <= Math.max(0.005, Math.min(this.shiftNeeded ? 0.01 : 0.1, window * 0.07))
      )
    }
    const exact = this.range[1] - this.range[0] <= 8 || toggleDial(this.spec, this.index)
    return Math.abs(n - this.want) <= (exact ? 0 : 2)
  }
  get matched() {
    return this.moved && this.same(this.value)
  }
  get waitingForBypass() {
    return this.spec.bypass && this.matched && !this.tapped
  }
  get hint() {
    if (this.message) return this.message
    if (!this.hints) return 'Switch between the two sounds. Find the setting by ear, then check.'
    if (this.done) return 'You found it. Pick the sound you would keep for your own loop.'
    if (this.waitingForBypass) return 'Now tap T3 to hear the whole mix without the effect.'
    if (this.shiftNeeded && !this.shiftKeys.size) return 'Hold Shift to reach the second function.'
    const direction = this.value > this.want ? 'down' : 'up'
    return (
      'Turn ' +
      this.color +
      ' ' +
      direction +
      ' until ' +
      this.name.toLowerCase() +
      ' reads ' +
      this.desired +
      '.'
    )
  }
  private change(n: number) {
    this.value = dialValue(this.spec, this.index, this.targets, n)
    this.own = this.fixed(this.value)
    this.moved = true
    this.message = ''
    this.tapped = false
  }
  canTurn(index: number) {
    if (index !== this.index) {
      const role = screenDials(this.own.sample(0).state).labels[index]
      this.message =
        (role ? 'That changes ' + role.toLowerCase() + '. ' : '') +
        'Try ' +
        this.color +
        ' for ' +
        this.name.toLowerCase() +
        '.'
      return false
    }
    if (this.needsShift) {
      this.message = this.shiftNeeded
        ? 'Hold Shift while turning ' + this.color + '.'
        : 'Release Shift for this move.'
      return false
    }
    return true
  }
  slide(value: number) {
    if (this.canTurn(this.index)) this.change(value)
  }
  turn(index: number, delta: number) {
    if (!this.canTurn(index) || !Number.isFinite(delta)) return
    const d = Math.round(delta)
    if (!d) return
    if (this.spec.screen === 'FM' && index === 1) return this.change(fmPosition(ratioIndex(this.value) + d))
    if (this.spec.screen === 'FM' && index === 2)
      return this.change(clamp(fmLayout(this.value) + d, 0, 8) * 12)
    if (toggleDial(this.spec, index)) return this.change(d > 0 ? 99 : 0)
    if (screenGroups.Modulation.includes(this.spec.screen) && !(this.shiftNeeded && index === 3)) {
      const p = structuredClone(this.own.sample(0).state.patch)
      turnTarget(p, index, d)
      return this.change((p.lfo === 'MIDI' ? midiPositions(p) : p.mod)[index])
    }
    if (isSampler(this.spec)) {
      const trim = index === 1 || index === 2
      const increment =
        this.spec.screen === 'Drum'
          ? trim
            ? this.shiftNeeded
              ? 0.01
              : 0.2
            : index === 0
              ? 1 / 0.48
              : this.shiftNeeded
                ? 1.32
                : 1
          : trim && this.shiftNeeded
            ? 0.01
            : 1
      const next = this.value + d * increment
      return this.change((this.want - this.value) * (this.want - next) <= 0 ? this.want : next)
    }
    this.change(this.value + d)
  }
  input(event: PracticeInput) {
    if ('reset' in event) {
      this.shiftKeys.clear()
      this.message = ''
      return
    }
    if ('dial' in event) return this.turn(event.dial, event.delta)
    if (event.key === 'shift') {
      if (event.down) this.shiftKeys.add(event.source)
      else this.shiftKeys.delete(event.source)
      this.message = ''
    } else if (event.down && this.waitingForBypass && event.key === 't3') {
      this.tapped = true
      this.message = ''
    } else if (event.down && /^k[0-3]$/.test(event.key)) {
      if (this.canTurn(Number(event.key[1]))) this.message = 'Drag the dial up or down, or use its wheel.'
    }
  }
  reset(blind: boolean) {
    this.hints = !blind
    this.shiftKeys.clear()
    this.value = this.start
    this.own = this.fixed(this.start)
    this.tapped = this.moved = false
    this.message = ''
  }
  pose(hands: boolean, notes: boolean, seconds: number) {
    const m = this.own
    const pose = movieActor(m, 0.37 * m.duration, hands && this.hints, notes)
    const current = m.sample(seconds).state
    if (this.spec.bypass) current.settings.mix.fxOn = !this.tapped
    pose.preview = current
    pose.screenTime = seconds * 1000
    pose.fixedFrame = true
    pose.pressed = new Set(this.shiftKeys.size ? ['shift'] : [])
    const angle =
      clamp((this.value - this.start) / Math.max(1, Math.abs(this.want - this.start)), -1, 1) * 1.04
    if (pose.dial) pose.dial.angle = angle
    for (const g of pose.gestures) {
      if (g.angle !== undefined) g.angle = angle
      if (g.key === 'shift' && !this.shiftKeys.size) g.touch = 0.32
    }
    if (!this.hints) pose.lit = []
    if (this.waitingForBypass) {
      pose.lit = ['t3']
      if (hands && this.hints) pose.gestures = [{ key: 't3', hand: 'L', finger: 2, touch: 0.3, weight: 1 }]
    }
    return pose
  }
}
