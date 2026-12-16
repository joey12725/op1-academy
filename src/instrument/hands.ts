import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clamp, type Hand } from '../lib/music'
import type { Gesture } from './fingering'
import { byId, canvas, circle } from './layout'
import { useVisual, type Visuals } from './preferences'

const v = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const up = v(0, 1, 0)
const files = new Map<string, Promise<ArrayBuffer>>()
const names = ['thumb', 'index', 'middle', 'ring', 'little']
const restingX = [0.048, 0.024, 0.001, -0.021, -0.046]
const naturalReach = [0.113, 0.136, 0.141, 0.135, 0.123]
function normalTo(dir: T.Vector3, bend: T.Vector3) {
  const n = bend.clone().addScaledVector(dir, -bend.dot(dir))
  return n.lengthSq() < 1e-9 ? v(0, 0, 1) : n.normalize()
}
/** Solve three fixed-length phalanges in the plane of the key and the relaxed knuckle.
 * Flexion at the distal joint follows the intermediate joint. No scaling of finger bones.
 */
export function solveFinger(root: T.Vector3, target: T.Vector3, lengths: number[], bend = up) {
  const [a, b, c] = lengths
  const delta = target.clone().sub(root)
  const dist = clamp(delta.length(), Math.max(0.001, a - b - c + 0.0002), a + b + c - 0.00008)
  const direction = delta.lengthSq() < 1e-12 ? v(0, -0.1, -1).normalize() : delta.normalize()
  const end = root.clone().addScaledVector(direction, dist)
  const tipCurl = Math.acos(clamp((dist ** 2 - a ** 2 - (b + c) ** 2) / (2 * a * (b + c)), -1, 1)) * 0.54
  const span = Math.sqrt(b * b + c * c + 2 * b * c * Math.cos(tipCurl))
  const side = normalTo(direction, bend)
  const adjacent = clamp((a * a + dist * dist - span * span) / (2 * dist), -a, a)
  const first = root
    .clone()
    .addScaledVector(direction, adjacent)
    .addScaledVector(side, Math.sqrt(Math.max(0, a * a - adjacent * adjacent)))
  const toward = end.clone().sub(first).normalize()
  const top = normalTo(toward, side)
  const rise = clamp((b * b + span * span - c * c) / (2 * span), -b, b)
  const second = first
    .clone()
    .addScaledVector(toward, rise)
    .addScaledVector(top, Math.sqrt(Math.max(0, b * b - rise * rise)))
  return [root, first, second, end]
}
function marker(n: number) {
  const el = canvas(128, 128),
    c = el.getContext('2d')!
  circle(c, 64, 64, 57, '#171a1f')
  c.lineWidth = 5
  circle(c, 64, 64, 56, 'transparent', '#fff')
  c.fillStyle = 'white'
  c.font = 'bold 77px Arial'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillText(String(n), 64, 69)
  const tex = new T.CanvasTexture(el)
  tex.colorSpace = T.SRGBColorSpace
  const m = new T.Sprite(
    new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }),
  )
  m.scale.set(0.52, 0.52, 1)
  m.renderOrder = 8
  return m
}
function contact(parent: T.Group) {
  const el = canvas(128, 128),
    ctx = el.getContext('2d')!
  const fade = ctx.createRadialGradient(64, 64, 12, 64, 64, 64)
  fade.addColorStop(0, 'rgba(29,20,26,.44)')
  fade.addColorStop(0.58, 'rgba(22,27,34,.17)')
  fade.addColorStop(1, 'rgba(28,24,34,0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 128, 128)
  const texture = new T.CanvasTexture(el)
  texture.colorSpace = T.SRGBColorSpace
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  )
  mesh.renderOrder = 2
  mesh.rotation.x = -Math.PI / 2
  parent.add(mesh)
  return (center: T.Vector3, w: number, h: number, opacity: number) => {
    mesh.visible = !!opacity
    mesh.position.set(center.x + 0.08, 0.34, center.z + 0.09)
    mesh.scale.set(w, h, 1)
    mesh.material.opacity = opacity
  }
}

