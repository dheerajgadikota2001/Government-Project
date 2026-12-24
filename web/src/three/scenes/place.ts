import * as THREE from 'three'
import type { Builder } from '../View3D'
import type { Pack } from '../pack'
import { mergeGeometries, mesh } from '../kit'
import { fitObject, fitTall } from './common'
import { seaNormal } from './ripple'
import { groundLook, homesLook, homesShade, roadsLook, shapesLook, waterLook, type Shared } from './place-looks'
import { breatheIn, makeSky } from './air'
import { farLand } from './far-land'
import { buildWorks, hallsOf, inside, keepClear, layPaving, type Px, type Site, type Structure, solidsOf } from './place-works'
import { groundCover, pairOf, pickKind, plant, sharpen, sheetsOf, treeMaterials, treesFor, widthOf, type Mix, type TreeSpot, type Wood } from './trees'
import type { Close, Common } from './shared'
import { awayFrom, choose, listsOf, missed, sparse, worth, together, type Piece } from './thrift'
import { sunFrom } from '../core'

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

/** A tree of fewer dots than this is one of many to the eye. */
const FAR_TREE = 7

/** How wide a road is, half of it, in metres, by its kind in the pack. */
const HALF = [11, 5.5, 4.5, 4, 3.5, 2.5, 2.3, 2.1, 1.6, 2.6, 6]

