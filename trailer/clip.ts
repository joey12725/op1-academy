import * as T from 'three'

// Measure the skinned hands exactly as filmed. All depths are millimetres on a
// real hand: how far skin of one part lies inside another part.
type Camera = T.PerspectiveCamera
export type Clash = {
  hands: number // left hand inside the right, or the reverse
  fingers: number // one finger inside another finger of the same hand
  pair: string
  fold: number // square millimetres of skin turned inside out
  bend: number // sharpest joint, in degrees
  joint: string
  seen: boolean
  count: number
}
type Rest = {
  index: ArrayLike<number>
  digit: Int8Array
  link: number[][]
}
const rests = new WeakMap<T.BufferGeometry, Rest>()
function rest(mesh: T.SkinnedMesh): Rest {
  const g = mesh.geometry
  const known = rests.get(g)
  if (known) return known
  const n = g.attributes.position.count
  const digit = new Int8Array(n).fill(-1)
  const names = ['thumb', 'index', 'middle', 'ring', 'little']
  const owner = mesh.skeleton.bones.map((b) => names.findIndex((d) => b.name.startsWith(d)))
  for (let i = 0; i < n; i++) {
    const sum = [0, 0, 0, 0, 0]
    for (let j = 0; j < 4; j++) {
      const d = owner[g.attributes.skinIndex.getComponent(i, j)]
      if (d >= 0) sum[d] += g.attributes.skinWeight.getComponent(i, j)
    }
    const best = sum.indexOf(Math.max(...sum))
    // Skin of the finger itself, past the web between two knuckles.
    if (sum[best] > 0.93) digit[i] = best
  }
  const value = { index: g.index!.array, digit, link: [] }
  rests.set(g, value)
  return value
}
type Skin = Rest & {
  p: Float32Array
  n: Float32Array
  rigid: Float32Array
  mesh: T.SkinnedMesh
  unit: number
}
const m4 = new T.Matrix4()
function deform(mesh: T.SkinnedMesh): Skin {
  const g = mesh.geometry
  const { position, normal, skinIndex, skinWeight } = g.attributes
  const count = position.count
  const p = new Float32Array(count * 3),
    n = new Float32Array(count * 3),
    rigid = new Float32Array(count * 3)
  // Bones relative to the group, so a mirrored hand keeps its orientation.
  const back = mesh.parent!.matrixWorld.clone().invert()
  const mats = mesh.skeleton.bones.map((b, i) =>
    m4
      .copy(back)
      .multiply(b.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[i])
      .multiply(mesh.bindMatrix)
      .toArray(),
  )
  const m = new Float64Array(12)
  for (let i = 0; i < count; i++) {
    m.fill(0)
    for (let j = 0; j < 4; j++) {
      const w = skinWeight.getComponent(i, j)
      if (!w) continue
      const s = mats[skinIndex.getComponent(i, j)]
      for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 3 + r] += w * s[c * 4 + r]
    }
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const a = normal.getX(i),
      b = normal.getY(i),
      d = normal.getZ(i)
    for (let r = 0; r < 3; r++) {
      p[i * 3 + r] = m[r] * x + m[3 + r] * y + m[6 + r] * z + m[9 + r]
      rigid[i * 3 + r] = m[r] * a + m[3 + r] * b + m[6 + r] * d
    }
  }
  const { index } = rest(mesh)
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3]
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2]
    const vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2]
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    for (const k of [a, b, c]) {
      n[k] += nx
      n[k + 1] += ny
      n[k + 2] += nz
    }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    n[i] /= l
    n[i + 1] /= l
    n[i + 2] /= l
  }
  const unit = 1000
  return { ...rest(mesh), p, n, rigid, mesh, unit }
}
const cell = 0.008
const tag = (x: number, y: number, z: number) =>
  Math.floor(x / cell) * 73856093 + Math.floor(y / cell) * 19349663 + Math.floor(z / cell) * 83492791
