# Verification and contributions

## Run the checks

From a clean checkout, install dependencies with `npm ci`. Use a current Node.js release, at least 22.12.

```sh
npm run check
npm test
npx playwright install chromium firefox webkit
npm run test:e2e
```

On Linux, browser engines may need additional packages from [Playwright's installation guide](https://playwright.dev/docs/browsers). To run the portable cases after building, set an environment variable for the test process.

```sh
ACADEMY_BROWSER=firefox npx playwright test
ACADEMY_BROWSER=webkit npx playwright test
```

In PowerShell, set `$env:ACADEMY_BROWSER = 'firefox'` or `'webkit'` first, then run `npx playwright test`. Remove it with `Remove-Item Env:ACADEMY_BROWSER`. Use `CHROMIUM_PATH` or `WEBKIT_PATH` to select a specific executable. Tests use a built server on port 4397 by default. `ACADEMY_TEST_PORT` changes that port.

Browser tests launch with an isolated configuration, block external page requests and use local fixtures. The Chromium suite uses simulated microphones, webcams and MIDI ports. It includes Web Audio rendering, lesson transitions, cue fading, sampler and Tape edits, privacy checks on review attachments, narrow screens, keyboard access and accessibility scans. Browser engine coverage on Linux does not establish that every operating system, physical driver or browser version behaves identically.

Unit tests cover curriculum consistency, pitch and timing, finger exchanges, gestures, state transitions, effects, sequencers, arrangement, backups, file conversion and provider boundaries. Provider tests use synthetic requests and tokens. Running the automated suites requires no provider secrets, real accounts or musical instrument.

[Personal lesson tests](../e2e/personal.spec.ts) cover the journey from an idea or score to a saved lesson, listening before key hints, corrections, role-specific practice, recollection and reuse. The Chromium cases exercise browser media sharing and simulated provider responses. [MIDI and score tests](../tests/personal.test.ts) use original examples. [Lesson API tests](../tests/lesson-api.test.mjs) cover validation and source boundaries.

[Movement tests](../tests/inspection.test.mjs) exercise an opt-in request, a second closer look, cancellation, altered requests, expired or missing context and out-of-range frames. The Chromium capture tests use a moving rectangle and a tone. Check the crop in the lesson preview, review both requested moments, then reopen the saved lesson. The two times should remain while the extra pictures disappear. A busy tab can deliver fewer pictures. The gap warning uses the original capture timestamps before taking a smaller selection for a teacher.

[Passage search tests](../tests/locate.test.ts) use our own multitrack music. A solo is compared by intervals and attack times. With several instruments, the search compares pitch classes across short windows and rewards changes that move together. This follows the general feature matching approach in [AudioLabs Erlangen's music retrieval notes](https://www.audiolabs-erlangen.de/resources/MIR/FMP/C7/C7S2_AudioMatching.html). It uses a bounded search over offsets, key shifts and tempo ratios. Try a different piece in the same key, a repeated pitch and a silent excerpt as negative controls.

[Song backing tests](../tests/song-band.test.ts) use a two-bar figure that needs a three-semitone move to fit the original keys. They check that the bass follows it, that unpitched hits stay in place, that ties, meter and offsets survive, and that a single dry take still lines up after the count-in is removed. A browser test uses a simulated MIDI output and goes from finding the phrase by ear through leaving out one part on virtual Tape. A 16-bar recording test checks audio in a deliberately empty third pass, keeps the fourth pass after reload and puts it on a separate track in Arrange. A separate test checks that switching between a mix and the isolated take is local and that the review sends the selected audio only after an explicit click.

[Transition tests](../tests/connect.test.ts) check register, preserved edits, repeated bars, held notes, gaps, click resets and recovery of the exact instrument when continuing from a saved part. A browser scenario builds an eight-bar melody in small steps, isolates the change, then plays through once. Another records a 16-bar performance and reopens it after reload.

[Performance tests](../tests/performance.test.ts) join overlapping exercises into a longer run. Listen for the drums entering at bar five and the bass returning at bar nine. A held chord should cross that boundary without a second attack. The twelve-bar browser check starts a new take, leaves bars five and six empty, returns, rehearses one transition and plays back the saved performance with its backing after reload. It also checks the sample count in an exported backing file and simulates returning four days later. A second browser check records both a continuous take and a return, measures the shared accompaniment during the planned rest, then puts a two-beat gap in an original loop.

The [hook rehearsal](../e2e/hooks.spec.ts) records a synthetic 971 Hz drum sample, restores the take from a ZIP, switches kits and bass, and runs a complete 16-bar performance. A second tone at 1403 Hz simulates an external audio input. The test measures both tones in the saved audio. [Return rehearsal](../tests/returnMix.test.ts) checks the drop at bar 5 and the return at bar 9 against the mixer animation. [Tape tests](../tests/tapePrint.test.ts) check that the hook and beat stay aligned and that only the recorded hook leaves for the live ending. Use a real instrument to measure device latency.

The [sketch transfer test](../e2e/sketch.spec.ts) exports a four-layer project and a second version. A separate browser profile imports them while a different draft is open. It checks both curves and the performance cues, renders the project and imports the same ZIP again after a local edit. [Archive tests](../tests/sketchBackup.test.ts) check exact samples, deduplication and rejection of damaged layers.

## Check the radio input

Run `npx vitest run tests/radio.test.mjs tests/radioSignal.test.ts tests/instrumentControls.test.ts` without an internet connection. These checks use synthetic frames and a local server with a mock directory. They cover dial boundaries, regional fallbacks, relay restrictions, interrupted streams, keyboard controls and measuring sound before recording. The browser tests serve a known signal from a mocked station and sample an imported loop with microphone access blocked.

To check the live path, use a fresh profile with the microphone blocked. In **Settings → Radio**, pick a city. Confirm that returning to the app remembers the dial without opening a stream. Choose a Drum sampler, press Shift + Mic and turn blue to FM. Sweep green quickly, then pause. Only the station where you stop should stay connected. Record a short sample and listen to the downloaded WAV. Also route a station to an empty Tape track, end the overdub, stop the radio and check the exported track. A **Live** indicator alone cannot establish that an export has sound. Check that a failed station can be retried, that Stop closes the request, and that FM goes silent when its location is cleared. Keep any live recordings out of fixtures and commits.

In **Settings → Sampler**, load a short MP3 and set a loop. In Jam, press Mic on a Drum kit and let the input wrap at least once. Hold a key and release to make the kit. Confirm the editor stays closed and the new sound plays. Repeat after reloading with the original file gone. Try the same with a second tab playing a known tone, share tab audio and close that tab before sampling. Muting Chromium at launch can give the sharing API a silent input. Use an isolated audio sink for that test. Record the loop into Tape as well and verify the exported waveform.

## Check the optional original sound library

The usual tests use synthetic data and an invalid update. For the real library tests set `OP1_FACTORY_TEST` to the absolute path of your own unmodified original `op1_246.op1` outside the checkout. Run `npx vitest run tests/factory.test.ts` and, after a production build, `npx playwright test e2e/factory.spec.ts`. The latter runs with external requests blocked and traces and screenshots off. It checks import, a two-frame Finger animation with both sets of drawings, the saved display preference, sound selection, PCM playback, lesson edits, reload, kit key swaps, removal and fallback. Keep the file and any local media out of the repository and build artifacts.

## Manual checks before a hardware session

1. Follow [hardware setup](hardware.md). Confirm a single physical key produces one note in and that a sent note plays on the expected sound. Check for a stuck note after Stop or unplugging.
2. Capture USB audio, listen for doubling or clipping and check that microphone selection for dictation is independent.
3. On a spare loop, compare a hardware sequencer pass with the guide at slow tempo. Check divisions, directions, hold behavior and how the sequence starts again.
4. Back up before moving a file onto the device. Check sample tuning, one-shot boundaries, all 24 drum slices, reverse and note mapping. Retain the untouched original.
5. Check drift in each clock direction over a few bars. Record the OS version, browser, audio route and tempo with any discrepancy.
6. Run a lesson without a network connection after initial setup. Then, if you have a provider, test a short synthetic phrase with a known answer. Use consenting participants and keep the camera pointed down at keys for gesture checks.

## Check a screen example

- Open the [screen picker](screens.md) with networking disabled. Try Finger in both voices and all three play modes. Scrub back through the transition. The drummer, pattern cursor, lit keys and hands should agree.
- In Jam, use Sketch to draw two crossing strokes. Bring the settings into chat. Undo one stroke in Jam. The earlier example should still have both. Test with keyboard, pointer and touch where available.
- On the original OP-1, compare a known two-pattern example at 50% and 60% swing. Check the release behavior, key markings and timing of the indicators. Note the OS build and starting page when documenting a difference.
- Verify that an incoming example with unsupported controls or bad step data cannot execute code, access a device, modify the learner’s sequencer or erase a take. Example audio goes to the listening bus. Stop it before recording from an external microphone.

- Enter a three-step Endless example with a chord, a tie and a rest. Move backwards from the completed phrase. Check that the arrow tap changes the held chord and that there is no note attack under the rest. Use a Pattern with gaps to check that Shift is released before blue turns.
- Choose **Try these moves** on the same Endless phrase. Check the chord with the keys pressed in reverse order. Lift early and try it again. Finish the example, listen and try it without hints. Test both a single pointer and a keyboard. Unplug during a chord and check that earlier entries remain. Confirm no MIDI output and no teacher calls during rehearsal.
- In Tempo, compare Free, Beat Match, Sync, PO and 1/16. Check that browsing clocks alone keeps stereo audio. Test split sync only on a suitable external input. Verify that returning to stereo removes the pulse.

- In **Connect → MIDI**, check both live routes with a loopback port. Controller input should identify a Shift grip and encoder turn and release the grip on unplug. A hardware note must never be forwarded straight back to its sender. Changing the output channel must first release the old channel’s notes and buttons.

## Sampler timing in WebKit

The portable [audio test](../e2e/audio.spec.ts) checks all 144 starter pads and measures a pitched impulse against its playhead in forward and reverse loops. Keep the tolerance below 0.2 ms. The test uses the same localhost origin as the studio so audio worklets are available.

In WebKit, a native buffer can fall behind the offline clock by multiples of 128 frames. One possible cause is contention between the [buffer reader](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/webaudio/AudioBufferSourceNode.cpp) and the [garbage collector](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/bindings/js/JSAudioBufferSourceNodeCustom.cpp). The [offline reader](../public/offline-pcm.js) uses the render clock to keep a sample in time and shares its PCM across drum voices. It runs only during offline sound rendering on WebKit. Live playback keeps the browser's native audio graph.

## Known differences

- The simulator models the original OP-1 and its major modes. It does not execute firmware. DSP, envelope and filter curves, screen art, patch presets, radio, motion inputs and advanced sequencer behaviors are interpretations. Accessory, boot, storage and service functions are outside the virtual instrument.
- Tape uses browser audio and storage. Virtual edit recovery, backup and track export are teaching conveniences. Disk mode, device recording and hardware backups remain manual. AIFF patch interchange and MIDI clock are experimental.
- Fingerings combine authored score markings with generated suggestions for imported and teacher phrases. The skin follows a procedural skeleton. Unusual spans, controller layouts or overlapping hands can look awkward. Use the fingertip view or turn off hands if an example doesn't fit.
- Timing from key events and audio attacks is an estimate. Recordings of more than one part can obscure beat detection. A camera review includes selected stills. The optional closer look can sample one additional two-second window. It cannot establish the finger responsible for every note.
- External model access depends on provider capabilities. A plan sign-in flow still requires an eligible real account. A successful token test does not verify end-to-end sign-in on another account. The [teacher page](teacher.md) describes the exact data sent.
- The Library includes video IDs, published chapters, original prompts and links to creator notes. Some references were checked from public metadata, thumbnails and creator descriptions only. There has been no complete playback review of every video. A blocked player should never prevent a lesson.

## Where to work

| Area | Entry point |
| --- | --- |
| Course, lesson material and independent projects | [src/course](../src/course) |
| Practice, Jam, teacher and local portfolio | [src/components](../src/components) |
| Instrument state, model, hands and displays | [src/instrument](../src/instrument) |
| Sequencing, sampling, arranging and performance tools | [src/studio](../src/studio) |
| Voices, effects, recording and Tape worklets | [src/audio](../src/audio) |
| Timing, MIDI, backup and interaction state | [src/lib](../src/lib) |
| Loopback service, account flow and provider connections | [server](../server) |

To rebuild the optional hand assets, download the Blender archive in the [credits](../THIRD_PARTY_NOTICES.md), extract its human base mesh scene, and use a Python environment with `bpy` and `numpy`. The shipped assets were prepared with Python 3.13, bpy 5.3.1 and NumPy 2.5.5. Run `python scripts/prepare-hands.py /path/to/scene.blend` from the repository root. The browser only needs the two included GLBs.

For a lesson change, include something a learner can hear, a decision they can make and a way to repeat it without prompts. For a hardware correction, name the original model, firmware version and relevant guide chapter. Submit minimal synthetic fixtures. Keep real recordings, API keys, OAuth grants and browser traces out of commits and public issue reports.
