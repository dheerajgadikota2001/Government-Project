import * as THREE from 'three'
import type { Stage } from '../core'
import type { Pack } from '../pack'
import { mergeGeometries, mesh, rand } from '../kit'
import { homesLook, type Shared } from './place-looks'
import { ballastLook, bankLook, concreteLook, deckLook, glassLook, pavedLook, plateLook, platformLook, runwayLook, sheetLook, stoneLook, trackLook } from './work-looks'

// What was built, standing on the ground that place.ts lays.
//
// Every work is traced from the newest satellite picture in the picture's own dots (places/structures.ts). Its place,
// length and direction are the picture's. A picture from above cannot give how high a thing stands or what its side
// looks like, so those are drawn the way such works are usually made, and the note under the model says so.

export type Px = [number, number]
export type Six = [x: number, y: number, w: number, d: number, h: number, turn: number]
export type Structure =
  /** A long bank: `crest` metres wide on top, its top at `top` metres above the sea. `slope`: metres out for each metre down.
   *  `fall`: over how many metres it comes down to the ground at its two ends, where it does not run into a hill. */
  | { kind: 'bank'; at: Px[]; crest: number; top: number; slope: number; look: 'rock' | 'earth'; road?: boolean; smooth?: boolean; berm?: boolean; head?: boolean; fall?: [number, number] }
  /** A concrete dam wall. The lake is on the left hand of someone walking along `at`, or on the right with `lake: 'right'`. */
  | { kind: 'wall'; at: Px[]; crest: number; top: number; slope: number; lake?: 'left' | 'right'; block?: number }
  | { kind: 'slab'; at: Px[]; top: number }
  /** A gated spillway or barrage from `a` to `b`. */
  | { kind: 'gates'; a: Px; b: Px; n: number; top: number; depth: number; low?: boolean }
  /** A road bridge; the deck climbs from the ground over `ramp` metres at each end that has one. */
  | { kind: 'bridge'; at: Px[]; width: number; top: number; step: number; ramp?: [number, number]; twin?: boolean }
  /** Buildings the map does not have. `tower` and `plain`: walls with windows, tall and low. `shed`: ribbed sheet metal. */
  | { kind: 'blocks'; look: 'tower' | 'shed' | 'plain'; items: Six[] }
  /** A glass hall under one broad roof; `arms` are the covered bridges to aircraft. */
  | { kind: 'hall'; at: Px[]; h: number; arms?: [Px, Px][] }
  /** An airport's control tower. */
  | { kind: 'tower'; at: Px; h: number }
  | { kind: 'runway'; a: Px; b: Px; width: number; ends?: Px[]; aims?: Px[]; back?: boolean }
  /** A canal between two low banks of earth, dry as the picture shows it. `bed`: how wide its floor is. */
  | { kind: 'canal'; at: Px[]; bed: number }
  /** A road laid out in bare earth, not yet tarred, that no map has yet. */
  | { kind: 'road'; at: Px[]; width: number }
  /** A railway on its bank, `rise` metres over the land. In a station other tracks lie beside it from `from` to `to` metres
   *  along the line, each `off` metres to its right (left when below nought), and platforms stand between or outside them. */
  | { kind: 'rail'; at: Px[]; rise: number; yard?: { from: number; to: number; off: number[] }; platforms?: [from: number, to: number, off: number, width: number][] }
  | { kind: 'tanks'; items: [x: number, y: number, r: number, h: number][] }
  | { kind: 'boats'; items: [x: number, y: number, len: number, turn: number][] }

export type Site = {
  stage: Stage; root: THREE.Group; look: Shared
  /** Model units in a metre along the ground, in height as stretched, and in height for things too small to stretch. */
  K: number; V: number; T: number
  X: (px: number) => number; Z: (py: number) => number; Y: (metres: number) => number
  /** The land's height in metres at a picture dot. */
  ground: (px: number, py: number) => number
  wetAt: (u: number, v: number) => number
  px: (x: number) => number; py: (z: number) => number
  /** Picture dots in a metre. */
  D: number
  frames: ((t: number) => void)[]
  /** Things too fine to see from the air: drawn only for a reader who is near the ground. */
  low: THREE.Object3D[]
  /** The stones of sea walls, a few hundred to a heap. `forms`: the same stones with all their faces, with fewer, and with fewest;
   *  one of them is shown, by how many dots a stone of `wide` takes up from where the reader is. */
  heaps: { forms: THREE.InstancedMesh[]; at: THREE.Vector3; r: number; wide: number }[]
}

/** A traced line walked in even steps: its points, the metres walked, and the right hand side at each, all in picture dots. */
function walk(at: Px[], D: number, step = 20) {
  const c = new THREE.CatmullRomCurve3(at.map(([x, y]) => new THREE.Vector3(x, 0, y)), false, 'centripetal'), n = Math.max(8, Math.round(c.getLength() / (step * D))), v = c.getSpacedPoints(n)
  const p = v.map((q) => [q.x, q.z] as Px), far = [0]; for (let i = 1; i < p.length; i++) far.push(far[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]) / D)
  const side = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l] as Px })
  return { p, far, side }
}
const lastAt = (far: number[], m: number) => { let i = far.length - 1; while (i > 0 && far[i] > m) i--; return i }
/** The stretch of a line between two distances, moved `off` metres to its right. */
const beside = (at: Px[], D: number, from: number, to: number, off: number): Px[] => { const w = walk(at, D); return w.p.flatMap((q, i) => (w.far[i] >= from - 12 && w.far[i] <= to + 12 ? [[q[0] + w.side[i][0] * off * D, q[1] + w.side[i][1] * off * D] as Px] : [])) }
/** The height of a railway's bed at each step: over the land by `rise`, and eased out over some 300 metres, as a train needs it. */
function railBed(at: Px[], rise: number, D: number, ground: (x: number, y: number) => number) {
  const w = walk(at, D), g = w.p.map((q) => ground(q[0], q[1])), wide = 8
  return { ...w, top: g.map((_, i) => { let sum = 0, n = 0; for (let k = Math.max(0, i - wide); k <= Math.min(g.length - 1, i + wide); k++) { const f = 1 + wide - Math.abs(k - i); sum += g[k] * f; n += f } return Math.max(sum / n, g[i] - rise * 0.5) + rise }) }
}

/** Where nothing else may stand: within `near` metres of a line. */
export const keepClear = (list: Structure[], D: number) => list.flatMap((s): { at: Px[]; near: number }[] =>
  s.kind === 'bank' || s.kind === 'wall' ? [{ at: s.at, near: s.crest / 2 + (s.kind === 'bank' ? 42 : 30) }]
    : s.kind === 'bridge' ? [{ at: s.at, near: s.width / 2 + 8 }]
      : s.kind === 'runway' ? [{ at: [s.a, s.b], near: s.width / 2 + 4 }]
        : s.kind === 'rail' ? [{ at: s.at, near: 15 }, ...(s.platforms ?? []).map(([from, to, off, wide]) => ({ at: beside(s.at, D, from, to, off), near: wide / 2 + 4 }))]
          : s.kind === 'road' ? [{ at: s.at, near: s.width / 2 + 2 }] : s.kind === 'canal' ? [{ at: s.at, near: s.bed / 2 + 20 }] : s.kind === 'gates' ? [{ at: [s.a, s.b], near: s.depth / 2 + 24 }] : [])
