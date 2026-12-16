import { clamp, mod } from '../lib/music'
import { demonstrate, span } from './demonstration'
import type { Grip, RecipeId } from '../course/recipes'
import type { ScreenSpec, Movie } from './movie'
import type { blankScreen } from './exampleScreen'
import type { Region } from '../audio/tape'

export type DeckMove = {
  at: number
  lift: number
  grip: Grip
  label: string
  hint: string
}

type DeckState = ReturnType<typeof blankScreen>
type Program = {
  setup: string
  guide: RecipeId
  beats: number
  moves: DeckMove[]
  update: (beat: number) => string | undefined
}

function doAt(
  at: number,
  id: string,
  label: string,
  hint: string,
  hold = 0.43,
  direction?: -1 | 1,
): DeckMove {
  return { at, lift: at + hold, grip: { keys: id.split('+'), choice: false, direction }, label, hint }
}

const join = (beat: number, start: number, len: number) => clamp((beat - start) / len)
const move = (beat: number, start: number, len: number) => {
  const x = join(beat, start, len)
  return x * x * (3 - 2 * x)
}

function gestureAt(steps: DeckMove[], beat: number) {
  const i = Math.max(
    0,
    steps.findLastIndex((s) => s.at <= beat + 0.4),
  )
  const action = steps[i],
    grip = action.grip
  const keys = grip.keys
  const dial = keys.some((k) => /^k[0-3]$/.test(k))
  const chord = keys.length > 1
  const duration = span(grip)
  const touch = (dial ? 0.4 : 0.36) + (chord ? 0.31 : 0)
  const release = dial ? touch + 0.83 : duration - 0.28
  const t =
    beat < action.at
      ? touch * join(beat, action.at - 0.47, 0.47)
      : beat < action.lift
        ? touch + (release - touch) * join(beat, action.at, action.lift - action.at)
        : release + (duration - release) * join(beat, action.lift, 0.3)
  const g = demonstrate({ keys, text: action.label, grips: [grip] }, Math.min(duration - 0.00001, t))
  g.index = i
  const visibility = clamp(Math.min((beat - action.at + 0.47) / 0.2, (action.lift + 0.3 - beat) / 0.17))
  // Use the exact same contact boundaries as the audio, including the
  // held modifier before the second finger reaches a chord.
  g.pressed = keys.filter(
    (k, j) =>
      !k.startsWith('k') &&
      beat >= action.at - (chord && j === 0 ? 0.22 : 0) &&
      beat < action.lift + (chord && j === 0 ? 0.05 : 0),
  )
  for (const c of g.cues) c.weight *= visibility
  if (!visibility) {
    g.lit = []
    g.cues = []
    g.dial = undefined
  }
  return { g, action }
}

export const switchingLoops = (mode?: string) =>
  ['queue next', 'jump now', 'queue back', 'leave and return'].includes(mode ?? '')

/** All clocks use quarter notes. The deck monitor and its on-screen
 * spool read the same position, except where Chop repeats a short slice. */
export function tapeBeat(title: string, b: number, monitor = false, mode?: string): number {
  if (title === 'Loop') {
    if (switchingLoops(mode)) {
      if (mode === 'jump now') return mod(b, 4) + (b < 2 ? 0 : 4)
      if (mode === 'queue back') return mod(b, 4) + (b < 4 ? 4 : 0)
      return mod(b, 4) + (b < 4 || (mode === 'leave and return' && b >= 8) ? 0 : 4)
    }
    if (mode === 'loop a take') return b < 3 ? (monitor ? -1 : b < 1 ? 5 : 4) : 4 + mod(b - 3, 4)
    return b < 6 ? (monitor ? -1 : b < 1.75 || b >= 5 ? 0 : 4) : mod(b - 6, 4)
  }
  if (title === 'Break') return mode === 'loop' ? mod(b, 4) : b < 3 ? b : b < 5 ? 3 : b - 2
  if (title === 'Reverse') return mode === 'play backwards' ? 8 - b : b < 3 ? b : b < 5 ? 6 - b : b - 4
  if (title === 'Chop' && monitor && b >= 3 && b < 5) return 3 + mod(b - 3, 0.25)
  if (title === 'Tape') return recordBeat(b, monitor, mode)
  if (title === 'Lift and drop') return editBeat(b, monitor, mode)
  if (title === 'Album') return albumBeat(b, monitor, mode)
  return b
}

