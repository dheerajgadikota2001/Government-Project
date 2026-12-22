import * as THREE from 'three'
import type { Stage } from '../core'
import { fbm, mergeGeometries, mesh, rand } from '../kit'
import { normalTex } from '../textures'

// Land for the 3D models: what the real places (place.ts) and the drawn works (works.ts) share, and the drawn country
// itself. A railway of 300 km or a canal through four districts has no one spot to photograph, so its model stands on
// fields, villages and trees that are DRAWN. The note under the model says so. Nothing here shows a real place.

/** A soft, tileable cloud pattern: its shadow drifts over the land so the ground is never a flat photograph. */
let cloudTex: THREE.CanvasTexture | null = null
function clouds() {
  if (cloudTex) return cloudTex
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d')!, img = g.createImageData(N, N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = (x / N) * Math.PI * 2, b = (y / N) * Math.PI * 2
    const v = fbm(Math.cos(a) * 1.1 + Math.cos(b) * 0.4 + 5, Math.sin(a) * 1.1 + Math.sin(b) * 1.2 + 9, 23, 4)
    const i = (y * N + x) * 4
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, Math.max(0, v * 270)); img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  cloudTex = new THREE.CanvasTexture(c)
  cloudTex.wrapS = cloudTex.wrapT = THREE.RepeatWrapping
  return cloudTex
}

/** Ripples for a wide water: many small waves, most of them running with one wind, that tile without a seam. The
 *  kit's own ripple map suits a pond; over kilometres of sea its swirls repeat and show. */
let seaTex: THREE.CanvasTexture | null = null
export function seaNormal() {
  if (seaTex) return seaTex
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d')!, img = g.createImageData(N, N)
  const waves = Array.from({ length: 34 }, (_, i) => {
    const k = 3 + Math.floor(rand(i, 61) * 17), a = 0.9 + (rand(i, 67) - 0.5) * 2.1          // whole waves per tile, around one heading
    const kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a)), len = Math.max(1, Math.hypot(kx, ky))
    return { kx, ky, amp: 0.9 / Math.pow(len, 0.55), ph: rand(i, 71) * Math.PI * 2 }
  })
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0
    for (const w of waves) { const s = Math.cos(((w.kx * x + w.ky * y) / N) * Math.PI * 2 + w.ph) * w.amp * 0.045; dx += s * w.kx; dy += s * w.ky }
    const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4
    img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255; img.data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255; img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255; img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  seaTex = new THREE.CanvasTexture(c)
  seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping
  seaTex.anisotropy = 8
  return seaTex
}