/** What a reader on foot walks over: the top line of each bank and wall, and how its sides fall away. Model units. */
export type Solid = { at: number[]; half: number; top: number; run: number; shelf?: [from: number, wide: number]; flat?: boolean }
export const solidsOf = (list: Structure[], f: { X: (x: number) => number; Z: (y: number) => number; Y: (m: number) => number; K: number; ground: (x: number, y: number) => number; D: number }): Solid[] => list.flatMap((s) => {
  // how far down a wide bank goes, so its shelf half way is found
  const drop = (at: Px[], top: number, off: number) => { let sum = 0, n = 0; for (let i = 0; i + 1 < at.length; i++) { const [ax, ay] = at[i], [bx, by] = at[i + 1], l = Math.hypot(bx - ax, by - ay) || 1; for (const o of [-1, 1]) { sum += f.ground((ax + bx) / 2 + (o * off * f.D * (by - ay)) / l, (ay + by) / 2 - (o * off * f.D * (bx - ax)) / l); n++ } } return Math.max(2, top - sum / n) }
  const line = (at: Px[]) => at.flatMap(([x, y]) => [f.X(x), f.Z(y)])
  return s.kind === 'bank' ? [{ at: line(s.at), half: (s.crest / 2) * f.K, top: f.Y(s.top), run: s.slope, ...(s.berm ? { shelf: [drop(s.at, s.top, s.crest / 2 + 90) * s.slope * 0.5 * f.K, 9 * f.K] as [number, number] } : {}) }]
    : s.kind === 'slab' ? [{ at: line(s.at), half: 0, top: f.Y(s.top), run: 1, flat: true }] : s.kind === 'wall' ? [{ at: line(s.at), half: (s.crest / 2) * f.K, top: f.Y(s.top), run: s.slope }]
    : s.kind === 'gates' ? [{ at: line([s.a, s.b]), half: (s.depth / 2) * f.K, top: f.Y(s.top), run: 0.02 }]
    : s.kind === 'rail' ? (() => {
      // the bank bends with the land, so it is walked over in short level pieces; platforms are flat tops
      const b = railBed(s.at, s.rise, f.D, f.ground), out: Solid[] = []
      for (let i = 0; i + 3 < b.p.length; i += 3) out.push({ at: line(b.p.slice(i, i + 4)), half: 3.4 * f.K, top: f.Y((b.top[i] + b.top[i + 3]) / 2 + 0.4), run: 2 })
      for (const [from, to, off, wide] of s.platforms ?? []) { const mid = b.top[Math.max(0, b.far.findIndex((m) => m >= (from + to) / 2))], a = beside(s.at, f.D, from, to, off - wide / 2), c = beside(s.at, f.D, from, to, off + wide / 2); out.push({ at: line([...a, ...c.reverse()]), half: 0, top: f.Y(mid + PLATFORM), run: 1, flat: true }) }
      return out
    })() : []
})
/** How high a platform's paving stands over the railway's bed, in metres: the ballast, the rail, and the step up to a train. */
const PLATFORM = 1.4
/** Halls we draw ourselves: the map's own outline of the same building is left out. */
export const hallsOf = (list: Structure[]) => list.flatMap((s) => (s.kind === 'hall' ? [s.at] : []))
export const inside = (at: Px[], x: number, y: number) => {
  let odd = false
  for (let i = 0, j = at.length - 1; i < at.length; j = i++) if (at[i][1] > y !== at[j][1] > y && x < ((at[j][0] - at[i][0]) * (y - at[i][1])) / (at[j][1] - at[i][1]) + at[i][0]) odd = !odd
  return odd
}

// ---------------------------------------------------------------- lines, and surfaces swept along them

type Run = { p: THREE.Vector3[]; s: number[]; n: THREE.Vector3[] }
/** One point of a cross-section: metres to the right of the line, and height in model units. */
type Edge = [out: number, y: number]

function layer(site: Site) {
  const { X, Z, K } = site
  /** Even steps of about `step` metres along a traced line, with the metres walked and the right hand side at each. */
  const lay = (at: Px[], step: number, smooth?: boolean): Run => {
    const v = at.map(([a, b]) => new THREE.Vector3(X(a), 0, Z(b)))
    let p: THREE.Vector3[]
    if (smooth && v.length > 2) { const c = new THREE.CatmullRomCurve3(v, false, 'centripetal'); p = c.getSpacedPoints(Math.max(8, Math.round(c.getLength() / (step * K)))) }
    else { p = []; for (let i = 0; i < v.length - 1; i++) { const n = Math.max(1, Math.round(v[i].distanceTo(v[i + 1]) / (step * K))); for (let k = 0; k < n; k++) p.push(v[i].clone().lerp(v[i + 1], k / n)) } p.push(v[v.length - 1]) }
    const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + p[i].distanceTo(p[i - 1]) / K)
    const n = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = new THREE.Vector3().subVectors(b, a).normalize(); return new THREE.Vector3(-d.z, 0, d.x) })
    return { p, s, n }
  }
  /** A cross-section carried along a line, left edge first. Each face keeps its own flat light; `uv` is in metres. */
  const sweep = (r: Run, section: (i: number) => Edge[], up = site.V, ends = true) => {
    const all = r.p.map((_, i) => section(i)), faces = all[0].length - 1, vs: number[] = [], uv: number[] = [], ix: number[] = []
    for (let f = 0; f < faces; f++) {
      const o = vs.length / 3
      r.p.forEach((c, i) => {
        const [a, ya] = all[i][f], [b, yb] = all[i][f + 1], n = r.n[i], long = Math.hypot(b - a, (yb - ya) / up)
        vs.push(c.x + n.x * a * K, ya, c.z + n.z * a * K, c.x + n.x * b * K, yb, c.z + n.z * b * K)
        // on a wall `v` is measured from its foot up, so the lifts of concrete lie level
        const flat = Math.abs(yb - ya) / up < 0.95 * Math.abs(b - a), up0 = (y: number) => (y - Math.min(ya, yb)) / up
        uv.push(r.s[i], flat ? 0 : up0(ya), r.s[i], flat ? long : up0(yb))
        if (i) { const k = o + (i - 1) * 2; ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2) }
      })
    }
    if (ends) for (const i of [0, r.p.length - 1]) {
      const q = all[i], o = vs.length / 3, n = r.n[i], c = r.p[i]
      for (const [a, y] of q) { vs.push(c.x + n.x * a * K, y, c.z + n.z * a * K); uv.push(a + 500, (y - q[0][1]) / up) }
      // turned outwards at both ends: a wall that faces inwards is lit all the same, but looks for its shadow inside the hall
      for (let k = 1; k < q.length - 1; k++) { if (i) ix.push(o, o + k, o + k + 1); else ix.push(o, o + k + 1, o + k) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
    return g
  }
  /** The outline of a traced shape in model units, always the same way round. */
  const outline = (at: Px[]) => { const v = at.map(([a, b]) => new THREE.Vector2(X(a), Z(b))); if (THREE.ShapeUtils.area(v) < 0) v.reverse(); return v }
  return { lay, sweep, outline }
}

/** Boxes, with `uv` in metres on every face so a surface keeps its true grain. Sizes are model units. */
function boxM(w: number, h: number, d: number, K: number, T: number) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute
  for (let i = 0; i < uv.count; i++) { const sx = Math.abs(n.getX(i)) > 0.5, sy = Math.abs(n.getY(i)) > 0.5; uv.setXY(i, uv.getX(i) * ((sx ? d : w) / K), uv.getY(i) * (sy ? d / K : h / T)) }
  return g
}

/** A block of blasted rock about a metre in radius: flat broken faces, no two edges alike. `uv` is in metres on each face.
 *  Eighty faces, twenty, or eight for a stone too far off to count them. */
