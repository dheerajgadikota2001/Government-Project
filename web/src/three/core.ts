import * as THREE from 'three'
import { settingsFor, wantAntialias, type Level } from './governor'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
export { THREE }

// One small engine for every model on the site. A real place (scenes/place.ts) fills its frame to the horizon under its own
// sky; the two charts (money, the district map) are a clean model on a stand: soft shadows, neutral clay colours, no
// party colours.

export type Quality = 'high' | 'low'
export type Mode = 'inline' | 'explore'
export type { Level }

/** Kept for scenes that ask for a coarse quality: level 3 is "high", anything lower is "low". */
export const qualityOf = (level: Level): Quality => (level >= 3 ? 'high' : 'low')

/** The screen the models are drawn for. A drawing thread cannot ask the screen itself: the page tells it. */
export const screenOf = { dpr: typeof devicePixelRatio === 'number' ? devicePixelRatio : 1 }

/** How many device pixels to draw per CSS pixel. Small canvases get the screen's full sharpness up to
 *  the level's cap; large ones are held to the level's pixel budget so a phone never draws more than
 *  it can keep smooth. Explore allows more, because the point of exploring is to zoom in and read detail. */
export function pixelRatioFor(w: number, h: number, mode: Mode, level: Level) {
  const { budget, cap } = settingsFor(Math.max(1, level) as Level, mode)
  const dpr = screenOf.dpr || 1
  const byBudget = Math.sqrt(budget / Math.max(1, w * h))
  return Math.max(1, Math.min(dpr, cap, byBudget))
}

/** Colours every model shares. Built parts are clay white; planned parts are ghosts; the accent marks the build line. */
export type Palette = ReturnType<typeof paletteOf>
export type Look = { dark: boolean; accent: string; accent2: string }
/** The page's theme, read from the page itself. */
export function readLook(): Look {
  const cs = getComputedStyle(document.documentElement)
  const g = (k: string, f: string) => cs.getPropertyValue(k).trim() || f
  return { dark: document.documentElement.classList.contains('dark'), accent: g('--chart-1', '#2563EB'), accent2: g('--chart-2', '#D2457F') }
}
export function paletteOf({ dark, accent, accent2 }: Look) {
  return {
    dark,
    accent: new THREE.Color(accent),
    accent2: new THREE.Color(accent2),
    ink: new THREE.Color(dark ? '#E9E7E2' : '#26262B'),
    clay: new THREE.Color('#FBFAF8'),       // built: near-white model clay
    stone: new THREE.Color('#D5D4D1'),      // land: neutral stone, never sand-yellow
    stone2: new THREE.Color('#BAB9B5'),     // land low down, earthworks
    plinth: new THREE.Color(dark ? '#3A3B41' : '#2F3034'),   // a dark stand makes the model stand out
    plinthSide: new THREE.Color(dark ? '#2A2B30' : '#26272B'),
    water: new THREE.Color('#8CA3B1'),      // slate water, not a bright blue
    asphalt: new THREE.Color('#55565B'),
    steel: new THREE.Color('#B9BDC3'),
    rock: new THREE.Color('#A39E95'),
    wood: new THREE.Color('#EEECE8'),       // model trees: pale wood, never green
    ghost: new THREE.Color(dark ? '#C9CBD3' : '#5A5C66'),
  }
}

