import { describe, it, expect } from 'vitest'
import { unzipSync, zipSync } from 'fflate'
import { inspectBackup, packageTakes } from '../src/lib/backup'
import { blank, withLiveEnding } from '../src/studio/workshop'
import { arrange } from '../src/audio/arrange'
import { unpackSketches, projectSchema } from '../src/lib/sketchBackup'

function study() {
  const bars = 4,
    seconds = 8,
    rate = 8000
  const d = blank({
    id: 'project:' + crypto.randomUUID(),
    origin: 'hook:' + crypto.randomUUID(),
    hook: { low: 50, recordedDrums: true },
    name: 'Kettle',
    start: 0.01,
    bars,
    seconds,
    stems: ['Mine', 'Low D', 'My beat'].map((name, i) => ({
      name,
      rate,
      gain: 0.6 + i * 0.1,
      offset: i * 0.14,
      mono: Float32Array.from({ length: rate * 9 }, (_, k) => 0.47 * Math.cos((k + i) * 0.06)),
    })),
  })
  d.version = structuredClone(d.plan.sections)
  d.plan.sections[1].mute = [2]
  d.plan.sections[1].energy = 2
  d.plan.sections[1].tension = 8
  d.plan.cues[1].text = 'Remember the white dial'
  d.plan = withLiveEnding(d.plan, bars)
  d.plan.mission = 1
  d.plan.attempts.push({
    at: Date.now(),
    source: d.source.name,
    note: 'Less bass',
    hinted: true,
    takeId: crypto.randomUUID(),
  })
  return d
}

describe('portable, editable sketches', () => {
  it('keeps source timing, cues, history, both curves, earlier A/B and exact sample values', async () => {
    const item = study()
    const zip = await packageTakes([], undefined, undefined, [
      { item, working: true },
      { item, working: false },
    ])
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
    expect(Object.keys(files).filter((x) => x.startsWith('layers/'))).toHaveLength(3)
    const { book, projects } = await inspectBackup(zip)
    expect(book.sketches?.length).toBe(1)
    const restored = projects![0].item
    expect(restored.source.id).toBe(item.source.id)
    expect(restored.plan).toEqual(item.plan)
    expect(restored.version).toEqual(item.version)
    expect(
      restored.source.stems.every((v, i) => v.mono.every((n, k) => n === item.source.stems[i].mono[k])),
    ).toBe(true)
    const render = arrange(restored.source, restored.plan.sections, 8000)
    const compare = arrange(item.source, item.plan.sections, 8000)
    expect(render.every((v, i) => v === compare[i])).toBe(true)
  })
  it('rejects damaged sound, invalid sections, altered sample rate, non-finite values and unexpected ZIP files', async () => {
    const item = study()
    const zip = await packageTakes([], undefined, undefined, [{ item, working: true }])
    const files = unzipSync(new Uint8Array(await zip.arrayBuffer()))
    const wav = Object.keys(files).find((x) => x.startsWith('layers/'))!
    const original = files[wav]
    const edit = () => new Blob([new Uint8Array(zipSync(files, { level: 0 }))])
    files[wav][57] ^= 1
    await expect(inspectBackup(edit())).rejects.toThrow(/complete/)
    files[wav][57] ^= 1
    files['layers/bad.wav'] = original
    await expect(inspectBackup(edit())).rejects.toThrow(/complete/)
    const { book } = await inspectBackup(zip)
    const record = book.sketches![0]
    record.data.source.stems[0].rate = 44100
    await expect(
      unpackSketches(
        [record],
        new Map(Object.entries(files).map(([k, v]) => [k, new Blob([new Uint8Array(v)])])),
        () => {},
      ),
    ).rejects.toThrow()
    record.data.plan.sections[1].mute = [3]
    expect(projectSchema.safeParse(record).success).toBe(false)
    item.source.stems[0].mono[10] = NaN
    await expect(packageTakes([], undefined, undefined, [{ item, working: false }])).rejects.toThrow(
      /sketch/,
    )
  })
})
