import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { type Place, type Setting, places } from './places'
import { furnish } from './roomObjects'

// Coordinates share the instrument's scale (a white key is about 15 mm).
// The feet reach y=-.564. The instrument shadow sits just above the tabletop.
export const tableY = -0.568
const far = -4.73
const m = Math
const smooth = (v: number) => {
  const n = m.min(1, m.max(0, v))
  return n * n * (3 - 2 * n)
}
const band = (x: number, a: number, b: number, feather = 0.03) =>
  smooth((x - a) / feather) * smooth((b - x) / feather)

// Extra distance along the reference viewing ray. Recesses, upholstery,
// glass, foliage and window trim separate in depth as the player looks around.
// u, v address the illustration with v=1 at the top of the rear wall.
function carving(place: Setting, u: number, v: number) {
  const rim = smooth(v / 0.15)
  switch (place) {
    case 'flight': {
      const wing = m.max(0, 0.223 - u)
      const frame = band(u, 0.222, 1) * band(v, 0.1, 1.2)
      const pocket = band(u, 0.283, 0.94) * band(v, 0.115, 0.32, 0.018)
      const sky = 1 - smooth((m.hypot((u - 0.023) / 0.107, (v - 0.8) / 0.607) - 0.97) / 0.084)
      return rim * (frame * 0.54 + pocket * 0.39 - sky * 0.41 + wing * 12)
    }
    case 'desk':
      return (
        rim *
        (band(u, 0, 0.19) * 1.02 +
          band(u, 0.71, 1) * 0.78 -
          band(u, 0.18, 0.79) * 0.85 +
          band(u, 0.313, 0.357, 0.012) * 0.6)
      )
    case 'cafe':
      return rim * (band(u, 0.0, 0.215) * 1.26 + band(u, 0.79, 1) * 0.94 - band(u, 0.208, 0.82) * 0.92)
    case 'cabin':
      return rim * (band(u, 0.78, 0.992) * 0.88 - band(u, 0.227, 0.781) * 1.21)
    case 'train':
      return (
        rim * (band(v, 0.0, 0.15, 0.05) * 0.46 - band(u, 0.036, 0.962) * smooth((v - 0.16) * 16) * 1.05)
      )
    case 'pool':
      return rim * (band(u, 0.08, 0.22) * 0.44 + band(u, 0.74, 0.89) * 0.36 - 0.39 * v)
    case 'picnic':
    case 'garden':
    case 'sea':
    case 'roof':
      return rim * (0.42 * (band(u, 0, 0.155) + band(u, 0.84, 1)) - 0.83 * v)
    case 'orbit':
    case 'canyon':
    case 'reef':
      return -rim * band(u, 0.08, 0.92, 0.06) * 0.97
    case 'records':
      return rim * (band(u, 0.12, 0.3) * 0.66 + band(u, 0.62, 0.81) * 0.57)
    case 'greenhouse':
      return rim * (0.25 + 0.36 * m.sin(u * 19 + v * 3))
  }
}

type Vertex = [x: number, y: number, z: number, u: number, v: number, shade?: number | T.Color]
// Build the painted meshes in world space. Texture coordinates are shared
// across facing surfaces, so orbiting the camera also rotates the grain,
// the joints between panels and the projected contact shadows.
function sheet(
  parent: T.Group,
  material: T.Material,
  nx: number,
  ny: number,
  point: (x: number, y: number) => Vertex,
) {
  const pos: number[] = [],
    uvs: number[] = [],
    index: number[] = [],
    light: number[] = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const [x, y, z, u, v, l = 1] = point(i / nx, j / ny)
      pos.push(x, y, z)
      uvs.push(u, 1 - v)
      if (typeof l === 'number') light.push(l, l, l)
      else light.push(l.r, l.g, l.b)
      if (i && j) {
        const k = j * (nx + 1) + i
        index.push(k - nx - 2, k - nx - 1, k - 1, k - 1, k - nx - 1, k)
      }
    }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new T.Float32BufferAttribute(light, 3))
  geometry.setIndex(index)
  parent.add(new T.Mesh(geometry, material))
}

