import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { type Setting, places } from './places'

const pt = (group: T.Group, x: number, z: number, angle = 0) => {
  const piece = new T.Group()
  piece.position.set(x, 0, z)
  piece.rotation.y = angle
  group.add(piece)
  return piece
}
function solid(
  parent: T.Group,
  geometry: T.BufferGeometry,
  color: number,
  x: number,
  y: number,
  z: number,
) {
  const object = new T.Mesh(geometry, new T.MeshStandardMaterial({ color, roughness: 0.68 }))
  object.position.set(x, y, z)
  parent.add(object)
  return object
}
function block(
  g: T.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  r: number,
  color: number,
) {
  return solid(g, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), color, x, y, z)
}
function ring(g: T.Group, x: number, y: number, z: number, r: number, t: number, color: number) {
  const item = solid(g, new T.TorusGeometry(r, t, 8, 36), color, x, y, z)
  item.rotation.x = -Math.PI / 2
  return item
}
function softShadow(g: T.Group, w: number, d: number) {
  const size = 64
  const shade = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const r = Math.hypot((i % size) - 31.5, Math.floor(i / size) - 31.5) / 32
    shade[i * 4 + 3] = Math.round(91 * Math.min(1, Math.max(0, 1 - r) * 2.4) ** 1.95)
  }
  const tex = new T.DataTexture(shade, size, size)
  tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  const shadow = new T.Mesh(
    new T.PlaneGeometry(w, d),
    new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  )
  shadow.rotation.x = -Math.PI / 2
  shadow.position.set(0.06, 0.009, 0.08)
  g.add(shadow)
}
function cup(g: T.Group, colour: number) {
  softShadow(g, 6.9, 6.4)
  solid(g, new T.CylinderGeometry(2.01, 1.92, 0.13, 40), 0x9c633a, 0, 0.075, 0)
  solid(g, new T.CylinderGeometry(1.67, 1.25, 2.46, 48), colour, 0, 1.39, 0)
  ring(g, 0, 2.62, 0, 1.62, 0.07, 0xfff8e3)
  solid(g, new T.CylinderGeometry(1.57, 1.57, 0.04, 48), 0x432419, 0, 2.59, 0)
  ring(g, 0, 2.623, 0, 1.44, 0.048, 0xb36d39)
  ring(g, -1.71, 1.44, 0, 0.79, 0.138, colour).rotation.x = 0
}
function pencil(g: T.Group, x: number, z: number, angle: number, color: number) {
  const part = pt(g, x, z, angle)
  softShadow(part, 0.86, 9.9)
  const rod = (r: number, r2: number, len: number, col: number, at: number) => {
    solid(part, new T.CylinderGeometry(r, r2, len, 8), col, 0, 0.175, at).rotation.x = Math.PI / 2
  }
  rod(0.157, 0.157, 6.24, color, 0)
  rod(0.157, 0.043, 0.63, 0xf1ca98, -3.43)
  rod(0.043, 0.002, 0.15, 0x1c2637, -3.82)
  rod(0.164, 0.164, 0.33, 0x9c9888, 3.2)
  rod(0.148, 0.148, 0.26, 0xf48e82, 3.49)
}
function sleeve(g: T.Group, texture: T.Texture, edge: number) {
  softShadow(g, 8.2, 7.5)
  block(g, 0, 0.043, 0, 6.6, 0.069, 4.8, 0.029, 0xf9efd7)
  const geo = new T.PlaneGeometry(6.22, 4)
  const uv = geo.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.1 + uv.getX(i) * 0.8, 1 - edge + edge * uv.getY(i))
  const card = new T.Mesh(geo, new T.MeshBasicMaterial({ map: texture }))
  card.rotation.x = -Math.PI / 2
  card.position.set(0, 0.083, -0.18)
  g.add(card)
}
function tape(g: T.Group, accent: number) {
  softShadow(g, 9, 6)
  block(g, 0, 0.37, 0, 6.48, 0.69, 4.02, 0.13, 0x292832)
  block(g, 0, 0.745, -0.33, 5.97, 0.07, 2.91, 0.035, 0xeadebb)
  block(g, 0, 0.8, 0.42, 6, 0.02, 0.99, 0.01, accent)
  block(g, 0, 0.83, 0, 4.26, 0.045, 1.12, 0.02, 0x3c3333)
  block(g, 0, 0.872, 0, 1.46, 0.04, 0.62, 0.018, 0xac977a)
  for (const dx of [-1.4, 1.4]) {
    solid(g, new T.CylinderGeometry(0.466, 0.47, 0.092, 32), 0x101823, dx, 0.86, 0)
    ring(g, dx, 0.913, 0, 0.338, 0.076, 0xefe8d1)
  }
  for (const dz of [-1.38, -1.09]) block(g, 0, 0.79, dz, 5.26, 0.014, 0.047, 0.004, 0x866c5c)
}
function vinyl(g: T.Group) {
  softShadow(g, 11, 11)
  solid(g, new T.CylinderGeometry(5.5, 5.5, 0.13, 68), 0x141523, 0, 0.08, 0)
  for (const r of [2.1, 2.84, 3.9, 4.25, 5.2]) ring(g, 0, 0.148, 0, r, 0.021, 0x2f2d3c)
  solid(g, new T.CylinderGeometry(1.94, 1.94, 0.04, 48), 0xf3a246, 0, 0.15, 0)
  solid(g, new T.CylinderGeometry(0.22, 0.22, 0.04, 12), 0x151e26, 0, 0.18, 0)
}
function book(g: T.Group, cover: number) {
  softShadow(g, 11, 14)
  block(g, 0, 0.075, 0, 7.15, 0.15, 9.4, 0.06, cover)
  block(g, 0, 0.54, 0, 7.05, 0.84, 9.21, 0.16, 0xebdfc3)
  block(g, 0, 1.03, 0, 7.15, 0.16, 9.4, 0.08, cover)
  block(g, 2.74, 1.132, 0, 0.26, 0.056, 9.41, 0.025, 0x3d3644)
  block(g, 1.63, 0.97, 4.91, 0.31, 0.05, 1.27, 0.02, 0xd9813d)
}
function sprig(g: T.Group, blossom: boolean) {
  softShadow(g, 3, 7.2)
  const stem = solid(g, new T.CylinderGeometry(0.023, 0.043, 6.3, 7), 0x596742, 0, 0.078, 0)
  stem.rotation.x = -Math.PI / 2
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1
    const petal = blossom && i > 4
    const leaf = solid(
      g,
      new T.SphereGeometry(1, 12, 8),
      petal ? 0xeea9b3 : i % 3 === 0 ? 0x739943 : 0x506e40,
      side * 0.47 * (petal ? 0.7 : 1),
      0.19,
      2.3 - i * 0.601,
    )
    leaf.scale.set(petal ? 0.285 : 0.32, 0.09, petal ? 0.53 : 0.82)
    leaf.rotation.y = -side * (0.66 + (i % 3) * 0.115)
    leaf.rotation.z = side * 0.28
  }
}
function rail(g: T.Group, p: Setting) {
  const color = p === 'train' ? 0x9b7556 : p === 'orbit' ? 0xbccbd9 : p === 'roof' ? 0x667489 : 0x35465b
  block(g, 0, 0.052, -4.65, 65, 0.11, 0.21, 0.042, color)
  for (const dx of [-10.27, -8.35, 8.35, 10.27]) {
    const screw = solid(g, new T.CylinderGeometry(0.057, 0.057, 0.035, 10), 0x363745, dx, 0.112, -4.65)
    screw.rotation.y = dx * 0.5
  }
}

