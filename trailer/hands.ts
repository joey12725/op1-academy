import { Vector3, type BufferAttribute, type SkinnedMesh } from 'three'
import { handPose as plan } from '../src/instrument/handPose'

// The app draws hands from above, small and usually see-through. Close-ups
// need more care: fingers with a width, and skin that bends without a tear.
const width = 0.021 // metres between the centres of neighbouring fingertips

/** The app's own pose, with idle fingertips moved clear of the busy one. */
export const handPose: typeof plan = (hand, cues, prefs, spacing) => {
  const frame = plan(hand, cues, prefs, spacing)
  if (!frame) return frame
  const { tips, center, scale, mirror, yaw } = frame
  const ax = mirror * Math.cos(yaw),
    az = Math.sin(yaw)
  const need = width * scale
  const across = tips.map((t) => (t.position.x - center.x) * ax + (t.position.z - center.z) * az)
  const tuck = Math.max(0, ...cues.filter((c) => c.hand === hand).map((c) => c.motion?.tuck ?? 0))
  const thumb = 1.1 * (1 - tuck)
  const was = [...across]
  // A finger on a key holds its place. The others share the distance.
  const free = tips.map((t) => 1.0001 - Math.min(1, t.g ? t.g.touch * t.g.weight : 0))
  // A fingertip under its own knuckle would fold the finger flat. Draw the palm
  // back from a key that is being played, and send an idle tip forward.
  const forward = new Vector3(mirror * Math.sin(yaw), 0, -Math.cos(yaw))
  const lacking = (t: (typeof tips)[number]) => {
    const d = t.position.clone().sub(center).sub(t.root)
    const least = 0.63 * t.reach
    const gap = least * least - d.lengthSq()
    const along = d.dot(forward)
    if (gap <= 0 && along > 0) return 0
    return Math.max(0, -along + Math.sqrt(Math.max(0, along * along + gap)))
  }
  center.addScaledVector(
    forward,
    -Math.max(...tips.slice(1).map((t, i) => lacking(t) * (1.0001 - free[i + 1]))),
  )
  for (let pass = 0; pass < 60; pass++)
    for (let i = 0; i < 4; i++) {
      // A thumb may pass under, so it needs less room the further it tucks.
      const lack = (i ? need : need * thumb) - (across[i] - across[i + 1])
      if (lack <= 0) continue
      const sum = free[i] + free[i + 1]
      across[i] += (lack * free[i]) / sum
      across[i + 1] -= (lack * free[i + 1]) / sum
    }
  tips.forEach((t, i) => {
    t.position.x += (across[i] - was[i]) * ax
    t.position.z += (across[i] - was[i]) * az
  })
  for (const t of tips.slice(1)) t.position.addScaledVector(forward, lacking(t) * free[tips.indexOf(t)])
  return frame
}

/** Spread the bend of the thumb over its web instead of one crease. */
export function soften(skin: SkinnedMesh, rounds = 110) {
  const g = skin.geometry
  const { position, skinIndex, skinWeight } = g.attributes
  const count = position.count,
    bones = skin.skeleton.bones.length
  let weights = new Float32Array(count * bones)
  for (let i = 0; i < count; i++)
    for (let j = 0; j < 4; j++)
      weights[i * bones + skinIndex.getComponent(i, j)] += skinWeight.getComponent(i, j)
  const near = Array.from({ length: count }, () => new Set<number>())
  const index = g.index!.array
  for (let t = 0; t < index.length; t += 3)
    for (const [a, b] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ]) {
      near[index[t + a]].add(index[t + b])
      near[index[t + b]].add(index[t + a])
    }
  // Full strength around the ball of the thumb, none by its middle joint. The webs
  // between the knuckles need a little too.
  const amount = new Float32Array(count)
  const smooth = (v: number) => {
    const x = Math.min(1, Math.max(0, v))
    return x * x * (3 - 2 * x)
  }
  for (let i = 0; i < count; i++) {
    const d = Math.hypot(position.getX(i) - 0.03, position.getY(i) + 0.012, position.getZ(i) + 0.045)
    const web = Math.hypot((position.getZ(i) + 0.106) / 0.026, (position.getX(i) + 0.012) / 0.07)
    amount[i] = Math.max(smooth((0.062 - d) / 0.026), 0.3 * smooth((1 - web) / 0.5))
  }
  for (let r = 0; r < rounds; r++) {
    const next = weights.slice()
    for (let i = 0; i < count; i++) {
      if (!amount[i]) continue
      for (let b = 0; b < bones; b++) {
        let sum = 0
        for (const k of near[i]) sum += weights[k * bones + b]
        const at = i * bones + b
        next[at] += (sum / near[i].size - weights[at]) * amount[i] * 0.8
      }
    }
    weights = next
  }
  for (let i = 0; i < count; i++) {
    if (!amount[i]) continue
    const top = Array.from({ length: bones }, (_, b) => b)
      .sort((a, b) => weights[i * bones + b] - weights[i * bones + a])
      .slice(0, 4)
    const sum = top.reduce((n, b) => n + weights[i * bones + b], 0)
    top.forEach((b, j) => {
      ;(skinIndex as BufferAttribute).setComponent(i, j, b)
      ;(skinWeight as BufferAttribute).setComponent(i, j, weights[i * bones + b] / sum)
    })
  }
  skinIndex.needsUpdate = skinWeight.needsUpdate = true
}