function windowMoves(m: DeckState, v: ScreenSpec, q: number): Program {
  const t = m.tape
  const mode = v.mode
  const take = mode === 'loop a take'
  const switching = switchingLoops(mode)
  if (switching) {
    const immediate = mode === 'jump now',
      back = mode === 'queue back',
      both = mode === 'leave and return'
    const moves = [
      doAt(
        immediate ? 1 : 2,
        back ? 'shift+left' : 'shift+right',
        back ? 'Shift + ←' : 'Shift + →',
        back ? 'Queue the previous loop.' : 'Queue the next loop.',
      ),
    ]
    if (immediate) moves.push(doAt(2, 'play', 'Play', 'Jump on beat three. The beat stays in place.'))
    if (both) moves.push(doAt(6, 'shift+left', 'Shift + ←', 'Queue the first bar again.'))
    t.regions = [
      [{ start: 0, end: 4 * q }],
      [{ start: 0, end: 8 * q }],
      [{ start: 0, end: 4 * q }],
      [{ start: 0, end: 8 * q }],
    ]
    return {
      beats: both ? 12 : 8,
      guide: 'loop',
      moves,
      setup:
        'Tape · two neighboring one-bar sections. The first has all four tracks. The second has only hats and the high tune. Start with Loop and Play on.',
      update(b) {
        t.loop = true
        const second = t.position >= 4 * q
        t.inPoint = second ? 4 * q : 0
        t.outPoint = t.inPoint + 4 * q
        const pending = (b >= moves[0].at && b < (immediate ? 2 : 4)) || (both && b >= 6 && b < 8)
        t.queued = pending ? { start: second ? 0 : 4 * q, end: second ? 4 * q : 8 * q } : undefined
        if (pending)
          return immediate
            ? 'Next loop ready · tap Play on three'
            : 'Wait for one · the green marks show what’s next'
        if (immediate && b >= 2) return 'Same beat · hear the thinner part now'
        if (b >= 4)
          return second
            ? both && b < 6
              ? 'Kick out · Shift + ← on three'
              : 'Hats and high notes alone'
            : 'Kick and bass return on one'
        return back
          ? 'Shift + ← on three · queue the full groove'
          : immediate
            ? 'Shift + → on two · queue the next bar'
            : 'Shift + → on three · queue the next bar'
      },
    }
  }
  if (take) t.regions[t.track] = [{ start: 4 * q, end: 8 * q }]
  const when = take ? 3 : 6
  return {
    beats: when + 8,
    guide: 'loop',
    setup: take
      ? 'Tape · stop over a recorded take.'
      : 'Tape · stop at a bar line with Beat Match on. Choose one bar.',
    moves: take
      ? [
          doAt(1, 'shift+s3', 'Shift + 3', 'Set both loop ends around this take.'),
          doAt(2, 'stop', 'Stop', 'While stopped, return to the start of the loop.'),
          doAt(3, 'play', 'Play', 'Listen to the same take twice.'),
        ]
      : [
          doAt(0.5, 's1', '1 · In', 'Mark the start.'),
          doAt(1.75, 'shift+right', 'Shift + →', 'Move one bar forward while stopped.'),
          doAt(2.75, 's2', '2 · Out', 'Mark the end of the bar.'),
          doAt(4, 's3', '3 · Loop', 'Turn on the loop.'),
          doAt(5, 'stop', 'Stop', 'Return to the In point.'),
          doAt(6, 'play', 'Play', 'Hear the join as the tape wraps.'),
        ],
    update(b) {
      t.playing = b >= when
      t.inPoint = take && b >= 1 ? 4 * q : 0
      t.outPoint = q * (take ? (b >= 1 ? 8 : 12) : b >= 2.75 ? 4 : 8)
      t.loop = b >= (take ? 1 : 4)
      if (take && b >= 1 && b < 2) t.position = 5 * q
      if (b >= when + 4) return 'Back on one · listen for the join'
    },
  }
}

