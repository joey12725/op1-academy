import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import './components/studio.css'
import './components/collections.css'
import './components/responsive.css'
import './studio/labs.css'
import { App } from './App'
import { restoreLibrary } from './instrument/factory'
import { refreshProjects } from './studio/projects'
import { restoreLessons } from './lessons/shelf'
import { restoreTakes } from './lib/progress'
import { notify } from './lib/ui'

window.addEventListener('journal-write-failed', () =>
  notify('This browser could not save your lesson progress. Check site storage and export your work.'),
)
async function start() {
  try {
    await restoreLibrary()
  } catch {
    notify('Could not open the imported sounds. Academy sounds are still available.')
  }
  try {
    await restoreLessons()
  } catch {
    notify('Some personal lessons could not be opened. Check site storage or restore a backup.')
  }
  try {
    await refreshProjects()
  } catch {
    notify('Could not open the sketch library. Check site storage or restore a backup.')
  }
  try {
    await restoreTakes()
  } catch {
    notify('This browser could not open your take library. Download new recordings before closing.')
  }
  createRoot(document.getElementById('root')!).render(<App />)
}
void start()
