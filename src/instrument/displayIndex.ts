import { screenGroups } from './displayProtocol.mjs'
import { knobNames } from './patches'
import type { ScreenSpec } from './movie'

/** Search terms include the words people use before they know the names
 * on the instrument. Short captions explain one thing to try or listen for. */
const cards: Record<string, [string, string]> = {
  Finger: [
    'Trade beats between two drummers.',
    'two drum drums monkey monkeys gorilla apes drumming kit tapping players sequencer fill in join replace white keys crosses grid',
  ],
  Pattern: ['Place notes on a 16-step grid.', 'drum machine step sequencer boxes green dots'],
  Endless: [
    'Enter a phrase one step at a time.',
    'sequencer numbers counter 44 dots transpose crank music box chord rest arrow',
  ],
  Sketch: [
    'Draw a tune with blue and green.',
    'sequencer squiggles graph dots pen line etch a sketch shake',
  ],
  Tombola: [
    'Drop notes into a spinning box.',
    'sequencer hexagon tumbler echo marbles bouncing balls gravity mass',
  ],
  Arpeggio: [
    'Hear a chord one note at a time.',
    'sequencer music paper score runs arp arpeggiator notes stave staff lines dots dashes',
  ],
  Tape: [
    'Layer sounds on four tracks.',
    'record tape deck reels spools recorder overdub speed pitch crank',
  ],
  Loop: [
    'Repeat just the bars you choose.',
    'tape repeat loop in out brackets move markers jump next queue back return shift section arrange',
  ],
  'Lift and drop': [
    'Move a piece of recorded sound.',
    'tape edit cut copy paste scissors split join lift all slide',
  ],
  Break: ['Stop the tape for a beat.', 'tape brake pause slow down 4 silence'],
  Reverse: ['Hear the tape backwards.', 'tape flip rewind backwards 5'],
  Chop: ['Stutter on a short slice.', 'tape repeat glitch cut 6 retrigger'],
  Album: [
    'Capture a stereo performance.',
    'vinyl record player LP turntable master bounce render side a b',
  ],
  Levels: ['Balance the four tracks.', 'mixer volume faders mute needles dials'],
  Pan: ['Move a track left or right.', 'mixer stereo width shift balance dials'],
  Equalizer: [
    'Adjust low, middle and high sounds.',
    'mixer master eq clean max cylinder pyramid shapes cut boost',
  ],
  Drive: ['Add bite to the whole mix.', 'mixer compressor output release master level gain bars'],
  'Signal flow': [
    'Follow sound through the OP-1.',
    'mixer master sound cable path shift routing diagram arrows muted quiet silence warning triangle no sound',
  ],
  'Master effect': ['Add one effect to the whole mix.', 'mixer master fx T3 bypass'],
  Drum: ['Chop one recording across the keys.', 'drum sampler slice kit trim waveform reverse'],
  Sampler: ['Play a recording as a tune.', 'synth sampler waveform trim pitched chromatic loop markers'],
  Mic: ['Use the little built-in microphone.', 'microphone input source sample room voice'],
  'Line in': ['Plug into the red jack to replace the mic.', 'jack stereo cable input source external aux'],
  USB: ['Take audio from a computer.', 'computer input source cable digital sample'],
  Radio: ['Tune an FM station.', 'input source radio antenna dial broadcast'],
  Ear: ['Sample the OP-1 itself.', 'input source resampling internal output loopback'],
  FM: ['Move from a bell to a growl.', 'synth T1 frequency modulation cubes numbers boxes operator'],
  Cluster: ['Spread out a stack of waves.', 'synth T1 layers mountains lines graph needles'],
  'Dr Wave': ['Sweep through a moving wave.', 'synth T1 doctor slashes lightning bolts teeth'],
  Digital: ['Shape a grainy digital tone.', 'synth T1 constellation dots connected polygon stars'],
  String: ['Pluck a modelled string.', 'synth T1 strings rainbow grid guitar harp waterfall'],
  Pulse: ['Set the width of two pulses.', 'synth T1 square rectangles steps grid pulses'],
  Phase: ['Bend a smooth waveform.', 'synth T1 two graphs waves math distortion'],
  'D-Synth': ['Blend two oscillators.', 'synth T1 double dual panels red dial filter two oscillators'],
  Voltage: [
    'Shape a crackling electric sound.',
    'synth T1 red volts electricity battery oscilloscope lightning',
  ],
  DNA: ['Add noise to a digital wave.', 'synth T1 mirror geometric diamonds cross x patterns'],
  'D-Box': [
    'Design one drum at a time.',
    'drum T1 dbox percussion oscillators two panels filter red dial grid',
  ],
  Envelope: ['Change how a note begins and ends.', 'T2 ADSR attack decay sustain release curve ramp slope'],
  'Play mode': [
    'Connect notes or play chords.',
    'T2 glide playmode portamento legato poly mono unison shift',
  ],
  Delay: ['Hear a sound repeat and fade.', 'T3 fx echo rings circles radar target'],
  Grid: ['Stretch an echo in two dimensions.', 'T3 fx 3d box prism cubes green wireframe space'],
  Nitro: [
    'Filter the highs and lows.',
    'T3 fx car dashboard road gear stick gearbox gearshift lever race drive city skyline turbo',
  ],
  Phone: ['Make a narrow, crunchy tone.', 'T3 fx telephone handset circuits broken parts lofi lo-fi'],
  Punch: ['Give a sound more impact.', 'T3 fx boxer boxing gloves muscle man fighter filter'],
  Spring: ['Put the sound into a space.', 'T3 fx spring reverb coil wire spiral turns damp'],
  CWO: ['Change pitch on each echo.', 'T3 fx cow moo animal cattle pitch shifting delay'],
  Element: [
    'Let an input move a setting.',
    'T4 LFO microphone accelerometer gravity g-force radio motion tilt level',
  ],
  Random: ['Move a dial unpredictably.', 'T4 LFO steps dice chance wobble noise'],
  Tremolo: ['Pulse the pitch or loudness.', 'T4 LFO modulation triangles vibrato wobble pitch amp'],
  Value: [
    'Sweep a setting in a rhythm.',
    'T4 LFO modulation amplifier destination triangle cycle sweep wobble',
  ],
  Crank: ['Turn blue to drive a setting.', 'T4 LFO modulation belt wheel pulley handle motion winding'],
  Bender: ['Bend a setting with orange.', 'T4 LFO modulation stick joystick lever ball'],
  MIDI: ['Connect controller messages to dials.', 'T4 LFO cc numbers matrix four dials'],
  Tempo: ['Set the pulse or clock source.', 'clock sync metronome bpm click tape speed beat match link'],
  Help: ['Check the name of a key.', 'question mark bubble pitch piano note label'],
  Clock: ['Find date and time.', 'tools watch calendar shift help'],
  COM: ['See the USB connection options.', 'shift album disk ctrl computer MIDI mode laptop'],
  'MIDI controller': [
    'Check how the knobs send messages.',
    'COM CTRL relative absolute usb switches arrows',
  ],
  'MIDI channel': ['Choose a channel in OP-1 mode.', 'COM shift blue sync USB'],
  'USB charging': ['Check the power setting.', 'COM OPT options battery disable computer'],
  'Engine list': [
    'Change the sound generator.',
    'browser engine menu T1 selection shift synth drum module',
  ],
  'Sequencer list': [
    'Choose a way to repeat notes.',
    'browser sequencer menu shift dotted pattern selection',
  ],
  'Effects list': ['Choose how to process sound.', 'browser menu fx T3 shift selection'],
  'LFO list': ['Choose a source of movement.', 'browser menu modulation T4 shift selection'],
  Sounds: [
    'Find a patch for a numbered slot.',
    'browser preset list menu shift sound bank 1 2 3 4 5 6 7 8',
  ],
  'FX off': ['Listen without the effect.', 'T3 bypass effect off'],
  'LFO off': ['Listen without modulation.', 'T4 bypass lfo off'],
  Erase: ['Recognize the warning and cancel.', 'tape clear delete stop erase prompt'],
}

