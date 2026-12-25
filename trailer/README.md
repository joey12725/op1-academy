# The trailer

A film of just over two minutes about learning the OP-1, made entirely with OP1 Academy. The picture is the app's own 3D instrument, hands, rooms and OLED screens, drawn frame by frame. The music is played by the app's own synth engines, effects and master bus.

- `song.ts` turns a MIDI file into the score. The film is cut to a cover of **Blinding Lights** by The Weeknd, from a MIDI arrangement by Carlo Prato (cprato.com). The file is not in this repository. The hands read the same score, so the keys that go down are the notes you hear.
- `film.ts` is the shot list. Every cut is a bar or a beat of the song.
- `stage.ts` poses the instrument and draws titles. `camera.ts` replaces the app's camera while filming.
- `hands.ts` refines the app's hand poses for close-ups. `check-hands.mjs` measures every frame for hands, fingers or skin that cut through each other.
- `capture-ui.mjs` films the real course, lesson, chat and camera pages. Astra's replies in the film are **scripted** in that file, and the OP-1 it plays over MIDI is a stand-in. It contacts no account or AI provider. The song search is real and goes to the public catalogs the app uses, so its results can change.
- `plates.mjs` films the hands without titles. That is the camera feed for the camera clip.

Nothing under `src/` is changed. `vite.config.ts` applies a few small patches to the instrument model and hands in the film server only, and stops with an error if they have changed too much for them to apply.

## Make it again

You need ffmpeg and the project's development dependencies. Save the arrangement as `trailer/.work/song.mid`, with tracks named Lead, Voice, Bass and Drums. The sections in `song.ts` name the bars they use. Set `CHROMIUM_PATH` to use a specific browser. In one terminal, start the film server. In another, build and start the app so its pages can be captured.

```sh
npx vite --config trailer/vite.config.ts
```

```sh
npm run practice
```

Then, in a third:

```sh
node trailer/build-song.mjs
node trailer/plates.mjs
node trailer/capture-ui.mjs
node trailer/check-hands.mjs
node trailer/stills.mjs
node trailer/render.mjs
node trailer/join.mjs
```

`stills.mjs` makes a contact sheet to check before the long render. `capture-ui.mjs play` films one job, by name. Give `stills.mjs` times in seconds to look at particular moments. `render.mjs 16 20` redoes only that range. Restart the film server after editing a file. Everything generated goes in `trailer/.work`, which is ignored by Git.
