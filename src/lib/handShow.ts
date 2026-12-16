import type { ChatMessage } from './teacher'
import { chatFingering } from './handPlan'
import { walkFor } from '../instrument/walkthrough'
import type { HardwareContent, HardwareStep } from '../instrument/hardwareDemo'
import { localSound, rememberSound } from '../instrument/localSound'
import { requestsHands } from '../instrument/displayProtocol.mjs'
import { gridPhrase } from '../course/patterns'
import { sequenceForPhrase } from '../instrument/sequencers'
import { patchFor } from '../instrument/patches'
import type { ScreenSpec } from '../instrument/movie'
import type { Phrase } from './music'

// Keep the buttons on old messages useful, including after a browser update.
export function handContent(
  message: ChatMessage,
  bpm = 88,
  history: ChatMessage[] = [],
): HardwareContent | undefined {
  const { action, example, hardware } = message
  if (hardware?.steps?.length)
    return buildSteps(message, history, {
      ...hardware,
      steps: hardware.steps.map((s) =>
        'phrase' in s ? { ...s, phrase: chatFingering(s.phrase, s.technique) } : s,
      ),
    })
  const { steps: screens } = walkFor(message)
  const specs = message.visual ? [message.visual, ...(message.nextScreens ?? [])] : []
  const steps: HardwareStep[] = screens.map((s, i) => rememberSound(s, localSound(specs[i])))
  let part: Phrase | undefined =
    example?.phrase ?? (action && 'phrase' in action ? action.phrase : undefined)
  if (!part && action?.type === 'groove' && action.offer) part = gridPhrase(action.offer.grid)
  if (part) steps.push({ phrase: part, technique: !!action && 'technique' in action && action.technique })
  if (!steps.length) return
  const tempo =
    example?.bpm ?? (action && 'bpm' in action ? action.bpm : undefined) ?? screens[0]?.bpm ?? bpm
  return buildSteps(message, history, { steps, bpm: tempo })
}

export function previousShow(history: ChatMessage[]) {
  const old = history.findLast((m) => m.role === 'coach' && m.hardware?.steps?.length)?.hardware
  if (!old) return
  if (JSON.stringify(old).length <= 24000) return old
  return {
    title: old.title,
    bpm: old.bpm,
    steps: old.steps.map((s) =>
      'phrase' in s
        ? { kind: s.phrase.kind, beats: s.phrase.beats, repeat: s.repeat }
        : { screen: s.screen, step: s.step },
    ),
  }
}

export function handRequest(question: string, message: ChatMessage, history: ChatMessage[], bpm: number) {
  const asked = requestsHands(question)
  if (!asked || message.showIssue) return
  let show = handContent(message, bpm, history)
  const followUp =
    /\b(that|them|those|same|again|previous|last|before (?:playing|you play)|all together|the whole thing|you do it|watch you do|do it|show (?:me )?(?:(?:it|this) )?(?:on|with))\b/i.test(
      question,
    )
  const prior = history.findLast(
    (m) =>
      m.role === 'coach' && !!(m.hardware || m.visual || m.example || (m.action && 'phrase' in m.action)),
  )
  if (!message.hardware && prior && followUp) {
    const previous = handContent(prior, bpm, history.slice(0, history.lastIndexOf(prior)))
    // "Show that with hands" can be answered without asking the model to
    // rewrite every event. Keep the original rather than starting at screen 1.
    if (
      previous &&
      /\b(you do it|watch you do it|all together|the whole thing)\b/i.test(question) &&
      previous.steps.some((s) => 'screen' in s && s.screen === 'Tape') &&
      !show?.steps.some((s) => 'screen' in s && s.screen === 'Tape')
    )
      show = previous
    if (!show && previous) show = previous
    else if (
      show &&
      previous &&
      /\b(that|same|again|previous|last|before (?:playing|you play)|then play|melody you|the whole thing)\b/i.test(
        question,
      )
    ) {
      const music = show.steps.some((s) => 'phrase' in s)
      const needed = previous.steps.filter((s) => (music ? !('phrase' in s) : 'phrase' in s))
      if (needed.length && show.steps.every((s) => 'phrase' in s === music))
        show = {
          ...show,
          bpm: previous.bpm ?? show.bpm,
          steps: music ? [...needed, ...show.steps] : [...show.steps, ...needed],
        }
    }
  }
  if (show) {
    message.showHands = true
    message.hardware = show
  } else {
    message.showHands = false
    message.showIssue =
      'No playable steps were included. Ask for a specific sound, sequence or melody to start the demonstration.'
  }
  return show
}

