import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { basename, resolve } from 'node:path'
import { createReadStream, createWriteStream, mkdirSync } from 'node:fs'

const root = resolve(import.meta.dirname, '..')
// The trailer films the app's own instrument. These small patches apply to the
// film server only: a free camera, a chosen pixel ratio, an OLED redraw on every
// frame and hands that hold up in a close-up. Nothing under src/ changes.
const film: Plugin = {
  name: 'film',
  enforce: 'pre',
  transform(code, id) {
    const file = /\/src\/instrument\/(model|hands)\.ts$/.exec(id.split('?')[0])?.[1]
    if (!file) return
    const swap = (from: string, to: string) => {
      if (!code.includes(from)) throw new Error(file + '.ts changed, update the trailer patch: ' + from)
      code = code.replace(from, to)
    }
    if (file === 'hands') {
      swap("import { handPose } from './handPose'", "import { handPose, soften } from '/trailer/hands'")
      swap('  const geometry = skin.geometry\n', '  soften(skin)\n  const geometry = skin.geometry\n')
      return code
    }
    swap("import { placeView } from './roomCamera'", "import { placeView } from '/trailer/camera'")
    swap(
      'const quality = Math.min(2.5, Math.max(1.45, window.devicePixelRatio))',
      'const quality = (globalThis as any).filmQuality ?? 1.45',
    )
    swap("if (frame.place !== 'void') {\n      cam = perspective", 'if (true) {\n      cam = perspective')
    swap('placeView(perspective, frame.place, state', 'placeView(perspective, frame.place as any, state')
    swap('t - displayAt > 54', 't !== displayAt')
    swap(
      'for (const ctrl of controls) ctrl.update',
      ';(globalThis as any).filmScene?.({ scene, parent, keyLight, fill, ambient, renderer, printed, T, cam })\n      for (const ctrl of controls) ctrl.update',
    )
    swap('renderer.render(scene, cam)', 'if (!(globalThis as any).filmDry) renderer.render(scene, cam)')
    return code
  },
}
// Pages hand stems and frames to the build scripts through this folder.
const work = process.env.TRAILER_WORK ?? resolve(root, 'trailer/.work')
for (const dir of ['ui', 'frames', 'stills']) mkdirSync(resolve(work, dir), { recursive: true })
const exchange: Plugin = {
  name: 'exchange',
  configureServer(server) {
    server.middlewares.use('/film', (req, res) => {
      const url = new URL(req.url!, 'http://localhost')
      // Names are a file, or a file in the ui, frames or stills folder.
      const name = url.searchParams.get('name') ?? 'unnamed'
      const folder = /^(ui|frames|stills)\//.exec(name)?.[1] ?? ''
      const file = resolve(work, folder, basename(name))
      if (url.pathname === '/save' && req.method === 'POST')
        req.pipe(createWriteStream(file)).on('finish', () => res.end('ok'))
      else
        createReadStream(file)
          .on('error', () => ((res.statusCode = 404), res.end()))
          .pipe(res)
    })
  },
}
export default defineConfig({
  root,
  configFile: false,
  plugins: [film, exchange, react()],
  server: { host: '127.0.0.1', port: 4390, strictPort: true, hmr: false, watch: null },
  cacheDir: resolve(root, 'node_modules/.vite-trailer'),
})
