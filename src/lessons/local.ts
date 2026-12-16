import { readVisual } from '../instrument/displayProtocol.mjs'
import type { ScreenSpec } from '../instrument/movie'
import { recipes } from '../course/recipes'
import { type Passage, type StudyWork, workSchema } from './types'
import { schoolPatch } from './passage'
import { pulseGrid } from '../lib/meter'
import { label } from '../lib/music'
import { sectionPlan, sectionNames } from './sections'
import { beatRound } from './passage'
import type { Plan } from './author'
export function makeLocal({ role, prepared }: Plan): StudyWork {
  const { target, source } = prepared
  if (!target) throw Error('Pick a MIDI passage or a clear recorded line first.')
  const p = schoolPatch(target),
    alternate = schoolPatch(target, target.alternate)
  const drums = target.kind === 'drum',
    name = (i: number) => label(target.hits.at(i)!.note, target.kind, true)
  const intro = drums
    ? 'Pick out the two sounds that give this part its shape. Tap them on the table before playing.'
    : 'Hum the shape first. A melody is a rhythm with pitches. You can change one while keeping the other.'
  const tryIt =
    role === 'Sound'
      ? drums
        ? 'Keep the pattern the same and compare the ends of the hits.'
        : 'Keep the notes the same. Compare a quick start with a soft, slow one.'
      : role === 'Arrangement'
        ? 'Listen for the moment you want the loop back. Let one sound disappear, then play a new answer when it returns.'
        : drums
          ? 'Play only the low sound, then add the sharpest one. Let time keep moving through the gaps.'
          : 'Tap the rhythm on ' +
            name(0) +
            '. Add the pitches one at a time. Turn the lights off and play the last two notes from memory.'
  const choices = {
    Melody: [
      'Play the line twice with the same rhythm. Leave a breath before the last note.',
      'Give the second pass a different last note. Which one feels like an answer?',
    ],
    Bass: [
      'Play the bass alone, then bring in a kick. Aim for one low note together.',
      'Move just that bass note to the gap after the kick. Which one makes you nod?',
    ],
    Chords: [
      'Play the lowest note of each shape, then add the other notes. Let each chord ring.',
      'Make the same chords short. Which version would leave space for a voice?',
    ],
    Sound: [
      drums
        ? 'Play the beat with a short release. Listen for the space after each hit.'
        : 'Play the phrase with a fast attack. Listen to the very start of each note.',
      drums
        ? 'In Drum T2, turn white up a little and play again. Do the tails get in the way?'
        : 'In Synth T2, turn blue up a little and play again. Do the notes seem to arrive later?',
    ],
    Arrangement: [
      'Play the figure three times. On the second pass, leave most of it out. Add your own answer on the return.',
      'Leave it out for half as long. Where do you lean in? Keep the master volume the same.',
    ],
    Drums: [
      'Loop your two core sounds, then add a single bright hit.',
      'Change the position of just that bright hit. Which version pulls you forward?',
    ],
  }[role]
  const count = target.hits.length
  const high = target.hits.reduce((best, n, i) => (n.note > target.hits[best].note ? i : best), 0)
  const longest = target.hits.map((h, i) => (target.hits[i + 1]?.beat ?? target.beats) - h.beat)
  const gap = longest.indexOf(Math.max(...longest))
  const identity = drums
    ? 'Keep the ' + name(0) + ' opening. Count the space after hit ' + (gap + 1) + ' before the next sound.'
    : count === 1
      ? 'Try the same ' + name(0) + ' twice. Match its length each time.'
      : 'Start on ' +
        name(0) +
        ', ' +
        (high > 0 && high < count - 1 ? 'reach ' + name(high) + ' on hit ' + (high + 1) + ', ' : '') +
        'then land on ' +
        name(-1) +
        '. Keep the rhythm when you change one note.'
  const work = workSchema.parse({
    role,
    author: 'Local',
    source,
    target,
    screens: prepared.screens ?? [],
    outline: {
      title: source.title.slice(0, 83) + ' · ' + role + (source.bar ? ' · bar ' + source.bar : ''),
      skill: role + ' by ear',
      idea: intro,
      listen: drums
        ? name(0) + ' opens the pattern. Can you tap its rhythm alone?'
        : role === 'Chords'
          ? 'Hum the lowest note. When does it move?'
          : count === 1
            ? 'How long does the sound hang in the air? Tap where it starts.'
            : 'Hum the opening. Does the next note go up, down or stay put?',
      tryIt,
      takeA: choices[0],
      takeB: choices[1],
      identity,
      patchWhy:
        'Start with ' +
        p.name +
        ' (' +
        p.engine +
        '). Try ' +
        alternate.name +
        ' for contrast. Which makes the starts of the notes clearer?',
      transfer:
        'On your next visit, try the same rhythm over a new groove. Change one sound and play without a guide.',
      adaptation: prepared.example
        ? 'Play the same notes and rhythm as the example in chat. Try a different OP-1 sound on your second pass.'
        : source.keyed
          ? 'The keys and timing come from your take. Check the sound against the recording.'
          : source.kind === 'midi' || source.kind === 'score'
            ? 'This is one part of an arrangement. The sound is an Academy suggestion.'
            : 'Estimated from the selected line. Check both pitch and timing against your recording.',
      recipe: drums
        ? 'pattern'
        : role === 'Arrangement'
          ? 'loop'
          : role === 'Sound'
            ? 'envelope'
            : 'endless',
      genre: 0,
    },
  })
  return connectedOutline(work)
}
function connectedOutline(work: StudyWork) {
  const { source, target, role } = work
  const section = sectionPlan(work)
  if (!section) return work
  const { split, repeated } = section
  const landing = target.hits.find((h) => h.beat >= split)!
  const gap = beatRound(landing.beat - split)
  const where = label(landing.note, target.kind, true)
  const cue =
    gap > 0.01 ? 'Count through the space before ' + where + '.' : 'Land on ' + where + ' as B begins.'
  return workSchema.parse({
    ...work,
    outline: {
      ...work.outline,
      title: source.title.slice(0, 68) + ' · ' + role + ' · ' + sectionNames(source),
      skill: 'Connect two sections',
      idea: 'Keep a steady pulse as one idea ends and the next begins. Leave the band playing through a missed note.',
      listen: repeated
        ? 'Your part repeats. Can you hear a change behind it?'
        : 'Hum where B comes in. What tells you it is about to start?',
      tryIt: cue + ' Practice B, then loop the join. Play both without stopping.',
      identity: cue + ' Listen for the change under your part.',
      takeA: 'Play A into B and keep going through the repeats. Recover on the next pulse if you miss.',
      takeB:
        'Change only the very last ending. Would you rather hear a short answer or an empty last beat?',
      transfer:
        'Try the same transition without the guide. Change the speed a little or leave one instrument out.',
    },
  })
}

