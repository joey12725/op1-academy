import type { SeqName } from '../instrument/sequencers'
import type { JamTool } from '../lib/ui'
import type { Lesson } from './course'
import type { RecipeId } from './recipes'

export type StudyTool = {
  tool: JamTool
  label: string
  prompt: string
  sequence?: SeqName
  tab?: number
}
export const missions: Partial<Record<string, number>> = {
  'p6-1': 0,
  'p6-2': 1,
  'p6-3': 4,
  'p6-8': 3,
  'p6-9': 5,
}
const beats: StudyTool = {
  tool: 'beat',
  label: 'Beats',
  prompt:
    'Choose one sound in the grid. Tap its squares to change the rhythm. Press Play and try that part yourself.',
}
const hands: StudyTool = {
  tool: 'hands',
  label: 'Scales',
  prompt:
    'Turn on Notes, listen once, then hide the letters. Can you find the same shape with different starting notes?',
}
const sequence = (name: SeqName, prompt: string): StudyTool => ({
  tool: 'sequence',
  sequence: name,
  label: name,
  prompt,
})
const sound = (tab: number, label: string, prompt: string): StudyTool => ({
  tool: 'synth',
  tab,
  label,
  prompt,
})
const tape = (prompt: string): StudyTool => ({ tool: 'tape', label: 'Tape', prompt })
const tools: Partial<Record<RecipeId, StudyTool>> = {
  pitch: hands,
  radio: {
    tool: 'sample',
    label: 'Radio kit',
    prompt:
      'Choose a location in Settings → Radio. Use Shift + Mic, blue to select FM, then green to tune. Capture a few seconds and give two different noises their own keys.',
  },
  layerSample: {
    tool: 'sample',
    label: 'Layer a sample',
    prompt:
      'Play a copy of two Tape parts together. Record them with Resample and try the blend on a lower key.',
  },
  resample: {
    tool: 'sample',
    label: 'Resample',
    prompt:
      'Listen to the loop on Tape. Choose Resample and keep up to six seconds. Play back the new sound as a melody.',
  },
  speed: tape(
    'Make a copy first. Listen to the same take at 1× and 0.5×. How did its pitch and its pace change?',
  ),
  sample: {
    tool: 'sample',
    label: 'Drum sampler',
    prompt:
      'Find an unused slot. Try a sound from the crate or capture up to 12 seconds. Choose a key, then drag the edges to isolate one hit.',
  },
  melodicSample: {
    tool: 'sample',
    label: 'Synth sampler',
    prompt:
      'Try a steady sound under six seconds. Find its most even moment and hold C, then E. The higher note plays faster.',
  },
  pattern: sequence(
    'Pattern',
    'Choose a sound, then tap numbered steps to add or remove it. Four groups of four make one bar. Press Run to hear it.',
  ),
  endless: sequence(
    'Endless',
    'Switch on Append keys. Add notes and rests from left to right, then run the phrase. Shift and the right arrow add a silent space on the instrument.',
  ),
  finger: sequence(
    'Finger',
    'Choose pattern 1 and change one step. Hold a white key to hear its pattern. Add a second key before letting go of the first.',
  ),
  sketch: sequence(
    'Sketch',
    'Draw time with blue and pitch with green. Leave a gap using white to move without drawing. Listen to your shape.',
  ),
  tombola: sequence(
    'Tombola',
    'Press a couple of keys. Slow the spin with blue and compare two gravity settings with green. Wait for a rhythm worth recording.',
  ),
  arpeggio: sequence(
    'Arpeggio',
    'Press Try C E G to hear three notes spread across time. Stop and hold a shape of your own. Turn blue to slow the rhythm.',
  ),
  synth: sound(
    0,
    'Synth sounds',
    'Pick one sound. Play a short phrase, change one color, then repeat the same notes. Listen for the part of the sound that changed.',
  ),
  envelope: sound(
    1,
    'Envelope',
    'Hold the same note twice. Increase Attack between notes. Now shorten Attack and change only Release. Listen after you let go.',
  ),
  effect: sound(
    2,
    'Effects',
    'Start with low mix and alternate the effect on and off. Move one control, repeat your phrase and listen to the end.',
  ),
  lfo: sound(
    3,
    'LFO',
    'Select Tremolo, enable the LFO and hold one note. Start with slow movement so you can count the pulses.',
  ),
  tape: tape(
    'Choose empty tape and an empty track. Hold Record and press Play, or use the transport below. Stop and move back to hear what you added.',
  ),
  loop: tape(
    'Make or import a short take. Move inside it, then use Shift + 3 to loop that piece. Listen for the join.',
  ),
  edit: tape(
    'Work on a copy. Put the playhead inside a take, split it and move inside the piece before lifting. Drop it in empty space.',
  ),
  tricks: tape(
    'Start playback. Try one of 4, 5 or 6 for just a beat. Release before the next one. Listen for the return.',
  ),
  mix: tape(
    'Bring the parts in one at a time in the mixer. Try turning down the least important part before turning up the most important one.',
  ),
  album: tape(
    'Rehearse from the first bar through your ending. Start Album on a spare side, play the tape, then return to Album and stop.',
  ),
}
const overrides: Partial<Record<string, StudyTool>> = {
  'p1-3': sequence(
    'Pattern',
    'Select the kick and tap steps 1 and 9. Select the snare and tap 5 and 13. Run it, then change just one kick.',
  ),
  'p1-7': beats,
  'p3-2': beats,
  'p4-5': hands,
  'p4-9': hands,
  'p5-1': beats,
  'p5-2': beats,
  'p5-8': beats,
}
export function toolFor(l: Lesson): StudyTool {
  return overrides[l.id] ?? tools[l.recipe] ?? beats
}
export function studioFirst(l: Lesson) {
  if (l.personal) return false
  return (
    missions[l.id] === undefined &&
    ([
      'p1-3',
      'p1-6',
      'p1-7',
      'p1-8',
      'p1-9',
      'p3-3',
      'p3-6',
      'p3-9',
      'p5-3',
      'p5-5',
      'p5-6',
      'p5-7',
      'p5-8',
      'p5-9',
      'p6-4',
      'p6-5',
      'p6-6',
    ].includes(l.id) ||
      l.project === 1)
  )
}
