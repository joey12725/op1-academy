import { getBook, setBook } from './progress'
import { newPiece, sessions, challenges, type PiecePlan } from '../course/pieces'
import { navigate, arrangeLoop, ui, useUI } from './ui'
import { machine } from '../instrument/machine'
import { setDesk } from '../studio/state'

export const planTime = (piece: PiecePlan) => 'independent-' + piece.stage
export function editPiece(patch: Partial<PiecePlan>) {
  setBook((b) => ({ piece: b.piece ? { ...b.piece, ...patch } : undefined }))
}
// Snapshot the intended role before an async save. Never replace a deliberate selection.
export function pieceTakeTarget() {
  const { piece, takes } = getBook()
  if (!piece || !useUI.getState().independent) return
  const role = piece.stage === 0 ? 'source' : piece.stage < 3 ? 'material' : 'performance'
  if (takes.some((t) => t.id === piece[role])) return
  return (id: string) => {
    const current = getBook().piece
    if (current?.id === piece.id && current[role] === piece[role]) {
      editPiece({ [role]: id })
      return true
    }
    return false
  }
}
export function openPiece(show = true) {
  const b = getBook()
  if (!b.piece) setBook({ piece: newPiece(b.pieces.length, b.pieces[0]?.next) })
  if (show) {
    navigate('course', { independent: true })
    window.scrollTo(0, 0)
  }
}
export function sessionIdea(p: PiecePlan) {
  return [sessions[p.stage][1], challenges[p.constraint][1], p.move && 'Keep this idea: ' + p.move, p.goal]
    .filter(Boolean)
    .join(' ')
    .slice(0, 490)
}
export function tryPiece(action: 'ear' | 'jam' | 'arrange' | 'record') {
  const { piece: p, takes } = getBook()
  if (!p) return
  const id = action === 'ear' ? p.source : (p.material ?? p.source)
  const source = takes.find((t) => t.id === id)
  const jamIntent = sessionIdea(p)
  if (source) machine.setBpm(source.bpm)
  if (action === 'arrange') {
    arrangeLoop(p.stage === 3 ? 4 : 2, source?.id)
    ui({ independent: true, jamIntent, timer: true })
    return
  }
  const echo = action === 'ear'
  if (!echo && p.constraint === 3) setDesk({ backing: 'chords' })
  const jam = echo ? 'ear' : p.constraint === 6 && action !== 'record' ? 'sample' : 'beat'
  navigate('jam', {
    jam,
    jamIntent,
    timer: true,
    independent: true,
    resume: !echo && action === 'jam' ? source?.id : undefined,
    earTask: echo ? (source?.kind === 'drum' ? 7 : 6) : undefined,
    earSource: echo ? source?.id : undefined,
  })
  if (echo) machine.mode(source?.kind ?? 'synth', true)
}
export function finishPiece() {
  const b = getBook(),
    p = b.piece
  if (!p || !p.performance || !b.takes.some((t) => t.id === p.performance)) return
  const piece = {
    ...p,
    performance: p.performance,
    name: p.name.trim() || 'Piece ' + (b.pieces.length + 1),
    finished: Date.now(),
  }
  const workTime = { ...b.workTime }
  sessions.forEach((_, i) => delete workTime['independent-' + i])
  setBook({ pieces: [piece, ...b.pieces], piece: undefined, workTime })
  navigate('takes')
}
