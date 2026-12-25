import * as THREE from 'three'
import type { Builder } from '../View3D'
import type { Pack } from '../pack'
import { mergeGeometries, mesh } from '../kit'
import { fitObject, fitTall } from './common'
import { seaNormal } from './ripple'
import { groundLook, homesLook, homesShade, ridgeLook, roadsLook, shapesLook, VERGE, waterLook, type Bare, type Fall, type Shared } from './place-looks'
import { breatheIn, makeSky } from './air'
import { farLand } from './far-land'
import { buildWorks, hallsOf, inside, keepClear, KEY, layPaving, layUnder, scanned, type Px, type Site, type Structure, solidsOf } from './place-works'
import { BUSHES, groundCover, pairOf, pickKind, plant, sharpen, sheetsOf, treeMaterials, treesFor, widthOf, type Mix, type TreeSpot, type Wood, readDots } from './trees'
import { createCrowns, loadCrowns, ringOf, type Crowns } from './crowns'
import { seedsOf, sidesOf } from './fields'
import { loadStones, type Close, type Common, type Grain, type Sheets3 } from './shared'
import { awayFrom, choose, listsOf, missed, sparse, worth, together, type Piece } from './thrift'
import { sunFrom } from '../core'
import { savesData } from '../governor'

// A work standing on its own real ground: a dam, a port, a reservoir, a city, with the real land round it to the horizon.
//
// WHERE EVERY PIECE COMES FROM
//  - The ground is the newest clear satellite picture of the place (Copernicus Sentinel-2), so what is built and what is
//    bare is as it was on that day. The camera's known blur is undone; nothing is painted on it. Closer than that
//    camera can see, photographs of real soil, scrub and rock lend it their grain (place-looks.ts).
//  - The land's shape is the Copernicus elevation model, at its true height: nothing is stretched.
//  - Buildings and roads are the outlines people and mapping programs have drawn (OpenStreetMap, Google Open Buildings,
//    through Overture Maps), at true size and place. Their heights are Google's estimate where there is one.
//  - Trees stand at the tops of real crowns in the one metre tree height map of Meta and the World Resources Institute,
//    kept only where the satellite still sees leaves (trees.ts).
//  - The work itself is traced by hand from the picture, dot by dot (places/structures.ts). Its place and length are the
//    picture's; how high it stands and what its sides look like are drawn, not measured.
//  - The land beyond, out to the horizon, is the same satellite and the same elevation model, coarser with distance. Its
//    ridges are finer than its points can hold, so their light and shade is worked out beforehand (scripts/places/far.py).
// The note under the model says this in one line. The share of work a paper prints is said in words beside it: this
// model shows the place, not a percentage.

export type { Px }
export type Place = {
  view: { az: number; el: number; box: [number, number, number, number]; top: number }
  /** Which trees are usual here. Space cannot tell the kind; it only gives each tree's spot and height. */
  trees?: Mix
  structures: Structure[]
  /** A factory yard or a port: its large buildings are sheet metal halls, not blocks with windows. */
  industry?: boolean
  /** Paving the map does not have yet, as the map's own is written: a kind and its outline, holes after it. */
  paving?: { kind: number; rings: Px[][] }[]
  /** Labels. `off` and `face` say where a reader who taps one is put to stand: metres away, and on which side. `from` names
   *  the spot itself instead, and `along` a spot on top of the nearest bank, wall or bridge, so many metres along its line. `look`: what the reader
   *  faces there, when it is not the label itself: the view from a hill, say. */
  pins: { id: string; at: Px; up: number; off?: number; face?: number; from?: Px; along?: number; look?: Px }[]
}
export type PlaceParams = { compact?: boolean }

const UW = 16, UD = 12          // the picture is 16 model units wide and 12 deep
const PW = 1200, PH = 900       // the dots every traced list is written in
const TX = 8, TY = 6            // the land is cut into tiles, so what is out of view is not drawn

/** A box without an underside: nobody sees it. */
function plainBox() { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); const ix = Array.from(g.index!.array); ix.splice(18, 6); g.setIndex(ix); return g }
/** The same box as the faces anyone can see at once: its roof and the two walls turned to the reader (`g`), or, for a house of a
 *  few dots, its roof and the one wall that shows most (`small`). The surface picks those walls for each copy (place-looks.ts,
 *  `homesLook`), so it looks like the whole box from everywhere, for little more than half the work, or a third. The sun may
 *  stand on the other side, so the whole box follows in the same list, for the shadow. */
function seenBox() {
  const whole = plainBox(), p: number[] = [], n: number[] = [], a: number[] = [], h = 0.5
  const put = (v: number[][], normal: number[], turns: number) => { const o = p.length / 3; for (const q of v) { p.push(...q); n.push(...normal); a.push(turns, 0) } return [o, o + 1, o + 2, o, o + 2, o + 3] }
  const roof = put([[-h, 1, h], [h, 1, h], [h, 1, -h], [-h, 1, -h]], [0, 1, 0], 0), east = [[h, 0, h], [h, 0, -h], [h, 1, -h], [h, 1, h]]
  const walls = [...put(east, [1, 0, 0], -1), ...put([[-h, 0, h], [h, 0, h], [h, 1, h], [-h, 1, h]], [0, 0, 1], -1)], most = put(east, [1, 0, 0], -2)
  const o = p.length / 3, all = Array.from(whole.index!.array, (i) => o + i), more = whole.attributes.position.count
  const share = { position: new THREE.Float32BufferAttribute([...p, ...whole.attributes.position.array], 3), normal: new THREE.Float32BufferAttribute([...n, ...whole.attributes.normal.array], 3), uv: new THREE.Float32BufferAttribute(new Float32Array((o + more) * 2), 2), aIn: new THREE.Float32BufferAttribute([...a, ...new Float32Array(more * 2)], 2) }
  const shape = (seen: number[]) => {
    const g = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(share)) g.setAttribute(k, v)
    g.setIndex([...seen, ...all]); g.setDrawRange(0, seen.length); g.userData.seen = seen.length
    return g
  }
  const casts = <T extends THREE.Mesh>(m: T) => {
    m.onBeforeShadow = () => { const g = m.geometry; g.setDrawRange(g.userData.seen, all.length) }
    m.onAfterShadow = () => { const g = m.geometry; g.setDrawRange(0, g.userData.seen) }
    return m
  }
  return { g: shape([...roof, ...walls]), small: shape([...roof, ...most]), casts }
}
/** A water tank as it stands on roofs here: a drum with a sloping lid. From some way off, six sides do. */
function drum(sides: number) {
  const body = new THREE.CylinderGeometry(0.5, 0.5, 1, sides, 1, true), lid = new THREE.CylinderGeometry(sides > 6 ? 0.2 : 0.001, 0.5, 0.18, sides, 1, true), list: THREE.BufferGeometry[] = [body, lid]
  body.translate(0, 0.5, 0); lid.translate(0, 1.09, 0)
  if (sides > 6) { const top = new THREE.CircleGeometry(0.2, sides); top.rotateX(-Math.PI / 2); top.translate(0, 1.18, 0); list.push(top) }
  return mergeGeometries(list)!
}
/** The same box with a low wall round its roof. `aIn`: how far in from the outer face, and how far down, a point is moved;
 *  the shader turns both into metres, so the wall is as thick on a hut as on a hall. */
function trayBox() {
  const p: number[] = [], n: number[] = [], a: number[] = [], ix: number[] = [], put = (v: number[][], nx: number, ny: number, nz: number) => { const o = p.length / 3; for (const [x, y, z, i, d] of v) { p.push(x, y, z); n.push(nx, ny, nz); a.push(i, d) } ix.push(o, o + 1, o + 2, o, o + 2, o + 3) }
  const h = 0.5, C = [[-h, h], [h, h], [h, -h], [-h, -h]], N = [[0, 1], [1, 0], [0, -1], [-1, 0]]
  for (let k = 0; k < 4; k++) {
    const [x0, z0] = C[k], [x1, z1] = C[(k + 1) % 4], [nx, nz] = N[k]
    put([[x0, 0, z0, 0, 0], [x1, 0, z1, 0, 0], [x1, 1, z1, 0, 0], [x0, 1, z0, 0, 0]], nx, 0, nz)
    put([[x0, 1, z0, 0, 0], [x1, 1, z1, 0, 0], [x1, 1, z1, 1, 0], [x0, 1, z0, 1, 0]], 0, 1, 0)
    put([[x0, 1, z0, 1, 0], [x1, 1, z1, 1, 0], [x1, 1, z1, 1, 1], [x0, 1, z0, 1, 1]], -nx, 0, -nz)
  }
  put([[-h, 1, h, 1, 1], [h, 1, h, 1, 1], [h, 1, -h, 1, 1], [-h, 1, -h, 1, 1]], 0, 1, 0)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2)); g.setAttribute('aIn', new THREE.Float32BufferAttribute(a, 2)); g.setIndex(ix)
  return g
}

/** The land's heights with its water laid level. The heights were measured some ten years ago. Where a river has been widened since
 *  then, its new edge still lay on the old hill, and water stood there as a wall. So: a strip of water that hangs together with a
 *  river or a lake lies as high as that river; every corner of a square that holds water lies at the water's height, and the bank
 *  begins behind it. Where two large waters meet at a dam, each keeps its own height. */
type Weir = { a: Px; b: Px; half: number; top?: number }
/** A breakwater stands in the sea. The satellite sees its stones and the surf on them as one broad strip of land, and the model made a beach of it on both sides of the
 *  wall. Where there is water on either hand, that strip is given back to the sea, and the wall rises out of it. */
