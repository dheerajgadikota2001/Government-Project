import * as THREE from 'three'
import { detailFor, settingsFor, wantAntialias, type Level } from './governor'
import { createFilm, prepare, type Film } from './film'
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
  /** How much of the model was built (governor.ts, `detailFor`). Unlike the level it never changes. */
  detail: Level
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
  /** How much finer the finished picture is than the frame being drawn: a dot of the picture over a dot of the frame, 1 at rest.
   *  Paint may then be as fine as the picture, not the frame: the frames before fill in what one frame is too coarse to hold. */
  fine: { value: number }
  /** Run before each drawing: a model picks how much detail each part of it deserves from here. `dot`: how big a dot of this
   *  drawing is, as a tangent; 0 for a rest, which is drawn with everything there is. */
  beforeRender: ((dot: number) => void) | null
  /** Something in the model has changed (a picture arrived, the sky is ready): draw again, and sharpen again. */
  changed: () => void
  version: number
  /** Set by a model whose sun stands still: its shadows are drawn once and kept, and it can sharpen itself at rest. */
  still: { dir: THREE.Vector3; radius: number; focus?: () => { at: THREE.Vector3; r: number; tall: number } } | null
  /** 1 while the light is the sun, 0 while it stands in for a piece of the sky: only the sun may glint on water and glass. */
  sunny: { value: number }
  /** One more look at the resting model for the sharp picture. Returns true while there is more to gain. */
  sharpen: () => boolean
  /** The share of the picture's dots drawn, along each side, while the model moves (film.ts makes the full picture of them). */
  pace: number
  /** How much of its full size a moving picture is made in, as a share of its dots. Less than 1 only on the weakest phones (host.ts). */
  ease: number
  /** What a real place is drawn on; the two charts are drawn straight on the screen. */
  film: Film | null
  /** Pictures the model reads. They are handed to the chip one at a time before the first frame, not all inside it. */
  pictures: THREE.Texture[]
  /** Give the chip these pictures, one at a time, letting it finish each: all at once they would hold up the page. */
  hand: (list: THREE.Texture[]) => Promise<void>
  /** Have the programs of a part that joins the model later made in the background, before it is shown. */
  prepare: (what: THREE.Object3D) => Promise<void>
}

