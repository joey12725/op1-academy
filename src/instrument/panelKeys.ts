import { shortcutKeys } from '../lib/music'

export function panelShortcut(code: string) {
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'shift'
  if (code === 'ArrowRight') return 'right'
  if (code === 'ArrowLeft') return 'left'
  const name = code === 'Semicolon' ? ';' : code.replace(/^(Key|Digit)/, '')
  const i = shortcutKeys.indexOf(name)
  if (i !== -1) return 'n' + i
}