function trick(m: DeckState, v: ScreenSpec, q: number): Program {
  const title = v.screen
  const t = m.tape
  const key = 4 + ['Break', 'Reverse', 'Chop'].indexOf(title)
  const loop = key === 4 && v.mode === 'loop'
  const reverse = key === 5 && v.mode === 'play backwards'
  t.loop = loop
  t.inPoint = 0
  t.outPoint = 4 * q
  return {
    beats: 8,
    guide: 'tricks',
    setup: reverse
      ? 'Tape · stopped at the end of two bars.'
      : loop
        ? 'Tape · play a one-bar loop. Time continues under the break.'
        : 'Tape · start playback with Loop off.',
    moves: reverse
      ? [doAt(0, 'shift+play', 'Shift + Play', 'Run the tape backwards.')]
      : [
          doAt(0, 'play', 'Play', 'Start the groove.'),
          doAt(
            3,
            's' + key,
            String(key) + ' · ' + title,
            'Hold ' + key + ' for two beats. Release on beat two.',
            2,
          ),
        ],
    update(b) {
      const inside = b >= 3 && b < 5
      t.break = key === 4 && inside
      t.reverse = reverse || (key === 5 && inside)
      t.stutter = key === 6 && inside
      if (reverse) return 'Shift + Play · backwards until Stop'
      return inside
        ? loop
          ? '4 down · count through the silence'
          : 'Hold ' + key + ' · ' + title
        : b < 3
          ? 'Play · hold ' + key + ' on beat four'
          : 'Release ' + key + (loop ? ' · still on the beat' : ' · hear the return')
    },
  }
}
// Integral of a two-beat eased speed change from 1× to half speed.
function slowTravel(b: number) {
  const x = join(b, 2, 2),
    y = join(b, 6, 2)
  const area = (t: number) => t * t * t * (1 - t / 2)
  return b - area(x) - clamp(b - 4, 0, 4) * 0.5 + area(y)
}
function recordBeat(b: number, monitor: boolean, mode?: string) {
  if (mode === 'speed') return slowTravel(b)
  if (mode === 'crank') {
    if (b >= 9) return b - 9
    if (monitor) return -1
    if (b >= 8) return 0
    return 3 * move(b, 2, 2) - move(b, 5, 1.25)
  }
  if (monitor && (b < 2 || b >= 6)) return -1
  return clamp(b - 2, 0, 4)
}
function record(m: DeckState, v: ScreenSpec, q: number): Program {
  const t = m.tape
  const track = t.track
  const mode = v.mode
  if (mode === 'speed')
    return {
      beats: 10,
      guide: 'speed',
      setup: 'Tape · play a recorded phrase. White changes both speed and pitch.',
      moves: [
        doAt(0, 'play', 'Play', 'Listen for the first note.'),
        doAt(2, 'k2', 'White ↓', 'Turn white left until the sound is an octave lower.', 2, -1),
        doAt(6, 'k2', 'White ↑', 'Turn white back to the starting speed.', 2, 1),
      ],
      update(b) {
        t.speed = 1 - 0.5 * move(b, 2, 2) + 0.5 * move(b, 6, 2)
        m.settings.clock = 0
        if (b >= 8) return 'Original speed · same pitch again'
        if (b >= 4 && b < 6) return 'Half speed · one octave down'
      },
    }
  if (mode === 'crank')
    return {
      beats: 12,
      guide: 'crank',
      setup:
        'Tape · use a spare track. Feed a sustained sound as you turn blue. The example replays a prepared sound.',
      moves: [
        doAt(0.6, 'shift+rec', 'Shift + Rec', 'Arm manual recording. The reels wait.'),
        doAt(2, 'k0', 'Blue →', 'Move the tape forward with blue.', 2, 1),
        doAt(5, 'k0', 'Blue ←', 'Turn blue back over the last part.', 1.25, -1),
        doAt(7, 'stop', 'Stop', 'End the recording.'),
        doAt(8, 'stop+left', 'Stop + ←', 'Return to the start of Tape.'),
        doAt(9, 'play', 'Play', 'Listen back at normal speed.'),
      ],
      update(b) {
        t.manual = t.recording = b >= 0.6 && b < 7
        t.playing = t.manual || b >= 9
        t.regions[track] = b <= 2 ? [] : [{ start: 0, end: 3 * move(b, 2, 2) * q }]
      },
    }
  const over = mode === 'overdub'
  return {
    beats: 8,
    guide: 'tape',
    setup: over
      ? 'Tape · an overdub adds to the sound here. Back up before recording over a take.'
      : 'Tape · choose an empty track. Check the orange input level.',
    moves: [
      doAt(0.5, 't' + (track + 1), 'T' + (track + 1), 'Select track ' + (track + 1) + '.'),
      doAt(2, 'rec+play', 'Record + Play', 'Hold Record and tap Play.'),
      doAt(6, 'stop', 'Stop', 'Stop after one bar.'),
    ],
    update(b) {
      t.track = b < 0.5 ? (track + 1) % 4 : track
      t.recording = t.playing = b >= 2 && b < 6
      m.tapeArmed = b >= 1.78 && b < 2
      t.regions[track] = over
        ? [{ start: 0, end: q * 4 }]
        : b <= 2
          ? []
          : [{ start: 0, end: q * clamp(b - 2, 0, 4) }]
      if (b >= 6) return 'Stop · the take stays on T' + (track + 1)
      if (b >= 2.6)
        return over ? 'Add one part · the first layer stays' : 'Recording continues · both keys up'
    },
  }
}

