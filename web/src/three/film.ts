import * as THREE from 'three'
import type { Level } from './governor'
import type { Stage } from './core'

// How a real place becomes a picture. Everything is drawn on paper of its own first and only then shown, for three reasons.
//
//  ONE SET OF PROGRAMS. A graphics chip needs a program for every surface, and a different one for every kind of paper it
//  draws on. A place used to be drawn straight on the screen while it moved and on paper of its own when it came to rest: two
//  sets. The second was only asked for at the moment of rest, and on a small chip under Windows making it stopped the
//  whole browser for fifteen seconds. Now there is one kind of paper, and `prepare` has every program made in the background.
//
//  WHILE IT MOVES (`move`) only as many dots are drawn as the chip manages at the pace of the screen, sometimes a fifth of
//  them. Each frame looks from a hair to the side, and what earlier frames saw is carried along to where it now stands
//  (the depth of every dot says where that is), so a few frames together know as much as one drawn in full. That carrying is
//  work for every dot of the finished picture, so on a middling chip a moving picture is made a little smaller than the screen
//  and stretched over it (`whole`). A movement begins with the sharp picture of the rest before it.
//
//  WHEN IT RESTS (`step`) it is drawn some forty times more (sixteen on a weak phone), each time from a hair to the side and with
//  the light from a slightly different place, and the average is shown. That is how a photograph gathers light: edges lose
//  their steps, shadows get their soft rim, and corners and the ground between houses go dark because the sky does not
//  reach them. Then the model stops drawing altogether, so a place at rest costs nothing.

const looksFor = (level: Level) => [16, 16, 24, 40][level], SUNNY = 4         // one look in four is lit by the sun, three by a piece of the sky
const radical = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }

const V = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
// Kept frames hold no light brighter than one, and are finest where the eye is: in the dark. So ten bits a colour are enough.
const KEEP = `
  vec3 keep(vec3 c) { return sqrt(c / (1.0 + max(c.r, max(c.g, c.b)))); }
  vec3 back(vec3 k) { vec3 c = k * k; return c / max(0.02, 1.0 - max(c.r, max(c.g, c.b))); }`

export type Film = {
  /** Draw the model once, as it stands now, with this share of the screen's dots along each side; make a picture of at most
   *  `whole` dots of it and the frames before; and show that. */
  move: (stage: Stage, share: number, whole: number) => void
  /** One more look at the resting model. Returns true while there is more to gain. */
  step: (stage: Stage, hemi: THREE.HemisphereLight, aim: (s: Stage, d: THREE.Vector3) => void) => boolean
  /** Forget the frames before: the next one stands on its own. */
  forget: () => void
  /** Show the last picture again, without drawing the model. */
  show: (stage: Stage) => void
  /** A sheet like the ones the model is drawn on, and the film's own programs with the sheet each is used on: for `prepare`. */
  paper: (stage: Stage) => THREE.WebGLRenderTarget
  programs: () => { room: THREE.Scene; mesh: THREE.Mesh; list: [THREE.Material, 'sum' | 'past' | 'screen'][]; lens: THREE.Camera; sheet: (stage: Stage, k: 'sum' | 'past') => THREE.WebGLRenderTarget }
  dispose: () => void
}

