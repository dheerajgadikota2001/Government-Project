import * as THREE from 'three'
import type { Trees } from '../pack'
import { named, PATCHES, type Round, type Shared } from './place-looks'
import { TREES } from './places/shared.gen'
import type { Woods } from './shared'

// Trees, each standing where a real one stands, as tall as it was measured from space.
//
// A tree built of leaves takes a million points; a place has twenty thousand trees. So five real trees were
// photographed from eight sides and three heights (scripts/make_trees.py), with the direction every leaf faces kept in
// a second picture. A tree on the site is one flat card that always turns to the reader, shows the photograph that
// belongs to that side, and is lit leaf by leaf by the model's own sun. Which kind of tree stands at a spot cannot be
// told from space: the kinds are those usual for the district, and the note under the model says so.
//
// Bushes and grass grow only round a reader who has come down to the ground, and never right before the eyes. They are never stored: a square of them
// moves along with the reader, each blade keeping its own spot, as thick as the satellite's green says and nowhere on
// a road, a roof or water.

const COLS = 16, SIDES = 8, ROWS = 3, KINDS = TREES.kinds.length, LINES = Math.ceil((KINDS * ROWS * SIDES) / COLS)
const kindOf = Object.fromEntries(TREES.kinds.map((k, i) => [k.name, i])) as Record<string, number>

/** The two sheets every tree reads. Close by, a sharper pair takes their place, and every material sees it at once. */
export type Sheets = { leaves: { value: THREE.Texture }; leans: { value: THREE.Texture } }
const tex = (im: ImageBitmap, srgb: boolean) => { const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 2; t.needsUpdate = true; return t }
export const sheetsOf = (w: Woods): Sheets => ({ leaves: { value: tex(w.pic, true) }, leans: { value: tex(w.nor, false) } })
/** A sharper pair of the same two sheets. */
export const pairOf = (w: Woods): [THREE.Texture, THREE.Texture] => [tex(w.pic, true), tex(w.nor, false)]
export function sharpen(s: Sheets, leaves: THREE.Texture, leans: THREE.Texture) { const a = s.leaves.value, b = s.leans.value; s.leaves.value = leaves; s.leans.value = leans; a.dispose(); b.dispose() }

/** What the bushes and the grass ask of the land: its height, where nothing may grow, and where the reader stands. */
export type Floor = { high: THREE.DataTexture; free: THREE.Texture; eye: { value: THREE.Vector3 }; ahead: { value: THREE.Vector3 } }
const LAND = `
  uniform sampler2D high, freeMap, shoreMap; uniform vec3 uEye;
  float landAt(vec2 p) { vec2 n = vec2(textureSize(high, 0)), s = clamp(p * (n - 1.0), vec2(0.0), n - 1.001); ivec2 i = ivec2(s); vec2 f = s - vec2(i);
    return mix(mix(texelFetch(high, i, 0).r, texelFetch(high, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(high, i + ivec2(0, 1), 0).r, texelFetch(high, i + ivec2(1, 1), 0).r, f.x), f.y); }
  // A spot of the square that moves with the reader: the same seed always comes back to the same ground.
  vec2 around(vec2 seed, float span) { vec2 b = seed * span; return b + span * floor((uEye.xz - b) / span + 0.5); }
  bool grows(vec2 q) { return q.x > 0.0 && q.y > 0.0 && q.x < 1.0 && q.y < 1.0 && textureLod(freeMap, q, 0.0).r > 0.6 && textureLod(shoreMap, q, 0.0).r < 0.47; }`