function editBeat(b: number, monitor: boolean, mode?: string) {
  if (b >= 9) return b - 9
  if (monitor) return -1
  if (b >= 7.5) return 0
  if (mode === 'split' || mode === 'join') return 4
  if (mode === 'slide') return 3 + 2 * move(b, 2, 2)
  if (b >= 5) return mode === 'repeat drop' && b >= 6.25 ? 9 : 7
  return b < 1 ? 3 : 2 + 3 * move(b, 2.5, 1.75)
}
function edit(m: DeckState, v: ScreenSpec, q: number): Program {
  const t = m.tape
  const track = t.track
  const mode = v.mode
  const all = mode === 'lift all'
  const parts = (...rows: number[][]): Region[] =>
    rows.map(([start, end]) => ({ start: start * q, end: end * q }))
  const moves =
    mode === 'slide'
      ? [doAt(2, 'shift+k0', 'Shift + blue', 'Slide the take right into empty space.', 2, 1)]
      : mode === 'split'
        ? [doAt(2, 'split', 'Scissors', 'Split the selected take at the playhead.')]
        : mode === 'join'
          ? [doAt(2, 'shift+split', 'Shift + scissors', 'Join the two neighbors.')]
          : [
              doAt(
                1,
                all ? 'shift+lift' : 'lift',
                all ? 'Shift + Lift' : 'Lift',
                all ? 'Lift this span across all four tracks.' : 'Lift the selected take into memory.',
              ),
              doAt(2.5, 'k0', 'Blue →', 'Turn blue to move to a blank space.', 1.75, 1),
              doAt(5, 'drop', 'Drop', 'Put the take here. The head moves to its end.'),
            ]
  if (mode === 'repeat drop')
    moves.push(doAt(6.25, 'drop', 'Drop again', 'Repeat the same take from memory.'))
  moves.push(
    doAt(7.5, 'stop+left', 'Stop + ←', 'Jump to the start of Tape.'),
    doAt(9, 'play', 'Play', 'Listen back from the start.'),
  )
  return {
    beats: 18,
    guide: 'edit',
    moves,
    setup: 'Tape · Loop off. Practice on a backed-up copy. The blue take is ready for editing.',
    update(b) {
      t.playing = b >= 9
      if (mode === 'split' || mode === 'join') {
        t.regions[track] = (mode === 'join' ? b < 2 : b >= 2) ? parts([2, 4], [4, 6]) : parts([2, 6])
      } else if (mode === 'slide') {
        const offset = 2 * move(b, 2, 2)
        t.regions[track] = parts([2 + offset, 4 + offset])
      } else {
        const layers =
          b < 1
            ? parts([2, 4])
            : b < 5
              ? []
              : mode === 'repeat drop' && b >= 6.25
                ? parts([5, 7], [7, 9])
                : parts([5, 7])
        t.regions[track] = layers
        if (all)
          for (let i = 0; i < 4; i++)
            if (i !== track)
              t.regions[i] = b < 1 ? parts([0, 4]) : b < 5 ? parts([0, 2]) : parts([0, 2], [5, 7])
      }
      if (b >= 9) return b < 11 ? 'Listen from the start' : 'Hear where the part lands'
      if (b >= 4.5 && b < 7 && (mode === 'split' || mode === 'join' || mode === 'slide'))
        return mode === 'split'
          ? 'Two takes · the sound is unchanged'
          : mode === 'join'
            ? 'One take · the sound is unchanged'
            : 'The take starts two beats later'
    },
  }
}