export function createFilm(): Film {
  type Sheet = THREE.WebGLRenderTarget
  let now: Sheet | null = null, past: Sheet | null = null, last: Sheet | null = null, sum: Sheet | null = null
  let n = 0, frame = 0, known = false                                        // looks taken; frames drawn; whether `last` holds the frame before
  let pw = 0, ph = 0                                                         // how much of `past` and `last` a moving picture fills
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), room = new THREE.Scene()
  quad.frustumCulled = false; room.add(quad)
  const plain = { depthTest: false, depthWrite: false, toneMapped: false } as const

  const add = new THREE.ShaderMaterial({
    vertexShader: V, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main() { gl_FragColor = min(texture2D(t, vUv), vec4(12.0)); }',
    uniforms: { t: { value: null } }, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, transparent: true, ...plain,
  })
  const show = new THREE.ShaderMaterial({
    vertexShader: V,
    // the engine's own tone curve, applied to the finished picture rather than to each look
    fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform sampler2D a; uniform vec2 part, sheet; uniform float n; uniform float k; uniform float ex; ${KEEP}
      vec3 tone(vec3 c) { c *= ex; float x = min(c.r, min(c.g, c.b)); float o = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= o; float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
        float d = 0.24, q = 1.0 - d * d / (p + d - 0.76); c *= q / p; return mix(c, vec3(q), 1.0 - 1.0 / (0.15 * (p - q) + 1.0)); }
      void main() { vec3 s = vec3(0.0); if (k < 1.0) s = back(textureLod(a, min(vUv * part, part - 0.5) / sheet, 0.0).rgb) * (1.0 - k); if (k > 0.0) s += texture2D(t, vUv).rgb / n * k;
        vec3 c = clamp(tone(s), 0.0, 1.0); gl_FragColor = vec4(mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))), 1.0); }`,
    uniforms: { t: { value: null }, a: { value: null }, part: { value: new THREE.Vector2() }, sheet: { value: new THREE.Vector2() }, n: { value: 1 }, k: { value: 0 }, ex: { value: 1 } }, blending: THREE.NoBlending, ...plain,
  })
  // the picture of a rest, written down as a moving frame would have left it
  const hold = new THREE.ShaderMaterial({
    vertexShader: V, fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float n; ${KEEP} void main() { gl_FragColor = vec4(keep(texture2D(t, vUv).rgb / n), 1.0); }`,
    uniforms: { t: { value: null }, n: { value: 1 } }, blending: THREE.NoBlending, ...plain,
  })
  // A moving frame is laid over the ones before it. `dots`: how many were just drawn; `part`: how many the finished picture has,
  // on sheets of `sheet`; `shift`: how far to the side that look stood; `way`: from where a dot stands now to where it stood
  // in the frame before. The weights are plain powers, not exp(): this runs for every dot of every frame.
  const lay = new THREE.ShaderMaterial({
    vertexShader: V,
    fragmentShader: `varying vec2 vUv; uniform sampler2D now; uniform sampler2D deep; uniform sampler2D past; uniform vec2 dots, sheet, part, shift; uniform mat4 way; uniform float known; ${KEEP}
      vec3 at(vec2 p) { return keep(min(textureLod(now, clamp(p, vec2(0.5), dots - 0.5) / sheet, 0.0).rgb, vec3(12.0))); }
      float far(vec2 p) { return textureLod(deep, clamp(p, vec2(0.5), dots - 0.5) / sheet, 0.0).r; }
      // the frame before, read with a filter that keeps edges: a plain one would soften them a little more every frame
      vec3 before(vec2 uv) {
        vec2 p = clamp(uv * part, vec2(1.5), part - 1.5) - 0.5, f = fract(p), c = floor(p) + 0.5, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w3 = f * f * (-0.5 + 0.5 * f), w2 = 1.0 - w0 - w1 - w3, w12 = w1 + w2;
        vec2 a = (c - 1.0) / sheet, b = (c + w2 / w12) / sheet, d = (c + 2.0) / sheet;
        vec4 s = vec4(textureLod(past, vec2(b.x, a.y), 0.0).rgb, 1.0) * (w12.x * w0.y) + vec4(textureLod(past, vec2(a.x, b.y), 0.0).rgb, 1.0) * (w0.x * w12.y) + vec4(textureLod(past, b, 0.0).rgb, 1.0) * (w12.x * w12.y)
          + vec4(textureLod(past, vec2(d.x, b.y), 0.0).rgb, 1.0) * (w3.x * w12.y) + vec4(textureLod(past, vec2(b.x, d.y), 0.0).rgb, 1.0) * (w12.x * w3.y);
        return clamp(s.rgb / s.a, 0.0, 1.0);
      }
      void main() {
        vec2 p = vUv * dots + shift, c = floor(p) + 0.5, d = p - c;
        vec3 m = at(c), l = at(c - vec2(1, 0)), r = at(c + vec2(1, 0)), b = at(c - vec2(0, 1)), t = at(c + vec2(0, 1));
        // a round brush, exp(-2.2 r r), near enough
        vec2 q0 = max(vec2(0.0), 1.0 - 0.4 * d * d), q1 = max(vec2(0.0), 1.0 - 0.4 * (d + 1.0) * (d + 1.0)), q2 = max(vec2(0.0), 1.0 - 0.4 * (d - 1.0) * (d - 1.0));
        vec2 on = q0 * q0, lo = q1 * q1, hi = q2 * q2; on *= on * q0; lo *= lo * q1; hi *= hi * q2;
        vec4 w = vec4(lo.x * on.y, hi.x * on.y, lo.y * on.x, hi.y * on.x); float wm = on.x * on.y;
        vec3 seen = (m * wm + l * w.x + r * w.y + b * w.z + t * w.w) / (wm + w.x + w.y + w.z + w.w);
        if (known < 0.5) { gl_FragColor = vec4(seen, 1.0); return; }
        // the nearest of five: the rim of a near thing is carried along with the thing, not with what lies behind it
        float z = min(far(c), min(min(far(c - vec2(1, 0)), far(c + vec2(1, 0))), min(far(c - vec2(0, 1)), far(c + vec2(0, 1)))));
        vec4 q = way * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec2 uv = q.xy / q.w * 0.5 + 0.5;
        if (q.w <= 0.0 || uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) { gl_FragColor = vec4(seen, 1.0); return; }
        // what was seen before counts only as far as it still agrees with what is seen round this dot now
        vec3 mean = (m + l + r + b + t) * 0.2, dev = sqrt(max(vec3(0.0), (m * m + l * l + r * r + b * b + t * t) * 0.2 - mean * mean)) * 1.35 + 0.004;
        vec3 old = clamp(before(uv), min(mean - dev, min(m, seen)), max(mean + dev, max(m, seen)));
        vec2 e = d * part / dots, went = (uv - vUv) * part; float x = max(0.0, 1.0 - 0.35 * dot(e, e));
        gl_FragColor = vec4(mix(old, seen, mix(0.045, 0.16, x * x) * (1.0 + 0.6 * min(1.0, dot(went, went) * 0.01))), 1.0);
      }`,
    uniforms: { now: { value: null }, deep: { value: null }, past: { value: null }, dots: { value: new THREE.Vector2() }, sheet: { value: new THREE.Vector2() }, part: { value: new THREE.Vector2() }, shift: { value: new THREE.Vector2() }, way: { value: new THREE.Matrix4() }, known: { value: 0 } }, blending: THREE.NoBlending, ...plain,
  })

  const size = new THREE.Vector2(), dir = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), view = new THREE.Matrix4(), before = new THREE.Matrix4(), tint = new THREE.Color()
  const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false } as const
  // ten bits a colour in the room of eight: three.js has no name for it and passes the browser's own through
  const tens = { type: 'UNSIGNED_INT_2_10_10_10_REV' as unknown as THREE.TextureDataType, internalFormat: 'RGB10_A2', format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false } as const
  const drop = () => { now?.depthTexture?.dispose(); for (const s of [now, past, last, sum]) s?.dispose(); now = past = last = sum = null; known = false; n = pw = ph = 0 }
  const sheets = (stage: Stage) => {
    stage.renderer.getDrawingBufferSize(size)
    const w = Math.max(2, size.x), h = Math.max(2, size.y)
    if (now && now.width === w && now.height === h) return
    drop()
    now = new THREE.WebGLRenderTarget(w, h, { ...half, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) })
    past = new THREE.WebGLRenderTarget(w, h, tens); last = new THREE.WebGLRenderTarget(w, h, tens); sum = new THREE.WebGLRenderTarget(w, h, { ...half, depthBuffer: false })
  }
  /** Only this part of a sheet is drawn on. The sheet itself never changes size: a new one every few frames would cost more than it saves. */
  const part = (s: Sheet, w: number, h: number) => { s.viewport.set(0, 0, w, h); s.scissor.set(0, 0, w, h); s.scissorTest = w < s.width || h < s.height }
  /** How large a moving picture is made: at most `whole` dots of it, in the screen's own shape. */
  const fill = (whole: number) => {
    const W = now!.width, H = now!.height, k = Math.min(1, Math.sqrt(whole / (W * H))), w = Math.max(4, Math.round(W * k)), h = Math.max(4, Math.round(H * k))
    if (w !== pw || h !== ph) { pw = w; ph = h; known = false; part(past!, w, h); part(last!, w, h) }
  }
  const pass = (r: THREE.WebGLRenderer, m: THREE.Material, to: Sheet | null) => { quad.material = m; r.setRenderTarget(to); r.render(room, flat) }
  const develop = (r: THREE.WebGLRenderer, k: number) => {
    show.uniforms.t.value = sum!.texture; show.uniforms.a.value = last!.texture; show.uniforms.n.value = Math.max(1, n); show.uniforms.k.value = k; show.uniforms.ex.value = r.toneMappingExposure
    show.uniforms.part.value.set(pw, ph); show.uniforms.sheet.value.set(last!.width, last!.height)
    pass(r, show, null)
  }

  return {
    forget() { known = false; n = 0 },
    dispose() { drop(); add.dispose(); show.dispose(); hold.dispose(); lay.dispose(); quad.geometry.dispose() },
    paper(stage) { sheets(stage); return now! },
    programs: () => ({ room, mesh: quad, lens: flat, list: [[lay, 'past'], [hold, 'past'], [show, 'screen'], [add, 'sum']], sheet: (stage, k) => { sheets(stage); return k === 'sum' ? sum! : past! } }),
    show(stage) { if (now && known) develop(stage.renderer, 0) },
    move(stage, share, whole) {
      sheets(stage); fill(whole)
      const { renderer: r, camera: cam, scene } = stage, W = now!.width, H = now!.height, w = Math.max(2, Math.min(W, Math.round(W * share))), h = Math.max(2, Math.min(H, Math.round(H * share)))
      const i = (frame++ % 16) + 1, jx = radical(i, 2) - 0.5, jy = radical(i, 3) - 0.5, auto = r.autoClear
      // a rest that got far enough to be sharper than any moving frame is where the movement starts from; only whole rounds of
      // sun and sky give the right light
      if (known && n >= 8 && n % SUNNY === 0) { r.autoClear = false; hold.uniforms.t.value = sum!.texture; hold.uniforms.n.value = n; pass(r, hold, last) }
      n = 0
      stage.dot.value = (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / h; stage.fine.value = known ? Math.min(1, Math.max(0.5, h / ph)) : 1
      cam.updateMatrixWorld()
      view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
      cam.setViewOffset(w, h, jx, jy, w, h)
      part(now!, w, h); r.autoClear = true
      r.setRenderTarget(now); r.render(scene, cam)
      cam.clearViewOffset()
      const U = lay.uniforms
      U.now.value = now!.texture; U.deep.value = now!.depthTexture; U.past.value = last!.texture; U.dots.value.set(w, h); U.sheet.value.set(W, H); U.part.value.set(pw, ph); U.shift.value.set(-jx, jy); U.known.value = known ? 1 : 0
      U.way.value.copy(view).invert().premultiply(before)
      r.autoClear = false
      pass(r, lay, past)
      ;[past, last] = [last, past]
      before.copy(view); known = true
      develop(r, 0)
      r.autoClear = auto
    },
    step(stage, hemi, aim) {
      const { renderer: r, camera: cam, scene, sun, still } = stage, LOOKS = looksFor(stage.level)
      if (n >= LOOKS || !still) return false
      sheets(stage)
      const w = now!.width, h = now!.height, auto = r.autoClear, power = sun.intensity, fill = hemi.intensity
      stage.dot.value = (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / h; stage.fine.value = 1
      part(now!, w, h)
      if (n === 0) { r.getClearColor(tint); const a = r.getClearAlpha(); r.setClearColor(0x000000, 0); r.setRenderTarget(sum); r.clear(); r.setClearColor(tint, a) }
      // `i`: which look of its own kind this is, from one. Each kind has to go round evenly by itself. Counted together, every
      // fourth number fell to the sun, and with it always the same quarter of the sky: walls that face it stood in the dark.
      const sunny = n % SUNNY === 0, i = sunny ? n / SUNNY + 1 : n - Math.floor(n / SUNNY)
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
      // the spot inside the dot goes round by a rule of its own, or one side of a dot would always see the same piece of sky
      cam.setViewOffset(w, h, (i * 0.7548776662) % 1 - 0.5, (i * 0.5698402910) % 1 - 0.5, w, h)
      stage.sunny.value = sunny ? 1 : 0
      r.autoClear = true
      r.setRenderTarget(now); r.render(scene, cam)
      cam.clearViewOffset()
      stage.sunny.value = 1; sun.intensity = power; hemi.intensity = fill
      r.autoClear = false
      add.uniforms.t.value = now!.texture
      pass(r, add, sum)
      n++
      if (n % SUNNY === 0) develop(r, known ? Math.min(1, Math.max(0, (n - 4) / (LOOKS * 0.55))) : 1)
      else r.setRenderTarget(null)
      r.autoClear = auto
      return n < LOOKS
    },
  }
}

/** Has every program of a model made in the background, before anything is drawn with it: surfaces, shadows and the film's own.
 *  A program that is only asked for by a drawing stops the chip until it is made, and with it the page. */
export async function prepare(stage: Stage, film: Film | null, what: THREE.Object3D = stage.scene) {
  const r = stage.renderer, was = r.getRenderTarget(), jobs: Promise<unknown>[] = []
  r.setRenderTarget(film ? film.paper(stage) : null)
  jobs.push(r.compileAsync(what, stage.camera, stage.scene))
  // Shadows are drawn with materials of their own, which the engine only looks for when it draws one. Stand-ins ask for them
  // now: one for each kind, under the same lights, in a scene with nothing else in it, as the engine draws them.
  const casts = new THREE.Group(), bare = new THREE.Scene(), kinds = new Set<string>(), sun = new THREE.DirectionalLight(), plain = [THREE.BackSide, THREE.DoubleSide, THREE.FrontSide].map((side) => new THREE.MeshDepthMaterial({ side }))
  sun.castShadow = stage.sun.castShadow; casts.add(sun, new THREE.HemisphereLight())
  what.traverse((o) => {
    const m = o as THREE.InstancedMesh
    if (!m.isMesh || !m.castShadow) return
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.Material, side = mat.shadowSide ?? (mat.side === THREE.DoubleSide ? THREE.DoubleSide : mat.side === THREE.BackSide ? THREE.FrontSide : THREE.BackSide)
    const depth = m.customDepthMaterial ?? plain[side === THREE.BackSide ? 0 : side === THREE.DoubleSide ? 1 : 2], key = [depth.uuid, !!m.isInstancedMesh, !!m.instanceColor, !!m.geometry.attributes.normal, !!m.geometry.attributes.uv].join()
    if (kinds.has(key)) return
    kinds.add(key)
    const s = m.isInstancedMesh ? new THREE.InstancedMesh(m.geometry, depth, 1) : new THREE.Mesh(m.geometry, depth)
    if (m.instanceColor) (s as THREE.InstancedMesh).instanceColor = m.instanceColor
    casts.add(s)
  })
  // shadows fall on paper too, whatever the model itself is drawn on
  const small = film ? null : new THREE.WebGLRenderTarget(1, 1)
  if (small) r.setRenderTarget(small)
  if (kinds.size) jobs.push(r.compileAsync(casts, stage.camera, bare))
  if (film && what === stage.scene) {
    const { room, mesh, list, lens, sheet } = film.programs()
    for (const [m, on] of list) { mesh.material = m; r.setRenderTarget(on === 'screen' ? null : sheet(stage, on)); jobs.push(r.compileAsync(room, lens)) }
  }
  r.setRenderTarget(was)
  await Promise.all(jobs)
  small?.dispose()
}
