import { useEffect, useRef, useState } from 'react'
import { Download, Headphones } from 'lucide-react'
import type { Take } from '../audio/record'
import { engine } from '../audio/engine'
import { download } from '../lib/storage'
import { useBlobURL } from '../lib/useBlobURL'
import { type SongBand } from './band'

// A take stays separate on disk. The optional new WAV exists only for
// listening, download or the mix the player explicitly chooses to share.
export function BandPlayer({
  take,
  band,
  filename,
  onPlay,
  choose,
}: {
  take: Take
  band: SongBand
  filename: string
  onPlay: (element: HTMLMediaElement) => void
  choose?: (mix?: Blob) => void
}) {
  const [mix, cache] = useState<Blob>()
  const [withBand, select] = useState(false)
  const [waiting, wait] = useState(false)
  const [problem, warn] = useState('')
  const url = useBlobURL(withBand ? mix : take.audio)
  const player = useRef<HTMLAudioElement>(null)
  const serial = useRef(0)
  const resume = useRef<number | undefined>(undefined)
  useEffect(() => {
    const cancel = () => {
      serial.current++
      resume.current = undefined
      wait(false)
    }
    const stopOther = (event: Event) => {
      if (event.target !== player.current) cancel()
    }
    window.addEventListener('stop-players', cancel)
    document.addEventListener('play', stopOther, true)
    return () => {
      window.removeEventListener('stop-players', cancel)
      document.removeEventListener('play', stopOther, true)
      serial.current++
    }
  }, [])
  const hear = async () => {
    const audio = player.current
    if (waiting || !audio) return
    const at =
      audio.ended || (audio.paused && audio.duration - audio.currentTime < 0.08) ? 0 : audio.currentTime
    window.dispatchEvent(new Event('stop-players'))
    const request = ++serial.current
    warn('')
    wait(true)
    try {
      let rendered = mix
      if (!rendered) {
        engine.start()
        const { mixSongTake } = await import('./takeMix')
        if (request !== serial.current) return
        rendered = await mixSongTake(take, band)
        if (request !== serial.current) return
        cache(rendered)
      }
      resume.current = at
      select(!withBand)
      choose?.(withBand ? undefined : rendered)
    } catch {
      if (request === serial.current)
        warn('Could not mix the band. You can still play and keep the original take.')
    } finally {
      if (request === serial.current) wait(false)
    }
  }
  return (
    <>
      <audio
        controls
        src={url}
        ref={player}
        preload="metadata"
        aria-label={
          withBand
            ? take.meta.band?.home
              ? 'Your hook with the bass and beat'
              : 'Your recording with song tracks'
            : 'Your recording alone'
        }
        onPlay={(e) => onPlay(e.currentTarget)}
        onLoadedMetadata={(e) => {
          if (resume.current === undefined || !url || e.currentTarget.currentSrc !== url) return
          const node = e.currentTarget
          if (resume.current > 0 && resume.current < node.duration) node.currentTime = resume.current
          resume.current = undefined
          void node.play().catch(() => {})
        }}
      />
      <div className="row wrap">
        <button
          type="button"
          className="chip"
          aria-pressed={withBand}
          disabled={waiting}
          onClick={() => void hear()}
        >
          <Headphones />
          {waiting ? 'Preparing band…' : withBand ? 'Hear just me' : 'Hear with band'}
        </button>
        {mix && (
          <button
            type="button"
            className="text-link small"
            onClick={() => download(mix, filename + ' - with band.wav')}
          >
            <Download /> Mix WAV
          </button>
        )}
      </div>
      {withBand && (
        <span className="micro">
          With {band.voices.map((v) => v.role.toLowerCase()).join(' + ')} · Original take stays separate
        </span>
      )}
      {problem && (
        <span className="small" role="alert">
          {problem}
        </span>
      )}
    </>
  )
}
