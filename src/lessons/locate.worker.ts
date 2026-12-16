import { decodePcmWave } from '../audio/files'
import { findPassage } from './locate'
import type { MidiSong } from './midi'

// This worker only receives an existing local preview and a parsed score.
// Neither the waveform nor the candidate positions are kept.
self.onmessage = async ({ data }: { data: { song: MidiSong; clip: Blob } }) => {
  try {
    const audio = decodePcmWave(await data.clip.arrayBuffer())
    self.postMessage(audio?.rate === 24000 ? findPassage(data.song, audio.mono) : [])
  } catch {
    self.postMessage([])
  }
}