const PLANTED = 'attribute vec4 aAt; attribute vec4 aHow; void stand(out vec4 at, out vec4 how) { at = aAt; how = aHow; }'
/** Bushes: thick where the picture is dark and green, a few on dry scrub, next to none on fields and bare soil. */
const WILD = (S: Shared, span: number, big: number) => `attribute vec4 aSeed; uniform float uGrown; ${LAND}
  void stand(out vec4 at, out vec4 how) {
    vec2 p = around(aSeed.xy, ${(span * S.K).toFixed(6)}), q = vec2(p.x / 16.0 + 0.5, p.y / 12.0 + 0.5); at = vec4(p.x, 0.0, p.y, 0.0); how = vec4(${kindOf.bush}.0, aSeed.w, 1.0, aSeed.z);
    if (!grows(q)) return;
    vec3 c = textureLod(pic, q, 1.0).rgb; float lum = dot(c, vec3(0.3, 0.55, 0.15)), green = smoothstep(-0.004, 0.022, c.g - c.r), dark = 1.0 - smoothstep(0.045, 0.125, lum);
    float many = max(dark * mix(0.45, 0.95, green), ${big > 1 ? '0.16' : '0.05'} * (1.0 - smoothstep(0.16, 0.34, lum)));
    if (aSeed.z > many) return;
    float far = distance(p, uEye.xz) / ${(span * S.K * 0.5).toFixed(6)}, tall = (0.9 + 2.3 * fract(aSeed.z * 91.7) * (0.5 + 0.5 * dark)) * ${big.toFixed(2)} * uGrown * ${S.V.toFixed(8)} * smoothstep(${(2.6 * S.K).toFixed(8)}, ${(5.5 * S.K).toFixed(8)}, distance(p, uEye.xz));
    at = vec4(p.x, landAt(q) - tall * 0.03, p.y, tall * (1.0 - smoothstep(0.74, 1.0, far))); how.z = 0.8 + 0.6 * fract(aSeed.w * 37.3);
  }`

const CARD = `
  uniform vec4 rects[${KINDS * ROWS}]; varying vec2 vLeaf; varying vec3 vRt, vUp2, vFw, vTint; varying vec4 vSeen;
  vec3 card(vec4 at, vec4 how, vec3 f, out vec2 uvAt) {
    float tilt = degrees(asin(clamp(f.y, -1.0, 1.0))) + (how.w - 0.5) * 9.0, row = tilt < 20.0 ? 0.0 : tilt < 52.0 ? 1.0 : 2.0;
    float side = mod(floor(fract(atan(f.x, f.z) / 6.2831853 + how.y) * ${SIDES}.0 + 0.5), ${SIDES}.0);
    vec3 r = cross(vec3(0.0, 1.0, 0.0), f); r = length(r) < 0.02 ? vec3(1.0, 0.0, 0.0) : normalize(r); vec3 u = cross(f, r);
    vec4 q = rects[int(how.x) * ${ROWS} + int(row)]; float cell = how.x * ${ROWS * SIDES}.0 + row * ${SIDES}.0 + side; vec2 c = position.xy * 0.96;
    uvAt = (vec2(mod(cell, ${COLS}.0), floor(cell / ${COLS}.0)) + vec2(0.5 + c.x, 0.5 - c.y)) / vec2(${COLS}.0, ${LINES}.0);
    vRt = r; vUp2 = u; vFw = f;
    return at.xyz + r * (position.x * 2.0 * q.x + q.z) * at.w * how.z + u * (position.y * 2.0 * q.y + q.w) * at.w;
  }`

export type TreeSpot = { x: number; y: number; z: number; tall: number; wide: number; kind: number; turn: number; odd: number }

