import { renderOffline } from '../audio/offline'
import { liveStills, pickStills } from './tabFrames'
import { decode, wave } from '../audio/files'
import { engine } from '../audio/engine'
import {
  analyze,
  extractFrames,
  cropStill,
  type FrameCrop,
  type CameraFrame,
  type ReviewRange,
} from '../audio/signal'
import { openInput, makeRecorder, stopTracks } from '../audio/record'
import { pcmRecorder } from '../audio/pcm'
import { inspectLine, type Hearing } from './hearing'
import type { DecodedClip } from '../components/Excerpt'

export type LocalMedia = {
  take?: import('../lib/progress').TakeMeta
  title: string
  audio: DecodedClip
  video?: Blob
  liveFrames?: CameraFrame[]
  // Offset in continuous tab time of the retained audio buffer.
  behind?: number
  origin: 'file' | 'tab' | 'input' | 'take'
}
export type ExcerptData = {
  blob: Blob
  frames: CameraFrame[]
  hearing: Hearing
  silent: boolean
  issue?: string
}
export async function readClip(
  audio: Blob,
  title: string,
  origin: LocalMedia['origin'],
  video?: Blob,
): Promise<LocalMedia> {
  if (audio.size > 128 * 1024 * 1024)
    throw Error('Choose a shorter file under 128 MB or record a short excerpt.')
  if (!audio.size) throw Error('This clip is empty. Start playback before recording.')
  const context = new OfflineAudioContext(1, 1, 24000)
  const data = await decode(context, audio).catch(() => {
    throw Error(
      'The browser could not read the audio. Try a WAV, an MP4 with sound, or record the playing tab in Chrome.',
    )
  })
  if (data.mono.length / data.rate < 0.3) throw Error('Choose at least a moment of music.')
  return { title: title.slice(0, 190), audio: data, video, origin }
}
export async function inspectClip(
  media: LocalMedia,
  range: ReviewRange,
  signal: AbortSignal,
  close = false,
  crop?: FrameCrop,
): Promise<ExcerptData> {
  const { rate, mono } = media.audio
  const data = mono.subarray(Math.ceil(range.start * rate), Math.floor(range.end * rate))
  if (!data.length || data.length / rate > 30) throw Error('Choose up to 30 seconds of music.')
  let pcm = data
  if (rate !== 24000) {
    const c = new OfflineAudioContext(1, Math.min(720000, Math.ceil((data.length * 24000) / rate)), 24000)
    const s = c.createBufferSource(),
      b = c.createBuffer(1, data.length, rate)
    b.getChannelData(0).set(data)
    s.buffer = b
    s.connect(c.destination)
    s.start()
    pcm = (await renderOffline(c)).getChannelData(0)
  }
  signal.throwIfAborted()
  const stats = analyze(pcm, 24000)
  const attacks = stats.onsetMs.map((ms) => ms / 1000)
  const hearing = inspectLine(pcm, attacks)
  const blob = wave([pcm], 24000)
  const silent = stats.peakDb < -63
  let issue: string | undefined
  const frames = media.liveFrames
    ? await Promise.all(
        pickStills(media.liveFrames, range, attacks, close).map(async (frame) => {
          const image = new Image()
          image.src = frame.url
          await image.decode()
          signal.throwIfAborted()
          if (!crop && image.naturalWidth <= 768 && image.naturalHeight <= 576) return frame
          return {
            seconds: frame.seconds,
            url: cropStill(image, image.naturalWidth, image.naturalHeight, crop),
          }
        }),
      )
    : media.video
      ? await extractFrames(
          media.video,
          pcm.length / 24000,
          attacks,
          range.start,
          signal,
          close && pcm.length / 24000 < 2.5 ? pcm.length / 48000 : undefined,
          false,
          crop,
        ).catch(() => {
          issue = 'The video frames could not be read. You can use the audio, or import another video.'
          return []
        })
      : []
  signal.throwIfAborted()
  if (media.liveFrames && !frames.length)
    issue = 'No video frames landed in the selection. Try another section or use the audio.'
  if (
    media.liveFrames &&
    frames.length > 0 &&
    (frames.length < Math.min(3, Math.floor((range.end - range.start) * 2)) ||
      frames.some(
        (f, i) => f.seconds - (frames[i - 1]?.seconds ?? 0) > Math.max(1, (range.end - range.start) / 4),
      ))
  )
    issue =
      'Only a few moments were captured. Use the sound for timing. For hand motion, try a shorter clip or import the video.'
  return { blob, hearing, silent, frames, issue }
}
export const tailSeconds = 10
export type Recording = {
  rolling: boolean
  stream: MediaStream
  finish: () => Promise<LocalMedia>
  close: () => void
}
export async function captureTab() {
  if (!navigator.mediaDevices?.getDisplayMedia)
    throw Error(
      'Tab audio needs a compatible desktop browser such as Chrome. You can import a clip or record an input instead.',
    )
  const options: DisplayMediaStreamOptions & {
    selfBrowserSurface: string
    surfaceSwitching: string
    systemAudio: string
    monitorTypeSurfaces: string
  } = {
    audio: true,
    video: { displaySurface: 'browser', width: { ideal: 1280 }, frameRate: { ideal: 15, max: 24 } },
    selfBrowserSurface: 'exclude',
    surfaceSwitching: 'exclude',
    systemAudio: 'exclude',
    monitorTypeSurfaces: 'exclude',
  }
  const s = await navigator.mediaDevices.getDisplayMedia(options)
  const video = s.getVideoTracks()[0]
  const surface = video?.getSettings?.().displaySurface
  if (!video || (surface && surface !== 'browser')) {
    stopTracks(s)
    throw Error('Select the tab with the performance. Desktop or window capture is off.')
  }
  if (!s.getAudioTracks().length) {
    stopTracks(s)
    throw Error(
      'The tab had no audio track. Select a browser tab and turn on “Share tab audio”, or import the file.',
    )
  }
  return s
}
export async function startRecording(
  input: string | undefined,
  signal: AbortSignal,
  rolling = false,
): Promise<Recording> {
  const c = engine.start()
  const tab = input === undefined
  const stream = await (tab ? captureTab() : openInput(input))
  const cleanup = () => stopTracks(stream)
  signal.addEventListener('abort', cleanup, { once: true })
  try {
    signal.throwIfAborted()
    const tail = tab && rolling ? tailSeconds : undefined
    const audio = await pcmRecorder(c, [c.createMediaStreamSource(stream)], 1, tail)
    let film: ReturnType<typeof makeRecorder> | undefined
    let snapshots: ReturnType<typeof liveStills>
    let done = false
    const stop = () => Promise.all([audio.stop(), film?.stop()])
    const close = () => {
      snapshots?.stop()
      cleanup()
      if (!done) {
        done = true
        void stop().catch(() => {})
      }
    }
    signal.addEventListener('abort', close, { once: true })
    try {
      signal.throwIfAborted()
      if (tab) snapshots = liveStills(stream.getVideoTracks()[0], c, tail)
      if (tail && !snapshots)
        throw Error(
          'This browser could not buffer the tab. Turn off the last ten seconds option and try Record a tab.',
        )
      if (tab && !snapshots) film = makeRecorder(new MediaStream(stream.getVideoTracks()), true)
      film?.start()
      audio.start()
    } catch (e) {
      close()
      throw e
    }
    return {
      rolling: !!tail,
      stream,
      close,
      finish: async () => {
        if (done) throw Error('Recording has stopped.')
        done = true
        const liveFrames = snapshots?.stop()
        const files = stop()
        cleanup()
        const [sound, movie] = await files
        signal.throwIfAborted()
        const media = await readClip(
          sound,
          tab ? 'Recorded tab' : 'Audio input',
          tab ? 'tab' : 'input',
          movie,
        )
        if (!tail) return { ...media, liveFrames }
        const behind = audio.offset
        const seconds = media.audio.mono.length / media.audio.rate
        return {
          ...media,
          behind,
          liveFrames: liveFrames
            ?.map((f) => ({ ...f, seconds: f.seconds - behind }))
            .filter((f) => f.seconds >= 0 && f.seconds < seconds),
        }
      },
    }
  } catch (e) {
    cleanup()
    throw e
  }
}
