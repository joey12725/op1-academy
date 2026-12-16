import { renderOffline } from './offline'
import { wave } from './files'
import { analyze, dataURL, reviewLimit } from './signal'
import { clamp } from '../lib/music'

export type ListeningSource = { clip: AudioBuffer; volume: number }
export type PairAudio = {
  comparison: {
    sections: { label: string; start: number; end: number; sourceOffset: number }[]
    gap: number
    levelMatched: boolean
  }
  audio: Blob
  stats: ReturnType<typeof analyze>
}
export const gap = 1
export const maxEach = Math.floor((reviewLimit - gap) / 2)
export function sectionTimes(durations: number[], starts: number[], size: number) {
  let offset = 0
  return durations.map((duration, index) => {
    const length = Math.min(duration, clamp(size, 0.1, maxEach))
    const section = {
      label: index === 0 ? 'A' : 'B',
      start: offset,
      end: offset + length,
      sourceOffset: clamp(starts[index], 0, duration - length),
    }
    offset = section.end + gap
    return section
  })
}
/** Render only these two windows, in the student's listening order. The preview
 * and provider receive the same PCM. Do not reveal the student's preference. */
export async function audioComparison(
  sources: ListeningSource[],
  starts: number[],
  size: number,
  matched: boolean,
): Promise<PairAudio> {
  if (sources.length !== 2 || sources.some((s) => !s.clip.duration))
    throw Error('Choose two playable takes.')
  const rate = 24000
  const sections = sectionTimes(
    sources.map((s) => s.clip.duration),
    starts,
    size,
  )
  const c = new OfflineAudioContext(1, Math.ceil(sections[1].end * rate), rate)
  for (const [i, part] of sections.entries()) {
    const s = c.createBufferSource(),
      gain = c.createGain()
    s.buffer = sources[i].clip
    gain.gain.value = matched ? sources[i].volume : 1
    s.connect(gain)
    gain.connect(c.destination)
    s.start(part.start, part.sourceOffset, part.end - part.start)
  }
  const mono = (await renderOffline(c)).getChannelData(0)
  for (const section of sections) {
    const clip = mono.subarray(Math.round(section.start * rate), Math.floor(section.end * rate))
    if (analyze(clip, rate).peakDb < -63)
      throw Error(
        'Excerpt ' +
          section.label +
          ' is nearly silent. Pick a different start or turn off level matching.',
      )
  }
  return {
    audio: wave([mono], rate),
    comparison: { sections, gap, levelMatched: matched },
    stats: analyze(mono, rate),
  }
}
export async function pairMedia(pair: PairAudio) {
  return { audio: await dataURL(pair.audio), stats: pair.stats }
}