/** The look of trees, or of the bushes round the reader when `wild` says how the land lies. */
type Grown = { key: string; stand: string; reads: Record<string, { value: unknown }>; seen?: string }
export function treeMaterials(S: Shared, sheets: Sheets, wild?: Grown) {
  const rects = TREES.kinds.flatMap((k) => k.rects.map((r) => new THREE.Vector4(...(r as [number, number, number, number])))), stand = wild?.stand ?? PLANTED
  const own = { rects: { value: rects }, pic: { value: S.pic }, leaves: sheets.leaves, leans: sheets.leans, sunny: S.sunny, ...wild?.reads }
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.7, alphaTest: 0.42, side: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D pic;\n${stand}\n${CARD}`)
      .replace('#include <begin_vertex>', `
        vec4 spot, how; stand(spot, how); vec3 toEye = normalize(cameraPosition - spot.xyz - vec3(0.0, spot.w * 0.5, 0.0)); vec2 uvAt; vec3 transformed = card(spot, how, toEye, uvAt); vLeaf = uvAt;
        vec3 seen = ${wild?.seen ?? 'textureLod(pic, vec2(spot.x / 16.0 + 0.5, spot.z / 12.0 + 0.5), 1.6).rgb'};
        // on bright bare soil the satellite saw the soil, not the crown: there a tree stays as dark as its own photograph
        // a tree of a dot or two is a speck, not a tree: it takes the colour the satellite saw there, and is lit like the ground
        vSeen = vec4(seen * 0.74, 0.85 * (1.0 - smoothstep(0.0013, 0.0046, spot.w / max(distance(cameraPosition, spot.xyz), 1e-5))));
        vTint = pow(clamp(seen / vec3(0.072, 0.086, 0.044), vec3(0.5), vec3(1.12)), vec3(0.42)) * vec3(0.96, 0.97, 0.84) * (0.76 + 0.36 * how.w)${wild ? ' * vec3(1.42, 1.30, 1.18)' : ''};`)
      // seen from above, the lower half of a card lies under the ground it leans over: it is drawn as if a little nearer
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 fore = projectionMatrix * viewMatrix * vec4(transformed + toEye * spot.w * mix(0.12, 0.75, smoothstep(0.1, 0.8, toEye.y)), 1.0); if (fore.w > 0.0) gl_Position.z = fore.z / fore.w * gl_Position.w; }')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf; varying vec3 vRt, vUp2, vFw, vTint; varying vec4 vSeen; uniform sampler2D leaves; uniform sampler2D leans;')
      .replace('#include <map_fragment>', `
        vec4 leaf = texture2D(leaves, vLeaf); vec2 tx = fwidth(vLeaf) * vec2(textureSize(leaves, 0)); float thin = max(0.0, log2(max(tx.x, tx.y)));
        // seen small, the rim of a crown mixes with what lies outside it on the sheet, which is lighter: the rim is kept as dark as the crown
        diffuseColor = vec4(mix(leaf.rgb * vTint * 1.12 * mix(1.0, 0.58 + 0.42 * smoothstep(0.35, 0.95, leaf.a), min(thin, 1.0)), vSeen.rgb, vSeen.a), leaf.a * (1.0 + thin * 0.32));`)
      .replace('#include <normal_fragment_begin>', `
        vec3 ln = texture2D(leans, vLeaf).xyz * 2.0 - 1.0; vec3 wn = normalize(mix(normalize(vRt * ln.x + vUp2 * ln.y + vFw * max(ln.z, 0.05) + vec3(0.0, 0.35, 0.0) + vFw * 0.25), vec3(0.0, 1.0, 0.0), vSeen.a));
        vec3 normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); vec3 nonPerturbedNormal = normal;`)
      .replace('#include <normal_fragment_maps>', '')
      // leaves let the sun through: a crown seen against the light glows a little instead of going black
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += BRDF_Lambert(diffuseColor.rgb * vec3(1.15, 1.2, 0.55)) * directionalLights[0].color * 0.42 * clamp(-dot(normal, directionalLights[0].direction) + 0.15, 0.0, 1.0);
        #endif`)
  }
  // the shadow: the same card turned to the sun instead of the reader
  const depth = new THREE.MeshDepthMaterial({ alphaTest: 0.42, side: THREE.DoubleSide })
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D pic;\n${stand}\n${CARD}`)
      // moved towards the sun: the same shadow, and none of it lost under the ground
      .replace('#include <begin_vertex>', 'vec4 spot, how; stand(spot, how); vec2 uvAt; vec3 transformed = card(spot, how, normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])), uvAt); vLeaf = uvAt; transformed += vFw * spot.w * 0.7;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf; uniform sampler2D leaves;')
      .replace('#include <map_fragment>', 'diffuseColor.a = texture2D(leaves, vLeaf).a * 1.15;')
  }
  named(m, `trees ${wild?.key}`); named(depth, `tree shadows ${wild?.key}`)
  return { face: m, depth }
}

/** A quarter of the trees for a small phone, half for a middling one, all for the rest: each an even sample. */
export const treesFor = (T: Trees, level: number) => (level >= 3 ? T.n : level === 2 ? T.half : T.quarter)

export type Mix = Partial<Record<'broad' | 'palm' | 'airy' | 'old', number>>
/** The kind of tree at a spot: low ones are bushes, the rest follow the district's usual mix. */
export function pickKind(tall: number, odd: number, mix: Mix) {
  if (tall < 4.4) return kindOf.bush
  const all = Object.entries(mix), sum = all.reduce((a, [, v]) => a + (v ?? 0), 0)
  let r = odd * sum
  for (const [k, v] of all) { r -= v ?? 0; if (r <= 0) return kindOf[k] }
  return kindOf.broad
}
export const widthOf = (kind: number) => TREES.kinds[kind].wide

const quad = () => { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('normal', q.attributes.normal); g.setAttribute('uv', q.attributes.uv); return g }

/** Trees tile by tile. Each tile comes back with what it takes to draw fewer of them: how many there are, and how tall. */
export function plant(root: THREE.Object3D, spots: TreeSpot[], tiles: [number, number], size: [number, number], mats: ReturnType<typeof treeMaterials>) {
  const out: { g: THREE.InstancedBufferGeometry; n: number; at: THREE.Vector3; r: number; tall: number }[] = []
  const [TX, TY] = tiles, [UW, UD] = size, groups = Array.from({ length: TX * TY }, () => [] as TreeSpot[])
  for (const s of spots) groups[Math.min(TY - 1, Math.max(0, Math.floor((s.z / UD + 0.5) * TY))) * TX + Math.min(TX - 1, Math.max(0, Math.floor((s.x / UW + 0.5) * TX)))].push(s)
  for (const list of groups) {
    if (!list.length) continue
    const g = quad(), at = new Float32Array(list.length * 4), how = new Float32Array(list.length * 4), box = new THREE.Box3(), v = new THREE.Vector3()
    list.forEach((s, i) => { at.set([s.x, s.y, s.z, s.tall], i * 4); how.set([s.kind, s.turn, s.wide, s.odd], i * 4); box.expandByPoint(v.set(s.x - s.tall, s.y, s.z - s.tall)); box.expandByPoint(v.set(s.x + s.tall, s.y + s.tall, s.z + s.tall)) })
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aHow', new THREE.InstancedBufferAttribute(how, 4)); g.instanceCount = list.length
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const m = new THREE.Mesh(g, mats.face); m.customDepthMaterial = mats.depth; m.castShadow = true; m.receiveShadow = false; m.userData.noFit = true
    root.add(m); out.push({ g, n: list.length, at: g.boundingSphere.center, r: g.boundingSphere.radius, tall: list.reduce((a, s) => a + s.tall, 0) / list.length })
  }
  return out
}

/** `n` seeds spread evenly over a square, one to a cell, so nothing clumps and nothing is left bald: four numbers each. */
function seedsOf(n: number) {
  const side = Math.round(Math.sqrt(n)), a = new Float32Array(side * side * 4), odd = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }
  for (let i = 0; i < side * side; i++) a.set([((i % side) + odd(i, 1)) / side, (Math.floor(i / side) + odd(i, 2)) / side, odd(i, 3), odd(i, 4)], i * 4)
  return a
}
function sown(a: Float32Array) { const g = quad(); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = a.length / 4; return g }
const seeds = (n: number) => sown(seedsOf(n))

/** The bushes and the grass round a reader on the ground. Both are drawn only when the camera is low. */
export function groundCover(S: Shared, sheets: Sheets, floor: Floor, grass: ImageBitmap, level: number) {
  const out = new THREE.Group(), grown = { near: { value: 0 }, wide: { value: 0 } }
  const bushes = (span: number, n: number, big: number, at: { value: THREE.Vector3 }, g: { value: number }) => {
    const mats = treeMaterials(S, sheets, { key: `${span}`, stand: WILD(S, span, big), reads: { high: { value: floor.high }, freeMap: { value: floor.free }, shoreMap: { value: S.shore }, uEye: at, uGrown: g } }), m = new THREE.Mesh(seeds(n), mats.face)
    m.customDepthMaterial = mats.depth; m.castShadow = true; m.frustumCulled = false; m.userData.noFit = true; return m
  }
  const many = level >= 3 ? 1 : level === 2 ? 0.5 : 0.25, wild = bushes(420, 4200 * many, 1, floor.eye, grown.near), wide = bushes(1900, 12000 * many, 1.35, floor.ahead, grown.wide)
  const blades = tex(grass, true)
  /** One carpet of grass round the reader, `reach` metres to each side: the tufts, or the short growth between them. */
  const carpet = (reach: number, n: number, short: boolean) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.6, alphaTest: 0.36, side: THREE.DoubleSide })
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { pic: { value: S.pic }, blades: { value: blades }, high: { value: floor.high }, freeMap: { value: floor.free }, shoreMap: { value: S.shore }, uEye: floor.eye })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D pic; attribute vec4 aSeed; varying vec2 vB; varying vec3 vT, vSoil; varying float vLow; ${LAND}\n${PATCHES}`)
        .replace('#include <begin_vertex>', `
          vec2 p = around(aSeed.xy, ${(reach * S.K).toFixed(7)}), q = vec2(p.x / 16.0 + 0.5, p.y / 12.0 + 0.5); vec3 transformed = vec3(p.x, -9.0, p.y); vB = vec2(0.0); vT = vec3(1.0); vSoil = vec3(0.2); vLow = position.y + 0.5;
          if (grows(q)) {
            vec3 c = textureLod(pic, q, 1.0).rgb; float lum = dot(c, vec3(0.3, 0.55, 0.15)), green = smoothstep(-0.004, 0.022, c.g - c.r), many = max(green * 0.95, 0.62 * (1.0 - smoothstep(0.10, 0.26, lum)) + 0.05), thick = growth(p / ${S.K.toFixed(8)}, 0.0); many *= ${short ? 'mix(0.22, 1.9, thick)' : 'mix(0.20, 2.3, thick)'};
            if (aSeed.z < many) {
              float far = distance(p, uEye.xz) / ${(reach * S.K * 0.5).toFixed(7)}, tallish = ${short ? '0.0' : 'step(0.36, fract(aSeed.w * 13.7)) * (1.0 - green * 0.75)'}, size = ${short ? '(0.42 + 0.50 * fract(aSeed.w * 71.3))' : '(0.50 + 0.80 * fract(aSeed.w * 71.3) * (0.55 + 0.45 * thick))'} * (1.0 - smoothstep(0.62, 1.0, far)) * ${S.V.toFixed(8)} * smoothstep(${((short ? 0.5 : 1.1) * S.K).toFixed(8)}, ${((short ? 1.3 : 2.4) * S.K).toFixed(8)}, distance(p, uEye.xz));
              vec3 f = normalize(vec3(cameraPosition.x - p.x, 0.0, cameraPosition.z - p.y)); float t = (fract(aSeed.w * 5.3) - 0.5) * 1.5; f = vec3(f.x * cos(t) - f.z * sin(t), 0.0, f.x * sin(t) + f.z * cos(t)); vec3 r = vec3(f.z, 0.0, -f.x);
              vB = vec2((floor(fract(aSeed.z * 53.1) * 4.0) + 0.5 + position.x * 0.98) * 0.25, (1.0 - tallish + 0.5 - position.y * 0.98) * 0.5);
              transformed = vec3(p.x, landAt(q), p.y) + r * position.x * 1.3 * size + vec3(0.0, 1.0, 0.0) * ((position.y + 0.5) * 1.3 - 0.13) * size;
              vec3 seen = mix(c * 2.1, c, smoothstep(0.03, 0.11, lum)); seen.b = min(seen.b, seen.g * 0.9);
              // grass is green or straw, whatever the soil under it; only how light it is comes from the spot
              vT = mix(mix(vec3(1.34, 1.10, 0.78), vec3(1.04, 0.92, 0.74), fract(aSeed.w * 43.7)), vec3(0.80, 1.06, 0.62), min(1.0, green + ${short ? '0.35' : '0.16'} * step(0.6, fract(aSeed.w * 19.1)))) * pow(clamp(dot(seen, vec3(0.3, 0.55, 0.15)) / 0.10, 0.55, 2.2), 0.55) * (0.78 + 0.4 * fract(aSeed.w * 29.9)); vSoil = seen;
            }
          }`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vT, vSoil; varying float vLow; uniform sampler2D blades;')
        .replace('#include <map_fragment>', 'vec4 b = texture2D(blades, vB); vec2 tx = fwidth(vB) * vec2(textureSize(blades, 0)); diffuseColor = vec4(mix(vSoil * 0.8, b.rgb * vT * 1.1, 0.25 + 0.75 * smoothstep(0.06, 0.24, vLow)), b.a * (1.0 + max(0.0, log2(max(tx.x, tx.y))) * 0.45));')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
    }
    const t = new THREE.Mesh(seeds(n), named(m, `grass ${S.WM} ${reach} ${short}`)); t.frustumCulled = false; t.receiveShadow = true; t.userData.noFit = true
    return t
  }
  const turf = new THREE.Group(); turf.add(carpet(level >= 3 ? 74 : 52, level >= 3 ? 14400 : level === 2 ? 6400 : 2900, false))
  if (level >= 2) turf.add(carpet(level >= 3 ? 24 : 15, level >= 3 ? 12100 : 4900, true))
  out.add(wide, wild, turf); out.visible = false
  /** How high the reader is, in metres: bushes come up as he comes down, so none jumps into sight. */
  const reach2 = (over: number) => {
    grown.near.value = 1 - THREE.MathUtils.smoothstep(over, 95, 150); grown.wide.value = 1 - THREE.MathUtils.smoothstep(over, 420, 620)
    out.visible = over < 620; wild.visible = over < 150; turf.visible = over < 30
  }
  return { out, reach: reach2 }
}

