import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { DoubleSide, Mesh, PerspectiveCamera, Raycaster, Texture, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { asPlace, places, tableY, type Setting } from '../src/instrument/places'
import { placeView } from '../src/instrument/roomCamera'
import { parts } from '../src/instrument/layout'

const rooms: Setting[] = ['flight', 'cafe', 'desk', 'records', 'cabin', 'garden']

it('offers the six local sets and uses the original view for removed settings', () => {
  expect(Object.keys(places)).toEqual(['void', ...rooms])
  for (const value of [
    undefined,
    null,
    '../../file',
    'constructor',
    '__proto__',
    'https://example.com',
    'roof',
    'picnic',
  ])
    expect(asPlace(value)).toBe('void')
  for (const name of rooms) {
    for (const path of ['', 'thumbs/']) {
      const bytes = readFileSync(`public/places/${path}${name}.webp`)
      expect(bytes.toString('ascii', 8, 12)).toBe('WEBP')
    }
  }
})

it.each(rooms)(
  '%s has real surfaces at the feet and leaves the controls visible around the orbit',
  async (place) => {
    const loader = new GLTFLoader()
    // Decode the actual packaged mesh, without a DOM image decoder.
    loader.register(() => ({ name: 'headless', loadTexture: async () => new Texture() }))
    const bytes = readFileSync(`public/places/${place}.glb`)
    const { scene } = await loader.parseAsync(new Uint8Array(bytes).buffer, '')
    scene.position.y = tableY
    scene.updateMatrixWorld()
    const meshes = scene.children.filter((item): item is Mesh => item instanceof Mesh)
    expect(meshes.length).toBeGreaterThan(4)
    const ray = new Raycaster()
    ray.set(new Vector3(0, 3, 0), new Vector3(0, -1, 0))
    expect(ray.intersectObjects(meshes)[0]?.point.y).toBeCloseTo(tableY, 2)
    const camera = new PerspectiveCamera(32, 1, 3, 420)
    // Only objects above the desk and in front of the far edge could obstruct a key.
    const possible: Mesh[] = []
    for (const obj of meshes) {
      const index = obj.geometry.index!,
        position = obj.geometry.getAttribute('position')
      const triangles: number[] = []
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i),
          b = index.getX(i + 1),
          c = index.getX(i + 2)
        if (Math.max(position.getY(a), position.getY(b), position.getY(c)) + obj.position.y + tableY < 0.15)
          continue
        if (Math.max(position.getZ(a), position.getZ(b), position.getZ(c)) + obj.position.z < -3.34)
          continue
        triangles.push(a, b, c)
      }
      if (!triangles.length) continue
      for (const mat of Array.isArray(obj.material) ? obj.material : [obj.material]) mat.side = DoubleSide
      obj.geometry.setIndex(triangles)
      possible.push(obj)
    }
    const hidden = new Set<string>()
    for (const [pitch, yaw] of [
      [0.36, 0],
      [1.18, -0.84],
      [1.18, 0.84],
      [1.18, 0],
      [0.43, 0.52],
      [0.66, -0.69],
    ]) {
      placeView(camera, place, { pitch, yaw, zoom: 1 }, 1.68)
      for (const part of parts) {
        const face = new Vector3(part.x - 8.87, part.type === 'encoder' ? 0.564 : 0.19, part.y - 3)
        const projected = face.clone().project(camera)
        expect(Math.max(Math.abs(projected.x), Math.abs(projected.y))).toBeLessThan(1)
        ray.set(face, camera.position.clone().sub(face).normalize())
        ray.far = face.distanceTo(camera.position)
        if (ray.intersectObjects(possible).length) hidden.add(part.id + ' @ ' + pitch + ' / ' + yaw)
      }
    }
    expect([...hidden]).toEqual([])
  },
  25000,
)