function wall(parent: T.Group, material: T.Material, place: Setting) {
  const plane = place === 'flight'
  const width = plane ? 25.3 : 25
  const ox = plane ? -0.9 : 0
  const edge = places[place].edge
  function vertex(u: number, v: number): Vertex {
    const lift = carving(place, u, v)
    const x = ox + (u - 0.5) * width
    const h = tableY + 4.26 * v + lift * 0.936
    const z = far - 2.66 * v + lift * 0.352
    return [x, h, z, u, edge * (1 - v) + 0.001 * v]
  }
  // Setting-specific silhouettes in front of an illustrated panorama.
  sheet(parent, material, 112, 36, vertex)
  const surround = surrounds[place]
  const scenery = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })
  for (const right of [false, true]) {
    const end = right ? 1 : 0
    const boundary = (f: number, v: number): Vertex => {
      const [x, y, z] = vertex(end, v)
      const dist = f * 100
      const shade = outdoors.has(place) ? 1 : 1 - 0.44 * smooth(dist / 25)
      const u = end + (dist * (right ? 1 : -1)) / width
      const colour = new T.Color(surround[0]).lerp(new T.Color(surround[1]), v).multiplyScalar(shade)
      return [
        x + dist * (right ? 1 : -1),
        y,
        z,
        u,
        edge * (1 - v) + 0.001 * v,
        outdoors.has(place) ? shade : colour,
      ]
    }
    sheet(parent, outdoors.has(place) ? material : scenery, 18, 36, boundary)
  }
  // A real header over an illustrated window, or open sky over the
  // distant horizon. No reflected windows and no stretching edge pixels.
  sheet(parent, scenery, 182, 12, (f, g) => {
    const u = (f - 0.5) * 4 + 0.5
    const [x, y, z] = vertex(m.max(0, m.min(1, u)), 1)
    const side = u < 0 ? u : u > 1 ? u - 1 : 0
    const fade = smooth(g * 2.4)
    const colour = new T.Color(surround[1]).lerp(new T.Color(surround[2]), fade)
    const shade = outdoors.has(place) ? 1 : 1 - 0.44 * smooth((m.abs(side) * width) / 25)
    return [x + side * width, y + g * 18, z - g * 42, 0, 0, colour.multiplyScalar(shade)]
  })
  if (!outdoors.has(place)) frameWindow(parent, place, width, ox)
}

const outdoors = new Set<Setting>(['sea', 'pool', 'picnic', 'roof', 'garden'])
const surrounds: Record<Setting, [number, number, number]> = {
  desk: [0x583930, 0x242139, 0x101838],
  flight: [0x4a485d, 0x24243e, 0x14172c],
  cabin: [0x683421, 0x462318, 0x281313],
  cafe: [0x664327, 0x123f31, 0x082523],
  train: [0x213938, 0x093435, 0x061d2d],
  records: [0x8a502c, 0x502513, 0x1b0f09],
  reef: [0x051638, 0x0b2744, 0x031227],
  greenhouse: [0x2c4941, 0x527060, 0x35483d],
  orbit: [0x607087, 0x354068, 0x111a34],
  canyon: [0x975f36, 0xc2874d, 0x843416],
  roof: [0x685285, 0x59264f, 0x12152a],
  garden: [0xffd6c1, 0x88bed5, 0x3982b3],
  sea: [0xe0986b, 0x76c1dc, 0x3d7494],
  picnic: [0x85d2e0, 0x75c0e7, 0x235995],
  pool: [0xbce5ef, 0x7fcddd, 0x528cb8],
}
function frameWindow(g: T.Group, p: Setting, width: number, ox: number) {
  const trim = new T.MeshStandardMaterial({ color: surrounds[p][0], roughness: 0.56 })
  const cold = ['orbit', 'train', 'canyon', 'reef', 'flight'].includes(p)
  const edge = new T.MeshStandardMaterial({
    color: cold ? 0x85808a : 0x956746,
    roughness: 0.49,
    metalness: 0.34,
  })
  const piece = (x: number, y: number, z: number, w: number, h: number, d: number, mat: T.Material) => {
    const mesh = new T.Mesh(new RoundedBoxGeometry(w, h, d, 2, m.min(0.085, d / 3)), mat)
    mesh.position.set(x, y, z)
    g.add(mesh)
    return mesh
  }
  const r = 4.26,
    depth = 2.66
  for (const dir of [-1, 1]) {
    const x = ox + dir * (width / 2 + 0.045)
    const offset = carving(p, dir < 0 ? 0 : 1, 0.97)
    if (p === 'flight' && dir < 0) continue
    const beam = piece(
      x,
      tableY + r * 0.5 + offset * 0.936,
      far - depth * 0.5 + offset * 0.352,
      0.46,
      m.hypot(r, depth) + 0.53,
      0.44,
      trim,
    )
    beam.rotation.x = -m.atan2(depth, r)
    const inner = piece(x - dir * 0.211, beam.position.y, beam.position.z + 0.15, 0.076, 5.36, 0.135, edge)
    inner.rotation.x = beam.rotation.x
  }
  if (p === 'flight') {
    // The window recess turns down the cabin side next to the passenger.
    // The tray is hinged to the seat ahead. Armrests run along its sides.
    const cushion = new T.MeshStandardMaterial({ color: 0x454063, roughness: 0.98 })
    const shell = new T.MeshStandardMaterial({ color: 0xb4999c, roughness: 0.56 })
    piece(-13.68, -1.61, 6.2, 0.63, 5.7, 17.8, shell)
    piece(-12.41, -1.29, 6.42, 1.45, 1.23, 13.64, cushion)
    piece(12.42, -1.29, 6.42, 1.45, 1.23, 13.64, cushion)
    piece(0.1, -3.52, 6, 25, 0.44, 28, cushion)
    for (const side of [-1, 1]) {
      piece(side * 12.5, -0.79, 2.79, 1.25, 0.2, 5.34, edge)
      piece(side * 11.53, -0.926, -2.9, 0.36, 0.5, 4.37, shell)
    }
  } else {
    for (const dir of [-1, 1]) {
      piece(
        ox + dir * (width * 0.5 + 1.86),
        tableY + r / 2,
        far - depth / 2,
        0.13,
        5.12,
        0.19,
        trim,
      ).rotation.x = -m.atan2(depth, r)
    }
  }
  piece(ox, tableY + r, far - depth, 53, 0.42, 0.52, trim)
  piece(ox, tableY + r + 0.21, far - depth - 0.14, 53, 0.09, 0.14, edge)
}
function table(group: T.Group, material: T.Material, place: Setting) {
  const plane = place === 'flight'
  const w = plane ? 22.35 : 180
  const x = plane ? 0.25 : 0
  const depth = plane ? 13.75 : 93
  const edge = places[place].edge
  // A folded tray has real sides, front lip and hinges. Other surfaces run
  // beyond the controls, including when looking down a long picnic bench.
  if (plane) {
    const shell = new T.Mesh(
      new RoundedBoxGeometry(w + 0.24, 0.53, depth + 0.22, 4, 0.21),
      new T.MeshStandardMaterial({ color: 0xb9adc5, roughness: 0.72 }),
    )
    shell.position.set(x, tableY - 0.269, far + depth / 2)
    group.add(shell)
    const floor = new T.Mesh(new T.PlaneGeometry(190, 190), new T.MeshBasicMaterial({ color: 0x242335 }))
    floor.rotation.x = -m.PI / 2
    floor.position.y = tableY - 3.2
    group.add(floor)
  }
  const crop =
    place === 'cafe'
      ? 0.34
      : place === 'desk'
        ? 0.315
        : place === 'picnic'
          ? 0.355
          : place === 'pool'
            ? 0.326
            : plane
              ? 0.723
              : edge + 0.024
  sheet(group, material, 1, plane ? 1 : 10, (u, v) => {
    const dist = depth * v
    return [
      x + (u - 0.5) * w,
      tableY,
      far + dist,
      plane ? 0.08 + 0.85 * u : 0.5 + ((u - 0.5) * w) / 26,
      crop + (plane ? v : 1 - m.abs(((dist / 9.3) % 2) - 1)) * (0.997 - crop),
    ]
  })
}

