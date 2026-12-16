import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { tableY, type Place, places } from './places'

// The GLBs contain a lighting bake, including light occlusion by the OP-1.
// Leave the keys, hands, display, live reflections and moving objects dynamic.
function finish(material: T.MeshBasicMaterial, sun: T.Vector3, time: { value: number }) {
  const name = material.name
  if (material.map) material.map.anisotropy = 4
  if (name === 'water' || name === 'shade') {
    material.transparent = true
    material.opacity = name === 'water' ? 0.185 : 0.43
    material.depthWrite = false
  }
  const gloss: { [key: string]: number } = {
    ceramic: 0.36,
    metal: 0.72,
    polish: 0.19,
    water: 0.52,
    walnut: 0.064,
    glass: 0.6,
    grooves: 0.19,
  }
  const highlights = gloss[name]
  const timber = name === 'walnut' || name === 'pine'
  const woven = ['felt', 'twill', 'wool'].includes(name)
  if (!highlights && !timber && !woven && name !== 'fish' && name !== 'glow') return
  material.customProgramCacheKey = () => name
  material.onBeforeCompile = (shader) => {
    shader.uniforms.roomSun = { value: sun }
    shader.uniforms.roomTime = time
    const varyings = 'uniform float roomTime; varying vec3 roomPoint; varying vec3 roomNormal;\n'
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      ${name === 'fish' ? 'transformed.z+=.083*sin(roomTime*2.5+position.x*1.585)*pow(max(-position.x,0.),1.51);' : ''}
      roomPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      roomNormal=mat3(modelMatrix)*normal;
    `,
      )
    shader.fragmentShader = varyings + 'uniform vec3 roomSun;\n' + shader.fragmentShader
    if (timber)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec3 grain=texture2D(map,vMapUv).rgb;
      float tone=dot(grain,vec3(0.29,0.57,0.14));
      diffuseColor.rgb*=clamp(0.27+tone*${name === 'walnut' ? '4.75' : '4.95'},.33,1.9);
    `,
      )
    if (woven)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 thread=vec2(roomPoint.x+roomPoint.y*.91,roomPoint.z+roomPoint.y)*${name === 'wool' ? '75.0' : '115.0'};
      float closeUp=1.-smoothstep(1.2,4.2,length(fwidth(thread)));
      diffuseColor.rgb*=1.+closeUp*.117*(cos(thread.x+thread.y)+sin(thread.y-thread.x));
    `,
      )
    if (name === 'water')
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec2 p=roomPoint.xz;
      float t=roomTime*.7;
      float x=p.x+.186*cos(p.y*4.2+t);
      float z=p.y+.11*sin(t+1.81*p.x)+.076*sin(3.*p.y+2.1*p.x-t);
      float wave=cos(8.3*z+1.9*cos(2.1*x+t)-t*1.35)*sin(2.61*x+1.56*z+t);
      float bounce=pow(max(0.,wave),7.)*.43;
      float circles=0.;
      for(int i=0; i<3; i++){
        vec2 center=i==0?vec2(-4.31,-10.46):i==1?vec2(6.4,-8.82):vec2(.89,-15.);
        float d=length(p-center);
        float radius=mod(t*1.7+float(i)*1.62,5.);
        float f=1.-smoothstep(.018,.083,abs(d-radius));
        f+=.66*(1.-smoothstep(.024,.064,abs(d-radius+.45)));
        circles+=f*(1.-radius/5.)*min(1.,d);
      }
      vec3 shimmer=mix(vec3(.081,.38,.37),vec3(.73,.915,.92),bounce);
      outgoingLight+=shimmer*bounce+vec3(.765,.945,.933)*circles;
      diffuseColor.a+=min(.41,bounce+circles*.41);
      #include <opaque_fragment>
    `,
      )
    if (name === 'glow')
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float heat=1.-smoothstep(0.,1.36,abs(roomPoint.y-2.14));
      diffuseColor.rgb+=heat*vec3(.47,.49,.248);
    `,
      )
    if (name === 'grooves')
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 q=roomPoint.xz-vec2(-5.65,-10.139);
      float r=length(q);
      // The concentric groove highlights follow the listener. Only the
      // physical record and the label rotate under the stationary stylus.
      vec2 rad=normalize(q);
      vec2 view=normalize(cameraPosition.xz-roomPoint.xz);
      float band=abs(dot(rad,normalize(view+vec2(-.93,.26))));
      float glint=.016+.266*pow(band,27.)+.22*pow(band,162.);
      float groove=cos(r*58.)*(1.-smoothstep(.006,.083,fwidth(r)));
      diffuseColor.rgb+=glint*(1.+.28*groove)*vec3(.79,.68,.63);
    `,
      )
    if (highlights)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 n=normalize(roomNormal);
      vec3 eye=normalize(cameraPosition-roomPoint);
      vec3 h=normalize(roomSun+eye);
      float fresnel=pow(1.-max(0.,dot(n,eye)),4.);
      vec3 reflection=reflect(-eye,n);
      float stripe=1.-smoothstep(.012,.08,abs(reflection.x+.58-.24*reflection.z));
      float shine=pow(max(0.,dot(h,n)),85.)+stripe*.28*max(0.,reflection.y)+.14*fresnel;
      outgoingLight+=vec3(1.,.91,.84)*${highlights.toFixed(3)}*shine;
      #include <opaque_fragment>
    `,
      )
  }
}

// A thin layer of snowfall between the casement and the distant pines.
// The points live outside the window, so its trim naturally obscures them.
function snow(group: T.Group, clock: { value: number }) {
  const coords = new Float32Array(760 * 3)
  let seed = 119
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < coords.length; i += 3) {
    coords[i] = (rand() - 0.5) * 51
    coords[i + 1] = rand() * 25
    coords[i + 2] = -10 - rand() * 19
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(coords, 3))
  const coat = new T.ShaderMaterial({
    uniforms: { roomTime: clock },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float roomTime;
      varying float opacity;
      void main(){
        vec3 p=position;
        float speed=.68+fract(p.x*72.52)*.81;
        p.y=mod(p.y-roomTime*speed,25.)-9.;
        p.x+=.44*sin(roomTime*.86+p.y*.435+p.x);
        vec4 point=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*point;
        gl_PointSize=(.8+fract(p.z*18.284)*3.1)*43./max(15.,-point.z);
        opacity=.86*smoothstep(-8.,-3.,p.y)*smoothstep(0.,4.,p.y+10.);
      }`,
    fragmentShader: `
      varying float opacity;
      void main(){
        gl_FragColor=vec4(1.,.98,.995,opacity*(1.-smoothstep(.11,.5,distance(gl_PointCoord,vec2(.5)))));
      }`,
  })
  group.add(new T.Points(geometry, coat))
}