export function furnish(g: T.Group, place: Setting, texture: T.Texture) {
  switch (place) {
    case 'desk':
      tape(pt(g, 13.6, 8.56, 0.27), 0xe4613e)
      pencil(g, -10.48, 0.05, 0.184, 0xf1a02a)
      break
    case 'picnic':
      sleeve(pt(g, -12.63, -1.15, 0.22), texture, places.picnic.edge)
      sprig(pt(g, 11.3, 3.9, 0.24), false)
      break
    case 'flight':
      for (const x of [-10.89, 11.38]) block(g, x, 0.027, 2.13, 0.124, 0.12, 13.37, 0.058, 0xaaa1b5)
      block(g, 0.25, 0.027, -4.67, 22.4, 0.12, 0.126, 0.055, 0xc3b3bd)
      for (const x of [-5.1, 8.1]) {
        const hinge = solid(g, new T.CylinderGeometry(0.079, 0.079, 1.84, 16), 0x817886, x, 0.06, -4.68)
        hinge.rotation.z = Math.PI / 2
      }
      break
    case 'pool':
      // Low, folded bands of a beach towel clear the playing surface.
      {
        const towel = pt(g, -13.45, 2.39, 0.135)
        softShadow(towel, 8.8, 14)
        for (let i = 0; i < 3; i++)
          block(towel, 0, 0.203 + i * 0.36, 0.1 * i, 6.09 - i * 0.17, 0.397, 10, 0.18, 0x28b3be)
        for (const dz of [-2.92, -2.64, 2.52, 2.83])
          block(towel, 0, 1.117, dz, 5.54, 0.027, 0.14, 0.01, 0xfffcde)
      }
      break
    case 'cafe':
      book(pt(g, -13.75, 3.8, -0.174), 0x2e5850)
      pencil(g, 10.12, 3.45, 0.02, 0x393a42)
      break
    case 'cabin':
      cup(pt(g, -12.03, -1.46, 1.85), 0x935232)
      break
    case 'train':
      rail(g, place)
      book(pt(g, -14.6, 2.29, -0.2), 0x76392c)
      break
    case 'roof':
      rail(g, place)
      tape(pt(g, -13.55, -1.9, -0.13), 0x2a9dba)
      break
    case 'garden':
      sprig(pt(g, -10.94, -0.1, -0.081), true)
      break
    case 'greenhouse':
      sprig(pt(g, 10.74, 3.2, 0.06), false)
      book(pt(g, -14.55, 1.53, 0.08), 0x8c5032)
      break
    case 'sea':
      sleeve(pt(g, -12.98, 2.58, 0.31), texture, places.sea.edge)
      break
    case 'records':
      vinyl(pt(g, -15.37, 1.12))
      break
    case 'orbit':
    case 'reef':
      rail(g, place)
      break
    case 'canyon':
      cup(pt(g, -11.94, -1.23, 1.33), 0x235269)
      break
  }
}