export function lessonScreens(work: StudyWork): ScreenSpec[] {
  const t = work.target,
    p = schoolPatch(t)
  const read = (v: unknown) => readVisual(v, Object.keys(recipes))
  const patch = read({ screen: p.engine, voice: t.kind, values: p.params, find: true, octave: t.octave })
  const visual = [...(patch ? [patch] : []), ...work.screens.filter((v) => v.screen !== p.engine || v.turn)]
  if (!work.screens.length && t.kind === 'synth') visual.push({ screen: 'Envelope', values: p.adsr })
  return visual.slice(0, 5)
}
// The sequencer stores steps, not unquantized times. Keep this optional
// teaching view separate from the phrase used for listening and practice.
export function stepSections(t: Passage) {
  const { bar } = pulseGrid(t.meter)
  return Array.from({ length: Math.ceil(t.beats / bar) }, (_, i) => {
    const span = Math.min(bar, t.beats - i * bar)
    return Array.from({ length: Math.ceil(span / 4) }, (_, j) => ({
      bar: i + 1,
      offset: i * bar + j * 4,
      beats: Math.min(4, span - j * 4),
      part: j + 1,
      split: span > 4,
    }))
  }).flat()
}
export function noteScreen(t: Passage, bar = 0) {
  const section = stepSections(t)[bar]
  if (!section) return
  const { offset, beats } = section
  const length = Math.min(16, Math.ceil(beats * 4))
  const hits = t.hits
    .filter((h) => h.beat >= offset && h.beat < offset + beats)
    .map((h) => ({ note: h.note, step: Math.min(length, 1 + Math.round((h.beat - offset) * 4)) }))
  if (!hits.length || length < 1 || hits.length > 64) return
  return readVisual({
    screen: t.kind === 'drum' ? 'Pattern' : 'Endless',
    voice: t.kind,
    bpm: t.bpm,
    octave: t.octave,
    enter: true,
    hits,
    length,
  })
}
