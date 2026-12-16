// All event times remain in quarter notes. A pulse can be shorter (3/8)
// or longer (dotted quarters in 6/8) without changing source pitch or tempo.
export const meterPattern = /^(?:[1-9]|1[0-6])\/(?:1|2|4|8|16|32|64)$/
const common = { bar: 4, pulse: 1, count: 4, common: true }
export function pulseGrid(meter?: string) {
  if (!meter || meter === '4/4' || !meterPattern.test(meter)) return common
  const [top, bottom] = meter.split('/').map(Number)
  const group = top >= 6 && top % 3 === 0 && bottom >= 8 ? 3 : 1
  return { bar: (top * 4) / bottom, pulse: (group * 4) / bottom, count: top / group, common: false }
}
export function clickPositions(beats: number, lead: number, meter?: string) {
  const { pulse } = pulseGrid(meter)
  const out: number[] = []
  for (let i = -lead; i < beats; i += pulse) out.push(i)
  return out
}
export const silentBar = (beat: number, bar: number) => beat >= bar * 2 && beat < bar * 3