function rock(faces: 80 | 20 | 8) {
  const g = faces === 8 ? new THREE.OctahedronGeometry(1.12, 0) : new THREE.IcosahedronGeometry(1, faces === 80 ? 1 : 0), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  const odd = (k: number) => { const s = Math.sin(k) * 43758.5453; return s - Math.floor(s) }
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const k = Math.round(v.x * 50) * 7.13 + Math.round(v.y * 50) * 3.71 + Math.round(v.z * 50) * 11.9
    // squared off first, as rock breaks, then every corner knocked in or out
    v.set(Math.sign(v.x) * Math.abs(v.x) ** 0.72, Math.sign(v.y) * Math.abs(v.y) ** 0.78 * 0.84, Math.sign(v.z) * Math.abs(v.z) ** 0.72).multiplyScalar(0.74 + 0.30 * odd(k)); p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  const uv = g.attributes.uv as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute, a = new THREE.Vector3(), b = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) { const N = v.fromBufferAttribute(n, i); a.set(0, 1, 0).cross(N); if (a.length() < 0.1) a.set(1, 0, 0); a.normalize(); b.crossVectors(N, a); const q = new THREE.Vector3().fromBufferAttribute(p, i); uv.setXY(i, q.dot(a) * 2.1 + Math.floor(i / 3) * 1.7, q.dot(b) * 2.1) }
  return g
}

