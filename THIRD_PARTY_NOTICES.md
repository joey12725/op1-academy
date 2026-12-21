# Credits and third-party materials

OP1 Academy is an independent educational project. The [MIT license](LICENSE) applies to the original software, lesson text, teaching examples, illustrations and scripts here. These exceptions and acknowledgments apply to the rest.

## Hand meshes

The two GLB files in [public/hands](public/hands) use the adult female and male meshes in [Blender Studio Human Base Meshes](https://www.blender.org/download/demo-files/#assets), [bundle 1.4.1](https://mirror.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). They include only a hand and part of the forearm. Academy adds a skeleton, joint landmarks, skin weights, vertex shading data and a procedural pose solver. The bundled GLBs are also released under CC0. See [the preparation script](scripts/prepare-hands.py).

## Environment models

The six [environment models](public/places) were built for Academy with [these scripts](scripts/rooms). They use two CC0 diffuse maps from Poly Haven, [Walnut Veneer by Jenelle van Heerden](https://polyhaven.com/a/walnut_veneer) and [Wood Table by Dimitrios Savva](https://polyhaven.com/a/wood_table). The printed props use DM Sans and IBM Plex Mono from the packages listed below.

## Names, hardware and sign-in

OP-1 is a product of teenage engineering. Product and service names and trademarks belong to their respective owners. This project is unaffiliated with teenage engineering, OpenAI, ElevenLabs and the featured educators. Its model, sounds, graphics and control logic are independent interpretations. It contains no OP-1 firmware, factory samples, extracted screen assets or emulated ROM.

[The ChatGPT logo](public/chatgpt-logo-white.svg) is [OpenAI's sign-in asset](https://developers.openai.com/assets/siwc/sign-in-buttons/chatgpt-logo-white.svg). It is used solely for the sign-in control and is excluded from the MIT grant. Follow [OpenAI's sign-in UI guidance](https://developers.openai.com/siwc/token-sharing-open-source/ui) and [brand guidelines](https://openai.com/brand/) when redistributing or modifying that control.

## Lessons and reference materials

The [original OP-1 guide](https://teenage.engineering/guides/op-1/original) and related downloads remain with teenage engineering. Academy links to the originals. The optional guide command downloads personal reference copies from the publisher to the user's own cache. Those copies are outside the repository.

Linked videos, creator transcripts and publications belong to their authors. The optional player is a YouTube embed. No video, audio, book or transcript from those sources is distributed in Academy. Lessons and exercises have been written for this project. See [teaching references](docs/teaching.md).

The experimental AIFF interchange code uses technical format information from [teoperator](https://github.com/schollz/teoperator/tree/master/src/op1) and [op1-drumkit-reader](https://github.com/brentvatne/op1-drumkit-reader), checked against published examples. No external kit is bundled.

The [OP-1 sample format notes in op-free](https://github.com/mutlisensor/op-free/blob/3f0cc557e2830b59571780fc94afc1150a065ead/research/samples.md) describe the shared file layout as interpreted on OP-Z. Academy uses that reference for fine sample positions and knob scaling. The original OP-1 can interpret settings differently.

The optional score search retrieves community arrangements from [BitMidi](https://bitmidi.com/) and [Online Sequencer](https://onlinesequencer.net/). Results link to their respective sources. Their catalogs and third-party compositions are excluded from this distribution. The software license applies only to the project’s own work. Check the permissions for each piece before sharing material derived from it.

## Optional World radio

Station listings come from [Radio Browser](https://www.radio-browser.info/). Place search uses [Open-Meteo](https://open-meteo.com/en/docs/geocoding-api) and location data from [GeoNames](https://www.geonames.org/). Academy groups and labels the results for a simulated dial. Broadcasters supply the live sound. No station recordings or catalogs are included in this distribution. Check permissions before sharing your samples.

## Personal sound and display library

The optional original OP-1 sound import uses the owner's local copy of the [OS 246 update](https://teenage.engineering/downloads/op-1/original). The update, database, recordings and screen artwork belong to their respective rights holders. They are excluded from this distribution and its MIT license. The importer stores settings, recording data and optionally the geometry of selected display drawings in the user's browser for personal use. Load material you have permission to use.

## Packages and fonts

The build creates `dist/third-party.txt` with the licenses of installed runtime dependencies, including React, Three.js, Lucide, Zustand and the DM Sans and IBM Plex Mono fonts. The fonts are self-hosted through Fontsource under the SIL Open Font License 1.1. The software versions are recorded in [package-lock.json](package-lock.json). Keep the generated notice with redistributions of the built app.
## Optional processor emulator

The [op1emu](https://github.com/op1emu/op1emu) contributors publish a browser engine separately. The audio worklet, portions of the local worker, pin assignments and integration in [public/op1](public/op1) adapt [their MIT-licensed web implementation](https://github.com/op1emu/op1emu/tree/264957068266078e5da1d6d298a6e900375aab47/web), copyright (c) 2026 op1emu. See the included [license](public/op1/OP1EMU-LICENSE.txt). The optional installer fetches the upstream [browser build](https://op1emu.github.io/op1emu/) and the same [Blackfin simulator boot data](https://github.com/op1emu/bfin_sim/blob/08e915326ae7efbccd889a11021e6e216e80eca7/bf526-0.2.h) that the upstream browser emulator uses. Those downloads have their own terms and are kept in a local cache outside this distribution. The installer does not download OP-1 firmware or device snapshots.

[Google sign-in icon](public/google-sign-in.svg) from [Google Identity's approved button assets](https://developers.google.com/identity/branding-guidelines). Google retains its trademark rights.
