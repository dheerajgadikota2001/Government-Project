import * as THREE from 'three'
import type { Trees } from '../pack'
import { GRAIN, named, type Round, type Shared } from './place-looks'
import { RING, ringUniforms, THROW } from './crowns'
import { askLand, ease, Field, fract, growth, seedsOf, soft, type Comes, type Land, type Sides } from './fields'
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

/** Every tree and bush is handed over as a spot and how it stands. A square of seeds shrinks away towards its rim, and grows as the reader comes down. */
const STAND = `attribute vec4 aAt, aHow; uniform vec4 uRing; uniform float uGrown;
  void stand(out vec4 at, out vec4 how) { at = aAt; how = aHow; at.w *= uGrown * (1.0 - smoothstep(uRing.w, 1.0, distance(at.xz, uRing.xy) / uRing.z)); }`
const EVERYWHERE = { value: new THREE.Vector4(0, 0, 1e9, 0.9) }, WHOLE = { value: 1 }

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
type Grown = { key: string; far?: boolean; stand?: string; reads: Record<string, { value: unknown }>; seen?: string; light?: THREE.Vector3 }
export function treeMaterials(S: Shared, sheets: Sheets, wild?: Grown) {
  const rects = TREES.kinds.flatMap((k) => k.rects.map((r) => new THREE.Vector4(...(r as [number, number, number, number])))), stand = wild?.stand ?? STAND
  const own = { rects: { value: rects }, pic: { value: S.pic }, leaves: sheets.leaves, leans: sheets.leans, sunny: S.sunny, ...ringUniforms(S.ring), uRing: EVERYWHERE, uGrown: WHOLE, uLight: { value: wild?.light ?? new THREE.Vector3(1, 1, 1) }, ...wild?.reads }
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.7, alphaTest: 0.42, side: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, own)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D pic; uniform vec3 uLight; varying float vGone;\n${RING}\n${stand}\n${CARD}`)
      .replace('#include <begin_vertex>', `
        vec4 spot, how; stand(spot, how); vGone = ${wild?.far ? '0.0' : 'crownAt(spot.xz)'}; if (vGone >= 1.0) spot.w = 0.0; vec3 toEye = normalize(cameraPosition - spot.xyz - vec3(0.0, spot.w * 0.5, 0.0)); vec2 uvAt; vec3 transformed = card(spot, how, toEye, uvAt); vLeaf = uvAt;
        vec3 seen = ${wild?.seen ?? 'textureLod(pic, vec2(spot.x / 16.0 + 0.5, spot.z / 12.0 + 0.5), 1.6).rgb'};
        // on bright bare soil the satellite saw the soil, not the crown: there a tree stays as dark as its own photograph
        // a tree of a dot or two is a speck, not a tree: it takes the colour the satellite saw there, and is lit like the ground
        vSeen = vec4(seen * 0.74, 0.85 * (1.0 - smoothstep(0.0013, 0.0046, spot.w / max(distance(cameraPosition, spot.xyz), 1e-5))));
        vTint = pow(clamp(seen / vec3(0.072, 0.086, 0.044), vec3(0.5), vec3(1.12)), vec3(0.42)) * vec3(0.96, 0.97, 0.84) * (0.70 + 0.48 * how.w) * uLight;`)
      // seen from above, the lower half of a card lies under the ground it leans over: it is drawn as if a little nearer
      .replace('#include <project_vertex>', '#include <project_vertex>\n{ vec4 fore = projectionMatrix * viewMatrix * vec4(transformed + toEye * spot.w * mix(0.12, 0.75, smoothstep(0.1, 0.8, toEye.y)), 1.0); if (fore.w > 0.0) gl_Position.z = fore.z / fore.w * gl_Position.w; }')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf; varying vec3 vRt, vUp2, vFw, vTint; varying vec4 vSeen; varying float vGone; uniform sampler2D leaves; uniform sampler2D leans;\n' + THROW)
      .replace('#include <map_fragment>', `
        if (vGone > 0.0 && throw1() < vGone) discard;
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
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D pic;\n${RING}\n${stand}\n${CARD}`)
      // moved towards the sun: the same shadow, and none of it lost under the ground
      .replace('#include <begin_vertex>', 'vec4 spot, how; stand(spot, how); ' + (wild?.far ? '' : 'if (crownAt(spot.xz) >= 0.5) spot.w = 0.0; ') + 'vec2 uvAt; vec3 transformed = card(spot, how, normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])), uvAt); vLeaf = uvAt; transformed += vFw * spot.w * 0.7;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf; uniform sampler2D leaves;')
      .replace('#include <map_fragment>', 'diffuseColor.a = texture2D(leaves, vLeaf).a * 1.15;')
  }
  named(m, `trees ${wild?.stand ? wild.key : ''}`); named(depth, `tree shadows ${wild?.stand ? wild.key : ''}`)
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
export function plant(root: THREE.Object3D, spots: TreeSpot[], tiles: [number, number], size: [number, number], mats: ReturnType<typeof treeMaterials>, near: number) {
  const out: { g: THREE.InstancedBufferGeometry; n: number; keep: number; at: THREE.Vector3; r: number; tall: number }[] = []
  const [TX, TY] = tiles, [UW, UD] = size, groups = Array.from({ length: TX * TY }, () => [] as TreeSpot[])
  // How many trees stand round each: a wood that gives up every second one for a moment looks the same, a tree that stands alone in a field is missed at once.
  const nx = Math.ceil(UW / near) + 2, cell = (s: TreeSpot) => (Math.floor((s.z + UD / 2) / near) + 1) * nx + Math.floor((s.x + UW / 2) / near) + 1, many = new Uint16Array(nx * (Math.ceil(UD / near) + 2))
  for (const s of spots) many[cell(s)]++
  const alone = (s: TreeSpot) => { const c = cell(s); let n = 0; for (const r of [c - nx, c, c + nx]) n += many[r - 1] + many[r] + many[r + 1]; return n < 6 }
  for (const s of spots) groups[Math.min(TY - 1, Math.max(0, Math.floor((s.z / UD + 0.5) * TY))) * TX + Math.min(TX - 1, Math.max(0, Math.floor((s.x / UW + 0.5) * TX)))].push(s)
  for (const all of groups) {
    if (!all.length) continue
    const lone = all.filter(alone), list = [...lone, ...all.filter((s) => !alone(s))]
    const g = quad(), at = new Float32Array(list.length * 4), how = new Float32Array(list.length * 4), box = new THREE.Box3(), v = new THREE.Vector3()
    list.forEach((s, i) => { at.set([s.x, s.y, s.z, s.tall], i * 4); how.set([s.kind, s.turn, s.wide, s.odd], i * 4); box.expandByPoint(v.set(s.x - s.tall, s.y, s.z - s.tall)); box.expandByPoint(v.set(s.x + s.tall, s.y + s.tall, s.z + s.tall)) })
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aHow', new THREE.InstancedBufferAttribute(how, 4)); g.instanceCount = list.length
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const m = new THREE.Mesh(g, mats.face); m.customDepthMaterial = mats.depth; m.castShadow = true; m.receiveShadow = false; m.userData.noFit = true
    root.add(m); out.push({ g, n: list.length, keep: lone.length + Math.ceil((list.length - lone.length) / 2), at: g.boundingSphere.center, r: g.boundingSphere.radius, tall: list.reduce((a, s) => a + s.tall, 0) / list.length })
  }
  return out
}

function sown(a: Float32Array) { const g = quad(); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = a.length / 4; return g }

/** A square of trees or bushes that crowns may take the place of close by. */
export type Sown = { field: Field; grown: { value: number }; light: THREE.Vector3 }
type Part = { f: Field; g: THREE.InstancedBufferGeometry; m: THREE.Mesh; ahead: boolean; size: number; under: number }

/** Eight scanned stones. For every direction from a stone's middle: how light its face is there, which way it looks, and how far off it lies. */
export type Rock = { light: THREE.Texture; way: THREE.Texture; far: THREE.Texture }
/** Where in its square map a direction is kept: straight up in the middle, straight down along the rim. */
export const FOLDED = `vec2 folded(vec3 d) { d /= abs(d.x) + abs(d.y) + abs(d.z); vec2 p = d.z < 0.0 ? (1.0 - abs(d.yx)) * vec2(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0) : d.xy; return p * 0.5 + 0.5; }`

/** Woods, bushes, grass and stones round the reader. Each is drawn only when he is low enough to see it. */
/** How many seeds of bushes there are in a square of 1900 metres and in one of 420, by how strong the chip is. */
export const BUSHES = { wide: (level: number) => (level >= 2 ? 12000 : 3000), near: (level: number) => 4200 * (level >= 3 ? 1 : level === 2 ? 0.5 : 0.25) }
export function groundCover(S: Shared, sheets: Sheets, land: Land, sides: Sides | null, grass: ImageBitmap, level: number, mix: Mix, rock: Rock | null) {
  const out = new THREE.Group(), ask = askLand(land), K = S.K, grown = { near: { value: 0 }, wide: { value: 0 }, wood: { value: 0 } }, parts: Part[] = [], sown1: Sown[] = [], many = level >= 3 ? 1 : level === 2 ? 0.5 : 0.25
  const lay = (f: Field, g: THREE.InstancedBufferGeometry, face: THREE.Material, depth: THREE.Material | null, o: { ahead: boolean; size: number; under: number }) => {
    g.setAttribute('aAt', f.at); g.setAttribute('aHow', f.how); g.instanceCount = 0
    const m = new THREE.Mesh(g, face); m.frustumCulled = false; m.userData.noFit = true; m.receiveShadow = true; if (depth) { m.customDepthMaterial = depth; m.castShadow = true }
    out.add(m); parts.push({ f, g, m, ...o }); return m
  }
  const lum = (c: number[]) => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15
  // ---- trees and bushes
  const stand = (span: number, n: number, fade: number, room: number, comes: Comes, g: { value: number }, light: THREE.Vector3, o: { ahead: boolean; under: number }, painted?: { value: THREE.Vector4 }) => {
    const f = new Field(seedsOf(n), span * K, comes, room, fade); if (painted) painted.value = f.ring.value
    const mats = treeMaterials(S, sheets, { key: '', reads: { uRing: f.ring, uGrown: g }, light })
    lay(f, quad(), mats.face, mats.depth, { ...o, size: 2.6 }).receiveShadow = false; sown1.push({ field: f, grown: g, light })
  }
  /** Bushes: thick where the picture is dark and green, a few on dry scrub, next to none on fields and bare soil. */
  const bush = (big: number): Comes => (u, v, _x, _z, d1, d2, a, k) => {
    if (!ask.free(u, v)) return false
    const c = ask.seen(u, v), l = lum(c), green = ease(-0.004, 0.022, c[1] - c[0]), dark = 1 - ease(0.045, 0.125, l)
    if (d1 > Math.max(dark * (0.45 + 0.5 * green), (big > 1 ? 0.16 : 0.05) * (1 - ease(0.16, 0.34, l)))) return false
    const tall = (0.9 + 2.3 * fract(d1 * 91.7) * (0.5 + 0.5 * dark)) * big * K
    a[k + 1] = ask.high(u, v) - tall * 0.03; a[k + 3] = tall; a[k + 4] = kindOf.bush; a[k + 5] = d2; a[k + 6] = 0.8 + 0.6 * fract(d2 * 37.3); a[k + 7] = d1; return true
  }
  // The woods round the spot the reader looks at, as thick as they stand. The tree height map gives the tallest crowns; those between
  // them grow here, wherever the map of kinds says wood.
  const wood: Comes = (u, v, _x, _z, d1, d2, a, k) => {
    if (u <= 0 || v <= 0 || u >= 1 || v >= 1 || ask.kind(u, v) !== 9 || !ask.free(u, v)) return false
    const tall = (6 + 5.5 * fract(d1 * 91.7)) * K
    a[k + 1] = ask.high(u, v) - tall * 0.03; a[k + 3] = tall; a[k + 4] = pickKind(9, fract(d2 * 17.7), mix); a[k + 5] = d2; a[k + 6] = 1.05 + 0.45 * fract(d2 * 37.3); a[k + 7] = d1; return true
  }
  const pale = new THREE.Vector3(1.42, 1.30, 1.18)
  stand(1900, 44000 * many, 0.86, Math.ceil(16000 * many), wood, grown.wood, new THREE.Vector3(0.74, 0.77, 0.74), { ahead: true, under: 1250 })
  stand(1900, BUSHES.wide(level), 0.74, Math.ceil(BUSHES.wide(level) * 0.42), bush(1.35), grown.wide, pale, { ahead: true, under: 620 }, S.thorns.ringW)
  stand(420, BUSHES.near(level), 0.74, Math.ceil(BUSHES.near(level) * 0.6), bush(1), grown.near, pale, { ahead: false, under: 150 }, S.thorns.ringN)
  // ---- grass: the tufts, and the short growth between them, `reach` metres to each side
  const blades = tex(grass, true)
  const carpet = (reach: number, n: number, short: boolean) => {
    const f = new Field(seedsOf(n), reach * K, (u, v, x, z, d1, d2, a, k) => {
      if (!ask.free(u, v)) return false
      const c = ask.seen(u, v), l = lum(c), green = ease(-0.004, 0.022, c[1] - c[0]), thick = growth(x / K, z / K)
      if (d1 >= Math.max(green * 0.95, 0.62 * (1 - ease(0.10, 0.26, l)) + 0.05) * (short ? 0.22 + 1.68 * thick : 0.20 + 2.1 * thick)) return false
      const tallish = !short && fract(d2 * 13.7) > 0.36 && d2 > green * 0.75
      a[k + 1] = ask.high(u, v); a[k + 3] = (short ? 0.42 + 0.50 * fract(d2 * 71.3) : 0.50 + 0.80 * fract(d2 * 71.3) * (0.55 + 0.45 * thick)) * K; a[k + 4] = Math.floor(fract(d1 * 53.1) * 4) + (tallish ? 4 : 0); a[k + 5] = d2; a[k + 6] = green; a[k + 7] = d1; return true
    }, Math.ceil(n * 0.6), 0.62)
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.4, side: THREE.DoubleSide })
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { ringTick: S.ring.tick, ringSoft: S.ring.soft, pic: { value: S.pic }, blades: { value: blades }, uRing: f.ring, uClose: { value: new THREE.Vector2((short ? 0.5 : 1.1) * K, (short ? 1.3 : 2.4) * K) }, uShort: { value: short ? 0.35 : 0.16 } })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform sampler2D pic; attribute vec4 aAt, aHow; uniform vec4 uRing; uniform vec2 uClose; uniform float uShort; varying vec2 vB; varying vec3 vT, vSoil; varying float vLow;')
        .replace('#include <begin_vertex>', `
          vec3 c = textureLod(pic, vec2(aAt.x / 16.0 + 0.5, aAt.z / 12.0 + 0.5), 1.0).rgb; float lum = dot(c, vec3(0.3, 0.55, 0.15)), odd = aHow.y, tallish = step(3.5, aHow.x);
          float size = aAt.w * (1.0 - smoothstep(uRing.w, 1.0, distance(aAt.xz, uRing.xy) / uRing.z)) * smoothstep(uClose.x, uClose.y, distance(aAt.xyz, cameraPosition));
          vec3 f = normalize(vec3(cameraPosition.x - aAt.x, 0.0, cameraPosition.z - aAt.z)); float t = (fract(odd * 5.3) - 0.5) * 1.5; f = vec3(f.x * cos(t) - f.z * sin(t), 0.0, f.x * sin(t) + f.z * cos(t)); vec3 r = vec3(f.z, 0.0, -f.x);
          vB = vec2((mod(aHow.x, 4.0) + 0.5 + position.x * 0.98) * 0.25, (1.0 - tallish + 0.5 - position.y * 0.98) * 0.5); vLow = position.y + 0.5;
          vec3 transformed = aAt.xyz + r * position.x * 1.3 * size + vec3(0.0, 1.0, 0.0) * ((position.y + 0.5) * 1.3 - 0.13) * size;
          vec3 seen = mix(c * 2.1, c, smoothstep(0.03, 0.11, lum)); seen.b = min(seen.b, seen.g * 0.9);
          // grass is green or straw, whatever the soil under it; only how light it is comes from the spot
          vT = mix(mix(vec3(1.34, 1.10, 0.78), vec3(1.04, 0.92, 0.74), fract(odd * 43.7)), vec3(0.80, 1.06, 0.62), min(1.0, aHow.z + uShort * step(0.6, fract(odd * 19.1)))) * pow(clamp(dot(seen, vec3(0.3, 0.55, 0.15)) / 0.10, 0.55, 2.2), 0.55) * (0.78 + 0.4 * fract(odd * 29.9)); vSoil = seen;`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying vec3 vT, vSoil; varying float vLow; uniform sampler2D blades;\n' + THROW)
        .replace('#include <map_fragment>', 'vec4 b = texture2D(blades, vB); vec2 tx = fwidth(vB) * vec2(textureSize(blades, 0)); if (b.a * (1.05 + max(0.0, log2(max(tx.x, tx.y))) * 0.22) < throw2()) discard; diffuseColor = vec4(b.rgb * vT * 1.1 * mix(vec3(0.30) + vSoil * 0.5, vec3(1.0), smoothstep(0.04, 0.42, vLow)), 1.0);')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
    }
    lay(f, quad(), named(m, 'grass'), null, { ahead: false, size: 1.4, under: 30 })
  }
  carpet(level >= 3 ? 74 : 52, level >= 3 ? 14400 : level === 2 ? 6400 : 2900, false)
  if (level >= 2) carpet(level >= 3 ? 24 : 15, level >= 3 ? 12100 : 4900, true)
  /** Loose stones, as they lie about on all dry land here: many small, few large, in drifts; none where it is ploughed or sown.
   *  Each is a broken piece of rock with a shape and a colour of its own. */
  const OFTEN = [0.55, 0.95, 0.22, 0.6, 0.04, 0.04, 0.04, 0.35, 1.0, 0.3, 0.03, 0.55]
  const stones = (reach: number, n: number, small: number, large: number, casts: boolean, round: 0 | 1 | 2, bank = false) => {
    if (!rock) return
    const f = new Field(seedsOf(n), reach * K, (u, v, x, z, d1, d2, a, k) => {
      if (u <= 0 || v <= 0 || u >= 1 || v >= 1) return false
      if (bank) {
        // the broken rock that covers the sides of a bank, thinner where the picture shows them green
        const low = ask.high(u, v), y = sides!(x, z, low)
        if (y === null) return false
        const c = ask.seen(u, v), wet = ask.wet(u, v) > 100; if (!wet && d1 > 1 - 0.9 * ease(0, 0.03, c[1] - c[0])) return false
        const r = (small + (large - small) * fract(d2 * 71.3) ** 3.4) * K; a[k + 1] = y + r * 0.1; a[k + 3] = r; a[k + 4] = d2; a[k + 5] = d1; a[k + 6] = wet ? 1 : 0; a[k + 7] = 0; return true
      }
      if (d1 > (OFTEN[ask.kind(u, v)] ?? 0.3) * (0.15 + 1.55 * ease(0.30, 0.72, soft(x / (7 * K), z / (7 * K)) * 0.6 + soft(x / (1.9 * K) + 9, z / (1.9 * K) + 9) * 0.4)) || !ask.free(u, v)) return false
      const r = (small + (large - small) * fract(d2 * 71.3) ** 4.5) * K; a[k + 1] = ask.high(u, v) + r * 0.16; a[k + 3] = r; a[k + 4] = d2; a[k + 5] = d1; a[k + 6] = 0; a[k + 7] = 0; return true
    }, Math.ceil(n * 0.7), 0.72)
    // One of eight scanned stones: a ball whose points are drawn out as far as the stone's own face lies in that direction, then turned, tilted and stretched a little.
    const LIE = `attribute vec4 aAt, aHow; uniform sampler2D pic; uniform vec4 uRing; uniform highp sampler2DArray stoneFar; varying vec3 vO, vC, vD; varying float vUp; flat varying vec4 vTurn, vForm;
      ${FOLDED}
      vec3 lie() {
        float w = aHow.x, r = aAt.w * (1.0 - smoothstep(uRing.w, 1.0, distance(aAt.xz, uRing.xy) / uRing.z)), a = w * 6.2831853, t = (fract(w * 17.1) - 0.5) * 0.7; vTurn = vec4(cos(a), sin(a), cos(t), sin(t));
        vForm = vec4(0.9 + 0.3 * fract(w * 13.7), 0.8 + 0.5 * fract(w * 29.3), 0.9 + 0.45 * fract(w * 47.9), floor(fract(w * 61.7) * 8.0)); vD = position; vec3 v = position * vForm.xyz * textureLod(stoneFar, vec3(folded(position.xzy), vForm.w), 0.0).r * 1.1;
        v.xy = vec2(v.x * vTurn.z - v.y * vTurn.w, v.x * vTurn.w + v.y * vTurn.z); v = vec3(v.x * vTurn.x - v.z * vTurn.y, v.y, v.x * vTurn.y + v.z * vTurn.x); vUp = v.y;
        vec3 seen = textureLod(pic, vec2(aAt.x / 16.0 + 0.5, aAt.z / 12.0 + 0.5), 1.0).rgb; if (aHow.z > 0.5) seen = vec3(0.225, 0.190, 0.150); float l = dot(seen, vec3(0.3, 0.55, 0.15)); vC = mix(seen, l * mix(vec3(1.06, 0.98, 0.90), vec3(0.96, 1.0, 1.02), fract(w * 7.7)), 0.45) * mix(0.72, 1.25, fract(w * 91.3)); vO = position * r / ${K.toFixed(8)} + w * 9.0;
        return aAt.xyz + v * r;
      }`
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.4 }), reads = { pic: { value: S.pic }, uRing: f.ring, stoneFar: { value: rock.far } }
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, reads, { stoneMap: { value: rock.light }, stoneWay: { value: rock.way }, grain: S.grain, grainOn: S.grainOn, fine: S.fine })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${LIE}`).replace('#include <begin_vertex>', 'vec3 transformed = lie();')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vO, vC, vD; varying float vUp; flat varying vec4 vTurn, vForm; uniform highp sampler2DArray stoneMap, stoneWay;\n${FOLDED}\n${GRAIN}`).replace('#include <map_fragment>', `
        vec3 dO = normalize(vD), aO = abs(dO); vec2 su = folded(dO.xzy), on = aO.x > aO.y && aO.x > aO.z ? vO.zy : aO.y > aO.z ? vO.xz : vO.xy; vec3 face = texture(stoneMap, vec3(su, vForm.w)).rgb * 2.6;
        diffuseColor.rgb = film(vC) * face * mix(vec3(1.0), ground1(on, 11.0, 0.9), 0.6 * grainOn) * mix(0.50, 1.0, smoothstep(-0.12, 0.34, vUp));`)
        .replace('#include <normal_fragment_begin>', `
        vec3 nO = (texture(stoneWay, vec3(su, vForm.w)).xzy * 2.0 - 1.0) / vForm.xyz; nO.xy = vec2(nO.x * vTurn.z - nO.y * vTurn.w, nO.x * vTurn.w + nO.y * vTurn.z); nO = vec3(nO.x * vTurn.x - nO.z * vTurn.y, nO.y, nO.x * vTurn.y + nO.z * vTurn.x);
        vec3 normal = normalize((viewMatrix * vec4(nO, 0.0)).xyz), nonPerturbedNormal = normal;`)
    }
    const d = new THREE.MeshDepthMaterial(); d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, reads); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${LIE}`).replace('#include <begin_vertex>', 'vec3 transformed = lie();') }
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.IcosahedronGeometry(1, round); for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, b.attributes[k])
    lay(f, g, named(m, `stones ${S.WM}`), casts ? named(d, `stone shadows ${S.WM}`) : null, { ahead: false, size: 4, under: 30 })
  }
  if (level >= 2) { stones(20, level >= 3 ? 3600 : 1600, 0.012, 0.085, false, 1); stones(100, level >= 3 ? 1225 : 625, 0.06, 0.40, true, 2); if (sides) { stones(64, level >= 3 ? 9216 : 3600, 0.06, 0.62, true, 1, true); stones(230, level >= 3 ? 9216 : 3600, 0.26, 0.80, true, 0, true) } }
  out.visible = false
  const planes = Array.from({ length: 6 }, () => new THREE.Plane()), frustum = new THREE.Frustum(...planes), pv = new THREE.Matrix4(), was = new THREE.Matrix4(), rings = new THREE.Vector4()
  /** Before each drawing. `over`: how high the reader is, in metres: things come up as he comes down, so none jumps into sight. */
  const reach = (over: number, camera: THREE.PerspectiveCamera, ahead: THREE.Vector3) => {
    grown.near.value = 1 - ease(95, 150, over); grown.wide.value = 1 - ease(420, 620, over); grown.wood.value = 1 - ease(900, 1250, over); S.thorns.up.value.set(grown.wide.value, grown.near.value)
    out.visible = over < 1250; if (!out.visible) return
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); const e = camera.position
    if (pv.equals(was) && rings.x === ahead.x && rings.y === ahead.z) return
    was.copy(pv); rings.set(ahead.x, ahead.z, 0, 0); frustum.setFromProjectionMatrix(pv)
    for (const p of parts) {
      p.m.visible = over < p.under
      if (!p.m.visible) { p.g.instanceCount = 0; continue }
      const c = p.ahead ? ahead : e
      p.f.settle(c.x, c.z); p.g.instanceCount = p.f.pick(frustum.planes, p.size); p.m.visible = p.g.instanceCount > 0
    }
  }
  return { out, reach, sown: sown1 }
}

