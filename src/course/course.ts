import type { Phrase } from '../lib/music'
import type { RecipeId } from './recipes'
import { drums as d, notes as n, repeat } from './patterns'
import type { ClipId } from './videos'
export type Lesson = {
  personal?: import('../lessons/types').PersonalStudy
  id: string
  project: number
  order: number
  title: string
  bpm: number
  phrase: Phrase
  recipe: RecipeId
  clip: ClipId
  idea: string
  tryIt: string
  takeA: string
  takeB: string
  skill: string
  genre: number
  technique?: boolean
  advanced: boolean
}
export const projects = [
  {
    name: 'Find the groove',
    short: 'Groove',
    result: 'A beat with a pocket of silence',
    color: '#fd8359',
    probe:
      'Try an unfamiliar beat at a different speed. Keep tapping for two silent bars, then find the one when the sound comes back.',
  },
  {
    name: 'Sample your world',
    short: 'Samples',
    result: 'A kit built from one object',
    color: '#60bf9a',
    probe:
      'Pick a different object and build a playable kit in eight minutes. Give each sound its own job.',
  },
  {
    name: 'Give it a bassline',
    short: 'Bass',
    result: 'A bass part that fits your kick',
    color: '#76aafa',
    probe:
      'Choose a beat you have never used before. Find three notes and tell yourself why you left one gap.',
  },
  {
    name: 'Write a hook',
    short: 'Melody',
    result: 'A melody you can sing from memory',
    color: '#b399fa',
    probe:
      'Sing an idea before touching the keys. Find it with the hints off, then change only the ending.',
  },
  {
    name: 'Build the drop',
    short: 'Drops',
    result: 'A build and a release in two styles',
    color: '#f1bf58',
    probe: 'Change genres. Make the return feel big without a rising effect or a louder master.',
  },
  {
    name: 'Finish a track',
    short: 'Song',
    result: 'A complete performance with an ending',
    color: '#74ced8',
    probe:
      'Start with a different loop. Finish a second arrangement and perform the changes without the guide.',
  },
]
export const course: Lesson[] = []
function project(i: number) {
  let order = 0
  return (
    title: string,
    skill: string,
    bpm: number,
    phrase: Phrase,
    recipe: RecipeId,
    clip: ClipId,
    idea: string,
    tryIt: string,
    takeA: string,
    takeB: string,
    genre = 0,
    technique = false,
  ) => {
    const lesson = {
      id: 'p' + (i + 1) + '-' + ++order,
      project: i,
      order,
      title,
      skill,
      bpm,
      phrase,
      recipe,
      clip,
      idea,
      tryIt,
      takeA,
      takeB,
      genre,
      technique,
      advanced: order > 3,
    }
    course.push(lesson)
    return lesson
  }
}
const groove = project(0),
  room = project(1),
  bass = project(2),
  hook = project(3),
  drop = project(4),
  song = project(5)
