import { useDrawings, type PanelLibrary } from './panelLayers'
import { create } from 'zustand'
import { mediaStore, updateMediaIndex } from '../lib/storage'
import type { Voice } from '../lib/music'
import { patches, type Patch } from './patches'
import type { FactorySound } from './factoryPatch'

const index = 'factory:246.library'
const drawingsIndex = 'factory:246.drawings.1'
type Library = Record<Voice, Patch[]>
const empty: Library = { synth: [], drum: [] }
export const useLibrary = create<Library>(() => empty)

const split = (sounds: Patch[]) => {
  const shelf: Library = { synth: [], drum: [] }
  for (const p of sounds) {
    const kind = p.engine === 'Drum' || p.engine === 'D-Box' ? 'drum' : 'synth'
    shelf[kind].push(p)
  }
  for (const list of [shelf.drum, shelf.synth])
    list.sort((a, b) => a.engine.localeCompare(b.engine, 'en') || a.name.localeCompare(b.name, 'en'))
  return shelf
}

export function factoryPreset(kind: Voice, name?: string) {
  return name ? useLibrary.getState()[kind].find((p) => p.name === name) : undefined
}
export const panelBank = (kind: Voice, useFactory?: boolean) => {
  const presets = useLibrary.getState()[kind]
  return useFactory && presets.length ? presets : patches[kind]
}

export async function restoreLibrary() {
  const saved = await mediaStore<Patch[]>(index)
  if (saved?.length === 193) {
    useLibrary.setState(split(saved))
    const panels = await mediaStore<PanelLibrary>(drawingsIndex).catch(() => undefined)
    if (panels?.ok) useDrawings.setState({ panels })
  }
}
export async function saveLibrary(items: FactorySound[], panels: PanelLibrary = {}) {
  const saved = await updateMediaIndex<Patch>(index, [], (previous, store) => {
    for (const p of previous) if (p.source?.startsWith('factory246:')) store.delete(p.source)
    for (const { patch, sample } of items)
      if (sample && patch.source?.startsWith('factory246:')) store.put(sample, patch.source)
    if (panels.ok) store.put(panels, drawingsIndex)
    else store.delete(drawingsIndex)
    return items.map((v) => v.patch)
  })
  useLibrary.setState(split(saved))
  useDrawings.setState({ panels })
}