/** The woods beyond the place itself. Nobody has measured those trees one by one: they stand where the wide picture is
 *  dark and green, thinner with distance, so the land does not go bare at the edge of the place. */
export function farWoods(S: Shared, sheets: Sheets, R: Round, o: { foot: (x: number, z: number) => number; mix: Mix; level: number }) {
  const K = S.K.toFixed(8), HW = S.WM / 2, HH = S.WM * 0.375, edge = Math.min(0.42, Math.asinh((HW * 3.4) / R.A) / (2 * R.k))
  const all = Object.entries(o.mix), sum = all.reduce((a, [, v]) => a + (v ?? 0), 0); let run = 0
  const kinds = all.map(([k, v]) => { run += (v ?? 0) / sum; return `r < ${run.toFixed(4)} ? ${kindOf[k]}.0 : ` }).join('')
  const stand = `attribute vec4 aSeed; attribute float aFoot; uniform sampler2D farPic, farWet;
    vec2 spotF(vec2 m) { return asinh(m / ${R.A.toFixed(2)}) / ${(R.k * 2).toFixed(5)} + 0.5; }
    void stand(out vec4 at, out vec4 how) {
      vec2 q = 0.5 + (aSeed.xy - 0.5) * ${(edge * 2).toFixed(5)}, m = ${R.A.toFixed(2)} * sinh((q - 0.5) * ${(R.k * 2).toFixed(5)}); float r = fract(aSeed.w * 17.7);
      at = vec4(m.x * ${K}, 0.0, m.y * ${K}, 0.0); how = vec4(${kinds}${kindOf.broad}.0, aSeed.w, 1.0, aSeed.z);
      if (abs(m.x) < ${(HW + 6).toFixed(1)} && abs(m.y) < ${(HH + 6).toFixed(1)}) return;
      if (textureLod(farWet, q, 0.0).r > 0.42) return;
      vec3 c = textureLod(farPic, q, 0.0).rgb; float lum = dot(c, vec3(0.3, 0.55, 0.15)), green = smoothstep(-0.004, 0.022, c.g - c.r), dark = 1.0 - smoothstep(0.045, 0.13, lum);
      if (aSeed.z > max(dark * mix(0.25, 1.0, green), 0.05)) return;
      float out1 = length(max(abs(m) - vec2(${HW.toFixed(1)}, ${HH.toFixed(1)}), 0.0)), tall = (5.5 + 5.5 * fract(aSeed.z * 71.3)) * (1.0 + 0.5 * smoothstep(500.0, 5000.0, out1));
      at = vec4(m.x * ${K}, aFoot, m.y * ${K}, tall * ${K}); how.z = 0.85 + 0.4 * fract(aSeed.w * 37.3);
      // they are there for a reader on the ground; from the air the picture itself shows them, and single trees would be specks
      vec3 off = cameraPosition - at.xyz; float away = length(off); at.w *= at.w < 0.0034 * away ? 0.0 : 1.0 - smoothstep(0.08, 0.17, off.y / away);
    }`
  const mats = treeMaterials(S, sheets, { key: `far ${S.WM} ${R.A}`, far: true, stand, reads: { farPic: { value: R.pic }, farWet: { value: R.wet } }, seen: `textureLod(farPic, spotF(spot.xz / ${K}), 1.0).rgb` })
  // The shader puts a tree where a seed falls on dark green land outside the place. Four seeds in five never do, and the chip
  // had to be told so in every frame. They are sorted out here once, by the same questions asked a little more kindly, so that the
  // shader still has the last word; and the rest are kept by grove, so that those behind the reader are not asked at all.
  const all4 = seedsOf(o.level >= 3 ? 44000 : o.level === 2 ? 16000 : 5000), wet = R.wet.image as unknown as { data: Uint8Array; width: number }, dots = readDots(R.pic.image as ImageBitmap), GROVES = 9
  const groves = Array.from({ length: GROVES * GROVES }, () => ({ seeds: [] as number[], feet: [] as number[], box: new THREE.Box3() })), v = new THREE.Vector3(), out: Wood[] = []
  for (let i = 0; i < all4.length; i += 4) {
    const qx = 0.5 + (all4[i] - 0.5) * edge * 2, qy = 0.5 + (all4[i + 1] - 0.5) * edge * 2, x = R.A * Math.sinh((qx - 0.5) * R.k * 2), y = R.A * Math.sinh((qy - 0.5) * R.k * 2)
    if (Math.abs(x) < HW + 6 && Math.abs(y) < HH + 6) continue
    if (around4(wet.width, wet.width, qx, qy).every((k) => wet.data[k] > 107)) continue
    if (dots && all4[i + 2] > woodAt(dots, qx, qy) * 1.3 + 0.03) continue
    const g = groves[Math.min(GROVES - 1, Math.floor(all4[i + 1] * GROVES)) * GROVES + Math.min(GROVES - 1, Math.floor(all4[i] * GROVES))], foot = o.foot(x * S.K, y * S.K) - 0.5 * S.K
    g.seeds.push(all4[i], all4[i + 1], all4[i + 2], all4[i + 3]); g.feet.push(foot); g.box.expandByPoint(v.set((x - 17) * S.K, foot, (y - 17) * S.K)); g.box.expandByPoint(v.set((x + 17) * S.K, foot + 17 * S.K, (y + 17) * S.K))
  }
  for (const { seeds: s, feet, box } of groves) {
    if (!s.length) continue
    const g = sown(Float32Array.from(s)); g.setAttribute('aFoot', new THREE.InstancedBufferAttribute(Float32Array.from(feet), 1)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const m = new THREE.Mesh(g, mats.face); m.userData.noFit = true; out.push({ m, at: g.boundingSphere.center, r: g.boundingSphere.radius, top: box.max.y })
  }
  return out
}
/** The first two hundred metres beyond the place. Inside it a tree stands wherever one was measured; beyond it the wide picture only says where a wood is, and a wood that ran over the rim ended there as
 *  if cut with a ruler. So trees stand where that picture is dark and green, as thick as inside, and fewer and fewer on the way out. `talls`: how tall the trees inside are. */
export function rimWoods(root: THREE.Object3D, S: Shared, sheets: Sheets, R: Round, o: { foot: (x: number, z: number) => number; mix: Mix; level: number; talls: number[] }) {
  const { K, WM } = S, HW = WM / 2, HH = WM * 0.375, OUT = 230, step = o.level >= 3 ? 8.5 : o.level === 2 ? 11.5 : 17, dots = readDots(R.pic.image as ImageBitmap), wet = R.wet.image as unknown as { data: Uint8Array; width: number }, list: TreeSpot[] = []
  if (!dots || !o.talls.length) return []
  const at = (m: number) => Math.asinh(m / R.A) / (R.k * 2) + 0.5, odd = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }
  let i = 0
  for (let v = -HH - OUT; v < HH + OUT; v += step) for (let u = -HW - OUT; u < HW + OUT; u += step) {
    if (u > -HW + step && u < HW - step && v > -HH && v < HH) { u = HW - step; continue }
    i++; const x = u + (odd(i, 1) - 0.5) * step * 1.1, y = v + (odd(i, 2) - 0.5) * step * 1.1, away = Math.hypot(Math.max(0, Math.abs(x) - HW), Math.max(0, Math.abs(y) - HH)); if (away < 1.5 || away > OUT) continue
    const wood = woodAt(dots, at(x), at(y)), thin = Math.min(1, Math.max(0, (OUT - away) / 170)); if (odd(i, 3) > (wood < 0.12 ? 0.01 : wood) * thin || around4(wet.width, wet.width, at(x), at(y)).some((k) => wet.data[k] > 107)) continue
    const tall = Math.max(4.6, o.talls[Math.floor(odd(i, 4) * o.talls.length)]), k = odd(i, 5), kind = pickKind(tall, k, o.mix), crown = 2 * (tall * 0.22 + 1.1) * 1.25
    list.push({ x: x * K, y: o.foot(x * K, y * K) - 0.15 * K, z: y * K, tall: tall * K, wide: Math.min(1.25, Math.max(0.62, crown / tall / widthOf(kind))), kind, turn: odd(i, 6), odd: k })
  }
  // the wide picture was made apart from the place's own: near the rim its colours are brought to that one's, as those of the ground are (place-looks.ts, `met`)
  const stand = `uniform sampler2D farPic; vec2 spotF(vec2 m) { return asinh(m / ${R.A.toFixed(2)}) / ${(R.k * 2).toFixed(5)} + 0.5; }
    vec3 seenF(vec2 m) { const vec2 h = vec2(${HW.toFixed(1)}, ${HH.toFixed(1)}); vec2 e = clamp(m, -h, h); return textureLod(farPic, spotF(m), 1.0).rgb * clamp(textureLod(pic, e / (2.0 * h) + 0.5, 6.0).rgb / max(textureLod(farPic, spotF(e), 3.6).rgb, vec3(0.002)), 0.5, 2.0); }\n${STAND}`
  return plant(root, list, [6, 5], [(WM + OUT * 2) * K, (HH * 2 + OUT * 2) * K], treeMaterials(S, sheets, { key: `rim ${WM} ${R.A}`, far: true, stand, reads: { farPic: { value: R.pic } }, seen: `seenF(spot.xz / ${K.toFixed(8)})` }), 26 * K)
}
/** A grove of the woods beyond the place. */
export type Wood = { m: THREE.Mesh; at: THREE.Vector3; r: number; top: number }

type Dots = { w: number; h: number; data: Uint8ClampedArray }
/** The dots of a picture, or nothing where the browser will not hand them out: then every seed is kept. */
export function readDots(im: ImageBitmap | HTMLCanvasElement, half = false): Dots | null {
  try {
    const c = document.createElement('canvas'), w = half ? im.width >> 1 : im.width, h = half ? im.height >> 1 : im.height; c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, w, h)
    return { w, h, data: g.getImageData(0, 0, w, h).data }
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