const backbeat = d('K S K S K S K S', 1)
const three = n('C:1 D:2 E:3 . E:3 D:2 C:1 .')
const chord = n('C:1+E:3+G:5 - - . C:1+E:3+G:5 - . .')
groove(
  'Your first groove',
  'Steady pulse',
  80,
  backbeat,
  'welcome',
  'intro',
  'A beat is the steady pulse you can nod to. The low thud is a kick. The sharp crack is a snare. Four beats make one bar here.',
  'Count “one, two, three, four.” Play the low sound on one and three, the sharp sound on two and four. Keep counting if you miss.',
  'Play four bars. Replace one snare with a strange sound you like.',
  'Keep the same beat. Leave that spot silent instead. Which version makes the next kick feel better?',
)
groove(
  'Make the gaps dance',
  'Eighth notes',
  82,
  d('K H S H K H S H K H S H K . S H'),
  'tempo',
  'anatomy',
  'Say “one and two and three and four and.” The numbers are beats. Each “and” is halfway to the next one. Short hi-hats can fill those gaps.',
  'Tap the kick and snare first. Whisper the “ands,” then use your other hand to play just those hats.',
  'Keep the low and sharp sounds on the numbers. Put a quiet hat in every gap.',
  'Drop two hats. Repeat those same two holes every bar so the listener can predict them.',
  1,
  true,
)
groove(
  'Your first repeating beat',
  'Pattern',
  86,
  d('K . . . S . . . K . . . S . . .', 0.25),
  'pattern',
  'sequences',
  'A sequencer remembers instructions for notes. Pattern divides one bar into sixteen equal slots. The beat lands on slots 1, 5, 9 and 13.',
  'Program kick on 1 and 9, snare on 5 and 13. Start Hold. Listen twice before editing.',
  'Move the second kick to step 11. Let the machine repeat your idea while you add one live sound.',
  'Put it back on 9 and add a quiet kick on 8. Keep the version you would want to hear again.',
  1,
)
groove(
  'Catch the invisible beat',
  'Inner clock',
  84,
  repeat(d('K K K K', 1), 4),
  'tempo',
  'swing',
  'When the guide disappears, your pulse has to carry the next sound. One slightly early tap matters less than speeding up on every tap.',
  'Try the disappearing click. Keep the hand moving through the silent bar and listen to where the click comes back.',
  'Make a four-bar groove and remove the backing for bar three.',
  'Repeat at a different tempo. Let your last hit lead into the return.',
  0,
)
groove(
  'Move one hit off the grid',
  'Syncopation',
  90,
  d('K . H K S . H . . K H . S . H .', 0.25),
  'pattern',
  'sync',
  'Syncopation gives weight to a place you did not expect. A hit just before the beat can pull the whole loop forward.',
  'Count “one e and a.” Put the extra kick on the “a,” just before two. Keep the snare still.',
  'Give a straight beat one early kick. Leave the expected spot empty.',
  'Keep that kick but delay the next one a small step. Listen to whether it pulls or stumbles.',
  1,
)
groove(
  'Straight or swung?',
  'Swing',
  88,
  d('K H H H S H H H K H H H S H H H', 0.25),
  'pattern',
  'swing',
  'Swing delays every other small division in a pair. It keeps the length of the pair. A 50% setting gives both parts equal time.',
  'Use a pattern with adjacent sixteenths. Change green from 50 toward 60. Listen for the short gap followed by the longer one.',
  'Play a straight machine groove. Use a rim hit on step four to lead into the snare.',
  'Keep every slot the same and introduce a small swing. Listen before checking the number.',
  10,
)
groove(
  'One loop, three genres',
  'Genre vocabulary',
  108,
  d('KH H SH H KH H SH H'),
  'pattern',
  'drumnames',
  'House puts a kick on all four counts. A half-time groove puts one big snare on three. Boom bap often holds the snare steady while the kick wanders.',
  'In the beat lab, solo each row in House, Boom bap and Half-time. Identify the beat carrying the sharpest sound.',
  'Use the same kit for two styles at the same speed. Begin with four floor kicks.',
  'Keep the hats. Move the snare to three and remove two kicks. Now let the tempo change.',
  2,
)
groove(
  'Two loops, one conversation',
  'Finger sequencer',
  96,
  d('K H S H K K S C'),
  'finger',
  'sequences',
  'Finger maps a whole phrase to a white key. Two patterns can answer or overlap. Use a simple one for the main beat and a busier one for the fill.',
  'Hold one white key for a bar. Add a second for the last beat. Compare Join with Fill in.',
  'Let the busy pattern enter only at the end of every fourth bar.',
  'Try a whole bar of the second pattern, then go home. Decide how much surprise fits.',
  9,
)
groove(
  'Three against four',
  'Polymeter',
  98,
  d('K . . R K . R . K R . . KR . . R', 0.25),
  'pattern',
  'poly',
  'Two patterns can share a step but have different lengths. A three-step accent over four-step kicks keeps changing position until both starts meet again after twelve steps.',
  'Play a rim every third sixteenth above four even kicks. Notice the first overlap, then count twelve small steps.',
  'Record a four-beat kick, then a separate three-step Pattern loop over it. One sequencer plays at a time on the OP-1.',
  'Stop the rim for a bar. Bring it back one small step later and hear how the alignment changes.',
  7,
)
room(
  'A drum kit from your desk',
  'Found sound',
  78,
  d('K . S H K H S .'),
  'sample',
  'sampling',
  'A sample is a piece of recorded sound you can play with a key. The first instant tells your ear what hit. The tail tells you what kind of space it hit in.',
  'Try a desk thump, a pen tap and crinkled paper. Capture them in one recording, with a moment of silence between sounds. Or open the sound crate.',
  'In the drum sampler make three slices. Move the start of each to just before its hit. Play the desk as a kit.',
  'Pitch the desk down and play the paper backwards. Keep one recognizable detail.',
  10,
)
room(
  'Turn a voice into a beat',
  'Slicing',
  85,
  d('K C S H K H C H'),
  'sample',
  'dude',
  'Speech contains tiny drum sounds. A “p” has a burst of air, an “s” can be a hat and an “ah” carries pitch. Record your own short phrase.',
  'Say “paper scissors pop” with spaces. Find the burst, hiss and vowel on separate keys. Shift + blue reverses one drum slice.',
  'Make four bars where the words are impossible to recognize. Let the hiss carry the pulse.',
  'Reveal one intact word before the loop returns. Change only the length of the gap before the reveal.',
  1,
)
room(
  'Play a bottle like a synth',
  'Pitched sampling',
  76,
  three,
  'melodicSample',
  'strings',
  'One recording can become an instrument. Playing it higher speeds it up and shortens it. A steady middle makes a better sustained tone than a noisy beginning.',
  'Hum one pitch or record the ring of a glass. Choose the synth sampler. Trim the leading silence and play C, D, E.',
  'Make a three-note question with the original attack.',
  'Move the start past the attack and loop a steady section. Play the question again and listen to its softer edge.',
)
room(
  'Find the click',
  'Transient editing',
  77,
  d('K R S R K . R R'),
  'sample',
  'cuckoo',
  'An attack is the start of a sound. If a trim cuts through a loud waveform, the jump can create a click. A quiet crossing is a useful starting point.',
  'Listen on one key while moving green by tiny amounts with Shift. Separate the useful sharp attack from an unwanted boundary click.',
  'Make a kit of five hits from a single object. Keep the starts precise.',
  'Leave a little air before one hit. Decide if the delay makes the groove feel loose or late.',
  10,
)
room(
  'Two ways to end a sound',
  'Gate and loop',
  92,
  d('K H S O K H S H'),
  'sample',
  'drums',
  'A one-shot finishes after a tap. A gated sound follows your finger. A loop repeats a portion while held. The same sound can fill several musical roles.',
  'Use a short scrape. Tap, then hold, then change its play behavior with orange. Listen for which version leaves room for the snare.',
  'Use the same slice for one short hat and one long wash.',
  'Make the wash disappear just before the snare. Hear the difference in the snare without changing its level.',
  2,
)
room(
  'Reverse the room',
  'Reverse pickup',
  82,
  d('K . S H K O S .'),
  'sample',
  'drone',
  'Reverse turns the fading tail into a rise. Its loudest point can lead into a downbeat rather than beginning on it.',
  'Duplicate a slice. Reverse the copy with Shift + blue. Start it early enough that the loud end meets the kick.',
  'Use a reversed breath to lead into a thump.',
  'Replace the breath with a reversed metal tap of the same length. Keep the more surprising entrance.',
)
room(
  'The six-second orchestra',
  'Resampling',
  72,
  n('C:1 G:5 E:3 . D:2 F:4 E:3 C:1'),
  'resample',
  'otamatone',
  'Resampling means recording an already processed sound and treating it as fresh material. A new attack can disguise where it came from.',
  'Record a short mix of a pluck and a voice. Load the audio as a pitched sample. Keep the source under six seconds.',
  'Write a tiny tune with a sample taken from your own first groove.',
  'Reverse the recording or narrow its loop. Keep the rhythm of the tune while changing the instrument.',
)
room(
  'Draw a strange skyline',
  'Sketch',
  89,
  n('G:5 E:3 F:4 C:1 D:2 . G:5 .'),
  'sketch',
  'sequences',
  'In Sketch the line is a pitch path. Horizontal motion spends time. Vertical motion jumps between pitches.',
  'Draw a staircase, leave a gap with the move controls and draw a slope. Compare slow and fast playback.',
  'Use a sound from the room. Keep one recognizable rhythmic shape in the drawing.',
  'Change only the playback divider. Choose two seconds worth keeping and capture them to tape.',
)
room(
  'Order from accidents',
  'Tombola',
  75,
  n('C:1 E:2 G:3 C5:5 . G:3 . C:1'),
  'tombola',
  'fear',
  'A bouncing note creates uncertain timing. You can control the pitches and the density, record a longer pass and choose a short piece with a useful shape.',
  'Drop only C, E and G into Tombola. Compare two levels of gravity. Open the walls to thin the sound.',
  'Capture a sparse scatter above a steady beat. Find a bar that sounds intentional.',
  'Recreate only the figure you remember by hand. Listen to what the simplified version keeps.',
  10,
)
bass(
  'Find a note that feels like home',
  'Tonic',
  78,
  n('C:1 . C:1 G:5 C:1 . G:5 C:1'),
  'pitch',
  'quick',
  'A bassline is the low part you can hum under a beat. Try C several times, move away to G, then return to C. The note that feels settled is often called home.',
  'Find the white key to the left of a pair of black keys. Play C with your thumb and G with your little finger. Listen for the return.',
  'Try just C and G against a drum loop. On your OP-1, use the left arrow once for a lower octave if needed.',
  'Make the final G last longer before you come home. Sing the bassline once without the keys.',
  0,
  true,
)
bass(
  'Lock in with the kick',
  'Bass rhythm',
  84,
  n('C:1 . . G:5 . C:1 . . C:1 . . . G:5 . C:1 .', 0.5),
  'tape',
  'smooth',
  'A kick and a low note can land together for one heavy sound, or alternate so one answers the other. Leaving a hole can make the bass clearer.',
  'Listen to the kick alone. Tap its pattern on C. Try a short G in one gap. Keep the note ends deliberate.',
  'Record one bass note with every kick. Make sure each note ends before the next one.',
  'Move two bass attacks into the spaces after the kick and compare at the same volume.',
  1,
)
bass(
  'Program a walking bass',
  'Endless',
  90,
  n('C:1 . E:3 G:5 . E:3 D:2 .', 0.5),
  'endless',
  'sequences',
  'Endless stores notes in the order you enter them. The machine supplies the timing, so you can concentrate on note choice. A rest uses one step too.',
  'Count “1 and 2 and 3 and 4 and.” Enter C, rest, E, G, rest, E, D, rest. Each sound or rest takes one count. Set blue to 1/8. Hold C, then try D.',
  'Write an eight-step bassline with C, E and G. Use at least two rests.',
  'Transpose the whole line by triggering another key. Repeat the original before the move so the listener notices.',
  2,
)
bass(
  'Long notes, short notes',
  'Articulation',
  80,
  n('C:1 - - . G:5 . E:3 C:1'),
  'envelope',
  'engines',
  'The same pitches can sound connected or bouncy. Note length and the envelope’s release both control the gaps you hear.',
  'Hold the first note for three counts, then play three short attacks. Listen for sound that continues after your finger leaves.',
  'Make the bass short enough to leave the hat clear.',
  'Add release until two notes just touch. Compare with the shorter version on the same beat.',
  10,
)
bass(
  'An octave of space',
  'Octaves',
  82,
  n('C:2L C5:5R . G:2R C:2L . C5:5R .'),
  'pitch',
  'melody',
  'Two Cs an octave apart have the same note name. The higher vibration is twice as fast. You can change register without changing the musical home.',
  'Play C with one hand and the next C to its right with the other. Keep the leap comfortable. The two groups of black keys repeat.',
  'Keep every low C. Add one high answer after beat two.',
  'Remove the high C in alternating bars. See if you can still hear it in your head.',
  11,
)
bass(
  'Build a bass sound',
  'Synthesis',
  96,
  n('F3:5 . A3:3 C:1 . C:1 A3:3 .', 0.5, 'L'),
  'synth',
  'sound',
  'An oscillator repeats a waveform. A filter can soften the upper buzz while preserving the low pitch. Start with a clear shape and change one parameter at a time.',
  'Try Pulse, play a low note and sweep the blue filter. Notice when the sound cuts through without turning the master up.',
  'Make a soft bass patch for a busy beat. Compare it to a brighter version.',
  'Keep the brighter version but shorten its tail. Choose the patch you can follow quietly.',
  7,
  true,
)
bass(
  'Two hands, one pocket',
  'Independence',
  70,
  n('F3:5L+A:2R . A:2R . F3:5L . C5:4R . F3:5L . A:2R . G3:4L . C5:4R .', 0.5),
  'pitch',
  'scales',
  'Independence starts by noticing where the hands meet. Play each part alone, then add one right-hand answer at a time.',
  'Left little finger holds down the low F role. Let the right hand play A and the upper C. Try the two hands slowly before you remove the guide.',
  'Choose one repeated low note and two high answers. Leave a full beat between them.',
  'Let the hands meet only on the first beat of every other bar. Rest if your wrist tightens.',
  0,
  true,
)
bass(
  'Follow a new chord',
  'Roots and fifths',
  86,
  n('C:1 G:5 A3:1 E:5 F3:1 C:5 G3:1 D:5'),
  'tape',
  'approach',
  'Each chord has a root, the note it is named for. A fifth is seven small keyboard steps above it. A bassline can outline the chords without playing them all at once.',
  'Try pairs C–G, A–E, F–C and G–D. Shift your whole hand between pairs. Listen before trying to play quickly.',
  'Play only the roots under a C, A minor, F, G progression.',
  'Answer every second root with its fifth. Try the line with a new rhythm.',
  1,
)
bass(
  'Sub without the mud',
  'Low-end balance',
  90,
  n('F3:5 - . C:1 . F3:5 . .', 0.5, 'L'),
  'mix',
  'clip',
  'Very low notes can hide the kick. Before reaching for an effect, try a shorter bass note, a different octave or a lower track level. OP-1 mixer EQ affects the whole mix.',
  'Listen to a low part against a kick on headphones at a moderate level. Turn the bass track down until the kick attack comes back.',
  'Keep the bass low and make a small gap before each kick.',
  'Play the line one octave higher at the same level. Which one survives a small speaker?',
  3,
)
hook(
  'What makes a melody?',
  'Contour',
  76,
  three,
  'pitch',
  'melody',
  'A melody is a line of notes with a rhythm that you can sing back. Notice how this one climbs, waits, then walks home. The silence belongs to the tune too.',
  'Start on C. Put thumb, index and middle fingers on three neighboring white keys. Sing the line, then try it with the keyboard.',
  'Make a three-note question using C, D and E, then give it a different ending.',
  'Keep the notes and change one gap. Try singing both versions away from the keys.',
  0,
  true,
)
hook(
  'A scale under your fingers',
  'C major',
  66,
  n('C:1 D:2 E:3 F:1 G:2 A:3 B:4 C5:5 C5:5 B:4 A:3 G:2 F:1 E:3 D:2 C:1'),
  'pitch',
  'scales',
  'A scale is a set of pitches in order. C major uses white keys from C to the next C. It gives you a small collection of notes to choose from.',
  'Use 1–2–3 for C–D–E. Move thumb under to F, then 2–3–4–5. On the way down cross middle over the thumb to E. Slide your forearm sideways.',
  'Choose just three notes from that scale. Play a rising phrase, stop, and answer it with a falling one.',
  'Keep one note repeated and move the others. Finish on C, then try ending on D.',
  0,
  true,
)
hook(
  'A question and an answer',
  'Motif',
  83,
  n('C:1 E:3 G:5 . C:1 E:3 D:2 C:1'),
  'endless',
  'approach',
  'A motif is a short idea you can recognize when it comes back. A listener can follow a change if something else stays familiar.',
  'Play the first three notes twice. On the second pass, change just the last note. Hum it before you play it.',
  'Write two bars. Start both with the same two notes and rhythm. Make the last note feel settled.',
  'Let the second bar begin half a beat later. Leave space at the end for the first one to return.',
  10,
)
hook(
  'Whole and half steps',
  'Scale building',
  72,
  n('G3:1 A3:2 B3:3 C:1 D:2 E:3 F#:4 G:5'),
  'pitch',
  'fingers',
  'Each neighboring key, black or white, is a half step. Two make a whole step. Major scales follow whole, whole, half, whole, whole, whole, half.',
  'Begin on G. Step to A, B, C, D, E, F sharp and G. The black key after F keeps the last step small.',
  'Move a C-major phrase to G by preserving the distances between notes.',
  'Deliberately use F natural once, then F sharp. Sing the version you prefer before checking.',
  0,
  true,
)
hook(
  'Five notes to improvise',
  'Pentatonic',
  85,
  n('C:1 D:2 E:3 G:1 A:2 G:1 E:3 D:2'),
  'synth',
  'smooth',
  'A pentatonic scale uses five notes per octave. Try C, D, E, G and A. Leaving out F and B removes the two close half steps in C major.',
  'Play a short idea with C, D, E. Let G or A answer it. Start the thumb move before the jump.',
  'Improvise with five notes but only one rhythm. Leave every fourth beat open.',
  'Keep two pitches and improvise the rhythm. Which version can you remember?',
  1,
  true,
)
hook(
  'Bright and dark thirds',
  'Major and minor',
  74,
  n('C:1 E:3 G:5 . C:1 Eb:3 G:5 .'),
  'pitch',
  'melody',
  'Play C–E–G and then C–E flat–G. Only the middle pitch moved. A major third spans four half steps. A minor third spans three. The change gives each chord a different color.',
  'Find E flat just to the left of E. Compare both sounds with your eyes closed. Avoid deciding what they should feel like.',
  'Make a tune over C with a major third. Record the same rhythm with E flat.',
  'Try A natural minor using white keys from A to A. Return to A at the end.',
  10,
  true,
)
hook(
  'Three notes at once',
  'Triads',
  68,
  chord,
  'arpeggio',
  'engines',
  'A chord sounds several pitches together. A triad has three. In C major, play a white key, skip one, play one, skip one and play one.',
  'Try C–E–G with thumb, middle and little finger. Listen first as a block, then one pitch at a time with Arpeggio.',
  'Hold the chord for two beats, leave a gap, then answer with one of its notes.',
  'Use Arpeggio to turn the held chord into a pulse. Change where the gaps fall with white.',
  2,
  true,
)
hook(
  'Smooth chord changes',
  'Voice leading',
  64,
  n('C:1+E:3+G:5 - C:1+E:2+A:5 - C:1+F:3+A:5 - B3:1+D:2+G:5 -'),
  'pitch',
  'fingers',
  'A chord can be rearranged without losing its notes. An inversion puts a note other than the root at the bottom. Keep shared pitches nearby so each part moves less.',
  'Compare C–E–G with C–E–A. Two notes stay in place. Then let E rise to F. Move the whole hand for B–D–G.',
  'Play four chords so the highest note moves only a little.',
  'Keep the chords and deliberately make the top voice leap. Choose the version that supports your melody.',
  0,
  true,
)
hook(
  'Trade fingers on a held note',
  'Finger substitution',
  58,
  n('C:1 D:2 E:31 - F:2 G:3 A:4 B:5'),
  'envelope',
  'fingers',
  'You can pass a held note to a new finger without playing it twice. This frees your hand for the next notes. On a small OP-1 key, use a gentle overlap or release and reposition.',
  'Play E with 3. Rest thumb on the edge as 3 leaves. Keep E sounding once. Use 2 for F. Compare a stiff reach with a relaxed hand shift.',
  'Add a held note in a short tune. Try one silent finger change while it rings.',
  'Repeat with a deliberate breath between phrases. Decide if the connected version serves the music.',
  0,
  true,
)
drop(
  'Make the return matter',
  'Contrast',
  94,
  d('K H S H K H S . K H S . . . . .', 0.5),
  'loop',
  'phrasing',
  'A drop is the arrival after a build or a break. A big return can come from taking a sound away before it. Start with a loop you already like.',
  'Let a full beat play, thin the next bar, then come back to the first kick. Keep counting through the gap.',
  'Make a four-bar setup. Mute the end of the last bar for half a beat. Bring the whole groove back on one.',
  'Use the same levels and the same return, but wait a whole bar. Which silence earns the return?',
  1,
)
drop(
  'Land a bass drop',
  'Downbeat',
  80,
  n('G:5 . E:3 . D:2 . . . C:1 - - - . . . .', 0.5),
  'tape',
  'fear',
  'A bass drop can mean the entrance of the low part or a bass note that falls in pitch. Try the entrance first. The downbeat is beat one, where the new section lands.',
  'Count four beats of setup, leave beat four empty, then land on C. Use a bass patch and play it an octave down on the instrument for a deeper return.',
  'Remove the bass before the last bar of a build. Play one long low root exactly when the kick returns.',
  'Keep the levels fixed. Put a short higher note just before that root, or bend one down with Shift + left.',
  3,
)
drop(
  'Perform a tape transition',
  'Tape tricks',
  104,
  d('K H S H K H S H K H S H K . . .'),
  'tricks',
  'tape',
  'The top number row changes jobs on the Tape page. A momentary trick can signal a section change without another track.',
  'Practice on a duplicate loop. Hold 4 for a break. Let go on one. Compare 5 for reverse and 6 for chop.',
  'Perform a short break at the end of bar four, then let two bars play untouched.',
  'Use a reversed pickup instead of silence. Record both transitions and choose by ear.',
  2,
)
drop(
  'Faster without speeding up',
  'Subdivisions',
  94,
  d('S . . . S . . . S . S . S S S S', 0.25),
  'pattern',
  'swing',
  'A roll can double in density while the underlying tempo stays still. Start with one hit per beat, then two, then four.',
  'Count four slow numbers. Fit two syllables inside beat three and four inside beat four. Keep the following one exactly where it was.',
  'Build a snare roll with only sixteenth-note slots. Leave the very last one empty.',
  'Drop the last four slots instead. Add a low sound on the following one.',
  4,
)
drop(
  'A rising filter',
  'Tone as tension',
  115,
  n('C:1 E:3 G:5 E:3 C:1 E:3 G:5 .', 0.5),
  'effect',
  'effects',
  'Opening a low-pass filter lets higher frequencies through. An unchanged chord can appear to get closer as it brightens.',
  'Choose Nitro with Shift + T3, then T3. Keep resonance modest and sweep the blue frequency slowly on a looping part.',
  'Record a dark chord for two bars. Open the filter across the next two.',
  'Reverse the sweep. Bring the dry beat back with the effect bypassed. Listen at matched loudness.',
  7,
)
drop(
  'Movement from a single note',
  'LFO',
  87,
  n('C:1 - - - E:3 - - .'),
  'lfo',
  'modulators',
  'A low-frequency oscillator repeats a control movement. Tremolo changes level. Vibrato varies pitch. Either can make a held sound feel active.',
  'Try Tremolo on one long tone. Move white away from center for level change. Return it and try a small pitch change with green.',
  'Let a pulsing tone lead into a groove. Change the speed once during the build.',
  'Stop the motion at the drop. Keep the pitch itself the same.',
  10,
)
drop(
  'Echo into silence',
  'Delay throws',
  83,
  n('G:5 . . . E:3 D:2 C:1 .'),
  'effect',
  'effects',
  'Delay repeats a sound after you play it. Feedback feeds each echo back for another pass. An echo can carry the pulse while the original part is silent.',
  'Choose Delay. Start with white low. Play one note and adjust the time until an echo falls between beats. Avoid runaway repeats.',
  'Let only the end of a two-bar phrase answer itself. Record the tail.',
  'Leave extra room for the last echo, then cut back to a dry bass note.',
  5,
)
drop(
  'Same drop, different club',
  'Genre flip',
  122,
  d('KH H S H KH H S H K . S . K . . .'),
  'tricks',
  'feral',
  'Changing where the snare lands changes the scale of a buildup. Keep one bass pitch while moving from a four-on-the-floor groove to half-time.',
  'Compare House and Half-time at one tempo first. Listen for the changed snare placement before allowing the faster count.',
  'Use four steady kicks, remove the last half-bar and return with a bass note on one.',
  'Keep your bass cue and use the half-time kit. Try the same transition without any riser.',
  2,
)
drop(
  'A sentence in disguise',
  'Sample reveal',
  88,
  d('K H C H K . R H K H C . . . K .'),
  'sample',
  'dude',
  'An unexpected word can be a hook if its rhythm already feels familiar. Let the listener hear its tiny pieces first.',
  'Capture a very short sentence three ways. Find a consonant for a drum, a hiss for time and one long vowel for pitch.',
  'Make eight bars that slowly reveal the sentence. Leave half a beat before the last full word.',
  'Try the same reveal with a whole bar missing. Return later and see if a kitchen object can do the same job.',
  1,
)
song(
  'Think in four tracks',
  'Arrangement',
  82,
  n('C:1 . E:3 . G:5 E:3 . .', 0.5),
  'tape',
  'lofi',
  'Give each track one job. Try drums for motion, bass for weight, a hook for memory and an odd sound for contrast. Leave a track empty until something needs it.',
  'Start with a saved groove. Sing the bass or hook above it before recording. Choose a genuinely empty stretch on the OP-1.',
  'Record a foundation and one answer. Drop a part every four bars.',
  'Use the fourth track once as a surprise. Listen with that track muted to see whether it earns its place.',
  10,
)
song(
  'Escape the eight-bar loop',
  'Sections',
  88,
  n('C:1 E:3 G:5 . C:1 E:3 A:5 .'),
  'edit',
  'tape',
  'A section is a span with one main idea. Call the familiar part A and the change B. Returning to A gives the listener something to recognize.',
  'Play your loop twice. The second time, leave one part out. Bring it back on the next one. Keep the master volume fixed.',
  'Turn a short loop into an opening, a change and a return. Aim for 60 to 90 seconds.',
  'Give the last A an unmistakable ending. Try a hard stop, then a tail. Keep one.',
  1,
)
song(
  'Record your first single',
  'Finishing',
  90,
  n('C:1+E:3+G:5 - . . G:5 E:3 C:1 -'),
  'album',
  'utilities',
  'Finishing means choosing a start, a middle and an end, then saving a version someone else can play. Your OP-1’s Album captures what comes out of the mixer.',
  'Listen to the whole arrangement quietly once. Pick one balance change. Rehearse the ending before recording to an unused album side.',
  'Perform from start to finish. Leave two seconds of space after the last note.',
  'Make one alternate performance. Name the one you want to keep, export it and write the next experiment.',
  0,
)
song(
  'Mix around one star',
  'Mix balance',
  91,
  n('C:1 . E:3 G:5 - . . .', 0.5),
  'mix',
  'lofi2',
  'Choose what should be easiest to follow. Bring it up first, then add the other parts more quietly. Two busy parts can mask each other even without clipping.',
  'In Mixer T1, bring parts up one by one. Pan secondary sounds a little with Shift. Check how it sounds in the center too.',
  'Mix for the vocal or hook. Keep a short bounce.',
  'Mix for the drums at the same listening level. Can you still hum the hook?',
  1,
)
song(
  'One-bar edits',
  'Tape surgery',
  95,
  d('K H S H K K S .'),
  'edit',
  'tape',
  'Tape stores audio. Cutting a take changes the recorded phrase itself. Split isolates a piece, Lift removes it and Drop pastes a copy.',
  'Use a safe copy. Split before the final bar and lift that bar. Drop it in place before you use the clipboard elsewhere.',
  'Use a repeated half-bar as a fill before a return.',
  'Make the same transition with silence. Compare without watching the tape reels.',
  5,
)
song(
  'Change the tape speed',
  'Varispeed',
  80,
  n('A3:1 C:2 E:4 . G:5 E:4 C:2 .'),
  'speed',
  'drone',
  'Tape speed changes time and pitch together. At half speed, a recorded sound takes twice as long and drops an octave. The effect is shared across tracks.',
  'Use a copy. In Free tempo mode, note the current speed. Turn white to halve it. Listen before recording anything new.',
  'Record a small texture at half speed. Return to normal to hear the texture speed up.',
  'Contrast it with a normal-speed take of the same gesture. Build an intro from the more surprising sound.',
)
song(
  'Call back an old idea',
  'Development',
  94,
  n('C:1 E:3 G:5 . G:5 E:3 C:1 .'),
  'endless',
  'approach',
  'Development means letting an old idea do new work. A hook can become a bassline when you move it down, simplify it and keep its rhythm.',
  'Recall an old take. Hum the strongest three attacks and enter them in Endless. Hold C first and then try another key.',
  'Use the old rhythm under a new sound. Let the original join only in the last section.',
  'Make one version where the old hook never appears in full. See if you can still recognize it.',
  9,
)
song(
  'Rehearse a live arrangement',
  'Performance',
  107,
  d('K . S H K K S H K . S . C H S .'),
  'tricks',
  'strings',
  'A live arrangement needs reliable landmarks. Limit yourself to one gesture at a time. An untouched bar gives your hands time to prepare the next change.',
  'Plan four cues: start, remove one part, bring it back, end. Count aloud through the transitions. Practice at a lower speed first.',
  'Capture a single uninterrupted performance using only breaks and one live line.',
  'Keep the same plan but recover from one deliberately missed cue on the next bar.',
  2,
)
song(
  'Start from an unfamiliar loop',
  'Independent production',
  92,
  n('F3:1 A3:3 C:5 . G3:1 B3:3 D:5 .'),
  'album',
  'feral',
  'Your brief is a finished track that begins with a sound you did not plan to use. Build an identifiable motif, a change in energy and a clear ending.',
  'Choose a different genre, a new sample and one constraint from your old notes. Write down three section lengths. Turn off the guide.',
  'Use all four tracks deliberately or explain why you left one free. Make your own complete arrangement.',
  'Perform a second arrangement from the same materials, export both and choose by ear the next time you sit down.',
  9,
)