function grid(s: Skin, use: (i: number) => boolean, closed = false) {
  const map = new Map<number, number[]>()
  for (let i = 0; i < s.p.length / 3; i++) {
    if (!use(i)) continue
    const k = tag(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2])
    const list = map.get(k)
    if (list) list.push(i)
    else map.set(k, [i])
  }
  // Depth of a point under the closest patch of skin. Points deeper than
  // 24 mm still count, because skin around them is found first.
  return (x: number, y: number, z: number) => {
    let best = Infinity,
      at = -1
    for (let r = 0; r <= 3 && at < 0; r++)
      for (let a = -r - 1; a <= r + 1; a++)
        for (let b = -r - 1; b <= r + 1; b++)
          for (let c = -r - 1; c <= r + 1; c++) {
            const list = map.get(tag(x + a * cell, y + b * cell, z + c * cell))
            if (!list) continue
            for (const i of list) {
              const d = (s.p[i * 3] - x) ** 2 + (s.p[i * 3 + 1] - y) ** 2 + (s.p[i * 3 + 2] - z) ** 2
              if (d < best) {
                best = d
                at = i
              }
            }
          }
    if (at < 0) return 0
    const depth = -(
      (x - s.p[at * 3]) * s.n[at * 3] +
      (y - s.p[at * 3 + 1]) * s.n[at * 3 + 1] +
      (z - s.p[at * 3 + 2]) * s.n[at * 3 + 2]
    )
    // Below real skin the closest point lies straight along its normal. At
    // the open base of a finger it lies off to the side.
    return closed || best - depth * depth < Math.max(0.0008 ** 2, (0.35 * depth) ** 2) ? depth : 0
  }
}
export function clash(parent: T.Object3D, cam: Camera): Clash {
  const result: Clash = {
    hands: 0,
    fingers: 0,
    pair: '',
    fold: 0,
    bend: 0,
    joint: '',
    seen: false,
    count: 0,
  }
  parent.updateWorldMatrix(true, true)
  cam.updateMatrixWorld()
  const view = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
  const skins: Skin[] = []
  parent.traverseVisible((o) => {
    if ((o as T.SkinnedMesh).isSkinnedMesh && o.name.endsWith('Hand'))
      skins.push(deform(o as T.SkinnedMesh))
  })
  result.count = skins.length
  const q = new T.Vector3()
  const world = (s: Skin, i: number) =>
    q.set(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]).applyMatrix4(s.mesh.parent!.matrixWorld)
  const inFrame = (s: Skin, i: number) => {
    world(s, i).applyMatrix4(view)
    return Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && q.z < 1
  }
  if (skins.length === 2)
    for (const [a, b] of [skins, [...skins].reverse()]) {
      const depth = grid(b, () => true, true)
      const to = b.mesh.parent!.matrixWorld.clone().invert()
      for (let i = 0; i < a.p.length / 3; i += 2) {
        world(a, i).applyMatrix4(to)
        const d = depth(q.x, q.y, q.z) * 1000
        if (d > 0.3 && inFrame(a, i)) {
          result.seen = true
          result.hands = Math.max(result.hands, d)
        }
      }
    }
  for (const s of skins) {
    const at = (name: string) =>
      s.mesh.skeleton.bones.find((b) => b.name === name)!.getWorldPosition(new T.Vector3())
    for (const d of ['thumb', 'index', 'middle', 'ring', 'little']) {
      const p = [at('wrist'), ...[1, 2, 3].map((k) => at(d + k))]
      p.push(
        s.mesh.skeleton.bones
          .find((b) => b.name === d + '3')!
          .children[0].getWorldPosition(new T.Vector3()),
      )
      for (let k = 1; k < 4; k++) {
        if (d === 'thumb' && k === 1) continue
        const a =
          p[k]
            .clone()
            .sub(p[k - 1])
            .angleTo(p[k + 1].clone().sub(p[k])) *
          (180 / Math.PI)
        if (a > result.bend) {
          result.bend = a
          result.joint = d + k
        }
      }
    }
    for (let f = 0; f < 5; f++) {
      const depth = grid(s, (i) => s.digit[i] === f)
      for (let i = 0; i < s.digit.length; i += 2) {
        if (s.digit[i] < 0 || s.digit[i] === f) continue
        const d = depth(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]) * 1000
        if (d > result.fingers && d < 14 && inFrame(s, i)) {
          result.fingers = d
          result.pair = Math.min(f, s.digit[i]) + 1 + '-' + (Math.max(f, s.digit[i]) + 1)
        }
      }
    }
    for (let t = 0; t < s.index.length; t += 3) {
      const [a, b, c] = [s.index[t] * 3, s.index[t + 1] * 3, s.index[t + 2] * 3]
      const u = [0, 1, 2].map((k) => s.p[b + k] - s.p[a + k]),
        v = [0, 1, 2].map((k) => s.p[c + k] - s.p[a + k])
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      if (n[0] * s.rigid[a] + n[1] * s.rigid[a + 1] + n[2] * s.rigid[a + 2] < 0 && inFrame(s, a / 3))
        result.fold += (Math.hypot(n[0], n[1], n[2]) / 2) * 1e6
    }
  }
  return result
}
