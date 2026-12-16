# Play on the original OP-1

This guide is for the mini-USB OP-1 with an orange encoder. Use the [original manual](https://teenage.engineering/guides/op-1/original) for physical controls. Some songs in the video library use the Field. Their musical ideas carry over, and their key combinations may differ.

## Try a four-track recording without a microphone

These steps use the virtual instrument in **Jam**. Save sounds and back up Tape before experimenting. Choose an empty section with room for four bars. New recordings add to anything already on the selected track.

1. **Try the knobs.** Press Synth or Drum. With a mouse, tap Shift once, then a number from 1 to 8. You can also hold the computer's Shift while clicking the number. Drag blue up or down for the engine and green for a sound. Play keys while you browse. Press the same number again, click the highlighted name or press Enter to keep it. Use × or Escape to cancel. **Shift + T1** changes the engine alone. **Shift + T3**, **Shift + T4** and **Shift + Sequencer** choose an effect, an LFO and a sequencer. Drag blue and press the same button again to confirm.
2. **Set a length.** Choose the tempo before recording. Open **Jam → Tape**, select T1 and choose **4 bars → Loop from this bar**. **Arm one loop** waits for a key or Play, records from the left marker once and stops at the right marker. You can hold a sequencer key past the end. This shortcut is an Academy aid. Ordinary Loop and Record keep overdubbing on each trip around.
3. **Lay down the drums.** Pick a drum sound and Finger. Try a white key. When you like the pattern, arm one loop on T1 and hold that key. For a second rhythm halfway through, hold another white key with the first. Listen to the loop before moving on.
4. **Add a bass part.** Switch to Synth and choose a low sound. Try Endless. Hold Shift and enter notes with the keys, using → for rests. Record the sequence onto T2. Give it a different effect and listen for space between the kick and bass.
5. **Sample an object.** In **Settings → Sampler**, set the source to **Line in** and choose **Kitchen kit**. On the instrument, press Drum and choose a spare sampled kit. Press Mic. Hold a musical key through a few hits and release it. Play the first four keys separately. Build a Pattern with the sounds you like and record it to T3. For a pitched sound, try **Glass note** with a Synth Sampler slot.
6. **Give it an ending.** Record a synth chord through Arpeggio on T4. Play all four tracks, take one away with Mute, then bring it back. Try holding 6 for a moment on Tape. Record your live mix in **Tape → Album**, then save your take. **Files & backup** exports an individual track or its loop as WAV or AIFF.

**Connect OP-1 → Audio & camera → Music and sampling** also lets you try any of the three simulated signals. **Pulse · 120 BPM** gives four beats every two seconds. Try **Check level**, then turn on **Route input to virtual Tape** to print the signal to a track. Switch the route off when you finish and choose **Virtual OP-1** to record the simulator again. Setting up a loop in Settings leaves your input for takes alone. Test signals run locally without asking for microphone access. Spoken questions use a separate microphone.

## Match your sound to the picture

Hold a note while you turn one knob. For **String**, blue sets tension, green sets how long the impulse lasts, white spreads the tuning, and orange changes the kind of impulse. Listen to the attack before you judge the tail. In **Digital**, turn white slowly through detuning into ring modulation and listen for new pitches.

For **FM** the [current original OP-1 reference](https://teenage.engineering/guides/op-1/original/reference) gives blue for amount, green for frequency, white for topology and orange for detune. That’s the layout Academy uses. The [older 1.2 manual, page 42](https://teenage.engineering/_img/54b7f9bf8681400300255cab_original.pdf#page=42) swaps blue and white. If you see a different layout, check which dial changes the operator diagram on your unit. Academy’s engines are independent approximations. Compare the direction of the change by ear.

Try holding a note with orange and blue at zero. Turn blue up slowly to hear other operators come in. Green steps through 512 combinations of three frequency ratios. White switches between nine ways of connecting the four operators. At the first setting they feed one another in a chain. At the last they all sound in parallel. Finally, try a little orange detune. The diagram and sound in Academy use the same connections. The ratio sequence follows [Attack Magazine’s walkthrough of FM on the OP-1 and Field](https://www.attackmagazine.com/technique/hardware-focus/unwrapping-an-unsung-hero-of-fm-synthesis-perhaps-exploring-the-op-1-field-op-1-og/). The intermediate routings, modulation depth and tuning response are estimates.

For **D-Synth** and **D-Box**, pick T1, then use Shift to reach the second row. With Shift held, blue moves the second pitch and orange moves the filter. Release Shift and turn orange slowly while you play the same key. Listen for the moment when the voices begin to colour each other. On D-Synth, blue changes how the two sounds rise and fade together. On D-Box, blue changes the first pitch and each key has its own sound. [Teenage Engineering’s control map](https://teenage.engineering/guides/op-1/original/reference) names the controls. Academy’s model of the two envelopes and the changing mix of amplitude and frequency modulation draws on [listening experiments by OP-1 players](https://op-forums.com/t/demystifying-the-dsynth-and-dbox-engines/7094). The exact transitions are estimates.

**DNA** is described as CPU ID noise synthesis in the [original Synth guide](https://teenage.engineering/guides/op-1/original/synthesizer-mode). Academy uses a fixed seed instead of reading an identifier from your computer. Turn orange down to hear the pitched layer. Changing green selects a repeatable tone and motif. Try moving white slowly on a held note, then add just enough noise to give it an edge. A hardware OP-1 may sound and look different.

## Try the preset on your OP-1

In a personal lesson open **See the OP-1 steps**. Pick a starting sound by ear. A name like *fat bass* is a suggestion for your instrument. It doesn't identify the equipment on the record.

1. Press **Synth** or **Drum**. Use a sound slot where you can change the current sound.
2. Hold **Shift** and press the slot number, 1–8. Turn blue for the folder and green for the preset. The [original sound selection instructions](https://teenage.engineering/guides/op-1/original/synthesizer-mode) explain these two controls. Try a key. Return to the lesson’s octave after choosing a sound.
3. Play the same short phrase on two sounds. Which one leaves a gap before the next note? Try that one for a whole take.
4. For drum parts, audition the kick and snare. Use **Connect OP-1** to match any unfamiliar positions. Under **Listen & edit**, an imported kit lets you swap sounds for the roles used in the beat. A swap changes this lesson’s virtual kit. The original kit, MIDI preferences and hardware stay untouched.

### Optional local library

Use the [original OS 246 download](https://teenage.engineering/downloads/op-1/original) for your instrument. In **Settings → Practice → Original OP-1 sounds**, choose `op1_246.op1`. No instrument connection or OS installation is involved. Academy checks the exact file before reading the preset list and 23 recordings in a browser worker. It doesn't execute the update or send it anywhere. The sounds stay in this browser profile. The optional display drawings use the same local reader. No original artwork or recordings are shipped with the app. See [how to switch drawings](screens.md#use-the-drawings-from-your-own-instrument).

Try **Jam → Sound** or **Shift + a numbered slot** on the virtual instrument. The names, sample data and settings come from your file. Synthesis, effects, knob ranges and playback behavior are approximations. For a chord lesson, Academy plays overlapping notes in Poly mode. The lesson sets the practice register.

A lesson backup includes the sound name and any key swaps. The library itself stays outside the backup. If you remove it, lessons use their original Academy sound. Sample-based slots need the library again. Saved audio takes remain playable. To remove the library, open the same settings and select **Remove imported sounds → Remove library**.

## First connection

1. Start Academy and open [127.0.0.1:4317](http://127.0.0.1:4317/) in desktop Chrome or Edge. Plug the OP-1 directly into the computer with a mini-USB **data** cable. Connect headphones and start with the volume low.
2. On the OP-1, press **Shift + Album/COM**, then **T1** for normal OP-1 mode. This lets the OP-1 play its own sounds. The [connectivity chapter](https://teenage.engineering/guides/op-1/original/song-rendering-and-connectivity) explains normal, controller and Disk modes.
3. Open **Connect OP-1 → MIDI → Enable MIDI** and allow access. Choose the OP-1 as input. Play a physical key. A badge should show the incoming MIDI number and channel. The default hardware channel is 1.
4. At the normal octave, use **Set lowest key** and play the leftmost white key. In the drum mapping, select **Kick** and tap the key that actually makes your low thud. Repeat for **Snare** and your sharp sound. Kits differ, and you can remap all 24 keys.
5. To audition Academy's notes on the instrument, select the OP-1 output, choose a matching sound on the hardware and try **Send test note**. Then enable **Send demos to hardware**. **Stop all notes** clears held notes. Leave simulator monitoring off if you're already hearing the physical instrument.

In normal playing mode, MIDI carries note and timing information. Notes alone don't reveal the active physical sound, encoder positions, edits or Tape recording.

### Use the OP-1 to drive the simulator

Try this in Jam when you want to practise the actual button positions on the original instrument. In CTRL mode the OP-1 is a controller keyboard. You hear Academy’s synthesis, and edits affect the **virtual** instrument. Start on an empty virtual track.

1. Enable MIDI and open **OP-1 buttons and live MIDI**. Leave live output off.
2. On the **physical OP-1**, press **Shift + COM**, then **T2**. Hold Shift. Turn blue to **REL**, green to the channel you’re listening to, and white to **CC** for the arrows.
3. Turn blue one click in each direction. Look for **CC 1** with value **1** clockwise and **127** counterclockwise. Turn the other three encoders to see CC 2–4. The left and right arrows should send **41** and **42**.
4. Choose **Relative** in Academy and close the panel. Leave the **virtual** OP-1 in a playing mode. On the real instrument try Drum, Shift + Sequencer, blue, Sequencer and a white key. Look for the virtual list, then watch and listen for the pattern. In ABS mode the simulator uses the first incoming value as a starting point.
5. To go back, open **CTRL input** in the header, choose **Off** for the controller route, then press **Shift + COM** and **T1** on the real instrument.

A remote Mic press opens input selection. Use the browser to allow recording. The browser also requires on-screen confirmation for erasing the entire virtual tape. In CTRL input, CC 64 is the blue encoder press. In regular MIDI input it’s the sustain pedal.

### Play an external instrument from Academy

Select a MIDI output and enable **Send live virtual keys and controls**. A key you play in the browser or a running virtual sequencer can play that output. Incoming key presses are excluded from live note forwarding. In **virtual** Shift + COM → T2, the knobs send CCs and the keys send raw notes on the selected channel. A receiver may interpret those CCs differently. Leave this off for ordinary practice. You can preview CTRL without sending anything. Use **Shift + COM** to leave it.

The two optional routes are mutually exclusive. They reset on disconnect and are never saved. These functions follow the [original connectivity guide](https://teenage.engineering/guides/op-1/original/song-rendering-and-connectivity), [controller settings drawing on page 30](https://teenage.engineering/_img/54b7f9bf8681400300255cab_original.pdf#page=30), [original encoder MIDI log](https://discourse.zynthian.org/t/support-for-teenage-engineering-op-1/12201) and [reported original CTRL key numbers](https://github.com/pcppcp/op1r). No firmware modification is required. The mappings have been exercised with simulated ports. Verify with your unit before recording.

## Record the actual sound

[OS 243 and later](https://teenage.engineering/downloads/op-1/original) support USB audio on the original model. Check the manufacturer's release page before changing firmware. You can also run the OP-1 output into the line input of an audio interface.

1. In **Connect OP-1**, open the audio tab. Choose **Allow and list audio inputs**. The browser may call this microphone access even when you want a USB instrument.
2. Set **Music and sampling** to the OP-1 or interface. Leave **Spoken questions** on a separate microphone. Choose **Check level** and play a few notes. If the meter reacts to talking instead, the selected input is probably the room mic.
3. In **Jam**, start a recording, play four bars, stop and replay it. Listen for the sound you picked on the hardware. Name the take and save it. Check the input again whenever the cable changes.
4. To use external audio inside the virtual four-track recorder, switch on **Route input to virtual Tape** separately. Stop it from the live input indicator when done. Use headphones and avoid routing the computer output back into the same recording input.

If USB audio is missing, choose an interface, use a mic or import an existing recording. **Virtual OP-1** records Academy's own sound. MIDI monitoring can drive it from the hardware keys.

## Learn to play in time

Use **Settings → Calibrate timing** with the same keyboard and headphones you plan to use. Tap along and listen for a steady space between hits. The calibration reflects both the device path and your tendency to anticipate a click. Recheck when changing outputs. Wired headphones usually make this easier.

Try one untimed pass to locate the keys, then switch to a moving pulse. Continue counting through a miss. In a timing report, a cluster consistently to one side is different from hits spreading out over the bar. A microphone-only recording can suggest where sound attacks land, without identifying specific keys.

## Play a backing part on the real instrument

For a synth melody over drums, keep the browser drums running while playing the hardware synth. To put the beat on OP-1 Tape instead, first back up anything valuable, then choose **Play a part on my OP-1** in the beat studio.

- Select drums, bass or chords and the length. Match the hardware sound and tempo. Turn off its sequencer. Audition the mapped notes first.
- Select an empty track and region on the hardware. Choose **Count in & send notes**. Count four clicks, then start **REC + Play** on the next one. Stop recording on the OP-1 when the pass ends. Academy sends notes. You control recording on the real Tape.
- Play it back and try a new part over it. Rehearse the start a few times. The pass and the practice timer use a count-in. They have no way to inspect the current hardware playhead.

**Channels and clock** contains a separate optional clock for virtual Tape. Test it on an empty passage. For Academy to follow the OP-1, put the hardware in Beat Match. For the other direction, choose Sync on the OP-1. See [Tempo](https://teenage.engineering/guides/op-1/original/tempo). Use only one clock source. Tempo estimation and start/stop follow are experimental.

### Tempo and external clocks

The virtual Tempo page follows the [original Tempo guide](https://teenage.engineering/guides/op-1/original/tempo). Green selects the link. Free ignores incoming and outgoing clock. Beat Match couples Tape speed to the tempo when you turn white. Sync follows an incoming clock when the MIDI route is enabled. Nudge the position one MIDI clock at a time with the arrows. Use **Connect OP-1 → MIDI → Channels and clock** to choose whether MIDI transport can be sent or received. Clock routing is initially off.

For an external sync cable, open the enlarged display and select **Tempo**. Choose **PO** for two pulses per beat, or hold Shift and turn green for **1/16** and four pulses per beat. Green LINK uses the master clock. Orange LINK follows a MIDI clock. Enable split output only when connected to the external device. It routes clock pulses to the left output and mono music to the right. The switch starts off, resets when the page is hidden and does not change recorded audio. Press **Restore stereo output** before reconnecting headphones. Browser output levels, device thresholds and latency vary. This connection is experimental.

## Perform a hook on Tape

The three layers of a hook start in the browser. You can use them in either of these ways.

- **On virtual Tape** open **Perform → Play these sections on virtual Tape**. The whole sketch is selected for a hook. Add it to empty tape, check your levels, then choose **Record performance**. The four clicks lead into one pass. The recording includes Tape and virtual keys. If you select a USB or line input under **Music and sampling**, the recording includes it too. Use headphones so a microphone cannot pick up the same part twice. To repeat a section, use a single loop and switch sections by hand. The bar count follows the tape head.
- **On your original OP-1** back up first. Match the tempo, put the hook on T1, the low note on T2 and the beat on T3. If your sampled kit only lives in Academy, resample it or record the beat as audio. Loop the four bars. In [Mixer → T1](https://teenage.engineering/guides/op-1/original/mixer) each track has its own level. For example, remember the white dial's value. Turn it down as bar 5 starts to remove the beat, and back up on bar 9. For a live ending, lower blue before playing the new hook. Capture the pass on Album or record the USB or line output in Academy.

## Three different backups

| Material           | How to protect it                                                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Physical OP-1      | Stop playback. Use Shift + Album/COM, then T3 for Disk. Copy all folders to a dated backup on your computer. Eject the disk before returning to T1. Practice Lift and Drop on a copy. There is no general hardware undo.    |
| Virtual Tape       | Use **Jam → Tape → Files & backup** for the local backup slot. Export individual tracks or a rendered performance to keep outside the browser. A simulator undo cannot recover a physical edit.                             |
| Academy recordings | In **My takes**, clear any filters and choose **Back up or restore**. Save the ZIP outside the browser. It includes the matching audio, note events, progress and piece plans. Export Tape and sampler material separately. |

Browser storage belongs to a particular profile and address. Clearing site data, switching ports, using private browsing or running out of space can make work unavailable. A recording in the preview is still unsaved. The camera video is temporary.

For a full OP-1 sampler file, **Jam → Sample** reads the recorded pitch, level and loop points when available. A drum kit can restore its 24 slices plus estimates of pitch, level, direction and playback mode. A clip cut from a longer recording starts fresh.

**Export trimmed sample** prints direction and trim into the sound and moves the loop with it. **Export slice positions** keeps the original drum recording and boundaries with neutral key settings. **Print edited hits** bakes pitch, direction and level into each hit. Set the envelope and effects on the instrument.

AIFF export is experimental. Audition any file on your computer first. Keep your original files and use an unused destination when testing a transfer on hardware. Academy never mounts or writes to your OP-1's disk.

### Move an editable arrangement to another computer

Open **My takes → Back up or restore**. Under **Editable arrangements**, choose **Open sketch only** or **Open and saved sketches**. Leave the filters clear to include all recorded performances. Download the ZIP. This option is off by default because it includes the complete source layers, even audio outside a trimmed loop. Each different layer is saved once as a mono float WAV.

On the other computer, choose **Open backup**. Check the listed sketches, then **Add to my library**. Open a restored sketch there or find it in **Jam → Arrange → Open a loop or sketch**. The original timing, mutes, section moves, comparison, cue sheet, fullness, anticipation and feedback travel together. Restoring leaves the working draft alone and keeps local edits when the same backup is added again. The original instrument, virtual Tape, installed sample patches, private lesson excerpts and provider settings have separate storage.

## Bring a loop from Disk

1. Copy your hardware files using the steps above. Open **Jam → Arrange → Open OP-1 folder**. The same picker is in Jam’s Tape and Sample tools and the chat audio importer.
2. Choose the copy, its **tape** folder, or one or more original AIFF files. The [original 1.2 manual](https://teenage.engineering/_img/54b7f9bf8681400300255cab_original.pdf#page=24) names the four files `track_1.aif` through `track_4.aif`. They line up from time zero. Album sides are separate mixes. A mixed stereo file becomes a mono study copy.
3. **Next sound** finds audio after a quiet stretch. Listen for the first beat, drag the selection, then **Zoom**. Tap a steady beat at least three times or type the BPM. The selection stays intact when you change the tempo. Choose 1, 2, 4, 8 or 16 bars to cut at that tempo. The plus and minus buttons give you other lengths up to 32. Nudge the cut until the last beat leads naturally into the first.
4. Try to hum one part. Press **S** on its track to check. Press **S** again to hear the mix, then mute just that track. What surprised you? **Arrange** brings the enabled parts in as separate layers. In the Shape step, leave one out and bring it back. Record a little answer over its return.
5. **Append to Tape** adds up to 60 seconds in an empty space after the last virtual recording, with the original track numbers. It sets a loop and returns to normal speed. **Undo edit** restores the previous virtual Tape in one step. This command applies to the simulator only.

**To sampler** waits for you to pick the slot. A complete drum patch can carry its 24 slice boundaries. A trimmed selection starts fresh. Choose **Review for Astra** to preview a mix of enabled parts, or **WAV** to save it. The loop and bar counts are estimates for study. Mixer levels, edits, effects, markers and tempo from a physical Tape are not reconstructed.

## Play a loop into the red jack

Set the source once in **Settings → Sampler**. **Kitchen kit** and **Glass note** work offline. You can load an MP3 or other supported audio file, choose a saved take, or record audio from a playing browser tab.

1. For YouTube, select **YouTube or tab**, paste a link and open the video. You can also use a tab you already have open. Play the part you want, return to Academy and choose **Capture tab audio**. In a desktop browser with tab sound sharing, select the playing tab and turn on **Share tab audio**. Leave the settings open and choose **Stop & trim** when you have the sound. The browser asks to share the tab. Academy keeps only the audio.
2. Drag the edges of the waveform or type the start and end. Preview it, name it and choose **Use loop**. Up to ten minutes stay in this browser. That loop is now plugged into the red line jack. Changing it leaves existing sampler slots untouched. **Remove** deletes the saved input loop.
3. Press **Drum** and choose a spare sampled kit, or **Synth** and choose a spare **Sampler** slot. If necessary, use **Shift + T1**, turn blue and confirm with **T1**. Press **Mic**. Your line input plays on repeat. White sets the trigger threshold and orange sets gain. Hold a musical key while the bit you like goes by. Release to load it into the current slot. Play the keys to hear it. A Drum kit can hold 12 seconds and a Synth Sampler can hold six.
4. For a longer take, press **Tape** and select an empty track. Toggle **Mic** on, then hold Record and press Play. Press Stop, then Mic again before the next overdub. In **Mixer**, Mic also toggles input. **Shift + Mic** lets you choose the source with blue. The ear routes the other audible tracks into your recording without feeding the destination back into itself.

The input screen stays on the virtual instrument. Use **Settings → Sampler** to connect a different loop or enable the microphone. Plugging in the virtual cable replaces the microphone icon with line in. A physical microphone and USB input use browser permission and are metered without speaker monitoring. For a direct file import into a sound slot, expand **Import, record or edit a sound slot**.

## Make a kit from the radio

Choose a station in another city and turn one sound into a kit. You need no microphone, GPS, account or physical OP-1.

1. Open **Settings → Radio**. Pick a suggested city or search for a city or country and choose a result. Academy remembers this dial in your browser. It waits for you to start listening.
2. Select a sampled Drum slot you can spare, press **Shift + Mic** and turn blue to the radio. The receiver opens on the instrument. No location means silence.
3. Turn green to tune. Press green to seek to the next station, including the next group of 16. Listen for the station to start. Dial positions are virtual, and the directory may include nearby or national listings.
4. Hold a virtual key or **Z** through a sound and release it. Listen to the new kit. Try pitching one hit down for the kick, keeping a short burst for the hat and using a vowel for the hook.

For a longer pass, press **Tape** and toggle **Mic** on. Wait for the broadcast to start before recording. Switch Mic off after the take. The input also works as the external signal for the Element LFO.

**No signal?** Press green to seek or reopen Mic to retry. A station may be offline, blocked in your region or use an unsupported stream. **Refresh stations** rebuilds your dial. **Forget location** clears the saved listing. Hiding the tab stops the receiver.

**Network use.** A place search sends the terms you submit to [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api). The local server asks [Radio Browser](https://docs.radio-browser.info/) for listings by country and sometimes by region or city name. It connects to the selected broadcaster and reports a sustained play to the directory. Direct MP3, AAC and Ogg streams depend on browser support. The radio needs no teacher connection.

On the physical OP-1, use **Shift + Mic** to choose the radio and green to tune. In Tape or Mixer, Mic toggles the external input. See [Recording external sources](https://teenage.engineering/guides/op-1/original/recording-external-sources). Use recordings you have permission to share when releasing your music.
