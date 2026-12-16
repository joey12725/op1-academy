# Original OS lab

The standard screen examples are small interactive reconstructions. This optional lab lets the same 3D instrument display the output of a temporary guest running through [op1emu](https://github.com/op1emu/op1emu). It is useful for comparing a demonstrated move with the behavior of a particular OS or patch. If your OP-1 is in front of you, [Compare my screen](screens.md) works directly with a photo.

## Check this computer

1. In the chat bar, open the monitor and choose a screen. For a screen already in a reply, expand it.
2. Select **Original OS lab**. Use a recent desktop Chromium browser. The upstream [browser engine](https://github.com/op1emu/op1emu/blob/264957068266078e5da1d6d298a6e900375aab47/web/README.md) targets Chrome and Edge 133 or later.
3. Choose **Install engine**. Alternatively, run `npm run emulator` in the project. The server downloads about 32 MB from GitHub, checks the pinned SHA-256 digests and stores about 75 MB in `~/.cache/op1-academy/emulator`. It verifies each asset on read. To uninstall, close the lab and remove that cache directory.
4. Choose **Test engine**. The test reads synthetic data and executes a small Blackfin program, including code that needs the deferred compiler. It never asks for device files. Success checks browser compatibility. It cannot test firmware or audio from an OP-1.

## If you already have a compatible pair

The optional session requires a **528 MiB raw NAND image with spare bytes** and **8 KiB matching OTP** from your own original OP-1. Use only files you have permission to use. Keep both private. They may contain personal recordings, presets and device-specific data. A firmware release, Tape backup, Album file or ordinary USB disk copy cannot substitute for them. The project neither supplies these files nor provides a way to extract them.

1. Select both files and choose **Start temporary session**. The selectors check size only. Allow time for boot. For the startup menu, enable **Hold COM at power-on** and use **Release COM** after the menu appears.
2. Play with the mouse, multitouch, computer keyboard or an already connected MIDI input. **Hold Shift** latches the modifier for a one-pointer chord. Turn dials by dragging up or down, scrolling or pressing the bracket keys for the last selected dial. Click a dial to press it. The volume knob and **Level** share one value. **Tilt** supplies a simulated accelerometer angle.
3. Follow the example at the side. The guest starts with its own patches and settings. The example cannot press keys, change settings or send MIDI into the guest.
4. **Stop & clear**, closing the lab or leaving the page discards every change, including any recordings made inside the guest. To check a screen, **Freeze screen & stop** keeps one visible frame in memory beside the example for local comparison. **Record screen loop** captures up to eight silent seconds of the display. **Review loop & stop** closes the guest and opens [motion comparison](screens.md#compare-motion). **Discard loop** leaves the emulator running. A separate Send button can share reviewed pairs of stills with Astra. Check for personal information visible in each pair.

## Boundaries

The app passes immutable browser File objects to a dedicated worker. The worker holds a bounded read cache and the emulator uses a temporary write overlay. There is no save command. The worker can load only fixed local runtime resources and cannot connect to teacher endpoints. No guest files are sent to the local server, an API, chat history, backups or persistent browser storage. The large engine assets live outside the source tree. The installer includes no Teenage Engineering firmware.

This is an experimental emulator. Host CPU speed, OS, audio scheduling and browser support affect boot time and timing. The guest uses its own stereo output and a nominal 100 ms playback buffer. The lab has no external audio input, hardware radio reception, guest USB transfer or physical sensor pass-through. Academy maps MIDI input to virtual keys and controller gestures. It does not emulate a physical USB host or read the state of a connected OP-1. Use the Academy studio for ordinary recording, sharing takes and practicing against a clock.

The browser tests exercise the processor, read-only mount, compiler, stereo worklet setup, control routing and a synthetic frame. Booting a private snapshot and matching the guest to real equipment require separate hands-on tests. See [credits](../THIRD_PARTY_NOTICES.md).
