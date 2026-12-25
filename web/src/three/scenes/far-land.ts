import * as THREE from 'three'
import type { Pack } from '../pack'
import { mesh } from '../kit'
import { groundLook, waterLook, type Round, type Shared } from './place-looks'
import { belt, listsOf, together, type Piece } from './thrift'
import { farWoods, rimWoods, type Mix, type Sheets } from './trees'

// The land round a place, out to the horizon: real hills, rivers and towns, 70 to 90 km from side to side.
//
// It starts exactly on the edge of the place's own land, point for point, so no seam can open between the two, and
// grows outwards in rings, each a little wider than the last. The rings are cut into pieces like a cake, so the land behind
// the reader's back is not drawn, and water is laid only where there is some. In movement a level stretch of a ring makes do with
// every third point. One that climbs or falls keeps them all: a ridge against the sky shows the first point that is missing.

/** How far off the truth the shorter lists may be, as an angle: a dot of a moving picture is about a thousandth. */
const FAULT = [0, 0.35e-3, 0.7e-3, 1.05e-3]

export function farLand(G: Pack, o: { look: Shared; pic: THREE.Texture; ripple: THREE.Texture; tint: THREE.Color; sea: boolean; K: number; V: number; base: number; edge: [x: number, y: number, z: number, water: number][]; rings: number; level: number; sheets: Sheets; mix: Mix }) {
  const F = G.round!, { K, V, edge } = o, M = edge.length - 1, half = (G.width / 2) * K, S = (F.half / (G.width / 2)) * 0.995
  // Inside the place its own finer map of water counts. At the very rim both are asked, and must not differ, or a strip of bare bed runs along it.
  for (let y = 0; y < F.wn; y++) for (let x = 0; x < F.wn; x++) {
    const m = (i: number) => F.A * Math.sinh(((2 * (i + 0.5)) / F.wn - 1) * F.k), u = m(x) / G.width + 0.5, v = m(y) / (G.width * 0.75) + 0.5
    if (u > 0 && v > 0 && u < 1 && v < 1) F.wet[y * F.wn + x] = G.wet[Math.floor(v * G.wetSize[1]) * G.wetSize[0] + Math.floor(u * G.wetSize[0])]
  }
  const wet = new THREE.DataTexture(F.wet, F.wn, F.wn, THREE.RedFormat); wet.minFilter = wet.magFilter = THREE.LinearFilter; wet.unpackAlignment = 1; wet.needsUpdate = true
  const R: Round = { pic: o.pic, wet, A: F.A, k: F.k }
  const height = (x: number, z: number) => {
    const g = (m: number) => Math.min(F.n - 1.001, Math.max(0, (Math.asinh(m / F.A) / F.k / 2 + 0.5) * (F.n - 1))), u = g(x / K), v = g(z / K), i = Math.floor(v) * F.n + Math.floor(u), a = u % 1, b = v % 1
    return F.heights[i] * (1 - a) * (1 - b) + F.heights[i + 1] * a * (1 - b) + F.heights[i + F.n] * (1 - a) * b + F.heights[i + F.n + 1] * a * b
  }
  const rows = o.rings, W = M + 1
  // every third point of a ring, and always the corners, so the ring keeps its shape
  const few: number[] = []
  for (let k = 0; k <= M; k++) { const p = edge[k], a = edge[Math.max(0, k - 1)], b = edge[Math.min(M, k + 1)], corner = k === 0 || k === M || (Math.abs(b[0] - a[0]) > 1e-6 && Math.abs(b[2] - a[2]) > 1e-6); if (corner || (k % 3 === 0 && p)) few.push(k) }
  const N = few.length, pos = new Float32Array((rows + 1) * W * 3)
  // how far the place's own finer heights differ from this map along the rim. Only that difference fades out, over a fifth of the way: the hills themselves stand
  // where they are from the first step, and the trees on them.
  const step = edge.map(([x, y, z]) => y - (height(x, z) - o.base) * V)
  for (let j = 0; j <= rows; j++) for (let k = 0; k <= M; k++) {
    const i = j * W + k, s = Math.exp((Math.log(S) * j) / rows), t = Math.min(1, Math.max(0, (s - 1) / 0.2)), mix = t * t * (3 - 2 * t), x = edge[k][0] * s, z = edge[k][2] * s, far = Math.max(0, Math.hypot(x, z) - half) / K
    pos[3 * i] = x; pos[3 * i + 2] = z
    // the earth is round: land 30 km off lies some sixty metres lower than a flat map says
    pos[3 * i + 1] = (height(x, z) - o.base) * V + step[k] * (1 - mix) - ((far * far) / 14.8e6) * K
  }
  // is there water in this square, or right beside it? Asked of every dot of the water map it could touch.
  const at = (m: number) => (Math.asinh(m / F.A) / F.k / 2 + 0.5) * F.wn, wetIn = (ks: number[]) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const k of ks) { const x = at(pos[3 * k] / K), y = at(pos[3 * k + 2] / K); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
    for (let y = Math.max(0, Math.floor(y0 - 1)); y <= Math.min(F.wn - 1, y1 + 1); y++) for (let x = Math.max(0, Math.floor(x0 - 1)); x <= Math.min(F.wn - 1, x1 + 1); x++) if (F.wet[y * F.wn + x] > 96) return true
    return false
  }
  // Stretch q runs from point few[q] to few[q + 1]. `off`: how far the points between them lie above or below the straight line, as
  // an angle, since nearly all of this land is seen from about the middle of it; `damp`: is there water between ring j and the next.
  const CUTS = 20, Q = N - 1, off = new Float32Array((rows + 1) * Q), damp = new Uint8Array(rows * Q), wetSquares = Array.from({ length: CUTS }, () => [] as number[])
  const cut = (c: number) => Math.round((c * Q) / CUTS), cutOf = new Uint8Array(Q)
  for (let c = 0; c < CUTS; c++) cutOf.fill(c, cut(c), cut(c + 1))
  for (let q = 0; q < Q; q++) for (let j = 0, k0 = few[q], k1 = few[q + 1]; j <= rows; j++) {
    const o = j * W
    for (let k = k0 + 1; k < k1; k++) { const u = (k - k0) / (k1 - k0), y = (i: number) => pos[3 * (o + i) + 1], d = Math.abs(y(k) - y(k0) * (1 - u) - y(k1) * u) / Math.hypot(pos[3 * (o + k)], pos[3 * (o + k) + 2]); if (d > off[j * Q + q]) off[j * Q + q] = d }
    if (j < rows) for (let k = k0; k < k1; k++) if (wetIn([o + k, o + k + 1, o + W + k, o + W + k + 1])) { damp[j * Q + q] = 1; wetSquares[cutOf[q]].push(o + k, o + k + 1, o + W + k, o + k + 1, o + W + k + 1, o + W + k) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(belt(W, rows, few, 0, Q, () => true)); g.computeVertexNormals()
  const share = { position: g.attributes.position as THREE.BufferAttribute, normal: g.attributes.normal as THREE.BufferAttribute }, face = () => { const p = pos.slice(); for (let i = 0; i < p.length / 3; i++) p[3 * i + 1] = i < W ? edge[i][3] : p[3 * i + 1] + 0.4 * K; return { position: new THREE.BufferAttribute(p, 3), normal: share.normal } }, over = damp.includes(1) ? face() : null, out = new THREE.Group(), v = new THREE.Vector3()
  const earth = groundLook(o.look, R), sea = damp.includes(1) ? waterLook(o.look, o.ripple, o.tint, o.sea, R) : null, pieces: Piece[] = []
  for (let c = 0; c < CUTS; c++) {
    // everything; then lists that are nowhere further off the truth than FAULT. The innermost ring is the rim of the place and keeps every point.
    const lists = (want?: (j: number, q: number) => boolean) => FAULT.map((f) => belt(W, rows, few, cut(c), cut(c + 1), (j, q) => !f || !j || off[j * Q + q] > f, want))
    const land = lists(), box = new THREE.Box3(); for (const k of land[0]) box.expandByPoint(v.fromArray(pos, 3 * k))
    const earthLists = listsOf(share, land, box), m = mesh(earthLists.geo, earth, false, true)
    // the last of all solid things to be drawn, but for the sky: most of it is hidden by what stands before it
    m.renderOrder = 4; m.userData.noFit = true; out.add(m)
    // its water lies as far above its land as in the place itself, so the two seas meet at one height
    const pool = sea && over && wetSquares[c].length ? listsOf(over, [wetSquares[c], ...lists((j, q) => !!damp[j * Q + q]).slice(1)], box) : null
    pieces.push({ lists: together(earthLists, pool), away: () => 1, fault: FAULT, now: 0 })
    if (!pool) continue
    const w = new THREE.Mesh(pool.geo, sea!); w.renderOrder = 1; w.userData.noFit = true; out.add(w)
  }
  // A tree stands on the land as it is drawn, not as it was measured: between two rings a ridge is cut a little short, and trees set at its true height would hang over it.
  const hx = Math.max(...edge.map((e) => Math.abs(e[0]))), hz = Math.max(...edge.map((e) => Math.abs(e[2]))), turnOf = (x: number, z: number) => Math.atan2(z, x), first = turnOf(edge[0][0], edge[0][2]), way = Math.sign(edge[0][0] * edge[1][2] - edge[0][2] * edge[1][0]) || 1
  const from = (x: number, z: number) => { let a = (turnOf(x, z) - first) * way; while (a < 0) a += Math.PI * 2; return a % (Math.PI * 2) }, turns = edge.map((e, k) => (k === M ? Math.PI * 2 : from(e[0], e[2])))
  const foot = (x: number, z: number) => {
    const s = Math.max(1, Math.abs(x) / hx, Math.abs(z) / hz), a = from(x, z), j = Math.min(rows - 1, Math.floor((Math.log(s) / Math.log(S)) * rows)), s0 = Math.exp((Math.log(S) * j) / rows), s1 = Math.exp((Math.log(S) * (j + 1)) / rows), t = Math.min(1, (s - s0) / (s1 - s0))
    let lo = 0, hi = M; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (turns[mid] <= a) lo = mid; else hi = mid }
    const p = edge[lo], q = edge[lo + 1], u = Math.min(1, Math.hypot(x / s - p[0], z / s - p[2]) / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1)), y = (b: number, c: number) => pos[3 * ((j + b) * W + lo + c) + 1]
    return u + t <= 1 ? y(0, 0) + u * (y(0, 1) - y(0, 0)) + t * (y(1, 0) - y(0, 0)) : y(1, 1) + (1 - u) * (y(1, 0) - y(1, 1)) + (1 - t) * (y(0, 1) - y(1, 1))
  }
  const woods = farWoods(o.look, o.sheets, R, { foot, mix: o.mix, level: o.level })
  for (const w of woods) out.add(w.m)
  return { out, woods, pieces, rim: (talls: number[]) => rimWoods(out, o.look, o.sheets, R, { foot, mix: o.mix, level: o.level, talls }) }
}
