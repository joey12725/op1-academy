# Play somewhere else

Choose the landscape icon on the virtual OP-1, or open **Settings → Practice → Instrument environment**. The same setting follows you into Astra’s demonstrations. Changing it preserves the sound, the take and your place in the demonstration. Select **Void** for a plain background.

| Sunset flight | Coffee shop | Lo-fi desk |
| --- | --- | --- |
| ![A tray facing the seat ahead with the window on the left](../public/places/thumbs/flight.webp) | ![A window table with a flat white and a croissant](../public/places/thumbs/cafe.webp) | ![A night desk with a CRT, cassette and reading lamp](../public/places/thumbs/desk.webp) |
| **Vinyl lounge** | **Snow cabin** | **Koi garden** |
| ![A spinning record and the receiver behind the sleeve](../public/places/thumbs/records.webp) | ![Cocoa and a lantern looking out over a snowy valley](../public/places/thumbs/cabin.webp) | ![A cedar platform looking out over a pond](../public/places/thumbs/garden.webp) |

Drag the space around the instrument to change your viewing angle. In a hands demonstration, you can also drag across the instrument while paused. **Reset view** and **Reset demonstration angle** return you to the starting angle. The camera stays within reach of the keys. In the airplane, it stops at the cabin wall.

Try a lower angle in Koi garden to find the footbridge. Tilt the camera toward the window on the plane to see the wing. Use reduced motion to hold the fish, snow and record still.

Every room is a local 3D model, lit and furnished around the playing surface. Props are scenery. Switching rooms adds no sounds or location requests. In browsers without WebGL, the playable overhead view uses a still rendered from the same model.

## Working on the models

The [model files](../public/places) ship with Academy. Only the selected model loads. Each contains geometry, printed artwork and light baked into the mesh. The player adds view-dependent reflections, moving objects and the instrument itself. See [model sources and build instructions](../scripts/rooms) and [material credits](../THIRD_PARTY_NOTICES.md#environment-models).
