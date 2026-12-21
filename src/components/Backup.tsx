import { useRef, useState } from 'react'
import { Archive, Download, FolderOpen } from 'lucide-react'
import type { Backup } from '../lib/backup'
import type { TakeMeta } from '../lib/progress'
import { useBook } from '../lib/progress'
import { type Entry, readList } from '../studio/projects'
import { workingName, sketchesForBackup, protectWorking } from '../studio/resume'
import { navigate } from '../lib/ui'
import { download } from '../lib/storage'

export function BackupPanel({ selection }: { selection: TakeMeta[] }) {
  const takes = useBook((s) => s.takes)
  const [pending, confirm] = useState<Backup>()
  const [include, setInclude] = useState('none')
  const [restored, setRestored] = useState<Entry[]>([])
  const working = workingName()
  const saved = readList()
  const [busy, setBusy] = useState('')
  const [message, say] = useState('')
  const [error, warn] = useState('')
  const choose = useRef<HTMLInputElement>(null)
  async function run(task: () => Promise<void>) {
    if (busy) return
    warn('')
    say('')
    setBusy('Opening…')
    try {
      await task()
    } catch (e) {
      warn(
        e instanceof Error && e.name === 'Error'
          ? e.message
          : 'Could not finish. Check the file and available space on this device.',
      )
    } finally {
      setBusy('')
    }
  }
  function exportZip() {
    void run(async () => {
      const { packageTakes } = await import('../lib/backup')
      const projects = include === 'none' ? undefined : sketchesForBackup(include === 'working')
      const file = await packageTakes(selection, setBusy, undefined, projects)
      download(file, 'OP1 Academy ' + new Date().toISOString().slice(0, 10) + '.zip')
      say('ZIP ready. Keep this private if it includes personal audio or notes.')
    })
  }
  function readFile(file: File) {
    void run(async () => {
      const { inspectBackup } = await import('../lib/backup')
      setRestored([])
      confirm(await inspectBackup(file, setBusy))
    })
  }
  const entries = pending?.book.recordings ?? []
  const newCount = entries.filter((v) => !takes.some((t) => t.id === v.meta.id)).length
  function restore() {
    if (!pending) return
    void run(async () => {
      const { restoreBackup } = await import('../lib/backup')
      const entries: Entry[] = []
      const added = await restoreBackup(pending, entries)
      setRestored(entries)
      const sketches = pending.projects?.length
        ? entries.length
          ? ' Added ' +
            entries.length +
            (entries.length === 1 ? ' editable sketch.' : ' editable sketches.')
          : ' All sketches were already in your library.'
        : ''
      confirm(undefined)
      say(
        'Restored ' +
          added +
          ' new ' +
          (added === 1 ? 'take' : 'takes') +
          ' and filled in missing lesson notes. Existing takes and notes are unchanged.' +
          sketches,
      )
    })
  }
  const open = (item: Entry) =>
    void run(async () => {
      await protectWorking()
      navigate('jam', { jam: 'arrange', arrangeSource: item.id })
    })
  return (
    <details
      className="backup-panel"
      onToggle={(e) => {
        if (!e.currentTarget.open && !busy) {
          confirm(undefined)
          warn('')
          say('')
        }
      }}
    >
      <summary>
        <Archive size={17} />
        Back up or restore
      </summary>
      <div className="stack">
        <p className="small">
          Save the{' '}
          {selection.length === takes.length ? 'full take library' : selection.length + ' matching takes'}{' '}
          and your lessons to a ZIP. This includes all personal lesson versions, selected score notes,
          progress, recorded takes, key presses, piece plans and reflections. Reference clips, Tape, sampler
          patches, video, chat and settings are excluded.
        </p>
        {pending ? (
          <>
            <p className="small">
              From {new Date(pending.book.savedAt).toLocaleDateString()} · {newCount} new,{' '}
              {entries.length - newCount} already here. Add missing recordings and lesson notes? Local edits
              and keeper choices take priority.{' '}
              {pending.book.lessons?.length
                ? pending.book.lessons.length +
                  (pending.book.lessons.length === 1
                    ? ' personal lesson version in this backup.'
                    : ' personal lesson versions in this backup.')
                : ''}
            </p>
            {!!pending.projects?.length && (
              <div className="tool-inset stack">
                <b>
                  {pending.projects.length} editable {pending.projects.length === 1 ? 'sketch' : 'sketches'}
                </b>
                <p className="small">
                  Includes the original audio layers. The open sketch stays in place. You’ll find the
                  restored copies in Jam → Arrange.
                </p>
                <ul>
                  {pending.projects.slice(0, 5).map((p) => (
                    <li key={p.fingerprint}>
                      {p.item.source.name || 'Untitled'} · {p.item.source.stems.length}{' '}
                      {p.item.source.stems.length === 1 ? 'part' : 'parts'}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="row wrap">
              <button className="btn small ink" disabled={!!busy} onClick={restore}>
                Add to my library
              </button>
              <button className="chip" disabled={!!busy} onClick={() => confirm(undefined)}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            {(working !== undefined || saved.length > 0) && (
              <>
                <label className="row wrap small">
                  Editable arrangements
                  <select value={include} disabled={!!busy} onChange={(e) => setInclude(e.target.value)}>
                    <option value="none">Leave sketches out</option>
                    {working !== undefined && <option value="working">Open sketch only</option>}
                    {saved.length > 0 && <option value="all">Open and saved sketches</option>}
                  </select>
                </label>
                {include !== 'none' && (
                  <p className="small">
                    Includes{' '}
                    {include === 'working'
                      ? '“' + (working || 'Untitled') + '”'
                      : 'all your arrangements, regardless of the take filter'}
                    . Each sketch contains its full original audio layers, even outside the trimmed loop,
                    plus sections, cues, curves and listening notes. Keep this file private.
                  </p>
                )}
              </>
            )}
            <div className="row wrap">
              <button className="btn small ink" disabled={!!busy} onClick={exportZip}>
                <Download />
                {selection.length === takes.length ? 'Download backup' : 'Back up selection'}
              </button>
              <button className="chip" disabled={!!busy} onClick={() => choose.current?.click()}>
                <FolderOpen />
                Open backup
              </button>
              <input
                ref={choose}
                aria-label="Choose an OP1 Academy backup"
                type="file"
                accept=".zip,application/zip"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) readFile(file)
                  e.target.value = ''
                }}
              />
            </div>
          </>
        )}
        {(busy || message) && (
          <p className="small" role="status">
            {busy || message}
          </p>
        )}
        {restored.length > 0 && !pending && (
          <div className="row wrap">
            {restored.slice(0, 3).map((item) => (
              <button key={item.id} className="chip" disabled={!!busy} onClick={() => open(item)}>
                Open {item.name || 'Untitled sketch'}
              </button>
            ))}
          </div>
        )}
        {error && (
          <p className="error-message" role="alert">
            {error}
          </p>
        )}
      </div>
    </details>
  )
}
