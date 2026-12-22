import * as THREE from 'three'
import type { Builder } from '../View3D'
import { mats, mergeGeometries, mesh, rand } from '../kit'
import { colorTex, normalTex } from '../textures'
import { boundsOf, fitObject } from './common'
import { facade, groundShader, houseGeo, seaNormal } from './land'
import { fitShadow, shadowFloor, useSky } from '../core'

// A work standing on its own real ground: a dam, a port, a reservoir, a city.
//
// WHERE EVERY PIECE COMES FROM
//  - The ground is the newest clear satellite picture of the place (Copernicus Sentinel-2, public/space), so what is
//    built and what is bare is as it was on that day. Nothing is painted on it.
//  - The land's shape is the Copernicus elevation model, surveyed 2011 to 2015. Water lies flat at its own shore.
//  - Water moves where the satellite's infrared says water. Trees and houses stand where ESA's land cover map has them
//    (places/<slug>.ts, made by scripts/make_places.py). They are symbols, larger than life.
//  - The structures are traced by hand from the picture, dot by dot (places/structures.ts). Their place and length are
//    the picture's; how high they stand is drawn, not measured.
// Heights are stretched by `vert` so a bank ten metres high can be seen on a piece of land seven kilometres wide. The
// note under the model says all of this in one line. The share of work a paper prints is said in words beside it: this
// model shows the place, not a percentage.

export type Px = [number, number]
export type PlaceGround = { slug: string; picture: string; date: string; width: number; nx: number; ny: number; base: number; dm: string; water: string; trees: string; houses: string }
type Six = [x: number, y: number, w: number, d: number, h: number, turn: number]
export type Structure =
  /** A long bank or wall: `crest` metres wide on top, its top at `top` metres above the sea. */
  | { kind: 'bank'; at: Px[]; crest: number; top: number; slope: number; look: 'rock' | 'earth' | 'concrete'; road?: boolean; smooth?: boolean; berm?: boolean; head?: boolean }
  | { kind: 'slab'; at: Px[]; top: number; look: 'quay' }
  | { kind: 'gates'; a: Px; b: Px; n: number; top: number; depth: number }
  | { kind: 'bridge'; at: Px[]; width: number; top: number; step: number }
  | { kind: 'blocks'; look: 'tower' | 'shed' | 'plain'; items: Six[] }
  | { kind: 'tanks'; items: [x: number, y: number, r: number, h: number][] }
  | { kind: 'boats'; items: [x: number, y: number, len: number, turn: number][] }
export type Place = {
  vert: number
  view: { az: number; el: number; box: [number, number, number, number]; top: number }
  structures: Structure[]
  pins: { id: string; at: Px; up: number }[]
}
export type PlaceParams = { compact?: boolean }

