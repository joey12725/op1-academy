import { useEffect, useRef, useState } from 'react'
import { FolderOpen, ExternalLink, Trash2, Check } from 'lucide-react'
import { useLibrary, saveLibrary } from '../instrument/factory'
import type { FactorySound } from '../instrument/factoryPatch'
import { engine } from '../audio/engine'
import { machine } from '../instrument/machine'

function changed(removing = false) {
  if (machine.browser?.factory) machine.browser = undefined
  if (removing) engine.removeFactorySamples()
  else if (machine.patch.source?.startsWith('factory246:')) engine.setPatch(machine.patch)
  machine.emit()
}

export function FactoryLibrary() {
  const synth = useLibrary((s) => s.synth.length)
  const drums = useLibrary((s) => s.drum.length)
  const input = useRef<HTMLInputElement>(null)
  const reader = useRef<Worker>(undefined)
  const [busy, status] = useState('')
  const [message, alert] = useState('')
  const [confirm, ask] = useState(false)
  useEffect(() => () => reader.current?.terminate(), [])
  const cancel = () => {
    reader.current?.terminate()
    reader.current = undefined
    status('')
  }
  const store = async (items: FactorySound[]) => {
    status(items.length ? 'Saving sounds on this device…' : 'Removing sound library…')
    try {
      await saveLibrary(items)
      changed(!items.length)
      ask(false)
    } catch {
      alert('Could not update the sound library. Check free space and site storage.')
    } finally {
      status('')
    }
  }
  const read = (file: File) => {
    alert('')
    if (file.size !== 13039128) return alert('Choose op1_246.op1 for the original model.')
    status('Checking the update and reading sounds…')
    const failed = (text: string) => {
      cancel()
      alert(text)
    }
    try {
      const worker = (reader.current = new Worker(
        new URL('../instrument/factory.worker.ts', import.meta.url),
        { type: 'module' },
      ))
      worker.onerror = () => failed('Could not start the local sound reader. Reload the app and try again.')
      worker.onmessage = ({ data }: { data: { items?: FactorySound[]; error?: string } }) => {
        if (reader.current !== worker) return
        if (!data.items) return failed(data.error ?? 'Could not open that update.')
        cancel()
        void store(data.items)
      }
      worker.postMessage(file)
    } catch {
      failed('This browser could not open the local sound reader.')
    }
  }
  return (
    <details className="my-details factory-library">
      <summary>
        {synth ? <Check /> : <FolderOpen />} Original OP-1 sounds{' '}
        {synth ? '· ' + (synth + drums) + ' loaded' : ''}
      </summary>
      <div className="stack">
        {synth ? (
          <>
            <p role="status">
              {synth} synth presets and {drums} drum kits from OS 246 are available here. In Jam, choose
              Sounds or press Shift with a virtual sound slot. Blue changes folder and green picks a preset.
            </p>
            <p className="small">
              You can change the copy in a slot and recall the original from the list. The recordings and
              settings come from your file. Academy recreates the synth and effects.
            </p>
            {!busy &&
              (confirm ? (
                <>
                  <p>
                    Remove the local library and its 23 recordings? Saved slot settings stay. Sampled slots
                    will need the file again. Lessons keep their notes and use an Academy sound.
                  </p>
                  <div className="row wrap">
                    <button type="button" className="chip" onClick={() => ask(false)}>
                      Keep sounds
                    </button>
                    <button type="button" className="chip" onClick={() => void store([])}>
                      Remove library
                    </button>
                  </div>
                </>
              ) : (
                <button type="button" className="mini-link" onClick={() => ask(true)}>
                  <Trash2 />
                  Remove imported sounds
                </button>
              ))}
          </>
        ) : (
          <>
            <p>
              Use the sound names you see on your OP-1. Download <strong>OS 246</strong> for the original
              model and choose that file below. You can leave your instrument unplugged.
            </p>
            <div className="row wrap">
              <a
                className="chip"
                href="https://teenage.engineering/downloads/op-1/original"
                target="_blank"
                rel="noreferrer"
              >
                Get OS 246 <ExternalLink />
              </a>
              <input
                type="file"
                hidden
                ref={input}
                aria-label="Original OP-1 update file"
                accept=".op1"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) read(file)
                }}
              />
              <button
                type="button"
                className="chip"
                disabled={!!busy}
                onClick={() => input.current?.click()}
              >
                Choose op1_246.op1
              </button>
            </div>
            <p className="small">
              For personal use with your original OP-1. Academy checks the file locally and stores only
              sound settings and recordings in this browser, about 32 MB. No upload, firmware installation
              or changes to your slots. Synth and effect behavior can differ.
            </p>
          </>
        )}
        {busy && (
          <div className="row wrap">
            <span role="status">{busy}</span>
            {reader.current && (
              <button type="button" className="mini-link" onClick={cancel}>
                Cancel
              </button>
            )}
          </div>
        )}
        {message && (
          <p role="alert" className="error-message">
            {message}
          </p>
        )}
      </div>
    </details>
  )
}
