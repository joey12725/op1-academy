import { useEffect, useState } from 'react'
import { ExternalLink, Video } from 'lucide-react'
import { timeText } from '../lib/music'
import { videoURL } from './request'
import type { LessonSource } from './types'

export function VideoMoment({
  mark,
  remove,
}: {
  mark: NonNullable<LessonSource['bookmark']>
  remove?: () => void
}) {
  const [show, open] = useState(false)
  // The external player only loads on request. It is removed before
  // Academy starts auditioning a part, to avoid overlapping playback.
  useEffect(() => {
    const stop = () => open(false)
    window.addEventListener('stop-players', stop)
    return () => window.removeEventListener('stop-players', stop)
  }, [])
  return (
    <div className="my-moment">
      <div className="row wrap">
        <button
          type="button"
          className="chip"
          aria-expanded={show}
          onClick={() => {
            if (show) open(false)
            else {
              window.dispatchEvent(new Event('stop-players'))
              open(true)
            }
          }}
        >
          <Video />
          {show ? 'Close player' : 'YouTube · ' + timeText(mark.at)}
        </button>
        <a className="mini-link" target="_blank" rel="noreferrer" href={videoURL(mark.video, mark.at)}>
          Open on YouTube <ExternalLink />
        </a>
        {remove && (
          <button className="mini-link" type="button" onClick={remove}>
            Remove bookmark
          </button>
        )}
      </div>
      {show && (
        <iframe
          className="my-window"
          title="YouTube listening reference"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          src={
            'https://www.youtube-nocookie.com/embed/' +
            mark.video +
            '?rel=0&playsinline=1&start=' +
            Math.floor(mark.at)
          }
        />
      )}
      <p className="small">
        Video bookmark only. Compare the rhythm and the turn of the tune. A score can start in a different
        place or key.
      </p>
    </div>
  )
}
