import { machine } from './machine'
import { screenSettings } from './screenSettings'
import { recentTurn } from './dialTrace'

export function rememberTurns() {
  let pending: { before: ReturnType<typeof screenSettings>; time: number; index: number } | undefined
  const off = machine.actions((a) => {
    pending = undefined
    if (!a.amount || !/^k[0-3]$/.test(a.id) || machine.browser || document.hidden) return
    if (machine.page !== machine.kind && machine.page !== 'mixer') return
    pending = { before: screenSettings(machine), time: a.time, index: Number(a.id[1]) }
  })
  const flush = machine.subscribe(() => {
    const current = pending
    if (!current) return
    pending = undefined
    recentTurn.add(current.index, current.time, current.before, screenSettings(machine))
  })
  return () => {
    off()
    flush()
    recentTurn.clear()
  }
}