function seaUpTo(G: Pack, list: Structure[]) {
  const deep = new Float32Array(G.nx * G.ny), given = new Uint8Array(G.wet.length), was = G.wet.slice(), { nx, ny, heights: H, wet, wetSize: [ww, wh] } = G, m = ww / G.width, D = PW / G.width
  const all = [...H].filter((_, i) => wet[Math.min(wh - 1, Math.floor((((i / nx) | 0) / (ny - 1)) * wh)) * ww + Math.min(ww - 1, Math.floor(((i % nx) / (nx - 1)) * ww))] > 200).sort((a, b) => a - b), sea = all.length ? all[all.length >> 1] : 0
  const cell = (x: number, y: number) => Math.min(wh - 1, Math.max(0, Math.round((y / PH) * wh - 0.5))) * ww + Math.min(ww - 1, Math.max(0, Math.round((x / PW) * ww - 0.5)))
  for (const s of list) {
    if (s.kind !== 'bank' || s.look !== 'rock') continue
    const strip: Px[] = [], r = s.crest / 2 + s.top * s.slope + 26, off = (r + 8) * D, open = (x: number, y: number) => wet[cell(x, y)] > 132
    for (let i = 0; i + 1 < s.at.length; i++) {
      const [ax, ay] = s.at[i], [bx, by] = s.at[i + 1], l = Math.hypot(bx - ax, by - ay) || 1, sx = (-(by - ay) / l) * off, sy = ((bx - ax) / l) * off, n = Math.ceil(l / (6 * D))
      for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n; if (open(x + sx, y + sy) && open(x - sx, y - sy)) strip.push([x, y]) }
    }
    // A wall that starts on a beach: the shore would run from where the sea begins on its one hand to where it begins on the other. Behind that line the sand stays.
    const shores = [s.at, [...s.at].reverse()].flatMap((at) => {
      const [ax, ay] = at[0], l = Math.hypot(at[1][0] - ax, at[1][1] - ay) || 1, ux = (at[1][0] - ax) / l, uy = (at[1][1] - ay) / l, from = [1, -1].map((h) => {
        const q = (m: number): Px => [ax + ux * m * D - uy * off * h, ay + uy * m * D + ux * off * h]
        for (let m = 200; m > -160; m -= 3) if (open(...q(m)) && !open(...q(m - 3))) return q(m - 3)
        return null
      })
      if (!from[0] || !from[1]) return []
      const [p, q] = from as Px[], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; let mx = -(q[1] - p[1]) / len, my = (q[0] - p[0]) / len; if (mx * ux + my * uy < 0) { mx = -mx; my = -my }
      return [{ p, mx, my, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }]
    })
    /** How many metres a spot lies out from that line; far from it, or where a wall has none, it is all sea. */
    const out = (x: number, y: number) => shores.reduce((least, q) => (Math.hypot(x - q.x, y - q.y) < 150 * D ? Math.min(least, ((x - q.p[0]) * q.mx + (y - q.p[1]) * q.my) / D) : least), 999)
    const unit = (20 * ww) / G.width                                           // the map of the shore: so much for each metre, and 128 on the shore itself
    for (const [x, y] of strip) {
      const R = r * m, cx = (x / PW) * ww, cy = (y / PH) * wh
      // the picture's stones and surf reach a little further than the sea is given back: there only the colour is asked elsewhere
      const Q = R + 75 * m
      for (let v = Math.max(0, Math.floor(cy - Q)); v <= Math.min(wh - 1, cy + Q); v++) for (let u = Math.max(0, Math.floor(cx - Q)); u <= Math.min(ww - 1, cx + Q); u++) {
        const d = Math.hypot(u + 0.5 - cx, v + 0.5 - cy), i = v * ww + u; if (d >= Q) continue
        given[i] = Math.max(given[i], 255 * Math.min(1, (Q - d) / (35 * m))); if (d >= R) continue
        // How far from a shore: as far as the strip's edge, and as much more as the map says there. Counted from the edge alone, a line some thirty metres off the wall read as a beach, with foam on it.
        const far = (R + 1.5) / Math.max(d, 0.5), eu = Math.min(ww - 1, Math.max(0, Math.round(cx + (u + 0.5 - cx) * far - 0.5))), ev = Math.min(wh - 1, Math.max(0, Math.round(cy + (v + 0.5 - cy) * far - 0.5)))
        wet[i] = Math.max(wet[i], Math.min(255, 128 + Math.min((R - d) / m + Math.max(0, (was[ev * ww + eu] - 128) / unit), out(((u + 0.5) / ww) * PW, ((v + 0.5) / wh) * PH)) * unit))
      }
      const gx = (x / PW) * (nx - 1), gy = (y / PH) * (ny - 1), Rx = (r / G.width) * (nx - 1)
      // and round it the sea lies at one height: the model's own is a metre or two out beside a wall, and that step showed as a line in the water
      const Rs = Rx + (140 / G.width) * (nx - 1)
      for (let v = Math.max(0, Math.floor(gy - Rs)); v <= Math.min(ny - 1, gy + Rs); v++) for (let u = Math.max(0, Math.floor(gx - Rs)); u <= Math.min(nx - 1, gx + Rs); u++) {
        const d = Math.hypot(u - gx, v - gy), i = v * nx + u
        const far = d < Rx ? out((u / (nx - 1)) * PW, (v / (ny - 1)) * PH) : 0
        if (far > 0) { H[i] = sea; deep[i] = Math.max(deep[i], Math.min(6, far / 7)) } else if (d < Rs && H[i] < sea + 4 && wet[Math.min(wh - 1, Math.floor((v / (ny - 1)) * wh)) * ww + Math.min(ww - 1, Math.floor((u / (nx - 1)) * ww))] > 132) H[i] = sea
      }
    }
  }
  // Beside a dam of masonry the picture's ten metre dots mix its pale stone into the water, and the water stood there in pale squares: its colour is asked elsewhere too.
  // And the map took the dam for a shore, and the lake before it for shallows with the bed shining through: there it is as deep as its distance from the dam's two ends says.
  for (const s of list) {
    // An islet or a bund that stands alone in the water does the same with its soil; but round it the water is shallow indeed.
    const islet = s.kind === 'bank' && s.islet; if (s.kind !== 'gates' && s.kind !== 'wall' && !islet) continue
    const at = s.kind === 'gates' ? [s.a, s.b] : s.at, r = ((s.kind === 'gates' ? s.depth / 2 : s.crest) + 45) * m, Q = r + 35 * m, FAR = Math.max(Q, 6.5)      // the map counts twenty to a dot, and no further than six dots
    for (let k = 0; k + 1 < at.length; k++) {
      const ax = (at[k][0] / PW) * ww, ay = (at[k][1] / PH) * wh, dx = (at[k + 1][0] / PW) * ww - ax, dy = (at[k + 1][1] / PH) * wh - ay, l2 = dx * dx + dy * dy || 1
      for (let v = Math.max(0, Math.floor(Math.min(ay, ay + dy) - FAR)); v <= Math.min(wh - 1, Math.max(ay, ay + dy) + FAR); v++) for (let u = Math.max(0, Math.floor(Math.min(ax, ax + dx) - FAR)); u <= Math.min(ww - 1, Math.max(ax, ax + dx) + FAR); u++) {
        const x = u + 0.5 - ax, y = v + 0.5 - ay, f = Math.min(1, Math.max(0, (x * dx + y * dy) / l2)), d = Math.hypot(x - dx * f, y - dy * f), i = v * ww + u, off = (wet[i] - 128) / 20
        if (d < Q) given[i] = Math.max(given[i], 255 * Math.min(1, (Q - d) / (35 * m)))
        if (!islet && wet[i] > 130 && off > d - 1.2 && off < d + 0.6) wet[i] = Math.max(wet[i], Math.min(255, 128 + 20 * Math.hypot(d, Math.min(f, 1 - f) * Math.sqrt(l2))))
      }
    }
  }
  // and where a ship lay: her red hull coloured the water round her
  for (const s of list) if (s.kind === 'boats') for (const [x, y, len] of s.items) {
    const cx = (x / PW) * ww, cy = (y / PH) * wh, r = (len * 0.65 + 25) * m, Q = r + 30 * m
    for (let v = Math.max(0, Math.floor(cy - Q)); v <= Math.min(wh - 1, cy + Q); v++) for (let u = Math.max(0, Math.floor(cx - Q)); u <= Math.min(ww - 1, cx + Q); u++) { const d = Math.hypot(u + 0.5 - cx, v + 0.5 - cy); if (d < Q) given[v * ww + u] = Math.max(given[v * ww + u], 255 * Math.min(1, (Q - d) / (30 * m))) }
  }
  return { deep, given: given.some((v) => v > 0) ? given : null }
}

/** How far the wind runs over open water before it reaches each spot, from the second best of eight sides: a beach on the sea looks out on two or more, a basin behind walls only through its
 *  gap, a pond or a creek on none. Waves and foam follow it. 255 stands for a mile or more; what lies outside the picture counts as sea. Asked for only where there is a sea. */
function openWater(G: Pack, list: Structure[]) {
  const [ww, wh] = G.wetSize, q = 4, w = Math.ceil(ww / q), h = Math.ceil(wh / q), step = (G.width / ww) * q, free = new Uint8Array(w * h), run = new Float32Array(w * h), best = new Float32Array(w * h), most = best.slice()
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) free[i] = G.wet[Math.min(wh - 1, y * q + 2) * ww + Math.min(ww - 1, x * q + 2)] > 132 ? 1 : 0
  // a harbour's wall keeps the sea out; a groyne, a hundred metres long, does not
  const long = (at: Px[]) => (at.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - at[i - 1][0], p[1] - at[i - 1][1]) : 0), 0) / PW) * G.width
  for (const s of list) if (s.kind === 'bank' && s.look === 'rock' && long(s.at) > 300) for (let i = 0; i + 1 < s.at.length; i++) {
    const [ax, ay] = s.at[i], [bx, by] = s.at[i + 1], n = Math.ceil((Math.hypot(bx - ax, by - ay) / PW) * w * 3)
    for (let k = 0; k <= n; k++) { const x = Math.min(w - 2, Math.floor(((ax + ((bx - ax) * k) / n) / PW) * w)), y = Math.min(h - 1, Math.floor(((ay + ((by - ay) * k) / n) / PH) * h)); free[y * w + x] = free[y * w + x + 1] = 0 }      // two wide, or a slanting run slips through
  }
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
    const far = Math.hypot(dx, dy) * step
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { const x = dx < 0 ? w - 1 - c : c, y = dy < 0 ? h - 1 - r : r, i = y * w + x, px = x - dx, py = y - dy; run[i] = !free[i] ? 0 : px < 0 || py < 0 || px >= w || py >= h ? 1600 : run[py * w + px] + far; const v = run[i]; if (v > best[i]) { most[i] = best[i]; best[i] = v } else if (v > most[i]) most[i] = v }
  }
  // the shore itself takes after the water before it
  for (let k = 0; k < 3; k++) { const was = most.slice(); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (!was[i]) most[i] = Math.max(x ? was[i - 1] : 0, x < w - 1 ? was[i + 1] : 0, y ? was[i - w] : 0, y < h - 1 ? was[i + w] : 0) }
  const out = new Uint8Array(ww * wh)
  for (let y = 0, i = 0; y < wh; y++) { const v = Math.min(h - 1, Math.max(0, (y - 1.5) / q)), r = Math.min(h - 2, Math.floor(v)), b = v - r; for (let x = 0; x < ww; x++, i++) { const u = Math.min(w - 1, Math.max(0, (x - 1.5) / q)), c = Math.min(w - 2, Math.floor(u)), a = u - c, j = r * w + c; out[i] = Math.min(255, (((most[j] * (1 - a) + most[j + 1] * a) * (1 - b) + (most[j + w] * (1 - a) + most[j + w + 1] * a) * b) / 1600) * 255) } }
  return out
}

/** Two faults the old heights leave in the water. A small pool with only a strip of land between it and a larger water stood metres above it, like a sheet of glass, because
 *  there was a heap of earth in its place ten years ago: it lies as high as that water. And a step in open water becomes a slope that nobody sees. A traced dam or bank is a border to both. */
function settle(h: Float32Array, full: Uint8Array, nx: number, ny: number, dams: Px[][]) {
  const N = nx * ny, gx = (nx - 1) / PW, gy = (ny - 1) / PH, bars: number[][] = [], STEPS = [1, -1, nx, -nx]
  for (const at of dams) for (let k = 0; k + 1 < at.length; k++) {           // each a little longer than it is, so that nothing slips round its end
    const ax = at[k][0] * gx, ay = at[k][1] * gy, bx = at[k + 1][0] * gx, by = at[k + 1][1] * gy, l = Math.hypot(bx - ax, by - ay) || 1, ux = ((bx - ax) / l) * 1.5, uy = ((by - ay) / l) * 1.5
    bars.push([ax - ux, ay - uy, bx + ux, by + uy])
  }
  const cut = (i: number, j: number) => {
    const px = i % nx, py = (i - px) / nx, qx = j % nx, qy = (j - qx) / nx, side = (ax: number, ay: number, bx: number, by: number, x: number, y: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax)
    return bars.some(([ax, ay, bx, by]) => side(ax, ay, bx, by, px, py) * side(ax, ay, bx, by, qx, qy) <= 0 && side(px, py, qx, qy, ax, ay) * side(px, py, qx, qy, bx, by) <= 0)
  }
  const beside = (i: number, d: number) => { const c = i % nx, j = i + d; return j >= 0 && j < N && !(d === 1 && c === nx - 1) && !(d === -1 && !c) && full[j] ? j : -1 }
  // the waters, each with its corners
  const of = new Int32Array(N).fill(-1), all: number[][] = []
  for (let i = 0; i < N; i++) if (full[i] && of[i] < 0) { const l = [i]; of[i] = all.length; for (let k = 0; k < l.length; k++) for (const d of STEPS) { const j = beside(l[k], d); if (j >= 0 && of[j] < 0) { of[j] = all.length; l.push(j) } } all.push(l) }
  for (const [me, l] of all.entries()) {
    if (l.length > 60) continue
    const met = new Map<number, [number, number]>()                          // the larger waters within two squares: how often met, and their heights together
    for (const i of l) for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) { const x = (i % nx) + c, y = Math.floor(i / nx) + r, j = y * nx + x; if (x < 0 || y < 0 || x >= nx || y >= ny || !full[j] || of[j] === me || all[of[j]].length < 2 * l.length || cut(i, j)) continue; const q = met.get(of[j]) ?? [0, 0]; q[0]++; q[1] += h[j]; met.set(of[j], q) }
    const best = [...met.values()].sort((a, b) => b[0] - a[0])[0]; if (!best) continue
    const to = best[1] / best[0], was = l.reduce((a, i) => a + h[i], 0) / l.length; if (Math.abs(to - was) < 8) for (const i of l) h[i] = to
  }
  // six squares to either side of a step give way
  const soft = new Uint8Array(N); let edge: number[] = []
  for (let i = 0; i < N; i++) if (full[i]) for (const d of STEPS) { const j = beside(i, d); if (j >= 0 && Math.abs(h[i] - h[j]) > 0.3 && !cut(i, j)) { soft[i] = 1; edge.push(i); break } }
  if (!edge.length) return
  for (let k = 0; k < 6; k++) { const next: number[] = []; for (const i of edge) for (const d of STEPS) { const j = beside(i, d); if (j >= 0 && !soft[j] && !cut(i, j)) { soft[j] = 1; next.push(j) } } edge = next }
  const some: number[] = []; for (let i = 0; i < N; i++) if (soft[i]) some.push(i)
  const links = some.map((i) => STEPS.map((d) => beside(i, d)).filter((j) => j >= 0 && !cut(i, j))), now = new Float32Array(some.length)
  for (let k = 0; k < 80; k++) { some.forEach((i, n) => { let s = h[i]; for (const j of links[n]) s += h[j]; now[n] = s / (links[n].length + 1) }); some.forEach((i, n) => { h[i] = now[n] }) }
}

