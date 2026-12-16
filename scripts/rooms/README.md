# Making the rooms

The app loads the finished GLB models from [public/places](../../public/places). The tools in this folder are only for changing those models.

From the checkout root with the npm dependencies installed, create a Python environment outside the shipped assets.

```sh
uv venv --python 3.13 .cache/rooms-env
uv pip install --python .cache/rooms-env -r scripts/rooms/requirements.txt
OPENBLAS_NUM_THREADS=1 .cache/rooms-env/bin/python scripts/rooms/build.py all --quality 1.5
```

Substitute `flight`, `desk`, `cafe`, `garden`, `records` or `cabin` for `all` to work on one. Use `--quality .25` for faster previews. On the first run the baker fetches the two [credited wood textures](../../THIRD_PARTY_NOTICES.md#environment-models) from Poly Haven as needed and checks their SHA-256 digests. Set `ROOM_CACHE` to change the cache directory or point it at local `wood_table.jpg` and `walnut_veneer.jpg` files.

Each scene module builds its meshes in units of one white key. The playing surface is at Y zero. Negative Z points away from the player. The baker traces visibility with Embree against the room and a temporary OP-1 shadow caster. It exports one draw per material and independent moving part. The runtime adds the table-height offset, animates those parts and lights the playable OP-1. Keep room-specific materials and object names in sync with [room.ts](../../src/instrument/room.ts).

To recapture both sets of WebP previews, run `npm run dev` and, in a second terminal, run `node scripts/rooms/previews.mjs` with the same `PORT`. The script uses its own temporary Chromium profile. Set `CHROMIUM_PATH` when using an external browser executable.

Run `npm test -- tests/rooms.test.ts` to check the shipped meshes. The [browser tests](../../e2e/places.spec.ts) check the built server, actual WebGL loading, camera hit testing, persistence and the appearance settings.
