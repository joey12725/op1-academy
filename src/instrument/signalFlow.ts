import { demonstrate, moveContacts, span } from './demonstration'
import { blankScreen } from './exampleScreen'
import type { DisplayState } from './machine'
import type { Movie, ScreenSpec } from './movie'
import { clamp } from '../lib/music'
import type { Move } from '../course/recipes'

export const breaks = ['record', 'tracks', 'master', 'volume'] as const
export type BreakPoint = (typeof breaks)[number]
export const stopName: Record<BreakPoint, string> = {
  record: 'New recordings',
  tracks: 'Tape tracks',
  master: 'Master outputs',
  volume: 'Volume knob',
}
export const diagnosis: Record<BreakPoint, string> = {
  record:
    'Tape record level is at zero. Old recordings can still play. Press Tape and turn orange up a little before your next take.',
  tracks:
    'All four Tape tracks are down or muted. Check mutes, then press Mixer and T1. Turn up one track you know has music.',
  master:
    'Both output levels are at zero. Choose Mixer and T4. Hold Shift and turn blue slowly to raise both sides.',
  volume: 'The volume knob is down. Start with a small clockwise turn. This also affects the lesson audio.',
}
export function stopPoints(m: DisplayState): BreakPoint[] {
  const {
    tape: t,
    settings: { mix },
  } = m
  const list: BreakPoint[] = []
  if (mix.volume <= 0) list.push('volume')
  if (!mix.master[0] && !mix.master[1]) list.push('master')
  if (t.volumes.every((v, i) => !v || t.mute[i])) list.push('tracks')
  if (!t.level) list.push('record')
  return list
}
const instructions: Record<BreakPoint, [string, string][]> = {
  record: [
    ['tape', 'Press Tape. Leave Record off.'],
    ['k3', 'Orange · set a recording level'],
  ],
  tracks: [
    ['mixer', 'Press Mixer'],
    ['t1', 'T1 · look for low tracks'],
    ['k0', 'Blue · bring back track one'],
  ],
  master: [
    ['mixer', 'Press Mixer'],
    ['t4', 'T4 · left and right are at zero'],
    ['shift+k0', 'Shift + blue · raise both sides'],
  ],
  volume: [['volume', 'Turn up the volume gently']],
}
const notices: Record<BreakPoint, string> = {
  record: 'Old audio plays. New recording level is zero.',
  tracks: 'The tracks are down. Listen for the drums.',
  master: 'Both outputs are down. Listen for the return.',
  volume: 'The volume is down. Listen for the return.',
}

/** The guide documents a warning when a critical level is zero. These
 * isolated four-bar demonstrations use the same conditions as the live
 * diagram. Existing Tape audio can play even with the record gain at zero. */
export function signalMovie(spec: ScreenSpec, point: BreakPoint): Movie {
  const m = blankScreen(spec.voice ?? 'synth')
  const bpm = spec.bpm ?? 88
  const duration = (16 * 60) / bpm
  const actions = [
    ['shift+mixer', 'Shift + Mixer · find the warning'],
    ...instructions[point],
    ['shift+mixer', 'Shift + Mixer · check the path again'],
  ]
  const grips = actions.map(([key]) => ({ keys: key.split('+'), choice: false }))
  const move: Move = { grips, keys: grips.flatMap((g) => g.keys), text: '' }
  const movement = grips.reduce((total, g) => total + span(g), 0)
  const t = m.tape,
    mix = m.settings.mix
  m.tempo = m.settings.tempo = bpm
  t.playing = true
  t.track = 0
  t.regions = t.volumes.map(() => [{ start: 0, end: duration }])
  return {
    title: 'Signal flow',
    duration,
    guide: 'mix',
    request: spec,
    setup: notices[point],
    contacts: moveContacts(grips).map((c) => {
      const rate = movement / (duration * 0.84)
      const start = duration * 0.08
      return {
        ...c,
        from: start + c.from / rate,
        until: start + c.until / rate,
        turn: c.turn ? (t) => c.turn!((t - start) * rate) : undefined,
      }
    }),
    sample(seconds) {
      const fraction = clamp(seconds / duration)
      const gesture = demonstrate(move, clamp((fraction - 0.08) / 0.84) * (movement - 0.0001))
      const j = gesture.index
      const before = j === 0,
        after = j === actions.length - 1
      const control = actions[j][0]
      const amount = after
        ? 1
        : j === actions.length - 2
          ? gesture.phase > 0.7
            ? 1
            : clamp(Math.abs(gesture.dial?.angle ?? 0) / 1.02)
          : 0
      const vol = Math.round(amount * 65)
      m.page = before || after || point === 'volume' ? 'signal' : point === 'record' ? 'tape' : 'mixer'
      m.shift = gesture.pressed.includes('shift')
      m.tab = point === 'master' && m.page === 'mixer' && control !== 'mixer' ? 3 : 0
      t.level = point === 'record' ? vol : 70
      t.position = fraction * duration
      t.volumes = point === 'tracks' ? [vol, 0, 0, 0] : [70, 59, 65, 48]
      t.peaks = t.volumes.map((v, i) => (v / 99) * (1 - ((fraction * 16 + i * 0.45) % 1)))
      mix.master = point === 'master' ? [vol, vol, 0, 50] : [70, 70, 0, 50]
      mix.volume = point === 'volume' ? vol : 70
      const cue =
        before && gesture.phase > 0.65
          ? notices[point]
          : after && gesture.phase > 0.48
            ? 'Warning cleared · check by ear'
            : actions[j][1]
      return { state: m, cue, gesture }
    },
  }
}