function laidLevel(G: Pack, weirs: Weir[], deep: Float32Array, dams: Px[][]): { heights: Float32Array; water: Float32Array } {
  const { nx, ny, heights: H, wet, wetSize: [ww, wh] } = G, N = nx * ny, out = H.slice(), damp = new Uint8Array(N), full = new Uint8Array(N), of = new Int32Array(N).fill(-1), size: number[] = []
  const wetAt = (x: number, y: number) => wet[Math.min(wh - 1, Math.max(0, Math.round(y))) * ww + Math.min(ww - 1, Math.max(0, Math.round(x)))]
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) full[r * nx + c] = wetAt((c / (nx - 1)) * ww - 0.5, (r / (ny - 1)) * wh - 0.5) > 132 ? 1 : 0
  const around = (i: number, f: (j: number) => void) => { const c = i % nx, r = (i - c) / nx; if (c) f(i - 1); if (c < nx - 1) f(i + 1); if (r) f(i - nx); if (r < ny - 1) f(i + nx) }
  // one water: corners side by side at one height
  for (let i = 0; i < N; i++) if (full[i] && of[i] < 0) {
    const id = size.length, line = [i]; of[i] = id
    for (let k = 0; k < line.length; k++) around(line[k], (j) => { if (full[j] && of[j] < 0 && Math.abs(H[j] - H[line[k]]) < 0.7) { of[j] = id; line.push(j) } })
    size.push(line.length)
  }
  // the large ones hand their height on to whatever small water hangs together with them
  const line: number[] = [], done = new Uint8Array(N)
  for (let i = 0; i < N; i++) if (full[i] && size[of[i]] >= 120) { line.push(i); done[i] = 1 }
  for (let k = 0; k < line.length; k++) around(line[k], (j) => { if (full[j] && !done[j]) { done[j] = 1; out[j] = out[line[k]]; line.push(j) } })
  settle(out, full, nx, ny, dams)
  for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) if (wet[y * ww + x] > 122) {
    const c = Math.min(nx - 2, Math.floor(((x + 0.5) / ww) * (nx - 1))), r = Math.min(ny - 2, Math.floor(((y + 0.5) / wh) * (ny - 1)))
    for (const k of [r * nx + c, r * nx + c + 1, (r + 1) * nx + c, (r + 1) * nx + c + 1]) damp[k] = 1
  }
  const laid = out.slice(), water = new Float32Array(N).fill(NaN)
  for (let i = 0; i < N; i++) if (full[i]) water[i] = laid[i]
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c
    // on the high side of a dam the bed lies as low as on the other: nobody sees it there, and in front it would show as a slope
    if (full[i]) { for (let q = Math.max(0, r - 2); q <= Math.min(ny - 1, r + 2); q++) for (let p = Math.max(0, c - 2); p <= Math.min(nx - 1, c + 2); p++) { const j = q * nx + p; if (full[j] && laid[j] < laid[i] - 1) out[i] = Math.min(out[i], laid[j]) } continue }
    if (!damp[i]) continue
    let near = Infinity, h = 0
    for (let q = Math.max(0, r - 2); q <= Math.min(ny - 1, r + 2); q++) for (let p = Math.max(0, c - 2); p <= Math.min(nx - 1, c + 2); p++) if (full[q * nx + p]) { const d = (p - c) ** 2 + (q - r) ** 2; if (d < near) { near = d; h = laid[q * nx + p] } }
    if (near < Infinity) { water[i] = h; out[i] = Math.min(H[i], h + 0.3) }
  }
  // a sea wall stands in deep water: its stones go on down, and no bed shows at its foot. Where it leaves a beach the bed falls away slowly
  for (let i = 0; i < N; i++) out[i] -= deep[i]
  // Under a gated dam the ground lies as low as the river below it: the dam itself stands there, and fills it. Where there is water it is deep at the dam's foot: else its pale bed shone through.
  for (const { a, b, half, top } of weirs) {
    const cell = PW / (nx - 1), dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy, reach = half + cell * 1.5, under: [number, number][] = [], long = (Math.sqrt(l2) / PW) * G.width; let low = Infinity
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const x = c * cell, y = (r / (ny - 1)) * PH, u = ((x - a[0]) * dx + (y - a[1]) * dy) / l2; if (u < 0.02 || u > 0.98) continue
      const d = Math.abs((x - a[0]) * dy - (y - a[1]) * dx) / Math.sqrt(l2), i = r * nx + c
      if (d < reach) { const e = Math.min(1, (Math.min(u, 1 - u) * long) / 70); under.push([i, e * e * (3 - 2 * e)]) } if (d < reach + cell * 3 && !Number.isNaN(water[i])) low = Math.min(low, water[i])
    }
    if (low < Infinity) for (const [i, e] of under) out[i] += (Math.min(out[i], Number.isNaN(water[i]) ? low - 0.4 : Math.min(low, water[i]) - 5) - out[i]) * e      // less and less towards its two ends, where the bank comes up out of the water
    // A dam of masonry ends in the hill on either side. The height model rounds that hill off, and the wall's end would stand in the air: the land there is raised to meet it.
    if (top) for (const [e, o] of [[a, b], [b, a]] as const) {
      const wx = e[0] - o[0], wy = e[1] - o[1], w = Math.hypot(wx, wy), m = G.width / PW
      for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const x = c * cell - e[0], y = (r / (ny - 1)) * PH - e[1], ahead = (x * wx + y * wy) / w - KEY / m, d = Math.hypot(Math.max(0, ahead), ((x * wy - y * wx) / w) * 1.8); if (ahead > -KEY / m && d < cell * 6) { const i = r * nx + c; out[i] = Math.max(out[i], top - 0.6 - Math.max(0, d - cell * 0.75) * m * 0.75) } }
    }
  }
  return { heights: out, water }
}

/** A tree of fewer dots than this is one of many to the eye. */
const FAR_TREE = 4.5

/** A roof with a ridge, one unit long, high and wide: two slopes with a thickness at the eaves, and the walls' own triangles set in a little. */
function ridge() {
  const p: number[] = [], n: number[] = [], g: number[] = [], put = (v: number[][], w: number) => { const a = new THREE.Vector3().fromArray(v[0]), b = new THREE.Vector3().fromArray(v[1]), c = new THREE.Vector3().fromArray(v[2]), q = b.sub(a).cross(c.sub(a)).normalize(); for (let k = 1; k + 1 < v.length; k++) for (const t of [v[0], v[k], v[k + 1]]) { p.push(...t); n.push(q.x, q.y, q.z); g.push(w) } }
  const h = 0.5, e = 0.485
  put([[-h, 0, h], [h, 0, h], [h, 1, 0], [-h, 1, 0]], 0); put([[h, 0, -h], [-h, 0, -h], [-h, 1, 0], [h, 1, 0]], 0)
  put([[e, 0, h * 0.88], [e, 0, -h * 0.88], [e, 0.9, 0]], 1); put([[-e, 0, -h * 0.88], [-e, 0, h * 0.88], [-e, 0.9, 0]], 1)
  const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((p.length / 3) * 2), 2)); o.setAttribute('aGable', new THREE.Float32BufferAttribute(g, 1))
  return o
}

/** How wide a road is, half of it, in metres, by its kind in the pack. */
const HALF = [11, 5.5, 4.5, 4, 3.5, 2.5, 2.3, 2.1, 1.6, 2.6, 6]