/** `solid`: the model fills its whole frame (a real place with its sky), so nothing of the page may shine through leaf edges. */
export function createStage(canvas: HTMLCanvasElement, startLevel: Level, mode: Mode = 'inline', look: Look = readLook(), at?: { w: number; h: number }, solid = false): Stage {
  let level: Level = Math.max(1, startLevel) as Level
  // preserveDrawingBuffer stays off: keeping every frame costs memory bandwidth on phones. The still
  // picture is taken right after a render, in the same task, when the buffer is still intact.
  // A real place is drawn on paper of its own (film.ts): the screen itself then needs no smoothing, which on a small chip was a
  // fifth of every frame.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !solid && wantAntialias(level, screenOf.dpr), alpha: !solid, powerPreference: 'high-performance', preserveDrawingBuffer: false })
  // The paper holds light as an eye meets it, far brighter than a screen. A few old phones cannot draw on such paper: there the
  // place goes straight on the screen, and stays as it was first drawn.
  const film = solid && (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')) ? createFilm() : null
  // Asking whether a program was made well waits until it is made. The checks look for that; readers do not wait for it.
  renderer.debug.checkShaderErrors = import.meta.env.DEV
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
  scene.environmentIntensity = 0.42                                          // of the light the host reads from its file (light.ts)

  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 400)

  // A warm sun from the upper left, a cool sky fill, and a faint bounce from the ground.
  const hemi = new THREE.HemisphereLight(0xf3f4f6, 0xb3b0aa, 0.78), SOFT = { sky: 1.3, foot: 0.15 }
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
    renderer.setPixelRatio(pixelRatioFor(w, h, mode, level))
    film?.forget()
    renderer.setSize(w, h, false)
    camera.aspect = w / Math.max(1, h)
    camera.updateProjectionMatrix()
    renderer.shadowMap.needsUpdate = true
  }
  // At level 1 the shadow is redrawn every eighth frame instead of every frame. The models move
  // slowly, so a shadow a quarter of a second old is invisible, and the shadow pass is the second
  // most expensive thing a phone draws after the pixels themselves.
  let frameNo = 0
  const soften = (draw: () => void) => { hemi.intensity *= SOFT.sky; hemi.groundColor.multiplyScalar(SOFT.foot); draw(); hemi.intensity /= SOFT.sky; hemi.groundColor.multiplyScalar(1 / SOFT.foot) }
  const dot = { value: 0.001 }
  const dotOf = (dots: number) => (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, dots)
  const render = () => {
    const tall = renderer.domElement.height
    stage.beforeRender?.(film ? dotOf(tall * stage.pace) : 0)
    if (stage.still) aimShadow(stage, stage.still.dir, !!film)
    else if (level < 2) renderer.shadowMap.needsUpdate = frameNo++ % 8 === 0
    if (film) {
      // While it moves, all of the sky is one soft light from above. At rest it is gathered piece by piece, and walls get less of
      // it than level ground (film.ts). The one light is set to come out the same on ground, in open shade and on walls, so
      // nothing changes its brightness when a hand lets go.
      soften(() => film.move(stage, stage.pace, settingsFor(level, mode).whole * stage.ease))
      return
    }
    dot.value = dotOf(tall)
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
    film?.dispose()
    scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose()
      const mat = m.material as THREE.Material | THREE.Material[] | undefined
      if (Array.isArray(mat)) mat.forEach(disposeMaterial)
      else if (mat) disposeMaterial(mat)
    })
    scene.environment?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  const stage: Stage = { renderer, scene, camera, sun, palette, quality: qualityOf(level), level, detail: detailFor(level, mode), mode, setLevel, locked: false, fitTarget: null, fitBounds: null, onFrame, resize, render, dispose,
    dot, beforeRender: null, version: 0, changed: () => { stage.version++; aimed.delete(stage) }, still: null, sunny: { value: 1 }, fine: { value: 1 }, sharpen: () => {
      if (!stage.still || !film) return false
      stage.beforeRender?.(0)
      if (film.dull()) { aimShadow(stage, stage.still.dir); soften(() => film.glance(stage)) }
      if (film.step(stage, hemi, aimShadow)) return true
      aimed.delete(stage)                                  // the shadow at hand is that of the last look, from a piece of the sky: the next frame draws its own
      return false
    },
    pace: 1, ease: 1, film, pictures: [], prepare: (what) => prepare(stage, film, what),
    hand: async (list) => {
      const gl = renderer.getContext() as WebGL2RenderingContext
      for (const t of list.splice(0)) {
        if (gl.isContextLost()) return
        renderer.initTexture(t)
        if (typeof gl.fenceSync !== 'function') continue
        const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!, since = performance.now()
        gl.flush()
        while (!gl.isContextLost() && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - since < 2000) await new Promise((r) => setTimeout(r, 2))
        gl.deleteSync(done)
      }
    } }
  return stage
}

// ---------------------------------------------------------------- shadows of a sun that stands still

const aimed = new WeakMap<Stage, { c: THREE.Vector3; r: number; dir: THREE.Vector3 }>()
const _ray = new THREE.Vector3(), _hit = new THREE.Vector3()
/** Point the shadow at the land in view, and draw it again only when the view has moved on. Close up the same shadow
 *  picture covers a smaller piece of land, so a house's shadow is as sharp as the house. Drawing it costs as much as the
 *  frame itself, so while a hand moves the model it covers half as much land again, and lasts three times as long. */
function aimShadow(stage: Stage, dir: THREE.Vector3, moving = false) {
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
  // still good: from the same sun, not far too wide, and all of the land asked for lies inside it
  if (last && last.dir.distanceToSquared(dir) < 1e-10 && want > last.r * (moving ? 0.34 : 0.55) && _hit.distanceTo(last.c) + want * 0.98 < last.r) { stage.renderer.shadowMap.needsUpdate = false; return }
  const r = all ? still.radius : Math.min(still.radius, want * (moving ? 1.5 : 1.18)), away = Math.min(still.radius * 2.5, r * 1.6 + tall)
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