export function buildWorks(site: Site, list: Structure[]) {
  const { stage, root, look, K, V, T, X, Z, Y, ground, px, py, D, frames } = site
  const rich = stage.detail >= 3, mid = stage.detail >= 2, { lay, sweep, outline } = layer(site)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color()
  const none = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1)
  // each surface is made once, when the first work needs it
  const made = new Map<string, THREE.Material>()
  const skin = <M extends THREE.Material>(key: string, make: () => M) => { if (!made.has(key)) made.set(key, make()); return made.get(key) as M }
  const concrete = () => skin('concrete', () => concreteLook(look))
  const smoothC = () => skin('smooth', () => concreteLook(look, { block: 40, lift: 60, tint: '#D6D1C6' }))
  const white = () => skin('white', () => new THREE.MeshStandardMaterial({ color: '#EDEBE5', roughness: 0.7, envMapIntensity: 0.6 }))
  const dark = () => skin('dark', () => new THREE.MeshStandardMaterial({ color: '#3B3C40', roughness: 0.85, envMapIntensity: 0.5 }))
  const at0 = (c: THREE.Vector3) => ground(px(c.x), py(c.z))
  const add = (g: THREE.BufferGeometry, m: THREE.Material, casts = true) => { const x = mesh(g, m, casts, true); root.add(x); return x }
  const copies = (g: THREE.BufferGeometry, m: THREE.Material, n: number, put: (i: number) => THREE.Matrix4, into: THREE.Object3D = root) => {
    const im = new THREE.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) im.setMatrixAt(i, put(i))
    im.castShadow = im.receiveShadow = true; into.add(im); return im
  }
  const boulders: { x: number; y: number; z: number; r: number; k: number }[] = []

  for (const s of list) {
    if (s.kind === 'bank') {
      const r = lay(s.at, mid ? 12 : 24, s.smooth), top = Y(s.top), half = s.crest / 2
      // the slopes run out in true metres; each side comes down to the ground on its own side, and what the survey saw of
      // an older, half built bank is smoothed away so the foot runs true
      const mat = skin(s.look, () => bankLook(look, s.look)), ledge = s.berm ? 9 : 0
      const feet = [-1, 1].map((side) => {
        const f = r.p.map((c, i) => { let out = half + 20; for (let k = 0; k < 2; k++) { const g = ground(px(c.x + r.n[i].x * side * out * K), py(c.z + r.n[i].z * side * out * K)); out = half + ledge + Math.max(2, s.top - g) * s.slope } return ground(px(c.x + r.n[i].x * side * out * K), py(c.z + r.n[i].z * side * out * K)) })
        const wide = Math.max(2, Math.round(70 / (r.s[1] || 12)))
        return f.map((_, i) => { let sum = 0, n = 0, least = Infinity; for (let k = Math.max(0, i - wide); k <= Math.min(f.length - 1, i + wide); k++) { sum += f[k]; n++; if (Math.abs(k - i) < 2) least = Math.min(least, f[k]) } return Math.min(s.top - 1.5, Math.min(sum / n, least + 0.5)) - 0.8 })
      })
      const lo = feet.map((f) => f.map((m) => Y(m))), rise = feet.map((f) => f.map((m) => s.top - m))
      const long = r.s[r.s.length - 1], [f0a, f1a] = s.fall ?? [0, 0]
      const stands = (i: number) => { const a = f0a ? Math.min(1, r.s[i] / f0a) : 1, b = f1a ? Math.min(1, (long - r.s[i]) / f1a) : 1, k = Math.min(a, b); return k * k * (3 - 2 * k) }
      add(sweep(r, (i) => {
        const up = stands(i), topM = s.top - Math.max(rise[0][i], rise[1][i]) * (1 - up), top = Y(topM)
        const [wl, wr] = [(rise[0][i] - (s.top - topM)) * s.slope, (rise[1][i] - (s.top - topM)) * s.slope], [fl, fr] = [lo[0][i], lo[1][i]], ml = (top + fl) / 2, mr = (top + fr) / 2, ledge = (s.berm ? 9 : 0) * up
        return s.berm
          ? [[-(half + wl + ledge), fl], [-(half + wl * 0.5 + ledge), ml], [-(half + wl * 0.5), ml], [-half, top], [half, top], [half + wr * 0.5, mr], [half + wr * 0.5 + ledge, mr], [half + wr + ledge, fr]]
          : [[-(half + wl), fl], [-half, top], [half, top], [half + wr, fr]]
      }), mat)
      if (s.road) { const h = Math.min(3.6, half * 0.62); add(sweep(r, () => [[-h, top + 0.0012], [h, top + 0.0012]], V, false), skin(`track${h}`, () => trackLook(look, h)), false) }
      if (s.look === 'rock') {
        const per = rich ? 1 / 12 : mid ? 1 / 34 : 1 / 110                     // stones to a square metre of slope: each a metre and a half to three across, as sea walls are built
        for (let i = 1; i < r.p.length; i++) for (const side of [1, -1]) {
          const f0 = lo[side > 0 ? 1 : 0][i], w = rise[side > 0 ? 1 : 0][i] * s.slope, n = Math.round((r.s[i] - r.s[i - 1]) * w * per)
          for (let k = 0; k < n; k++) {
            const f = rand(i * 9 + k, side + 4), a = rand(i * 5 + k, side + 8), out = side * (half + w * f), c = r.p[i], b = r.p[i - 1]
            boulders.push({ x: c.x + (b.x - c.x) * a + r.n[i].x * out * K, y: top - (top - f0) * f, z: c.z + (b.z - c.z) * a + r.n[i].z * out * K, r: (0.75 + rand(i * 3 + k, 6) * 0.85) * K, k: rand(i * 7 + k, 12) })
          }
        }
      }
      if (s.head) {
        const l = r.p.length - 1, c = r.p[l], deep = Math.max(rise[0][l], rise[1][l]), h = deep * V, r0 = half * 1.9 * K, r1 = r0 + deep * s.slope * K
        const cone = new THREE.CylinderGeometry(r0, r1, h, 40, 1), uv = cone.attributes.uv as THREE.BufferAttribute
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 2 * Math.PI * r1) / K, (uv.getY(i) * h) / V)
        add(cone, skin('rock', () => bankLook(look, 'rock'))).position.set(c.x, top - h / 2, c.z)
        for (let k = 0; k < (rich ? 520 : 130); k++) { const a = rand(k, 41) * Math.PI * 2, f = rand(k, 43), rr = r0 + (r1 - r0) * f; boulders.push({ x: c.x + Math.cos(a) * rr, y: top - h * f, z: c.z + Math.sin(a) * rr, r: (0.8 + rand(k, 45) * 0.95) * K, k: rand(k, 47) }) }
        const light = add(new THREE.CylinderGeometry(1.4 * K, 2.2 * K, 16 * T, 12), white()); light.position.set(c.x, top + 8 * T, c.z)
        const lamp = add(new THREE.CylinderGeometry(1.7 * K, 1.7 * K, 3 * T, 12), skin('red', () => new THREE.MeshStandardMaterial({ color: '#B4452F', roughness: 0.6 }))); lamp.position.set(c.x, top + 17.5 * T, c.z)
      }
    } else if (s.kind === 'wall') {
      // a gravity dam: upright towards the lake, leaning on its own weight on the other side, a road between two parapets
      const r = lay(s.at, 9), top = Y(s.top), half = s.crest / 2, side = s.lake === 'right' ? -1 : 1
      const foot = r.p.map((c, i) => Math.min(top - 0.01, Math.min(Y(at0(c)), Y(ground(px(c.x + r.n[i].x * side * 60 * K), py(c.z + r.n[i].z * side * 60 * K)))) - 0.02))
      const neck = 5 * V
      add(sweep(r, (i) => {
        const h = (top - foot[i]) / V, out = half + Math.max(0, h - 5) * s.slope
        const e: Edge[] = [[-half, foot[i]], [-half, top], [half, top], [half, top - Math.min(neck, top - foot[i])], [out, foot[i]]]
        return side > 0 ? e : e.map(([o, y]) => [-o, y] as Edge).reverse()
      }), concrete())
      const wall = 1.1 * T, ledge = half + 1.1
      for (const o of [-1, 1]) add(sweep(r, () => [[o * ledge - 0.3, top - 0.9 * T], [o * ledge - 0.3, top + wall], [o * ledge + 0.3, top + wall], [o * ledge + 0.3, top - 0.9 * T]], T), smoothC())
      add(sweep(r, () => [[-ledge, top - 0.9 * T], [-ledge, top + 0.0008], [ledge, top + 0.0008], [ledge, top - 0.9 * T]], T), smoothC())
      add(sweep(r, () => [[-(half - 1.2), top + 0.0016], [half - 1.2, top + 0.0016]], T, false), skin(`deck${half}`, () => deckLook(look, half - 1.2, 2, 1e6)), false)
    } else if (s.kind === 'slab') {
      const o = outline(s.at), lo = Math.min(...s.at.map(([a, b]) => Y(ground(a, b)))) - 0.02, top = Y(s.top), n = o.length
      const vs: number[] = [], uv: number[] = [], ix: number[] = [], ang = Math.atan2(o[1].y - o[0].y, o[1].x - o[0].x), c = Math.cos(ang), sn = Math.sin(ang)
      for (const p of o) { vs.push(p.x, top, p.y); uv.push((p.x * c + p.y * sn) / K, (-p.x * sn + p.y * c) / K) }
      for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(o, [])) ix.push(a, d, b)
      let far = 0
      for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n], l = a.distanceTo(b) / K, k = vs.length / 3; vs.push(a.x, lo, a.y, b.x, lo, b.y, a.x, top, a.y, b.x, top, b.y); uv.push(far, 0, far + l, 0, far, (top - lo) / T, far + l, (top - lo) / T); ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); far += l }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); const flat = g.toNonIndexed(); flat.computeVertexNormals()
      add(flat, concrete())
      // rubber fenders and mooring posts along the two long sides, where ships lie
      const post: THREE.Vector3[] = [], step = 14 * K
      for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n], l = a.distanceTo(b); if (l < 120 * K) continue; const k = Math.floor(l / step); for (let j = 0; j <= k; j++) post.push(new THREE.Vector3(a.x + ((b.x - a.x) * j) / k, 0, a.y + ((b.y - a.y) * j) / k)) }
      if (post.length) {
        copies(new THREE.BoxGeometry(2.2 * K, 3.6 * T, 2.2 * K), dark(), post.length, (i) => m4.makeTranslation(post[i].x, top - 2 * T, post[i].z))
        copies(new THREE.CylinderGeometry(0.5 * K, 0.65 * K, 1.3 * T, 8), dark(), post.length, (i) => m4.makeTranslation(post[i].x, top + 0.6 * T, post[i].z))
      }
    } else if (s.kind === 'gates') {
      const a = new THREE.Vector3(X(s.a[0]), 0, Z(s.a[1])), b = new THREE.Vector3(X(s.b[0]), 0, Z(s.b[1]))
      const L = a.distanceTo(b), bay = L / s.n, turn = -Math.atan2(b.z - a.z, b.x - a.x), dep = s.depth * K
      const g = new THREE.Group(); g.position.copy(a).lerp(b, 0.5); g.rotation.y = turn; root.add(g)
      const cs = Math.cos(turn), sn = Math.sin(turn), under = (x: number, z: number) => Y(ground(px(g.position.x + x * cs + z * sn), py(g.position.z - x * sn + z * cs)))
      let lo = Infinity; for (let i = 0; i <= 24; i++) lo = Math.min(lo, under(-L / 2 + (L * i) / 24, dep), under(-L / 2 + (L * i) / 24, -dep))
      const top = Y(s.top), base = Math.min(lo, top - 6 * T) - 0.012, h = top - base, pw = bay * 0.2
      // piers: long, round nosed towards the river, square at the back
      const nose = new THREE.Shape(); nose.moveTo(-pw / 2, dep * 0.5); nose.lineTo(-pw / 2, -dep * 0.42); nose.absarc(0, -dep * 0.42, pw / 2, Math.PI, 0, false); nose.lineTo(pw / 2, dep * 0.5)
      const pier = new THREE.ExtrudeGeometry(nose, { depth: h, bevelEnabled: false, curveSegments: 6 }); pier.rotateX(Math.PI / 2); pier.translate(0, h, 0)      // turned, never mirrored: a mirrored shape faces inwards
      { const uv = pier.attributes.uv as THREE.BufferAttribute, p = pier.attributes.position as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) / K, p.getY(i) / V); const ix = pier.index; if (ix) ix.needsUpdate = true; pier.computeVertexNormals() }
      copies(pier, smoothC(), s.n + 1, (i) => m4.makeTranslation(-L / 2 + i * bay, base, 0), g)
      // the weir under the gates: a rounded crest falling to the river bed
      const run: Run = { p: [new THREE.Vector3(-L / 2, 0, 0), new THREE.Vector3(L / 2, 0, 0)], s: [0, L / K], n: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] }
      const sill = base + h * (s.low ? 0.22 : 0.44), half = s.depth / 2, curve: Edge[] = [[-half * 0.7, base], [-half * 0.7, sill * 0.985 + base * 0.015]]
      for (let i = 0; i <= 10; i++) { const f = i / 10; curve.push([-half * 0.6 + half * 1.9 * f, sill - (sill - base) * 0.96 * f ** 1.7]) }
      curve.push([half * 1.7, base + (sill - base) * 0.02], [half * 1.7, base - 0.01])
      g.add(mesh(sweep(run, () => curve, V), concrete(), true, true))
      // the gates themselves: a radial gate, or a flat leaf on a low barrage
      const steel = skin('steel', () => plateLook(look, '#A2A6A5', [3, 2.2], 0.06)), gw = bay * 0.8, gh = (top - sill) * (s.low ? 0.72 : 0.7)
      if (s.low) copies(boxM(gw, gh, 0.9 * K, K, V), steel, s.n, (i) => m4.makeTranslation(-L / 2 + (i + 0.5) * bay, sill + gh / 2, -dep * 0.1), g)
      else {
        // It stands on the crest, bulging towards the lake, and turns about a pin in each pier: every part of the skin is as
        // far from that pin as its arms are long. Seen from below the dam: arms in pairs, two girders, and the rams that lift it.
        const foot2 = sill - 0.6 * T, tall = gh + 0.6 * T, rad = tall * 1.15, lean = Math.asin(tall / 2 / rad), mid = foot2 + tall / 2, pin = -dep * 0.2 + rad * Math.cos(lean)
        const back = (f: number) => pin - Math.sqrt(rad * rad - (f * tall) ** 2), bayAt = (i: number) => -L / 2 + (i + 0.5) * bay
        const skinG = new THREE.CylinderGeometry(rad, rad, gw, 14, 1, true, Math.PI - lean, 2 * lean); skinG.rotateZ(Math.PI / 2); skinG.translate(0, mid, pin)
        { const uv = skinG.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * gw) / K, (uv.getX(i) * tall) / V) }
        copies(skinG, steel, s.n, (i) => m4.makeTranslation(bayAt(i), 0, 0), g)
        copies(boxM(gw * 0.98, 1.3 * T, 1.3 * K, K, T), steel, s.n * 2, (i) => { const f = i % 2 ? 0.3 : -0.3; return m4.makeTranslation(bayAt(i >> 1), mid + f * tall, back(f) + 0.8 * K) }, g)
        copies(boxM(0.95 * K, 0.95 * T, rad * 0.98, K, T), steel, s.n * 4, (i) => { const f = i & 1 ? 0.3 : -0.3, turnUp = Math.asin((f * tall) / rad); m4.makeRotationX(turnUp); return m4.setPosition(bayAt(i >> 2) + (i & 2 ? 0.34 : -0.34) * gw, mid + (f * tall) / 2, pin - (rad / 2) * Math.cos(turnUp)) }, g)
        copies(boxM(2.2 * K, 3 * T, 3.4 * K, K, T), smoothC(), s.n * 2, (i) => m4.makeTranslation(bayAt(i >> 1) + (i % 2 ? 0.46 : -0.46) * gw, mid, pin), g)
        const hung = { y: top - 0.8 * T, z: pin - rad * 0.34 }, held = { y: mid - 0.22 * tall, z: back(-0.22) + 0.7 * K }, long = Math.hypot(hung.y - held.y, hung.z - held.z)
        copies(new THREE.CylinderGeometry(0.42 * K, 0.42 * K, long, 8), white(), s.n * 2, (i) => { m4.makeRotationX(Math.atan2(hung.z - held.z, hung.y - held.y)); return m4.setPosition(bayAt(i >> 1) + (i % 2 ? 0.44 : -0.44) * gw, (hung.y + held.y) / 2, (hung.z + held.z) / 2) }, g)
      }
      // on top: the road, and the narrow walk that carries the hoists
      const road = s.low ? 9 : 10, rz = s.depth * (s.low ? 0.26 : 0.3), hoist = top + (s.low ? 5.5 : 2.2) * T
      const strip = (z: number, w: number, y: number, thick: number): Edge[] => [[z - w / 2, y - thick * T], [z - w / 2, y], [z + w / 2, y], [z + w / 2, y - thick * T], [z - w / 2, y - thick * T]]
      g.add(mesh(sweep(run, () => strip(rz, road, top + 0.6 * T, 1.6), T), smoothC(), true, true))
      g.add(mesh(sweep(run, () => [[rz - road / 2 + 0.7, top + 0.6 * T + 0.0012], [rz + road / 2 - 0.7, top + 0.6 * T + 0.0012]], T, false), skin(`gdeck${road}`, () => deckLook(look, road / 2 - 0.7, 2, bay / K)), false, true))
      for (const o of [-1, 1]) g.add(mesh(sweep(run, () => strip(rz + o * (road / 2 - 0.25), 0.4, top + 1.7 * T, 1.1), T), smoothC(), true, true))
      g.add(mesh(sweep(run, () => strip(-s.depth * 0.16, 3.4, hoist, 0.8), T), smoothC(), true, true))
      copies(boxM(1.1 * K, hoist - top, 2.6 * K, K, T), smoothC(), s.n + 1, (i) => m4.makeTranslation(-L / 2 + i * bay, (top + hoist) / 2, -dep * 0.16), g)
      copies(boxM(bay * 0.26, 2.4 * T, 2.4 * K, K, T), white(), s.n, (i) => m4.makeTranslation(-L / 2 + (i + 0.5) * bay, hoist + 1.2 * T, -dep * 0.16), g)
    } else if (s.kind === 'bridge') {
      const r = lay(s.at, 6), far = r.s[r.s.length - 1], top = Y(s.top), [r0, r1] = s.ramp ?? [0, 0], ease = (f: number) => f * f * (3 - 2 * f)
      const deck = r.p.map((c, i) => { const g = Y(at0(c)) + 1.2 * T, f = Math.min(r0 ? Math.min(1, r.s[i] / r0) : 1, r1 ? Math.min(1, (far - r.s[i]) / r1) : 1); return g + (Math.max(top, g) - g) * ease(f) })
      const w = s.twin ? (s.width - 1.6) / 2 : s.width, mids = s.twin ? [-(w / 2 + 0.8), w / 2 + 0.8] : [0], lanes = Math.max(2, Math.round((w - 1.4) / 3.6)), thick = 2.6 * T
      const piers: { c: THREE.Vector3; n: THREE.Vector3; y: number; lo: number; o: number; wet: boolean }[] = []
      for (const o of mids) {
        // a hollow girder, narrow below and broad above, with a low wall on each side of the road
        add(sweep(r, (i) => [[o - w * 0.27, deck[i] - thick], [o - w * 0.32, deck[i] - 0.5 * T], [o - w / 2, deck[i] - 0.3 * T], [o - w / 2, deck[i] + 0.0006], [o + w / 2, deck[i] + 0.0006], [o + w / 2, deck[i] - 0.3 * T], [o + w * 0.32, deck[i] - 0.5 * T], [o + w * 0.27, deck[i] - thick], [o - w * 0.27, deck[i] - thick]], T), smoothC())
        add(sweep(r, (i) => [[o - w / 2 + 0.6, deck[i] + 0.0016], [o + w / 2 - 0.6, deck[i] + 0.0016]], T, false), skin(`bd${w}-${s.step}`, () => deckLook(look, w / 2 - 0.6, lanes, s.step)), false)
        for (const k of [-1, 1]) { const at = o + k * (w / 2 - 0.3); add(sweep(r, (i) => [[at - 0.25, deck[i]], [at - 0.18, deck[i] + 1.1 * T], [at + 0.18, deck[i] + 1.1 * T], [at + 0.25, deck[i]]], T), smoothC()) }
        for (let m = s.step / 2; m < far; m += s.step) {
          let i = 1; while (i < r.s.length - 1 && r.s[i] < m) i++
          const f = (m - r.s[i - 1]) / (r.s[i] - r.s[i - 1] || 1), c = r.p[i - 1].clone().lerp(r.p[i], f), y = deck[i - 1] + (deck[i] - deck[i - 1]) * f - thick, lo = Y(at0(c)) - 0.01
          if (y - lo > 2.2 * T) piers.push({ c, n: r.n[i], y, lo, o, wet: site.wetAt(px(c.x) / 1200, py(c.z) / 900) > 128 })
        }
      }
      if (piers.length) {
        const cap = boxM(w * 0.62 * K, 1.8 * T, 2.6 * K, K, T), leg = new THREE.CylinderGeometry(1.35 * K, 1.35 * K, 1, 14), foot = new THREE.CylinderGeometry(1, 1, 1, 20)
        const face = (n: THREE.Vector3) => { e.set(0, -Math.atan2(n.z, n.x), 0); return q.setFromEuler(e) }
        const spot = (p: (typeof piers)[number], o: number) => pv.set(p.c.x + p.n.x * (p.o + o) * K, 0, p.c.z + p.n.z * (p.o + o) * K)
        copies(cap, smoothC(), piers.length, (i) => { const p = piers[i]; spot(p, 0); pv.y = p.y - 0.9 * T; return m4.compose(pv, face(p.n), one) })
        copies(leg, smoothC(), piers.length * 2, (i) => { const p = piers[i >> 1], hi = p.y - 1.8 * T; spot(p, (i % 2 ? 1 : -1) * w * 0.17); pv.y = (hi + p.lo) / 2; return m4.compose(pv, none, sv.set(1, hi - p.lo, 1)) })
        const wet = piers.filter((p) => p.wet)
        if (wet.length) copies(foot, concrete(), wet.length * 2, (i) => { const p = wet[i >> 1]; spot(p, (i % 2 ? 1 : -1) * w * 0.17); pv.y = p.lo + 0.01 + 0.8 * T; return m4.compose(pv, none, sv.set(3.4 * K, 1.9 * T, 3.4 * K)) })
      }
    } else if (s.kind === 'hall') {
      const o = outline(s.at), n = o.length, lo = Math.min(...s.at.map(([a, b]) => Y(ground(a, b)))) - 0.5 * T, top = lo + (s.h + 0.5) * T
      const vs: number[] = [], uv: number[] = [], ix: number[] = []; let far = 0
      for (let i = 0; i < n; i++) { const a = o[i], b = o[(i + 1) % n], l = a.distanceTo(b) / K, k = vs.length / 3; vs.push(a.x, lo, a.y, b.x, lo, b.y, a.x, top, a.y, b.x, top, b.y); uv.push(far, 0, far + l, 0, far, s.h, far + l, s.h); ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); far += l }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
      add(g, skin('glass', () => glassLook(look)))
      // the roof reaches out past the glass on every side
      const reach = 3.2 * K, edge = o.map((p, i) => { const a = o[(i + n - 1) % n], b = o[(i + 1) % n], u = p.clone().sub(a).normalize(), v = b.clone().sub(p).normalize(), nu = new THREE.Vector2(u.y, -u.x), nv = new THREE.Vector2(v.y, -v.x), m = nu.clone().add(nv), k = reach / Math.max(0.35, m.dot(nu)); return p.clone().addScaledVector(m, k) })
      const slab = new THREE.ExtrudeGeometry(new THREE.Shape(edge.map((p) => new THREE.Vector2(p.x, -p.y))), { depth: 1.5 * T, bevelEnabled: false }); slab.rotateX(-Math.PI / 2)
      const long = o.reduce((best, p, i) => { const d = o[(i + 1) % n].clone().sub(p); return d.length() > best.length() ? d : best }, new THREE.Vector2()), ca = long.x / long.length(), sa = long.y / long.length()
      { const p = slab.attributes.position as THREE.BufferAttribute, u = slab.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < u.count; i++) u.setXY(i, (p.getX(i) * ca + p.getZ(i) * sa) / K, (-p.getX(i) * sa + p.getZ(i) * ca) / K) }
      add(slab, skin('sheet', () => sheetLook(look))).position.y = top
      if (s.arms?.length) for (const [from, to] of s.arms) {
        const r = lay([from, to], 40), y = lo + 5 * T
        add(sweep(r, () => [[-2, y], [-2, y + 3.4 * T], [2, y + 3.4 * T], [2, y], [-2, y]], T), white())
        const c = r.p[r.p.length - 1], drum = add(new THREE.CylinderGeometry(3.4 * K, 3.4 * K, 4 * T, 18), white()); drum.position.set(c.x, y + 1.8 * T, c.z)
        const leg = add(new THREE.CylinderGeometry(0.9 * K, 0.9 * K, y - lo, 10), smoothC()); leg.position.set(c.x, (y + lo) / 2, c.z)
      }
    } else if (s.kind === 'tower') {
      // a concrete shaft, a glass cab that leans out, and a flat roof with its mast
      const y0 = Y(ground(...s.at)) - 0.6 * T, x = X(s.at[0]), z = Z(s.at[1]), round = (r0: number, r1: number, h: number, up: number, m: THREE.Material, sides = 28) => { const g = new THREE.CylinderGeometry(r1 * K, r0 * K, h * T, sides), uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.PI * 2 * r0, uv.getY(i) * h); add(g, m).position.set(x, y0 + (up + h / 2) * T, z) }
      round(4.6, 3.7, s.h - 8, 0, smoothC()); round(3.8, 6.8, 2.6, s.h - 8, smoothC()); round(6.4, 7.6, 4.2, s.h - 5.4, skin('glass', () => glassLook(look)), 12); round(8.2, 7.8, 0.7, s.h - 1.2, white()); round(0.16, 0.08, 6, s.h - 0.5, white(), 6)
    } else if (s.kind === 'runway') {
      const r = lay([s.a, s.b], 24), far = r.s[r.s.length - 1], half = s.width / 2
      const along = (p: Px) => { const ax = s.a[0], ay = s.a[1], dx = s.b[0] - ax, dy = s.b[1] - ay; return (((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy)) * far }
      const lift = 0.4 * T
      const y = (c: THREE.Vector3, n: THREE.Vector3, o: number) => Y(ground(px(c.x + n.x * o * K), py(c.z + n.z * o * K))) + lift
      const g = sweep(r, (i) => [[-half, y(r.p[i], r.n[i], -half)], [0, Math.max(y(r.p[i], r.n[i], 0), (y(r.p[i], r.n[i], -half) + y(r.p[i], r.n[i], half)) / 2)], [half, y(r.p[i], r.n[i], half)]], T, false)
      { const u = g.attributes.uv as THREE.BufferAttribute, k = u.count / 2; for (let i = k; i < u.count; i++) u.setY(i, u.getY(i) + half) }
      add(g, runwayLook(look, half, (s.ends ?? []).map(along), (s.aims ?? []).map(along)), false)
    } else if (s.kind === 'road') {
      const r = lay(s.at, 14, true), h = s.width / 2, y = (i: number, o: number) => { const c = r.p[i], n = r.n[i]; return Y(ground(px(c.x + n.x * o * K), py(c.z + n.z * o * K))) }
      // a low causeway of rolled earth, a little higher than the fields, with shoulders that run out into them
      add(sweep(r, (i) => { const m = Math.max(y(i, -h), y(i, 0), y(i, h)) + 0.7 * T; return [[-h - 2.6, y(i, -h - 2.6) - 0.1 * T], [-h, m - 0.1 * T], [0, m], [h, m - 0.1 * T], [h + 2.6, y(i, h + 2.6) - 0.1 * T]] }, T, false), skin('laid', () => bankLook(look, 'laid')))
    } else if (s.kind === 'rail') {
      const b = railBed(s.at, s.rise, D, ground), r = lay(b.p, 1e6), top = b.top.map((m) => Y(m)), y = (i: number, o: number) => ground(px(r.p[i].x + r.n[i].x * o * K), py(r.p[i].z + r.n[i].z * o * K))
      const Yd = s.yard, ease = (f: number) => { const k = Math.min(1, Math.max(0, f)); return k * k * (3 - 2 * k) }
      const open = (i: number) => (Yd ? ease((r.s[i] - Yd.from + 130) / 130) * ease((Yd.to + 130 - r.s[i]) / 130) : 0)
      const reach = (i: number, sd: number) => { let w = 3.4; for (const o of Yd?.off ?? []) if (o * sd > 0) w = Math.max(w, 3.4 + Math.abs(o) * open(i)); for (const [from, to, off, wide] of s.platforms ?? []) if (off * sd > 0) w = Math.max(w, 3.4 + (Math.abs(off) + wide / 2 - 3.4 + 1.2) * ease((r.s[i] - from + 40) / 40) * ease((to + 40 - r.s[i]) / 40)); return w }
      add(sweep(r, (i) => { const l = reach(i, -1), h = reach(i, 1), gl = y(i, -l - 4), gr = y(i, h + 4), dl = Math.max(0.3, b.top[i] - gl), dr = Math.max(0.3, b.top[i] - gr); return [[-l - dl * 2, Y(gl - 0.3)], [-l, top[i]], [h, top[i]], [h + dr * 2, Y(gr - 0.3)]] }, T, false), skin('laid', () => bankLook(look, 'laid')))
      // each track: broken stone with sleepers laid in it, and two rails the Indian width of 1.676 metres apart
      const stones = skin('ballast', () => ballastLook(look)), rust = skin('rust', () => new THREE.MeshStandardMaterial({ color: '#5E4334', roughness: 0.9 })), steel = skin('rail', () => new THREE.MeshStandardMaterial({ color: '#C9C6C0', roughness: 0.28, metalness: 0.75, envMapIntensity: 1.2 }))
      for (const o of [0, ...(Yd?.off ?? [])]) {
        const [i0, i1] = o && Yd ? [Math.max(0, r.s.findIndex((m) => m >= Yd.from - 132)), lastAt(r.s, Yd.to + 132)] : [0, r.p.length - 1]
        const at = (i: number) => i + i0, run: Run = { p: r.p.slice(i0, i1 + 1).map((c, i) => c.clone().addScaledVector(r.n[at(i)], o * (o ? open(at(i)) : 1) * K)), s: r.s.slice(i0, i1 + 1), n: r.n.slice(i0, i1 + 1) }, up = (i: number, m: number) => top[at(i)] + m * T
        add(sweep(run, (i) => [[-2.7, up(i, 0.02)], [-1.75, up(i, 0.42)], [1.75, up(i, 0.42)], [2.7, up(i, 0.02)]], T, false), stones, false)
        if (!mid) continue
        const rails = new THREE.Group()
        for (const k of [-0.838, 0.838]) {
          rails.add(mesh(sweep(run, (i) => [[k - 0.075, up(i, 0.42)], [k - 0.02, up(i, 0.46)], [k - 0.034, up(i, 0.57)], [k + 0.034, up(i, 0.57)], [k + 0.02, up(i, 0.46)], [k + 0.075, up(i, 0.42)]], T, false), rust, true, true))
          rails.add(mesh(sweep(run, (i) => [[k - 0.036, up(i, 0.572)], [k + 0.036, up(i, 0.572)]], T, false), steel, false, true))
        }
        root.add(rails); site.low.push(rails)
      }
      for (const [from, to, off, wide] of s.platforms ?? []) {
        const i0 = Math.max(0, r.s.findIndex((m) => m >= from - 12)), i1 = lastAt(r.s, to + 12), run: Run = { p: r.p.slice(i0, i1 + 1).map((c, i) => c.clone().addScaledVector(r.n[i + i0], off * K)), s: r.s.slice(i0, i1 + 1), n: r.n.slice(i0, i1 + 1) }, up = (i: number, m: number) => top[i + i0] + m * T, w = wide / 2
        add(sweep(run, (i) => [[-w, up(i, -0.2)], [-w, up(i, PLATFORM)], [w, up(i, PLATFORM)], [w, up(i, -0.2)]], T), skin(`platform${wide}`, () => platformLook(look, wide)))
      }
    } else if (s.kind === 'canal') {
      const r = lay(s.at, 14, true), b = s.bed / 2, y = (i: number, o: number) => { const c = r.p[i], n = r.n[i]; return Y(ground(px(c.x + n.x * o * K), py(c.z + n.z * o * K))) }
      add(sweep(r, (i) => { const g = Math.max(y(i, -b), y(i, 0), y(i, b)) + 0.3 * T, h = g + 2.8 * T; return [[-b - 17, y(i, -b - 17) - 0.2 * T], [-b - 10, h], [-b - 5.5, h], [-b, g], [b, g], [b + 5.5, h], [b + 10, h], [b + 17, y(i, b + 17) - 0.2 * T]] }, T, false), skin('laid', () => bankLook(look, 'laid')))
    } else if (s.kind === 'blocks') {
      if (s.look !== 'shed') {
        // flats: the same plaster, windows and balconies as every house, only taller, with a lift room on each roof
        const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0)
        const flats = skin('flats', () => homesLook(look)), put = (lift: number, kx: number, kz: number, high: (h: number) => number) => {
          const im = new THREE.InstancedMesh(box, flats, s.items.length)
          s.items.forEach(([x, y, w, d, h, turn], i) => { e.set(0, THREE.MathUtils.degToRad(turn), 0); q.setFromEuler(e); im.setMatrixAt(i, m4.compose(pv.set(X(x), Y(ground(x, y)) + (lift * h - 0.6) * V, Z(y)), q, sv.set(w * K * kx, (high(h) + 0.6) * V, d * K * kz))) })
          im.castShadow = im.receiveShadow = true; root.add(im)
        }
        put(0, 1, 1, (h) => h); if (s.look === 'tower') put(1, 0.34, 0.3, () => 3.2)
      } else {
        const parts: THREE.BufferGeometry[] = []
        for (const [x, y, w, d, h, turn] of s.items) {
          // a low pitched roof along the longer side
          const long = Math.max(w, d), wide = Math.min(w, d), eave = h * 1.05, ridge = eave + wide * 0.09, y0 = Y(ground(x, y)) - 0.5 * T
          const run: Run = { p: [new THREE.Vector3((-long / 2) * K, 0, 0), new THREE.Vector3((long / 2) * K, 0, 0)], s: [0, long], n: [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)] }
          const g = sweep(run, () => [[-wide / 2, 0], [-wide / 2, eave * T], [0, ridge * T], [wide / 2, eave * T], [wide / 2, 0]], T)
          g.rotateY(THREE.MathUtils.degToRad(turn) + (d > w ? Math.PI / 2 : 0)); g.translate(X(x), y0, Z(y)); parts.push(g)
        }
        add(mergeGeometries(parts)!, skin('sheet', () => sheetLook(look)))
      }
    } else if (s.kind === 'tanks') {
      const drum = new THREE.CylinderGeometry(1, 1, 1, 40, 1, true), lid = new THREE.ConeGeometry(1.01, 0.07, 40, 1); drum.translate(0, 0.5, 0); lid.translate(0, 1.035, 0)
      const uv = drum.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 110, uv.getY(i) * 15)
      const ul = lid.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < ul.count; i++) ul.setXY(i, ul.getX(i) * 100, ul.getY(i) * 16)
      const skinT = skin('tank', () => plateLook(look, '#EDEDE8', [9, 2.4], 0.08))
      for (const g of [drum, lid]) copies(g, skinT, s.items.length, (i) => { const [x, y, r, h] = s.items[i]; return m4.compose(pv.set(X(x), Y(ground(x, y)) - 0.004, Z(y)), none, sv.set(r * K, h * V, r * K)) })
      const rail = new THREE.TorusGeometry(1.0, 0.012, 5, 48); rail.rotateX(Math.PI / 2)
      if (mid) copies(rail, white(), s.items.length, (i) => { const [x, y, r, h] = s.items[i]; return m4.compose(pv.set(X(x), Y(ground(x, y)) - 0.004 + (h + 1) * V, Z(y)), none, sv.set(r * K, r * K, r * K)) })
    } else if (s.kind === 'boats') {
      s.items.forEach(([x, y, len, turn], i) => {
        const g = new THREE.Group(), L = len * 1.25, w = L * 0.17, base = Y(ground(x, y)), hullH = Math.max(3, L * 0.07)
        // the plan of a ship: square at the back, drawn to a point in front
        const plan = [[-0.5, -0.42], [0.22, -0.5], [0.4, -0.3], [0.5, 0], [0.4, 0.3], [0.22, 0.5], [-0.5, 0.42]].map(([a, b]) => new THREE.Vector2(a * L * K, b * w * K))
        const ex = (h: number, y0: number, m: THREE.Material, k = 1) => { const b = new THREE.ExtrudeGeometry(new THREE.Shape(plan.map((p) => p.clone().multiplyScalar(k))), { depth: h * T, bevelEnabled: false }); b.rotateX(-Math.PI / 2); b.translate(0, y0 * T, 0); g.add(mesh(b, m, true, true)) }
        const red = skin('red', () => new THREE.MeshStandardMaterial({ color: '#B4452F', roughness: 0.6 })), hull = skin('hull', () => new THREE.MeshStandardMaterial({ color: '#2E4250', roughness: 0.5, envMapIntensity: 0.8 })), deckC = skin('shipdeck', () => new THREE.MeshStandardMaterial({ color: '#8E5F4B', roughness: 0.85 }))
        ex(hullH * 0.45, -0.6, red); ex(hullH * 0.6, hullH * 0.45 - 0.6, hull); ex(0.25, hullH * 1.05 - 0.6, deckC, 0.965)
        const d0 = hullH * 1.05 - 0.4, put = (sx: number, h: number, sz: number, at: number, y0: number, m: THREE.Material) => { const b = mesh(new THREE.BoxGeometry(sx * K, h * T, sz * K), m, true, true); b.position.set(at * L * K, (y0 + h / 2) * T, 0); g.add(b) }
        put(L * 0.13, L * 0.075 + 2, w * 0.8, -0.38, d0, white()); put(L * 0.07, 2.2, w * 0.95, -0.36, d0 + L * 0.075 + 2, white()); put(L * 0.035, L * 0.04 + 1, w * 0.25, -0.435, d0 + L * 0.075 + 2, red)
        for (const a of [-0.17, 0.01, 0.19]) put(L * 0.13, 1.2, w * 0.62, a, d0, skin('hatch', () => new THREE.MeshStandardMaterial({ color: '#C9C2B2', roughness: 0.8 })))
        const mast = mesh(new THREE.CylinderGeometry(0.25 * K, 0.35 * K, L * 0.13 * T, 6), white(), true, false); mast.position.set(0.36 * L * K, (d0 + L * 0.065) * T, 0); g.add(mast)
        g.position.set(X(x), base, Z(y)); g.rotation.y = -THREE.MathUtils.degToRad(turn); root.add(g)
        frames.push((t) => { g.position.y = base + Math.sin(t * 0.9 + i * 2) * 0.12 * T; g.rotation.x = Math.sin(t * 0.7 + i) * 0.012 })
      })
    }
  }
  // A sea wall is made of thousands of stones. From the air each is two or three dots, and with all their faces those of one port
  // were a million triangles, five times the rest of the place.
  const HEAP = 320, shapes = boulders.length ? (mid ? [rock(80), rock(20), rock(8)] : [rock(20), rock(8)]) : []
  for (let o = 0; o < boulders.length; o += HEAP) {
    const part = boulders.slice(o, o + HEAP), mat = skin('stone', () => stoneLook(look))
    const im = copies(shapes[0], mat, part.length, (i) => { const b = part[i]; e.set(b.k * 6, b.k * 11, b.k * 3); q.setFromEuler(e); return m4.compose(pv.set(b.x, b.y, b.z), q, sv.set(b.r, b.r * 0.8, b.r * 1.15)) })
    part.forEach((b, i) => { const v = 0.42 + b.k * 0.24; im.setColorAt(i, col.setRGB(v, v * (0.93 + 0.05 * ((b.k * 13) % 1)), v * (0.82 + 0.1 * ((b.k * 7) % 1)), THREE.SRGBColorSpace)) })
    im.computeBoundingSphere()
    const forms = shapes.map((g, k) => {
      if (!k) return im
      const same = new THREE.InstancedMesh(g, mat, 0)
      same.instanceMatrix = im.instanceMatrix; same.instanceColor = im.instanceColor; same.count = im.count; same.boundingSphere = im.boundingSphere
      same.castShadow = same.receiveShadow = true; same.visible = false; root.add(same); return same
    })
    site.heaps.push({ forms, at: im.boundingSphere!.center, r: im.boundingSphere!.radius, wide: 2.3 * K })
  }
  void D
}

