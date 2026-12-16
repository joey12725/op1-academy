import { decode, decodePcmWave } from '../audio/files'
import { renderRate, activeLevel, type LoopSource, type Stem } from '../audio/arrange'
import { recordedDrums } from '../audio/hookStem'
import type { Take } from '../audio/record'
import { homeBand, homeComparison, homeName, homeSets, hookDrums } from '../course/homes'
import { recordingLayer } from '../lessons/layers'
import { renderBand } from '../lessons/takeMix'

export async function hookLayers(take: Take, low: number, player: AudioContext): Promise<LoopSource> {
  const t = take.meta
  const set = homeSets.find((s) => s.bass.includes(low))
  const part = set && homeComparison(t, set)
  if (!part) throw Error('Choose a complete four-bar hook recorded without the backing.')
  const seconds = (16 * 60) / t.bpm
  const count = Math.ceil(seconds * renderRate)
  // Match comparison's first sample even if the performance wasn't on
  // the beat. Quantising, detecting attacks or trimming silence would
  // change the student's rhythm here.
  const hook = recordingLayer(await decode(player, take.audio), part.clips[0].from, seconds, 'My hook')
  const bass = await renderBand(homeBand([low, low, low, low]), renderRate, t.bpm)
  const stems: Stem[] = [
    hook,
    { name: 'Low ' + homeName(low), mono: bass.slice(0, count), rate: renderRate },
  ]
  const kit = await recordedDrums(take)
  const beat = hookDrums(part.grid)
  const drums = kit
    ? decodePcmWave(kit)?.mono
    : beat
      ? (await renderBand(beat, renderRate, t.bpm)).slice(0, count)
      : undefined
  if (drums && activeLevel(drums) > 0.0001)
    stems.push({ name: kit ? 'My beat' : 'Reference beat', mono: drums, rate: renderRate })
  return {
    id: 'hook:' + t.id + ':' + low,
    origin: 'hook:' + t.id,
    hook: { low, recordedDrums: !!kit },
    name:
      (/^Three notes · low [ADE]$/.test(t.name) ? 'My hook' : t.name.slice(0, 55)) +
      ' · ' +
      homeName(low) +
      ' bass',
    seconds,
    bars: 4,
    start: 0,
    stems,
  }
}