export type Stage = {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  sun: THREE.DirectionalLight
  palette: Palette
  quality: Quality
  level: Level
  mode: Mode
  /** Move to another level without rebuilding the model: sharpness and shadows change in place. */
  setLevel: (level: Level) => void
  /** When the reader is turning the model by hand, scenes must not move the camera. */
  locked: boolean
  /** Where the scene last framed the camera: the point it looks at, and the model's bounds. */
  fitTarget: THREE.Vector3 | null
  fitBounds: THREE.Box3 | null
  /** Called every frame with seconds since start; return true to keep animating. */
  onFrame: Set<(t: number, dt: number) => void>
  resize: (w: number, h: number) => void
  render: () => void
  dispose: () => void
  /** One screen dot as a tangent: times a distance, it is how big a dot is out there. Read by the road shader. */
  dot: { value: number }
  /** Run before each drawing: a model picks how much detail each part of it deserves from here. */
  beforeRender: (() => void) | null
  /** Something in the model has changed (a picture arrived, the sky is ready): draw again, and sharpen again. */
  changed: () => void
  version: number
  /** Set by a model whose sun stands still: its shadows are drawn once and kept, and it can sharpen itself at rest. */
  still: { dir: THREE.Vector3; radius: number; focus?: () => { at: THREE.Vector3; r: number; tall: number } } | null
  /** 1 while the light is the sun, 0 while it stands in for a piece of the sky: only the sun may glint on water and glass. */
  sunny: { value: number }
  /** One more look at the resting model for the sharp picture. Returns true while there is more to gain. */
  sharpen: () => boolean
  /** The share of the full number of dots drawn while a hand moves the model: 1 is all of them. */
  pace: number
  setPace: (to: number) => void
}

/** `solid`: the model fills its whole frame (a real place with its sky), so nothing of the page may shine through leaf edges. */
export function createStage(canvas: HTMLCanvasElement, startLevel: Level, mode: Mode = 'inline', look: Look = readLook(), at?: { w: number; h: number }, solid = false): Stage {
  let level: Level = Math.max(1, startLevel) as Level
  // preserveDrawingBuffer stays off: keeping every frame costs memory bandwidth on phones. The still
  // picture is taken right after a render, in the same task, when the buffer is still intact.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: wantAntialias(level, screenOf.dpr), alpha: !solid, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  const w0 = at?.w ?? (canvas.clientWidth || 300), h0 = at?.h ?? (canvas.clientHeight || 300)
  renderer.setPixelRatio(pixelRatioFor(w0, h0, mode, level))
  // Planes that cut a model are how the built share of a work grows and shrinks without rebuilding it.
  renderer.localClippingEnabled = true
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  const pmrem = new THREE.PMREMGenerator(renderer)
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environment = envTex
  scene.environmentIntensity = 0.42

  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 400)

  // A warm sun from the upper left, a cool sky fill, and a faint bounce from the ground.
  const hemi = new THREE.HemisphereLight(0xf3f4f6, 0xb3b0aa, 0.78)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfffdf9, 3.1)
  sun.position.set(-18, 26, 14)
  sun.castShadow = true
  const shadowSize = settingsFor(level, mode).shadow
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  sun.shadow.radius = level >= 3 ? 4 : 2
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.02
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 80
  scene.add(sun)
  scene.add(sun.target)

  const palette = paletteOf(look)
  const onFrame = new Set<(t: number, dt: number) => void>()

  let size = { w: w0, h: h0 }
  const resize = (w: number, h: number) => {
    size = { w, h }
    renderer.setPixelRatio(pixelRatioFor(w, h, mode, level) * stage.pace)
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
    renderer.shadowMap.needsUpdate = true
  }
  // At level 1 the shadow is redrawn every eighth frame instead of every frame. The models move
  // slowly, so a shadow a quarter of a second old is invisible, and the shadow pass is the second
  // most expensive thing a phone draws after the pixels themselves.
  let frameNo = 0
  const dot = { value: 0.001 }
  const sharp = createSharpener()
  const render = () => {
    sharp.reset()
    stage.beforeRender?.()
    dot.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, renderer.domElement.height)
    if (stage.still) aimShadow(stage, stage.still.dir)
    else if (level < 2) renderer.shadowMap.needsUpdate = frameNo++ % 8 === 0
    renderer.render(scene, camera)
  }
  const setLevel = (to: Level) => {
    const next = Math.max(1, to) as Level
    if (next === level) return
    level = next
    stage.level = level
    stage.quality = qualityOf(level)
    const s = settingsFor(level, mode)
    if (sun.shadow.mapSize.x !== s.shadow) {
      sun.shadow.mapSize.set(s.shadow, s.shadow)
      sun.shadow.map?.dispose()
      sun.shadow.map = null   // three makes a new map of the new size on the next render
    }
    sun.shadow.radius = level >= 3 ? 4 : 2
    // a sun that stands still keeps drawing its shadow only when asked; the new, empty shadow picture has to be asked for
    renderer.shadowMap.autoUpdate = s.shadowEveryFrame && !stage.still
    renderer.shadowMap.needsUpdate = true
    aimed.delete(stage)
    resize(size.w, size.h)
  }
  renderer.shadowMap.autoUpdate = settingsFor(level, mode).shadowEveryFrame
  const dispose = () => {
    onFrame.clear()
    sharp.dispose()
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach(disposeMaterial)
      else if (mat) disposeMaterial(mat)
    })
    envTex.dispose()
    scene.environment?.dispose()
    pmrem.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  const stage: Stage = { renderer, scene, camera, sun, palette, quality: qualityOf(level), level, mode, setLevel, locked: false, fitTarget: null, fitBounds: null, onFrame, resize, render, dispose,
    dot, beforeRender: null, version: 0, changed: () => { stage.version++; aimed.delete(stage) }, still: null, sunny: { value: 1 }, sharpen: () => !!stage.still && sharp.step(stage, hemi, aimShadow),
    pace: 1, setPace: (to) => { if (Math.abs(to - stage.pace) < 0.01) return; stage.pace = to; renderer.setPixelRatio(pixelRatioFor(size.w, size.h, mode, level) * to) } }
  return stage
}

