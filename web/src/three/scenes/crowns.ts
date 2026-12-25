import * as THREE from 'three'
import { GRAIN, named, type Shared } from './place-looks'
import type { Sown, TreeSpot } from './trees'
import { askLand, ease, type Land } from './fields'
import { loadPicture } from '../core'
import { SHARED } from './places/shared.gen'

// Trees for a reader who stands among them.
//
// From some way off a tree is one flat card with a photograph on it (trees.ts). Close by that shows: it has no depth, and its leaves
// blur. So the trees next to the reader are built up in full: a trunk and boughs with their own bark, and some hundreds of leafy
// twigs, each where a bunch of leaves of the scanned tree is. A twig is a small card with a photograph of such a bunch; it turns
// half towards the reader and half stays as it grew. Sun and shade fall on every twig by itself.
//
// A tree changes from card to crown dot by dot over a few metres, both in the same place, the same size and the same colour.
// The shapes and photographs are made from the same five scans as the cards (scripts/places/shared/crowns).

type Row = { n: number; at: number; wood: Solid1; fronds?: Solid1 }
type Solid1 = { corners: number; faces: number; at: number; ix: number }
export type CrownFiles = { bin: ArrayBuffer; leaves: ImageBitmap; leans: ImageBitmap; bark: ImageBitmap }
const url = (f: string) => `/3d/s/${f}`
export const loadCrowns = async (small: boolean): Promise<CrownFiles> => {
  const [bin, leaves, leans, bark] = await Promise.all([fetch(url(SHARED.crowns)).then((r) => { if (!r.ok) throw new Error(`crowns: ${r.status}`); return r.arrayBuffer() }), ...[small ? SHARED.crownLeavesSmall : SHARED.crownLeaves, small ? SHARED.crownLeansSmall : SHARED.crownLeans, small ? SHARED.barkSmall : SHARED.bark].map((f) => loadPicture(url(f)))] as const)
  return { bin, leaves, leans, bark } as CrownFiles
}

/** Where the cards give way to crowns: `from` the reader's place, `near` how far out, in model units. `soft`: 1 while a rest gathers its many
 *  looks, less while the model moves. Shared by all trees. */
export type Ring = { from: { value: THREE.Vector3 }; near: { value: number }; tick: { value: number }; soft: { value: number } }
export const ringOf = (tick?: { value: number }): Ring => ({ from: { value: new THREE.Vector3() }, near: { value: 0 }, tick: tick ?? { value: 0 }, soft: { value: 0 } })
/** How much of a tree at a spot is crown and not card, from none to one; and the throw that decides it for each dot. */
export const RING = `
  uniform vec3 ringFrom; uniform float ringNear;
  float crownAt(vec2 p) { return ringNear > 0.0 ? 1.0 - smoothstep(0.86, 0.985, distance(p, ringFrom.xz) / ringNear) : 0.0; }`
export const THROW = `uniform float ringTick, ringSoft; float throw1() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + ringTick * 0.7548777); }
  // Leaves smaller than a dot cover part of it. Each look throws for it: over many looks the dot comes out as full as it is, and a crown stays as airy as it grew.
  float throw2() { return mix(0.45, 0.06 + 0.88 * fract(52.9829189 * fract(dot(gl_FragCoord.yx + 71.0, vec2(0.06711056, 0.00583715))) + ringTick * 0.5698403), ringSoft); }`
export const ringUniforms = (r: Ring) => ({ ringFrom: r.from, ringNear: r.near, ringTick: r.tick, ringSoft: r.soft })

type Tree = { x: number; y: number; z: number; tall: number; wide: number; kind: number; turn: number; odd: number; light: THREE.Vector3; d: number }
const ORDER = ['broad', 'palm', 'airy', 'old', 'bush']                       // as in shared.gen.ts, TREES.kinds
const MOST = 260, PLAIN = new THREE.Vector3(1, 1, 1)

