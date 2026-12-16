/** Spaces separate gestures. A plus holds controls together and a slash offers alternatives. */
export type Grip = { keys: string[]; choice: boolean; hold?: number; direction?: -1 | 1 }
export type Move = { keys: string[]; text: string; grips: Grip[] }
export type Recipe = { title: string; manual: string; moves: Move[] }
const how = (title: string, manual: string, ...lines: string[]): Recipe => ({
  title,
  manual,
  moves: lines.map((s) => {
    const [ids, text] = s.split('|')
    const grips = ids.split(' ').map((s) => {
      const [movement, seconds] = s.split('~')
      const direction = movement.endsWith('<')
        ? (-1 as const)
        : movement.endsWith('>')
          ? (1 as const)
          : undefined
      const spec = direction ? movement.slice(0, -1) : movement
      return {
        choice: spec.includes('/'),
        keys: spec.split(/[+/]/),
        hold: seconds ? Number(seconds) : undefined,
        direction,
      }
    })
    return { keys: [...new Set(grips.flatMap((g) => g.keys))], grips, text }
  }),
})
const seq = (name: string, ...steps: string[]) =>
  how(
    name,
    'sequencers',
    'shift+seq|Hold Shift and tap the dotted Sequencer key at the far right.',
    'k0|Turn blue until ' + name + ' is highlighted.',
    'seq|Tap Sequencer to confirm. The synth and drum have separate sequence memories.',
    ...steps,
  )