export function makePlace(G: Pack, S: Place, photo: ImageBitmap | HTMLImageElement, common: Common, farPhoto: ImageBitmap | null, closer?: () => Promise<Close>, finer?: { kinds: () => Promise<ImageBitmap>; round: (() => Promise<ImageBitmap>) | null; ground: () => Promise<ImageBitmap>; sheets: Sheets3 }, kindsMap: ImageBitmap | null = null, small = false): Builder<PlaceParams> {
  return (stage, params) => {
    const { scene, palette: P } = stage, level = stage.detail, rich = level >= 3
    const root = new THREE.Group()
    scene.add(root)
    stage.camera.fov = 30
    stage.camera.far = 420
    stage.renderer.toneMappingExposure = 1.2
    stage.sun.intensity = 4.1
    // The light comes from the reader's left and a little behind the model, so every shadow falls where it can be seen.
    // (The picture's own light and shade on the hills was taken out when the pack was made.)
    const sunAz = 180 - THREE.MathUtils.radToDeg(S.view.az - 1.85), sunUp = 41
    // the clear sky's own light, turned so that its sun stands where this place's sun does
    stage.scene.environment = common.light; stage.scene.environmentIntensity = 0.032; stage.scene.environmentRotation.y = THREE.MathUtils.degToRad(180 - sunAz)

    // ------------------------------------------------------------ the frame: metres and picture dots to model units
    const WM = G.width, HM = WM * 0.75, K = UW / WM, D = PW / WM                 // units in a metre; picture dots in a metre
    const X = (px: number) => (px / PW - 0.5) * UW, Z = (py: number) => (py / PH - 0.5) * UD, Y = (m: number) => (m - G.base) * K
    const { deep, given } = seaUpTo(G, S.structures), { nx, ny } = G, weirs = S.structures.flatMap((q) => (q.kind === 'gates' ? [{ a: q.a, b: q.b, half: (q.depth / 2) * (PW / G.width) }] : q.kind === 'wall' ? [{ a: q.at[0], b: q.at[q.at.length - 1], half: q.crest * (PW / G.width), top: q.top }] : [])), { heights, water: levels } = laidLevel(G, weirs, deep, S.structures.flatMap((q) => (q.kind === 'gates' ? [[q.a, q.b]] : q.kind === 'wall' || q.kind === 'bank' ? [q.at] : [])))
    /** The land's height in metres at a picture dot. */
    const ground = (px: number, py: number) => {
      const fx = Math.min(nx - 1.001, Math.max(0, (px / PW) * (nx - 1))), fy = Math.min(ny - 1.001, Math.max(0, (py / PH) * (ny - 1)))
      const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0, i = y0 * nx + x0
      return heights[i] * (1 - ax) * (1 - ay) + heights[i + 1] * ax * (1 - ay) + heights[i + nx] * (1 - ax) * ay + heights[i + nx + 1] * ax * ay
    }
    layUnder(S.structures, heights, nx, ny, PW, PH, D, ground, levels)
    const mx = (m: number) => (m / WM - 0.5) * UW, mz = (m: number) => (m / HM - 0.5) * UD
    const my = (x: number, y: number) => Y(ground(x * D, y * D))                 // height at a spot given in metres
    const px = (x: number) => (x / UW + 0.5) * PW, py = (z: number) => (z / UD + 0.5) * PH
    const frames: ((t: number) => void)[] = []

    // ------------------------------------------------------------ the pictures the surfaces read
    const picture = (im: ImageBitmap | HTMLImageElement) => {
      const t = new THREE.Texture(im as HTMLImageElement)
      t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
      t.anisotropy = Math.min(rich ? 16 : 4, stage.renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true
      stage.pictures.push(t)
      return t
    }
    const pic = picture(photo)
    const still = levels.filter((v) => !Number.isNaN(v)).sort(), seaLevel = still.length ? still[still.length >> 1] : 0
    // the sea: water at sea level, and much of it
    const sea = G.base <= 1 && seaLevel < 2.5 && still.filter((v) => Math.abs(v - seaLevel) < 1).length > levels.length * 0.06
    // Where the picture shows stones, beside a sea wall or a dam, the water's colour is asked of the water round about: that is noted in a second value. A third says how open the water is.
    const open = sea ? openWater(G, S.structures) : null, [ww, wh] = G.wetSize
    const shore = open ? new THREE.DataTexture(Uint8Array.from({ length: 4 * open.length }, (_, i) => (i & 3) === 0 ? G.wet[i >> 2] : (i & 3) === 1 ? given?.[i >> 2] ?? 0 : (i & 3) === 2 ? open[i >> 2] : 255), ww, wh, THREE.RGBAFormat)
      : given ? new THREE.DataTexture(Uint8Array.from({ length: 2 * given.length }, (_, i) => (i & 1 ? given : G.wet)[i >> 1]), ww, wh, THREE.RGFormat) : new THREE.DataTexture(G.wet, ww, wh, THREE.RedFormat)
    shore.minFilter = shore.magFilter = THREE.LinearFilter; shore.unpackAlignment = 1; shore.needsUpdate = true
    const layers = (g: Grain, sharp: number, srgb: boolean) => {
      const t = new THREE.DataArrayTexture(g.data, g.size, g.size, g.layers)
      t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace
      t.generateMipmaps = true; t.anisotropy = sharp; t.needsUpdate = true; stage.pictures.push(t)
      return t
    }
    const grain = layers(common.grain, rich ? 8 : 2, false)
    // until the close looks at land have come, one even dot stands for each kind: it changes nothing
    const even: Grain = { size: 1, layers: 12, data: Uint8Array.from({ length: 48 }, (_, i) => (i % 4 === 3 ? 255 : 156)) }, landTex = layers(common.land ?? even, rich ? 8 : 2, true), nearTex = layers(common.near ?? even, rich ? 8 : 2, true), landOn = { value: common.land ? 1 : 0 }
    const blank = () => { const c = document.createElement('canvas'); c.width = c.height = 1; return c }, kindsTex = new THREE.Texture((kindsMap ?? blank()) as unknown as HTMLImageElement); kindsTex.flipY = false; kindsTex.generateMipmaps = false; kindsTex.minFilter = kindsTex.magFilter = THREE.NearestFilter; kindsTex.colorSpace = THREE.NoColorSpace; kindsTex.needsUpdate = true; stage.pictures.push(kindsTex)
    // ------------------------------------------------------------ the air and the sky
    breatheIn(scene, K)
    const sky = makeSky(null, sunAz, P.dark)
    const ring = ringOf(stage.film?.mirror.tick)
    const seeds = (n: number) => { const a = seedsOf(n), side = Math.sqrt(a.length / 4), t = new THREE.DataTexture(a, side, side, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; stage.pictures.push(t); return t }
    const thorns: Shared['thorns'] = { wide: { value: seeds(BUSHES.wide(level)) }, near: { value: seeds(BUSHES.near(level)) }, ringW: { value: new THREE.Vector4(0, 0, 1, 0.5) }, ringN: { value: new THREE.Vector4(0, 0, 1, 0.5) }, up: { value: new THREE.Vector2() }, sun: { value: new THREE.Vector3(Math.sin(THREE.MathUtils.degToRad(sunAz)) * Math.cos(THREE.MathUtils.degToRad(sunUp)), Math.sin(THREE.MathUtils.degToRad(sunUp)), -Math.cos(THREE.MathUtils.degToRad(sunAz)) * Math.cos(THREE.MathUtils.degToRad(sunUp))) } }
    const look: Shared = { thorns, sky: sky.look, mirror: stage.film?.mirror ?? null, ring, pic, shore, grain: { value: grain }, grainOn: { value: 1 }, land: { value: landTex }, near: { value: nearTex }, landOn, kinds: { value: kindsTex }, sunny: stage.sunny, K, V: K, WM, dot: stage.dot, fine: stage.fine }

    const heaven = (im: ImageBitmap) => { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t }
    { const t = heaven(common.sky); stage.pictures.push(t); sky.set(t) }
    root.add(sky.dome)

    // ------------------------------------------------------------ the land, in tiles
    const every = level >= 2 ? 1 : 2                                      // a light phone gets every second point
    const cols = Math.floor((nx - 1) / every), rows = Math.floor((ny - 1) / every)
    const at = (c: number, r: number) => { const x = Math.min(nx - 1, c === cols ? nx - 1 : c * every), y = Math.min(ny - 1, r === rows ? ny - 1 : r * every); return y * nx + x }
    const count = (cols + 1) * (rows + 1), lp = new Float32Array(count * 3), ln = new Float32Array(count * 3), lu = new Float32Array(count * 2)
    for (let r = 0, i = 0; r <= rows; r++) for (let c = 0; c <= cols; c++, i++) {
      const j = at(c, r), gx = j % nx, gy = (j - gx) / nx, u = gx / (nx - 1), v = gy / (ny - 1)
      lp[3 * i] = (u - 0.5) * UW; lp[3 * i + 1] = Y(heights[j]); lp[3 * i + 2] = (v - 0.5) * UD; lu[2 * i] = u; lu[2 * i + 1] = v
      const l = heights[gx ? j - 1 : j], q = heights[gx < nx - 1 ? j + 1 : j], n = heights[gy ? j - nx : j], s = heights[gy < ny - 1 ? j + nx : j]
      const dx = ((q - l) * K) / ((UW / (nx - 1)) * (gx && gx < nx - 1 ? 2 : 1)), dz = ((s - n) * K) / ((UD / (ny - 1)) * (gy && gy < ny - 1 ? 2 : 1)), k = 1 / Math.hypot(dx, dz, 1)
      ln[3 * i] = -dx * k; ln[3 * i + 1] = k; ln[3 * i + 2] = -dz * k
    }
    const tops = new Float32Array(count); for (let i = 0; i < count; i++) tops[i] = lp[3 * i + 1]
    const posA = new THREE.BufferAttribute(lp, 3), norA = new THREE.BufferAttribute(ln, 3), uvA = new THREE.BufferAttribute(lu, 2)
    // the water's own corners: level, whatever the bed below does
    const wp = lp.slice(), wn = new Float32Array(count * 3), lev = new Float32Array(count)
    for (let r = 0, i = 0; r <= rows; r++) for (let c = 0; c <= cols; c++, i++) { const l = levels[at(c, r)]; lev[i] = l; wn[3 * i + 1] = 1; wp[3 * i + 1] = (Number.isNaN(l) ? lp[3 * i + 1] : Y(l)) + 0.4 * K }
    const shareW = { position: new THREE.BufferAttribute(wp, 3), normal: new THREE.BufferAttribute(wn, 3), uv: uvA }
    // Squares in which two waters meet, at a dam: each lies as high as most of its corners say.
    /** Is a square's middle so close to a gated dam that its water is laid by hand? All of the square must lie inside what is laid, a corner that points at the dam too, or a hole stays open. */
    const reachOf = (q: Weir) => Math.max((q.half / PW) * UW * 1.8, (UW / (nx - 1)) * 2.4), crosses = (q: Weir, x: number, z: number) => { const ax = X(q.a[0]), az = Z(q.a[1]), dx = X(q.b[0]) - ax, dz = Z(q.b[1]) - az, l = Math.hypot(dx, dz), u = ((x - ax) * dx + (z - az) * dz) / l; const half = (UW / (nx - 1)) * 0.71, end = l * 0.012 + (q.top ? half : 0); return u > end && u < l - end && Math.abs((x - ax) * dz - (z - az) * dx) / l < reachOf(q) - half }
    const stepAt = (q: number[]) => { const l = q.map((i) => lev[i]).filter((v) => !Number.isNaN(v)); return l.length > 1 && Math.max(...l) - Math.min(...l) > 0.7 ? l : null }, seams: number[] = []
    const wetAt = (u: number, v: number) => G.wet[Math.min(G.wetSize[1] - 1, Math.max(0, Math.floor(v * G.wetSize[1]))) * G.wetSize[0] + Math.min(G.wetSize[0] - 1, Math.max(0, Math.floor(u * G.wetSize[0])))]
    // At a gated dam the lake reaches the gates and the river the foot of the weir, whatever the ten metre picture makes of the dam between: one strip of water on either hand, laid by hand.
    const strips = weirs.flatMap(({ a, b, half }) => {
      const ax = X(a[0]), az = Z(a[1]), bx = X(b[0]), bz = Z(b[1]), l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l, deep = (half / PW) * UW, far = reachOf({ a, b, half }), cell = UW / (nx - 1)
      const levelOf = (s: number) => { const v: number[] = []; for (let k = 1; k < 20; k++) { const x = ax + ux * l * (k / 20) - uz * s * (far + cell), z = az + uz * l * (k / 20) + ux * s * (far + cell), i = Math.round((z / UD + 0.5) * (ny - 1)) * nx + Math.round((x / UW + 0.5) * (nx - 1)); if (!Number.isNaN(levels[i] ?? NaN)) v.push(levels[i]) } v.sort((p, q) => p - q); return v.length ? v[v.length >> 1] : null }
      const one = levelOf(1), two = levelOf(-1), both = one != null && two != null
      // below a barrage the river may lie dry
      return ([[1, one], [-1, two]] as const).flatMap(([s, lv]) => (lv == null ? [] : [{ ax, az, ux, uz, l, s, far, y: Y(lv) + 0.4 * K, from: !both || lv > (one! + two!) / 2 ? deep * 0.45 : 0 }]))
    }), bare = strips.map((q): Bare => [q.ax / K, q.az / K, q.ux, q.uz, q.s, q.l * 0.012 / K, q.l * 0.988 / K, q.far / K])
    const ripple = seaNormal().clone(); ripple.needsUpdate = true
    const tint = new THREE.Color('#456C74')
    const landMat = groundLook(look, undefined, sea), falls = S.structures.flatMap((s) => (s.kind === 'gates' && s.open ? s.open.map(({ bays, wide, long }): Fall => {
      // it begins where the dam's face meets the river, half its depth and a little more below its middle line
      const u = (bays.reduce((a, b) => a + b, 0) / bays.length + 0.5) / s.n, dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], l = Math.hypot(dx, dy), wx = -dy / l, wy = dx / l, m = WM / PW, off = s.depth * 0.5
      return [(s.a[0] + dx * u - PW / 2) * m + wx * off, (s.a[1] + dy * u - PH / 2) * m + wy * off, wx, wy, wide, long]
    }) : [])), waterMat = waterLook(look, ripple, tint, sea, undefined, false, falls, bare)
    const land = new THREE.Group(), water = new THREE.Group()
    /** The pieces of the land and of its roads that have shorter lists for when the model moves (thrift.ts). */
    const pieces: Piece[] = []
    // Which squares of the land hold water, or touch some. The water map is finer than the land's grid, so every one of its
    // dots is asked. Water is laid over these only: over dry land its surface was worked out for each dot and thrown away.
    const damp = new Uint8Array(cols * rows), laid = new Uint8Array(cols * rows)      // `laid`: where a tile's own water lies, and nothing laid by hand
    for (let y = 0, i = 0; y < wh; y++) for (let x = 0; x < ww; x++, i++) if (G.wet[i] > 96) {
      const c = ((x + 0.5) / ww) * cols, r = ((y + 0.5) / wh) * rows
      for (let q = Math.max(0, Math.floor(r - 0.25)); q <= Math.min(rows - 1, Math.floor(r + 0.25)); q++) for (let p = Math.max(0, Math.floor(c - 0.25)); p <= Math.min(cols - 1, Math.floor(c + 0.25)); p++) damp[q * cols + p] = 1
    }
    // Points of the land that no shorter list may move by as much as a dot: those round water, and those under a traced work.
    const exact = new Uint8Array(count), hold = (c: number, r: number) => { if (c >= 0 && r >= 0 && c <= cols && r <= rows) exact[r * (cols + 1) + c] = 1 }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (damp[r * cols + c]) for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]]) hold(c + p, r + q)
    for (const s of S.structures) {
      const line: Px[] = s.kind === 'gates' || s.kind === 'runway' ? [s.a, s.b] : 'items' in s ? s.items.map((q) => [q[0], q[1]] as Px) : s.kind === 'tower' ? [s.at] : s.at
      for (let i = 0; i < line.length; i++) {
        const [ax, ay] = line[i], [bx, by] = line[Math.min(line.length - 1, i + 1)], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 4))
        for (let k = 0; k <= n; k++) { const c = Math.round(((ax + ((bx - ax) * k) / n) / PW) * cols), r = Math.round(((ay + ((by - ay) * k) / n) / PH) * rows); for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) hold(c + p, r + q) }
      }
    }
    for (let ty = 0; ty < TY; ty++) for (let tx = 0; tx < TX; tx++) {
      const c0 = Math.round((cols * tx) / TX), c1 = Math.round((cols * (tx + 1)) / TX), r0 = Math.round((rows * ty) / TY), r1 = Math.round((rows * (ty + 1)) / TY)
      const ix = new Uint32Array((c1 - c0) * (r1 - r0) * 6), wx: number[] = [], box = new THREE.Box3(), v = new THREE.Vector3()
      let k = 0
      // in strips a dozen squares wide, not row by row: a chip remembers the last few corners it worked out, and in a narrow
      // strip the row above is still among them, so each corner is worked out once instead of twice
      for (let s0 = c0; s0 < c1; s0 += 12) for (let r = r0; r < r1; r++) for (let c = s0; c < Math.min(c1, s0 + 12); c++) {
        const a = r * (cols + 1) + c, b = a + 1, e = a + cols + 1, f = e + 1
        ix[k++] = a; ix[k++] = e; ix[k++] = b; ix[k++] = b; ix[k++] = e; ix[k++] = f
        box.expandByPoint(v.fromArray(lp, a * 3)); box.expandByPoint(v.fromArray(lp, f * 3))
        if (!damp[r * cols + c]) continue
        if (weirs.some((q) => crosses(q, (wp[3 * a] + wp[3 * f]) / 2, (wp[3 * a + 2] + wp[3 * f + 2]) / 2))) continue      // `basin` lays the water there
        const l = stepAt([a, b, e, f])
        if (!l) { wx.push(a, e, b, b, e, f); laid[r * cols + c] = 1; continue }
        const top = Math.max(...l), low = Math.min(...l), y = Y(l.filter((v) => v > (top + low) / 2).length * 2 >= l.length ? top : low) + 0.4 * K
        for (const i of [a, e, b, b, e, f]) seams.push(wp[3 * i], y, wp[3 * i + 2])
      }
      const share = { position: posA, normal: norA, uv: uvA }, lists = listsOf(share, [ix, sparse(cols + 1, c0, c1, r0, r1, 2), sparse(cols + 1, c0, c1, r0, r1, 4)], box), m = mesh(lists.geo, landMat, true, true)
      // the water of a tile leaves out the same points as the land under it, so the two stay as they lie
      // A larger square of which `basin` or `seams` lay a part keeps the small ones that are its own: left out whole, it showed the green bed.
      const own = (x: number, y: number) => laid[y * cols + x] === 1
      const wetIn = (c: number, e: number, r: number, b: number) => { let wet = 0, mine = 0; for (let y = r; y < b; y++) for (let x = c; x < e; x++) if (damp[y * cols + x]) { wet++; if (own(x, y)) mine++ } return mine < wet ? 'each' : wet > 0 }
      const pool = wx.length ? listsOf(shareW, [wx, sparse(cols + 1, c0, c1, r0, r1, 2, wetIn, own), sparse(cols + 1, c0, c1, r0, r1, 4, wetIn, own)], box) : null
      const piece: Piece = { lists: together(lists, pool), away: (eye) => awayFrom(box, eye), fault: [0, missed(tops, cols + 1, c0, c1, r0, r1, 2, exact), missed(tops, cols + 1, c0, c1, r0, r1, 4, exact)], now: 0 }
      pieces.push(piece)
      // Its shadow is always that of the whole land. It is kept over many frames, and on the way down a reader would carry along the
      // shadow of a rougher hill than the one he sees.
      m.onBeforeShadow = () => lists.show(0); m.onAfterShadow = () => lists.show(piece.now)
      // What stands on the land is drawn before it: the ground is the dearest thing here to colour in, and where a house hides it
      // the chip then need not.
      m.renderOrder = 3; land.add(m)
      if (pool) { const w = new THREE.Mesh(pool.geo, waterMat); w.receiveShadow = true; w.renderOrder = 1; water.add(w) }
    }
    const pond = (at: number[], mat: THREE.Material, edge?: number[]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(edge ?? new Float32Array((at.length / 3) * 2), 2)); const w = new THREE.Mesh(g, mat); w.receiveShadow = true; w.renderOrder = 1; water.add(w) }
    if (strips.length) {
      const basin: number[] = [], edge: number[] = []
      for (const { ax, az, ux, uz, l, s, far, y, from } of strips) {
        const at = (u: number, v: number) => [ax + ux * l * u - uz * s * v, y, az + uz * l * u + ux * s * v]
        for (let k = 0; k < 24; k++) { const p = at(0.012 + (0.976 * k) / 24, from), q = at(0.012 + (0.976 * (k + 1)) / 24, from), r = at(0.012 + (0.976 * (k + 1)) / 24, far), t = at(0.012 + (0.976 * k) / 24, far); basin.push(...(s > 0 ? [...p, ...t, ...q, ...q, ...t, ...r] : [...p, ...q, ...t, ...q, ...r, ...t])); const [P, Q, R, T] = [[k / 24, 0], [(k + 1) / 24, 0], [(k + 1) / 24, 1], [k / 24, 1]]; edge.push(...(s > 0 ? [P, T, Q, Q, T, R] : [P, Q, T, Q, R, T]).flat()) }
      }
      pond(basin, waterLook(look, ripple, tint, false, undefined, true, falls), edge)
    }
    if (seams.length) pond(seams, waterMat)
    root.add(land, water)
    frames.push((t) => { ripple.offset.set(t * 0.006, t * 0.0087) })
    const sheets = sheetsOf(common.woods)
    stage.pictures.push(sheets.leaves.value, sheets.leans.value)
    const round = G.round && farPhoto ? picture(farPhoto) : null
    let farTrees: Wood[] = [], rimTrees: ReturnType<typeof farLand>['rim'] | null = null
    if (round) {
      // the rim of the land just laid, in order round it: the far land starts on these very points
      const edge: [number, number, number, number][] = [], rim = (c: number, r: number) => { const i = r * (cols + 1) + c; edge.push([lp[3 * i], lp[3 * i + 1], lp[3 * i + 2], wp[3 * i + 1]]) }
      for (let c = 0; c < cols; c++) rim(c, 0)
      for (let r = 0; r < rows; r++) rim(cols, r)
      for (let c = cols; c > 0; c--) rim(c, rows)
      for (let r = rows; r >= 0; r--) rim(0, r)
      const beyond = farLand(G, { look, pic: round, ripple, tint, sea, K, V: K, base: G.base, edge, rings: rich ? 48 : 30, level, sheets, mix: S.trees ?? { broad: 5, airy: 2, old: 2 } })
      root.add(beyond.out); farTrees = beyond.woods; rimTrees = beyond.rim; pieces.push(...beyond.pieces)
    }

    /** Which kind of land lies where: asked for once, by whoever needs it first. */
    let told: Promise<void> | null = kindsMap || !finer ? Promise.resolve() : null
    const kindsHere = () => (told ??= (async () => {
      const im = await finer!.kinds(); if (stage.renderer.getContext().isContextLost()) return
      kindsTex.dispose(); kindsTex.image = im as unknown as HTMLImageElement; kindsTex.needsUpdate = true; await stage.hand([kindsTex])
    })().catch((e) => { told = null; throw e }))
    /** The close looks at land: fetched as soon as the place stands; for a reader who saves data only when he comes down. */
    let sheeted = !!common.land
    const closeLand = async () => {
      if (sheeted || !finer) return
      sheeted = true
      const S3 = finer.sheets, swap = async (t: THREE.DataArrayTexture, get: () => Promise<Grain>) => {
        const g = await get(); if (stage.renderer.getContext().isContextLost()) return
        t.dispose(); t.image = { data: g.data, width: g.size, height: g.size, depth: g.layers }; t.needsUpdate = true; await stage.hand([t])
      }
      try { await Promise.all([kindsHere(), swap(landTex, S3.land), swap(nearTex, S3.near)]); landOn.value = 1; stage.changed(); if (S3.grain) { await swap(grain, S3.grain); stage.changed() } } catch { sheeted = landOn.value > 0 }
    }
    // The full screen opens at once, with pictures as fine as can be told apart from there. Then the full ones take their place while the reader looks round:
    // the far land first, as on a tall screen it fills the most, then the ground, then the close looks at soil. A phone with little memory keeps the
    // small ones and gets only the close looks: they are light, and without them its ground is a blur. Who saves data gets nothing more until he comes down.
    if (finer && stage.mode === 'explore' && level < 2) { if (!savesData()) void closeLand() }
    else if (finer && stage.mode === 'explore') void (async () => {
      const gone = () => stage.renderer.getContext().isContextLost()
      for (const [t, get] of [[round, finer.round], [pic, finer.ground]] as const) {
        if (!t || !get) continue
        const im = await get(), old = t.image as unknown as ImageBitmap
        if (gone()) { im.close(); return }
        t.dispose(); t.image = im as unknown as HTMLImageElement; t.needsUpdate = true; await stage.hand([t]); old.close?.()        // the same texture with a finer picture in it
        stage.changed()
      }
      await closeLand()
    })().catch(() => { /* the small ones stay */ })

    // ------------------------------------------------------------ what stands on the land, tile by tile
    // Nothing is put on or against a traced work: the picture shows its foot bare, and a tree there would hide it.
    const linesOf = (tight: boolean) => keepClear(S.structures, D, tight).map(({ at, near, open }) => ({ at: at.map(([a, b]) => [a / D, b / D] as Px), near, open, box: [Math.min(...at.map((p) => p[0])) / D - near, Math.min(...at.map((p) => p[1])) / D - near, Math.max(...at.map((p) => p[0])) / D + near, Math.max(...at.map((p) => p[1])) / D + near] })), lines = linesOf(false), passLines = linesOf(true)
    const halls = hallsOf(S.structures, D)
    // and no old house is left standing where aircraft now park
    const areas = [...G.areas, ...(S.paving ?? []).map((a) => ({ kind: a.kind, rings: a.rings.map((r) => new Float32Array(r.flatMap(([x, y]) => [x / D, y / D]))) }))]
    const paved = areas.filter((a) => a.kind === 1 || a.kind === 2).map((a) => { const at = Array.from({ length: a.rings[0].length / 2 }, (_, i) => [a.rings[0][2 * i], a.rings[0][2 * i + 1]] as Px), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]); return { at, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } })
    const freeOf = (list: typeof lines) => (x: number, y: number) => {
      for (const { at, near, open, box } of list) {
        if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue
        for (let i = 0; i < at.length - 1; i++) {
          const ax = at[i][0], ay = at[i][1], dx = at[i + 1][0] - ax, dy = at[i + 1][1] - ay, v = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), u = Math.min(1, Math.max(0, v))
          if (open && ((!i && v < 0) || (i === at.length - 2 && v > 1))) continue
          if (Math.hypot(x - ax - dx * u, y - ay - dy * u) < near) return false
        }
      }
      return !halls.some((h) => inside(h, x * D, y * D)) && !paved.some((p) => x > p.box[0] && y > p.box[1] && x < p.box[2] && y < p.box[3] && inside(p.at, x, y))
    }
    const clear = freeOf(lines), passes = freeOf(passLines)
    /** A road that crosses under a bridge runs on. One that runs along it is the bridge's own, and the bridge carries it; and where the deck still climbs from the ground there is no room below it. */
    const decks = S.structures.flatMap((s) => {
      if (s.kind !== 'bridge') return []
      const at = s.at.map(([a, b]) => [a / D, b / D] as Px), far = [0]; for (let i = 1; i < at.length; i++) far.push(far[i - 1] + Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]))
      const all = far[far.length - 1], [r0, r1] = s.ramp ?? [0, 0], up = (f: number) => { const q = Math.min(1, Math.max(0, f)); return q * q * (3 - 2 * q) }
      // its two ends, and the way that leads onto it there
      const ends = ([[at[0], at[1]], [at[at.length - 1], at[at.length - 2]]] as const).map(([e, q]) => { const l = Math.hypot(q[0] - e[0], q[1] - e[1]) || 1; return { x: e[0], y: e[1], ux: (q[0] - e[0]) / l, uy: (q[1] - e[1]) / l } })
      return [{ at, ends, near: s.width / 2 + 9, top: s.top, share: (i: number, u: number) => { const d = far[i] + (far[i + 1] - far[i]) * u; return Math.min(r0 ? up(d / r0) : 1, r1 ? up((all - d) / r1) : 1) } }]
    })
    const under = (x: number, y: number, dx: number, dy: number) => decks.some(({ at, near, top, share }) => at.some(([ax, ay], i) => {
      if (i + 1 >= at.length) return false
      const ex = at[i + 1][0] - ax, ey = at[i + 1][1] - ay, l = Math.hypot(ex, ey) || 1, u = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (l * l)))
      return Math.hypot(x - ax - ex * u, y - ay - ey * u) < near && Math.abs(ex * dx + ey * dy) / l < 0.9 && (top - ground(x * D, y * D)) * share(i, u) > 4.5
    }))
    /** Tiles with a full and a plain shape of the same copies: beyond `NEAR` metres the plain one is drawn, with a quarter of the
     *  triangles. From there a wall round a roof is far thinner than a dot. In a moving frame, with its fewer dots, that is much sooner. */
    const pairs: { full: THREE.Object3D | null; plain: THREE.InstancedMesh; at: THREE.Vector3; r: number; thin: number }[] = [], NEAR = { rest: 1300, moving: 300 }
    /** Many copies of one shape, sorted into tiles. `put` writes where copy i stands and how big it is. `wide`: how large copy i is, in metres; no more than `most` of it counts. */
    const seen = seenBox(), rimmed = homesShade(look)
    const scatter = (n: number, full: THREE.BufferGeometry | null, mat: THREE.Material, wide: (i: number) => number, most: number, spot: (i: number) => [number, number], put: (i: number, out: Float32Array, o: number) => void) => {
      const tile = new Int16Array(n), size = new Int32Array(TX * TY)
      for (let i = 0; i < n; i++) {
        const [x, y] = spot(i)
        if (!clear(x, y)) { tile[i] = -1; continue }
        tile[i] = Math.min(TY - 1, Math.floor((y / HM) * TY)) * TX + Math.min(TX - 1, Math.floor((x / WM) * TX)); size[tile[i]]++
      }
      for (let t = 0; t < TX * TY; t++) {
        if (!size[t]) continue
        const im = new THREE.InstancedMesh(full ?? seen.g, mat, size[t]), a = im.instanceMatrix.array as Float32Array
        let o = 0, large = 0
        for (let i = 0; i < n; i++) if (tile[i] === t) { put(i, a, o); o += 16; large = Math.max(large, wide(i)) }
        const thin = (Math.min(most, large) / 3.5) * K                     // a dot this wide holds too much of a house for its second wall to be seen
        im.castShadow = im.receiveShadow = true
        im.computeBoundingSphere()
        root.add(im)
        if (!full) { seen.casts(im); pairs.push({ full: null, plain: im, at: im.boundingSphere!.center, r: im.boundingSphere!.radius, thin }); continue }
        im.customDepthMaterial = rimmed
        const far = seen.casts(new THREE.InstancedMesh(seen.g, mat, 0))
        far.instanceMatrix = im.instanceMatrix; far.count = im.count; far.boundingSphere = im.boundingSphere
        far.castShadow = far.receiveShadow = true; far.visible = false
        root.add(far); pairs.push({ full: im, plain: far, at: im.boundingSphere!.center, r: im.boundingSphere!.radius, thin })
      }
    }
    const write = (a: Float32Array, o: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn: number) => {
      const c = Math.cos(turn), s = Math.sin(turn)
      a[o] = c * sx; a[o + 1] = 0; a[o + 2] = s * sx; a[o + 3] = 0; a[o + 4] = 0; a[o + 5] = sy; a[o + 6] = 0; a[o + 7] = 0
      a[o + 8] = -s * sz; a[o + 9] = 0; a[o + 10] = c * sz; a[o + 11] = 0; a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1
    }

    // trees: where a wood was thinned to one tree in many, its neighbours are put back at the same spacing
    const spots: TreeSpot[] = []
    {
      const T = G.trees, n = treesFor(T, level), copies = G.far > 6 && level >= 2 ? Math.min(rich ? 4 : 2, Math.round((G.far / 8.5) ** 2)) : 1, mix = S.trees ?? { broad: 5, airy: 2, old: 2 }
      const odd = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }
      // in the order they may be left out again: every beginning of the list is an even sample of the whole
      for (let c = 0; c < copies; c++) for (let i = 0; i < n; i++) {
        const a = odd(i, c + 3) * 6.283, off = c ? G.far * 0.55 * Math.sqrt(odd(i, c + 9)) : 0, x = T.x[i] + Math.cos(a) * off, y = T.y[i] + Math.sin(a) * off
        if (x < 1 || y < 1 || x > WM - 1 || y > HM - 1 || !clear(x, y) || (c && wetAt(x / WM, y / HM) > 112)) continue
        const tall = Math.max(1.6, T.h[i] * (c ? 0.78 + 0.35 * odd(i, c + 5) : 1)), k = odd(i, c + 1), kind = pickKind(tall, k, mix), crown = 2 * (tall * 0.22 + 1.1) * 1.25
        spots.push({ x: mx(x), y: my(x, y) - 0.15 * K, z: mz(y), tall: tall * K, wide: Math.min(1.25, Math.max(0.62, crown / tall / widthOf(kind))), kind, turn: odd(i, c + 2), odd: k })
      }
    }
    const trees = [...plant(root, spots, [TX, TY], [UW, UD], treeMaterials(look, sheets), 26 * K), ...(rimTrees?.(spots.map((s) => s.tall / K)) ?? [])]

    // buildings: at their real place, size and turn; those with a shape of their own keep it
    // the low walls round mapped roofs come last in their list, so that they can be left out where they are thinner than a dot
    let lipped: THREE.BufferGeometry | null = null, lipsFrom = 0
    const roofs: { m: THREE.Object3D; near: THREE.Object3D; far: THREE.Object3D; at: THREE.Vector3; r: number }[] = [], ridges: { m: THREE.Object3D; at: THREE.Vector3; r: number; wide: number }[] = []
    {
      const B = G.homes, n = level >= 2 ? B.n : B.big, tray = rich || (level === 2 && stage.mode === 'explore'), lipOf = (i: number) => (tray ? Math.min(0.85, B.h[i] * 0.2) : 0)
      // One small house in three has a roof with a ridge, and so have long low sheds. Space shows the outline, not the ridge: which house
      // has one is drawn, by the same rule every time.
      const ridgeOf = (i: number) => {
        if (level < 2) return 0
        const long = Math.max(B.w[i], B.d[i]), wide = Math.min(B.w[i], B.d[i]), s = Math.sin(i * 7.13 + 1.7) * 43758.5453, d = s - Math.floor(s)
        if (long > 26 && long > wide * 2.3 && wide > 6.5 && wide < 28 && B.h[i] < 7.5 && d < 0.85) return wide * 0.5 * 0.21
        return B.h[i] < 4.6 && long * wide < 120 && wide > 3 && wide < 9 && d < 0.34 ? wide * 0.5 * (d < 0.15 ? 0.52 : 0.30) : 0
      }
      // The maps of houses were read from pictures by a machine, and it took a row of tanks for one large house. Where a building of ours stands in the middle of it, or lies half over it, it goes.
      const mids = halls.map((h) => [h.reduce((a, q) => a + q[0], 0) / h.length / D, h.reduce((a, q) => a + q[1], 0) / h.length / D] as Px)
      const lost = (i: number) => mids.some(([x, y], k) => { const dx = x - B.x[i], dy = y - B.y[i]; if (Math.hypot(dx, dy) > 160) return false; const c = Math.cos(B.turn[i]), s = Math.sin(B.turn[i]), hw = B.w[i] / 2, hd = B.d[i] / 2; if (Math.abs(dx * c + dy * s) < hw + 2 && Math.abs(dy * c - dx * s) < hd + 2) return true
        let over = 0; for (const a of [-0.8, -0.4, 0, 0.4, 0.8]) for (const b of [-0.8, 0, 0.8]) if (inside(halls[k], (B.x[i] + a * hw * c - b * hd * s) * D, (B.y[i] + a * hw * s + b * hd * c) * D)) over++; return over > 3 })
      const flat: number[] = [], ridged: number[] = []; for (let i = 0; i < n; i++) if (!lost(i)) (ridgeOf(i) ? ridged : flat).push(i)
      const walls = homesLook(look, S.industry)
      // a wide house on a slope stands on a foundation that reaches down to its lowest corner
      const under = (i: number) => { if (B.w[i] * B.d[i] < 90) return 0; const c = Math.cos(B.turn[i]), n = Math.sin(B.turn[i]); let least = 0; const at = my(B.x[i], B.y[i]); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const u = (a * B.w[i]) / 2, v = (b * B.d[i]) / 2; least = Math.min(least, my(B.x[i] + u * c - v * n, B.y[i] + u * n + v * c) - at) } return Math.min(5, -least / K) }
      // The large ones go into tiles of their own: from where a house is three dots wide a tower is ten, and has to keep both walls.
      const sizeOf = (i: number) => Math.max(B.w[i], B.d[i], B.h[i]), apart = (list: number[], each: (part: number[], most: number) => void) => { for (const large of [true, false]) { const part = list.filter((i) => sizeOf(i) > 16 === large); if (part.length) each(part, large ? 60 : 11.5) } }
      apart(flat, (flat, most) => scatter(flat.length, tray ? trayBox() : null, walls, (k) => sizeOf(flat[k]), most, (k) => [B.x[flat[k]], B.y[flat[k]]], (k, a, o) => { const i = flat[k]; const f = under(i); write(a, o, mx(B.x[i]), my(B.x[i], B.y[i]) - (0.6 + f) * K, mz(B.y[i]), B.w[i] * K, (B.h[i] + 0.6 + f + lipOf(i)) * K, B.d[i] * K, B.turn[i]) }))
      if (ridged.length) {
        const eaves = (i: number) => Math.max(2.4, B.h[i] - ridgeOf(i) * 0.5)
        apart(ridged, (ridged, most) => scatter(ridged.length, null, walls, (k) => sizeOf(ridged[k]), most, (k) => [B.x[ridged[k]], B.y[ridged[k]]], (k, a, o) => { const i = ridged[k]; const f = under(i); write(a, o, mx(B.x[i]), my(B.x[i], B.y[i]) - (0.6 + f) * K, mz(B.y[i]), B.w[i] * K, (eaves(i) + 0.6 + f) * K, B.d[i] * K, B.turn[i]) }))
        const shape = ridge(), mat = ridgeLook(look), RX = TX * 2, RY = TY * 2, lists = Array.from({ length: RX * RY * 2 }, () => [] as number[])      // the long sheds after the small houses
        for (const i of ridged) if (clear(B.x[i], B.y[i])) lists[(sizeOf(i) > 16 ? RX * RY : 0) + Math.min(RY - 1, Math.floor((B.y[i] / HM) * RY)) * RX + Math.min(RX - 1, Math.floor((B.x[i] / WM) * RX))].push(i)
        for (const [k, list] of lists.entries()) {
          if (!list.length) continue
          const m = new THREE.InstancedMesh(shape, mat, list.length), a = m.instanceMatrix.array as Float32Array
          list.forEach((i, k) => { const along = B.w[i] >= B.d[i], long = Math.max(B.w[i], B.d[i]), wide = Math.min(B.w[i], B.d[i]); write(a, k * 16, mx(B.x[i]), my(B.x[i], B.y[i]) + (eaves(i) - 0.10) * K, mz(B.y[i]), (long + 0.7) * K, ridgeOf(i) * K, (wide + 1.0) * K, B.turn[i] + (along ? 0 : Math.PI / 2)) })
          m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); root.add(m); ridges.push({ m, at: m.boundingSphere!.center, r: m.boundingSphere!.radius, wide: k < RX * RY ? 7 : 26 })
        }
      }
      // On the larger flat roofs stand a stair room and a water tank, as they do on nearly every house here. They are small and
      // many, so their tiles are a quarter of the size: only those close by are drawn, and only the closest with round tanks.
      if (level >= 2) {
        const RX = TX * 2, RY = TY * 2, near = drum(12), far = drum(6), lists = Array.from({ length: RX * RY }, () => [] as number[])
        for (const i of flat) if (B.w[i] * B.d[i] > 58 && B.w[i] > 5 && B.d[i] > 5 && B.h[i] > 2.8 && B.w[i] * B.d[i] < 900 && clear(B.x[i], B.y[i])) lists[Math.min(RY - 1, Math.floor((B.y[i] / HM) * RY)) * RX + Math.min(RX - 1, Math.floor((B.x[i] / WM) * RX))].push(i)
        const rooms = homesLook(look), tanks = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.55, envMapIntensity: 0.6 }), shade = new THREE.Color()
        for (const list of lists) {
          if (!list.length) continue
          const g = new THREE.Group(), a = seen.casts(new THREE.InstancedMesh(seen.g, rooms, list.length)), t = new THREE.InstancedMesh(near, tanks, list.length), u = new THREE.InstancedMesh(far, tanks, 0), pa = a.instanceMatrix.array as Float32Array, pt = t.instanceMatrix.array as Float32Array, box = new THREE.Box3()
          list.forEach((i, k) => {
            const s = Math.sin(i * 12.9898) * 43758.5453, d = s - Math.floor(s), q = Math.floor(d * 4), sx = q & 1 ? 1 : -1, sz = q & 2 ? 1 : -1, c = Math.cos(B.turn[i]), sn = Math.sin(B.turn[i]), y = my(B.x[i], B.y[i]) + B.h[i] * K
            const at = (u: number, v: number) => [mx(B.x[i] + u * c - v * sn), mz(B.y[i] + u * sn + v * c)] as const
            const [rx, rz] = at(sx * (B.w[i] / 2 - 1.75), sz * (B.d[i] / 2 - 1.95)), [tx, tz] = at(-sx * (B.w[i] / 2 - 1.5), sz * (B.d[i] / 2 - 1.5) * (0.3 + 0.7 * d))
            write(pa, k * 16, rx, y - 0.6 * K, rz, 2.6 * K, 2.95 * K, 3.1 * K, B.turn[i]); const w = (1.0 + d * 0.5) * K; write(pt, k * 16, tx, y + 0.35 * K, tz, w, w * 1.15, w, 0)
            t.setColorAt(k, d < 0.55 ? shade.setRGB(0.022, 0.022, 0.026) : d < 0.8 ? shade.setRGB(0.55, 0.55, 0.52) : shade.setRGB(0.05, 0.10, 0.24)); box.expandByPoint(new THREE.Vector3(rx, y, rz))
          })
          u.instanceMatrix = t.instanceMatrix; u.instanceColor = t.instanceColor; u.count = t.count; u.visible = false
          for (const m of [a, t, u]) { m.castShadow = m.receiveShadow = true; g.add(m) }
          root.add(g); const b = box.getBoundingSphere(new THREE.Sphere()); roofs.push({ m: g, near: t, far: u, at: b.center, r: b.radius })
        }
      }
      const vp: number[] = [], vn: number[] = [], wall: number[] = [], spot: number[] = [], tri: number[] = [], rim2: number[] = []
      for (const s of G.shapes) {
        const k = s.at.length / 2, pts = Array.from({ length: k }, (_, i) => new THREE.Vector2(s.at[2 * i], s.at[2 * i + 1]))
        if (THREE.ShapeUtils.area(pts) < 0) pts.reverse()
        const cx = pts.reduce((a, p) => a + p.x, 0) / k, cy = pts.reduce((a, p) => a + p.y, 0) / k
        // a building we trace ourselves takes the place of the map's outline of it, whichever of the two is the larger
        const own = pts.map((p) => [p.x * D, p.y * D] as Px)
        if (!clear(cx, cy) || halls.some((h) => inside(own, h.reduce((a, q) => a + q[0], 0) / h.length, h.reduce((a, q) => a + q[1], 0) / h.length))) continue
        const y0 = Math.min(...pts.map((p) => my(p.x, p.y))) - 0.5 * K, y1 = Math.max(...pts.map((p) => my(p.x, p.y))) + s.h * K, u = cx / WM, v = cy / HM
        let far = 200
        for (let i = 0; i < k; i++) {
          const a = pts[i], b = pts[(i + 1) % k], l = a.distanceTo(b), nxw = (b.y - a.y) / (l || 1), nzw = -(b.x - a.x) / (l || 1), o = vp.length / 3
          for (const [p, y, d, h] of [[a, y0, far, 0], [b, y0, far + l, 0], [a, y1, far, s.h], [b, y1, far + l, s.h]] as [THREE.Vector2, number, number, number][]) { vp.push(mx(p.x), y, mz(p.y)); vn.push(nxw, 0, nzw); wall.push(d, h, s.h, 9); spot.push(u, v) }
          tri.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); far += l
        }
        // a low wall round the flat roof, as on every house here: outer face, top, inner face
        const lip = s.h > 2.6 ? Math.min(1, 0.45 + s.h * 0.05) : 0
        if (lip && k <= 40) {
          const side = pts.map((p, i) => { const b = pts[(i + 1) % k], l = p.distanceTo(b) || 1; return [(b.y - p.y) / l, -(b.x - p.x) / l] }), y2 = y1 + lip * K, W = 0.24
          const inn = pts.map((p, i) => { const a = side[(i + k - 1) % k], b = side[i], q = 1 + a[0] * b[0] + a[1] * b[1], t = W / Math.max(0.35, q); return new THREE.Vector2(p.x - (a[0] + b[0]) * t, p.y - (a[1] + b[1]) * t) })
          const quad = (c: [THREE.Vector2, number, number, number, number][], nrm: [number, number, number]) => { const o = vp.length / 3; for (const [p, y, d, h, r] of c) { vp.push(mx(p.x), y, mz(p.y)); vn.push(...nrm); wall.push(d, h, s.h, r); spot.push(u, v) } rim2.push(o, o + 2, o + 1, o + 1, o + 2, o + 3) }
          let along = 200
          for (let i = 0; i < k; i++) {
            const a = pts[i], b = pts[(i + 1) % k], ia = inn[i], ib = inn[(i + 1) % k], l = a.distanceTo(b), n = side[i]
            quad([[a, y1, along, s.h, 9], [b, y1, along + l, s.h, 9], [a, y2, along, s.h + lip, 9], [b, y2, along + l, s.h + lip, 9]], [n[0], 0, n[1]])
            quad([[a, y2, 0, 0, 0], [b, y2, 0, 0, 0], [ia, y2, 0, 0, 0], [ib, y2, 0, 0, 0]], [0, 1, 0])
            quad([[ib, y1, along, s.h, 9], [ia, y1, along + l, s.h, 9], [ib, y2, along, s.h + lip, 9], [ia, y2, along + l, s.h + lip, 9]], [-n[0], 0, -n[1]]); along += l
          }
        }
        const o = vp.length / 3
        for (const p of pts) { vp.push(mx(p.x), y1, mz(p.y)); vn.push(0, 1, 0); wall.push(0, 0, s.h, 9); spot.push(u, v) }
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) tri.push(o + a, o + c, o + b)
      }
      if (tri.length) {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(vn, 3))
        g.setAttribute('aWall', new THREE.Float32BufferAttribute(wall, 4)); g.setAttribute('aSpot', new THREE.Float32BufferAttribute(spot, 2)); g.setIndex([...tri, ...rim2]); lipsFrom = tri.length; lipped = g
        const mt = shapesLook(look, S.industry); mt.side = THREE.DoubleSide
        root.add(mesh(g, mt))
      }
    }

    // roads: ribbons that follow the land, minor ones first so a main road lies over its lanes
    {
      const step = Math.max(9, WM / 420), vp: number[] = [], road: number[] = [], side: number[] = [], ends: number[] = []
      // Close by a road keeps every point without which it would leave its true course by a hand's breadth, from afar those
      // that hold it to a metre and a half: a lane over level fields is two points, not one every nine metres.
      const ALL = 0.2, FEW = 1.5, parts = Array.from({ length: TX * TY }, () => ({ all: [] as number[], few: [] as number[], box: new THREE.Box3() })), v = new THREE.Vector3()
      const tileAt = (x: number, y: number) => Math.min(TY - 1, Math.floor((y / HM) * TY)) * TX + Math.min(TX - 1, Math.floor((x / WM) * TX))
      type Point = { x: number; y: number; h: number; far: number; sx: number; sy: number; lift: [number, number] }
      const lay = (run: Point[], kind: number, tile: number, open: [boolean, boolean]) => {
        if (run.length < 2) return
        const from = run[0].far, to = run[run.length - 1].far
        const line = run.map((p) => [p.x, p.y, p.h] as [number, number, number]), keep = worth(line, ALL), o = vp.length / 3, P = parts[tile]
        for (const i of keep) {
          const p = run[i], y = Y(p.h) + (0.12 + Math.max(0, 9 - kind) * 0.02) * K
          for (const s of [-1, 1]) { vp.push(mx(p.x), y, mz(p.y)); road.push(p.far, s, HALF[kind], kind); side.push(p.sx, p.sy, p.lift[s < 0 ? 0 : 1] * K, VERGE[kind]); ends.push(Math.min(open[0] ? p.far - from : 1e3, open[1] ? to - p.far : 1e3)) }
          P.box.expandByPoint(v.set(mx(p.x), y, mz(p.y)))
        }
        const join = (out: number[], a: number, b: number) => { out.push(o + 2 * a, o + 2 * a + 1, o + 2 * b, o + 2 * b, o + 2 * a + 1, o + 2 * b + 1) }
        for (let k = 1; k < keep.length; k++) join(P.all, k - 1, k)
        const few = worth(keep.map((i) => line[i]), FEW); for (let k = 1; k < few.length; k++) join(P.few, few[k - 1], few[k])
      }
      // how many roads come together at a point: a road that ends where no other passes runs out into the land
      const meet = new Map<string, number>(), spotOf = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`
      for (const r of G.roads) for (let i = 0; i < r.at.length; i += 2) { const k = spotOf(r.at[i], r.at[i + 1]); meet.set(k, (meet.get(k) ?? 0) + 1) }
      for (const r of G.roads) {
        if (level < 2 && (r.kind === 7 || r.kind === 8)) continue
        const n = r.at.length / 2, line: Px[] = []
        for (let i = 0; i < n - 1; i++) { const ax = r.at[2 * i], ay = r.at[2 * i + 1], dx = r.at[2 * i + 2] - ax, dy = r.at[2 * i + 3] - ay, c = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step)); for (let k = 0; k < c; k++) line.push([ax + (dx * k) / c, ay + (dy * k) / c]) }
        line.push([r.at[2 * n - 2], r.at[2 * n - 1]])
        const lone = (x: number, y: number) => (meet.get(spotOf(x, y)) ?? 0) < 2 && x > 5 && y > 5 && x < WM - 5 && y < HM - 5
        let far = 0, run: Point[] = [], tile = -1, begun = lone(r.at[0], r.at[1])
        const pointAt = (x: number, y: number, sx: number, sy: number, far: number): Point => {
          const h = ground(x * D, y * D), w = HALF[r.kind] + VERGE[r.kind] * 0.6, lift = (o: number) => Math.max(-w * 0.45, Math.min(w * 0.45, ground((x + sx * o * w) * D, (y + sy * o * w) * D) - h)) // a road leans with the land, but not further than one can drive
          return { x, y, h, far, sx, sy, lift: [lift(-1), lift(1)] }
        }
        // At the end of a bridge the road goes on as its deck: it is cut there on the very line where that begins, and does not run out into the land.
        const joint = (x: number, y: number, out: number, back: number): Px | null => {
          for (const q of decks) for (const e of q.ends) {
            const s0 = (x - e.x) * e.ux + (y - e.y) * e.uy, [ox, oy] = line[Math.min(line.length - 1, Math.max(0, out))], s1 = (ox - e.x) * e.ux + (oy - e.y) * e.uy
            if (back !== out && s0 >= 0 && s1 < 0 && Math.hypot(x - e.x, y - e.y) < q.near + step * 1.5) { const f = s0 / (s0 - s1); return [x + (ox - x) * f, y + (oy - y) * f] }
          }
          return null
        }
        for (let i = 0; i < line.length; i++) {
          const [x, y] = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
          if (i) far += Math.hypot(x - a[0], y - a[1])
          // a road does not run under water or along a bridge we have traced: the bridge carries it
          const wetHere = wetAt(x / WM, y / HM) > 138
          if (wetHere || (!passes(x, y) && !under(x, y, (b[0] - a[0]) / l, (b[1] - a[1]) / l))) {
            const q = wetHere || !run.length ? null : joint(x, y, i - 1, i), last = run[run.length - 1]
            if (q) run.push(pointAt(q[0], q[1], last.sx, last.sy, last.far + Math.hypot(q[0] - last.x, q[1] - last.y)))
            lay(run, r.kind, tile, [begun, !q]); run = []; begun = true; continue
          }
          const sx = -(b[1] - a[1]) / l, sy = (b[0] - a[0]) / l, p = pointAt(x, y, sx, sy, far)
          if (!run.length && i) { const q = joint(a[0], a[1], i, i - 1); if (q) { run.push(pointAt(q[0], q[1], sx, sy, far - Math.hypot(q[0] - x, q[1] - y))); begun = false } }
          if (run.length) {
            // every stretch belongs to the tile its middle lies in, and a road is cut where it passes from one to the next
            const q = run[run.length - 1], here = tileAt((q.x + x) / 2, (q.y + y) / 2)
            if (run.length > 1 && here !== tile) { lay(run, r.kind, tile, [begun, false]); run = [q]; begun = false }
            tile = here
          }
          run.push(p)
        }
        lay(run, r.kind, tile, [begun, lone(r.at[2 * n - 2], r.at[2 * n - 1])])
      }
      const mt = roadsLook(look), wide = Math.max(...HALF) * K
      mt.side = THREE.DoubleSide; mt.forceSinglePass = true                    // a ribbon has nothing behind it: once is enough
      const share = { position: new THREE.Float32BufferAttribute(vp, 3), normal: new THREE.Float32BufferAttribute(vp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3), aRoad: new THREE.Float32BufferAttribute(road, 4), aSide: new THREE.Float32BufferAttribute(side, 4), aEnd: new THREE.Float32BufferAttribute(ends, 1) }
      for (const P of parts) {
        if (!P.all.length) continue
        const box = P.box.expandByScalar(wide), lists = listsOf(share, [P.all, P.few], box), m = new THREE.Mesh(lists.geo, mt)
        pieces.push({ lists, away: (eye) => awayFrom(box, eye), fault: [0, FEW * K], now: 0 })
        m.receiveShadow = true; m.renderOrder = 2; root.add(m)
      }
    }

    const site: Site = { stage, root, look, K, V: K, T: K, X, Z, Y, ground, wetAt, sea: Y(seaLevel) + 0.4 * K, px, py, D, frames, low: [], close: [], heaps: [] }
    layPaving(site, areas, WM)
    buildWorks(site, S.structures)

    // ------------------------------------------------------------ the camera and the labels
    const [x0, y0, x1, y1] = S.view.box
    let lo = Infinity; for (const [a, b] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1], [(x0 + x1) / 2, (y0 + y1) / 2]]) lo = Math.min(lo, Y(ground(a, b)))
    const box = new THREE.Box3(new THREE.Vector3(X(x0), lo, Z(y0)), new THREE.Vector3(X(x1), Math.max(lo + 0.05, Y(S.view.top)), Z(y1)))
    // Where shadows are looked at: all of the land from high up, only the ground ahead for a reader standing on it. For him they reach
    // some 330 metres: beyond that there are none, and a dam that stood half inside and half outside showed the border.
    const ahead = new THREE.Vector3(), aim = new THREE.Vector3(), most = heights.reduce((a, h) => Math.max(a, h), -Infinity) - G.base
    sunFrom(stage, sunAz, sunUp, Math.hypot(UW, UD) / 2, () => {
      const c = stage.camera, floorAt = Y(ground(Math.min(PW, Math.max(0, px(c.position.x))), Math.min(PH, Math.max(0, py(c.position.z))))), over = Math.max(1.5 * K, c.position.y - floorAt)
      ahead.set(0, 0, -1).transformDirection(c.matrixWorld)
      const hit = ahead.y < -0.015 ? over / -ahead.y : 1e9, reach = Math.min(hit * 1.7, over * 13 + 190 * K), flat = Math.hypot(ahead.x, ahead.z) || 1
      const go = Math.min(hit * flat, reach * 0.55); aim.set(c.position.x + (ahead.x / flat) * go, floorAt, c.position.z + (ahead.z / flat) * go)
      return { at: aim, r: reach * 0.8 + 12 * K, tall: Math.min(most, 260) * K + 60 * K }
    })
    /** The spot so many metres along the traced line that passes nearest to a pin. */
    const onLine = (at: Px, far: number): Px | undefined => {
      let best = Infinity, line: Px[] = [], seg = 0, k = 0
      for (const q of S.structures) {
        const l = q.kind === 'gates' || q.kind === 'runway' ? [q.a, q.b] : 'at' in q && q.kind !== 'slab' && q.kind !== 'hall' && q.kind !== 'tower' ? q.at : null
        for (let i = 0; l && i + 1 < l.length; i++) {
          const [ax, ay] = l[i], dx = l[i + 1][0] - ax, dy = l[i + 1][1] - ay, u = Math.min(1, Math.max(0, ((at[0] - ax) * dx + (at[1] - ay) * dy) / (dx * dx + dy * dy))), d = Math.hypot(at[0] - ax - dx * u, at[1] - ay - dy * u)
          if (d < best) { best = d; line = l; seg = i; k = u }
        }
      }
      let left = Math.abs(far) * D, i = seg, p: Px = [line[seg][0] + (line[seg + 1][0] - line[seg][0]) * k, line[seg][1] + (line[seg + 1][1] - line[seg][1]) * k]
      for (const step = far < 0 ? -1 : 1; ;) {
        const q = line[step > 0 ? i + 1 : i], l = q && Math.hypot(q[0] - p[0], q[1] - p[1])
        if (!q) return p
        if (l >= left) return [p[0] + ((q[0] - p[0]) * left) / l, p[1] + ((q[1] - p[1]) * left) / l]
        left -= l; p = q; i += step
      }
    }
    const anchors = S.pins.map((p) => ({ ...p, from: p.along != null ? onLine(p.at, p.along) : p.from })).map((p) => ({ id: p.id, x: X(p.at[0]), y: Y(ground(...p.at) + p.up), z: Z(p.at[1]), off: p.off, face: p.face, from: p.from && ([X(p.from[0]), Z(p.from[1])] as [number, number]), look: p.look && ([X(p.look[0]), Y(ground(...p.look) + 2), Z(p.look[1])] as [number, number, number]) }))
    const ARRIVE = 6, FX = 97, FY = 73, floorY = new Float32Array(FX * FY)
    for (let r = 0; r < FY; r++) for (let c = 0; c < FX; c++) floorY[r * FX + c] = Y(ground((c / (FX - 1)) * PW, (r / (FY - 1)) * PH))

    /** Where houses stand, three metres to a square, so a reader on foot is never put inside one and never walks through a wall. */
    const homesMap = () => {
      const hx = Math.min(2400, Math.round(WM / 3)), hy = Math.round(hx * 0.75), c = document.createElement('canvas'); c.width = hx; c.height = hy
      const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D, u = hx / WM, H = G.homes; g.fillStyle = '#fff'
      const box = (x: number, y: number, w: number, d: number, turn: number) => { g.save(); g.translate(x * u, y * u); g.rotate(turn); g.fillRect((-w / 2 - 0.8) * u, (-d / 2 - 0.8) * u, (w + 1.6) * u, (d + 1.6) * u); g.restore() }
      for (let i = 0; i < H.n; i++) box(H.x[i], H.y[i], H.w[i], H.d[i], H.turn[i])
      for (const s of S.structures) if (s.kind === 'blocks') for (const [x, y, w, d, , turn] of s.items) box(x / D, y / D, w, d, (-turn * Math.PI) / 180)
      for (const s of G.shapes) { g.beginPath(); for (let i = 0; i + 1 < s.at.length; i += 2) g.lineTo(s.at[i] * u, s.at[i + 1] * u); g.closePath(); g.fill() }
      const px4 = g.getImageData(0, 0, hx, hy).data, bits = new Uint8Array(Math.ceil((hx * hy) / 8))
      for (let i = 0; i < hx * hy; i++) if (px4[i * 4 + 3] > 90) bits[i >> 3] |= 1 << (i & 7)
      return { nx: hx, ny: hy, bits }
    }

    /** Where nothing grows: roads, roofs, paving and the work itself, painted once on a small map of the place. */
    const barren = () => {
      const w = rich ? 2048 : 1024, h = w * 0.75, u = w / WM, c = document.createElement('canvas'); c.width = w; c.height = h
      const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = g.strokeStyle = '#000'; g.lineCap = g.lineJoin = 'round'
      const path = (r: ArrayLike<number>) => { g.beginPath(); for (let i = 0; i < r.length; i += 2) g.lineTo(r[i] * u, r[i + 1] * u) }
      for (const r of G.roads) { g.lineWidth = Math.max(1, (HALF[r.kind] * 2 + 1.4) * u); path(r.at); g.stroke() }
      for (let i = 0; i < G.homes.n; i++) { const H = G.homes; g.save(); g.translate(H.x[i] * u, H.y[i] * u); g.rotate(H.turn[i]); g.fillRect((-H.w[i] / 2 - 1) * u, (-H.d[i] / 2 - 1) * u, (H.w[i] + 2) * u, (H.d[i] + 2) * u); g.restore() }
      for (const s of G.shapes) { path(s.at); g.fill() }
      g.lineWidth = 12 * u                                                // nothing grows against a paved edge or a wall either
      for (const a of areas) if (a.kind !== 3) { path(a.rings[0]); g.closePath(); g.fill(); g.stroke() }
      for (const l of lines) { g.lineWidth = Math.max(1, l.near * 2 * u); path(l.at.flat()); g.stroke() }
      g.lineWidth = 16 * u
      for (const s of S.structures) if (s.kind === 'slab') { path(s.at.flatMap(([a, b]) => [a / D, b / D])); g.closePath(); g.fill(); g.stroke() }
      for (const h2 of halls) { path(h2.flatMap(([a, b]) => [a / D, b / D])); g.closePath(); g.fill(); g.stroke() }
      return c
    }

    /** Before each drawing: what the reader is near to decides what is worth drawing. */
    let asked = false, cover: ReturnType<typeof groundCover> | null = null, crowns: Crowns | null = null
    const front = new THREE.Vector3()
    stage.beforeRender = (dot) => {
      const c = stage.camera, over = Math.max(1.2 * K, c.position.y - Y(ground(Math.min(PW, Math.max(0, px(c.position.x))), Math.min(PH, Math.max(0, py(c.position.z))))))
      if (lipped) lipped.setDrawRange(0, dot && over > 420 * K ? lipsFrom : Infinity)
      // the closest thing the eye can hold moves with the height of the camera: near things stay whole, far ones do not flicker
      const nearest = Math.min(0.5, Math.max(0.22 * K, over * 0.14))
      if (Math.abs(nearest / c.near - 1) > 0.04) { c.near = nearest; c.updateProjectionMatrix() }
      const near = (dot ? NEAR.moving : NEAR.rest) * K
      // a stair room is three metres across: it is drawn for as long as it is more than a few dots
      const rooms = Math.min(1300, dot ? 0.85 / dot : 1300) * K
      for (const p of pairs) {
        const away = c.position.distanceTo(p.at) - p.r, close = !!p.full && away < near
        if (p.full) { p.full.visible = close; p.plain.visible = !close }
        // from here on its houses are three or four dots across, and one wall is enough
        p.plain.geometry = away * dot > p.thin ? seen.small : seen.g
      }
      // a ridge goes when its roof is four dots wide, and not before: a shed whose roof turned flat at the first touch was seen from afar
      for (const r of ridges) r.m.visible = c.position.distanceTo(r.at) - r.r < Math.min(2600, dot ? r.wide / 4 / dot : 2600) * K
      for (const r of roofs) { const away = c.position.distanceTo(r.at) - r.r; r.m.visible = away < rooms; r.near.visible = away < (dot ? 60 : 420) * K; r.far.visible = !r.near.visible }
      choose(pieces, c.position, dot)
      for (const m of site.low) m.visible = over < 260 * K
      for (const p of site.close) { p.o.visible = c.position.distanceTo(p.at) - p.r < p.to * K; if (p.far) p.far.visible = !p.o.visible }
      // a stone of a few dots shows no more than its light and its dark side
      const still = (2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2))) / stage.renderer.domElement.height
      for (const h of site.heaps) {
        const dots = h.wide / (Math.max(1e-4, c.position.distanceTo(h.at) - h.r) * (dot || still)), form = Math.max(0, (dots > (dot ? 7 : 5) ? 0 : dots > (dot ? 3 : 2) ? 1 : 2) + h.forms.length - 3)
        h.forms.forEach((m, i) => { m.visible = i === form })
      }
      // While it moves, a wood far off makes do with half its trees: each is a few dots there, and the ground under them is as dark as they are. Trees that stand alone all stay.
      for (const t of trees) t.g.instanceCount = dot && Math.max(0, c.position.distanceTo(t.at) - t.r) * dot * FAR_TREE > t.tall ? t.keep : t.n
      // the woods beyond the place hide a tree that is too small or seen from too high (trees.ts, farWoods): whole groves of them are not even asked
      for (const t of farTrees) { const d = c.position.distanceTo(t.at); t.m.visible = d - t.r < 4900 * K && (d + t.r) * 0.17 > c.position.y - t.top }
      // the wide ring of bushes lies where the reader looks, no further off than he can make one out
      ahead.set(0, 0, -1).transformDirection(c.matrixWorld)
      const go = Math.min(ahead.y < -0.02 ? (over / -ahead.y) * Math.hypot(ahead.x, ahead.z) : 1e9, 700 * K), flat = Math.hypot(ahead.x, ahead.z) || 1
      front.set(c.position.x + (ahead.x / flat) * go, 0, c.position.z + (ahead.z / flat) * go)
      c.updateMatrixWorld(); if (cover) cover.reach(over / K, c, front)
      ring.soft.value = dot ? 0.4 : 1
      if (crowns) crowns.update(c.position, over, dot ? crowns.most.moving : crowns.most.rest)
      if (closer && !asked && over < 1250 * K) {
        // the reader is coming down: sharper trees, a sharper sky, bushes and grass are worth fetching now
        asked = true
        void closeLand()
        void closer().then(async (q) => {
          const gone = () => stage.renderer.getContext().isContextLost()
          if (gone()) return
          // Each new picture is with the chip, and each new program made, before anything is drawn with it: the reader is
          // on the way down, and a pause here would be felt more than anywhere else.
          const [pic2, nor2] = pairOf(q.woods), sky2 = stage.renderer.capabilities.maxTextureSize >= q.sky.width ? heaven(q.sky) : null
          await stage.hand([pic2, nor2, ...(sky2 ? [sky2] : [])])
          if (gone()) return
          sharpen(sheets, pic2, nor2)
          if (sky2) sky.set(sky2)
          stage.changed()
          await kindsHere()
          if (gone()) return
          const free = barren(), dots = readDots(pic.image as unknown as ImageBitmap, true), clear2 = readDots(free), kinds = readDots(kindsTex.image as unknown as ImageBitmap)
          // a browser that will not hand out the dots of a picture shows the measured trees, and nothing between them
          if (!dots || !clear2 || !kinds) return
          const scans = level >= 2 ? await loadStones(small) : null, rock = scans && { light: layers(scans[0], 4, true), way: layers(scans[1], 4, false), far: layers(scans[2], 1, false) }
          if (rock) await stage.hand([rock.light, rock.way, rock.far])
          if (gone()) return
          const walls2 = rock && scanned(site, rock)
          if (walls2) { await stage.prepare(walls2.one); if (gone()) return; walls2.put() }
          const solids = solidsOf(S.structures, { X, Z, Y, K, ground, D }), sides = S.structures.some((s) => s.kind === 'bank' && s.look === 'earth') ? sidesOf(solids) : null
          const land = { dots, free: clear2, kinds, wet: { w: G.wetSize[0], h: G.wetSize[1], data: G.wet }, high: { nx, ny, data: Float32Array.from(heights, (m) => Y(m)) } }, grown = groundCover(look, sheets, land, sides, q.grass, level, S.trees ?? { broad: 5, airy: 2, old: 2 }, rock)
          await stage.prepare(grown.out)
          if (gone()) return
          cover = grown; root.add(cover.out); stage.changed()
          if (level < 2) return
          // and last the trees right round the reader, leaf by leaf
          const files = await loadCrowns(small)
          if (gone()) return
          const made = createCrowns(look, files, ring, spots, grown.sown, land, level)
          await stage.hand(made.pictures)
          made.show(true); await stage.prepare(made.out); made.show(false)
          if (gone()) return
          crowns = made; root.add(made.out); stage.changed()
        }).catch(() => { asked = false })
      }
    }
    return {
      floor: { w: UW, d: UD, nx: FX, ny: FY, y: floorY, solids: solidsOf(S.structures, { X, Z, Y, K, ground, D }), shut: halls.map((h) => h.flatMap(([a, b]) => [X(a), Z(b)])), ...(stage.mode === 'explore' ? { homes: homesMap() } : {}) },
      metre: K,
      // It arrives with one slow turn, there and back, and ends exactly as its baked picture shows it. Then it rests.
      settles: ARRIVE,
      frame: (t) => {
        const a = stage.camera.aspect, turn = t < ARRIVE ? Math.sin((t / ARRIVE) * Math.PI) ** 2 * 0.05 : 0
        if (a > 1.5) fitObject(stage, box, S.view.az + turn, S.view.el + (params.compact ? 0.08 : a > 1.6 ? -0.05 : 0.06), { x: 0.03, top: 0.05, bottom: 0.03 })
        // filling a whole phone, the works stand above the buttons at the foot of the screen, not under them
        else fitTall(stage, box, S.view.az + turn, S.view.el + 0.06, { over: Math.min(0.55, (1.5 - a) * 0.45), top: 0.05, bottom: a < 0.85 ? 0.5 : 0.05 })
        for (const f of frames) f(t)
      },
      anchors: () => anchors,
    }
  }
}
