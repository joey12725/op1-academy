import type { Lesson } from './course'
import { missions, studioFirst } from './studio'

/** A different musical context for every skill. The outcome is the prompt.
 * Specific controls stay behind a deliberate request for a reminder. */
const experiments = [
  [
    'Start with two different sounds. Keep a low pulse going while you add a high answer. Where could you leave room for a voice?',
    'Tap a steady pulse. Fit a quieter sound between the taps, then take two of those quiet sounds away.',
    'Build one bar in Pattern from memory. Give its last beat a different answer the second time around.',
    'Keep counting through a bar of silence. Land together with the drums when they come back.',
    'Make a familiar beat feel as if it leans forward. Move just one hit.',
    'Turn the same short beat from even to lopsided. How far can you go before it feels awkward?',
    'Choose a different style. Change the kick rhythm while keeping the same little tune.',
    'Use two Finger patterns like a question and an answer. Try keeping the second one back for a whole bar.',
    'Start a repeating three-hit idea over four steady beats. Notice when the two starts meet again.',
  ],
  [
    'Find an object you have never sampled. Can you get a thud and a bright click from that one thing?',
    'Say a new sentence. Find one sound inside it for a drum and one for a hat. Make a beat without a whole word.',
    'Choose a new ringing object. Can you hear the same sound at three different pitches?',
    'Record a tap from a little farther away. Keep its first click but remove the wait before it.',
    'Use the same new sample for a short stab and a sound that lasts until you lift your finger.',
    'Make a new sound swell into beat one. Does its loudest moment arrive where you expected?',
    'Make one playable note from two sounds you already recorded. Leave room for the tail.',
    'Draw a different shape in Sketch. Keep one small corner of the melody it gives you.',
    'Let Tombola surprise you. Remember one little rhythm and play that part back yourself.',
  ],
  [
    'Change the backing groove. Find a note that makes the end of a new bass phrase feel settled.',
    'Try a new drum loop. Let the kick land on its own once, then land together on the next one.',
    'Enter a new bass idea in Endless. Leave enough space to sing a reply.',
    'Play a different three-note line twice. Make the second version feel lighter just by releasing earlier.',
    'Keep a single note name, but jump up to a higher version of it for the answer.',
    'Choose a different synth. Make a bass note with a clear front and a tail short enough for the next kick.',
    'Hold a low pulse with one hand while the other answers only on the gaps.',
    'Follow two changing chords with one low note each. Find a second way to connect them.',
    'Take a new kick and bass pair. Make them easier to tell apart without turning up the master.',
  ],
  [
    'Sing a tiny rise and fall. Find it on the keys without looking at the letters.',
    'Make up a three-note question inside the scale. Play it backwards without stopping the pulse.',
    'Play a new idea twice. Change just its final note so the second version feels like an answer.',
    'Starting on a different white key, find the next four notes of a major scale by ear.',
    'Improvise with five notes over a different beat. Repeat the one shape you remember best.',
    'Keep the bottom and top notes still. Can you make the middle note turn the mood darker?',
    'Find a chord that supports a melody you made before. Try leaving it out until the last beat.',
    'Move between two new chords. Keep any note they share in the same place.',
    'Sustain a note, change the finger holding it and reach a new note. Listen for an unwanted extra attack.',
  ],
  [
    'Play a loop you like. Make its return feel bigger by taking something away first.',
    'Use a new bass sound. Leave a gap and land it on the first beat of the next bar.',
    'On a spare loop, perform one Tape transition. Try ending it a beat sooner the second time.',
    'Make a slow loop feel faster without changing its tempo. Let a single part do the work.',
    'Take a steady note from dark to bright without changing its pitch. Choose one moment to bring the drums back.',
    'Make a slow pulse inside a sustained note. Keep the pitch still while its level moves.',
    'Send one short sound into a silent gap. Can you make the last echo finish just before the return?',
    'Change the drum style and keep the same build. Decide how long the silence needs to be now.',
    'Turn the first sound of a new phrase into percussion. Hide the words until the drop.',
  ],
  [
    'Listen to a different loop. Describe the job of each part. Which one can disappear first?',
    'Give another short loop a beginning, one absence and one return. Keep the master volume still.',
    'Give an unfinished recording two possible endings. Keep the one that makes you want to play it again.',
    'Choose another part as the star. Bring it forward by moving something else back.',
    'On a copy of a new loop, alter only its last bar. Can a listener tell when the next section will start?',
    'Change the speed of a spare recording. Play a new part against it and listen once at normal speed.',
    'Bring back a familiar sound from an older idea. Change the rhythm so it has a new job.',
    'Rehearse the hand movement between two different sections. Start a bar early and play a bar past the change.',
    'Choose a different loop. In one sentence, describe where you want it to turn. Keep that intention for the full performance.',
  ],
] as const

export function revisit(l: Lesson) {
  return l.personal?.outline.transfer ?? experiments[l.project][l.order - 1]
}
export function recallsPhrase(l: Lesson, marks?: { guided?: number; ear?: number }) {
  return !!(marks?.guided || marks?.ear) && !studioFirst(l) && missions[l.id] === undefined
}