export type DisplayCard = { label: string; tip: string; spec: ScreenSpec; category: string; index: string }
const fold = (words: string) =>
  words
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .trim()
const index: DisplayCard[] = []
for (const [category, list] of Object.entries(screenGroups)) {
  for (const screen of list) {
    const [tip, tags] = cards[screen]
    const dials = knobNames[screen as keyof typeof knobNames]?.join(' ') ?? ''
    index.push({
      label: screen,
      tip,
      spec: { screen },
      category,
      index: fold([category, screen, tip, tags, dials].join(' ')),
    })
    if (screen === 'Envelope')
      index.push({
        label: 'Drum · Envelope',
        tip: 'Shape the start and body of every hit.',
        spec: { screen, voice: 'drum' },
        category: 'Sampling',
        index:
          'drum sampler d box t2 envelope dynamic region timing attack body release mid gain transient shaper snap',
      })
    if (screen === 'Finger')
      index.push({
        label: 'Finger · Synth',
        tip: 'Trade phrases between two players.',
        spec: { screen, voice: 'synth' },
        category,
        index:
          'two piano keyboard players synth synthesizer finger sequencer white keys dots crosses grid join replace fill in',
      })
  }
}

export const displayCards: readonly DisplayCard[] = index
export function searchDisplays(term: string, category = '') {
  const words = fold(term)
    .split(' ')
    .filter(
      (x) => x && !['a', 'the', 'with', 'and', 'on', 'in', 'of', 'screen', 'little', 'playing'].includes(x),
    )
  const matches = index.filter(
    (card) =>
      (!category || card.category === category) &&
      words.every(
        (word) =>
          card.index.includes(word) ||
          (word.length > 3 && word.endsWith('s') && card.index.includes(word.slice(0, -1))),
      ),
  )
  if (!words.length) return matches
  const title = words.join(' ')
  return matches.sort((a, b) => Number(fold(b.label) === title) - Number(fold(a.label) === title))
}
