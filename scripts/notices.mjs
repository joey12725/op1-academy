import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
const texts = await Promise.all(['LICENSE', 'THIRD_PARTY_NOTICES.md'].map((path) => readFile(path, 'utf8')))
for (const [path, spec] of Object.entries(lock.packages)) {
  if (!path || spec.dev) continue
  const list = await readdir(path).catch((error) => {
    if (spec.optional && error.code === 'ENOENT') return []
    throw error
  })
  if (!list.length && spec.optional) continue
  const licenses = list
    .filter((name) => /^(?:license|licence|notice|copying)(?:[.-].+)?$/i.test(name))
    .sort()
  if (!licenses.length) throw new Error('No license found for ' + path)
  const name = path.split('node_modules/').at(-1)
  texts.push(name + ' ' + spec.version + ' (' + spec.license + ')')
  for (const file of licenses) texts.push(await readFile(join(path, file), 'utf8'))
}
await writeFile(join('dist', 'third-party.txt'), texts.map((t) => t.trim()).join('\n\n') + '\n')