export function makeSetting(place: Setting, texture: T.Texture) {
  const group = new T.Group()
  group.name = 'Environment · ' + place
  texture.colorSpace = T.SRGBColorSpace
  texture.wrapS = T.MirroredRepeatWrapping
  texture.anisotropy = 4
  const mural = new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide, vertexColors: true })
  if (outdoors.has(place)) {
    // Blend the open top of the projection into sky. A zoomed-out view
    // can see well above the crop, especially from directly overhead.
    mural.onBeforeCompile = (shader) => {
      shader.uniforms.skyTone = { value: new T.Color(surrounds[place][1]) }
      shader.uniforms.fadeStart = { value: 1 - places[place].edge * 0.2 }
      shader.fragmentShader =
        'uniform vec3 skyTone;uniform float fadeStart;\n' +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,skyTone,smoothstep(fadeStart,0.998,vMapUv.y));',
        )
    }
  }
  wall(group, mural, place)
  table(group, mural, place)
  const dressing = new T.Group()
  dressing.position.set(0, tableY, 0)
  group.add(dressing)
  furnish(dressing, place, texture)
  return group
}

// Release the old geometry, maps and materials as soon as the player swaps
// locations. A delayed image callback must never restore an earlier room.
export function roomFor(scene: T.Scene, invalidate: () => void) {
  let current: Place = 'void',
    art: T.Texture | undefined,
    group: T.Group | undefined
  function clear() {
    if (!group) return
    scene.remove(group)
    const mats = new Set<T.Material>()
    const maps = new Set<T.Texture>()
    group.traverse((item) => {
      if (!(item instanceof T.Mesh)) return
      item.geometry.dispose()
      for (const mat of Array.isArray(item.material) ? item.material : [item.material]) {
        mats.add(mat)
        if (mat.map) maps.add(mat.map)
      }
    })
    mats.forEach((m) => m.dispose())
    maps.forEach((t) => t.dispose())
    group = undefined
  }
  return {
    set(place: Place) {
      if (place === current) return
      current = place
      this.release()
      if (place === 'void') return
      art = new T.TextureLoader().load('/places/' + place + '.webp', (img) => {
        if (art !== img) {
          img.dispose()
          return
        }
        group = makeSetting(place, img)
        scene.add(group)
        invalidate()
      })
    },
    release() {
      if (!group) art?.dispose()
      clear()
      art = undefined
    },
  }
}
