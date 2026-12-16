// Index exact, half-open frame ranges. A block touching the next drum must
// never contribute its attack to the end marker of this slice.
const size = 32
const peaks = new WeakMap<Float32Array, Float32Array>()
export function peakReader(signal: Float32Array) {
  let table = peaks.get(signal)
  if (!table) {
    table = new Float32Array(Math.ceil(signal.length / size))
    for (let n = 0; n < signal.length; n++) {
      const chunk = Math.floor(n / size)
      table[chunk] = Math.max(table[chunk], Math.abs(signal[n]))
    }
    peaks.set(signal, table)
  }
  return (from: number, until: number) => {
    let i = Math.max(0, Math.round(signal.length * from))
    const end = Math.min(signal.length, Math.max(i + 1, Math.round(signal.length * until)))
    let peak = 0
    while (i < end && i % size !== 0) peak = Math.max(peak, Math.abs(signal[i++]))
    while (i + size <= end) {
      peak = Math.max(peak, table[i / size])
      i += size
    }
    while (i < end) peak = Math.max(peak, Math.abs(signal[i++]))
    return peak
  }
}
