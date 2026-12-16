// Encode only the frames selected by the tab reader. Do not block scrolling,
// transport controls or the next video callback on a synchronous JPEG readback.
let canvas: OffscreenCanvas | undefined
async function jpeg(image: ImageBitmap) {
  try {
    const { width, height } = image
    if (!canvas || canvas.width !== width || canvas.height !== height)
      canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('bitmaprenderer')
    if (!ctx) throw Error()
    ctx.transferFromImageBitmap(image)
  } finally {
    image.close()
  }
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 })
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

let chain = Promise.resolve()
self.onmessage = ({ data }: MessageEvent<{ image: ImageBitmap; seconds: number }>) => {
  const { image, seconds } = data
  chain = chain.then(async () => {
    try {
      self.postMessage({ seconds, url: await jpeg(image) })
    } catch {
      self.postMessage({ seconds, url: '' })
    }
  })
}
self.postMessage('ready')