export const recipes = {
  welcome: how(
    'Find your sounds',
    'quick-guide',
    'drum|Press the green drum button. The 24 keys now play separate sounds.',
    's1|Tap 1 for a kit. Other numbered slots hold different kits. Keep one you like.',
    'n0 n2|Try the first two long white keys. The factory layout starts with kick and snare. If yours differ, map them in Connect.',
    'volume|Turn the little white knob beside the speaker to set a comfortable volume.',
  ),
  pitch: how(
    'Find middle C',
    'musical-keyboard',
    'synth|Press the blue wave, then pick a sound with 1–8.',
    'n7|Find two black keys together. The white key just to their left is C. Use the first such pair.',
    'help+n7|Hold Help and play that key to check its note name. In the browser, A plays this C.',
    'left right|Arrows move the keyboard by an octave. Return to the original range before continuing.',
  ),
  tempo: how(
    'Set the pulse',
    'tempo',
    'tempo|Tap Tempo several times in a steady rhythm.',
    'k0|Blue sets beats per minute. A larger number means a quicker pulse.',
    'k3>|Turn orange up to hear a click when tape plays. All the way down turns the click off.',
    'play stop|Press Play to check it, then Stop. Academy’s practice click is separate.',
  ),
  tape: how(
    'Record a layer',
    'tape-mode',
    'tape|Before recording on the OP-1, find unused tape. Real overdubs combine with what is already there. Back up work you care about.',
    't4/t1/t2/t3|Use T1–T4 below the screen to select an empty track. In this example T4 is free. On your OP-1, check the playhead and gray take lines first.',
    'k0 k3|Blue moves through time. Orange sets recording level. Leave room on the meter.',
    'rec+play|Hold Record and press Play. On screen you can tap Record, then Play. Play your part.',
    'stop+left|Stop. Hold Stop and tap the left arrow to return to zero, or scrub to your take with blue.',
    'play|Listen back once without touching the keys.',
  ),
  loop: how(
    'Loop a take',
    'tape-mode',
    'tape|Open Tape and choose your recorded track.',
    'k0|Turn blue until the playhead is inside the take.',
    'shift+s3|Shift + 3 loops the selected take. For manual boundaries, set 1 at the start and 2 at the end, then toggle 3.',
    'play|Let the join pass three times. If it jumps, adjust the end with green. Shift + green moves the start.',
  ),
  edit: how(
    'Split, lift and drop',
    'tape-mode',
    'tape|Work on a duplicate or backed-up recording. Lift removes audio. On the hardware, the next Lift replaces the clipboard.',
    'k0 split|Scrub with blue and tap the scissors to split the current take at the playhead.',
    'lift|With looping off, move inside the piece and lift it. Do not lift again until you have dropped it.',
    'drop|Drop once in place to restore the piece. Move to unused space and drop again for a copy.',
    'shift+split|Shift + scissors joins the nearest takes. Listen to the join.',
  ),
  tricks: how(
    'Play the tape',
    'tape-mode',
    'tape play|Play an existing loop in Tape. Here the number row performs tricks.',
    's4|Hold 4 for Break, then release on the downbeat. In a loop, time keeps moving underneath.',
    's5|Hold 5 for a short reverse pickup. Release just before the next one.',
    's6|Hold 6 to chop a small repeat. Leave the next bar alone so you can hear the contrast.',
  ),
  crank: how(
    'Record by turning the reel',
    'tape-mode',
    'tape t4|Back up your tape. Find some empty space on a free track. T4 is one example.',
    'shift+rec|Hold Shift and press Record. The reels wait for your hand.',
    'n0+k0|Hold a sound with one hand and turn blue with the other to move the tape. Try one slow turn, then a fast one.',
    'stop|Stop recording. Scrub back to the first mark with blue.',
    'play|Play at normal speed. Which hand movement gave you a lower note?',
  ),
  layerSample: how(
    'Layer Tape into a sampler',
    'tape-mode',
    'tape|Back up your tape. Start with a short take on one track and a different sound above it.',
    'k0 shift+s3|Move into that take with blue. Shift + 3 sets the loop to its length. Aim for less than six seconds.',
    'shift+lift|Shift + Lift removes this span on all four tracks. Keep it in memory.',
    'drop|Drop it back immediately to restore your layers. They are still in memory until you lift something else.',
    'synth shift+s8|Pick a spare slot. Choose Sampler with blue, pick the sound with green and tap that slot again to confirm.',
    'drop n7|Drop into the sampler, then play C. Try the same recording an octave down. Drum sampler gives you 12 seconds for separate slices.',
  ),
  memo: how(
    'Perform a breakdown with Memo',
    'tape-mode',
    'mixer t1|Start with a groove on separate tracks. Press Mixer then T1. Find the track carrying your bass. We’ll use track two.',
    's7+k1<|Hold 7, marked M1. Turn green to lower track two, then let go of 7. Hold it again and listen for the thinner version.',
    's8+k0<|Hold 8, marked M2, and pull down track one with blue. Release. M2 now gives you a second version.',
    's7+s8|Hold M1 and M2 together for an in-between mix. Release both on beat one to bring everything back.',
  ),
  speed: how(
    'Change the color of a take',
    'tape-mode',
    'tape play|Play a short loop. Check the white encoder speed first.',
    'k2|Turn white gradually. Both the speed and the pitch of recorded material change.',
    'shift+k2|Shift + white moves in fixed steps. Return to your original speed before adding a new layer.',
    'stop|Try recording a short noise at a faster setting. Return to normal speed to hear it stretch down.',
  ),
  radio: how(
    'Make a kit from radio noise',
    'recording-external-sources',
    'drum shift+s8|Choose a spare Drum slot. Select a sample-based kit and confirm with the slot key.',
    'shift+mic k0|Open input with Shift + Mic. Choose FM radio using blue. You may need to enable it the first time.',
    'k1|Tune with green. Listen for static, a vowel and a click. In Academy, use Practice radio offline or choose a city in Settings → Radio.',
    'k2 k3|White sets the trigger threshold. Set a clear level with orange.',
    'n0|Hold a key to sample. Release before 12 seconds. In the browser, open Sample and arm key recording first.',
    't1 n0 k1 k2|Pick a key, then turn green and white until it plays just the click. Choose another key and find the vowel.',
  ),
  usbTape: how(
    'Record computer audio to Tape',
    'recording-external-sources',
    'shift+mic k0|On an original running OS 243 or later, connect USB and select the OP-1 as the computer output. Shift + Mic, then choose USB with blue.',
    'k2 k3|Play a little sound. Adjust the threshold with white and gain with orange. Keep monitoring of the OP-1 input off in the computer to avoid a feedback loop.',
    'tape t1 k0|Back up your tape. Select an empty track and move to open space with blue.',
    'mic k3|Tap Mic to enable the USB input. Check the level with orange.',
    'rec+play|Record and Play start the tape. Play your audio from the computer.',
    'stop mic|Stop, then tap Mic to disable USB input. Rewind and listen.',
  ),
  resample: how(
    'Turn the whole mix into a sound',
    'recording-external-sources',
    'synth shift+s8|Choose a spare Synth slot and select a sampler preset. Start with a loop on Tape.',
    'shift+mic k0|Choose the ear symbol with blue. It feeds the OP-1 output back into the sampler.',
    'play n7|Play the tape, then hold C to capture up to six seconds. In the browser choose Resample in Sample and use its record control.',
    'stop n7|Stop Tape. Play C and compare with a lower key. Listen for a rhythm hidden in the slowed-down sound.',
  ),
  snapshot: how(
    'Save and recall a sound',
    'synthesizer-mode',
    'synth s1|Start with a sound you want to edit. We’ll use slot one.',
    't1 k0|Play a note and turn blue until you like the texture.',
    's1~5|Hold the slot key for five seconds. The OP-1 saves a snapshot. In the simulator this updates the saved version of the slot.',
    'k0 shift+synth|Move blue again. Hold Shift and press Synth to get back to the saved sound. Shift + Drum recalls a drum sound.',
  ),
  endless: seq(
    'Endless',
    'shift+n7 shift+n9 shift+n11|Hold Shift throughout and tap C, D, E in turn. Release each key before pressing the next.',
    'shift+right|While still holding Shift, tap right to add a rest. Left removes the last step. Then let go of Shift.',
    'n7|Hold C for the original pitches. Another key moves the entire phrase up or down.',
    'k0 k1 k3>|Blue sets the division, green adds swing, orange holds playback.',
  ),
  pattern: seq(
    'Pattern',
    'k0|Blue or the arrows move the step cursor. A bar has 16 slots here. The main beats start on 1, 5, 9 and 13.',
    'shift+n0|Hold Shift and tap a sound to add it. For a factory kick, use the first white key. Move to the next intended step.',
    'k3>|Turn orange right for Hold. Hear it loop. Shift + a key while it runs can enter a hit in time.',
    'k1 k2|Green changes swing. White changes length. Shift + blue erases as you move.',
  ),
  finger: seq(
    'Finger',
    'n0+n2|Hold one white key, then overlap a second. Each launches a pattern. Listen for the two parts.',
    'shift+k3|Shift + orange chooses Join, Replace or Fill in. Repeat the gesture in each mode.',
    'k0 k2|Use blue to position the cursor and white to change length. Shift + a musical key adds a note.',
  ),
  tombola: seq(
    'Tombola',
    'n7 n11 n14|Tap C, E and G. Each note becomes a ball. It plays when it hits a wall.',
    'k0 k1|Blue sets rotation. Green changes gravity. Try a slow spin before speeding up.',
    'k3 k2|Orange changes bounce. White opens the walls to let notes escape. Capture a short passage on tape.',
  ),
  sketch: seq(
    'Sketch',
    'k0 k1|Turn blue to draw across time and green to change pitch. Try a staircase.',
    'k2 k3|Move the cursor without drawing with white and orange.',
    'shift+k3>|Shift + orange clockwise starts playback. Turn it the other way to stop.',
    'shift+k1|Shift + green changes speed. Shift + blue counterclockwise erases as you move.',
  ),
  arpeggio: seq(
    'Arpeggio',
    'n7+n11+n14|Hold C, E and G together. Hear the individual notes emerge one by one.',
    'k0 k2|Slow the division with blue. White introduces a repeating rhythm with gaps.',
    'k3>|Turn orange up to hold the notes after release. Turn it back down before changing exercises.',
    'shift+k0|Shift + blue changes note length. Leave room between attacks.',
  ),
  sample: how(
    'Slice a drum kit',
    'drum-mode',
    'drum shift+s1|Press Drum. Hold Shift and tap a sound slot you can spare. Choose Drum with blue and a kit with green. Confirm with that slot.',
    'shift+mic|Shift + Mic opens input selection. Choose mic with blue. White sets threshold and orange gain.',
    'n0|On hardware, hold a musical key while making your sound. Release to finish. Drum samples can be up to 12 seconds. Use Sample in Jam here.',
    't1 n0|Press T1, then choose a key. Each key can play a different window of the same recording.',
    'k1 k2|Green places the start just before the attack. White trims the end before the next sound.',
    'k0 k3|Blue changes pitch. Orange changes how it plays. Shift + blue reverses a slice.',
  ),
  melodicSample: how(
    'Play a recording in tune',
    'recording-external-sources',
    'synth shift+s1|Choose Synth, then Shift + a spare sound slot. Turn blue to Sampler, pick a patch with green and confirm.',
    'shift+mic|Shift + Mic selects the source. Try a hum with a stable middle.',
    'n7|On hardware hold C to sample the sound, then release. Keep it under six seconds. In Jam use Sample and choose Pitched.',
    't1 k0 k3|On T1, blue adjusts the start and orange the end. Test a few pitches.',
    'k1 k2|Green and white move the loop points. Find a steady section without the consonant.',
  ),
  synth: how(
    'Choose an engine',
    'synthesizer-mode',
    'synth s1|Press Synth, then tap a number to select a complete sound.',
    'shift+t1|Shift + T1 browses engines while keeping the other modules.',
    'k0 t1|Turn blue to choose. Tap T1 to confirm. Try the same two notes before and after.',
    'k0 k1 k2 k3|Each color controls its matching graphic. Change one control, listen, then try another.',
  ),
  drumEnvelope: how(
    'Give a drum more snap',
    'drum-mode',
    'drum t2|Press Drum, then T2. This shapes the whole kit. Start with a flat line across the middle.',
    'k0 n0 n0|Tap the same low drum twice. Raise blue and listen to the very first click.',
    'k2< n0 n0|Lower white a little. Listen for less sound just after the click. Keep your finger down for this comparison.',
    'k3 n0 n0|Turn orange to the right. Listen for a longer front edge. Try this on a recording of a knock or clap.',
    'k1< n0 n2|Lower green a little to bring the kit back into balance. Try the kick and snare. Which one changed most?',
  ),
  envelope: how(
    'Shape a note',
    'synthesizer-mode',
    'synth t2|Press Synth, then T2. This envelope describes loudness over time.',
    'k0|Hold a note. Blue sets how long a new note takes to grow.',
    'k1 k2|Green sets the fall after the start. White sets the level while you keep holding.',
    'k3|Orange sets the fade after you release. Shorten it if notes blur together.',
  ),
  effect: how(
    'Hear one effect',
    'synthesizer-mode',
    'synth shift+t3|In Synth, hold Shift and press T3 for the effect list.',
    'k0 t3|Choose Delay with blue. Press T3 to confirm.',
    'k3< k2|Try low mix with orange and a little feedback with white. Keep feedback low at first.',
    't3|Press T3 again to compare the dry and processed sound at the same volume.',
  ),
  lfo: how(
    'Add slow movement',
    'lfo',
    'shift+t4|From a sound, Shift + T4 opens the LFO list. An LFO moves a setting for you.',
    'k0 t4|Choose Tremolo with blue and tap T4 to confirm.',
    'k0 k2|Hold one note. Start with slow blue speed and move white away from center to pulse the volume.',
    't4|Tap T4 again to bypass it and compare.',
  ),
  mix: how(
    'Balance four tracks',
    'mixer',
    'mixer t1|Press Mixer, then T1. Listen to a recorded section containing all four parts.',
    'k0 k1 k2 k3|Each color sets one track level. Start with the main sound, then bring the others up below it.',
    'shift+k1|Shift + an encoder pans that track. Try a slight move off center.',
    't2|T2 is master EQ. Blue, green and white adjust lows, mids and highs for the entire mix. Orange controls the amount.',
    't4|T4 adjusts output and drive. Compare quietly before committing.',
  ),
  album: how(
    'Perform to Album',
    'song-rendering-and-connectivity',
    'album|Press Album. On the hardware choose an unused side or back up the old mix first. Each side lasts up to six minutes.',
    't1|Start recording the master output with T1. Keep the speaker level comfortable.',
    'tape play|Go to Tape and press Play. Perform mutes, edits or live keys in real time.',
    'album stop|Return to Album and stop. Listen for the beginning and the tail.',
    'shift+album t3|For hardware export use Shift + COM, then T3 for Disk. Copy the album files, then safely eject. In Jam, download the saved side.',
  ),
} satisfies Record<string, Recipe>
export type RecipeId = keyof typeof recipes
export const recipeVoice = (id: RecipeId) =>
  ['welcome', 'pattern', 'finger', 'sample', 'radio', 'drumEnvelope'].includes(id) ? 'drum' : 'synth'