// ---------------------------------------------------------------- shadows of a sun that stands still

const aimed = new WeakMap<Stage, { c: THREE.Vector3; r: number; dir: THREE.Vector3 }>()
const _ray = new THREE.Vector3(), _hit = new THREE.Vector3()
/** Point the shadow at the land in view, and draw it again only when the view has moved on. Close up the same shadow
 *  picture covers a smaller piece of land, so a house's shadow is as sharp as the house. */
function aimShadow(stage: Stage, dir: THREE.Vector3) {
  const { camera: cam, sun, still } = stage
  if (!still) return
  cam.updateMatrixWorld()
  let want: number, tall = still.radius * 2.5
  if (still.focus) { const f = still.focus(); _hit.copy(f.at); want = f.r; tall = f.tall }
  else {
    _ray.set(0, 0, -1).transformDirection(cam.matrixWorld)
    const d = _ray.y < -0.02 ? Math.min(still.radius * 3, cam.position.y / -_ray.y) : still.radius * 3
    _hit.copy(cam.position).addScaledVector(_ray, d)
    want = Math.max(0.6, d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * Math.max(1, cam.aspect) * 2.1)
  }
  want = Math.min(still.radius, want)
  const all = want >= still.radius * 0.92
  if (all) _hit.set(0, 0, 0)
  const last = aimed.get(stage)
  if (last && last.dir.distanceToSquared(dir) < 1e-10 && want < last.r * 1.02 && want > last.r * 0.55 && _hit.distanceTo(last.c) < last.r * 0.16) { stage.renderer.shadowMap.needsUpdate = false; return }
  const r = all ? still.radius : Math.min(still.radius, want * 1.18), away = Math.min(still.radius * 2.5, r * 1.6 + tall)
  const sc = sun.shadow.camera as THREE.OrthographicCamera
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 0; sc.far = away * 2
  sc.updateProjectionMatrix()
  if (still.focus) {
    // the smaller the piece of land, the finer the shadow's dots, and the less it has to be lifted off what casts it
    const dot = (2 * r) / sun.shadow.mapSize.x
    // a wide soft rim is not asked of the shadow picture itself: at rest the sun's own width gives it, look after look
    sun.shadow.normalBias = dot * 1.6; sun.shadow.bias = (-dot * 0.8) / sc.far; sun.shadow.radius = 1.1
  }
  sun.target.position.copy(_hit); sun.target.updateMatrixWorld()
  sun.position.copy(_hit).addScaledVector(dir, away)
  stage.renderer.shadowMap.needsUpdate = true
  aimed.set(stage, { c: _hit.clone(), r, dir: dir.clone() })
}

