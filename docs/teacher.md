# Teach with sound

The lessons, instruments, games, timing feedback and recording tools run locally. Choose a provider only when you want a conversation. The teacher speaks between takes. You can ask for another example, slow it down and try it on the instrument.

## Choose a connection

| Setting | What it can do |
| --- | --- |
| No account | All non-chat teaching tools, including guided demos, ear training, timing feedback and local playback |
| OpenAI-compatible API | Text and MIDI context. With a capable model and endpoint, raw music audio and optional camera stills. Dictation uses a separate endpoint. |
| Sign in with ChatGPT | Eligible text coaching, still-image screen comparisons, exercises and note-event feedback through a ChatGPT plan or credits. Music input, video and dictation are disabled on this route. |
| ElevenLabs | Optional speech output for teacher responses. Separate credentials and billing. |

In **Settings → OpenAI-compatible API**, enter the versioned base URL from your provider, such as `https://api.openai.com/v1`, and its API key. Pick the model exposed by that provider. Academy defaults to `gpt-6.3-astra`. Use a provider you trust with the material you choose to send. The local server allows HTTPS endpoints and local HTTP development endpoints.

The service expects the [Responses API](https://developers.openai.com/api/docs/guides/audio-understanding) at `POST /responses`. A service that only implements Chat Completions will need a compatible adapter. Enable native music listening only if the provider accepts `input_audio` with WAV data URLs. For pictures it must also accept `input_image`. Availability can differ even when two endpoints advertise the same model.

For **Sign in with ChatGPT**, choose **Continue with ChatGPT**. The flow opens OpenAI's own authorization page, uses a loopback return address and checks the account before saving it. Complete the flow in the same browser. No ChatGPT password belongs in Academy. Eligibility and model access depend on your account and the [sign-in preview limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations). You can switch back to the API, renew access or sign out from Settings.

## Create a lesson

In chat, type a lesson request, paste a YouTube link or use **Create lesson**. [Personal lessons](personal-lessons.md) covers song search, the local alternative, excerpt review, revisions and resuming practice. The app opens a workshop before sending anything to the lesson writer. **Find arrangements** sends the search to public catalogs. The YouTube player and title lookup contact YouTube.

Astra can build a study from text, a selected passage of notes, or a reviewed excerpt. Audio and frame support depend on your connection. When you request focus ideas and then create the lesson, each request sends the selected evidence separately. The saved lesson contains the playable part, annotated setup, exercises and source details. Keeping reference audio after a reload is optional. You can also save up to three selected stills with that excerpt and remove them separately. Earlier versions and finished takes remain available.

For a [close look in a personal lesson](personal-lessons.md#watch-a-quick-movement), use an audio-capable Responses endpoint with [function calling](https://developers.openai.com/api/docs/guides/function-calling). The optional `view_movement` tool accepts only a time in seconds relative to your excerpt. The browser supplies the pictures. The tool cannot change the crop, read another file or start recording. Each of at most two further requests repeats the approved evidence and can include up to 18 new stills. The local service checks the request, time bounds and order before forwarding. A one-use receipt expires after two minutes. If your provider rejects the tool, leave the option off and select stills yourself.

## Ask a musical question

When you play over **Song tracks** in a personal lesson, leave **Record the backing too** off. You can hear your own timing clearly that way. To ask how it fits the other instruments, open **Ask Astra to listen**. Choose **Hear with band** inside the review to preview a local mix. Select the passage to share and use **Send mix to Astra**. For feedback on just your playing, choose **Hear just me**, then **Send audio to Astra**. The dry take stays in your browser.

Try *“I like the first four bars. Where could I take something out so the next section hits harder?”* The coach can offer a playable phrase, practice round, tempo change, instrument walkthrough or a beat change you can audition. You choose whether to run it.

- **Recent keys** includes selected pitches and approximate timing from your input. MIDI carries no recorded sound.
- **Record an OP-1 sample** lets you select an instrument input, microphone or the virtual OP-1. Use the plus button to import an audio file or open a saved take. Listen locally, choose an excerpt and press Send when ready.
- **[Animate this sample](screens.md#animate-a-sound-of-your-own)** keeps sound local until you choose **Review audio for Astra** and send the preview. Pick one rendered key or the entire sample. The reply can demonstrate a different trim on your local copy.
- **[Record my moves](screens.md#replay-your-own-moves)** replays the virtual controls locally. A review sends one to six selected OLED stills, their timestamps and control captions, and a question. The other frames and any sound stay local. **Save replay** keeps a copy in **My takes → Hand replays** on this browser.
- **Compare my screen** is in the [screen viewer](screens.md#compare-a-real-display). You can use a photo without recording audio. Only **Send both screens** requests a model comparison of the displayed crop and example. **Compare motion** can keep a short private loop in the current tab. Mark and review up to six pairs of still images, then use its separate Send button to share only those pairs, example settings, times and a question. These comparisons need image input on the selected provider.
- **Record a camera clip** lets you see the framing before recording. Use **Check my hands** for a guided pass with a count-in. Point the camera at the keys and keep other people and identifying details out of frame.
- **Compare two takes** in My takes, listen blind and choose a version. Select **Ask Astra to compare**, adjust the start of each excerpt and review the combined audio before sending. The comparison request omits the take names, your choice and prior messages. Include any detail you want to discuss in the question.

Audio reviews send a mono 24 kHz WAV of up to two minutes. The original stays local. A comparison includes one second of silence between the two excerpts. Camera review sends the selected time-stamped JPEGs with the sound, up to ten frames. Slow down the local video and use **Focus on this movement** for a short burst around a finger change. Uncheck frames to share only the audio and note context. The video stays in the browser. A hand can obscure a key, so treat posture suggestions as tentative.

### Watch Astra play the instrument

Ask **“Let me watch you do it on the OP-1”** after a playable example. For a longer demonstration, describe the setup and the layers you want to hear. [Watch the whole sequence](screens.md#watch-the-whole-sequence) plays from a validated list of up to 48 actions or musical passages. A passage can cover up to 32 beats, with up to 512 beats and 1,024 notes across the score. The browser draws and plays the example locally. No generated code runs. A follow-up can refer to the previous example in this conversation.

### Show a setting in chat

Open the **monitor** beside the composer to see a loop, change a setting and add that example to the conversation. Astra can also answer with a screen demonstration. The browser draws these from a limited set of named screens, controls and notes. **Show on instrument** adds a synchronized view of the keys, knobs and hands. [Try the Finger exercise](screens.md) to hear how Join, Replace and Fill in differ.

**Try these moves** opens an isolated rehearsal for a Finger, Pattern or Endless example. The app checks the controls locally. Your attempts stay out of chat, and closing the exercise discards the practice copy. **Edit steps** can change the example itself. Press **Add to chat** to include that version.

### Trade two bars

Use **Trade two bars** beside a take or with recent keys. Pick the starting bar. For an import, confirm the pulse and first beat, using tap tempo while you listen if needed. The app uses a four-beat bar and the tempo you choose. Key events retain their timing after the saved input offset is subtracted. The app builds a few one-change answers from those events, and Astra can pick one. When only audio is available, an answer is an interpretation of the sound. Recordings may contain backing.

Use **Try a local variation** to keep the exchange on this computer. **Send my keys** shares symbolic notes. Audio-capable endpoints can also receive the selected audio when you choose to send it. ChatGPT sign-in supports keys only. Follow-up questions include recent playable examples so you can ask about a particular note without attaching a take again.

The first take is saved locally before recording your reply. Listen to the opening and the variation, then play the last two bars. The teacher stays quiet and your answer stays here until you explicitly share it. Browser sound is the default. For MIDI playback, check the output channel, turn the OP-1 sequencer off and stop Tape. The two devices have independent clocks, so expect a little variation at the start of a take.

### Ask for a closer look

With the full set of overview frames selected, check **Let Astra take a closer look at one movement**. This allows the model to choose one instant anywhere inside the approved excerpt. The browser seeks the local recording, samples up to 18 more stills over at most two seconds and sends them with the same audio and context. This can use a second billable model request. The first request may be enough if the camera cannot see your hands.

Change a frame or trim the clip to turn this permission off. For more control, leave it off and choose the frames yourself. After a closer look, click **Replay the movement** in chat to check the original sequence at half or quarter speed before saving or discarding the take. Saving a take preserves audio and keys only. Camera replay ends when the preview is cleared.

The Academy implements this two-step interaction through the Responses API, so a provider can support it with audio, images and JSON replies. The provider does not need to host the video or offer a video-reading tool. Neither stills nor a camera clock can reliably measure key timing.

## Dictation and spoken replies

Select a **Spoken questions** microphone in Connect OP-1. Enable dictation for the API connection. When you stop dictating, the speech recording goes to `POST /audio/transcriptions`. The default transcription model is `gpt-4o-transcribe`. Optional cleanup sends the transcript through the Responses endpoint. `gpt-6-luna-fast-low` is a custom profile name that can be replaced or disabled. If cleanup fails, the original transcript is kept. Edit it before sending your question. Music takes bypass speech recognition.

For spoken replies, add an ElevenLabs key in Settings. Brian is the default male voice. You can change the voice ID. Academy requests `eleven_v4_turbo` with a [tone tag](https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-do-audio-tags-work-with-eleven-v3-and-v4) such as `[gently]` or `[encouraging]`. Automatic speech is optional. The reply text and direction go to ElevenLabs, so details repeated in a reply may reach that service. No live voice connection is required.

## Where information goes

- Browser storage holds local progress, preferences, patches, takes, marks, conversations and working material. A video replay is temporary. Saving the take retains the audio and events. Export a backup before clearing site data. Choosing editable arrangements adds full audio layers, including sound outside the selected loop, to that private ZIP. This never sends them to a teacher.
- The Node service keeps provider keys in `~/.config/op1-academy/providers.json` and account grants in `registrations.json` in the same directory. On Windows, `~` means the current user's home. Files are unencrypted, written with owner-only permissions where supported. The forms show whether a key exists without returning its value. Use Settings to clear keys and sign out. Check remote revocation in your provider account.
- A regular teacher request can include your question, eight recent messages, up to three recent screen examples with numeric settings and notes or drawn strokes, current lesson or Jam state, timing, next goal, relevant keeper notes, selected take metadata and matching reference material. Audio and frames require an explicit send. Requests ask the Responses API to disable storage. Your provider sets its own access, retention, quota and billing policies. If you route through a proxy, check its logging policy too. Some proxies retain failed requests with their audio and images.
- The library contacts YouTube when you load a player or open a link. Local guide downloads go directly to teenage engineering. No analytics or hosted Academy account is required.
- [World radio](hardware.md#make-a-kit-from-the-radio) is optional. Place searches go to Open-Meteo, area and station requests go to Radio Browser, and the local service connects to the selected broadcaster. Radio Browser counts sustained plays. Radio needs no microphone or GPS. In **Settings → Sampler**, a line-in loop can come from a local file, saved take or shared tab. A pasted YouTube link opens the video in your browser. Audio reaches the sampler only after you choose the playing tab and share sound. Loops stay local and are separate from attachments to Astra.
- The service binds to `127.0.0.1` and checks Host and web origins. It trusts local programs and users with access to the port. Run on a trusted computer. Do not expose the port through a public tunnel, shared proxy or remote development service. Avoid sharing configuration files, backups, traces or logs containing personal music.

To isolate an installation, set `OP1_ACADEMY_HOME` for the service and `OP1_ACADEMY_GUIDE` for the reference cache. Changing `PORT` also changes the browser's storage origin. Keep secrets outside the source tree and rotate a key if it was ever shared.
