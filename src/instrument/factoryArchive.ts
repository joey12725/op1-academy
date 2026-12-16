import { sheets, panelLibrary } from './panelVectors'
import init from 'sql.js/dist/sql-asm.js'
import { decompress } from 'lzma1'
import { factoryPatch, type FactorySound } from './factoryPatch'

// The only accepted file is the public, original OS 246 update. Verify
// before any archive or database work. Read the sound catalogue, its
// 23 recordings and optional display layers. No boot code is loaded or run.
const drawingNames = new Set(sheets.map((k) => 'content/display/' + k + '.svg'))
const digest = 'c5315218f825f143b415ca554516541898abee843d3a236df0b54c04e1fb13a9'
export const packageBytes = 13039128
const archiveBytes = 26368000
const wrong = 'Choose the original OP-1 OS 246 update (op1_246.op1) from teenage engineering.'
export async function verifyPackage(raw: Uint8Array<ArrayBuffer>) {
  if (raw.length !== packageBytes) throw Error(wrong)
  const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', raw))
  if (Array.from(sha, (b) => b.toString(16).padStart(2, '0')).join('') !== digest) throw Error(wrong)
}
const catalog = 'content/op1_factory.db'
export function soundEntries(tar: Uint8Array, withDrawings = false) {
  const files = new Map<string, Uint8Array>()
  const utf8 = new TextDecoder()
  for (let i = 0; i + 512 <= tar.length && tar[i];) {
    const field = (at: number, n: number) =>
      utf8
        .decode(tar.subarray(i + at, i + at + n))
        .split('\0')[0]
        .trim()
    const path = field(0, 100)
    const length = field(124, 12)
    if (!/^[0-7]+$/.test(length)) throw Error('Unexpected archive.')
    const size = parseInt(length, 8)
    const at = i + 512
    if (at + size > tar.length) throw Error('Incomplete archive.')
    if (
      (tar[i + 156] === 48 || tar[i + 156] === 0) &&
      ((withDrawings && drawingNames.has(path)) ||
        path === catalog ||
        /^content\/audio\/factory_(?:drum|synth)\/[a-z0-9 -]{1,13}\.raw$/.test(path))
    ) {
      files.set(path, tar.subarray(at, at + size))
    }
    i = at + Math.ceil(size / 512) * 512
  }
  return files
}
export async function soundLibrary(raw: Uint8Array<ArrayBuffer>): Promise<FactorySound[]> {
  return (await importUpdate(raw, false)).items
}
export async function importUpdate(raw: Uint8Array<ArrayBuffer>, withDrawings: boolean) {
  await verifyPackage(raw)
  const files = soundEntries(decompress(raw.subarray(4), { maxOutputLength: archiveBytes }), withDrawings)
  const index = files.get(catalog)
  if (!index || files.size !== 24 + (withDrawings ? drawingNames.size : 0))
    throw Error('Missing sound library.')
  const SQL = await init()
  const database = new SQL.Database(index)
  try {
    const [rows] = database.exec('SELECT patch FROM synth_presets UNION ALL SELECT patch FROM drum_presets')
    if (rows?.values.length !== 193) throw Error('Incomplete preset list.')
    const items = rows.values.map(([patch]) => factoryPatch(JSON.parse(String(patch)), files))
    return { items, panels: withDrawings ? panelLibrary(files) : {} }
  } finally {
    database.close()
  }
}