/** A sun fixed where it stood when the satellite passed: degrees clockwise from north, degrees up. */
export function sunFrom(stage: Stage, azimuth: number, up: number, radius: number, focus?: () => { at: THREE.Vector3; r: number; tall: number }) {
  const a = THREE.MathUtils.degToRad(azimuth), e = THREE.MathUtils.degToRad(up)
  stage.still = { dir: new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).normalize(), radius, focus }
  stage.renderer.shadowMap.autoUpdate = false
  stage.renderer.shadowMap.needsUpdate = true
}

// ---------------------------------------------------------------- the sharp picture

// While a model turns it is drawn once per frame, plainly, so it stays quick. The moment it rests it is drawn some forty
// times more (sixteen on a weak phone), each time from a hair to the side and with the light from a slightly different place, and the average is
// shown. That is how a photograph gathers light: edges lose their steps, shadows get their soft rim, and corners and the
// ground between houses go dark because the sky does not reach them. Then the model stops drawing altogether, so a page
// at rest costs the phone nothing. No extra file is downloaded for any of it.

const looksFor = (level: Level) => [16, 16, 24, 40][level], SUNNY = 4         // one look in four is lit by the sun, three by a piece of the sky
const radical = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }

function createSharpener() {
  let sum: THREE.WebGLRenderTarget | null = null, one: THREE.WebGLRenderTarget | null = null, first: THREE.WebGLRenderTarget | null = null
  let n = 0, able: boolean | null = null
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), room = new THREE.Scene()
  quad.frustumCulled = false; room.add(quad)
  const V = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
  const add = new THREE.ShaderMaterial({
    vertexShader: V, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = min(texture2D(t, vUv), vec4(12.0)); }',
    uniforms: { t: { value: null } }, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
  })
  const show = new THREE.ShaderMaterial({
    vertexShader: V,
    // the engine's own tone curve, applied to the average rather than to each look
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform sampler2D a; uniform float n; uniform float k; uniform float ex;
      vec3 tone(vec3 c) { c *= ex; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
        float d = 0.24, q = 1.0 - d * d / (p + d - 0.76); c *= q / p; return mix(c, vec3(q), 1.0 - 1.0 / (0.15 * (p - q) + 1.0)); }
      void main() { vec4 s = mix(texture2D(a, vUv), texture2D(t, vUv) / n, k); vec3 c = clamp(tone(s.rgb), 0.0, 1.0);
        gl_FragColor = vec4(mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))), s.a); }`,
    uniforms: { t: { value: null }, a: { value: null }, n: { value: 1 }, k: { value: 0 }, ex: { value: 1 } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  })
  const dir = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3()
  return {
    reset() { n = 0 },
    dispose() { sum?.dispose(); one?.dispose(); first?.dispose(); add.dispose(); show.dispose(); quad.geometry.dispose() },
    step(stage: Stage, hemi: THREE.HemisphereLight, aim: (s: Stage, d: THREE.Vector3) => void): boolean {
      const { renderer: r, camera: cam, scene, sun, still } = stage, LOOKS = looksFor(stage.level)
      if (n >= LOOKS || !still) return false
      able ??= !!r.getContext().getExtension('EXT_color_buffer_half_float') || !!r.getContext().getExtension('EXT_color_buffer_float')
      if (!able) return false
      const w = r.domElement.width, h = r.domElement.height
      if (!sum || sum.width !== w || sum.height !== h) {
        sum?.dispose(); one?.dispose(); first?.dispose()
        const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false }
        sum = new THREE.WebGLRenderTarget(w, h, o); one = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true }); first = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples: 0 })
      }
      const auto = r.autoClear, power = sun.intensity, fill = hemi.intensity
      r.autoClear = true
      if (n === 0) {
        aim(stage, still.dir)
        r.setRenderTarget(first); r.render(scene, cam)          // the plain look, to fade away from
        r.setRenderTarget(sum); r.clear()
      }
      const sunny = n % SUNNY === 0, i = n + 1
      if (sunny) {
        // a spot on a sun a little wider than the real one, so shadows get a soft rim
        const a = radical(i, 5) * Math.PI * 2, q = Math.sqrt(radical(i, 7)) * 0.018
        u.set(0, 1, 0).cross(still.dir).normalize(); v.crossVectors(still.dir, u)
        dir.copy(still.dir).addScaledVector(u, Math.cos(a) * q).addScaledVector(v, Math.sin(a) * q).normalize()
        sun.intensity = power * SUNNY
      } else {
        // a piece of the sky: every piece counts the same, so where the sky is hidden the ground goes dark
        const a = radical(i, 2) * Math.PI * 2, y = 0.12 + 0.88 * radical(i, 3), s = Math.sqrt(1 - y * y)
        dir.set(Math.cos(a) * s, y, Math.sin(a) * s)
        sun.intensity = (fill * 0.82 * 2 * SUNNY) / (SUNNY - 1)
      }
      // what the ground and the walls around throw back: on real land it reaches into every lane and porch
      hemi.intensity = fill * (still.focus ? 0.34 : 0.18)
      aim(stage, dir)
      cam.setViewOffset(w, h, radical(i, 2) - 0.5, radical(i, 3) - 0.5, w, h)
      stage.sunny.value = sunny ? 1 : 0
      r.setRenderTarget(one); r.render(scene, cam)
      cam.clearViewOffset()
      stage.sunny.value = 1; sun.intensity = power; hemi.intensity = fill
      r.autoClear = false
      add.uniforms.t.value = one!.texture; quad.material = add
      r.setRenderTarget(sum); r.render(room, flat)
      n++
      r.setRenderTarget(null)
      if (n % SUNNY === 0) {
        show.uniforms.t.value = sum!.texture; show.uniforms.a.value = first!.texture; show.uniforms.n.value = n; show.uniforms.ex.value = r.toneMappingExposure
        show.uniforms.k.value = Math.min(1, Math.max(0, (n - 4) / (LOOKS * 0.55)))
        quad.material = show; r.render(room, flat)
      }
      r.autoClear = auto
      if (n >= LOOKS) { aim(stage, still.dir); return false }
      return true
    },
  }
}

/** A picture for a model, unpacked away from the drawing. `flip` gives it the way three.js expects a file: foot first. */
export async function loadPicture(url: string, flip = false): Promise<ImageBitmap> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(flip ? { imageOrientation: 'flipY' as const } : {}) })
}

function disposeMaterial(m: THREE.Material) {
  for (const v of Object.values(m)) if (v instanceof THREE.Texture) { v.dispose(); (v.image as { close?: () => void } | null)?.close?.() }
  m.dispose()
}

/** A floor that only shows the soft shadow, so the model seems to stand on the page itself. */
export function shadowFloor(size: number, opacity = 0.18) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({ opacity, transparent: true }))
  m.rotation.x = -Math.PI / 2
  m.receiveShadow = true
  m.userData.noFit = true
  return m
}

/** Light a realistic model from a real sky: the sun's position sets the colour of the light and of
 *  every reflection (water, steel, glass). The sky itself is not drawn; the page stays the backdrop. */
export async function useSky(stage: Stage, elevationDeg = 38, azimuthDeg = 215) {
  const { Sky } = await import('three/addons/objects/Sky.js')
  // the model may have been put away while the sky module loaded
  if (stage.renderer.getContext().isContextLost()) return null
  const sky = new Sky()
  sky.scale.setScalar(1000)
  const u = sky.material.uniforms
  u.turbidity.value = 6
  u.rayleigh.value = 0.9
  u.mieCoefficient.value = 0.004
  u.mieDirectionalG.value = 0.82
  const phi = THREE.MathUtils.degToRad(90 - elevationDeg), theta = THREE.MathUtils.degToRad(azimuthDeg)
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, phi, theta)
  u.sunPosition.value.copy(sunDir)
  const tmp = new THREE.Scene()
  tmp.add(sky)
  const pmrem = new THREE.PMREMGenerator(stage.renderer)
  let env: THREE.Texture
  try { env = pmrem.fromScene(tmp as unknown as THREE.Scene, 0).texture } catch { pmrem.dispose(); return null } finally { /* nothing */ }
  pmrem.dispose()
  sky.geometry.dispose(); sky.material.dispose()
  const old = stage.scene.environment
  stage.scene.environment = env
  stage.scene.environmentIntensity = 0.2
  old?.dispose()
  return sunDir
}