export const corePath = course.filter((l) => !l.advanced)
export const path = [...corePath, ...course.filter((l) => l.advanced)]
// Personal versions share practice and recall without entering the 18
// core sessions, changing the course order or inheriting another ID.
export const personalPath: Lesson[] = []
export function lessonById(id: string): Lesson {
  const found = course.find((s) => s.id === id) ?? personalPath.find((s) => s.id === id)
  if (found) return found
  if (id?.startsWith('my-'))
    return {
      ...course[0],
      id,
      title: 'Saved lesson unavailable',
      skill: 'Restore this lesson from a backup',
    }
  return course[0]
}
export const stages = [
  { name: 'Warm up', minutes: 3 },
  { name: 'Play along', minutes: 4 },
  { name: 'Make it yours', minutes: 11 },
  { name: 'Listen back', minutes: 2 },
]
import { pulseGrid } from '../lib/meter'
export function warmup(lesson: Lesson, part: number): Phrase {
  const { kind, hits } = lesson.phrase
  const unique = [...new Map(hits.map((h) => [h.note, h])).values()].slice(0, 2)
  const grid = pulseGrid(lesson.phrase.meter)
  const count = grid.count * (part === 0 ? 1 : 4)
  return {
    kind,
    ...(lesson.phrase.meter ? { meter: lesson.phrase.meter } : {}),
    beats: count * grid.pulse,
    hits: Array.from({ length: count }, (_, i) => ({
      ...unique[part === 0 ? i % unique.length : 0],
      beat: i * grid.pulse,
      length: 0.55 * grid.pulse,
      swap: undefined,
    })),
  }
}