/** Runway aprons, taxiways, playing fields and car parks from the map, draped on the land. */
export function layPaving(site: Site, areas: Pack['areas'], WM: number) {
  const { K, T, Y, ground, D, look, root } = site, HM = WM * 0.75
  const by = new Map<number, { v: number[]; uv: number[] }>()
  for (const a of areas) {
    if (a.kind === 0) continue
    const ring = (r: Float32Array) => Array.from({ length: r.length / 2 }, (_, i) => new THREE.Vector2(r[2 * i], r[2 * i + 1]))
    const out = ring(a.rings[0]), holes = a.rings.slice(1).map(ring)
    if (out.length < 3) continue
    if (THREE.ShapeUtils.area(out) < 0) out.reverse()
    for (const h of holes) if (THREE.ShapeUtils.area(h) > 0) h.reverse()
    // slabs run along the longest side
    const long = out.reduce((m, p, i) => { const d = out[(i + 1) % out.length].clone().sub(p); return d.lengthSq() > m.lengthSq() ? d : m }, new THREE.Vector2()), l = long.length() || 1, c = long.x / l, s = long.y / l
    const pts = [...out, ...holes.flat()], kind = a.kind === 1 && l > 200 ? 1 : a.kind
    if (!by.has(kind)) by.set(kind, { v: [], uv: [] })
    const { v, uv } = by.get(kind)!, lift = (kind === 1 ? 0.3 : 0.2) * T
    const put = (p: THREE.Vector2) => { v.push((p.x / WM - 0.5) * 16, Y(ground(p.x * D, p.y * D)) + lift, (p.y / HM - 0.5) * 12); uv.push(p.x * c + p.y * s, -p.x * s + p.y * c) }
    // cut until no edge is longer than the land's own grid, so the paving follows the ground
    const cut = (p: THREE.Vector2, q: THREE.Vector2, r: THREE.Vector2, deep: number) => {
      const e = [p.distanceTo(q), q.distanceTo(r), r.distanceTo(p)], m = Math.max(...e)
      if (m < 30 || deep > 11) { put(p); put(r); put(q); return }
      if (m === e[0]) { const h = p.clone().lerp(q, 0.5); cut(p, h, r, deep + 1); cut(h, q, r, deep + 1) }
      else if (m === e[1]) { const h = q.clone().lerp(r, 0.5); cut(p, q, h, deep + 1); cut(p, h, r, deep + 1) }
      else { const h = r.clone().lerp(p, 0.5); cut(p, q, h, deep + 1); cut(h, q, r, deep + 1) }
    }
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(out, holes)) cut(pts[i], pts[j], pts[k], 0)
  }
  for (const [kind, { v, uv }] of by) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals()
    const m = mesh(g, pavedLook(look, kind), false, true); m.renderOrder = kind === 1 ? 2 : 1; root.add(m)
  }
  void K
}
