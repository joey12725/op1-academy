import type { PerspectiveCamera } from 'three'
import { placeView as appView } from '../src/instrument/roomCamera'
import type { Setting } from '../src/instrument/places'

// Panel coordinates: x 0..18 across the faceplate, z 0..6 front to back.
export type Shot = {
  eye: [number, number, number]
  look: [number, number, number]
  fov: number
  roll?: number
}
export const film: { shot?: Shot } = {}
export function placeView(
  camera: PerspectiveCamera,
  place: Setting,
  state: { yaw: number; pitch: number; zoom: number },
  aspect: number,
  jack = false,
) {
  const s = film.shot
  if (!s) return appView(camera, place, state, aspect, jack)
  camera.near = 0.3
  camera.far = 420
  camera.up.set(Math.sin(s.roll ?? 0), Math.cos(s.roll ?? 0), 0)
  camera.position.set(s.eye[0] - 8.87, s.eye[1], s.eye[2] - 3)
  camera.lookAt(s.look[0] - 8.87, s.look[1], s.look[2] - 3)
  camera.aspect = aspect
  camera.fov = s.fov
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}