function albumBeat(b: number, monitor: boolean, mode?: string) {
  if (mode === 'listen') return monitor && (b < 2 || b >= 6) ? -1 : clamp(b - 2, 0, 4)
  if (monitor && (b < 3 || b >= 9.5)) return -1
  return clamp(b - 3, 0, 6.5)
}
function album(m: DeckState, v: ScreenSpec, q: number): Program {
  const side = v.side ?? 0
  const name = side ? 'B' : 'A'
  if (v.mode === 'listen')
    return {
      beats: 8,
      guide: 'album',
      setup: 'Album · switch to a recorded side with T4. T2 plays it without recording.',
      moves: [
        doAt(0.5, 't4', 'T4 · Side', 'Choose side ' + name + '.'),
        doAt(2, 't2', 'T2 · Play', 'Play the side.'),
        doAt(6, 't3', 'T3 · Stop', 'Stop the record.'),
      ],
      update(b) {
        m.settings.album = b < 0.5 ? 1 - side : side
        m.albumFlip = b < 0.5 ? 1 : clamp(((b - 0.5) * q) / 0.45)
        m.albumPlaying = b >= 2 && b < 6
        m.albumPosition = q * clamp(b - 2, 0, 4)
        m.tape.position = 0
        m.tape.playing = false
      },
    }
  return {
    beats: 11,
    guide: 'album',
    setup:
      'Album · side ' +
      name +
      ' selected. Back up this side first. T1 will replace it on the real instrument.',
    moves: [
      doAt(0.6, 't1', 'T1 · Record', 'Record the master output on side ' + name + '.'),
      doAt(1.75, 'tape', 'Tape', 'Switch to Tape. Album keeps recording.'),
      doAt(3, 'play', 'Play', 'Roll the tape.'),
      doAt(7.35, 'album', 'Album', 'Return to Album. Tape is still playing.'),
      doAt(8.35, 't3', 'T3 · Stop', 'Stop recording the side.'),
      doAt(9.5, 'stop', 'Stop', 'Stop the tape too.'),
    ],
    update(b) {
      m.page = b >= 1.75 && b < 7.35 ? 'tape' : 'album'
      m.albumRecording = b >= 0.6 && b < 8.35
      m.albumPosition = q * clamp(b - 0.6, 0, 7.75)
      m.tape.playing = b >= 3 && b < 9.5
      if (b >= 4 && b < 6.95) return 'Side ' + name + ' is recording the master mix'
    },
  }
}
export function tapeScene(v: ScreenSpec, m: DeckState): Movie {
  const title = v.screen
  const t = m.tape
  const quarter = 60 / m.tempo
  m.page = title === 'Album' ? 'album' : 'tape'
  m.settings.album = v.side ?? 0
  m.settings.clock = 1
  t.track = (v.track ?? 2) - 1
  t.playing = true
  t.regions = Array.from({ length: 4 }, (_, i) => [{ start: 0, end: quarter * (i ? 10 : 12) }])
  if (v.values) t.level = v.values[3]
  const script =
    title === 'Album'
      ? album(m, v, quarter)
      : title === 'Tape'
        ? record(m, v, quarter)
        : title === 'Loop'
          ? windowMoves(m, v, quarter)
          : title === 'Lift and drop'
            ? edit(m, v, quarter)
            : trick(m, v, quarter)
  return {
    title,
    guide: script.guide,
    setup: script.setup,
    duration: quarter * script.beats,
    deck: script.moves.map((s) => ({ ...s, at: s.at * quarter, lift: s.lift * quarter })),
    sample(seconds) {
      const beat = clamp(seconds / quarter, 0, script.beats)
      t.position = quarter * tapeBeat(title, beat, false, v.mode)
      const { g, action } = gestureAt(script.moves, beat)
      m.shift = g.pressed.includes('shift')
      const cue = script.update(beat) ?? action.hint
      const sparse = title === 'Loop' && switchingLoops(v.mode) && t.position >= 4 * quarter
      t.peaks = t.volumes.map((_, i) =>
        t.playing && !t.break && !(sparse && i % 2 === 0)
          ? clamp((i % 2 ? 0.42 : 0.71) * Math.exp(-mod(t.position / quarter, i === 1 ? 0.5 : 1) * 5), 0, 1)
          : 0,
      )
      return { state: m, cue, gesture: g, dial: g.dial ? Number(g.dial.id.slice(1)) : undefined }
    },
  }
}

/** Seek into a stem by its original tape coordinate. The silent gap at
 * the old location and the repeated Drop use the same source samples. */
export function editSource(mode: string | undefined, beat: number, part: number, track: number) {
  if (part !== track && mode !== 'lift all') return beat
  if (mode === 'split' || mode === 'join') return beat >= 2 && beat < 6 ? beat : -1
  if (mode === 'slide') return beat >= 4 && beat < 6 ? beat - 2 : -1
  if (mode === 'lift all' && beat < 2 && part !== track) return beat
  if (mode === 'repeat drop' && beat >= 7 && beat < 9) return beat - 5
  return beat >= 5 && beat < 7 ? beat - 3 : -1
}
