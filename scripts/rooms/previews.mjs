// Capture the actual WebGL scenes on the local Vite dev server. These small
// images are for the picker and the 2D fallback. No live frame uses a mural.
import { chromium } from '@playwright/test'
import { existsSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
const output = fileURLToPath(new URL('../../public/places/', import.meta.url))
const port = Number(process.env.PORT || 4317)
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } })
  page.on('pageerror', (e) => console.error(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.error(msg.text().slice(0, 200))
  })
  const url = 'http://127.0.0.1:' + port
  // A blank page on the same origin keeps the studio and the teacher offline.
  await page.route(url + '/room-previews', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Room capture</title>' }),
  )
  await page.goto(url + '/room-previews')
  const ids = await page.evaluate(async () => {
    const { places } = await import('/src/instrument/places.ts')
    return Object.keys(places).filter((name) => name !== 'void')
  })
  for (const id of ids) {
    const result = await page.evaluate(async (place) => {
      const { roomFor } = await import('/src/instrument/room.ts')
      const { placeView } = await import('/src/instrument/roomCamera.ts')
      const path = (await (await fetch('/src/instrument/room.ts')).text()).match(
        /from ['"]([^'"]*\/three\.js[^'"]*)['"]/,
      )[1]
      const three = await import(path)
      const canvas = document.createElement('canvas')
      const renderer = new three.WebGLRenderer({ canvas, preserveDrawingBuffer: true, antialias: true })
      const scene = new three.Scene(),
        camera = new three.PerspectiveCamera(32, 1, 3, 420)
      let ready
      const art = new Promise((resolve) => {
        ready = resolve
      })
      const set = roomFor(scene, ready)
      set.set(place)
      await art
      if (!scene.children.length) throw new Error('Could not load ' + place)
      renderer.setSize(1472, 884)
      const state = { yaw: place === 'flight' ? -0.198 : 0, pitch: 0.36, zoom: 1 }
      placeView(camera, place, state, 1472 / 884)
      set.advance(0)
      renderer.render(scene, camera)
      const fallback = canvas.toDataURL('image/webp', 0.91)
      set.release()
      renderer.dispose()
      renderer.forceContextLoss()
      const { createModel } = await import('/src/instrument/model.ts')
      const mini = document.createElement('canvas')
      mini.dataset.place = place
      const gl = mini.getContext('webgl2', { preserveDrawingBuffer: true, antialias: true })
      let done
      const loaded = new Promise((resolve) => {
        done = resolve
      })
      const model = createModel(mini, gl, done)
      model.resize(272, 162)
      const draw = () =>
        model.update(
          { marks: new Map(), lit: [], pressed: new Set(), gestures: [], pitch: 0.36, yaw: 0, zoom: 1 },
          740,
          0.05,
        )
      draw()
      await loaded
      draw()
      const thumb = mini.toDataURL('image/webp', 0.91)
      model.destroy()
      return { thumb, fallback }
    }, id)
    for (const [key, data] of Object.entries(result)) {
      if (!data.startsWith('data:image/webp;base64,')) throw new Error('No WebP encoder')
      const bytes = Buffer.from(data.split(',')[1], 'base64')
      writeFileSync(resolve(output, key === 'thumb' ? 'thumbs' : '', id + '.webp'), bytes)
    }
    console.log(id)
  }
} finally {
  await browser.close()
}
