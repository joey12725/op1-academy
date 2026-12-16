import { PerspectiveCamera, Vector3 } from 'three'
import { type Setting } from './places'

const pivot = new Vector3()

// Use an off-axis projection to put the playing surface near the bottom:
// tilting the camera to recompose would also change the angle of the keys.
// Refit ALL eight corners during an orbit, including the encoder clearance.
export function placeView(
  camera: PerspectiveCamera,
  place: Setting,
  { yaw, pitch, zoom }: { yaw: number; pitch: number; zoom: number },
  aspect: number,
  jack = false,
) {
  const flight = place === 'flight'
  const nearTop = Math.min(1, pitch / 0.36)
  const tilt =
    pitch +
    (place === 'cabin' ? 0.414 : place === 'records' ? 0.358 : 0.285) *
      nearTop *
      Math.min(1, (1.18 - pitch) / 0.82)
  const radius = flight ? 28 : 32
  const targetX = jack ? 0.64 : flight ? -2.59 * nearTop : 0
  const st = Math.sin(tilt),
    ct = Math.cos(tilt)
  // The port bulkhead is 12.95 units left of the keys. At low angles
  // keep the eye in the seat, before it could travel through the wall.
  const portLimit = -Math.asin(Math.min(1, (11.93 + targetX) / (radius * Math.max(0.01, st))))
  const az = flight ? Math.max(portLimit, yaw + 0.198 * nearTop) : yaw
  const sa = Math.sin(az),
    ca = Math.cos(az)
  const lift = 0.135 * Math.max(0.05, 1 - 1.25 * Math.abs(Math.sin(yaw)))
  let half = (flight ? 13.38 : 12.05) * (1 - 0.087 * Math.min(1, Math.abs(yaw)))
  for (const x of [-9.52 - targetX, 9.52 + (jack ? 1.42 : 0) - targetX])
    for (const y of [-0.66, 0.77])
      for (const z of [-3.54, 3.54]) {
        const back = x * sa + z * ca
        const scale = radius / (radius - back * st - y * ct)
        const sy = (y * st - back * ct) * scale
        half = Math.max(
          half,
          Math.abs(x * ca - z * sa) * scale * 1.026,
          (sy * aspect) / (0.894 + 2 * lift),
          (-sy * aspect) / (0.915 - 2 * lift),
        )
      }
  half /= zoom
  camera.position.set(targetX + sa * st * radius, ct * radius, ca * st * radius)
  camera.up.set(-sa, 0, -ca)
  camera.lookAt(pivot.set(targetX, 0, 0))
  camera.aspect = aspect
  camera.fov = (2 * Math.atan(half / (radius * aspect)) * 180) / Math.PI
  camera.updateProjectionMatrix()
  camera.projectionMatrix.elements[9] = 2 * lift
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
  camera.updateMatrixWorld()
}