export function makePlace(G: Pack, S: Place, photo: ImageBitmap | HTMLImageElement, common: Common, farPhoto: ImageBitmap | null, closer?: () => Promise<Close>, finer?: { round: (() => Promise<ImageBitmap>) | null; ground: () => Promise<ImageBitmap> }): Builder<PlaceParams> {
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
    const { nx, ny, heights } = G
    /** The land's height in metres at a picture dot. */
    const ground = (px: number, py: number) => {
      const fx = Math.min(nx - 1.001, Math.max(0, (px / PW) * (nx - 1))), fy = Math.min(ny - 1.001, Math.max(0, (py / PH) * (ny - 1)))
      const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0, i = y0 * nx + x0
      return heights[i] * (1 - ax) * (1 - ay) + heights[i + 1] * ax * (1 - ay) + heights[i + nx] * (1 - ax) * ay + heights[i + nx + 1] * ax * ay
    }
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
    const shore = new THREE.DataTexture(G.wet, G.wetSize[0], G.wetSize[1], THREE.RedFormat)
    shore.minFilter = shore.magFilter = THREE.LinearFilter; shore.unpackAlignment = 1; shore.needsUpdate = true
    const grain = new THREE.DataArrayTexture(common.grain.data, common.grain.size, common.grain.size, common.grain.layers)
    grain.format = THREE.RGBAFormat; grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.magFilter = THREE.LinearFilter
    grain.generateMipmaps = true; grain.anisotropy = rich ? 8 : 2; grain.needsUpdate = true
    stage.pictures.push(grain)
    const look: Shared = { pic, shore, grain: { value: grain }, grainOn: { value: 1 }, sunny: stage.sunny, K, V: K, WM, dot: stage.dot, fine: stage.fine }

    // ------------------------------------------------------------ the air and the sky
    breatheIn(scene, K)
    const sky = makeSky(null, sunAz, P.dark)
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
    const landMat = groundLook(look)
    const wetAt = (u: number, v: number) => G.wet[Math.min(G.wetSize[1] - 1, Math.max(0, Math.floor(v * G.wetSize[1]))) * G.wetSize[0] + Math.min(G.wetSize[0] - 1, Math.max(0, Math.floor(u * G.wetSize[0])))]
    const ripple = seaNormal().clone(); ripple.needsUpdate = true
    const sea = G.base <= 1 && S.structures.some((s) => s.kind === 'slab'), tint = new THREE.Color('#456C74')
    const waterMat = waterLook(look, ripple, tint, sea)
    const land = new THREE.Group(), water = new THREE.Group()
    /** The pieces of the land and of its roads that have shorter lists for when the model moves (thrift.ts). */
    const pieces: Piece[] = []
    // Which squares of the land hold water, or touch some. The water map is finer than the land's grid, so every one of its
    // dots is asked. Water is laid over these only: over dry land its surface was worked out for each dot and thrown away.
    const damp = new Uint8Array(cols * rows), [ww, wh] = G.wetSize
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
        if (damp[r * cols + c]) wx.push(a, e, b, b, e, f)
      }
      const share = { position: posA, normal: norA, uv: uvA }, lists = listsOf(share, [ix, sparse(cols + 1, c0, c1, r0, r1, 2), sparse(cols + 1, c0, c1, r0, r1, 4)], box), m = mesh(lists.geo, landMat, true, true)
      // the water of a tile leaves out the same points as the land under it, so the two stay as they lie
      const wetIn = (c: number, e: number, r: number, b: number) => { for (let y = r; y < b; y++) for (let x = c; x < e; x++) if (damp[y * cols + x]) return true; return false }
      const pool = wx.length ? listsOf(share, [wx, sparse(cols + 1, c0, c1, r0, r1, 2, wetIn), sparse(cols + 1, c0, c1, r0, r1, 4, wetIn)], box) : null
      const piece: Piece = { lists: together(lists, pool), away: (eye) => awayFrom(box, eye), fault: [0, missed(tops, cols + 1, c0, c1, r0, r1, 2, exact), missed(tops, cols + 1, c0, c1, r0, r1, 4, exact)], now: 0 }
      pieces.push(piece)
      // Its shadow is always that of the whole land. It is kept over many frames, and on the way down a reader would carry along the
      // shadow of a rougher hill than the one he sees.
      m.onBeforeShadow = () => lists.show(0); m.onAfterShadow = () => lists.show(piece.now)
      // What stands on the land is drawn before it: the ground is the dearest thing here to colour in, and where a house hides it
      // the chip then need not.
      m.renderOrder = 3; land.add(m)
      if (pool) { const w = new THREE.Mesh(pool.geo, waterMat); w.position.y = 0.4 * K; w.receiveShadow = true; w.renderOrder = 1; water.add(w) }
    }
    root.add(land, water)
    frames.push((t) => { ripple.offset.set(t * 0.006, t * 0.0087) })
    const sheets = sheetsOf(common.woods)
    stage.pictures.push(sheets.leaves.value, sheets.leans.value)
    const round = G.round && farPhoto ? picture(farPhoto) : null
    let farTrees: Wood[] = []
    if (round) {
      // the rim of the land just laid, in order round it: the far land starts on these very points
      const edge: [number, number, number][] = [], rim = (c: number, r: number) => { const i = r * (cols + 1) + c; edge.push([lp[3 * i], lp[3 * i + 1], lp[3 * i + 2]]) }
      for (let c = 0; c < cols; c++) rim(c, 0)
      for (let r = 0; r < rows; r++) rim(cols, r)
      for (let c = cols; c > 0; c--) rim(c, rows)
      for (let r = rows; r >= 0; r--) rim(0, r)
      const beyond = farLand(G, { look, pic: round, ripple, tint, sea, K, V: K, base: G.base, edge, rings: rich ? 48 : 30, level, sheets, mix: S.trees ?? { broad: 5, airy: 2, old: 2 } })
      root.add(beyond.out); farTrees = beyond.woods; pieces.push(...beyond.pieces)
    }

    // On a phone the full screen opens at once, with the pictures its card already has. Then the full ones take their
    // place, the far land first: on a tall screen it fills the most. A light phone, or one that saves data, keeps the small ones.
    if (finer && stage.mode === 'explore' && level >= 2) void (async () => {
      for (const [t, get] of [[round, finer.round], [pic, finer.ground]] as const) {
        if (!t || !get) continue
        const im = await get(), old = t.image as unknown as ImageBitmap
        if (stage.renderer.getContext().isContextLost()) { im.close(); return }
        t.dispose(); t.image = im as unknown as HTMLImageElement; t.needsUpdate = true; await stage.hand([t]); old.close?.()        // the same texture with a finer picture in it
        stage.changed()
      }
    })().catch(() => { /* the small ones stay */ })

    // ------------------------------------------------------------ what stands on the land, tile by tile
    // Nothing is put on or against a traced work: the picture shows its foot bare, and a tree there would hide it.
    const lines = keepClear(S.structures, D).map(({ at, near }) => ({ at: at.map(([a, b]) => [a / D, b / D] as Px), near, box: [Math.min(...at.map((p) => p[0])) / D - near, Math.min(...at.map((p) => p[1])) / D - near, Math.max(...at.map((p) => p[0])) / D + near, Math.max(...at.map((p) => p[1])) / D + near] }))
    const halls = hallsOf(S.structures)
    // and no old house is left standing where aircraft now park
    const areas = [...G.areas, ...(S.paving ?? []).map((a) => ({ kind: a.kind, rings: a.rings.map((r) => new Float32Array(r.flatMap(([x, y]) => [x / D, y / D]))) }))]
    const paved = areas.filter((a) => a.kind === 1 || a.kind === 2).map((a) => { const at = Array.from({ length: a.rings[0].length / 2 }, (_, i) => [a.rings[0][2 * i], a.rings[0][2 * i + 1]] as Px), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]); return { at, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } })
    const clear = (x: number, y: number) => {
      for (const { at, near, box } of lines) {
        if (x < box[0] || y < box[1] || x > box[2] || y > box[3]) continue
        for (let i = 0; i < at.length - 1; i++) {
          const ax = at[i][0], ay = at[i][1], dx = at[i + 1][0] - ax, dy = at[i + 1][1] - ay, u = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
          if (Math.hypot(x - ax - dx * u, y - ay - dy * u) < near) return false
        }
      }
      return !halls.some((h) => inside(h, x * D, y * D)) && !paved.some((p) => x > p.box[0] && y > p.box[1] && x < p.box[2] && y < p.box[3] && inside(p.at, x, y))
    }
    /** Tiles with a full and a plain shape of the same copies: beyond `NEAR` metres the plain one is drawn, with a quarter of the
     *  triangles. From there a wall round a roof is far thinner than a dot. In a moving frame, with its fewer dots, that is much sooner. */
    const pairs: { full: THREE.Object3D | null; plain: THREE.InstancedMesh; at: THREE.Vector3; r: number }[] = [], NEAR = { rest: 1300, moving: 300 }
    /** Many copies of one shape, sorted into tiles. `put` writes where copy i stands and how big it is. */
    const seen = seenBox(), rimmed = homesShade(look)
    const scatter = (n: number, full: THREE.BufferGeometry | null, mat: THREE.Material, spot: (i: number) => [number, number], put: (i: number, out: Float32Array, o: number) => void) => {
      const tile = new Int16Array(n), size = new Int32Array(TX * TY)
      for (let i = 0; i < n; i++) {
        const [x, y] = spot(i)
        if (!clear(x, y)) { tile[i] = -1; continue }
        tile[i] = Math.min(TY - 1, Math.floor((y / HM) * TY)) * TX + Math.min(TX - 1, Math.floor((x / WM) * TX)); size[tile[i]]++
      }
      for (let t = 0; t < TX * TY; t++) {
        if (!size[t]) continue
        const im = new THREE.InstancedMesh(full ?? seen.g, mat, size[t]), a = im.instanceMatrix.array as Float32Array
        let o = 0
        for (let i = 0; i < n; i++) if (tile[i] === t) { put(i, a, o); o += 16 }
        im.castShadow = im.receiveShadow = true
        im.computeBoundingSphere()
        root.add(im)
        if (!full) { seen.casts(im); pairs.push({ full: null, plain: im, at: im.boundingSphere!.center, r: im.boundingSphere!.radius }); continue }
        im.customDepthMaterial = rimmed
        const far = seen.casts(new THREE.InstancedMesh(seen.g, mat, 0))
        far.instanceMatrix = im.instanceMatrix; far.count = im.count; far.boundingSphere = im.boundingSphere
        far.castShadow = far.receiveShadow = true; far.visible = false
        root.add(far); pairs.push({ full: im, plain: far, at: im.boundingSphere!.center, r: im.boundingSphere!.radius })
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
    const trees = plant(root, spots, [TX, TY], [UW, UD], treeMaterials(look, sheets))

    // buildings: at their real place, size and turn; those with a shape of their own keep it
    const roofs: { m: THREE.Object3D; near: THREE.Object3D; far: THREE.Object3D; at: THREE.Vector3; r: number }[] = []
    {
      const B = G.homes, n = level >= 2 ? B.n : B.big, tray = rich || (level === 2 && stage.mode === 'explore'), lipOf = (i: number) => (tray ? Math.min(0.85, B.h[i] * 0.2) : 0)
      if (n) scatter(n, tray ? trayBox() : null, homesLook(look, S.industry), (i) => [B.x[i], B.y[i]], (i, a, o) => write(a, o, mx(B.x[i]), my(B.x[i], B.y[i]) - 0.6 * K, mz(B.y[i]), B.w[i] * K, (B.h[i] + 0.6 + lipOf(i)) * K, B.d[i] * K, B.turn[i]))
      // On the larger flat roofs stand a stair room and a water tank, as they do on nearly every house here. They are small and
      // many, so their tiles are a quarter of the size: only those close by are drawn, and only the closest with round tanks.
      if (level >= 2) {
        const RX = TX * 2, RY = TY * 2, near = drum(12), far = drum(6), lists = Array.from({ length: RX * RY }, () => [] as number[])
        for (let i = 0; i < n; i++) if (B.w[i] * B.d[i] > 58 && B.w[i] > 5 && B.d[i] > 5 && B.h[i] > 2.8 && B.w[i] * B.d[i] < 900 && clear(B.x[i], B.y[i])) lists[Math.min(RY - 1, Math.floor((B.y[i] / HM) * RY)) * RX + Math.min(RX - 1, Math.floor((B.x[i] / WM) * RX))].push(i)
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
      const vp: number[] = [], vn: number[] = [], wall: number[] = [], spot: number[] = [], tri: number[] = []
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
        const o = vp.length / 3
        for (const p of pts) { vp.push(mx(p.x), y1, mz(p.y)); vn.push(0, 1, 0); wall.push(0, 0, s.h, 9); spot.push(u, v) }
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(pts, [])) tri.push(o + a, o + c, o + b)
      }
      if (tri.length) {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(vn, 3))
        g.setAttribute('aWall', new THREE.Float32BufferAttribute(wall, 4)); g.setAttribute('aSpot', new THREE.Float32BufferAttribute(spot, 2)); g.setIndex(tri)
        const mt = shapesLook(look, S.industry); mt.side = THREE.DoubleSide
        root.add(mesh(g, mt))
      }
    }

    // roads: ribbons that follow the land, minor ones first so a main road lies over its lanes
    {
      const step = Math.max(9, WM / 420), vp: number[] = [], road: number[] = [], side: number[] = []
      // Close by a road keeps every point without which it would leave its true course by a hand's breadth, from afar those
      // that hold it to a metre and a half: a lane over level fields is two points, not one every nine metres.
      const ALL = 0.2, FEW = 1.5, parts = Array.from({ length: TX * TY }, () => ({ all: [] as number[], few: [] as number[], box: new THREE.Box3() })), v = new THREE.Vector3()
      const tileAt = (x: number, y: number) => Math.min(TY - 1, Math.floor((y / HM) * TY)) * TX + Math.min(TX - 1, Math.floor((x / WM) * TX))
      type Point = { x: number; y: number; h: number; far: number; sx: number; sy: number }
      const lay = (run: Point[], kind: number, tile: number) => {
        if (run.length < 2) return
        const line = run.map((p) => [p.x, p.y, p.h] as [number, number, number]), keep = worth(line, ALL), o = vp.length / 3, P = parts[tile]
        for (const i of keep) {
          const p = run[i], y = Y(p.h) + (0.12 + Math.max(0, 9 - kind) * 0.02) * K
          for (const s of [-1, 1]) { vp.push(mx(p.x), y, mz(p.y)); road.push(p.far, s, HALF[kind], kind); side.push(p.sx, p.sy) }
          P.box.expandByPoint(v.set(mx(p.x), y, mz(p.y)))
        }
        const join = (out: number[], a: number, b: number) => { out.push(o + 2 * a, o + 2 * a + 1, o + 2 * b, o + 2 * b, o + 2 * a + 1, o + 2 * b + 1) }
        for (let k = 1; k < keep.length; k++) join(P.all, k - 1, k)
        const few = worth(keep.map((i) => line[i]), FEW); for (let k = 1; k < few.length; k++) join(P.few, few[k - 1], few[k])
      }
      for (const r of G.roads) {
        if (level < 2 && (r.kind === 7 || r.kind === 8)) continue
        const n = r.at.length / 2, line: Px[] = []
        for (let i = 0; i < n - 1; i++) { const ax = r.at[2 * i], ay = r.at[2 * i + 1], dx = r.at[2 * i + 2] - ax, dy = r.at[2 * i + 3] - ay, c = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step)); for (let k = 0; k < c; k++) line.push([ax + (dx * k) / c, ay + (dy * k) / c]) }
        line.push([r.at[2 * n - 2], r.at[2 * n - 1]])
        let far = 0, run: Point[] = [], tile = -1
        for (let i = 0; i < line.length; i++) {
          const [x, y] = line[i], a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
          if (i) far += Math.hypot(x - a[0], y - a[1])
          // a road does not run under water or along a bridge we have traced: the bridge carries it
          if (wetAt(x / WM, y / HM) > 138 || !clear(x, y)) { lay(run, r.kind, tile); run = []; continue }
          const p: Point = { x, y, h: ground(x * D, y * D), far, sx: -(b[1] - a[1]) / l, sy: (b[0] - a[0]) / l }
          if (run.length) {
            // every stretch belongs to the tile its middle lies in, and a road is cut where it passes from one to the next
            const q = run[run.length - 1], here = tileAt((q.x + x) / 2, (q.y + y) / 2)
            if (run.length > 1 && here !== tile) { lay(run, r.kind, tile); run = [q] }
            tile = here
          }
          run.push(p)
        }
        lay(run, r.kind, tile)
      }
      const mt = roadsLook(look), wide = Math.max(...HALF) * K
      mt.side = THREE.DoubleSide; mt.forceSinglePass = true                    // a ribbon has nothing behind it: once is enough
      const share = { position: new THREE.Float32BufferAttribute(vp, 3), normal: new THREE.Float32BufferAttribute(vp.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3), aRoad: new THREE.Float32BufferAttribute(road, 4), aSide: new THREE.Float32BufferAttribute(side, 2) }
      for (const P of parts) {
        if (!P.all.length) continue
        const box = P.box.expandByScalar(wide), lists = listsOf(share, [P.all, P.few], box), m = new THREE.Mesh(lists.geo, mt)
        pieces.push({ lists, away: (eye) => awayFrom(box, eye), fault: [0, FEW * K], now: 0 })
        m.receiveShadow = true; m.renderOrder = 2; root.add(m)
      }
    }

    const site: Site = { stage, root, look, K, V: K, T: K, X, Z, Y, ground, wetAt, px, py, D, frames, low: [], heaps: [] }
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
      const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace
      return t
    }

    /** Before each drawing: what the reader is near to decides what is worth drawing. */
    let asked = false, cover: ReturnType<typeof groundCover> | null = null
    const eye = { value: new THREE.Vector3() }, front = { value: new THREE.Vector3() }
    stage.beforeRender = (dot) => {
      const c = stage.camera, over = Math.max(1.2 * K, c.position.y - Y(ground(Math.min(PW, Math.max(0, px(c.position.x))), Math.min(PH, Math.max(0, py(c.position.z))))))
      // the closest thing the eye can hold moves with the height of the camera: near things stay whole, far ones do not flicker
      const nearest = Math.min(0.5, Math.max(0.22 * K, over * 0.14))
      if (Math.abs(nearest / c.near - 1) > 0.04) { c.near = nearest; c.updateProjectionMatrix() }
      const near = (dot ? NEAR.moving : NEAR.rest) * K
      // a stair room is three metres across: it is drawn for as long as it is more than a few dots
      const rooms = Math.min(1300, dot ? 0.85 / dot : 1300) * K
      for (const p of pairs) {
        const away = c.position.distanceTo(p.at) - p.r, close = !!p.full && away < near
        if (p.full) { p.full.visible = close; p.plain.visible = !close }
        // most houses are some ten metres across: from here on that is three dots
        p.plain.geometry = away * dot > 3.3 * K ? seen.small : seen.g
      }
      for (const r of roofs) { const away = c.position.distanceTo(r.at) - r.r; r.m.visible = away < rooms; r.near.visible = away < (dot ? 60 : 420) * K; r.far.visible = !r.near.visible }
      choose(pieces, c.position, dot)
      for (const m of site.low) m.visible = over < 260 * K
      // a stone of a few dots shows no more than its light and its dark side
      const still = (2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2))) / stage.renderer.domElement.height
      for (const h of site.heaps) {
        const dots = h.wide / (Math.max(1e-4, c.position.distanceTo(h.at) - h.r) * (dot || still)), form = Math.max(0, (dots > (dot ? 7 : 5) ? 0 : dots > (dot ? 3 : 2) ? 1 : 2) + h.forms.length - 3)
        h.forms.forEach((m, i) => { m.visible = i === form })
      }
      // While it moves, a wood far off makes do with half its trees: each is a few dots there, and the ground under them is as dark as they are.
      for (const t of trees) t.g.instanceCount = dot && Math.max(0, c.position.distanceTo(t.at) - t.r) * dot * FAR_TREE > t.tall ? Math.ceil(t.n / 2) : t.n
      // the woods beyond the place hide a tree that is too small or seen from too high (trees.ts, farWoods): whole groves of them are not even asked
      for (const t of farTrees) { const d = c.position.distanceTo(t.at); t.m.visible = d - t.r < 4900 * K && (d + t.r) * 0.17 > c.position.y - t.top }
      eye.value.copy(c.position)
      // the wide ring of bushes lies where the reader looks, no further off than he can make one out
      ahead.set(0, 0, -1).transformDirection(c.matrixWorld)
      const go = Math.min(ahead.y < -0.02 ? (over / -ahead.y) * Math.hypot(ahead.x, ahead.z) : 1e9, 700 * K), flat = Math.hypot(ahead.x, ahead.z) || 1
      front.value.set(c.position.x + (ahead.x / flat) * go, 0, c.position.z + (ahead.z / flat) * go)
      if (cover) cover.reach(over / K)
      if (closer && !asked && over < 620 * K) {
        // the reader is coming down: sharper trees, a sharper sky, bushes and grass are worth fetching now
        asked = true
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
          const high = new THREE.DataTexture(Float32Array.from(heights, (m) => Y(m)), nx, ny, THREE.RedFormat, THREE.FloatType); high.needsUpdate = true
          const grown = groundCover(look, sheets, { high, free: barren(), eye, ahead: front }, q.grass, level)
          await stage.prepare(grown.out)
          if (gone()) return
          cover = grown; root.add(cover.out); stage.changed()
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
