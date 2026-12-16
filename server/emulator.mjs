import { createHash, randomUUID } from 'node:crypto'
import { readFile, stat, writeFile, mkdir, rename, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve, join } from 'node:path'
import { promisify } from 'node:util'
import { brotliDecompress } from 'node:zlib'
import { PublicError } from './local.mjs'

// Only the upstream CPU emulator's published browser build is fetched.
// No API exists for receiving, extracting or storing OP-1 device files.
export const release = '97cb9daeec72'
const base = 'https://op1emu.github.io/op1emu/op1emu-web.' + release
const simulator =
  'https://raw.githubusercontent.com/op1emu/bfin_sim/08e915326ae7efbccd889a11021e6e216e80eca7/bf526-0.2.h'
const folder = resolve(
  process.env.OP1_ACADEMY_EMULATOR || join(homedir(), '.cache', 'op1-academy', 'emulator'),
  release,
)
const wasm = 'application/wasm'
const unpack = promisify(brotliDecompress)
const digest = (data) => createHash('sha256').update(data).digest('hex')
const files = new Map([
  [
    'op1emu-web.mjs',
    {
      url: base + '.mjs',
      type: 'text/javascript; charset=utf-8',
      size: 153981,
      hash: '866c5c0e4fd81bbd0fe956639c12029ca62d9d2f012e65a37ad7ad556bdd5e7f',
    },
  ],
  [
    'op1emu-web.wasm',
    {
      url: base + '.wasm.br',
      type: wasm,
      size: 45586655,
      hash: '70c4c8dcb653858916e0d7c9a4b09de107692447130b7243d29bc23538d3c3c4',
      unpack: async (data) => {
        if (digest(data) !== '44090a2aaf8718156e18d764d393736a8db39b2bb953e9d4750aed871a5e0918')
          throw Error('Unexpected binary')
        return unpack(data)
      },
    },
  ],
  [
    'op1emu-web.deferred.wasm',
    {
      url: base + '.deferred.wasm',
      type: wasm,
      size: 29078128,
      hash: '3116c8de2534f87dcf5c84f87f1145c945cb975dcf983444e436e4f9e1c9e068',
    },
  ],
  [
    'bootrom.bin',
    {
      url: simulator,
      type: 'application/octet-stream',
      size: 32768,
      hash: '9fe4f939d4bf098fbfbc774e67241bd3ddfd6a410005cf40927e99cc710f871d',
      unpack: (data) =>
        Buffer.from((data.toString('utf8').match(/0x[\da-f]{2}\b/gi) ?? []).map((s) => parseInt(s, 16))),
    },
  ],
])
export async function emulatorAsset(name) {
  const entry = files.get(name)
  if (!entry) throw new PublicError(404, 'Unknown emulator resource.')
  const path = join(folder, name)
  try {
    if ((await stat(path)).size !== entry.size) throw Error('Size mismatch')
    const bytes = await readFile(path)
    if (digest(bytes) !== entry.hash) throw Error('Integrity mismatch')
    return { bytes, type: entry.type }
  } catch {
    throw new PublicError(404, 'Install or repair the optional OP-1 engine first.')
  }
}
export async function emulatorStatus() {
  for (const [name, entry] of files) {
    const info = await stat(join(folder, name)).catch(() => null)
    if (!info || info.size !== entry.size || !info.isFile()) return { release, ready: false }
  }
  return { release, ready: true }
}
let installing
async function install() {
  await mkdir(folder, { recursive: true, mode: 0o700 })
  for (const [name, entry] of files) {
    if (await emulatorAsset(name).catch(() => null)) continue
    const path = join(folder, name)
    const tmp = path + '.' + randomUUID()
    try {
      const response = await fetch(entry.url, { redirect: 'error', signal: AbortSignal.timeout(150000) })
      if (!response.ok || !response.body) throw Error('Download failed')
      const chunks = []
      let size = 0
      for await (const chunk of response.body) {
        size += chunk.byteLength
        if (size > Math.max(250000, entry.size)) throw Error('Unexpected size')
        chunks.push(chunk)
      }
      const raw = Buffer.concat(chunks)
      const data = entry.unpack ? await entry.unpack(raw) : raw
      if (data.byteLength !== entry.size || digest(data) !== entry.hash) throw Error('Checksum mismatch')
      await writeFile(tmp, data, { flag: 'wx', mode: 0o600 })
      await rename(tmp, path)
    } catch {
      throw new PublicError(
        502,
        'Could not fetch and verify ' +
          name +
          '. Check your connection and the pinned op1emu build. The Academy simulator is still available.',
      )
    } finally {
      await rm(tmp, { force: true })
    }
  }
  return emulatorStatus()
}
export function installEmulator() {
  return (installing ??= install().finally(() => {
    installing = undefined
  }))
}
