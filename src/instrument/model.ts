import { roomFor } from './room'
import { placeView } from './roomCamera'
import { placeCamera, places } from './places'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { type Hand } from '../lib/music'
import { machine, type DisplayState } from './machine'
import { engine } from '../audio/engine'
import { useVisual } from './preferences'
import {
  parts,
  canvas,
  drawKeyLabel,
  drawCap,
  drawPlate,
  body,
  round,
  type Part,
  type KeyMark,
} from './layout'
import { exampleScreen, type ScreenCue } from './exampleScreen'
import { drawDisplay } from './display'
import { makeHand } from './hands'
import type { Gesture } from './fingering'
import { jackY } from './inputSources'

export type SceneState = {
  preview?: DisplayState
  panel?: HTMLCanvasElement
  plug?: number
  angles?: number[]
  // Keep touch targets fixed during rests and changes of grip.
  fixedFrame?: boolean
  screenTime?: number
  example?: ScreenCue
  marks: Map<number, KeyMark>
  lit: string[]
  pressed: Set<string>
  gestures: Gesture[]
  dial?: { id: string; angle: number }
  pitch: number
  yaw: number
  zoom: number
}
type Update = (state: SceneState, t: number, dt: number, moving?: boolean) => void
export type Model = {
  update: Update
  resize: (w: number, h: number) => void
  ambientFrame?: (now: number) => boolean
  destroy: () => void
  pick: (x: number, y: number) => string | undefined
}