function halo(
  group: T.Group,
  position: [number, number, number],
  size: number,
  color: number,
  opacity: number,
) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!,
    gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [t, a] of [
    [0, 1],
    [0.25, 0.64],
    [0.55, 0.21],
    [0.79, 0.055],
    [1, 0],
  ])
    gradient.addColorStop(t, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 128, 128)
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: new T.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
      color,
      opacity,
      blending: T.AdditiveBlending,
    }),
  )
  sprite.scale.setScalar(size)
  sprite.position.set(...position)
  group.add(sprite)
}

function release(group: T.Group) {
  const maps = new Set<T.Texture>()
  const mats = new Set<T.Material>()
  group.traverse((item) => {
    if (!(item instanceof T.Mesh || item instanceof T.Points || item instanceof T.Sprite)) return
    if (!(item instanceof T.Sprite)) item.geometry.dispose()
    for (const mat of Array.isArray(item.material) ? item.material : [item.material]) {
      mats.add(mat)
      if (mat.map) maps.add(mat.map)
    }
  })
  mats.forEach((m) => m.dispose())
  maps.forEach((map) => {
    if (typeof ImageBitmap !== 'undefined' && map.image instanceof ImageBitmap) map.image.close()
    map.dispose()
  })
}

export function roomFor(scene: T.Scene, invalidate: () => void) {
  let current: Place = 'void'
  let group: T.Group | undefined, request: AbortController | undefined
  const clock = { value: 0 }
  const systemStill = window.matchMedia('(prefers-reduced-motion: reduce)')
  const still = () => systemStill.matches || document.documentElement.classList.contains('reduced-motion')
  let moving: ((t: number) => void)[] = []
  let last = 0
  function clear() {
    scene.background = null
    scene.fog = null
    request?.abort()
    request = undefined
    if (group) {
      scene.remove(group)
      release(group)
      group = undefined
    }
    moving = []
  }
  return {
    set(place: Place) {
      if (place === current) return
      current = place
      clear()
      if (place === 'void') return
      const { signal } = (request = new AbortController())
      const sun = new T.Vector3(...places[place].sun).normalize()
      fetch('/places/' + place + '.glb', { signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Environment unavailable.')
          const result = await new GLTFLoader().parseAsync(await response.arrayBuffer(), '')
          if (signal.aborted) {
            release(result.scene)
            return
          }
          group = result.scene
          group.position.y = tableY
          group.traverse((item) => {
            if (!(item instanceof T.Mesh)) return
            finish(item.material, sun, clock)
            const motion = item.userData.motion
            if (motion === 'Spin') moving.push((t) => (item.rotation.y = -t * Math.PI * 1.5))
            if (motion === 'KoiA' || motion === 'KoiB' || motion === 'KoiC') {
              const base = item.position.clone(),
                phase = motion === 'KoiA' ? 0 : motion === 'KoiB' ? 2.09 : 4.19
              const radius = motion === 'KoiB' ? 6.04 : 6.55
              moving.push((t) => {
                const a = t * 0.168 + phase
                item.position.x = base.x + Math.sin(a) * radius
                item.position.z = base.z + Math.cos(a) * 2.66
                item.rotation.y =
                  Math.atan2(2.66 * Math.sin(a), radius * Math.cos(a)) + 0.032 * Math.sin(t * 2.5)
              })
            }
          })
          if (place === 'cabin') {
            snow(group, clock)
            halo(group, [8.86, 3.38, -4.43], 7.3, 0xff8933, 0.412)
            halo(group, [-0.64, -4.58, -16.34], 4.16, 0xff8533, 0.36)
          }
          if (place === 'desk') {
            halo(group, [7.76, 4.05, -6.86], 7.35, 0xff7b24, 0.39)
            halo(group, [-7.77, 2.95, -5.51], 5.91, 0xff68b1, 0.19)
            for (let i = 25; i < 48; i += 3) {
              const x = -24 + (i * 48) / 74
              halo(group, [x, 1 + 0.022 * ((x % 12) - 6) ** 2, -11.27], 1.8, 0xff983f, 0.58)
            }
          }
          scene.background = new T.Color(
            place === 'garden'
              ? 0xabc9b8
              : place === 'cabin'
                ? 0x9f9bc4
                : place === 'flight'
                  ? 0x594161
                  : 0x2b1f2d,
          )
          if (place === 'garden') scene.fog = new T.Fog(0xabc9b8, 44, 94)
          if (place === 'cabin') scene.fog = new T.Fog(0x968ab1, 51, 91)
          scene.add(group)
          invalidate()
        })
        .catch(() => {
          if (!signal.aborted) invalidate() // The matching still remains behind the live controls.
        })
    },
    get ready() {
      return group ? current : undefined
    },
    ambientFrame: (now: number) =>
      !!group && (moving.length > 0 || current === 'cabin') && now - last >= 66 && !still(),
    advance(now: number) {
      const t = still() ? 0 : now / 1000
      clock.value = t
      for (const fn of moving) fn(t)
      last = now
    },
    release: clear,
  }
}