const UW = 16, UD = 12          // the picture is 16 model units wide and 12 deep
const PW = 1200, PH = 900       // its size in dots
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export function makePlace(G: PlaceGround, S: Place): Builder<PlaceParams> {
  return (stage, params) => {
    const { scene, palette: P } = stage
    const M = mats(P)
    const root = new THREE.Group()
    scene.add(root)
    const rich = stage.level >= 3
    stage.camera.fov = 26
    stage.camera.near = 0.05
    stage.camera.far = 900
    stage.renderer.toneMappingExposure = 0.92
    stage.sun.intensity = 2.7
    stage.sun.shadow.bias = -0.0001
    stage.sun.shadow.normalBias = 0.004
    void useSky(stage, 42, 215).then(() => { stage.scene.environmentIntensity = 0.17 })

    // ------------------------------------------------------------ the frame: picture dots and metres to model units
    const K = UW / G.width, V = K * S.vert
    const X = (px: number) => (px / PW - 0.5) * UW
    const Z = (py: number) => (py / PH - 0.5) * UD
    const Y = (m: number) => (m - G.base) * V
    const nx = G.nx, ny = G.ny
    const raw = bytes(G.dm), heights = new Float32Array(nx * ny)
    for (let i = 0; i < heights.length; i++) heights[i] = G.base + (raw[2 * i] | (raw[2 * i + 1] << 8)) / 10
    /** The land's height in metres at a picture dot. */
    const ground = (px: number, py: number) => {
      const fx = Math.min(nx - 1.001, Math.max(0, (px / PW) * (nx - 1))), fy = Math.min(ny - 1.001, Math.max(0, (py / PH) * (ny - 1)))
      const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0, h = (x: number, y: number) => heights[y * nx + x]
      return h(x0, y0) * (1 - ax) * (1 - ay) + h(x0 + 1, y0) * ax * (1 - ay) + h(x0, y0 + 1) * (1 - ax) * ay + h(x0 + 1, y0 + 1) * ax * ay
    }
    const px = (x: number) => (x / UW + 0.5) * PW, py = (z: number) => (z / UD + 0.5) * PH
    const time = { value: 0 }
    const frames: ((t: number) => void)[] = []

    // ------------------------------------------------------------ the land
    const landGeo = new THREE.PlaneGeometry(UW, UD, nx - 1, ny - 1)
    landGeo.rotateX(-Math.PI / 2)
    const pos = landGeo.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) pos.setY(i, Y(heights[i]))
    landGeo.computeVertexNormals()
    const picture = new THREE.TextureLoader().load(G.picture, () => stage.render())
    picture.colorSpace = THREE.SRGBColorSpace
    picture.anisotropy = stage.renderer.capabilities.getMaxAnisotropy()
    const landMat = new THREE.MeshStandardMaterial({ map: picture, roughness: 0.95, metalness: 0, envMapIntensity: 0.6 })
    groundShader(landMat, normalTex('ground'), time)
    root.add(mesh(landGeo, landMat, false, true))

    // ------------------------------------------------------------ the water: the same surface, a hair higher, only where the satellite sees water
    const mask = new THREE.TextureLoader().load(G.water, (t) => { paintEdges(t.image as HTMLImageElement); stage.render() })
    const ripple = seaNormal().clone(); ripple.needsUpdate = true; ripple.repeat.set(8, 6)
    const waterMat = new THREE.MeshStandardMaterial({
      color: P.dark ? '#5E8089' : '#6F939B', roughness: 0.24, metalness: 0.05, normalMap: ripple, normalScale: new THREE.Vector2(0.3, 0.3),
      alphaMap: mask, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 2.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    const water = new THREE.Mesh(landGeo.clone().translate(0, 0.004, 0), waterMat)
    water.receiveShadow = true
    water.renderOrder = 1
    root.add(water)
    frames.push((t) => { ripple.offset.set(t * 0.0042, t * 0.0061); time.value = t })

    // ------------------------------------------------------------ the cut sides of the stand: soil under land, water under water
    const BASE = -0.42
    const edgePts: Px[] = []
    const run = (a: Px, b: Px, n: number) => { for (let i = 0; i < n; i++) edgePts.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]) }
    run([0, PH], [PW, PH], nx - 1); run([PW, PH], [PW, 0], ny - 1); run([PW, 0], [0, 0], nx - 1); run([0, 0], [0, PH], ny - 1)
    const ev: number[] = [], ec: number[] = [], ei: number[] = [], soil = new THREE.Color(P.dark ? '#5A4636' : '#94745A')
    edgePts.push(edgePts[0])
    edgePts.forEach(([a, b], i) => {
      ev.push(X(a), Y(ground(a, b)), Z(b), X(a), BASE, Z(b))
      ec.push(soil.r, soil.g, soil.b, soil.r * 0.7, soil.g * 0.7, soil.b * 0.7)
      if (i) { const k = (i - 1) * 2; ei.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
    })
    const edgeGeo = new THREE.BufferGeometry()
    edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(ev, 3))
    edgeGeo.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3))
    edgeGeo.setIndex(ei); edgeGeo.computeVertexNormals()
    root.add(mesh(edgeGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }), false, false))
    function paintEdges(img: HTMLImageElement) {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
      const g = c.getContext('2d'); if (!g) return
      g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data, sea = new THREE.Color('#4C6F78'), col = edgeGeo.attributes.color as THREE.BufferAttribute
      edgePts.forEach(([a, b], i) => {
        const x = Math.min(c.width - 1, Math.round((a / PW) * c.width)), y = Math.min(c.height - 1, Math.round((b / PH) * c.height))
        if (d[(y * c.width + x) * 4] < 128) return
        col.setXYZ(i * 2, sea.r, sea.g, sea.b); col.setXYZ(i * 2 + 1, sea.r * 0.55, sea.g * 0.55, sea.b * 0.55)
      })
      col.needsUpdate = true
    }
    const slab = mesh(new THREE.BoxGeometry(UW + 0.02, 0.12, UD + 0.02), M.plinth, false, true)
    slab.position.y = BASE - 0.06
    root.add(slab)
    const floor = shadowFloor(90, P.dark ? 0.35 : 0.15); floor.position.y = BASE - 0.13; floor.userData.noFit = true; root.add(floor)

    // ------------------------------------------------------------ trees and houses, where the land cover map has them
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), col = new THREE.Color()
    const spots = (s: string) => { const b = bytes(s), out: { x: number; y: number; c: [number, number, number]; r: number }[] = []; for (let i = 0; i + 7 < b.length; i += 8) out.push({ x: ((b[i] | (b[i + 1] << 8)) / 65535) * PW, y: ((b[i + 2] | (b[i + 3] << 8)) / 65535) * PH, c: [b[i + 4], b[i + 5], b[i + 6]], r: b[i + 7] / 255 }); return out }
    // On a wider piece of land the symbols are smaller, so a village still reads as many houses and not as a heap.
    const small = Math.min(1, Math.max(0.56, K / 0.0022))
    // Nothing is put on or against a structure: the picture shows its foot bare, and a tree there would hide it.
    const lines = S.structures.flatMap((s) => (s.kind === 'bank' || s.kind === 'bridge') ? [{ at: s.at, near: (s.kind === 'bank' ? s.crest / 2 + 60 : 40) * K + 0.1 }] : s.kind === 'gates' ? [{ at: [s.a, s.b], near: 60 * K + 0.08 }] : [])
    const clear = (x: number, y: number) => {
      const cx = X(x), cz = Z(y)
      return lines.every(({ at, near }) => { for (let i = 0; i < at.length - 1; i++) {
        const ax = X(at[i][0]), az = Z(at[i][1]), dx = X(at[i + 1][0]) - ax, dz = Z(at[i + 1][1]) - az
        const u = Math.min(1, Math.max(0, ((cx - ax) * dx + (cz - az) * dz) / (dx * dx + dz * dz)))
        if (Math.hypot(cx - ax - dx * u, cz - az - dz * u) < near) return false
      } return true })
    }
    const treeAt = spots(G.trees).filter((t) => clear(t.x, t.y)), houseAt = spots(G.houses).filter((t) => clear(t.x, t.y))
    if (treeAt.length) {
      const lobe = (r: number, x: number, y: number, z: number) => { const g = new THREE.IcosahedronGeometry(r, 0).toNonIndexed(); g.scale(1, 1.15, 1); g.translate(x, y, z); return g }
      const crown = rich ? mergeGeometries([lobe(1, 0, 1, 0), lobe(0.68, 0.55, 0.72, 0.35)])! : lobe(1, 0, 1, 0)
      crown.computeVertexNormals()
      const trees = new THREE.InstancedMesh(crown, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true, envMapIntensity: 0.5 }), treeAt.length)
      treeAt.forEach((t, i) => {
        const r = (0.034 + t.r * 0.03) * small
        e.set(0, t.r * 40, 0); q.setFromEuler(e)
        m4.compose(pv.set(X(t.x), Y(ground(t.x, t.y)) - r * 0.25, Z(t.y)), q, sv.set(r, r * (0.95 + rand(i, 3) * 0.5), r)); trees.setMatrixAt(i, m4)
        // the picture's own green, lifted a little: seen from above a crown is mostly its own shadow
        col.setRGB(Math.min(1, (t.c[0] / 255) * 1.08 + 0.02), Math.min(1, (t.c[1] / 255) * 1.12 + 0.03), Math.min(1, (t.c[2] / 255) * 0.98), THREE.SRGBColorSpace)
        trees.setColorAt(i, col)
      })
      trees.castShadow = trees.receiveShadow = true
      root.add(trees)
    }
    const house = houseGeo()
    const houseMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.5 })
    const homes = (list: { x: number; y: number; w: number; d: number; h: number; turn: number; c: [number, number, number] }[]) => {
      if (!list.length) return
      const im = new THREE.InstancedMesh(house, houseMat, list.length)
      list.forEach((b, i) => {
        e.set(0, b.turn, 0); q.setFromEuler(e)
        m4.compose(pv.set(X(b.x), Y(ground(b.x, b.y)) - 0.003, Z(b.y)), q, sv.set(b.w, b.h, b.d)); im.setMatrixAt(i, m4)
        im.setColorAt(i, col.setRGB(b.c[0], b.c[1], b.c[2], THREE.SRGBColorSpace))
      })
      im.castShadow = im.receiveShadow = true
      root.add(im)
    }
    homes(houseAt.map((h, i) => {
      const s = (0.05 + h.r * 0.03) * small, lift = (v: number) => Math.min(1, 0.52 + (v / 255) * 0.56)
      return { x: h.x, y: h.y, w: s, d: s * (0.8 + rand(i, 5) * 0.5), h: s * (0.55 + rand(i, 9) * 0.45), turn: 0.2 + Math.round(h.r * 3) * 0.4, c: [lift(h.c[0]), lift(h.c[1]), lift(h.c[2])] }
    }))

    // ------------------------------------------------------------ the structures
    const earth = new THREE.MeshStandardMaterial({ map: colorTex('#BFAF97', 0.12, 1, 7), normalMap: normalTex('rock'), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.98, envMapIntensity: 0.45 })
    const stone = new THREE.MeshStandardMaterial({ map: colorTex('#B3A899', 0.18, 1, 9), normalMap: normalTex('rock'), normalScale: new THREE.Vector2(1, 1), roughness: 1, envMapIntensity: 0.45 })
    const concrete = new THREE.MeshStandardMaterial({ map: colorTex('#E3DDD0', 0.06, 1, 3), normalMap: normalTex('fine'), normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.88, envMapIntensity: 0.45 })
    const track = new THREE.MeshStandardMaterial({ color: '#E2D3B8', roughness: 0.95, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
    const steel = new THREE.MeshStandardMaterial({ color: '#7C95A5', roughness: 0.45, metalness: 0.5 })
    const LOOK = { earth, rock: stone, concrete }

    /** Evenly spaced points along a traced line, corners kept when it is not a curve. */
    const trace = (at: Px[], smooth?: boolean) => {
      const v = at.map(([a, b]) => new THREE.Vector3(X(a), 0, Z(b)))
      if (smooth && v.length > 2) { const c = new THREE.CatmullRomCurve3(v, false, 'centripetal'); return c.getSpacedPoints(Math.max(8, Math.round(c.getLength() / 0.12))) }
      const out: THREE.Vector3[] = []
      for (let i = 0; i < v.length - 1; i++) { const n = Math.max(1, Math.round(v[i].distanceTo(v[i + 1]) / 0.16)); for (let k = 0; k < n; k++) out.push(v[i].clone().lerp(v[i + 1], k / n)) }
      out.push(v[v.length - 1]); return out
    }
    const sideways = (p: THREE.Vector3[], i: number) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = new THREE.Vector3().subVectors(b, a).normalize(); return new THREE.Vector3(-d.z, 0, d.x) }
    /** A surface swept along a line between two offsets and heights. */
    const strip = (p: THREE.Vector3[], o0: (i: number) => number, y0: (i: number) => number, o1: (i: number) => number, y1: (i: number) => number, tile = 0.22) => {
      const vs: number[] = [], uv: number[] = [], ix: number[] = []
      let run = 0
      p.forEach((c, i) => {
        const n = sideways(p, i); if (i) run += c.distanceTo(p[i - 1])
        const a = o0(i), b = o1(i)
        vs.push(c.x + n.x * a, y0(i), c.z + n.z * a, c.x + n.x * b, y1(i), c.z + n.z * b)
        uv.push(run / tile, a / tile, run / tile, b / tile + Math.abs(y1(i) - y0(i)) / tile)
        if (i) { const k = (i - 1) * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3) }
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
      return g
    }
    const boulders: { x: number; y: number; z: number; r: number; k: number }[] = []

    for (const s of S.structures) {
      if (s.kind === 'bank') {
        const p = trace(s.at, s.smooth)
        const top = Y(s.top), foot = p.map((c) => Math.min(top - 0.004, Y(ground(px(c.x), py(c.z))) - 0.012))
        // the slopes run out in true metres while heights are stretched, so a bank keeps the width the picture shows
        const rise = p.map((_, i) => (top - foot[i]) / V)
        const half = (s.crest / 2) * K
        const parts: THREE.BufferGeometry[] = [strip(p, () => -half, () => top, () => half, () => top)]
        for (const side of [1, -1]) {
          const cut = s.berm ? 0.5 : 1, ledge = s.berm ? 9 * K : 0
          const o = (i: number, f: number, l: number) => side * (half + rise[i] * s.slope * K * f + l)
          const yAt = (i: number, f: number) => top - (top - foot[i]) * f
          const face = (a: [number, number], b: [number, number]) => side > 0 ? strip(p, (i) => o(i, a[0], a[1]), (i) => yAt(i, a[0]), (i) => o(i, b[0], b[1]), (i) => yAt(i, b[0])) : strip(p, (i) => o(i, b[0], b[1]), (i) => yAt(i, b[0]), (i) => o(i, a[0], a[1]), (i) => yAt(i, a[0]))
          parts.push(face([0, 0], [cut, 0]))
          if (s.berm) parts.push(face([cut, 0], [cut, ledge]), face([cut, ledge], [1, ledge]))
          if (s.look === 'rock') p.forEach((c, i) => {
            const n = sideways(p, i), per = rich ? 9 : 4
            for (let k = 0; k < per; k++) { const f = rand(i * 9 + k, side + 4), w = rand(i * 5 + k, side + 8) - 0.5, off = side * (half + rise[i] * s.slope * K * f); boulders.push({ x: c.x + n.x * off + w * 0.12, y: yAt(i, f), z: c.z + n.z * off + (rand(i + k, side + 2) - 0.5) * 0.12, r: 0.007 + rand(i * 3 + k, 6) * 0.009, k: rand(i * 7 + k, 12) }) }
          })
        }
        const g = mergeGeometries(parts)!
        root.add(mesh(g, LOOK[s.look], true, true))
        if (s.road) root.add(mesh(strip(p, () => -half * 0.55, () => top + 0.002, () => half * 0.55, () => top + 0.002), track, false, true))
        if (s.head) {
          const c = p[p.length - 1], h = top - foot[p.length - 1], r0 = half * 1.9, r1 = r0 + rise[p.length - 1] * s.slope * K
          const cone = mesh(new THREE.CylinderGeometry(r0, r1, h, 24), stone); cone.position.set(c.x, top - h / 2, c.z); root.add(cone)
          for (let k = 0; k < 70; k++) { const a = rand(k, 41) * Math.PI * 2, f = rand(k, 43), r = r0 + (r1 - r0) * f; boulders.push({ x: c.x + Math.cos(a) * r, y: top - h * f, z: c.z + Math.sin(a) * r, r: 0.008 + rand(k, 45) * 0.009, k: rand(k, 47) }) }
          const light = mesh(new THREE.CylinderGeometry(0.007, 0.011, 0.075, 8), M.white); light.position.set(c.x, top + 0.037, c.z); root.add(light)
        }
      } else if (s.kind === 'slab') {
        const lo = Math.min(...s.at.map(([a, b]) => Y(ground(a, b)))) - 0.02, top = Y(s.top)
        const shape = new THREE.Shape(s.at.map(([a, b]) => new THREE.Vector2(X(a), -Z(b))))
        const g = new THREE.ExtrudeGeometry(shape, { depth: top - lo, bevelEnabled: false }); g.rotateX(-Math.PI / 2); g.translate(0, lo, 0)
        const uv = g.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3)
        root.add(mesh(g, concrete))
        // rubber fenders along the two long sides, where ships lie
        const fender = new THREE.BoxGeometry(0.012, 0.03, 0.012), list: THREE.Vector3[] = []
        const n = s.at.length
        for (const [i, j] of [[0, n - 1], [1, 2]] as const) for (let k = 0; k <= 30; k++) list.push(new THREE.Vector3(THREE.MathUtils.lerp(X(s.at[i][0]), X(s.at[j][0]), k / 30), top - 0.016, THREE.MathUtils.lerp(Z(s.at[i][1]), Z(s.at[j][1]), k / 30)))
        const im = new THREE.InstancedMesh(fender, new THREE.MeshStandardMaterial({ color: '#3B3C40', roughness: 0.9 }), list.length)
        list.forEach((v, i) => im.setMatrixAt(i, m4.makeTranslation(v.x, v.y, v.z))); root.add(im)
      } else if (s.kind === 'gates') {
        const a = new THREE.Vector3(X(s.a[0]), 0, Z(s.a[1])), b = new THREE.Vector3(X(s.b[0]), 0, Z(s.b[1]))
        const L = a.distanceTo(b), bay = L / s.n, turn = -Math.atan2(b.z - a.z, b.x - a.x)
        const g = new THREE.Group(); g.position.copy(a).lerp(b, 0.5); g.rotation.y = turn; root.add(g)
        const floorY = Math.min(Y(ground(...s.a)), Y(ground(...s.b)), Y(ground((s.a[0] + s.b[0]) / 2 - 8, (s.a[1] + s.b[1]) / 2 + 40))) - 0.01
        const top = Y(s.top), hgt = top - floorY, dep = s.depth * K
        const piers = new THREE.InstancedMesh(new THREE.BoxGeometry(bay * 0.2, hgt, dep), concrete, s.n + 1)
        const hoists = new THREE.InstancedMesh(new THREE.BoxGeometry(bay * 0.3, hgt * 0.09, dep * 0.16), M.white, s.n + 1)
        const doors = new THREE.InstancedMesh(new THREE.CylinderGeometry(hgt * 0.42, hgt * 0.42, bay * 0.8, 14, 1, true, Math.PI * 0.16, Math.PI * 0.42), steel, s.n)
        steel.side = THREE.DoubleSide
        const lie = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)), none = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1)
        for (let i = 0; i <= s.n; i++) {
          const x = -L / 2 + i * bay
          piers.setMatrixAt(i, m4.compose(pv.set(x, floorY + hgt / 2, 0), none, one))
          hoists.setMatrixAt(i, m4.compose(pv.set(x, top + hgt * 0.09, -dep * 0.2), none, one))
          if (i < s.n) doors.setMatrixAt(i, m4.compose(pv.set(x + bay / 2, floorY + hgt * 0.56, dep * 0.2), lie, one))
        }
        for (const im of [piers, hoists, doors]) { im.castShadow = im.receiveShadow = true; g.add(im) }
        const weir = mesh(new THREE.BoxGeometry(L, hgt * 0.34, dep * 0.8), concrete); weir.position.set(0, floorY + hgt * 0.17, 0)
        const deck = mesh(new THREE.BoxGeometry(L + bay, hgt * 0.045, dep * 0.34), concrete); deck.position.set(0, top + hgt * 0.02, dep * 0.22)
        const deck2 = mesh(new THREE.BoxGeometry(L + bay, hgt * 0.04, dep * 0.2), concrete); deck2.position.set(0, top + hgt * 0.15, -dep * 0.2)
        g.add(weir, deck, deck2)
      } else if (s.kind === 'bridge') {
        const p = trace(s.at), top = Y(s.top), half = (s.width / 2) * K, thick = 0.018
        root.add(mesh(mergeGeometries([strip(p, () => -half, () => top, () => half, () => top), strip(p, () => half, () => top, () => half, () => top - thick), strip(p, () => -half, () => top - thick, () => -half, () => top), strip(p, () => half, () => top - thick, () => -half, () => top - thick)])!, concrete))
        root.add(mesh(strip(p, () => -half * 0.8, () => top + 0.002, () => half * 0.8, () => top + 0.002), M.asphalt, false, true))
        const every = Math.max(1, Math.round((s.step * K) / 0.16)), feet = p.filter((_, i) => i % every === 0)
        const im = new THREE.InstancedMesh(new THREE.BoxGeometry(half * 1.2, 1, 0.012), concrete, feet.length)
        feet.forEach((c, i) => { const lo = Y(ground(px(c.x), py(c.z))) - 0.02, n = sideways(p, Math.min(p.length - 1, i * every)); e.set(0, -Math.atan2(n.z, n.x), 0); q.setFromEuler(e); im.setMatrixAt(i, m4.compose(pv.set(c.x, (top - thick + lo) / 2, c.z), q, sv.set(1, top - thick - lo, 1))) })
        im.castShadow = true; root.add(im)
      } else if (s.kind === 'blocks') {
        if (s.look === 'tower') {
          const skin = new THREE.MeshStandardMaterial({ map: facade(), roughness: 0.7 }), roof = new THREE.MeshStandardMaterial({ color: '#E9E5DD', roughness: 0.9 })
          const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0)
          const im = new THREE.InstancedMesh(box, [skin, skin, roof, roof, skin, skin], s.items.length)
          s.items.forEach(([x, y, w, d, h, turn], i) => { e.set(0, THREE.MathUtils.degToRad(turn), 0); q.setFromEuler(e); im.setMatrixAt(i, m4.compose(pv.set(X(x), Y(ground(x, y)) - 0.004, Z(y)), q, sv.set(w * K * 1.15, h * V, d * K * 1.15))) })
          im.castShadow = im.receiveShadow = true; root.add(im)
        } else {
          const shed = s.look === 'shed'
          homes(s.items.map(([x, y, w, d, h, turn], i) => ({ x, y, w: w * K, d: d * K, h: h * V * (shed ? 1.3 : 1.15), turn: THREE.MathUtils.degToRad(turn), c: shed ? (i % 3 ? [0.94, 0.96, 0.97] : [0.78, 0.87, 0.95]) : [0.97, 0.95, 0.91] })))
        }
      } else if (s.kind === 'tanks') {
        const drum = new THREE.CylinderGeometry(1, 1, 1, 28); drum.translate(0, 0.5, 0)
        const lid = new THREE.ConeGeometry(1.02, 0.16, 28); lid.translate(0, 1.08, 0)
        const im = new THREE.InstancedMesh(mergeGeometries([drum, lid])!, new THREE.MeshStandardMaterial({ color: '#F3F3F0', roughness: 0.45, metalness: 0.15 }), s.items.length)
        s.items.forEach(([x, y, r, h], i) => im.setMatrixAt(i, m4.compose(pv.set(X(x), Y(ground(x, y)) - 0.004, Z(y)), q.identity(), sv.set(r * K, h * V, r * K))))
        im.castShadow = im.receiveShadow = true; root.add(im)
      } else if (s.kind === 'boats') {
        const hull = new THREE.Shape([[-0.5, -0.13], [0.3, -0.13], [0.5, 0], [0.3, 0.13], [-0.5, 0.13]].map(([a, b]) => new THREE.Vector2(a, b)))
        const body = new THREE.ExtrudeGeometry(hull, { depth: 0.11, bevelEnabled: false }); body.rotateX(-Math.PI / 2)
        const red = new THREE.MeshStandardMaterial({ color: '#A4492F', roughness: 0.6 })
        s.items.forEach(([x, y, len, turn], i) => {
          const g = new THREE.Group(), L = len * K * 1.5, base = Y(ground(x, y))
          const cab = mesh(new THREE.BoxGeometry(0.22, 0.16, 0.18), M.white); cab.position.set(-0.26, 0.18, 0)
          const mast = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), M.steel); mast.position.set(0.05, 0.3, 0)
          g.add(mesh(body, red), cab, mast); g.scale.setScalar(L); g.position.set(X(x), base, Z(y)); g.rotation.y = -THREE.MathUtils.degToRad(turn); root.add(g)
          frames.push((t) => { g.position.y = base + Math.sin(t * 0.9 + i * 2) * 0.0025; g.rotation.x = Math.sin(t * 0.7 + i) * 0.03 })
        })
      }
    }
    if (boulders.length) {
      const im = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 1, flatShading: true, envMapIntensity: 0.4 }), boulders.length)
      boulders.forEach((b, i) => {
        e.set(b.k * 6, b.k * 11, b.k * 3); q.setFromEuler(e)
        im.setMatrixAt(i, m4.compose(pv.set(b.x, b.y, b.z), q, sv.set(b.r, b.r * 0.8, b.r * 1.1)))
        const v = 0.6 + b.k * 0.26; im.setColorAt(i, col.setRGB(v, v * 0.95, v * 0.86, THREE.SRGBColorSpace))
      })
      im.castShadow = im.receiveShadow = true; root.add(im)
    }

    // north, painted on the edge of the stand
    {
      const c = document.createElement('canvas'); c.width = c.height = 128
      const g = c.getContext('2d')!
      g.fillStyle = P.dark ? '#EDEBE6' : '#F6F4EF'; g.font = '700 62px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('N', 64, 122)
      g.beginPath(); g.moveTo(64, 4); g.lineTo(88, 62); g.lineTo(64, 50); g.lineTo(40, 62); g.closePath(); g.fill()
      const t = new THREE.CanvasTexture(c); t.anisotropy = 4
      const n = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }))
      n.rotation.x = -Math.PI / 2; n.position.set(X(1160), Y(ground(1160, 45)) + 0.05, Z(45)); n.renderOrder = 3; root.add(n)
    }

    // ------------------------------------------------------------ the camera and the labels
    const [x0, y0, x1, y1] = S.view.box
    const box = new THREE.Box3(new THREE.Vector3(X(x0), 0, Z(y0)), new THREE.Vector3(X(x1), Math.max(0.1, Y(S.view.top)), Z(y1)))
    const whole = boundsOf(root), radius = whole.getSize(new THREE.Vector3()).length() / 2
    fitShadow(stage, radius * 0.72, new THREE.Vector3(0, 0, 0))
    const anchors = S.pins.map((p) => ({ id: p.id, x: X(p.at[0]), y: Y(ground(...p.at) + p.up / S.vert), z: Z(p.at[1]) }))
    return {
      frame: (t) => {
        const wide = stage.camera.aspect > 1.6
        fitObject(stage, box, S.view.az + Math.sin((t / 34) * Math.PI * 2) * 0.05, params.compact ? S.view.el + 0.1 : wide ? S.view.el - 0.06 : S.view.el + 0.08)
        for (const f of frames) f(t)
      },
      anchors: () => anchors,
    }
  }
}
