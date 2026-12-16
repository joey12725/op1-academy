import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { Parser } from 'htmlparser2'
import { guideFolder } from '../server/local.mjs'
const chapters = JSON.parse(await readFile(new URL('../src/course/manual.json', import.meta.url), 'utf8'))
const site = 'https://teenage.engineering'
const base = site + '/guides/op-1/original/'
const attachments = {
  'original.pdf': site + '/_img/54b7f9bf8681400300255cab_original.pdf',
  'quick-guide.pdf': 'https://assets.teenage.engineering/_img/6001817854fd930004c9a0cc_original.pdf',
  'release.html': site + '/downloads/op-1/original',
}
function extract(page) {
  const parts = []
  let hidden = 0
  const omit = new Set(['script', 'style', 'svg', 'head', 'noscript', 'template'])
  new Parser({
    onopentag(name) {
      if (omit.has(name)) hidden++
    },
    onclosetag(name) {
      if (omit.has(name)) hidden--
    },
    ontext(str) {
      const text = str.replace(/\s+/g, ' ').trim()
      if (!hidden && text && text.length < 2500) parts.push(text)
    },
  }).end(page)
  const first = parts.indexOf('menu')
  const last = parts.findIndex(
    (p, i) =>
      i > first + 10 && ['previous chapter', 'newsletter', 'next chapter'].includes(p.toLowerCase()),
  )
  return parts.slice(first >= 0 ? first + 1 : 0, last > 0 ? last : undefined).join('\n')
}
await mkdir(guideFolder, { recursive: true })
const force = process.argv.includes('--refresh')
async function load(filename, url) {
  const file = join(guideFolder, filename)
  if (!force) {
    const existing = await readFile(file).catch(() => null)
    if (existing?.length) return existing
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(25000) })
  if (!res.ok) throw Error('HTTP ' + res.status)
  const data = Buffer.from(await res.arrayBuffer())
  if (filename.endsWith('.pdf') && data.subarray(0, 4).toString() !== '%PDF') throw Error('Expected a PDF.')
  if (data.length < 100) throw Error('No guide content.')
  await writeFile(file, data)
  return data
}
const items = [...chapters.map(({ slug }) => [slug + '.html', base + slug]), ...Object.entries(attachments)]
let count = 0
async function worker() {
  for (let item; (item = items.shift());) {
    const [file, url] = item
    try {
      const data = await load(file, url)
      if (file.endsWith('.html') && file !== 'release.html') {
        const text = extract(data.toString())
        if (text.length < 100) throw Error('Could not find the chapter.')
        await writeFile(join(guideFolder, file.slice(0, -5) + '.txt'), text + '\n')
        count++
      }
    } catch (e) {
      console.error(file, e.message)
      process.exitCode = 1
    }
  }
}
await Promise.all([worker(), worker(), worker()])
console.log('Original OP-1 guide · ' + count + ' chapters · ' + guideFolder)