const rhythm = (p: Phrase): ScreenSpec => {
  const { name, division } = sequenceForPhrase(p)
  return {
    screen: name,
    voice: p.kind,
    length: p.beats * division,
    rate: division === 2 ? 4 : 2,
    hits: p.hits.map((h) => ({
      note: h.note,
      step: Math.min(p.beats * division, Math.round(h.beat * division) + 1),
    })),
  }
}
const basicDrums = (): ScreenSpec => ({
  screen: 'Pattern',
  voice: 'drum',
  length: 16,
  hits: [53, 61, 55, 61, 53, 61, 55, 61].map((note, i) => ({ step: 1 + i * 2, note })),
})
const asScreens = (steps: HardwareStep[]) => steps.filter((s): s is ScreenSpec => 'screen' in s)
const tap = (s: ScreenSpec) =>
  s.screen === 'Tape' && (!s.mode || s.mode === 'record' || s.mode === 'overdub')

// Older replies paired five independent OLED clips with a SEPARATE button
// for the drum part or melody. Reunite the musical material with those clips
// at play time. Never infer a song's notes from the title or the prose.
function buildSteps(
  message: ChatMessage,
  history: ChatMessage[],
  content: HardwareContent,
): HardwareContent {
  const { steps } = content
  const shots = asScreens(steps)
  const words = message.text ?? ''
  const named = (name: string) =>
    shots.some((s) => s.screen === name) || words.toLowerCase().includes(name.toLowerCase())
  const legacy = !message.hardware
  const arrange = named('Endless') && named('Tape') && (named('drum') || named('Pattern')) && named('loop')
  if (!legacy && !arrange) return content
  const list = shots.filter((s, i) => !s.find || shots[i + 1]?.screen !== s.screen)
  if (!arrange) {
    if (list.length === shots.length || !legacy) return content
    return { ...content, steps: [...list, ...steps.filter((s) => 'phrase' in s)] }
  }
  if (!legacy && shots.filter(tap).length >= 2) return content
  const earlier = history.slice(-8).filter((m) => m.role === 'coach')
  const choices = [
    ...steps,
    ...earlier.reverse().flatMap((m) => {
      const part = m.example?.phrase ?? (m.action && 'phrase' in m.action ? m.action.phrase : undefined)
      return [...(part ? [{ phrase: part }] : []), ...(m.hardware?.steps ?? [])]
    }),
  ]
  const part = (kind: Phrase['kind']) =>
    choices.find((s): s is { phrase: Phrase } => 'phrase' in s && s.phrase.kind === kind)?.phrase
  const melody = part('synth'),
    drums = part('drum')
  const synth = list.find((s) => s.screen === 'Endless')
  const drum = list.find((s) => s.screen === 'Pattern')
  if (!synth?.hits?.length && !melody) return content
  const bpm = content.bpm ?? synth?.bpm
  const tracks = list.filter(tap)
  const bars =
    tracks[0]?.bars ??
    (/\b(two|2)[ -]bars?|\b(eight|8) beats?\b/i.test(words)
      ? 2
      : Math.max(1, Math.ceil((melody?.beats ?? 8) / 4)))
  const first = tracks[0]?.track ?? Number(words.match(/\b(?:track\s*|T)([1-4])\b/i)?.[1] ?? 3)
  const second = tracks[1]?.track ?? (first === 4 ? 1 : first + 1)
  const tone = list.filter(
    (s) => !['Tape', 'Endless', 'Pattern', 'Loop', 'Drum', 'D-Box'].includes(s.screen),
  )
  if (named('String') && !tone.some((s) => s.screen === 'String')) {
    const p = patchFor('synth', 1)
    tone.unshift({
      screen: 'String',
      turn: 'green',
      from: p.params[1],
      values: [p.params[0], 18, p.params[2], p.params[3]],
    })
  }
  return {
    title: content.title ?? 'Build the groove',
    bpm,
    steps: [
      ...tone,
      {
        ...(synth?.hits?.length ? synth : rhythm(melody!)),
        voice: 'synth',
        enter: true,
        hold: false,
        find: false,
      },
      { screen: 'Tape', track: first, bars, mode: 'record' },
      { screen: 'Loop', mode: 'loop a take' },
      ...list.filter((s) => s.screen === 'Drum' || s.screen === 'D-Box'),
      {
        ...(drum?.hits?.length ? drum : drums ? rhythm(drums) : basicDrums()),
        voice: 'drum',
        enter: true,
        hold: false,
        find: false,
      },
      { screen: 'Tape', track: second, bars, mode: 'record' },
    ],
  }
}