export function createCrowns(S: Shared, f: CrownFiles, ring: Ring, planted: TreeSpot[], sown: Sown[], land: Land, level: number) {
  const out = new THREE.Group(), head = JSON.parse(new TextDecoder().decode(new Uint8Array(f.bin, 4, new DataView(f.bin).getUint32(0, true)))) as { kinds: Record<string, Row> }, base = 4 + new DataView(f.bin).getUint32(0, true), K = S.K
  const picture = (im: ImageBitmap, srgb: boolean) => { const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t }
  const leaves = picture(f.leaves, true), leans = picture(f.leans, false)
  // bark: eight squares cut out of their sheet, so that each repeats by itself
  const bark = (() => {
    const n = f.bark.width / 4, data = new Uint8Array(n * n * 4 * 8), c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!
    for (let i = 0; i < 8; i++) { g.drawImage(f.bark, (i % 4) * n, Math.floor(i / 4) * n, n, n, 0, 0, n, n); data.set(g.getImageData(0, 0, n, n).data, i * n * n * 4) }
    const t = new THREE.DataArrayTexture(data, n, n, 8); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t
  })()

  // ---- the looks
  const SPOT = `
    attribute vec4 aAt, aHow; attribute vec3 aTint; ${RING}
    vec3 turned(vec3 v) { float a = aHow.x * 6.2831853, c = cos(a), s = sin(a); return vec3(v.x * c - v.z * s, v.y, v.z * c + v.x * s); }`
  const uniforms = { leaves: { value: leaves }, leans: { value: leans }, bark: { value: bark }, ...ringUniforms(ring) }
  const LEAF_AT = `
    attribute vec4 aC, aO, aP; varying vec2 vLeaf; varying vec3 vRt, vUp2, vFw, vTint, vOut; varying float vSee, vCrown;
    vec3 leafAt(vec3 toEye0, bool light, out float size) {
      vec3 spread = vec3(aHow.y, 1.0, aHow.y), own = normalize(turned(aO.xyz) / spread), P = aAt.xyz + turned(aC.xyz) * spread * aAt.w; size = aC.w * aAt.w * (0.5 + 0.5 * aHow.y);
      vec3 toEye = light ? toEye0 : normalize(cameraPosition - P), f = normalize(toEye + own * (dot(own, toEye) < 0.0 ? -0.6 : 0.6));
      vec3 r = cross(vec3(0.0, 1.0, 0.0), f); r = length(r) < 0.05 ? vec3(1.0, 0.0, 0.0) : normalize(r); vec3 u = cross(f, r); float a = (aP.y - 0.5) * 1.1, c = cos(a), s = sin(a); vec3 r2 = r * c + u * s, u2 = u * c - r * s; float flip = aP.z > 0.5 ? -1.0 : 1.0;
      vLeaf = (vec2(mod(aP.x, 8.0), floor(aP.x / 8.0)) + 0.5 + vec2(position.x * flip, -position.y) * 0.985) / vec2(8.0, 6.0); vRt = r2 * flip; vUp2 = u2; vFw = f; vOut = own; vSee = aO.w; vTint = aTint * (0.86 + 0.28 * aP.w); vCrown = crownAt(aAt.xz);
      return P + (r2 * position.x + u2 * position.y) * 2.0 * size;
    }`
  // the light: the direction each leaf faces, softened by which side of the tree it is on; what shines through; and the shade of the crown on itself
  const lit = (sh: { fragmentShader: string }) => { sh.fragmentShader = sh.fragmentShader
    .replace('#include <normal_fragment_maps>', '')
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= 0.30 + 0.85 * vSee;
      #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse += BRDF_Lambert(diffuseColor.rgb * vec3(1.05, 1.15, 0.55)) * directLight.color * 0.38 * clamp(-dot(normal, directLight.direction) + 0.15, 0.0, 1.0);
        // no crown is quite dark inside: light goes through a leaf, and on through the next
        reflectedLight.directDiffuse += BRDF_Lambert(diffuseColor.rgb * vec3(1.0, 1.08, 0.75)) * directionalLights[0].color * 0.075 * (0.35 + 0.65 * vSee);
        reflectedLight.directSpecular *= 0.5;
      #endif`) }
  // a twig is not to stand in its own shadow: where it asks for shade lies a little nearer to the light
  const SHADE = `#include <worldpos_vertex>
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      { vec3 z = vec3(directionalShadowMatrix[0][0][2], directionalShadowMatrix[0][1][2], directionalShadowMatrix[0][2][2]); worldPosition.xyz -= normalize(z) * shadeUp; }
    #endif`
  const BACK = 'normalize(vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]))'
  const leafLook = () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, envMapIntensity: 0.22, side: THREE.DoubleSide })
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SPOT}\n${LEAF_AT}`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', 'float size, shadeUp; vec3 transformed = leafAt(vec3(0.0), false, size); shadeUp = size * 0.8; if (vCrown <= 0.0) transformed = vec3(0.0, -99.0, 0.0);').replace('#include <worldpos_vertex>', SHADE)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${THROW}\nvarying vec2 vLeaf; varying vec3 vRt, vUp2, vFw, vTint, vOut; varying float vSee, vCrown; uniform sampler2D leaves, leans;`)
        .replace('#include <map_fragment>', 'if (throw1() >= vCrown) discard; vec4 leaf = texture2D(leaves, vLeaf); vec2 tx = fwidth(vLeaf) * vec2(textureSize(leaves, 0)); float thin = max(0.0, log2(max(tx.x, tx.y))); if (leaf.a * (1.0 + thin * 0.10) < throw2()) discard; diffuseColor = vec4(leaf.rgb * vTint, 1.0);')
        .replace('#include <normal_fragment_begin>', `
          vec3 ln = texture2D(leans, vLeaf).xyz * 2.0 - 1.0; vec3 wn = normalize(normalize(vRt * ln.x + vUp2 * ln.y + vFw * max(ln.z, 0.1)) + normalize(vOut) * 0.55 + vec3(0.0, 0.22, 0.0));
          vec3 normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); vec3 nonPerturbedNormal = normal;`)
      lit(sh)
    }
    const d = new THREE.MeshDepthMaterial({ alphaTest: 0.42, side: THREE.DoubleSide })
    d.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SPOT}\n${LEAF_AT}`).replace('#include <begin_vertex>', `float size; vec3 transformed = leafAt(${BACK}, true, size); if (vCrown < 0.5) transformed = vec3(0.0, -99.0, 0.0);`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf; uniform sampler2D leaves;').replace('#include <map_fragment>', 'diffuseColor.a = texture2D(leaves, vLeaf).a * 1.1;')
    }
    return [named(m, 'crown leaves'), named(d, 'crown leaf shadows')] as const
  }
  // the fronds of a palm: bent strips with their leaflets on a picture
  const FROND = `varying vec2 vLeaf; varying vec3 vN2, vTint; varying float vSee, vCrown; attribute vec2 aUv; attribute float aLayer;
    vec3 frondAt() { vec3 spread = vec3(aHow.y, 1.0, aHow.y); vLeaf = aUv; vN2 = normalize(turned(normal) / spread); vTint = aTint * mix(vec3(1.0), vec3(1.5, 1.12, 0.75), aLayer / 255.0 * 0.55); vSee = 0.35 + 0.65 * smoothstep(0.62, 1.0, position.y); vCrown = crownAt(aAt.xz); return aAt.xyz + turned(position) * spread * aAt.w; }`
  const frondLook = () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.74, metalness: 0, envMapIntensity: 0.22, side: THREE.DoubleSide })
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SPOT}\n${FROND}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = turned(normal);')
        .replace('#include <begin_vertex>', `float shadeUp = 0.012 * aAt.w; vec3 transformed = frondAt(); if (vCrown <= 0.0) transformed = vec3(0.0, -99.0, 0.0);`).replace('#include <worldpos_vertex>', SHADE)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${THROW}\nvarying vec2 vLeaf; varying vec3 vN2, vTint; varying float vSee, vCrown; uniform sampler2D leaves;`)
        .replace('#include <map_fragment>', 'if (throw1() >= vCrown) discard; vec4 leaf = texture2D(leaves, vLeaf); vec2 tx = fwidth(vLeaf) * vec2(textureSize(leaves, 0)); float thin = max(0.0, log2(max(tx.x, tx.y))); if (leaf.a * (1.0 + thin * 0.16) < throw2()) discard; diffuseColor = vec4(leaf.rgb * vTint, 1.0);')
        .replace('#include <normal_fragment_begin>', 'vec3 wn = normalize(vN2); wn = normalize((gl_FrontFacing ? wn : -wn) + vec3(0.0, 0.12, 0.0)); vec3 normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz); vec3 nonPerturbedNormal = normal;')
      lit(sh)
    }
    const d = new THREE.MeshDepthMaterial({ alphaTest: 0.4, side: THREE.DoubleSide })
    d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SPOT}\n${FROND}`).replace('#include <begin_vertex>', 'vec3 transformed = frondAt(); if (vCrown < 0.5) transformed = vec3(0.0, -99.0, 0.0);'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vLeaf; uniform sampler2D leaves;').replace('#include <map_fragment>', 'diffuseColor.a = texture2D(leaves, vLeaf).a * 1.2;') }
    return [named(m, 'crown fronds'), named(d, 'crown frond shadows')] as const
  }
  const WOOD = `varying vec3 vB, vRise; varying float vCrown; attribute vec2 aUv; attribute float aLayer;
    vec3 woodAt() { vec3 spread = vec3(aHow.y, 1.0, aHow.y); vB = vec3(aUv, aLayer); vRise = vec3(position.y * aAt.w / ${K.toFixed(8)}, aHow.z, 0.0); vCrown = crownAt(aAt.xz); return aAt.xyz + turned(position) * spread * aAt.w; }`
  const woodLook = () => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.45, side: THREE.DoubleSide })
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms, { grain: S.grain, grainOn: S.grainOn, fine: S.fine })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SPOT}\n${WOOD}`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(turned(normal) / vec3(aHow.y, 1.0, aHow.y));')
        .replace('#include <begin_vertex>', `float shadeUp = 0.004 * aAt.w; vec3 transformed = woodAt(); if (vCrown <= 0.0) transformed = vec3(0.0, -99.0, 0.0);`).replace('#include <worldpos_vertex>', SHADE)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${THROW}\nvarying vec3 vB, vRise; varying float vCrown; uniform highp sampler2DArray bark;\n${GRAIN}`)
        .replace('#include <map_fragment>', `if (throw1() >= vCrown) discard;
          vec3 b = texture(bark, vec3(vB.xy, floor(vB.z + 0.5))).rgb; float l = dot(b, vec3(0.3, 0.55, 0.15));
          // bark here is grey with dust; the foot takes on the colour of the soil that rain throws up
          diffuseColor.rgb = film(mix(b, vec3(l) * vec3(1.24, 1.0, 0.70), 0.65) * (1.25 + 0.4 * vRise.y)) * 1.5; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.175, 0.115) * (0.5 + l * 3.0), 0.55 * (1.0 - smoothstep(0.05, 0.7, vRise.x)));`)
    }
    const d = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide })
    d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uniforms); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${SPOT}\n${WOOD}`).replace('#include <begin_vertex>', 'vec3 transformed = woodAt(); if (vCrown < 0.5) transformed = vec3(0.0, -99.0, 0.0);') }
    return [named(m, `crown wood ${S.WM}`), named(d, `crown wood shadows ${S.WM}`)] as const
  }
  const [leafM, leafD] = leafLook(), [frondM, frondD] = frondLook(), [woodM, woodD] = woodLook()

  // ---- the shapes. Each kind twice: whole for the nearest trees, and with fewer, larger twigs and only the thick boughs for those behind them.
  const solid = (q: Solid1, uv: number, share: number) => {
    const n = q.corners, v = new DataView(f.bin, base + q.at, n * 16), p = new Float32Array(n * 3), nn = new Float32Array(n * 3), u = new Float32Array(n * 2), l = new Float32Array(n)
    for (let i = 0; i < n; i++) { const o = i * 16; for (let j = 0; j < 3; j++) { p[i * 3 + j] = v.getInt16(o + j * 2, true) / 20000; nn[i * 3 + j] = v.getInt8(o + 8 + j) / 127 } l[i] = v.getUint16(o + 6, true); u[i * 2] = v.getUint16(o + 12, true) / uv; u[i * 2 + 1] = v.getUint16(o + 14, true) / uv }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('aUv', new THREE.BufferAttribute(u, 2)); g.setAttribute('aLayer', new THREE.BufferAttribute(l, 1))
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(f.bin.slice(base + q.ix, base + q.ix + q.faces * 6)), 1)); if (share < 1) g.setDrawRange(0, Math.ceil(q.faces * share) * 3); return g
  }
  const twigs = (q: Row, share: number) => {
    const n = Math.ceil(q.n * share), v = new DataView(f.bin, base + q.at, q.n * 16), c = new Float32Array(n * 16), o = new Float32Array(n * 16), p = new Float32Array(n * 16), pos = new Float32Array(n * 12), ix = new Uint16Array(n * 6), grow = Math.min(1.45, 1 / Math.sqrt(share))
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
      const a = i * 16, b = (i * 4 + k) * 4, s = v.getUint8(a + 11) / 255
      c.set([v.getInt16(a, true) / 20000, v.getInt16(a + 2, true) / 20000, v.getInt16(a + 4, true) / 20000, (v.getUint16(a + 6, true) / 40000) * grow], b); o.set([v.getInt8(a + 8) / 127, v.getInt8(a + 9) / 127, v.getInt8(a + 10) / 127, s], b)
      p.set([v.getUint8(a + 12), v.getUint8(a + 13) / 255, v.getUint8(a + 14) / 255, v.getUint8(a + 15) / 255], b); pos.set([(k & 1) - 0.5, (k >> 1) - 0.5, 0], (i * 4 + k) * 3)
    }
    for (let i = 0; i < n; i++) ix.set([0, 1, 2, 1, 3, 2].map((k) => i * 4 + k), i * 6)
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 4)); g.setAttribute('aO', new THREE.BufferAttribute(o, 4)); g.setAttribute('aP', new THREE.BufferAttribute(p, 4)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g
  }
  type Lot = { at: THREE.InstancedBufferAttribute; how: THREE.InstancedBufferAttribute; tint: THREE.InstancedBufferAttribute; g: THREE.InstancedBufferGeometry[]; m: THREE.Mesh[]; n: number }
  const lots = ORDER.map((k) => [1, 0].map((whole): Lot => {
    const q = head.kinds[k], room = k === 'bush' ? 160 : whole ? 40 : 100, at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4), how = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4), tint = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3)
    const parts: [THREE.InstancedBufferGeometry, THREE.Material, THREE.Material][] = [[solid(q.wood, 4096, whole ? 1 : k === 'palm' ? 1 : k === 'bush' ? 0.6 : 0.42), woodM, woodD]]
    if (q.fronds) parts.push([solid(q.fronds, 65535, 1), frondM, frondD]); else parts.push([twigs(q, whole ? 1 : 0.52), leafM, leafD])
    const m = parts.map(([g, mat, dep]) => { for (const [n, a] of [['aAt', at], ['aHow', how], ['aTint', tint]] as const) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a) } g.instanceCount = 0; const x = new THREE.Mesh(g, mat); x.customDepthMaterial = dep; x.castShadow = x.receiveShadow = true; x.frustumCulled = false; x.userData.noFit = true; x.visible = false; out.add(x); return x })
    return { at, how, tint, g: parts.map((p) => p[0]), m, n: 0 }
  }))

  // ---- which trees stand near
  const CELL = 60 * K, grid = new Map<number, TreeSpot[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)
  for (const s of planted) { const k = key(s.x, s.z); (grid.get(k) ?? grid.set(k, []).get(k)!).push(s) }
  const ask = askLand(land)
  const last = { x: 1e9, y: 1e9, z: 1e9, most: 0 }, list: Tree[] = []
  /** Before each drawing. `most`: how many trees may be crowns now. */
  const update = (eye: THREE.Vector3, over: number, most: number) => {
    const far = Math.min(130, 40 + most) * K
    if (over > 90 * K || most <= 0) { if (ring.near.value) { ring.near.value = 0; for (const two of lots) for (const l of two) for (const m of l.m) m.visible = false; last.x = 1e9 } return }
    const went = Math.hypot(eye.x - last.x, eye.y - last.y, eye.z - last.z)
    if (went < Math.max(0.25 * K, over * 0.02) && last.most === most) return
    last.x = eye.x; last.y = eye.y; last.z = eye.z; last.most = most; list.length = 0
    const take = (x: number, y: number, z: number, tall: number, wide: number, kind: number, turn: number, odd: number, light: THREE.Vector3) => { const d = Math.hypot(x - eye.x, z - eye.z); if (d < far && tall > 0.2 * K) list.push({ x, y, z, tall, wide, kind, turn, odd, light, d }) }
    const n = Math.ceil(far / CELL), cx = Math.floor(eye.x / CELL), cz = Math.floor(eye.z / CELL)
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const s of grid.get((cx + i) * 4096 + cz + j) ?? []) take(s.x, s.y, s.z, s.tall, s.wide, s.kind, s.turn, s.odd, PLAIN)
    for (const g of sown) {
      if (g.grown.value <= 0) continue
      const { all, ring: { value: r } } = g.field
      g.field.near(eye.x, eye.z, far, (k) => { const x = all[k], z = all[k + 2]; take(x, all[k + 1], z, all[k + 3] * g.grown.value * (1 - ease(r.w, 1, Math.hypot(x - r.x, z - r.y) / r.z)), all[k + 6], all[k + 4], all[k + 5], all[k + 7], g.light) })
    }
    list.sort((a, b) => a.d - b.d)
    // the nearest, until there are as many as this chip can draw; a bush counts for a third of a tree. The ring ends where the list does.
    let cost = 0, end = 0; const use = [0, 1, 2, 3, 4].map(() => [0, 0]), WHOLE = 34 * K
    for (; end < Math.min(list.length, MOST); end++) { const t = list[end], w = t.d < WHOLE ? 0 : 1, l = lots[t.kind][w]; cost += t.kind === 4 ? 0.3 : 1; if (cost > most || use[t.kind][w] >= l.at.count) break; use[t.kind][w]++ }
    ring.near.value = end < list.length ? list[end].d : far; ring.from.value.set(eye.x, 0, eye.z)
    for (const two of lots) for (const l of two) l.n = 0
    for (let i = 0; i < end; i++) {
      const t = list[i], l = lots[t.kind][t.d < WHOLE ? 0 : 1], o = l.n++, c = ask.seen(t.x / 16 + 0.5, t.z / 12 + 0.5), y = 0.7 + 0.48 * t.odd, q = (v: number, r: number) => Math.pow(Math.min(1.12, Math.max(0.5, v / r)), 0.42) * y
      l.at.setXYZW(o, t.x, t.y, t.z, t.tall); l.how.setXYZW(o, t.turn, t.wide, t.odd, 0); l.tint.setXYZ(o, q(c[0], 0.072) * 0.96 * t.light.x, q(c[1], 0.086) * 0.97 * t.light.y, q(c[2], 0.044) * 0.84 * t.light.z)
    }
    for (const two of lots) for (const l of two) { for (const g of l.g) g.instanceCount = l.n; for (const m of l.m) m.visible = l.n > 0; if (l.n) for (const a of [l.at, l.how, l.tint]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * a.itemSize); a.needsUpdate = true } }
  }
  /** While it is made ready, everything has to be there once. */
  const show = (on: boolean) => { for (const two of lots) for (const l of two) { for (const g of l.g) g.instanceCount = on ? 1 : l.n; for (const m of l.m) m.visible = on || l.n > 0 } }
  return { out, update, show, pictures: [leaves, leans, bark] as THREE.Texture[], most: level >= 3 ? { rest: 90, moving: 45 } : level === 2 ? { rest: 34, moving: 16 } : { rest: 0, moving: 0 } }
}
export type Crowns = ReturnType<typeof createCrowns>
