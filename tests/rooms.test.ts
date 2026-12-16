import { existsSync } from 'node:fs'
import { it, expect } from 'vitest'
import { Raycaster, Vector3, Texture } from 'three'
import { asPlace, places, type Setting } from '../src/instrument/places'
import { makeSetting, tableY } from '../src/instrument/room'
import { parts } from '../src/instrument/layout'

it('defaults to the original view and uses only bundled scenes', () => {
  expect(Object.keys(places)).toHaveLength(16)
  expect(
    [undefined, null, '../../file', 'constructor', '__proto__', 'https://example.com'].map(asPlace),
  ).toEqual(Array(6).fill('void'))
  for (const place in places)
    if (place !== 'void') {
      expect(asPlace(place)).toBe(place)
      for (const dir of ['', 'thumbs/'])
        expect(existsSync('public/places/' + dir + place + '.webp')).toBe(true)
    }
})

it('each set has a tabletop at the feet and keeps the physical controls clear during rotation', () => {
  const ray = new Raycaster()
  for (const k of Object.keys(places)) {
    if (k === 'void') continue
    const scene = makeSetting(k as Setting, new Texture())
    scene.updateMatrixWorld()
    ray.set(new Vector3(0, 3, 0), new Vector3(0, -1, 0))
    expect(ray.intersectObject(scene, true)[0].point.y, k).toBeCloseTo(tableY)
    const hidden: string[] = []
    for (const yaw of [-0.84, 0.84, 0]) {
      const dir = new Vector3(
        Math.sin(yaw) * Math.sin(1.18),
        Math.cos(1.18),
        Math.cos(yaw) * Math.sin(1.18),
      )
      for (const part of parts) {
        ray.set(new Vector3(part.x - 8.87, 0.19, part.y - 3), dir)
        if (ray.intersectObject(scene, true).length) hidden.push(part.id)
      }
    }
    expect(hidden, k).toEqual([])
  }
}, 20000)
