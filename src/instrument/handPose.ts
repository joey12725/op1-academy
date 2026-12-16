import { Euler, Quaternion, Vector3 } from 'three'
import { clamp, type Hand } from '../lib/music'
import { byId } from './layout'
import { rigScale } from './dimensions'
import type { Gesture, Motion } from './fingering'
import type { Visuals } from './preferences'

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const restingX = [0.044, 0.021, 0, -0.02, -0.039]
const naturalReach = [0.108, 0.139, 0.145, 0.138, 0.123]
const depthOffset = [0.54, 0.02, -0.16, -0.02, 0.24]
// Same landmarks as the GLBs. The last number is the reach from the
// first joint to the tip, measured along the three bones (millimetres).
const skeleton = {
  female: [
    [13, -9, -20, 109],
    [24, 3, -97, 87],
    [0, 8, -98, 96],
    [-22, 8, -94, 89],
    [-43, 5, -85, 68],
  ],
  male: [
    [12, -9, -20, 109],
    [24, 3, -96, 81],
    [1, 9, -97, 94],
    [-23, 9, -94, 88],
    [-43, 6, -86, 71],
  ],
}
type Size = Pick<Visuals, 'style' | 'handScale'>
type Reference = Motion['anchors'][number]
const average = (anchors: Reference[], f: (a: Reference) => number) =>
  anchors.reduce((x, a) => x + a.weight * f(a), 0)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

export function tipGoal(key: string, finger: number, mirror: number, angle?: number) {
  const p = byId.get(key)!
  if (angle !== undefined) {
    const a = 0.9 + angle * mirror
    // Fingertip centres lie outside the shell. Opposing pads contact the
    // near and far rim of the encoder. The hinge of the thumb stays low.
    const r = finger === 1 ? 0.71 : -0.66
    return v(
      p.x + r * mirror * Math.cos(a),
      (key === 'volume' ? 0.46 : 0.57) + (finger === 1 ? 0.05 : 0),
      p.y + r * Math.sin(a),
    )
  }
  const white = p.type === 'white'
  const y = p.type === 'encoder' ? 0.72 : p.type === 'volume' ? 0.58 : p.type === 'black' ? 0.45 : 0.37
  return v(p.x, y + (finger === 1 ? 0.09 : 0), p.y + (white ? depthOffset[finger - 1] : 0))
}

// Make the area reachable before solving the individual joints. Move the
// palm towards an unreachable pad rather than extending finger bones. A
// reference grip applies throughout an entire shape, including its rests.
function constrain(center: Vector3, root: Vector3, tip: Vector3, reach: number, strength: number) {
  const dy = tip.y - root.y - center.y
  const dx = tip.x - root.x - center.x,
    dz = tip.z - root.z - center.z
  const dist = Math.hypot(dx, dz)
  const radius = Math.sqrt(Math.max(0, reach * reach - dy * dy))
  if (dist <= radius || dist < 0.0001) return
  const delta = strength * (1 - radius / dist)
  center.x += dx * delta
  center.z += dz * delta
}

/** Model coordinates, independently testable without a canvas or a GPU.
 * During known phrases the wrist belongs to a grip, not to a single hit.
 * Each digit has a separate preparation, release and travel trajectory. */