/** Fine grain that keeps the picture crisp close up, and the drifting cloud shadow. Neither adds a thing to the land. */
export function groundShader(mat: THREE.MeshStandardMaterial, grain: THREE.Texture, time: { value: number }) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.grainMap = { value: grain }
    sh.uniforms.cloudMap = { value: clouds() }
    sh.uniforms.uT = time
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform sampler2D grainMap;\nuniform sampler2D cloudMap;\nuniform float uT;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float g1 = texture2D(grainMap, vWPos.xz * 1.9).g;
        float g2 = texture2D(grainMap, vWPos.xz * 0.43).r;
        diffuseColor.rgb *= mix(0.84, 1.14, g1 * 0.6 + g2 * 0.4);
        float cl = texture2D(cloudMap, vWPos.xz * 0.055 + vec2(uT * 0.004, uT * 0.0023)).r;
        diffuseColor.rgb *= mix(1.0, 0.8, smoothstep(0.52, 0.72, cl));`)
  }
}

/** Rows of windows for a block of flats. */
export function facade(floors = 14, bays = 5) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128
  const g = c.getContext('2d')!, fh = 122 / floors, bw = 58 / bays
  g.fillStyle = '#F1EEE8'; g.fillRect(0, 0, 64, 128)
  for (let r = 0; r < floors; r++) for (let k = 0; k < bays; k++) { g.fillStyle = (r + k) % 3 ? '#8E99A3' : '#A9B2BA'; g.fillRect(5 + k * bw, 6 + r * fh, bw * 0.6, fh * 0.53) }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return t
}

/** A small building with a pitched roof, one unit wide, deep and high; walls light, roof darker. */
export function houseGeo() {
  const body = new THREE.BoxGeometry(1, 0.62, 1).toNonIndexed(); body.translate(0, 0.31, 0)
  const s = new THREE.Shape([new THREE.Vector2(-0.56, 0), new THREE.Vector2(0.56, 0), new THREE.Vector2(0, 0.4)])
  const roof = new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false }).toNonIndexed(); roof.translate(0, 0.6, -0.55)
  const paint = (g: THREE.BufferGeometry, r: number, gr: number, b: number) => {
    const n = g.attributes.position.count, a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g
  }
  return mergeGeometries([paint(body, 1, 1, 1), paint(roof, 0.74, 0.62, 0.56)])!
}


export type LandLook = 'green' | 'dry' | 'town'
type XZ = { x: number; z: number }
export type DrawnLand = {
  w: number; d: number; seg: number; look: LandLook; seed: number
  /** The ground's height at a point. */
  height: (x: number, z: number) => number
  /** How far a point is from the work itself: nothing is planted or built close to it. */
  far: (x: number, z: number) => number
  /** The line of the work, and the share of it that is built: only the built share has its earth opened up. */
  route: XZ[]; share: number; strip: number
  /** Lines painted on the ground: field channels taking water from a canal, tracks. */
  lines?: { at: XZ[]; width: number; color: string; edge?: string }[]
}

const FIELDS: Record<LandLook, string[]> = {
  green: ['#5E7C3C', '#6E8D47', '#7B9850', '#52733A', '#8FA55A', '#A5A768', '#B59E70', '#94794F', '#6A8A52', '#4E6B36'],
  dry: ['#AB7B5B', '#BC8E69', '#9B6F51', '#C5A07C', '#918A5B', '#707F48', '#B9A380', '#A56545', '#CDB08B', '#7F8A52'],
  town: ['#B7B0A4', '#C3BCB0', '#ADA79C', '#BEB5A5'],
}

/** The ground's picture: a patchwork of fields with their bunds and furrows, scrub on the hills, tracks, bare earth along the work. */
function paintLand(o: DrawnLand, W: number) {
  const H = Math.round((W * o.d) / o.w), u = W / o.w
  const c = document.createElement('canvas'); c.width = W; c.height = H
  const g = c.getContext('2d')!
  const X = (x: number) => (x + o.w / 2) * u, Y = (z: number) => (z + o.d / 2) * u
  const pal = FIELDS[o.look], shade = (hex: string, k: number) => { const q = new THREE.Color(hex); return `#${q.multiplyScalar(k).getHexString()}` }
  const path = (at: XZ[]) => { g.beginPath(); at.forEach((p, i) => (i ? g.lineTo(X(p.x), Y(p.z)) : g.moveTo(X(p.x), Y(p.z)))) }
  g.lineJoin = g.lineCap = 'round'
  g.fillStyle = o.look === 'town' ? '#A8A296' : o.look === 'dry' ? '#A8805F' : '#8B8155'; g.fillRect(0, 0, W, H)
  // estates: patches of fields, each laid out at its own angle, one over the other, as farmland grows
  const n = o.look === 'town' ? 0 : 46
  for (let e = 0; e < n; e++) {
    g.save()
    g.translate(((e % 9) + rand(e, 3)) / 9 * W, (Math.floor(e / 9) + rand(e, 5)) / 5 * H)
    g.rotate((rand(e, 7) - 0.5) * 1.1)
    const cw = (0.2 + rand(e, 9) * 0.22) * u, ch = (0.11 + rand(e, 11) * 0.12) * u, nx = 5 + Math.floor(rand(e, 13) * 6), ny = 6 + Math.floor(rand(e, 15) * 7)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = e * 997 + j * 31 + i, r = rand(k, 17), x = (i - nx / 2) * cw + (j % 2) * cw * 0.2, y = (j - ny / 2) * ch
      if (r > 0.965) continue
      g.fillStyle = shade(pal[Math.floor(rand(k, 19) * pal.length)], 0.9 + rand(k, 21) * 0.22)
      g.fillRect(x, y, cw, ch)
      if (o.look === 'green' && rand(k, 23) > 0.93) { g.fillStyle = 'rgba(92,120,122,.75)'; g.fillRect(x, y, cw, ch) }      // a flooded field
      g.strokeStyle = r > 0.5 ? 'rgba(255,248,225,.16)' : 'rgba(40,34,20,.17)'; g.lineWidth = 0.8
      g.beginPath(); for (let f = 2.5; f < ch; f += 3.2) { g.moveTo(x, y + f); g.lineTo(x + cw, y + f) } g.stroke()
      g.strokeStyle = o.look === 'dry' ? 'rgba(78,66,36,.62)' : 'rgba(52,66,28,.66)'; g.lineWidth = 1.7; g.strokeRect(x, y, cw, ch)
    }
    g.restore()
  }
  if (o.look === 'town') {
    // streets on a grid that follows the avenue, blocks between them, some of them parks
    g.save(); g.translate(W / 2, H / 2); g.rotate(-0.2)
    const bw = 0.95 * u, bh = 0.68 * u
    for (let j = -8; j <= 8; j++) for (let i = -11; i <= 11; i++) {
      const k = (i + 20) * 41 + j + 20, park = rand(k, 27) > 0.9
      g.fillStyle = park ? '#6F8550' : shade(pal[Math.floor(rand(k, 29) * pal.length)], 0.94 + rand(k, 31) * 0.14); g.fillRect(i * bw, j * bh, bw, bh)
      for (let q = 0; q < 5; q++) { g.fillStyle = park ? 'rgba(48,72,32,.35)' : rand(k + q, 33) > 0.5 ? 'rgba(96,106,70,.5)' : 'rgba(255,250,238,.3)'; g.fillRect((i + 0.08 + rand(k * 5 + q, 35) * 0.7) * bw, (j + 0.1 + rand(k * 5 + q, 37) * 0.66) * bh, bw * 0.16, bh * 0.18) }
    }
    g.strokeStyle = '#77756F'; g.lineWidth = 0.1 * u; g.beginPath()
    for (let i = -11; i <= 11; i++) { g.moveTo(i * bw, -H); g.lineTo(i * bw, H) }
    for (let j = -8; j <= 8; j++) { g.moveTo(-W, j * bh); g.lineTo(W, j * bh) }
    g.stroke(); g.restore()
  } else {
    // scrub and bare rock where the land rises: nobody ploughs a hillside
    const lw = 220, lh = Math.round((lw * o.d) / o.w), low = document.createElement('canvas'); low.width = lw; low.height = lh
    const lg = low.getContext('2d')!, im = lg.createImageData(lw, lh)
    const a = o.look === 'dry' ? [134, 98, 72] : [92, 96, 56], b = o.look === 'dry' ? [98, 92, 56] : [62, 82, 42]
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
      const wx = (x / lw - 0.5) * o.w, wz = (y / lh - 0.5) * o.d, t = Math.min(1, Math.max(0, (o.height(wx, wz) - 0.68) / 0.24)), m = fbm(wx * 2.3 + 4, wz * 2.3, 37), i = (y * lw + x) * 4
      for (let k = 0; k < 3; k++) im.data[i + k] = a[k] + (b[k] - a[k]) * Math.min(1, Math.max(0, m * 2.2 - 0.6))
      im.data[i + 3] = 255 * t
    }
    lg.putImageData(im, 0, 0); g.imageSmoothingEnabled = true; g.drawImage(low, 0, 0, W, H)
    for (let i = 0; i < 5200; i++) {
      const wx = (rand(i, 41) - 0.5) * o.w, wz = (rand(i, 43) - 0.5) * o.d
      if (o.height(wx, wz) < 0.7) continue
      g.fillStyle = rand(i, 45) > 0.35 ? 'rgba(54,68,32,.55)' : 'rgba(190,160,124,.35)'; g.beginPath(); g.arc(X(wx), Y(wz), 1.2 + rand(i, 47) * 2.6, 0, 7); g.fill()
    }
    // cart tracks between the villages
    for (let k = 0; k < 4; k++) {
      const z0 = (rand(k, 51) - 0.5) * o.d, z1 = (rand(k, 53) - 0.5) * o.d
      path(Array.from({ length: 40 }, (_, i) => ({ x: (i / 39 - 0.5) * o.w, z: z0 + (z1 - z0) * (i / 39) + Math.sin(i * 0.32 + k * 2) * 0.28 })))
      g.strokeStyle = 'rgba(120,96,66,.5)'; g.lineWidth = 0.055 * u; g.stroke(); g.strokeStyle = '#CDB694'; g.lineWidth = 0.034 * u; g.stroke()
    }
  }
  for (const l of o.lines ?? []) { path(l.at); if (l.edge) { g.strokeStyle = l.edge; g.lineWidth = l.width * u * 2.1; g.stroke() } g.strokeStyle = l.color; g.lineWidth = l.width * u; g.stroke() }
  // earth opened up along the built share only
  const done = o.route.slice(0, Math.round(o.route.length * o.share))
  if (o.strip && done.length > 1) for (const [w, col] of [[1, 'rgba(176,146,108,.45)'], [0.84, 'rgba(188,158,120,.8)'], [0.6, '#C3A67F']] as const) { path(done); g.strokeStyle = col; g.lineWidth = o.strip * w * u; g.stroke() }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A palm: a thin trunk and a head of drooping leaves. Half of what makes a village here look like home. */
