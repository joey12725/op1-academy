// The Tools clock is virtual and is never written to the operating system.
export function turnToolClock(now: Date, dial: number, steps: number) {
  const next = new Date(now)
  if (dial === 0) {
    // Clamp the last day when the new month is shorter. Using setMonth
    // without resetting to the 1st skips February from January 31.
    const wanted = next.getDate()
    next.setMonth(next.getMonth() + steps, 1)
    const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
    next.setDate(Math.min(wanted, last))
  }
  if (dial === 1) next.setDate(next.getDate() + steps)
  if (dial === 2) next.setHours(next.getHours() + steps)
  if (dial === 3) next.setMinutes(next.getMinutes() + steps)
  return next
}
export function clockAxis(i: number, month: number): [number, number] {
  if (i === 0) return [1, 12]
  if (i === 1) return [1, new Date(2026, month, 0).getDate()]
  return [0, i === 2 ? 23 : 59]
}