async function loadRig(style: Visuals['style']) {
  if (!files.has(style))
    files.set(
      style,
      fetch('/hands/' + style + '.glb').then((r) => {
        if (!r.ok) throw Error('Hand model missing')
        return r.arrayBuffer()
      }),
    )
  const gltf = await new GLTFLoader().parseAsync((await files.get(style)!).slice(0), '/hands/')
  const group = gltf.scene
  const skin = group.getObjectByName(style + 'Hand') as T.SkinnedMesh<
    T.BufferGeometry,
    T.MeshStandardMaterial
  >
  const orig = skin.material
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.69,
    transparent: true,
    depthWrite: true,
  })
  skin.material = material
  orig.dispose()
  skin.frustumCulled = false
  skin.renderOrder = 5
  const wrist = group.getObjectByName('wrist') as T.Bone
  const geometry = skin.geometry
  const colors = new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3)
  geometry.setAttribute('color', colors)
  // Single front surface for a readable translucent silhouette, including crossing fingers.
  const prepass = new T.SkinnedMesh(
    geometry,
    new T.MeshBasicMaterial({ transparent: true, depthWrite: true, colorWrite: false }),
  )
  prepass.bind(skin.skeleton, skin.bindMatrix)
  prepass.frustumCulled = false
  prepass.renderOrder = 4
  group.add(prepass)
  const digits = names.map((name) => {
    const bones = [1, 2, 3, 4].map((i) => group.getObjectByName(name + i) as T.Bone)
    const lengths = bones.slice(1).map((b) => b.position.length())
    const bind = bones.slice(1).map((b) => b.position.clone().normalize())
    return { bones, lengths, bind }
  })
  let lastTint = ''
  function tint(opts: Visuals) {
    material.opacity = opts.opacity * 0.01
    prepass.visible = opts.opacity < 100
    if (lastTint === opts.skin) return
    lastTint = opts.skin
    const tone = new T.Color(opts.skin).multiplyScalar(0.91)
    const nail = tone.clone().lerp(new T.Color('#ffded5'), 0.61)
    const color = new T.Color()
    for (let i = 0; i < colors.count; i++) {
      const mask = geometry.attributes.uv.getX(i)
      const occlusion = geometry.attributes.uv.getY(i)
      const at = -geometry.attributes.position.getZ(i)
      const edge = 1 - clamp(geometry.attributes.normal.getY(i), 0, 1)
      const warm = clamp((at - 0.085) * 14, 0, 1)
      color.copy(tone)
      color.r *= 1 + 0.062 * warm
      color.g *= 1 - 0.092 * warm
      color.b *= 1 - 0.1 * warm
      const joint = clamp(1 - Math.abs(at - 0.095) * 80, 0, 1) * clamp(1 - edge * 2, 0, 1)
      color.r *= 1 + 0.026 * joint
      color.g *= 1 - 0.045 * joint
      color.b *= 1 - 0.053 * joint
      color.lerp(nail, mask).multiplyScalar((1 - 0.245 * edge) * (1 - Math.min(0.68, occlusion * 0.94)))
      colors.setXYZ(i, color.r, color.g, color.b)
    }
    colors.needsUpdate = true
  }
  function pose(i: number, aim: T.Vector3) {
    const { bones, lengths, bind } = digits[i]
    const root = bones[0].position.clone().applyQuaternion(wrist.quaternion)
    const bend = i === 0 ? v(0.85, 0.19, 0.24) : v(0, 1, -0.58)
    const points = solveFinger(root, aim, lengths, bend)
    let prev = wrist.quaternion
    for (let j = 0; j < 3; j++) {
      const dir = points[j + 1].clone().sub(points[j]).normalize()
      const base = bind[j].clone().applyQuaternion(prev)
      const orientation = new T.Quaternion().setFromUnitVectors(base, dir).multiply(prev)
      bones[j].quaternion.copy(prev).invert().multiply(orientation)
      prev = orientation
    }
    return points[3]
  }
  function dispose() {
    geometry.dispose()
    material.dispose()
    prepass.material.dispose()
    skin.skeleton.dispose()
  }
  return { group, pose, tint, wrist, dispose, style }
}

