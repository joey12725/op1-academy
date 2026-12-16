import { create } from 'zustand'
import { capture } from '../audio/record'
import { notify, panel, stopEverything } from '../lib/ui'
import { stopSpeech } from '../lib/teacher'
import { lessonRequest, type RequestSeed } from './request'
export type Workspace =
  | { page: 'shelf' }
  | { page: 'connect'; id: string }
  | { page: 'create'; seed: RequestSeed; fromChat?: boolean }
  | { page: 'review'; id: string; clip?: Blob; fresh?: boolean; looks?: import('./movement').CloseLook[] }
export const useWorkspace = create<{ screen?: Workspace }>(() => ({}))
export function openWorkshop(screen?: Workspace) {
  if (screen && !useWorkspace.getState().screen) {
    if (capture.busy) {
      notify('Finish your take before opening a lesson.')
      return
    }
    stopSpeech()
    stopEverything()
    panel()
  }
  useWorkspace.setState({ screen })
}
export const myLessons = () => openWorkshop({ page: 'shelf' })
export const reviewStudy = (id: string) => openWorkshop({ page: 'review', id })
export const newStudy = (text = '', fromChat = false) =>
  openWorkshop({ page: 'create', seed: lessonRequest(text, true)!, fromChat })
