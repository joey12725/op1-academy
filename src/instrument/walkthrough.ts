import { recipes, type RecipeId } from '../course/recipes'
import { playChoices, readNextScreens } from './displayProtocol.mjs'
import { validVisual, guideIds, type ScreenSpec } from './movie'

export type Walkthrough = { visual?: ScreenSpec; nextScreens?: ScreenSpec[] }
export type Walk = { steps: ScreenSpec[]; first: number }
export const validNextScreens = (value: unknown) => readNextScreens(value, guideIds)

export function walkFor(data: Walkthrough, single = false): Walk {
  const spec = validVisual(data.visual)
  if (!spec) return { steps: [], first: 0 }
  const rest = !single && validNextScreens(data.nextScreens)
  if (rest) return { steps: [spec, ...rest], first: 0 }
  if (!single && spec.recipe) {
    const moves = recipes[spec.recipe as RecipeId].moves
    const steps = moves.map((_, i) => ({ ...spec, step: i + 1 }))
    return { steps, first: Math.min(steps.length - 1, (spec.step ?? 1) - 1) }
  }
  return { steps: [spec], first: 0 }
}

const titleCase = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
const playMode = (step: ScreenSpec) =>
  step.mode ?? playChoices[step.screen as keyof typeof playChoices]?.[0]
export function tabLabel(steps: ScreenSpec[], step: ScreenSpec) {
  if (steps.length > 3 || step.recipe) return ''
  if (steps.every((s) => s.screen === step.screen)) {
    const fields = [
      (s: ScreenSpec) => (s.find ? 'Find' : 'Example'),
      playMode,
      (s: ScreenSpec) => s.turn,
      (s: ScreenSpec) => s.voice,
      (s: ScreenSpec) => (s.enter ? 'Enter' : 'Listen'),
      (s: ScreenSpec) => (s.track ? 'T' + s.track : undefined),
      (s: ScreenSpec) => (s.bpm ? s.bpm + ' bpm' : undefined),
    ]
    for (const field of fields) {
      const values = steps.map(field)
      if (values.every(Boolean) && new Set(values).size === steps.length) return titleCase(field(step)!)
    }
    return ''
  }
  return step.screen
}

export function screenLabel(step: ScreenSpec) {
  if (step.recipe) return recipes[step.recipe as RecipeId].title + ' · ' + step.step
  const variant = playMode(step) ?? step.turn
  return (step.find ? 'Find ' : '') + step.screen + (variant ? ' · ' + titleCase(variant) : '')
}

// Keep the current step out of saved chat messages. Asking about it does not
// include screen photos, audio, unsent edits or anything from a different chat.
const positions = new WeakMap<Walkthrough, number>()
export function viewedStep(owner: Walkthrough, step: number) {
  positions.set(owner, step)
}
export function recentDisplays(history: Walkthrough[]) {
  const entries = history
    .slice(-8)
    .filter((x) => x.visual)
    .map((data) => {
      const { steps, first } = walkFor(data)
      const current = positions.get(data) ?? first
      return { steps, current, visible: steps[current] ?? steps[first] }
    })
    .filter((d) => !!d.visible)
    .slice(-3)
  const latest = entries.at(-1)
  if (!latest || latest.steps.length < 2) return { previousScreens: entries.map((e) => e.visible) }
  const { steps, current } = latest
  // Only include detailed neighbors that fit within the existing screen budget.
  return {
    previousScreens: entries.map((e) => e.visible),
    screenWalkthrough: {
      step: current + 1,
      screens: steps.map((s) => screenLabel(s)),
      settings: JSON.stringify(steps).length < 12500 ? steps : undefined,
    },
  }
}
