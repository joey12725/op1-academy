import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { type TakeMeta } from '../lib/progress'
import { arrangeLoop, notify } from '../lib/ui'
import { preferredLoop } from './returnPair'
import { useCapture } from '../audio/record'

export function TryReturn({ takes, lesson }: { takes: TakeMeta[]; lesson: string }) {
  const cap = useCapture()
  const [busy, wait] = useState(false)
  const keep = takes.find((t) => t.lesson === lesson && t.performance?.gap !== undefined)
  if (!keep) return null
  const loop = preferredLoop(takes.filter((t) => t.lesson !== lesson && (t.keeper || t.lesson === 'jam')))
  const open = async () => {
    wait(true)
    try {
      const { protectWorking } = await import('../studio/resume')
      await protectWorking()
      arrangeLoop(1, loop?.id ?? 'choose-loop', undefined, {
        clip: keep.name,
        move: 'Left',
        prompt:
          'Try the same idea in your music. Leave two beats of space before the return, then play one new sound on beat one.',
      })
    } catch {
      notify('Could not save your current sketch. Open Arrange and save it before switching.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="row wrap">
      <button
        type="button"
        className="chip"
        disabled={cap.busy || !!cap.preview || busy}
        onClick={() => void open()}
      >
        Try this gap on my own loop <ArrowRight />
      </button>
      <span className="micro">Two beats of space{loop ? ' · ' + loop.name : ''}</span>
    </div>
  )
}
