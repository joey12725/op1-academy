const rmr = 'Red Means Recording',
  brad = 'Brad Tennant',
  space = 'space travel made easy'
export type Video = {
  id: string
  title: string
  by: string
  tag: string
  question: string
  challenge: string
  start?: number
  end?: number
}
function video(
  id: string,
  title: string,
  by: string,
  tag: string,
  question: string,
  challenge: string,
  start?: number,
  end?: number,
): Video {
  return { id, title, by, tag, question, challenge, start, end }
}
const series = (id: string, title: string, question: string, challenge: string) =>
  video(id, title, rmr, 'OP-1 series', question, challenge)
const rhythm = (title: string, at: number, question: string, challenge: string) =>
  video('JE3QM_9sljI', title, rmr, 'Rhythm', question, challenge, at, at + 60)
export const clips = {
  intro: series(
    'fB3NVnONcFE',
    '01 · Introduction',
    'Where does the left hand go to change modes?',
    'Switch from a synth note to a drum hit, then back.',
  ),
  engines: series(
    '3s285Il7dt0',
    '02 · Synthesizer engines',
    'Which sound has the clearest beginning?',
    'Keep a three-note line and play it on two different engines.',
  ),
  drums: series(
    'J9F00exP4H8',
    '03 · Drum engines',
    'What changes between two neighboring keys?',
    'Keep a regular tap going. Change the sound every fourth beat.',
  ),
  effects: series(
    'xrakJyT8blM',
    '04 · Effects',
    'What stays audible after a key is released?',
    'Compare one dry hit with the same hit through Delay.',
  ),
  sampling: series(
    'k4dVoCBqvA4',
    '05 · Sampling',
    'Where does the useful attack of a sample begin?',
    'Record a small everyday noise. Remove just the silence before it.',
  ),
  modulators: series(
    'zdl3xsmDkCo',
    '06 · Modulators',
    'Which sound changes without a fresh key press?',
    'Give a held note a slow pulse with Tremolo.',
  ),
  sequences: series(
    'aZiploFCxq8',
    '07 · Sequencers',
    'Which control keeps a phrase repeating?',
    'Make the same four notes speak in Pattern and Endless.',
  ),
  tape: series(
    'Z_8apw716HA',
    '08 · Tape and Album',
    'When is material a recording instead of a sequence?',
    'Record two bars, change the patch, then play the recording back.',
  ),
  utilities: series(
    'JWDBBl3tdCU',
    '09 · Utilities and transfer',
    'How do you get the finished performance off the instrument?',
    'Choose a name and make a backup of your mix.',
  ),
  swing: rhythm(
    'Time signatures and swing',
    73,
    'Which notes stay put as the feel changes?',
    'On a row of hats, compare swing at 50 and 60.',
  ),
  anatomy: rhythm(
    'Anatomy of a rhythm',
    267,
    'Which hit gives the rhythm its weight?',
    'Start with the kick. Add one high sound between two kicks.',
  ),
  sync: rhythm(
    'Syncopation',
    399,
    'Can a note between beats feel stronger than the beat?',
    'Shift one kick a sixteenth early. Keep the snare still.',
  ),
  drumnames: rhythm(
    'Drum sounds and names',
    604,
    'Which part could you imitate with a hiss?',
    'Point out the low hit, the crack and the tick in a saved loop.',
  ),
  poly: rhythm(
    'Polymeters and polyrhythms',
    818,
    'Where do two different patterns meet again?',
    'Tap a three-step accent over four even pulses.',
  ),
  phrasing: rhythm(
    'Phrasing your rhythms',
    957,
    'What tells you that a new part is coming?',
    'Make one empty beat at the end of every fourth bar.',
  ),
  melody: video(
    'LC_Wwd7zPtc',
    'What makes a good melody?',
    rmr,
    'Writing',
    'What makes one line easier to hum than another?',
    'Sing a tiny phrase first. Find its direction before its pitches.',
    126,
    196,
  ),
  tips: video(
    'LC_Wwd7zPtc',
    'Ways to write a melody',
    rmr,
    'Writing',
    'Which part of a melody can stay the same?',
    'Change only the last pitch of a repeated phrase.',
    1796,
    1856,
  ),
  approach: video(
    'twE9rR7re7c',
    'Approaching melody',
    rmr,
    'Writing',
    'Where does the melody come to rest?',
    'Find two different ways back to C.',
  ),
  sound: video(
    '9vM-sZQAFDo',
    'An introduction to sound design',
    rmr,
    'Writing',
    'Can you hear the difference between tone and volume?',
    'Compare two waveforms at a similar loudness.',
  ),
  clip: video(
    'kLHVpzoZWSY',
    'Listening for clipping',
    rmr,
    'Writing',
    'When does louder turn into rougher?',
    'Lower the input, raise playback a little and compare the attacks.',
  ),
  quick: video(
    '4U4Cly_AWjM',
    'OP-1 quick start',
    brad,
    'Workshop',
    'Which controls do you need before the first sound?',
    'Choose a sound, then play a two-key answer.',
  ),
  lofi: video(
    'wUYB7jLNMa0',
    'Lo-fi hip hop from scratch',
    brad,
    'Jam',
    'What musical job does each new layer do?',
    'Start with a household sound. Add only parts you can name.',
  ),
  lofi2: video(
    'Xh8zR4pFvEc',
    'Building a dirty lo-fi beat',
    brad,
    'Jam',
    'Which rough edges help the beat?',
    'Keep one imperfect hit while tightening the rest.',
  ),
  dude: video(
    'CFG5dk1GyRo',
    '“I’m a Dude!” · OP-1 remix',
    'Yuri Wong',
    'Jam',
    'When do the words start sounding like drums?',
    'Record your own sentence. Turn one consonant into a rhythm.',
  ),
  smooth: video(
    'CA6NkeHSjTQ',
    'Making a smooth beat on the OP-1',
    'SON WU',
    'Jam',
    'Where is space doing some of the work?',
    'Give your bass and melody different moments to speak.',
  ),
  strings: video(
    'M4nLW_UYu8U',
    'OP-1 & SAMPLR · Strings',
    space,
    'Jam',
    'What stays still beneath the moving notes?',
    'Hold a sample as a bed. Add a short, dry melody.',
  ),
  drone: video(
    'yXK97OR9qxI',
    'Protect · Drone jam',
    space,
    'Jam',
    'How does the texture change above a steady note?',
    'Stretch one recorded sound and move its filter very slowly.',
  ),
  syncgear: video(
    '2i0KNTxtb6w',
    'MIDI sync with MicroGranny and Volca Bass',
    space,
    'Workshop',
    'Which part tells you the machines share time?',
    'Play along with a repeating beat. Listen for drift over eight bars.',
  ),
  otamatone: video(
    'kYvNn5EXErc',
    'A loop made from one Otamatone',
    'Mason Self',
    'Jam',
    'How many jobs can one source do?',
    'Make a low note, a stab and a background layer from one recording.',
  ),
  cuckoo: video(
    'vJwU8utM7iE',
    'OP-1 drum kits',
    'True Cuckoo',
    'Workshop',
    'How are the sounds distributed across the keys?',
    'Make a kit in which the same key always has the same job.',
  ),
  fear: video(
    '7qau0dyOnto',
    'Fear · OP-1 Field performance',
    rmr,
    'Jam',
    'What changes just before the energy lifts?',
    'Choose one change and try it in your own beat.',
  ),
  feral: video(
    'ZP3K5RN1Zps',
    'Feral · OP-1 Field performance',
    rmr,
    'Jam',
    'Can you hear the main drum pattern return between two changes?',
    'Use Finger on the original OP-1. Play three patterns in the order 1, 2, 1, 3. Change the last hit of pattern 3.',
  ),
  instinct: video(
    'WSP36Ecmk0Q',
    'Instinct · OP-1 Field performance',
    rmr,
    'Jam',
    'How does opening or closing the filter change the energy of the repeating drums?',
    'Keep one Finger pattern going. Shape its brightness with a filter, then repeat the gesture on a different sound.',
  ),
  scales: video(
    'TOsNjj0EmAo',
    'A beginner’s guide to scales',
    'Pianote',
    'Technique',
    'When does the wrist move as the thumb passes?',
    'Try four white notes, slowly. Adapt the spacing to the smaller OP-1 keys.',
  ),
  fingers: video(
    'HbvKYTIWKSw',
    'Fingering groups in major scales',
    'Berklee Online',
    'Technique',
    'How is the scale divided into hand-sized groups?',
    'Play three notes, move, then add the next five without stretching.',
  ),
} satisfies Record<string, Video>
export type ClipId = keyof typeof clips
export const videoURL = (clip: Video) =>
  'https://www.youtube.com/watch?v=' + clip.id + (clip.start ? '&t=' + clip.start + 's' : '')
