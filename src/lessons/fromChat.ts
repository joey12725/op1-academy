import type { ChatMessage } from '../lib/teacher'
import type { Phrase } from '../lib/music'
import { gridPhrase } from '../course/patterns'
import { recipes } from '../course/recipes'
import { readVisual } from '../instrument/displayProtocol.mjs'
import type { ScreenSpec } from '../instrument/movie'
import type { PartRole } from './midi'
import { choices } from './passage'
import { passage, type Passage } from './types'
import { lessonRequest, removeLinks, roleFrom, type RequestSeed } from './request'
import type { Prepared } from './author'

export type ChatExample = {
  title: string
  words: { question?: string; answer: string }
  screens: ScreenSpec[]
  target?: Passage
  beat?: boolean
}

function examplePart(phrase: Phrase, tempo: number, role: PartRole) {
  // The demo and the practice lane use the same physical keys and zero-based
  // beats. Only trim releases at the loop boundary (a swung hat can cross it).
  const [patch, alternate] = choices(phrase.kind === 'drum' ? 'Drums' : role)
  const parsed = passage.safeParse({
    kind: phrase.kind,
    beats: phrase.beats,
    meter: phrase.meter,
    bpm: Math.round(tempo),
    octave: 0,
    patch,
    alternate,
    hits: phrase.hits
      .map(({ note, beat, length, velocity }) => ({
        note,
        beat,
        length: Math.min(length, phrase.beats - beat),
        velocity,
      }))
      .sort((a, b) => a.beat - b.beat),
  })
  return parsed.success ? parsed.data : undefined
}

// Only this visible exchange is eligible. No thread history, takes, samples,
// screen films, camera frames or backing settings travel with a lesson.
export function fromReply(
  history: ChatMessage[],
  index: number,
  tempo: number,
  question?: string,
): RequestSeed | undefined {
  const message = history[index]
  if (message?.role !== 'coach' || message.studyId) return
  const previous = history[index - 1]
  const prompt = previous?.role === 'student' ? removeLinks(previous.text).slice(0, 480).trim() : ''
  const action = message.action
  const beat = action?.type === 'groove' ? action.offer : undefined
  const demo = action && 'phrase' in action ? action : undefined
  const phrase = beat ? gridPhrase(beat.grid) : (demo?.phrase ?? message.example?.phrase)
  const bpm = beat?.tempo ?? demo?.bpm ?? message.example?.bpm ?? tempo
  const title =
    removeLinks(action?.label || '')
      .replace(/^[▶►▷▸⏵⏯]\s*/u, '')
      .replace(/\s*[·•-]?\s*\d{2,3}\s*BPM$/i, '')
      .slice(0, 120)
      .trim() || (beat ? 'One bar of drums' : 'Astra’s example')
  const answer = removeLinks(message.text).slice(0, 900).trim() || title
  let role = roleFrom(prompt || answer)
  if (phrase?.kind === 'drum') role = 'Drums'
  else if (phrase && role === 'Drums') role = 'Melody'
  const target = phrase && examplePart(phrase, bpm, role)
  const screens = [message.visual, ...(message.nextScreens ?? [])]
    .map((s) => readVisual(s, Object.keys(recipes)))
    .filter((s): s is ScreenSpec => !!s && s.screen !== 'Erase')
    .slice(0, 4)
  const chat: ChatExample = {
    title,
    words: { question: prompt || undefined, answer },
    screens,
    target,
    beat: !!beat,
  }
  return {
    tab: 'describe',
    role,
    chat,
    question:
      question ||
      (target
        ? 'Teach me this part by ear, then help me make one change of my own.'
        : 'Help me try this idea on the OP-1, then use it in my own music.'),
  }
}

export function chatRequest(text: string, history: ChatMessage[], tempo: number, explicit = false) {
  const seed = lessonRequest(text, explicit)
  if (seed?.tab !== 'describe' || !history.length) return seed
  const refersBack =
    /\b(?:(?:this|that|it) (?:into |as )?(?:an? |my )?(?:\w+[- ]?){0,2}lesson|lesson (?:based on|about|out of|from|on|for|around|with|using) (?:this|that|it|what (?:you|we)|your (?:last |previous )?|the (?:last|previous|above)|the (?:phrase|riff|example|idea|part|beat) (?:you|we))|(?:the|your) (?:last|previous) (?:idea|demo|example|answer|beat|phrase|reply))\b/i.test(
      seed.question,
    )
  if (!refersBack) return seed
  const reply = fromReply(history, history.length - 1, tempo, seed.question)
  if (!reply) return seed
  const focus =
    /\b(?:melody|lead|riff|phrase|line|chords?|bass(?:line)?|drums?|percussion|beat|arrangement|sound|patch|preset)\s+lesson\b|\blesson (?:on|for|about) (?:the )?(?:melody|bass(?:line)?|drums?|chords?|sound|arrangement)\b/i.test(
      seed.question,
    )
  return focus ? { ...reply, role: seed.role } : reply
}

export function prepareExample(chat: ChatExample, role: PartRole): Prepared {
  const t = chat.target
  const sameInstrument =
    role === 'Sound' || role === 'Arrangement' || (role === 'Drums') === (t?.kind === 'drum')
  const [patch, alternate] = choices(t?.kind === 'drum' ? 'Drums' : role)
  const target = t && sameInstrument ? { ...t, patch, alternate } : undefined
  const change = target
    ? chat.beat
      ? 'One bar from the chat groove, including swing. No backing or drop.'
      : 'Notes and timing from the playable example in chat.'
    : 'Based on a coaching exchange. No recording was used.'
  return {
    source: { kind: 'request', title: chat.title, changes: [change] },
    target,
    example: chat.words,
    screens: !t || sameInstrument ? chat.screens : undefined,
  }
}

export function keepScreens(selected: ScreenSpec[] | undefined, suggested: ScreenSpec[]) {
  if (!selected?.length) return suggested
  const names = new Set(selected.map((s) => s.screen))
  return [...selected, ...suggested.filter((s) => !names.has(s.screen))].slice(0, 5)
}