function texture(el: HTMLCanvasElement) {
  const t = new T.CanvasTexture(el)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
const surface = (color: string) => new T.MeshStandardMaterial({ color, roughness: 0.64, metalness: 0.04 })
const flat = (color: string) => new T.MeshBasicMaterial({ color })
function box(
  group: T.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: T.Material,
  r = 0,
) {
  const geo = r ? new RoundedBoxGeometry(w, h, d, 3, r) : new T.BoxGeometry(w, h, d)
  const mesh = new T.Mesh(geo, material)
  mesh.position.set(x, y, z)
  group.add(mesh)
  return mesh
}
function plane(
  group: T.Group,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  map: T.Texture,
  alpha = false,
) {
  const m = new T.MeshBasicMaterial({ map, transparent: alpha, depthWrite: !alpha })
  const mesh = new T.Mesh(new T.PlaneGeometry(w, h), m)
  mesh.position.set(x, y, z)
  mesh.rotation.x = -Math.PI * 0.5
  group.add(mesh)
  return mesh
}
function disk(
  group: T.Group,
  r: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: T.Material,
  segments = 48,
) {
  const mesh = new T.Mesh(new T.CylinderGeometry(r, r, h, segments), mat)
  mesh.position.set(x, y, z)
  group.add(mesh)
  return mesh
}
function capsule(r: number, extra: number) {
  const shape = new T.Shape()
  shape.moveTo(r, -extra * 0.5)
  shape.absarc(0, extra * 0.5, r, 0, Math.PI, false)
  shape.lineTo(-r, -extra * 0.5)
  shape.absarc(0, -extra * 0.5, r, Math.PI, Math.PI * 2, false)
  return shape
}
function capShape(parent: T.Group, r: number, long: boolean, h: number, mat: T.Material, tex: T.Texture) {
  const form = capsule(r, long ? 1 : 0)
  const base = new T.Mesh(
    new T.ExtrudeGeometry(form, {
      depth: h - 0.064,
      bevelSize: 0.025,
      bevelThickness: 0.032,
      bevelSegments: 4,
      curveSegments: 12,
    }),
    mat,
  )
  base.rotation.x = -Math.PI / 2
  base.position.y = 0.033
  parent.add(base)
  const geo = new T.ShapeGeometry(form, 12)
  const positions = geo.attributes.position,
    uv = geo.attributes.uv
  for (let i = 0; i < positions.count; i++)
    uv.setXY(i, positions.getX(i) / (r * 2) + 0.5, positions.getY(i) / (r * 2 + (long ? 1 : 0)) + 0.5)
  const top = new T.Mesh(geo, new T.MeshBasicMaterial({ map: tex }))
  top.rotation.x = -Math.PI / 2
  // Keep the printed cap ahead of its bevel even with a 16-bit depth buffer.
  top.position.y = h + 0.007
  parent.add(top)
  return top
}
function capTexture(p: Part) {
  const key = p.type === 'white',
    el = canvas(160, key ? 395 : 160)
  const tex = texture(el),
    ctx = el.getContext('2d')!
  let prev = 'init'
  const refresh = (mark?: KeyMark) => {
    const id = mark ? [mark.label, mark.color, mark.finger].join('/') : ''
    if (prev === id) return false
    prev = id
    ctx.setTransform(1.6, 0, 0, 1.6, 0, 0)
    drawCap(ctx, p, mark)
    tex.needsUpdate = true
    return true
  }
  refresh()
  return { tex, refresh }
}
function instrumentKey(parent: T.Group, p: Part) {
  const root = new T.Group()
  const { tex, refresh } = capTexture(p),
    isWhite = p.type === 'white',
    isBlack = p.type === 'black'
  const ink = isBlack ? '#242529' : p.id === 'rec' ? '#ed4a2c' : '#e0e0df'
  const mat = surface(ink)
  const r = isWhite ? 0.318 : isBlack ? 0.281 : 0.303
  const h = isBlack ? 0.245 : isWhite ? 0.181 : 0.172
  const top = capShape(root, r, isWhite, h, mat, tex)
  let overlay: T.Mesh<T.ShapeGeometry, T.MeshBasicMaterial> | undefined
  let oldLabel = ''
  const keepLegible = (mark: KeyMark | undefined) => {
    const prefs = useVisual.getState()
    if (!mark || !prefs.notes || prefs.tips || !prefs.clearLabels || prefs.opacity >= 100) {
      if (overlay) overlay.visible = false
      return
    }
    if (!overlay) {
      const map = texture(canvas(160, isWhite ? 395 : 160))
      overlay = new T.Mesh(
        top.geometry,
        new T.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false }),
      )
      overlay.position.copy(top.position)
      overlay.rotation.copy(top.rotation)
      overlay.raycast = () => {}
      overlay.renderOrder = 7
      root.add(overlay)
    }
    overlay.visible = true
    const key = mark.label + mark.color
    if (key === oldLabel) return
    oldLabel = key
    const map = overlay.material.map!
    const layer = (map.image as HTMLCanvasElement).getContext('2d')!
    layer.setTransform(1.6, 0, 0, 1.6, 0, 0)
    layer.clearRect(0, 0, 100, 250)
    drawKeyLabel(layer, isWhite, mark, true)
    map.needsUpdate = true
  }
  root.position.set(p.x, 0.022, p.y)
  parent.add(root)
  root.userData.id = p.id
  const glowMat = new T.MeshBasicMaterial({ color: '#0f87ff', transparent: true, depthWrite: false })
  const ringForm = capsule(r + 0.128, isWhite ? 1 : 0)
  ringForm.holes.push(capsule(r + 0.054, isWhite ? 1 : 0))
  const halo = new T.Mesh(new T.ShapeGeometry(ringForm, 12), glowMat)
  halo.rotation.x = -Math.PI / 2
  halo.position.set(p.x, 0.09, p.y)
  halo.renderOrder = 2
  parent.add(halo)
  let height = 0.022
  return {
    root,
    top,
    update(state: SceneState, t: number, dt: number) {
      const pressed = state.pressed.has(p.id),
        lit = state.lit.includes(p.id)
      const mark = p.key === undefined ? undefined : state.marks.get(p.key)
      const goal = pressed ? -0.071 : 0.022
      height += (goal - height) * (1 - Math.exp(-dt * (pressed ? 48 : 26)))
      root.position.y = height
      if (p.key !== undefined && (overlay || state.gestures.length))
        keepLegible(state.gestures.length ? mark : undefined)
      if (refresh(mark)) mat.color.set(mark?.color ?? ink)
      top.material.color.setScalar(pressed ? 0.76 : 1)
      halo.visible = !!(lit || mark?.active || pressed)
      if (halo.visible) {
        glowMat.color.set(lit ? '#ff5619' : (mark?.color ?? '#1382fc'))
        glowMat.opacity = pressed ? 0.98 : 0.75 + Math.sin(t * 0.006) * 0.22
      }
    },
  }
}
function encoder(parent: T.Group, p: Part) {
  const volume = p.type === 'volume',
    r = volume ? 0.353 : 0.335
  const root = new T.Group()
  root.position.set(p.x, 0, p.y)
  root.userData.id = p.id
  parent.add(root)
  const alloy = new T.MeshStandardMaterial({ color: '#f9f9f8', metalness: 0.27, roughness: 0.42 })
  const index = volume ? 4 : Number(p.id[1])
  const height = volume ? 0.425 : 0.58
  if (!volume) {
    const profile = [
      [0.01, 0.022],
      [0.518, 0.022],
      [0.56, 0.078],
      [0.549, 0.116],
      [0.52, 0.17],
      [0.37, 0.273],
      [0.01, 0.29],
    ]
    const mesh = new T.Mesh(
      new T.LatheGeometry(
        profile.map((v) => new T.Vector2(v[0], v[1])),
        64,
      ),
      alloy,
    )
    root.add(mesh)
    disk(root, 0.38, 0.036, 0, 0.27, 0, surface('#aaaeb2'))
  }
  const mat = surface(p.color!)
  capShape(root, r, false, height, mat, capTexture(p).tex)
  const shell = new T.Mesh(
    new T.TorusGeometry(r + 0.014, 0.015, 8, 64),
    new T.MeshBasicMaterial({ color: p.color! }),
  )
  shell.position.y = height - 0.019
  shell.rotation.x = Math.PI / 2
  root.add(shell)
  const ring = new T.Mesh(new T.TorusGeometry(volume ? 0.43 : 0.64, 0.031, 8, 64), flat('#ff732e'))
  ring.position.set(p.x, 0.13, p.y)
  ring.renderOrder = 2
  ring.rotation.x = Math.PI / 2
  parent.add(ring)
  return {
    root,
    update(s: SceneState) {
      root.rotation.y = -(s.angles ?? machine.angles)[index] - (s.dial?.id === p.id ? s.dial.angle : 0)
      root.position.y = s.pressed.has(p.id) ? -0.04 : 0
      ring.visible = s.lit.includes(p.id)
    },
  }
}
function shadowTexture() {
  const el = canvas(1600, 800),
    c = el.getContext('2d')!
  for (const [offset, radius, opacity] of [
    [26, 41, 0.26],
    [46, 68, 0.12],
    [9, 11, 0.35],
    [3, 3, 0.14],
  ]) {
    c.shadowColor = 'rgba(22,32,48,' + opacity + ')'
    c.shadowOffsetX = 1560
    c.shadowOffsetY = offset
    c.shadowBlur = radius
    round(c, 160 - 1560, 165, 1280, 464, 21, '#000')
  }
  return texture(el)
}
function inputLead(parent: T.Group) {
  const lead = new T.Group()
  parent.add(lead)
  const alloy = new T.MeshStandardMaterial({ color: '#dee0e1', metalness: 0.56, roughness: 0.29 })
  const black = surface('#242529'),
    red = surface('#d93626')
  const tube = (x: number, length: number, r: number, material: T.Material) => {
    disk(lead, r, length, x, -0.224, jackY, material).rotation.z = Math.PI / 2
  }
  tube(-0.344, 0.77, 0.105, alloy)
  for (const x of [-0.51, -0.29]) tube(x, 0.033, 0.108, black)
  tube(0.08, 0.155, 0.148, alloy)
  tube(0.49, 0.705, 0.191, red)
  tube(0.21, 0.045, 0.195, black)
  for (let i = 0; i < 4; i++) tube(0.63 + i * 0.049, 0.009, 0.193, black)
  tube(0.933, 0.19, 0.123, black)
  const curve = new T.CatmullRomCurve3([
    new T.Vector3(1, -0.224, jackY),
    new T.Vector3(1.82, -0.225, jackY + 0.03),
    new T.Vector3(2.57, -0.32, jackY + 0.27),
    new T.Vector3(3.61, -0.45, jackY + 1.2),
    new T.Vector3(4.51, -0.45, jackY + 5.9),
    new T.Vector3(5.84, -0.45, jackY + 13.4),
    new T.Vector3(11.21, -0.45, jackY + 35),
  ])
  lead.add(new T.Mesh(new T.TubeGeometry(curve, 128, 0.078, 12, false), red))
  return lead
}
function buildBody(parent: T.Group) {
  const cx = body.x + body.w / 2,
    cy = body.y + body.h / 2
  const plate = canvas(3308, 1195),
    ctx = plate.getContext('2d')!
  ctx.scale(plate.width / body.w, plate.height / body.h)
  ctx.translate(-body.x, -body.y)
  drawPlate(ctx)
  const base = surface('#e5e6e7')
  box(parent, body.w, 0.42, body.h, cx, -0.207, cy, base, 0.145)
  box(parent, body.w - 0.055, 0.16, body.h - 0.055, cx, -0.388, cy, surface('#b8babc'), 0.072)
  box(parent, body.w - 0.159, 0.14, body.h - 0.159, cx, -0.465, cy, surface('#d8dbdd'), 0.055)
  plane(parent, body.w, body.h, cx, 0.012, cy, texture(plate), true)
  plane(parent, body.w * 1.25, body.w * 0.625, cx, -0.545, cy + 0.03, shadowTexture(), true)
  for (const x of [0.5, 16.9])
    for (const z of [0.4, 5.55]) disk(parent, 0.34, 0.08, x, -0.524, z, surface('#494b4e'))
  const socket = surface('#18191b'),
    metal = surface('#989b9d')
  const side = body.x + body.w
  for (const y of [1.5, jackY]) {
    disk(parent, 0.184, 0.054, side, -0.225, y, y === jackY ? surface('#e43129') : metal).rotation.z =
      Math.PI / 2
    disk(parent, 0.142, 0.06, side, -0.225, y, metal).rotation.z = Math.PI / 2
    disk(parent, 0.118, 0.071, side, -0.225, y, socket).rotation.z = Math.PI / 2
  }
  box(parent, 0.063, 0.245, 0.54, side, -0.218, 3.59, metal, 0.026)
  box(parent, 0.073, 0.199, 0.488, side, -0.218, 3.59, socket, 0.026)
  box(parent, 0.085, 0.052, 0.323, side, -0.18, 3.59, metal, 0.012)
  box(parent, 0.06, 0.266, 0.72, side, -0.223, 4.94, metal, 0.029)
  box(parent, 0.085, 0.22, 0.67, side, -0.223, 4.94, socket, 0.036)
  box(parent, 0.169, 0.16, 0.33, side, -0.222, 5.079, surface('#29292b'), 0.025)
  for (const z of [5.014, 5.079, 5.144]) box(parent, 0.02, 0.119, 0.018, side + 0.084, -0.222, z, socket)
  for (const z of [0.014, 5.977]) box(parent, 0.046, 0.348, 0.103, side, -0.252, z, metal, 0.025)
  const leds = Array.from({ length: 5 }, (_, i) =>
    disk(parent, 0.054, 0.01, 17.51, 0.025, 2.13 + i * 0.205, flat(i === 0 ? '#ff5024' : '#75ed79'), 18),
  )
  return leds
}
export function createModel(
  el: HTMLCanvasElement,
  gl: WebGL2RenderingContext,
  invalidate?: () => void,
): Model {
  const renderer = new T.WebGLRenderer({
    canvas: el,
    context: gl,
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'low-power',
  })
  renderer.setClearColor('#ffffff', 0)
  const quality = Math.min(2.5, Math.max(1.45, window.devicePixelRatio))
  renderer.setPixelRatio(quality)
  let motionQuality = quality,
    slow = 0,
    previous = 0
  const scene = new T.Scene(),
    parent = new T.Group(),
    flatCam = new T.OrthographicCamera(-10, 10, 4, -4, 0.1, 120),
    perspective = new T.PerspectiveCamera(32, 1, 3, 420)
  let cam: T.Camera = flatCam
  parent.position.set(-8.87, 0, -3)
  scene.add(parent)
  const keyLight = new T.DirectionalLight(0xfff9f5, 2.25)
  keyLight.position.set(-7, 12, -6)
  scene.add(keyLight)
  const fill = new T.DirectionalLight(0xdce8ff, 0.52)
  fill.position.set(7, 3, 2)
  scene.add(fill)
  const ambient = new T.HemisphereLight(0xffffff, 0xc5ced5, 1.33)
  scene.add(ambient)
  let frame: ReturnType<typeof placeCamera> | undefined
  const studio = roomFor(scene, invalidate ?? (() => {}))
  const leds = buildBody(parent)
  const lead = inputLead(parent)
  let jackEnabled = false
  const controls = parts
    .filter((p) => p.type !== 'display')
    .map((p) =>
      p.type === 'volume' || p.type === 'encoder' ? encoder(parent, p) : instrumentKey(parent, p),
    )
  const printed: T.MeshBasicMaterial[] = []
  // Paint on key caps and the faceplate gets a small amount of the room's
  // reflected color. Leave the self-lit OLED and labels alone.
  parent.traverse((o) => {
    if (
      o instanceof T.Mesh &&
      o.material instanceof T.MeshBasicMaterial &&
      o.material.map &&
      ((o.material.map.image as HTMLCanvasElement).width === 3308 || !o.material.transparent)
    )
      printed.push(o.material)
  })
  const display = canvas(960, 480),
    ctx = display.getContext('2d')!,
    tex = texture(display)
  box(parent, 3.978, 0.062, 1.962, 6, 0.025, 1, flat('#101114'), 0.032)
  plane(parent, 3.87, 1.87, 6, 0.059, 1, tex)
  const hands = (['L', 'R'] as Hand[]).map((hand) => makeHand(hand, invalidate))
  for (const h of hands) parent.add(h.parent)
  const ray = new T.Raycaster(),
    point = new T.Vector3(),
    floor = new T.Plane(new T.Vector3(0, 1, 0), -0.16)
  const roots = controls.map((c) => c.root)
  let w = 1,
    h = 1,
    displayAt = 0,
    lastRev = -1,
    lift = 0
  function project(state: SceneState, dt: number) {
    const az = state.yaw,
      tilt = state.pitch,
      ratio = w / h
    if (!frame || frame.place !== useVisual.getState().place) {
      frame = placeCamera(el)
      studio.set(frame.place)
      const light = places[frame.place]
      const tint = new T.Color(0xffffff)
      if (frame.place !== 'void') tint.lerp(new T.Color(light.key), 0.26).lerp(new T.Color(light.sky), 0.18)
      for (const mat of printed) mat.color.copy(tint)
      keyLight.position.set(...light.sun)
      keyLight.color.setHex(light.key)
      keyLight.intensity = light.light
      fill.color.setHex(light.fill)
      ambient.color.setHex(light.sky)
      ambient.groundColor.setHex(light.ground)
    }
    if (frame.place !== 'void') {
      cam = perspective
      placeView(perspective, frame.place, state, ratio, jackEnabled)
      return
    }
    cam = flatCam
    const target = state.gestures.length ? 1.12 : 0
    if (state.fixedFrame) lift = 1.12
    else
      lift +=
        (target - lift) *
        (document.documentElement.classList.contains('reduced-motion') ? 1 : 1 - Math.exp(-dt * 19))
    const extra = jackEnabled ? 1.14 : 0
    const sin = Math.abs(Math.sin(az)),
      cos = Math.cos(az)
    const half =
      Math.max(9.93 + extra, (3.47 + lift + Math.sin(tilt) * 0.48 + sin * 7.8) * ratio) / state.zoom
    flatCam.left = -half
    flatCam.right = half
    flatCam.top = half / ratio
    flatCam.bottom = -half / ratio
    cam.position.set(
      Math.sin(az) * Math.sin(tilt) * 40,
      Math.cos(tilt) * 40,
      Math.cos(az) * Math.sin(tilt) * 40 + lift,
    )
    cam.up.set(-Math.sin(az), 0, -Math.cos(az))
    cam.lookAt(0, 0, lift)
    flatCam.updateProjectionMatrix()
    cam.translateX(extra * cos)
    cam.updateMatrixWorld()
  }
  return {
    ambientFrame: studio.ambientFrame,
    update(state, t, dt, moving = false) {
      // Only reduce supersampling after repeated long animation frames.
      // Keep the faceplate sharp at rest, even on a software GL renderer.
      const elapsed = t - previous
      previous = t
      if (!moving || elapsed > 1500) slow = 0
      else if (elapsed > 47) slow += elapsed > 110 ? 2 : 1
      else slow = Math.max(0, slow - 1)
      if (slow >= 6) {
        motionQuality = Math.max(0.72, Math.round(motionQuality * 0.76 * 10) / 10)
        slow = 0
      }
      const ratio = moving ? motionQuality : quality
      if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio)
      const screen = state.preview ?? machine
      jackEnabled = !state.panel && screen.page === 'input'
      const plugged = screen.lineIn ?? screen.settings.input[0] === 1
      lead.visible = state.panel ? state.plug === 1 : plugged || state.plug !== undefined
      lead.position.x = body.x + body.w + (1 - (state.plug ?? 1)) * 1.15
      project(state, dt)
      if (t - displayAt > 54 || lastRev !== machine.revision || !displayAt) {
        if (state.panel) ctx.drawImage(state.panel, 0, 0, ctx.canvas.width, ctx.canvas.height)
        else drawDisplay(ctx, state.screenTime ?? t, state.preview ?? exampleScreen(state.example))
        tex.needsUpdate = true
        displayAt = t
        lastRev = machine.revision
      }
      for (const ctrl of controls) ctrl.update(state, t, dt)
      for (const hand of hands) hand.update(state.gestures, dt)
      const vol = state.preview ? Math.max(0, ...screen.tape.peaks) : engine.level
      leds.forEach(
        (l, i) =>
          (l.visible = screen.page === 'help' || (i === 4 && !!screen.keys.size) || vol > (5 - i) * 0.057),
      )
      studio.advance(t)
      renderer.render(scene, cam)
      if (el.dataset.room !== studio.ready) {
        if (studio.ready) el.dataset.room = studio.ready
        else delete el.dataset.room
      }
    },
    resize(width, height) {
      w = width
      h = height
      frame = undefined
      renderer.setSize(w, h, false)
    },
    pick(x, y) {
      ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), cam)
      if (jackEnabled && lead.visible && ray.intersectObject(lead, true).length) return 'line'
      const hits = ray.intersectObjects(roots, true)
      if (hits.length) return hits[0].object.parent?.userData.id
      if (!ray.ray.intersectPlane(floor, point)) return
      parent.worldToLocal(point)
      if (jackEnabled && Math.abs(point.x - body.x - body.w) < 0.38 && Math.abs(point.z - jackY) < 0.42)
        return 'line'
      return parts.find((p) => Math.abs(point.x - p.x) < p.w * 0.5 && Math.abs(point.z - p.y) < p.h * 0.5)
        ?.id
    },
    destroy() {
      studio.release()
      delete el.dataset.room
      hands.forEach((v) => v.destroy())
      scene.traverse((o) => {
        if (o instanceof T.Mesh || o instanceof T.Sprite) {
          o.geometry.dispose()
          const mats = Array.isArray(o.material) ? o.material : [o.material]
          for (const mat of mats) {
            mat.map?.dispose()
            mat.dispose()
          }
        }
      })
      renderer.dispose()
      // A React effect can remount the renderer on the same canvas.
      if (!el.isConnected) renderer.forceContextLoss()
    },
  }
}
