import { hosted } from '../lib/storage'
import { api } from '../lib/api'
import type { Broadcast, BroadcastState } from '../lib/radio'
import { decodable, playBroadcast } from './radioDecoder'

export async function radioFormats() {
  const audio = new Audio()
  const [mp3, aac] = await Promise.all([decodable('MP3'), decodable('AAC')])
  return {
    mp3: mp3 || !!audio.canPlayType('audio/mpeg'),
    aac: aac || !!audio.canPlayType('audio/aac'),
    ogg: !!audio.canPlayType('audio/ogg; codecs="vorbis"'),
  }
}

// Feed a shared sampler/Tape bus, with only one station open at
// a time. Audio playback events alone don't guarantee a recordable signal.
export function worldRadio(c: AudioContext, mix: AudioNode, report: (s?: BroadcastState) => void) {
  let active: { id: string; cancel: () => void } | undefined
  const level = c.createGain()
  level.gain.value = 0
  level.connect(mix)
  return {
    tune(station: Broadcast, code: string, signal: number, retry = false) {
      // Commercial streams can be limited right to full scale. Leave room
      // for decoder/filter peaks before the sampler's orange gain control.
      const amplitude = signal * 0.72
      const id = station.id
      if (active?.id === id && !retry) {
        level.gain.setTargetAtTime(amplitude, c.currentTime, 0.02)
        return
      }
      active?.cancel()
      level.gain.cancelScheduledValues(c.currentTime)
      level.gain.value = amplitude
      const controller = new AbortController()
      const meter = c.createAnalyser()
      meter.fftSize = 2048
      meter.connect(level)
      const samples = new Float32Array(meter.fftSize)
      let audio: HTMLAudioElement | undefined
      let source: MediaElementAudioSourceNode | undefined
      let check: number | undefined
      let lastSignal = performance.now()
      let playing = false
      const stopped = () => controller.signal.aborted
      function cancel() {
        if (stopped()) return
        controller.abort()
        window.clearTimeout(delay)
        window.clearInterval(check)
        meter.disconnect()
        source?.disconnect()
        if (audio) {
          audio.onerror = audio.onended = null
          audio.pause()
          audio.removeAttribute('src')
          audio.load()
        }
      }
      function fail(issue = 'Station unavailable. Retry or seek another station.') {
        if (stopped()) return
        cancel()
        report({ id, phase: 'failed', issue })
      }
      function measure() {
        meter.getFloatTimeDomainData(samples)
        if (samples.some((v) => Math.abs(v) > 0.0001)) {
          lastSignal = performance.now()
          if (!playing) report({ id, phase: 'live' })
          playing = true
          return
        }
        const elapsed = performance.now() - lastSignal
        if (elapsed > 16000) fail('No audio received. Retry or seek another station.')
        else if (playing && elapsed > 2000) {
          playing = false
          report({ id, phase: 'connecting' })
        }
      }
      // Open only the station where the encoder settles. Cancelling also
      // disconnects the old audio immediately, including already buffered audio.
      const delay = window.setTimeout(async () => {
        check = window.setInterval(measure, 80)
        let tuned = false
        try {
          const direct = await decodable(station.codec)
          if (stopped()) return
          if (!direct) {
            audio = new Audio()
            const type = { MP3: 'audio/mpeg', AAC: 'audio/aac', OGG: 'audio/ogg; codecs="vorbis"' }[
              station.codec
            ]
            if (!audio.canPlayType(type))
              return fail(
                'This browser can’t play that format. Refresh stations or seek another broadcast.',
              )
          }
          const data = await api<{ ticket: string }>('radio-tune', { code, id }, controller.signal)
          if (stopped()) return
          tuned = true
          const url =
            (hosted ? '/api/radio-stream?ticket=' : '/radio/stream/') + encodeURIComponent(data.ticket)
          if (audio) {
            source = c.createMediaElementSource(audio)
            source.connect(meter)
            audio.onerror = audio.onended = () => fail()
            audio.src = url
            await audio.play()
          } else {
            await playBroadcast(c, meter, url, controller.signal)
            fail()
          }
        } catch (e) {
          if (stopped()) return
          if (e instanceof DOMException && e.name === 'NotAllowedError')
            fail('Playback was blocked. Allow audio for Academy and retry.')
          else fail(!tuned && e instanceof Error && !(e instanceof TypeError) ? e.message : undefined)
        }
      }, 200)
      active = { id, cancel }
      report({ id, phase: 'connecting' })
    },
    stop() {
      active?.cancel()
      level.disconnect()
      report()
    },
  }
}