export function handPose(hand: Hand, cues: Gesture[], prefs: Size, spacing = 0) {
  const own = cues.filter((g) => g.hand === hand && byId.has(g.key) && g.finger >= 1 && g.finger <= 5)
  if (!own.length) return
  const scale = rigScale(prefs),
    mirror = hand === 'L' ? 1 : -1
  const motion = own[0].motion
  const weight = own.reduce((s, g) => s + g.weight, 0)
  if (!motion && weight < 1e-8) return
  const anchors: Reference[] = motion?.anchors.length
    ? motion.anchors
    : own.map((g) => ({
        key: g.key,
        finger: g.finger,
        weight: g.weight / weight,
        pinch: g.angle !== undefined,
      }))
  const error = own.some((g) => g.error)
  const tuck = motion?.tuck ?? 0,
    away = motion?.away ?? 0
  const control = average(anchors, (a) => +!a.key.startsWith('n'))
  const pinch = average(anchors, (a) => +(a.pinch ?? false))
  const aimX = average(anchors, (a) => byId.get(a.key)!.x)
  // Releasing a pinch can free the thumb before the index finger.
  // Never swap the wrist's reference abruptly from one to the other.
  let angle = 0,
    gripWeight = 0
  for (const g of own) {
    if (g.angle === undefined && g.travel?.angle === undefined) continue
    angle += mix(g.angle ?? 0, g.travel?.angle ?? 0, g.travel?.fraction ?? 0) * g.weight
    gripWeight += g.weight
  }
  angle /= Math.max(1, gripWeight)
  // The forearm comes in from the player's own side. Point across the
  // panel when reaching to T1 from the right. Opposing grips splay apart.
  const yaw =
    clamp(0.085 + (aimX - 8.9) * mirror * 0.036, -0.1, 0.38) +
    0.2 * control +
    0.21 * pinch +
    0.25 * spacing +
    0.095 * (motion?.rotation ?? 0) +
    angle * mirror * pinch * 0.28
  const tilt = new Quaternion().setFromEuler(
    new Euler(
      -0.02 - 0.04 * tuck - 0.068 * control - 0.145 * pinch,
      -yaw,
      -0.07 - 0.11 * tuck - 0.18 * control - 0.22 * pinch,
      'YXZ',
    ),
  )
  const envelope = skeleton[prefs.style].map(([x, y, z, length]) => ({
    root: v(x, y, z)
      .multiplyScalar(0.001 * scale)
      .applyQuaternion(tilt)
      .multiply(v(mirror, 1, 1)),
    reach: (length - 1.4) * 0.001 * scale,
  }))
  const sin = Math.sin(yaw),
    cos = Math.cos(yaw)
  const shift = (x: number, z: number) =>
    v(mirror * scale * (x * cos + z * sin), 0, scale * (x * sin - z * cos))
  const center = v(0, (error ? 3.1 : 2.14) + 0.91 * control + 1.41 * pinch + 0.1 * tuck, 0)
  const references = anchors.map((a) => {
    const i = a.finger - 1
    const goal = tipGoal(a.key, a.finger, mirror)
    return { a, i, goal }
  })
  // Solve each grip at its own resting position before blending the two.
  // Pulling a moving wrist into BOTH reach envelopes during a long
  // crossover makes it spring toward an idle finger halfway through.
  const pinchAndGrip = (slot: number, blend: number) => {
    if (blend <= 0) return
    const aim = v(0, center.y, 0)
    for (const { a, i, goal } of references) {
      if ((a.slot ?? 0) !== slot) continue
      const offset = a.pinch
        ? shift(0.045, 0.115)
        : shift(
            restingX[i] - (i === 0 ? 0.039 * tuck : 0),
            naturalReach[i] + (i === 0 ? 0.001 : 0.012) * control,
          )
      aim.x += ((goal.x - offset.x) * a.weight) / blend
      aim.z += ((goal.z - offset.z) * a.weight) / blend
    }
    for (let pass = 0; pass < 3; pass++)
      for (const { a, i, goal } of references) {
        if (a.pinch || (a.slot ?? 0) !== slot) continue
        const { root, reach } = envelope[i]
        constrain(aim, root, goal, reach, 1)
      }
    center.x += aim.x * blend
    center.z += aim.z * blend
  }
  center.x = center.z = 0
  const approach = references.find((r) => r.a.slot === 1)?.a.influence ?? 0
  pinchAndGrip(0, 1 - approach)
  pinchAndGrip(1, approach)
  const targets = own.map((g) => {
    const i = g.finger - 1
    const goal = tipGoal(g.key, g.finger, mirror, g.angle)
    if (g.travel) goal.lerp(tipGoal(g.travel.key, g.finger, mirror, g.travel.angle), g.travel.fraction)
    if (g.angle === undefined)
      for (const other of own) {
        if (other === g || other.key !== g.key || other.finger === g.finger || other.angle !== undefined)
          continue
        const amount =
          clamp(other.weight) *
          (1 - (other.travel?.fraction ?? 0)) *
          (1 - (g.travel?.fraction ?? 0)) *
          0.255
        goal.x += Math.sign(other.finger - g.finger) * amount * mirror
        if (byId.get(g.key)?.type === 'white') goal.z += amount * (i === 0 ? 0.4 : -0.8)
      }
    return { g, i, goal }
  })
  center.y += 0.46 * (motion?.arc ?? 0) + away * 0.51
  for (let pass = 0; pass < 3; pass++)
    for (const { g, goal, i } of targets) {
      const { root, reach } = envelope[i]
      if (g.touch > 0) constrain(center, root, goal, reach, g.touch * g.weight)
    }
  center.z += away * 8.9
  center.x -= mirror * away * 1.45

  const tips = restingX.map((x, i) => {
    const target = targets.find((t) => t.i === i)
    // Start over the upcoming shape, also preparing inactive fingers. In
    // a pointing or pinching grip the remaining fingers fold out of the
    // way. Do not let a neighbouring key light drag the whole palm along.
    const loose = 1 - control
    const across = i === 0 ? x - spacing * 0.034 - tuck * 0.037 - control * 0.012 : x
    const depth =
      i === 0
        ? 0.103 - spacing * 0.015 + tuck * 0.005 - control * 0.016
        : mix(naturalReach[i] - 0.013, [0, 0.093, 0.084, 0.082, 0.077][i], control) - pinch * 0.001
    const tip = shift(across, depth).add(center)
    tip.y =
      (error ? 1.65 : 1.15) +
      0.22 * control +
      pinch * 0.09 +
      [-0.21, -0.02, 0.05, 0.11, 0.11][i] +
      tuck * [-0.18, 0.34, 0.28, 0.16, 0.12][i] +
      (motion?.arc ?? 0) * 0.81 +
      away * 0.5
    let settleWeight = 0,
      sum = 0,
      totalX = 0,
      totalZ = 0
    for (const a of references)
      if (a.i === i && !a.a.pinch) {
        settleWeight += a.a.influence ?? a.a.weight * references.length
        sum += a.a.weight
        totalX += a.a.weight * a.goal.x
        totalZ += a.a.weight * a.goal.z
      }
    if (sum > 0) {
      const settle = (0.75 * loose + 0.06 * control) * clamp(settleWeight)
      tip.x = mix(tip.x, totalX / sum, settle)
      tip.z = mix(tip.z, totalZ / sum, settle)
    }
    // Let nearby fingers follow the spread of the playing finger a little.
    if (i > 0)
      for (const t of targets) {
        if (!t.i || t.i === i) continue
        const pinchWeight = mix(
          Number(t.g.angle !== undefined),
          Number(t.g.travel?.angle !== undefined),
          t.g.travel?.fraction ?? 0,
        )
        const follow = (t.g.engage ?? (t.g.rest ? 0 : 1)) * (1 - pinchWeight)
        const bound = t.goal.x + (t.i - i) * mirror * scale * 0.018
        const delta = (bound - tip.x) * mirror * (t.i - i)
        tip.x = mix(tip.x, bound, t.g.weight * follow * (delta > 0 ? 0.94 : 0.25))
      }
    if (target) {
      const { g, goal } = target
      const reach = clamp(g.weight) * (1 - away)
      const up = Math.max(goal.y + 0.48, tip.y) + 0.32 * (g.travel?.arc ?? 0)
      tip.lerp(v(goal.x, mix(up, goal.y, g.touch), goal.z), reach)
    }
    return { position: tip, g: target?.g, ...envelope[i] }
  })
  return { center, tips, scale, tilt, yaw, error, mirror, away }
}