function palmGeo() {
  const paint = (g: THREE.BufferGeometry, r: number, gr: number, b: number) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gr; a[i * 3 + 2] = b } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
  const parts: THREE.BufferGeometry[] = []
  const trunk = new THREE.CylinderGeometry(0.018, 0.03, 1, 5).toNonIndexed(); trunk.translate(0, 0.5, 0); parts.push(paint(trunk, 0.52, 0.45, 0.36))
  for (let i = 0; i < 9; i++) {
    const leaf = new THREE.ConeGeometry(0.065, 0.46, 3).toNonIndexed(); leaf.scale(1, 1, 0.3); leaf.translate(0, 0.23, 0)
    leaf.rotateZ(-(1.25 + (i % 3) * 0.32)); leaf.rotateY((i / 9) * Math.PI * 2); leaf.translate(0, 1, 0); parts.push(paint(leaf, 0.36, 0.5, 0.24))
  }
  return mergeGeometries(parts)!
}

/** Build the drawn country and add it to the model. Returns the frame step that moves the cloud shadow. */
export function drawnLand(stage: Stage, root: THREE.Object3D, o: DrawnLand) {
  const rich = stage.level >= 3, P = stage.palette, time = { value: 0 }
  const nz = Math.round((o.seg * o.d) / o.w)
  const geo = new THREE.PlaneGeometry(o.w, o.d, o.seg, nz); geo.rotateX(-Math.PI / 2)
  const pos = geo.attributes.position as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) pos.setY(i, o.height(pos.getX(i), pos.getZ(i)))
  geo.computeVertexNormals()
  const map = paintLand(o, rich ? 1536 : 1024); map.anisotropy = stage.renderer.capabilities.getMaxAnisotropy()
  const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.96, envMapIntensity: 0.6 })
  groundShader(mat, normalTex('ground'), time)
  root.add(mesh(geo, mat, false, true))
  // the cut sides: topsoil, subsoil, rock
  const ring: [number, number][] = [], N = 90, hw = o.w / 2, hd = o.d / 2
  for (const [a, b, c, d] of [[-hw, hd, hw, hd], [hw, hd, hw, -hd], [hw, -hd, -hw, -hd], [-hw, -hd, -hw, hd]]) for (let i = 0; i < N; i++) ring.push([a + ((c - a) * i) / N, b + ((d - b) * i) / N])
  ring.push(ring[0])
  const v: number[] = [], cl: number[] = [], ix: number[] = [], soils = (P.dark ? ['#7A5C42', '#5C4433', '#463A32', '#352F2C'] : ['#A67F5C', '#8D6B50', '#75614F', '#5C5047']).map((s) => new THREE.Color(s))
  ring.forEach(([x, z], i) => {
    const y = o.height(x, z)
    ;[y, y - 0.1, y * 0.42, 0].forEach((q, k) => { v.push(x, Math.max(0, q), z); const s = soils[k]; const j = 0.94 + fbm(x * 3 + z, k * 5, 7) * 0.14; cl.push(s.r * j, s.g * j, s.b * j) })
    if (i) for (let k = 0; k < 3; k++) { const a = (i - 1) * 4 + k; ix.push(a, a + 1, a + 4, a + 4, a + 1, a + 5) }
  })
  const side = new THREE.BufferGeometry()
  side.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); side.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); side.setIndex(ix); side.computeVertexNormals()
  root.add(mesh(side, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), false, false))

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), col = new THREE.Color()
  const inside = (x: number, z: number, m = 0.2) => Math.abs(x) < hw - m && Math.abs(z) < hd - m
  const trees: { x: number; z: number; r: number; k: number }[] = [], palms: typeof trees = [], homes: { x: number; z: number; s: number; turn: number; k: number }[] = []

  if (o.look === 'town') {
    // blocks of three heights, each with its own rows of windows, taller towards the middle
    const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0)
    const roof = new THREE.MeshStandardMaterial({ color: '#D9D3C7', roughness: 0.95, envMapIntensity: 0.5 }), wall = ['#F3E9D8', '#E9D3BC', '#F6F3EC', '#D8E0E4', '#EBD9C9', '#E3E7DC', '#F0D9A8', '#D9C4B4']
    type Block = { x: number; z: number; w: number; d: number; h: number; k: number }
    const sets: Block[][] = [[], [], []], all: Block[] = []
    for (let i = 0; i < (rich ? 900 : 420); i++) {
      // seats on the painted street grid, so no house stands in a road
      const gi = Math.floor((rand(i, 61) - 0.5) * 15), gj = Math.floor((rand(i, 63) - 0.5) * 13), ox = (gi + 0.14 + rand(i, 65) * 0.72) * 0.95, oz = (gj + 0.16 + rand(i, 67) * 0.68) * 0.68
      const x = ox * Math.cos(0.2) + oz * Math.sin(0.2), z = -ox * Math.sin(0.2) + oz * Math.cos(0.2)
      if (!inside(x, z, 0.24) || o.far(x, z) < 0.78) continue
      const near = Math.max(0, 1 - o.far(x, z) / 3), h = 0.13 + Math.pow(rand(i, 69), 2.4) * (0.35 + near * 0.95)
      if (all.some((b) => Math.abs(b.x - x) < 0.19 && Math.abs(b.z - z) < 0.17)) continue
      const b = { x, z, w: 0.14 + rand(i, 71) * 0.1, d: 0.12 + rand(i, 73) * 0.08, h, k: i }
      all.push(b); sets[h > 0.55 ? 2 : h > 0.28 ? 1 : 0].push(b)
    }
    const drums: { x: number; y: number; z: number }[] = []
    sets.forEach((list, n) => {
      const skin = new THREE.MeshStandardMaterial({ map: facade([3, 6, 12][n], [3, 4, 4][n]), roughness: 0.8, envMapIntensity: 0.6 })
      const im = new THREE.InstancedMesh(box, [skin, skin, roof, roof, skin, skin], list.length)
      list.forEach((b, i) => {
        const y = o.height(b.x, b.z) - 0.02
        e.set(0, 0.2, 0); im.setMatrixAt(i, m4.compose(pv.set(b.x, y, b.z), q.setFromEuler(e), sv.set(b.w, b.h, b.d)))
        im.setColorAt(i, col.set(wall[b.k % wall.length])); if (b.k % 2) drums.push({ x: b.x + b.w * 0.22, y: y + b.h, z: b.z - b.d * 0.2 })
      })
      im.castShadow = im.receiveShadow = true; root.add(im)
    })
    // the black water tank on every other roof
    const drum = new THREE.CylinderGeometry(0.014, 0.014, 0.03, 8); drum.translate(0, 0.015, 0)
    const im = new THREE.InstancedMesh(drum, new THREE.MeshStandardMaterial({ color: '#2B2C30', roughness: 0.6 }), drums.length)
    drums.forEach((d, i) => im.setMatrixAt(i, m4.makeTranslation(d.x, d.y, d.z))); im.castShadow = true; root.add(im)
    for (let i = 0; i < (rich ? 520 : 200); i++) { const x = (rand(i, 75) - 0.5) * o.w, z = (rand(i, 77) - 0.5) * o.d; if (inside(x, z) && o.far(x, z) > 0.62 && !all.some((b) => Math.hypot(b.x - x, b.z - z) < 0.14)) trees.push({ x, z, r: 0.035 + rand(i, 79) * 0.03, k: i }) }
  } else {
    // three villages, away from the work and on flat ground, each inside its own ring of trees
    const seats: XZ[] = []
    for (let i = 0; i < 400 && seats.length < 3; i++) { const x = (rand(i, 81 + o.seed) - 0.5) * (o.w - 2.2), z = (rand(i, 83 + o.seed) - 0.5) * (o.d - 1.8); if (o.far(x, z) > 1.35 && o.height(x, z) < 0.66 && seats.every((s) => Math.hypot(s.x - x, s.z - z) > 3)) seats.push({ x, z }) }
    seats.forEach((s, n) => {
      for (let i = 0; i < 60; i++) {
        const a = rand(i, 91 + n) * Math.PI * 2, r = Math.sqrt(rand(i, 93 + n)) * 0.72, x = s.x + Math.cos(a) * r * 1.3, z = s.z + Math.sin(a) * r * 0.8
        if (inside(x, z) && o.far(x, z) > 0.8 && homes.every((h) => Math.hypot(h.x - x, h.z - z) > 0.115)) homes.push({ x, z, s: 0.075 + rand(i, 95) * 0.035, turn: 0.2 + n * 0.5 + (i % 2) * Math.PI / 2, k: i })
      }
      for (let i = 0; i < 46; i++) { const a = rand(i, 97 + n) * Math.PI * 2, r = 0.35 + rand(i, 99 + n) * 0.8, x = s.x + Math.cos(a) * r * 1.3, z = s.z + Math.sin(a) * r * 0.85; if (inside(x, z) && o.far(x, z) > 0.75 && homes.every((h) => Math.hypot(h.x - x, h.z - z) > 0.075)) (i % 3 && o.look === 'green' ? palms : trees).push({ x, z, r: 0.045 + rand(i, 101) * 0.035, k: i }) }
    })
    for (let i = 0; i < (rich ? 1500 : 600); i++) {
      const x = (rand(i, 103) - 0.5) * o.w, z = (rand(i, 105) - 0.5) * o.d, y = o.height(x, z)
      if (!inside(x, z, 0.1) || o.far(x, z) < 0.72) continue
      if (fbm(x * 0.9 + 7, z * 0.9, 41) < (y > 0.68 ? 0.4 : 0.56)) continue
      ;(y < 0.6 && o.look === 'green' && rand(i, 107) > 0.72 ? palms : trees).push({ x, z, r: (y > 0.68 ? 0.03 : 0.042) + rand(i, 109) * 0.03, k: i })
    }
  }
  if (trees.length) {
    const lobe = (r: number, x: number, y: number, z: number) => { const g = new THREE.IcosahedronGeometry(r, 0).toNonIndexed(); g.scale(1, 0.92, 1); g.translate(x, y, z); return g }
    const crown = rich ? mergeGeometries([lobe(1, 0, 1.25, 0), lobe(0.7, 0.62, 1, 0.3), lobe(0.62, -0.5, 0.95, -0.4)])! : lobe(1, 0, 1.2, 0)
    crown.computeVertexNormals()
    const greens = o.look === 'dry' ? ['#66733A', '#7A8046', '#556734', '#8A8A52'] : ['#47682F', '#5A7B3A', '#3C5A2B', '#6D8A44']
    const im = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true, envMapIntensity: 0.5 }), trees.length)
    trees.forEach((t, i) => { e.set(0, t.k * 1.7, 0); im.setMatrixAt(i, m4.compose(pv.set(t.x, o.height(t.x, t.z) - t.r * 0.1, t.z), q.setFromEuler(e), sv.set(t.r, t.r * (0.95 + rand(t.k, 3) * 0.45), t.r))); im.setColorAt(i, col.set(greens[t.k % 4]).multiplyScalar(0.92 + rand(t.k, 5) * 0.24)) })
    im.castShadow = im.receiveShadow = true; root.add(im)
  }
  if (palms.length) {
    const im = new THREE.InstancedMesh(palmGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.5 }), palms.length)
    palms.forEach((t, i) => { const h = 0.17 + rand(t.k, 7) * 0.09; e.set((rand(t.k, 9) - 0.5) * 0.2, t.k * 2.3, (rand(t.k, 11) - 0.5) * 0.2); im.setMatrixAt(i, m4.compose(pv.set(t.x, o.height(t.x, t.z) - 0.01, t.z), q.setFromEuler(e), sv.setScalar(h))) })
    im.castShadow = true; root.add(im)
  }
  if (homes.length) {
    const paints = ['#F5EEE0', '#EAD9BC', '#DCE6EA', '#F0CDB2', '#F7F4EE', '#D9E3CF']
    const im = new THREE.InstancedMesh(houseGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, envMapIntensity: 0.5 }), homes.length)
    homes.forEach((h, i) => { e.set(0, h.turn, 0); im.setMatrixAt(i, m4.compose(pv.set(h.x, o.height(h.x, h.z) - 0.012, h.z), q.setFromEuler(e), sv.set(h.s * 1.25, h.s, h.s))); im.setColorAt(i, col.set(paints[h.k % paints.length])) })
    im.castShadow = im.receiveShadow = true; root.add(im)
  }
  return (t: number) => { time.value = t }
}