/** The woods beyond the place itself. Nobody has measured those trees one by one: they stand where the wide picture is
 *  dark and green, thinner with distance, so the land does not go bare at the edge of the place. */
export function farWoods(S: Shared, sheets: Sheets, R: Round, F: { heights: Float32Array | number[]; n: number; half: number }, o: { base: number; mix: Mix; level: number }) {
  const high = new THREE.DataTexture(Float32Array.from(F.heights), F.n, F.n, THREE.RedFormat, THREE.FloatType); high.needsUpdate = true
  const K = S.K.toFixed(8), HW = S.WM / 2, HH = S.WM * 0.375, edge = Math.min(0.42, Math.asinh((HW * 3.4) / R.A) / (2 * R.k))
  const all = Object.entries(o.mix), sum = all.reduce((a, [, v]) => a + (v ?? 0), 0); let run = 0
  const kinds = all.map(([k, v]) => { run += (v ?? 0) / sum; return `r < ${run.toFixed(4)} ? ${kindOf[k]}.0 : ` }).join('')
  const stand = `attribute vec4 aSeed; uniform sampler2D farPic, farHigh, farWet;
    vec2 spotF(vec2 m) { return asinh(m / ${R.A.toFixed(2)}) / ${(R.k * 2).toFixed(5)} + 0.5; }
    float farAt(vec2 p) { vec2 n = vec2(textureSize(farHigh, 0)), s = clamp(p * (n - 1.0), vec2(0.0), n - 1.001); ivec2 i = ivec2(s); vec2 f = s - vec2(i);
      return mix(mix(texelFetch(farHigh, i, 0).r, texelFetch(farHigh, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(farHigh, i + ivec2(0, 1), 0).r, texelFetch(farHigh, i + ivec2(1, 1), 0).r, f.x), f.y); }
    void stand(out vec4 at, out vec4 how) {
      vec2 q = 0.5 + (aSeed.xy - 0.5) * ${(edge * 2).toFixed(5)}, m = ${R.A.toFixed(2)} * sinh((q - 0.5) * ${(R.k * 2).toFixed(5)}); float r = fract(aSeed.w * 17.7);
      at = vec4(m.x * ${K}, 0.0, m.y * ${K}, 0.0); how = vec4(${kinds}${kindOf.broad}.0, aSeed.w, 1.0, aSeed.z);
      if (abs(m.x) < ${(HW + 6).toFixed(1)} && abs(m.y) < ${(HH + 6).toFixed(1)}) return;
      if (textureLod(farWet, q, 0.0).r > 0.42) return;
      vec3 c = textureLod(farPic, q, 0.0).rgb; float lum = dot(c, vec3(0.3, 0.55, 0.15)), green = smoothstep(-0.004, 0.022, c.g - c.r), dark = 1.0 - smoothstep(0.045, 0.13, lum);
      if (aSeed.z > max(dark * mix(0.25, 1.0, green), 0.05)) return;
      float out1 = length(max(abs(m) - vec2(${HW.toFixed(1)}, ${HH.toFixed(1)}), 0.0)), tall = (5.5 + 5.5 * fract(aSeed.z * 71.3)) * (1.0 + 0.5 * smoothstep(500.0, 5000.0, out1));
      at = vec4(m.x * ${K}, (farAt(q) - ${o.base.toFixed(2)} - 0.6 - out1 * out1 / 14.8e6) * ${K}, m.y * ${K}, tall * ${K}); how.z = 0.85 + 0.4 * fract(aSeed.w * 37.3);
      // they are there for a reader on the ground; from the air the picture itself shows them, and single trees would be specks
      vec3 off = cameraPosition - at.xyz; float away = length(off); at.w *= at.w < 0.0034 * away ? 0.0 : 1.0 - smoothstep(0.08, 0.17, off.y / away);
    }`
  const mats = treeMaterials(S, sheets, { key: `far ${S.WM} ${R.A} ${o.base}`, stand, reads: { farPic: { value: R.pic }, farHigh: { value: high }, farWet: { value: R.wet } }, seen: `textureLod(farPic, spotF(spot.xz / ${K}), 1.0).rgb` })
  // The shader puts a tree where a seed falls on dark green land outside the place. Four seeds in five never do, and the chip
  // had to be told so in every frame. They are sorted out here once, by the same questions asked a little more kindly, so that the
  // shader still has the last word; and the rest are kept by grove, so that those behind the reader are not asked at all.
  const all4 = seedsOf(o.level >= 3 ? 44000 : o.level === 2 ? 16000 : 5000), wet = R.wet.image as unknown as { data: Uint8Array; width: number }, dots = readDots(R.pic.image as ImageBitmap), GROVES = 9
  const groves = Array.from({ length: GROVES * GROVES }, () => ({ seeds: [] as number[], box: new THREE.Box3() })), v = new THREE.Vector3(), out: Wood[] = []
  const land = (qx: number, qy: number) => { const u = Math.min(F.n - 1.001, Math.max(0, qx * (F.n - 1))), w = Math.min(F.n - 1.001, Math.max(0, qy * (F.n - 1))), i = Math.floor(w) * F.n + Math.floor(u), a = u % 1, b = w % 1; return F.heights[i] * (1 - a) * (1 - b) + F.heights[i + 1] * a * (1 - b) + F.heights[i + F.n] * (1 - a) * b + F.heights[i + F.n + 1] * a * b }
  for (let i = 0; i < all4.length; i += 4) {
    const qx = 0.5 + (all4[i] - 0.5) * edge * 2, qy = 0.5 + (all4[i + 1] - 0.5) * edge * 2, x = R.A * Math.sinh((qx - 0.5) * R.k * 2), y = R.A * Math.sinh((qy - 0.5) * R.k * 2)
    if (Math.abs(x) < HW + 6 && Math.abs(y) < HH + 6) continue
    if (around4(wet.width, wet.width, qx, qy).every((k) => wet.data[k] > 107)) continue
    if (dots && all4[i + 2] > woodAt(dots, qx, qy) * 1.3 + 0.03) continue
    const g = groves[Math.min(GROVES - 1, Math.floor(all4[i + 1] * GROVES)) * GROVES + Math.min(GROVES - 1, Math.floor(all4[i] * GROVES))], out1 = Math.hypot(Math.max(0, Math.abs(x) - HW), Math.max(0, Math.abs(y) - HH)), foot = (land(qx, qy) - o.base - 0.6 - (out1 * out1) / 14.8e6) * S.K
    g.seeds.push(all4[i], all4[i + 1], all4[i + 2], all4[i + 3]); g.box.expandByPoint(v.set((x - 17) * S.K, foot, (y - 17) * S.K)); g.box.expandByPoint(v.set((x + 17) * S.K, foot + 17 * S.K, (y + 17) * S.K))
  }
  for (const { seeds: s, box } of groves) {
    if (!s.length) continue
    const g = sown(Float32Array.from(s)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const m = new THREE.Mesh(g, mats.face); m.userData.noFit = true; out.push({ m, at: g.boundingSphere.center, r: g.boundingSphere.radius, top: box.max.y })
  }
  return out
}
/** A grove of the woods beyond the place. */
export type Wood = { m: THREE.Mesh; at: THREE.Vector3; r: number; top: number }

type Dots = { w: number; h: number; data: Uint8ClampedArray }
/** The dots of a picture, or nothing where the browser will not hand them out: then every seed is kept. */
function readDots(im: ImageBitmap): Dots | null {
  try {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0)
    return { w: im.width, h: im.height, data: g.getImageData(0, 0, im.width, im.height).data }
  } catch { return null }
}
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const s = i / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
/** The four dots of a picture that a spot is read from. */
function around4(w: number, h: number, x: number, y: number) {
  const u = Math.floor(x * w - 0.5), v = Math.floor(y * h - 0.5), at = (i: number, j: number) => Math.min(h - 1, Math.max(0, v + j)) * w + Math.min(w - 1, Math.max(0, u + i))
  return [at(0, 0), at(1, 0), at(0, 1), at(1, 1)]
}
/** How thick a wood stands at a spot of the far picture: never less than the shader will say, which mixes the same four dots. */
function woodAt(d: Dots, x: number, y: number) {
  const step = (a: number, b: number, t: number) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u) }
  let light = 1, green = -1
  for (const k of around4(d.w, d.h, x, y)) { const r = LINEAR[d.data[4 * k]], g = LINEAR[d.data[4 * k + 1]], b = LINEAR[d.data[4 * k + 2]]; light = Math.min(light, r * 0.3 + g * 0.55 + b * 0.15); green = Math.max(green, g - r) }
  return Math.max(0.05, (1 - step(0.045, 0.13, light)) * (0.25 + 0.75 * step(-0.004, 0.022, green)))
}
