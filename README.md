<img src="public/icon.svg" alt="" width="58" height="58">

# OP1 Academy

Make music on the **original Teenage Engineering OP-1**, starting with two sounds and a steady beat. Bring a fifteen-second loop, a weird noise from your kitchen, or nothing at all.

OP1 Academy is an open-source music teacher and playable studio that runs on your computer. Use the virtual instrument with a mouse, touch or keyboard, or connect your OP-1 over mini-USB. Lessons, practice, sampling, recording and arranging work without an account or an AI provider.

![OP1 Academy practice view with an interactive OP-1, kick and snare lesson and teacher](docs/images/practice.webp)

## Hosting and account sync

See [Vercel setup](docs/vercel.md) for hosting with Google accounts, encrypted provider credentials and synced lesson progress and Astra conversations. Guest practice is available without an account. Local installs keep using browser storage and the local teacher service. Use **Settings → Teacher → Transfer progress and chats** to move your work between them.

## Get started

Install [Node.js](https://nodejs.org/) 22.12 or later and Git. Run these commands in a terminal on Linux, macOS or Windows.

```sh
git clone https://github.com/joey12725/op1-academy.git
cd op1-academy
npm ci
npm run practice
```

Open **[127.0.0.1:4317](http://127.0.0.1:4317/)** in a desktop browser. Use Chrome or Edge for Web MIDI. Leave the terminal running while playing. Press Ctrl+C to stop. After the first build, `npm start` opens the same local service.

For a searchable personal copy of the [original instrument guide](https://teenage.engineering/guides/op-1/original), run `npm run guide` in the project folder. The command fetches 19 chapters, the classic manual, quick guide and release page from teenage engineering. It runs separately from setup. Re-run with `npm run guide -- --refresh` to fetch fresh copies.

## What do you have today?

- **Nothing yet.** Tap the kick and snare in the first lesson. Play **Z X Z X** at a walking pace. Try leaving the last hit out. Record both versions and choose the one you want to hear again.
- **An odd sound.** Choose **I have an odd sound**, record your own sound or try the built-in crate. Turn three different parts of one recording into a drum kit.
- **A loop that goes nowhere.** Choose **I have a loop** or **Jam → Arrange**. Decide which sound you'll miss. Take it out, bring it back and play a new answer on the return. Try **Play the return** to practice that moment on the 3D instrument with your own audio. It works with a mixed recording, separate parts or virtual Tape. In **Perform**, [put your sections on virtual Tape](docs/teaching.md#rehearse-where-the-next-section-lands) and switch them live.
- **A tune you want to write.** Try [Three notes, two homes](docs/teaching.md#learn-a-move-then-change-it) in **Jam → Scales → Make a hook**. Record four bars and hear your playing over two different low notes. Turn your favorite bar into an Endless sequence, or [arrange your hook](docs/teaching.md#give-your-hook-a-return) with the bass you prefer, your own sampled drums and a live ending.
- **A question.** In a lesson or Jam, ask the teacher, attach a recording, or demonstrate with recent key presses. Review the material before you send. See [teacher setup and privacy](docs/teacher.md).
- **A phrase that needs an answer.** Record a take, choose **Trade two bars**, then listen to your own bar and a variation. You get the last two bars. Try it locally or ask Astra for one change.

Have a loop on the original OP-1? In **Jam → Arrange**, choose **Open OP-1 folder**. [Find the good part of a Tape backup](docs/hardware.md#bring-a-loop-from-disk), solo its layers, then try a return with one track missing.

## Bring a song or a video

Type **“Teach me the drums from Take On Me by a-ha”** in Astra chat, paste a timestamped YouTube link, or choose **Course → Create a lesson**. Pick a part and a few bars from a community arrangement, describe an idea, or share a short clip you have permission to use. For a video, record the tab with audio or import a file so Astra can hear it and see the moments you choose. **Find MIDI by title** can use a YouTube title to look for a score. To learn from both sources, choose **Keep excerpt & use MIDI for notes**. A URL alone supplies a bookmark. With an excerpt and a score open together, **Hear excerpt then score** lets you check likely bars by ear before selecting them.

When Astra plays a good example, choose **Make this a lesson** or type “Turn that into a lesson.” Replay the selected notes first. Keep them with their screen demonstrations on this device, or ask Astra to turn them into a guided exercise.

For a particular gesture, crop the view to the hands or screen. Turn on **Let Astra look closer at movements** if you want the teacher to [look between the selected frames](docs/personal-lessons.md#watch-a-quick-movement). Ask for focus ideas and listen to the moment behind each suggestion. Choose **Use this moment** before creating the lesson. With your own audio, choose **Use excerpt in Sampler** to [turn that moment into an instrument](docs/personal-lessons.md#turn-the-moment-into-an-instrument).

If the song has separate parts, switch between **Everyone**, **Just my part** and **Without me** as it plays. Fill the gap, record your own answer, then send your take and up to three supporting parts to Arrange. Use **Hear with band** to play your recording against the other instruments or download a mix. In Arrange, choose which pass to keep, pull out a part for one section and hear the difference on virtual Tape.

Choose **Connect another section** to [learn a transition](docs/personal-lessons.md#keep-playing-into-the-next-section). Practice the end of A into the start of B, play the whole passage without stopping, then try a longer take with your own ending.

After connecting three sections, choose [**Play your version so far**](docs/personal-lessons.md#play-beyond-eight-bars). Try the whole piece from memory. In a second take, leave your part out for a section and return on beat one. Listen for what made the return feel different.

Each lesson starts by ear. Hear the reference and the OP-1 version, edit notes, explore two suggested sounds, play slowly, then change one detail. **Course → My lessons** keeps your work in this browser. MIDI files and local score lessons also work without a teacher account. [Make and save a personal lesson](docs/personal-lessons.md).

![A personal lesson opens with a listening question and a tape player for tapping the rhythm](docs/images/listen.webp)

## See what to press

Open the **monitor** next to **Ask Astra**. Choose **Finger**, select **Fill in** and tap the speaker. Add the second white key while holding the first. Lift the second one to bring the first pattern back.

![Animated Finger display with two drummers, pattern grid and keyboard](docs/images/finger.webp)

Choose [**Find this screen**](docs/screens.md#find-the-buttons-first) in chat when you know what you want to see but have forgotten which buttons open it. Each move can be paused. **Find it yourself** lets you try the buttons and dials on a practice copy, then hide the hints and repeat from memory.

Use **Show on instrument** to follow the keys and hands. For Finger, Pattern and Endless, choose **Enter the notes** to step through programming a phrase before you hear the finished loop. Change a hit with **Edit steps**, then **Try these moves** to enter it on a working practice copy. Turn the hints off and try from memory. Slow the loop down, scrub through it, adjust an encoder or choose **Use virtual settings**. **Add to chat** keeps a copy you can ask about. The [screen guide](docs/screens.md) includes a short listening exercise and explains what gets shared.

To watch the setup and performance in a single pass, try **“Show me with the hands. Pick a pluck, enter the tune into Endless, loop it on T3 and add Pattern drums to T4.”** You can slow down or [jump to any step](docs/screens.md#watch-the-whole-sequence) without changing your own Tape.

Try asking **“Show me Join, Replace and Fill in with the same beat.”** Follow one screen at a time or press **Play steps**. [Build your own comparison](docs/screens.md#walk-through-several-screens) with **Save step** and **Add to chat**.

In **Jam → Sample**, [animate a sound of your own](docs/screens.md#animate-a-sound-of-your-own). Hear a trim or reverse move using your recording, or send one reviewed hit to Astra and try the reply on your virtual key.

[**Record my moves**](docs/screens.md#replay-your-own-moves) captures up to three minutes on the virtual instrument. Save a replay in **My takes**, watch it from a different angle or ask about just the moments you choose. To record the instrument mix too, turn on **Include sound in Record my moves** in **Settings → Practice**.

After turning a virtual dial, click the instrument’s display and choose **Replay last turn**. [Add the move to your question](docs/screens.md#ask-about-the-move-you-just-made) or slow it down on the 3D model.

To train your ears, choose **Spring → Try these moves**. Compare the two sounds, adjust the orange dial and listen again with the example hidden. [Match a dial by ear](docs/screens.md#match-one-dial-by-ear) works on synthesis, sampler, effect, modulation and mixer examples.

For a patch that changes over time, select **Value → See what it moves**. Read the routing on T4 and follow the moving control on its own screen. To check a physical setup, pause the example and choose **Compare my screen**. Take a still or choose a photo, adjust the crop and slide between the two images. For a moving display, choose **Compare motion**. Line up a short recording with the animation, slow them down together and keep a private loop in this tab. Sharing specific pairs of frames with Astra is a separate action.

## Learn at your own pace

A session suggests **3 minutes to warm up, 4 to follow a phrase, 11 to make something, 2 to compare and keep it**. The clock is a guide. Resume an old idea, skip ahead or just jam. Every lesson is open.

| Project | What you make |
| --- | --- |
| Find the groove | A drum part with a deliberate gap, swing and a genre variation |
| Sample your world | A kit from one object and a playable pitched sound |
| Give it a bassline | A low part that locks into a kick or follows changing chords |
| Write a hook | A melody you can sing, an answer and an accompaniment |
| Build the drop | A breakdown, a bass entry and two different ways back in |
| Finish a track | A performed arrangement with a beginning, a turn and an ending |

There are 18 core sessions and 36 deeper lessons. **Make an independent piece** takes an idea from ear training through variation, arrangement, a 60–90 second take and reflection. Revisit it under a different constraint. See [how the lessons work](docs/teaching.md).

![Hand study showing suggested finger positions on the playable instrument](docs/images/hands.webp)

## Play and experiment

- **Instrument** — Rotate, zoom or switch to the top view. Toggle **Notes** instantly. If a lesson calls G♯ “A flat,” choose **Use flats** to see A♭ on the same key, in the practice lane and in the sequencer. The arrow beside **Hands** opens model, size, skin tone, opacity, labels and fingertip options. Study a move at quarter speed, step through a crossing and compare mistakes. Fingering is a suggestion.
- **[Environments](docs/environments.md)** — Choose the landscape icon to play in six 3D spaces, from a sunset flight to a koi garden. Drag the scene to see it from a different angle. **Void** brings back the plain background.
- **Studio** — Explore 11 synth engines, two drum engine types, seven effects, seven LFO types and six sequencers. Record to four virtual Tape tracks, mix, resample, export and compare takes.
- **[Sampler and line in](docs/hardware.md#play-a-loop-into-the-red-jack)**. Load an MP3, a take or audio from a YouTube tab in **Settings → Sampler**. Pick a loop and use the OP-1's own Mic button, encoders and keys to sample it or send it to Tape.
- **[World radio](docs/hardware.md#make-a-kit-from-the-radio)**. Pick a city or country in **Settings → Radio**. Press **Shift + Mic** on the instrument, turn blue to FM, then turn green to sweep or press it to seek. When you hear the station, hold a key to sample it.
- **Practice** — Work on timing, scales, chords, ear training and 12 groove templates. Find keys without a time limit, then keep playing through misses and silent bars. Watch the prompts fade.
- **Library** — Search hardware notes, play guided button combinations or try a creator workshop. A YouTube link or Takeout playlist CSV can become a personal practice prompt.
- **My takes** — Keep and name recordings, compare two takes without seeing their names, and export a backup with your progress. To [move editable arrangements](docs/hardware.md#move-an-editable-arrangement-to-another-computer), opt in to sketches and their full source audio when you export. Download favorites before changing browsers, computers or ports.

![Arrange a loop and rehearse a return in the studio](docs/images/shape.webp)

### Try it without hardware

[Record four tracks with the virtual OP-1](docs/hardware.md#try-a-four-track-recording-without-a-microphone). Tap **Shift** and a sound number, drag blue for the engine and green for the sound, then press the same number to keep it. In **Jam → Sample**, choose a simulated kitchen kit, glass note or 120 BPM pulse. In **Jam → Tape**, set a loop and use **Arm one loop** to finish recording exactly at its end.

## Connect the instrument or a teacher

[Hardware setup and first recording](docs/hardware.md) covers MIDI, USB audio, levels, latency, note mapping and backing parts. **MIDI and audio are separate.** Connect both if you want the teacher to hear the sound and see which keys you pressed.

To rehearse with real buttons, try [CTRL input](docs/hardware.md#use-the-op-1-to-drive-the-simulator). You can also send live virtual keys and sequencers to a MIDI output. Both routes are optional and reset on disconnect.

[Teacher setup](docs/teacher.md) covers GPT-6.3 Astra through a compatible Responses endpoint, ChatGPT sign-in for eligible text, image and note feedback, voice questions and tagged ElevenLabs speech. No keys ship with the project. Provider use can cost money.

## Scope and limits

This is a teaching simulator of the original mini-USB model. The 3D body, graphics and synthesis are independently built. Browser audio, effects, controls, sensors, storage and edit behavior can differ from the hardware. No firmware or factory recordings are bundled. Back up your physical Tape before editing.

WebGL 2 enables the skinned hands. A playable top view is available without it. Camera feedback uses selected timestamped stills and audio. For a tricky hand change, opt in to one closer look and replay that movement in slow motion beside the feedback. The app cannot verify finger identity or infer a physical tape state from MIDI. USB transfers, device timing and account eligibility depend on real equipment and providers. See [verification and known differences](docs/testing.md) before relying on a workflow.

### Bring your original sounds and screen drawings

Open **Settings → Practice → Original OP-1 sounds**. Choose your copy of the [original OS 246 update](https://teenage.engineering/downloads/op-1/original). The browser reads 169 synth presets and 24 kits locally. Leave **Include original display drawings** checked to use the lettering and moving parts on supported screens. You can turn those drawings off without changing your sounds. Try them in **Jam → Sound** or on a personal lesson under **Listen & edit → Practice sound**. The [sound guide](docs/hardware.md#try-the-preset-on-your-op-1) explains how to find a suggested sound on your hardware even if you skip the import.

### Optional Original OS lab

From any expanded screen demonstration, choose **Original OS lab**. This experimental integration with [op1emu](https://github.com/op1emu/op1emu) can drive the 3D panel from a local guest. It requires your own compatible NAND image and matching OTP. A regular OP-1 disk backup will not work. Use **Test engine** to try the processor without device files. Read [what stays local and what is lost on close](docs/original-os.md) first. All teaching features run without the extra download.

## Develop and contribute

```sh
npm run dev
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

Development uses [127.0.0.1:4318](http://127.0.0.1:4318/), which has separate browser storage. The service is designed for one person on the local computer. Keep it on loopback. Read [testing and contribution notes](docs/testing.md) before sharing logs, patches or fixtures.

[MIT](LICENSE) · [Credits and third-party licenses](THIRD_PARTY_NOTICES.md) · Independent project, unaffiliated with teenage engineering or the AI providers.