/** Two index fingers on neighbouring OP-1 keys are only one key width
 * apart. Separate the palm heels and curl the unused thumbs underneath.
 * Blend by the closest pair of weighted targets to avoid an abrupt splay
 * when a new cue first enters the hand's lookahead. */
export function closeGrip(cues: Gesture[]) {
  let close = 0
  for (const l of cues) {
    const a = byId.get(l.key)
    if (l.hand !== 'L' || !a || l.angle !== undefined) continue
    for (const r of cues) {
      const b = byId.get(r.key)
      if (r.hand !== 'R' || !b || r.angle !== undefined) continue
      const gap = Math.hypot(a.x - b.x, (a.y - b.y) * 0.73)
      const p = clamp((3.5 - gap) / 2.5)
      close = Math.max(close, p * p * (3 - 2 * p) * clamp(Math.min(l.weight, r.weight) * 1.8))
    }
  }
  return close
}
export function makeHand(hand: Hand, invalidate: () => void = () => {}) {
  const parent = new T.Group(),
    mirror = hand === 'L' ? 1 : -1
  const tags = names.map((_, i) => {
    const tag = marker(i + 1)
    parent.add(tag)
    return tag
  })
  const shadows = names.map(() => contact(parent)),
    palmShadow = contact(parent)
  const tips = names.map(() => v())
  const wrist = v()
  const cloth = new T.MeshStandardMaterial({
    color: hand === 'R' ? '#486282' : '#486f6c',
    roughness: 1,
    transparent: true,
  })
  const shape = [
    [0.052, 0.039],
    [0.053, 0.042],
    [0.057, 0.0435],
    [0.06, 0.043],
    [0.079, 0.044],
    [0.082, 0.043],
    [0.085, 0.049],
    [0.092, 0.052],
    [0.095, 0.0535],
    [0.12, 0.056],
    [0.145, 0.058],
    [0.171, 0.058],
    [0.22, 0.064],
    [0.26, 0.061],
    [0.8, 0.082],
  ]
  const sleeve = new T.Mesh(
    new T.LatheGeometry(
      shape.map(([z, r]) => new T.Vector2(r, z)),
      48,
    ),
    cloth,
  )
  sleeve.rotation.x = Math.PI / 2
  sleeve.renderOrder = 6
  parent.add(sleeve)
  let spacing = 0
  let visible = false,
    disposed = false,
    loading = '',
    failed = false
  let rig: Awaited<ReturnType<typeof loadRig>> | undefined
  function ensure(style: Visuals['style']) {
    if (rig?.style === style || loading === style) return
    loading = style
    void loadRig(style)
      .then((model) => {
        if (disposed || loading !== style) {
          model.dispose()
          return
        }
        if (rig) {
          parent.remove(rig.group)
          rig.dispose()
        }
        rig = model
        parent.add(rig.group)
        failed = false
        invalidate()
      })
      .catch(() => {
        if (loading === style) failed = true
      })
  }
  return {
    parent,
    destroy() {
      disposed = true
      rig?.dispose()
    },
    update(cues: Gesture[], dt: number) {
      const own = cues.filter((g) => g.hand === hand && byId.has(g.key) && g.finger >= 1 && g.finger <= 5)
      if (!own.length) {
        parent.visible = false
        visible = false
        return
      }
      const prefs = useVisual.getState()
      if (!prefs.tips) ensure(prefs.style)
      const dots = prefs.tips || !rig || failed
      parent.visible = true
      const scale = ((prefs.style === 'male' ? 49 : 46) * prefs.handScale) / 100
      const error = own.some((g) => g.error)
      const pair = cues.some((g) => g.hand !== hand)
      const control = own.some((g) => !g.key.startsWith('n'))
      const grip = pair ? closeGrip(cues) : 0
      spacing += (grip - spacing) * (visible ? 1 - Math.exp(-dt * 20) : 1)
      const pinch = own.find((g) => g.angle !== undefined)
      const motion = own[0].motion,
        tuck = motion?.tuck ?? 0
      const yaw =
        (pair ? 0.27 : control ? 0.07 : 0) +
        0.136 * spacing +
        0.065 * (motion?.rotation ?? 0) +
        (pinch?.angle ?? 0) * mirror * 0.21
      const shiftX = (px: number, depth: number) =>
        mirror * (px * Math.cos(yaw) + depth * Math.sin(yaw)) * scale
      let x = 0,
        z = 0,
        w = 0,
        pressure = 0
      const targets = own.map((g) => {
        const p = byId.get(g.key)!,
          i = g.finger - 1
        const swap = own.find((o) => o.key === g.key && o.finger !== g.finger && o.weight > 0.24)
        const displace = swap ? Math.sign(swap.finger - g.finger) * 0.21 * mirror : 0
        const button = p.type !== 'white' && p.type !== 'black',
          knob = p.type === 'encoder' || p.type === 'volume'
        const weight = g.weight * (0.56 + 0.44 * g.touch)
        const goal = v(
          p.x + displace,
          knob ? 0.65 : button ? 0.47 : p.type === 'black' ? 0.48 : 0.39,
          p.y + (p.type === 'white' ? (i === 0 ? 0.54 : 0.095) : 0),
        )
        if (knob && g.angle !== undefined) {
          const angle = 0.68 + g.angle * mirror
          const radius = i === 0 ? 0.6 : -0.58
          goal.set(
            p.x + radius * mirror * Math.cos(angle),
            p.type === 'volume' ? 0.4 : 0.55,
            p.y + radius * Math.sin(angle),
          )
        }
        x += (goal.x - shiftX(restingX[i], naturalReach[i])) * weight
        z += (goal.z + naturalReach[i] * scale) * weight
        w += weight
        pressure = Math.max(pressure, g.touch)
        return { g, i, goal }
      })
      if (w < 1e-7) {
        parent.visible = false
        return
      }
      if (motion?.anchors.length && !error) {
        let xx = 0,
          zz = 0,
          ww = 0
        for (const a of motion.anchors) {
          const p = byId.get(a.key)!,
            i = a.finger - 1
          xx +=
            (p.x - shiftX(i === 0 ? restingX[i] - 0.043 * tuck : restingX[i], naturalReach[i])) * a.weight
          zz +=
            (p.y + (p.type === 'white' ? (i === 0 ? 0.54 : 0.095) : 0) + naturalReach[i] * scale) * a.weight
          ww += a.weight
        }
        x = ((xx / ww) * 0.88 + (x / w) * 0.12) * w
        z = ((zz / ww) * 0.75 + (z / w) * 0.25) * w
      }
      const center = v(
        x / w,
        (error ? 2.73 : 1.91) + 0.095 * (1 - pressure) + 0.17 * tuck + 0.32 * (motion?.arc ?? 0),
        z / w - 0.28 * spacing,
      )
      for (const { g, goal, i } of targets)
        if (g.touch > 0) {
          // Keep a player's thumb and shortest finger within reach of the lip.
          const reach = naturalReach[i] * scale + (i === 0 ? 0.13 : 0.27)
          if (center.z - goal.z > reach) center.z += (goal.z + reach - center.z) * g.touch
        }
      // A preparatory cue is eased before contact so the fingertip reaches the beat.
      const smooth = visible ? 1 - Math.exp(-dt * (motion ? 27 : 19)) : 1
      wrist.lerp(center, smooth)
      sleeve.visible = !dots
      sleeve.position.copy(wrist).add(v(0.009 * scale * mirror, 0, 0))
      sleeve.scale.set(scale, scale, 0.87 * scale)
      cloth.opacity = prefs.opacity * 0.01
      if (rig) {
        rig.group.visible = !dots
        rig.group.position.copy(wrist)
        rig.group.scale.set(scale * mirror, scale, scale)
        rig.wrist.quaternion.setFromEuler(new T.Euler(-0.012 - 0.043 * tuck, -yaw, -0.026 - 0.115 * tuck))
        rig.tint(prefs)
      }
      const shadow = prefs.shadow && !dots ? prefs.opacity / 100 : 0
      palmShadow(v(wrist.x, 0.34, wrist.z - scale * 0.074), scale * 0.14, scale * 0.17, shadow * 0.68)
      const thumbUnder = own.some((g) => g.finger >= 3 && g.weight > 0.34)
      for (let i = 0; i < 5; i++) {
        const target = targets
          .filter((t) => t.i === i)
          .sort((a, b) => b.g.weight - a.g.weight || b.g.touch - a.g.touch)[0]
        const { g, goal } = target ?? {}
        const across =
          i === 0
            ? (pair ? 0.056 - 0.035 * spacing : thumbUnder ? 0.048 : 0.054) - tuck * 0.039
            : restingX[i]
        const restDepth =
          i === 0
            ? (pair ? 0.107 - 0.012 * spacing : 0.108) + tuck * 0.005
            : pinch
              ? 0.129 - (i - 1) * 0.004
              : control
                ? 0.132
                : clamp(
                    (wrist.z - (i === 4 ? 5.12 : 4.79)) / scale,
                    i === 4 ? 0.117 : 0.129,
                    naturalReach[i] + 0.012,
                  )
        const tip = v(
          wrist.x + shiftX(across, restDepth),
          (error ? 1.62 : pinch ? 1.24 : 0.99) +
            [-0.13, -0.04, 0.06, 0.11, 0.11][i] +
            tuck * [-0.21, 0.28, 0.25, 0.16, 0.12][i],
          wrist.z - restDepth * scale + (i ? 0.25 : 0.12) * spacing,
        )
        if (i > 0)
          for (const other of targets) {
            if (other.i === 0 || i === other.i || other.g.rest) continue
            const bound = other.goal.x + (other.i - i) * mirror * scale * 0.0205
            const difference = (bound - tip.x) * mirror * (other.i - i)
            tip.x +=
              (bound - tip.x) *
              other.g.weight *
              (difference > 0 ? 1 : Math.max(0.29, 0.67 - 0.14 * Math.abs(other.i - i)))
          }
        if (g && goal) {
          const reach = g.rest ? 0.56 : clamp(g.weight * 1.42)
          const high = Math.max(goal.y + 0.53, tip.y)
          const y = high + (goal.y - high) * g.touch
          tip.x += (goal.x - tip.x) * reach
          tip.z += (goal.z - tip.z) * reach
          tip.y += (y - tip.y) * reach
        }
        const rate = g && g.touch > 0.45 ? 112 : 30
        tips[i].lerp(tip, visible ? 1 - Math.exp(-dt * rate) : 1)
        const aim = tips[i]
          .clone()
          .sub(wrist)
          .multiply(v(mirror / scale, 1 / scale, 1 / scale))
        const world =
          rig && !dots
            ? rig
                .pose(i, aim)
                .multiply(v(scale * mirror, scale, scale))
                .add(wrist)
            : tips[i]
        shadows[i](
          v(world.x, 0, world.z + 0.39),
          1.05 + world.y * 0.32,
          2.1 + world.y * 0.24,
          shadow * clamp(1.07 - world.y * 0.43),
        )
        const tag = tags[i]
        tag.visible =
          !!g &&
          !g.rest &&
          g.weight > 0.44 &&
          (g.touch > 0.15 || g.weight > 0.64) &&
          (prefs.numbers || dots)
        if (tag.visible) {
          tag.position.copy(world)
          tag.position.y += 0.6
          tag.position.z -= 0.23
          tag.material.color.set(error ? 0xff704a : 0xffffff)
          tag.material.opacity = clamp(g.weight * 2)
        }
      }
      visible = true
    },
  }
}
