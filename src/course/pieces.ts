import type { Lesson } from './course'

export type PiecePlan = {
  id: string
  started: number
  name: string
  stage: number
  constraint: number
  goal: string
  source?: string
  move: string
  material?: string
  performance?: string
  reflection: string
  origin: 'hardware' | 'virtual' | 'mixed' | 'unknown'
  next: string
}
export type Piece = PiecePlan & { finished: number; performance: string }
export const challenges = [
  ['One clear idea', 'Use one rhythm in three places. Let a different sound play it each time.'],
  [
    'A longer memory',
    'Catch two bars by ear. Change only bar two. Let that change start a second section.',
  ],
  [
    'A different home',
    'Move your hook to a new starting key. Count half steps between notes, then move the bass the same distance.',
  ],
  [
    'Changing harmony',
    'Start from C, A minor, F and G. Keep one melody note through a change, then move it by a single key.',
  ],
  [
    'Two independent parts',
    'Keep a low pulse with one hand. Let the other answer in the gaps. Record slowly first, then try your performance speed.',
  ],
  [
    'One live pass',
    'Rehearse the transition alone. Turn off hints and perform from memory. Recover on the next downbeat if you miss a cue.',
  ],
  [
    'A new sound palette',
    'Build every part from one recorded sound. Change its length, pitch and envelope until you can hear three separate roles.',
  ],
  [
    'Rework the form',
    'Keep the hook and change the meter, subdivision or genre. Make the final return feel different without turning up the master.',
  ],
] as const
export const sessions = [
  [
    'Catch it by ear',
    'Loop one bar you love. Hum or tap the pulse before you touch a key. Stop playback. Can you find the rhythm on one key, then add the pitches?',
    'Which single detail would you recognize on a different instrument?',
  ],
  [
    'Borrow one move',
    'Keep just the rhythm, direction or gap. Replace the pitches and sound. Record two answers and keep the one you want to hear again.',
    'Could a listener hear the connection even if they never heard the source?',
  ],
  [
    'Develop a second section',
    'Take away the busiest sound. Play a new answer in that space. Bring back the original and change its last beat. Rehearse one bar before and after each change.',
    'When you close your eyes, can you tell where it turns?',
  ],
  [
    'Perform the piece',
    'Aim for 60–90 seconds. Pick a start, a change, a return and an ending. On your OP-1, back up first, rehearse on a copy, then capture a full pass from USB or Album.',
    'Try two endings. A clean stop and a sound left ringing can tell very different stories.',
  ],
  [
    'Listen back',
    'Play the whole take once without editing. At what time do you lean in? Name one musical choice that caused it. Then find one moment to work on next time.',
    'Trust your choice. Feedback from a musician or friend can give you a fresh pair of ears.',
  ],
] as const

export function newPiece(count: number, next = '', now = Date.now()): PiecePlan {
  return {
    id: crypto.randomUUID(),
    name: 'Piece ' + (count + 1),
    started: now,
    stage: 0,
    constraint: count % challenges.length,
    goal: next,
    move: '',
    reflection: '',
    origin: 'unknown',
    next: '',
  }
}
export function earTask(l: Lesson) {
  if (l.id === 'p1-1' || l.id === 'p2-1') return 3
  if (l.id === 'p1-7' || l.id === 'p5-8') return 4
  if (l.project === 4) return 5
  if (l.id === 'p4-6' || l.id === 'p4-7' || l.id === 'p4-8' || l.id === 'p3-8') return 2
  if (l.id === 'p4-1') return 0
  if (l.id === 'p4-2' || l.id === 'p4-4' || l.id === 'p3-5') return 1
  return l.phrase.kind === 'drum' ? 7 : 6
}
