import { readFile, lstat } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { guideFolder } from './local.mjs'

export const chapters = JSON.parse(
  readFileSync(new URL('../src/course/manual.json', import.meta.url), 'utf8'),
)
const bySlug = new Map(chapters.map((c) => [c.slug, c]))
const memo = new Map()

// Only files from the guide manifest can be read. Ignore missing, linked or
// oversized cache entries. The built-in teaching notes also work offline.
export async function cachedChapter(slug, folder = guideFolder) {
  if (!bySlug.has(slug)) return
  try {
    const path = join(folder, slug + '.txt')
    const st = await lstat(path)
    if (!st.isFile() || st.size > 1024 * 1024) return
    if (memo.get(path)?.stamp === st.mtimeMs) return memo.get(path).text
    const text = await readFile(path, 'utf8')
    memo.set(path, { stamp: st.mtimeMs, text })
    return text
  } catch {
    return
  }
}
const stop = new Set(
  'on the an a at you your my this of for to more about try does what how do can is use in with op one some make play like when it will me from have where are out over so rather help want know get and should that sound could please hear teach'.split(
    ' ',
  ),
)
function terms(s) {
  const normalized = s
    .toLowerCase()
    .replace(/d[ -]?box/g, 'dbox')
    .replace(/arpeggiator/g, 'arpeggio')
    .replace(/record(?:ing|ed)/g, 'record')
  return new Set(
    (normalized.match(/[a-z][a-z0-9]+/g) || [])
      .filter((w) => !stop.has(w))
      .map((word) => (word.length > 4 ? word.replace(/s$/, '') : word)),
  )
}
export function sections(text) {
  let group = '',
    body = '',
    list = []
  const push = () => {
    if (body) list.push({ heading: group, excerpt: body.trim().slice(0, 680) })
    body = ''
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line === 'return to menu') continue
    if (/^\d+\.(?:\d+\.?)*\s/.test(line)) {
      push()
      group = line.trim().slice(0, 110)
    } else {
      if (body.length > 350 && body.length + line.length > 630) push()
      body += line + ' '
    }
  }
  push()
  return list
}
export async function referenceFor(req, folder = guideFolder) {
  if (req.context?.trade || req.context?.comparison) return []
  const words = terms(req.question)
  if (!words.size) return []
  // People often know the little players before they know the sequencer's name.
  const finger =
    /\b(monkeys?|gorillas?|finger sequencer|fill[- ]?in mode|both drummers|two drummers|keyboard players)\b/i.test(
      req.question,
    ) ||
    (words.has('finger') && ['join', 'replace', 'fill', 'pattern', 'sequencer'].some((w) => words.has(w)))
  const chaptersWithText = await Promise.all(
    chapters.map(async (c) => [c, await cachedChapter(c.slug, folder)]),
  )
  const list = chaptersWithText.flatMap(([c, text]) =>
    text ? sections(text).map((section) => ({ ...section, slug: c.slug, title: c.title })) : [],
  )
  const ranked = list
    .map((v) => {
      const title = terms(v.title),
        head = terms(v.heading),
        body = terms(v.excerpt)
      let points = 0
      for (const w of words)
        points += (head.has(w) ? 4 : 0) + (title.has(w) ? 2 : 0) + (body.has(w) ? 1 : 0)
      if (finger && v.slug === 'sequencers' && head.has('finger'))
        points += head.has('functionality') ? 16 : 10
      if (points > 0 && v.slug === req.context?.hardwareGuide?.manual) points += 1
      return { ...v, points }
    })
    .filter((v) => v.points >= 3)
    .sort((a, b) => b.points - a.points)
  return ranked
    .filter((v, i) => i === ranked.findIndex((r) => r.slug === v.slug && r.heading === v.heading))
    .slice(0, 2)
    .map(({ points, ...v }) => v)
}
