// Encode only the frames selected by the tab reader. Do not block scrolling,
// transport controls or the next video callback on a synchronous JPEG readback.
import { previewDimensions } from './frameSize'
let canvas: OffscreenCanvas | undefined
async function jpeg(frame: VideoFrame) {
  const { width, height } = previewDimensions(frame)
  if (!canvas || canvas.width !== width || canvas.height !== height)
    canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error()
  ctx.drawImage(frame, 0, 0, width, height)
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 })
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

let chain = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<{ frame: VideoFrame; seconds: number }>) => {
  const { frame, seconds } = data
  chain = chain.then(async () => {
    try {
      self.postMessage({ seconds, url: await jpeg(frame) })
    } catch {
      self.postMessage({ seconds, url: '' })
    } finally {
      frame.close()
    }
  })
}
