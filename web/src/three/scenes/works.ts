import * as THREE from 'three'
import type { Builder } from '../View3D'
import { fbm, ghost as clayGhost, mats, mesh, plinth, rbox, trees, vehicleGeo, waterMaterial, rand, mergeGeometries } from '../kit'
import { colorTex, normalTex } from '../textures'
import { fitBox, fitObject, terrainBlock } from './common'
import { fitShadow, shadowFloor, useSky, type Palette } from '../core'
import { drawnLand, houseGeo, seaNormal, type DrawnLand } from './land'

// One model maker for every kind of big work. Line works (road, rail, canal, metro, power line,
// pipeline) follow one route across the stand; site works (port, airport, capital city, steel plant,
// offshore gas field) are laid out on their own ground. In every model the solid part is the share
// of work the latest paper prints, and the ghost part is still to build. With no share printed,
// the whole work is a ghost: the plan, not a claim of progress.
//
// Line works stand on drawn country (land.ts): fields, villages and hills, and a town for the metro. The works that have
// one place of their own stand on its real ground instead (place.ts) and do not come through here.

export type WorkKind = 'road' | 'rail' | 'canal' | 'metro' | 'power' | 'pipeline' | 'port' | 'airport' | 'city' | 'steel' | 'gas'
export type WorksParams = { kind: WorkKind; pct: number | null; compact?: boolean; seed?: number }

const W = 12, D = 7
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Planned, on drawn country: a pale see-through body with clear edges, bright enough to read over fields and roofs. */
function faint(geo: THREE.BufferGeometry, thin = false) {
  const g = new THREE.Group()
  // a thing made of thin bars is all edges: drawn with them it would look stronger than the built one beside it
  g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#F4F7FF', transparent: true, opacity: thin ? 0.3 : 0.36, depthWrite: false, side: thin ? THREE.FrontSide : THREE.DoubleSide })))
  if (!thin) g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.95, depthWrite: false })))
  g.renderOrder = 2
  g.userData.ghost = true
  return g
}

/** A railway coach: a box whose sides carry a band of windows (see coachSkin). */
function coachGeo() { const g = new THREE.BoxGeometry(0.29, 0.125, 0.115); g.translate(0, 0.075, 0); return g }
function coachSkin(color: string) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96
  const g = c.getContext('2d')!
  g.fillStyle = color; g.fillRect(0, 0, 256, 96); g.fillStyle = '#E9E2CF'; g.fillRect(0, 20, 256, 34)
  g.fillStyle = '#2C343D'; for (let i = 0; i < 12; i++) g.fillRect(16 + i * 19, 26, 12, 20)
  g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 84, 256, 12)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  const side = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, envMapIntensity: 0.7 }), end = new THREE.MeshStandardMaterial({ color, roughness: 0.5 }), roof = new THREE.MeshStandardMaterial({ color: '#C6CACC', roughness: 0.6 })
  return [end, end, roof, roof, side, side]
}

/** A lattice tower: four legs drawing together, cross bracing on every face, three pairs of arms. */
function latticeGeo() {
  const parts: THREE.BufferGeometry[] = [], up = new THREE.Vector3(0, 1, 0)
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r: number) => { const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 4, 1, true).toNonIndexed(); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); parts.push(g) }
  const levels: [number, number][] = [[0, 0.17], [0.38, 0.115], [0.7, 0.07], [0.95, 0.045], [1.6, 0.03]]
  const corner = (l: number, k: number) => new THREE.Vector3((k === 0 || k === 3 ? -1 : 1) * levels[l][1], levels[l][0], (k < 2 ? -1 : 1) * levels[l][1])
  for (let l = 0; l < levels.length - 1; l++) for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4
    bar(corner(l, k), corner(l + 1, k), 0.0085); bar(corner(l, k), corner(l + 1, n), 0.0045); bar(corner(l, n), corner(l + 1, k), 0.0045); bar(corner(l + 1, k), corner(l + 1, n), 0.0045)
  }
  for (const [y, w] of ARMS) for (const d of [-1, 1]) { const tip = new THREE.Vector3(0, y, d * w); for (const x of [-0.035, 0.035]) { bar(new THREE.Vector3(x, y - 0.035, 0), tip, 0.0055); bar(new THREE.Vector3(x, y + 0.05, 0), tip, 0.0045) } bar(tip, new THREE.Vector3(0, y - 0.075, d * w), 0.008) }
  bar(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(0, 1.72, 0), 0.007)
  return mergeGeometries(parts)!
}
const ARMS: [number, number][] = [[1.05, 0.34], [1.27, 0.29], [1.49, 0.24]]
/** Solar fields on the power model: middle, and how many panels wide and deep. */
const PADS: [number, number, number, number][] = [[-3.7, -1.6, 11, 11], [-0.9, -1.1, 10, 10], [1.7, 2.35, 13, 9], [-2.6, 2.5, 11, 8]]

const build: Builder<WorksParams> = (stage, params) => {
  const { scene, palette: P } = stage
  const M = mats(P)
  const root = new THREE.Group()
  scene.add(root)
  stage.camera.fov = 27
  const seed = params.seed ?? 3
  const share = params.pct == null ? 0 : Math.max(0, Math.min(1, params.pct / 100))
  const planned = params.pct == null
  const frames: ((t: number) => void)[] = []
  const anchors: { id: string; x: number; y: number; z: number }[] = []

  root.add(plinth(W + 0.5, D + 0.5, M))
  const floor = shadowFloor(60, P.dark ? 0.35 : 0.15); floor.position.y = -0.6; root.add(floor)

  const isLine = ['road', 'rail', 'canal', 'metro', 'power', 'pipeline'].includes(params.kind)
  const coastal = ['port', 'gas'].includes(params.kind)

  // ---------------------------------------------------------------- the route for line works
  const route = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-W / 2 - 0.2, 0, 1.7), new THREE.Vector3(-3.0, 0, -0.2), new THREE.Vector3(0.2, 0, 1.0),
    new THREE.Vector3(3.2, 0, -0.6), new THREE.Vector3(W / 2 + 0.2, 0, -1.6),
  ])
  const samples = route.getSpacedPoints(400)
  // How far each point is from the route: worked out once on a grid, then read from it. The land asks tens of thousands of times.
  const GX = 144, GZ = 84, dist = new Float32Array((GX + 1) * (GZ + 1))
  for (let j = 0; j <= GZ; j++) for (let i = 0; i <= GX; i++) {
    const x = (i / GX - 0.5) * W, z = (j / GZ - 0.5) * D
    let best = Infinity
    for (let k = 0; k < samples.length; k += 2) { const dx = samples[k].x - x, dz = samples[k].z - z; const d = dx * dx + dz * dz; if (d < best) best = d }
    dist[j * (GX + 1) + i] = Math.sqrt(best)
  }
  const distToRoute = (x: number, z: number) => {
    const fx = Math.min(GX - 0.001, Math.max(0, (x / W + 0.5) * GX)), fz = Math.min(GZ - 0.001, Math.max(0, (z / D + 0.5) * GZ)), i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, r = j * (GX + 1) + i
    return (dist[r] * (1 - a) + dist[r + 1] * a) * (1 - b) + (dist[r + GX + 1] * (1 - a) + dist[r + GX + 2] * a) * b
  }
  const town = params.kind === 'metro'
  const ghost = (geo: THREE.BufferGeometry, p: Palette, k = 1) => (isLine ? faint(geo) : clayGhost(geo, p, k))
  const grade = 0.34 // the level the route is built at
  const baseHeight = (x: number, z: number) => {
    if (isLine) {
      // flat country in front, and a range of hills along the far side
      const flat = grade + (fbm(x * 0.4 + seed, z * 0.4, seed) - 0.5) * (town ? 0.05 : 0.2)
      return town ? flat : flat + smooth(1.7, 3.3, -z - x * 0.08) * (0.12 + Math.pow(fbm(x * 0.6 + 9, z * 0.75, seed + 2), 1.4) * 1.9)
    }
    let y = 0.22 + fbm(x * 0.32 + seed, z * 0.32, seed) * 0.9 + smooth(2.0, 3.4, Math.abs(z + (x * 0.05))) * 0.5
    if (coastal) y = Math.max(0.02, y * smooth(-0.6, 1.4, -x) + (x < 0 ? 0.1 : 0)) // the sea side drops away to the right
    return y
  }
  const ground = (x: number, z: number) => {
    const y = baseHeight(x, z)
    if (!isLine || params.kind === 'power') return y
    const d = distToRoute(x, z)
    const k = smooth(0.55, 1.25, d) // cut and fill: the land meets the route's level near it
    return grade * (1 - k) + y * k
  }
  const rich = stage.level >= 3
  if (!isLine) root.add(terrainBlock(W, D, 150, ground, P.stone, P.stone2, new THREE.Color('#A8A39A'), 0.18))
  else {
    stage.renderer.toneMappingExposure = 0.92
    stage.sun.intensity = 2.7
    stage.sun.shadow.bias = -0.0001
    stage.sun.shadow.normalBias = 0.006
    void useSky(stage, 42, 215).then(() => { stage.scene.environmentIntensity = 0.2 })
    fitShadow(stage, W * 0.56)
  }
  // made only by the works that use them: each one draws its own texture
  const once = <T,>(f: () => T) => { let v: T | undefined; return () => (v ??= f()) }
  const concrete = once(() => new THREE.MeshStandardMaterial({ map: colorTex('#DDD5C6', 0.07, 1, 3), normalMap: normalTex('fine'), normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.9, envMapIntensity: 0.5 }))
  const earth = once(() => new THREE.MeshStandardMaterial({ map: colorTex('#B4926B', 0.07, 1, 7), normalMap: normalTex('rock'), normalScale: new THREE.Vector2(0.16, 0.16), roughness: 1, envMapIntensity: 0.4 }))
  const bitumen = once(() => new THREE.MeshStandardMaterial({ map: colorTex('#6A6965', 0.09, 1, 11), roughness: 0.92, envMapIntensity: 0.4 }))

  // the route runs a little past both ends of the stand; what is built along it is cut off flush with the edge
  const flush = (x: number) => Math.min(W / 2, Math.max(-W / 2, x))
  // a ribbon that follows the route between two shares of its length
  const ribbon = (from: number, to: number, width: number, y: number, offset = 0) => {
    const n = Math.max(2, Math.round((to - from) * 260))
    const pos: number[] = [], idx: number[] = []
    for (let i = 0; i <= n; i++) {
      const u = from + (to - from) * (i / n)
      const p = route.getPointAt(Math.min(1, u)), t = route.getTangentAt(Math.min(1, u))
      const nx = -t.z, nz = t.x
      const l = new THREE.Vector3(p.x + nx * (offset - width / 2), y, p.z + nz * (offset - width / 2))
      const r = new THREE.Vector3(p.x + nx * (offset + width / 2), y, p.z + nz * (offset + width / 2))
      pos.push(flush(l.x), l.y, l.z, flush(r.x), r.y, r.z)
      if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  const slab = (from: number, to: number, width: number, y: number, thick: number) => {
    // a ribbon with thickness, so built parts throw shadows and read as solid
    const top = ribbon(from, to, width, y)
    const n = top.attributes.position.count / 2
    const pos = Array.from(top.attributes.position.array as Float32Array)
    const base = pos.length / 3
    for (let i = 0; i < base; i++) pos.push(pos[i * 3], pos[i * 3 + 1] - thick, pos[i * 3 + 2])
    const idx = Array.from(top.index!.array as Uint16Array | Uint32Array)
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2, b = a + 2
      idx.push(a, b, base + a, b, base + b, base + a) // left side
      idx.push(a + 1, base + a + 1, b + 1, b + 1, base + a + 1, base + b + 1) // right side
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
  }
  const along = (u: number, side = 0, y = grade) => {
    const p = route.getPointAt(u), t = route.getTangentAt(u)
    return new THREE.Vector3(p.x - t.z * side, y, p.z + t.x * side)
  }
  const headingAt = (u: number) => { const t = route.getTangentAt(u); return Math.atan2(-t.z, t.x) }
  /** A shape carried along the route: banks, a lined channel, a road. `cut` is its outline as [sideways, up] from the route's level. */
  const sweep = (from: number, to: number, cut: [number, number][], tile = 0.55) => {
    const n = Math.max(2, Math.round((to - from) * 220)), m = cut.length, pos: number[] = [], uv: number[] = [], idx: number[] = [], len = route.getLength()
    for (let i = 0; i <= n; i++) {
      const u = Math.min(1, from + (to - from) * (i / n)), p = route.getPointAt(u), t = route.getTangentAt(u)
      let run = 0
      // every face of the outline has its own two edges, so its corners stay sharp
      for (let k = 0; k < m - 1; k++) for (const e of [k, k + 1]) {
        if (e > k) run += Math.hypot(cut[e][0] - cut[k][0], cut[e][1] - cut[k][1])
        pos.push(flush(p.x - t.z * cut[e][0]), grade + cut[e][1], p.z + t.x * cut[e][0]); uv.push((u * len) / tile, run / tile)
      }
      if (i) for (let k = 0; k < m - 1; k++) { const a = (i - 1) * (m - 1) * 2 + k * 2, b = a + (m - 1) * 2; idx.push(a, a + 1, b, b, a + 1, b + 1) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
    return g
  }
  /** A thing standing at a point of the route, turned to follow it: x runs along the route, z across it. */
  const at = (u: number, side = 0, y = 0) => { const g = new THREE.Group(); g.position.copy(along(u, side, grade + y)); g.rotation.y = headingAt(u); root.add(g); return g }
  const put = (g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => { const o = mesh(geo, mat as THREE.Material); o.position.set(x, y, z); g.add(o); return o }

  // ---------------------------------------------------------------- the country the line runs through
  if (isLine) {
    const lines: NonNullable<DrawnLand['lines']> = []
    const across = (u: number, a: number, b: number, bend = 0.3) => Array.from({ length: 16 }, (_, i) => { const p = along(u, a + ((b - a) * i) / 15); return { x: p.x + Math.sin((i / 15) * 2.6) * bend, z: p.z } })
    if (params.kind === 'canal') for (const [i, u] of [0.14, 0.3, 0.47, 0.63, 0.8].entries()) if (u < share) for (const k of i % 2 ? [1] : [1, -1]) lines.push({ at: across(u, k * 0.9, k * 3.4, 0.35 * k), width: 0.045, color: '#6F949A', edge: '#CBB38E' })
    if (params.kind === 'canal' || params.kind === 'rail') {
      // the road that crosses: it bends away on both sides, and meets the line square
      const u = 0.38, road = Array.from({ length: 24 }, (_, i) => { const f = i / 23 - 0.5, p = along(u, f * 8); return { x: p.x + Math.sign(f) * Math.pow(Math.max(0, Math.abs(f) - 0.16), 1.5) * 2.2, z: p.z } })
      lines.push({ at: road, width: 0.085, color: '#807E79', edge: '#BDA582' })
    }
    // the solar fields keep their ground free of trees and houses
    const pads = params.kind === 'power' ? PADS : []
    const onRoad = (x: number, z: number) => lines.some((l) => l.at.some((q) => Math.abs(q.x - x) < 0.24 && Math.hypot(q.x - x, q.z - z) < 0.17 + l.width / 2))
    const far = (x: number, z: number) => onRoad(x, z) || pads.some(([cx, cz, nx, nz]) => Math.abs(x - cx) < nx * 0.1225 + 0.15 && Math.abs(z - cz) < nz * 0.085 + 0.15) ? 0 : distToRoute(x, z)
    frames.push(drawnLand(stage, root, { w: W, d: D, seg: rich ? 170 : 110, look: town ? 'town' : params.kind === 'canal' ? 'green' : 'dry', seed, height: ground, far, route: samples, share: town || params.kind === 'power' ? 0 : share, strip: params.kind === 'canal' ? 2.3 : 1.7, lines }))
  }

  // ---------------------------------------------------------------- line works
  if (params.kind === 'road') {
    if (share > 0) {
      root.add(mesh(slab(0, share, 1.05, grade + 0.05, 0.08), M.asphalt))
      // centre line and edge lines, dashed in the middle
      const dash = new THREE.BoxGeometry(0.16, 0.012, 0.025)
      const n = Math.floor(share * 70)
      const marks = new THREE.InstancedMesh(dash, M.white, n)
      const m4 = new THREE.Matrix4()
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / 70
        const p = along(u, 0, grade + 0.057)
        m4.makeRotationY(headingAt(u)); m4.setPosition(p); marks.setMatrixAt(i, m4)
      }
      root.add(marks)
      for (const side of [-0.47, 0.47]) root.add(mesh(ribbon(0, share, 0.025, grade + 0.056, side), M.white, false, false))
    }
    if (share < 1) root.add(ghost(slab(share, 1, 1.05, grade + 0.05, 0.08), P))
    const carGeo = vehicleGeo(0.24, 0.12, 0.08)
    const cars = [0, 1, 2, 3].map((i) => { const c = mesh(carGeo, i % 2 ? M.white : M.ink); root.add(c); return c })
    frames.push((t) => cars.forEach((c, i) => {
      if (share < 0.05) { c.visible = false; return }
      const dir = i % 2 ? -1 : 1
      let u = ((t * 0.035 + i * 0.27) % 1) * share
      if (dir < 0) u = share - u
      u = Math.min(share - 0.001, Math.max(0.001, u))
      c.position.copy(along(u, dir * 0.22, grade + 0.12))
      c.rotation.y = headingAt(u) + (dir < 0 ? Math.PI : 0)
    }))
    anchors.push({ id: 'built', ...along(Math.max(0.02, share * 0.5), 0, grade + 0.4) }, { id: 'todo', ...along(Math.min(0.98, share + (1 - share) / 2), 0, grade + 0.4) })
  }

  if (params.kind === 'rail' || params.kind === 'pipeline') {
    if (params.kind === 'rail') {
      if (share > 0) {
        // an earth bank, a bed of broken stone on it, sleepers, and two rails
        root.add(mesh(sweep(0, share, [[-0.78, -0.16], [-0.44, 0.03], [0.44, 0.03], [0.78, -0.16]]), earth()))
        root.add(mesh(sweep(0, share, [[-0.31, 0.028], [-0.2, 0.075], [0.2, 0.075], [0.31, 0.028]], 0.16), new THREE.MeshStandardMaterial({ map: colorTex('#9A948A', 0.42, 1, 13), normalMap: normalTex('rock'), roughness: 1, envMapIntensity: 0.4 })))
        const N = 340, n = Math.floor(share * N)
        const sleeper = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.012, 0.3), new THREE.MeshStandardMaterial({ color: '#CFC9BD', roughness: 0.95 }), n)
        const m4 = new THREE.Matrix4()
        let k = 0
        for (let i = 0; i < n; i++) { const u = (i + 0.5) / N, p = along(u, 0, grade + 0.08); if (Math.abs(p.x) > W / 2 - 0.06) continue; m4.makeRotationY(headingAt(u)); m4.setPosition(p); sleeper.setMatrixAt(k++, m4) }
        sleeper.count = k
        sleeper.castShadow = sleeper.receiveShadow = true
        root.add(sleeper)
        for (const side of [-0.085, 0.085]) root.add(mesh(sweep(0, share, [[side - 0.008, 0.084], [side - 0.006, 0.102], [side + 0.006, 0.102], [side + 0.008, 0.084]]), new THREE.MeshStandardMaterial({ color: '#8E7F73', roughness: 0.35, metalness: 0.6 })))
        if (share > 0.3) {
          // a wayside station on the built part
          root.add(mesh(sweep(0.17, 0.265, [[-0.3, 0.02], [-0.3, 0.13], [-0.58, 0.13], [-0.58, -0.05]]), concrete()))
          const g = at(0.2175, -0.44, 0.13)
          const hall = put(g, houseGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, color: '#F2E3C4', roughness: 0.85 }), 0, 0, -0.32); hall.scale.set(0.52, 0.2, 0.24)
          put(g, new THREE.BoxGeometry(0.62, 0.012, 0.22), new THREE.MeshStandardMaterial({ color: '#8FA3AE', roughness: 0.6, metalness: 0.2 }), 0, 0.15, 0)
          for (const x of [-0.26, 0, 0.26]) put(g, new THREE.CylinderGeometry(0.007, 0.007, 0.15, 6), M.steel, x, 0.075, 0)
          for (const x of [-0.46, 0.46]) { put(g, new THREE.BoxGeometry(0.01, 0.1, 0.12), M.accent, x, 0.09, 0) }
        }
      }
      if (share < 1) root.add(ghost(sweep(share, 1, [[-0.44, -0.02], [-0.3, 0.07], [0.3, 0.07], [0.44, -0.02]]), P))
      const wagon = coachGeo(), skin = coachSkin('#3F6C97'), lead = coachSkin('#B4472F')
      const train = Array.from({ length: 8 }, (_, i) => { const c = mesh(wagon, (i === 0 ? lead : skin) as unknown as THREE.Material); root.add(c); return c })
      frames.push((t) => train.forEach((c, i) => {
        const span = share
        if (span < 0.12) { c.visible = false; return }
        const room = Math.min(span - 0.02, 0.21), head = room + (Math.sin(t * 0.12) * 0.5 + 0.5) * (span - 0.02 - room)
        const u = Math.max(0.002, head - i * 0.0262)
        c.visible = head - i * 0.0262 > 0.004
        c.position.copy(along(u, 0, grade + 0.105)); c.rotation.y = headingAt(u)
      }))
    } else {
      if (share > 0) {
        const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(route.getSpacedPoints(120).filter((_, i) => i / 120 <= share).map((p) => new THREE.Vector3(p.x, grade + 0.14, p.z))), 120, 0.07, 10, false)
        root.add(mesh(tube, M.steel))
      }
      if (share < 1) {
        const pts = route.getSpacedPoints(120).filter((_, i) => i / 120 >= share).map((p) => new THREE.Vector3(p.x, grade + 0.14, p.z))
        if (pts.length > 1) root.add(ghost(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.07, 8, false), P))
      }
    }
    anchors.push({ id: 'built', ...along(Math.max(0.02, share * 0.5), 0, grade + 0.4) }, { id: 'todo', ...along(Math.min(0.98, share + (1 - share) / 2), 0, grade + 0.4) })
  }

  if (params.kind === 'canal') {
    const lining: [number, number][] = [[-0.6, 0.2], [-0.5, 0.2], [-0.3, 0], [0.3, 0], [0.5, 0.2], [0.6, 0.2]]
    if (share > 0.02) {
      // earth banks, a concrete lining, water in it, and the inspection road on one bank
      for (const k of [1, -1]) root.add(mesh(sweep(0, share, k > 0 ? [[0.6, 0.2], [0.82, 0.2], [1.16, -0.1]] : [[-1.16, -0.1], [-0.82, 0.2], [-0.6, 0.2]]), earth()))
      root.add(mesh(sweep(0, share, lining), concrete()))
      root.add(mesh(sweep(0, share, [[-0.79, 0.203], [-0.65, 0.203]]), new THREE.MeshStandardMaterial({ color: '#D9C6A5', roughness: 1 }), false))
      const flow = seaNormal().clone(); flow.needsUpdate = true; flow.repeat.set(0.5, 0.9)
      const water = new THREE.MeshStandardMaterial({ color: P.dark ? '#4F7F88' : '#5F939B', roughness: 0.16, metalness: 0.05, normalMap: flow, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 2 })
      root.add(mesh(sweep(0, share, [[-0.435, 0.135], [0.435, 0.135]]), water, false))
      frames.push((t) => flow.offset.set(-t * 0.05, 0))
    }
    if (share > 0.35) {
      // a regulator: gates between piers, worked from the deck above them
      const u = Math.min(share - 0.12, 0.56), g = at(u)
      for (let i = 0; i <= 5; i++) put(g, new THREE.BoxGeometry(0.2, 0.36, 0.03), concrete(), 0, 0.18, -0.5 + i * 0.2)
      for (let i = 0; i < 5; i++) { put(g, new THREE.BoxGeometry(0.012, 0.17, 0.165), M.steel, 0.05, 0.2 + (i % 2) * 0.03, -0.4 + i * 0.2); put(g, new THREE.CylinderGeometry(0.006, 0.006, 0.2, 5), M.steel, 0.05, 0.38, -0.4 + i * 0.2) }
      put(g, new THREE.BoxGeometry(0.12, 0.02, 1.3), concrete(), -0.05, 0.37, 0)
      put(g, new THREE.BoxGeometry(0.07, 0.05, 1.12), M.white, 0.05, 0.49, 0)
      for (const z of [-0.54, 0.54]) for (const x of [0.02, 0.08]) put(g, new THREE.BoxGeometry(0.014, 0.14, 0.014), M.white, x, 0.43, z)
    }
    if (share > 0.4) {
      // the road that crosses: a deck over the water with a ramp up each bank
      const g = at(0.38)
      put(g, new THREE.BoxGeometry(0.17, 0.03, 1.5), bitumen(), 0, 0.245, 0)
      for (const x of [-0.092, 0.092]) put(g, new THREE.BoxGeometry(0.014, 0.05, 1.5), concrete(), x, 0.275, 0)
      for (const z of [-0.2, 0.2]) put(g, new THREE.BoxGeometry(0.16, 0.25, 0.03), concrete(), 0, 0.115, z)
      for (const k of [1, -1]) { const r = put(g, new THREE.BoxGeometry(0.17, 0.02, 0.78), bitumen(), 0, 0.118, k * 1.11); r.rotation.x = k * 0.335 }
    }
    for (const [i, u] of [0.14, 0.3, 0.47, 0.63, 0.8].entries()) if (u < share) for (const k of i % 2 ? [1] : [1, -1]) {
      // the small gates that let water out to the fields
      const g = at(u, k * 0.72, 0.2); put(g, new THREE.BoxGeometry(0.12, 0.07, 0.1), concrete(), 0, 0.02, 0); put(g, new THREE.BoxGeometry(0.02, 0.1, 0.02), M.accent, 0, 0.09, 0)
    }
    if (share < 1) root.add(ghost(sweep(Math.max(0, share), 1, [[-1.0, -0.02], [-0.76, 0.19], [-0.5, 0.19], [-0.3, 0.02], [0.3, 0.02], [0.5, 0.19], [0.76, 0.19], [1.0, -0.02]]), P))
    // the lift: a pump house where the canal starts, drawn solid only when some of the work is
    const hall = houseGeo(); hall.scale(0.95, 0.42, 0.42)
    const ph = share > 0.02 ? mesh(hall, new THREE.MeshStandardMaterial({ vertexColors: true, color: '#F1EADB', roughness: 0.85 })) : ghost(hall, P)
    ph.position.copy(along(0.13, -1.38, grade)); ph.rotation.y = headingAt(0.13); root.add(ph)
    for (let i = 0; i < 4; i++) {
      const a = along(0.108 + i * 0.013, -1.2, grade + 0.12), b = along(0.108 + i * 0.013, -0.42, grade + 0.24), pipe = new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.035, 10)
      root.add(share > 0.02 ? mesh(pipe, new THREE.MeshStandardMaterial({ color: '#7C97A6', roughness: 0.45, metalness: 0.3 })) : ghost(pipe, P))
    }
    anchors.push({ id: 'built', ...along(Math.max(0.02, share * 0.5), 0, grade + 0.4) }, { id: 'todo', ...along(Math.min(0.98, share + (1 - share) / 2), 0, grade + 0.4) })
  }

  if (params.kind === 'metro') {
    const deckY = 0.78
    const pierGeo = mergeGeometries([new THREE.CylinderGeometry(0.045, 0.055, deckY, 10).toNonIndexed(), (() => { const g = new THREE.BoxGeometry(0.1, 0.07, 0.36); g.translate(0, deckY / 2 - 0.02, 0); return g.toNonIndexed() })()])!
    const pierN = 26
    for (let i = 0; i <= pierN; i++) {
      const u = i / pierN
      const p = along(u, 0, 0)
      const y0 = ground(p.x, p.z)
      const g = pierGeo.clone(); g.translate(0, deckY / 2, 0)
      const obj = share > 0 && u <= share ? mesh(g, concrete()) : ghost(g, P)
      obj.position.set(p.x, y0, p.z); obj.rotation.y = headingAt(u)
      root.add(obj)
    }
    const deckYAbs = (u: number) => { const p = along(u); return ground(p.x, p.z) + deckY + 0.06 }
    const avgDeck = deckYAbs(0.5)
    if (share > 0) root.add(mesh(slab(0, share, 0.42, avgDeck + 0.05, 0.09), concrete()))
    if (share < 1) root.add(ghost(slab(share, 1, 0.42, avgDeck + 0.05, 0.09), P))
    for (const su of [0.2, 0.5, 0.8]) {
      const st = new THREE.BoxGeometry(1.05, 0.22, 0.72)
      const o = su <= share ? mesh(st, concrete()) : ghost(st, P)
      o.position.copy(along(su, 0, avgDeck + 0.14)); o.rotation.y = headingAt(su)
      root.add(o)
    }
    // the avenue it will run above, with its traffic: that part is there today
    root.add(mesh(sweep(0, 1, [[-0.56, 0.02], [-0.47, 0.02]]), concrete(), false), mesh(sweep(0, 1, [[0.47, 0.02], [0.56, 0.02]]), concrete(), false), mesh(sweep(0, 1, [[-0.47, 0.014], [0.47, 0.014]]), bitumen(), false), mesh(sweep(0, 1, [[-0.05, 0.016], [-0.05, 0.035], [0.05, 0.035], [0.05, 0.016]]), new THREE.MeshStandardMaterial({ color: '#7D9460', roughness: 1 }), false))
    const dash = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.003, 0.01), M.white, 240), m5 = new THREE.Matrix4()
    for (let i = 0; i < 120; i++) for (const [k, z] of [-0.26, 0.26].entries()) { const u = 0.02 + ((i + 0.5) / 120) * 0.96; m5.makeRotationY(headingAt(u)); m5.setPosition(along(u, z, grade + 0.0165)); dash.setMatrixAt(i * 2 + k, m5) }
    root.add(dash)
    const body = vehicleGeo(0.1, 0.05, 0.034), paints = ['#F4F3F0', '#2F4B6E', '#B23A2E', '#D9A441', '#6C7076', '#F4F3F0'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }))
    const cars = Array.from({ length: rich ? 34 : 16 }, (_, i) => { const c = mesh(body, paints[i % 6]); root.add(c); return c })
    frames.push((t) => cars.forEach((c, i) => {
      const dir = i % 2 ? 1 : -1, lane = 0.16 + (Math.floor(i / 2) % 2) * 0.2, u = 0.03 + ((((t * (0.009 + rand(i, 5) * 0.006) * dir + rand(i, 9)) % 1) + 1) % 1) * 0.94
      c.position.copy(along(u, dir * lane, grade + 0.034)); c.rotation.y = headingAt(u) + (dir > 0 ? 0 : Math.PI)
    }))
    if (share > 0.08) {
      const car = rbox(0.5, 0.2, 0.26, 0.06)
      const train = [0, 1, 2].map((i) => { const c = mesh(car, i === 0 ? M.accent : M.white); root.add(c); return c })
      frames.push((t) => train.forEach((c, i) => {
        const head = 0.04 + (Math.sin(t * 0.16) * 0.5 + 0.5) * (share - 0.1)
        const u = Math.max(0.003, head - i * 0.024)
        c.position.copy(along(u, 0, avgDeck + 0.26)); c.rotation.y = headingAt(u)
      }))
    }
    anchors.push({ id: 'built', ...along(Math.max(0.02, share * 0.5), 0, avgDeck + 0.6) }, { id: 'todo', ...along(Math.min(0.98, share + (1 - share) / 2), 0, avgDeck + 0.6) })
  }

  if (params.kind === 'power') {
    const tower = latticeGeo(), N = 9, girder = new THREE.MeshStandardMaterial({ color: '#59626C', roughness: 0.45, metalness: 0.55, envMapIntensity: 0.8 })
    const tops: THREE.Vector3[][] = []
    for (let i = 0; i <= N; i++) {
      const u = 0.06 + (i / N) * 0.92, p = along(u, 0, 0), y0 = ground(p.x, p.z) - 0.02
      const o = u <= share + 1e-6 ? mesh(tower, girder) : faint(tower, true)
      o.position.set(p.x, y0, p.z); o.rotation.y = headingAt(u)
      root.add(o)
      const tg = route.getTangentAt(u)
      tops.push(ARMS.flatMap(([y, w]) => [-w, w].map((off) => new THREE.Vector3(p.x - tg.z * off, y0 + y - 0.078, p.z + tg.x * off))))
    }
    const wireMat = new THREE.MeshStandardMaterial({ color: P.dark ? '#D9DCE0' : '#3B3F45', roughness: 0.5, metalness: 0.4 })
    for (let i = 0; i < N; i++) {
      if (0.06 + ((i + 1) / N) * 0.92 > share + 1e-6) break
      for (let c = 0; c < 6; c++) {
        const a = tops[i][c], b = tops[i + 1][c], mid = a.clone().lerp(b, 0.5); mid.y -= 0.2
        root.add(mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, mid, b), 14, 0.0042, 4, false), wireMat, false, false))
      }
    }
    // solar fields: the line's name says it carries power from a renewable energy zone
    const sheet = document.createElement('canvas'); sheet.width = 128; sheet.height = 64
    const g = sheet.getContext('2d')!
    g.fillStyle = '#22344F'; g.fillRect(0, 0, 128, 64); g.strokeStyle = '#8FA3BC'; g.lineWidth = 1.5
    for (let x = 0; x <= 128; x += 16) { g.moveTo(x, 0); g.lineTo(x, 64) } for (let y = 0; y <= 64; y += 16) { g.moveTo(0, y); g.lineTo(128, y) } g.stroke()
    const cells = new THREE.CanvasTexture(sheet); cells.colorSpace = THREE.SRGBColorSpace; cells.anisotropy = 4
    const face = new THREE.MeshStandardMaterial({ map: cells, roughness: 0.22, metalness: 0.3 }), rim = new THREE.MeshStandardMaterial({ color: '#C9CDD1', roughness: 0.6 })
    const spots: [number, number][] = []
    for (const [cx, cz, nx, nz] of PADS) for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) {
      const x = cx + (c - nx / 2) * 0.245, z = cz + (r - nz / 2) * 0.17
      if (distToRoute(x, z) > 0.42 && Math.abs(z) < D / 2 - 0.15 && ground(x, z) < 0.62) spots.push([x, z])
    }
    const panel = new THREE.InstancedMesh(new THREE.BoxGeometry(0.235, 0.008, 0.115), [rim, rim, face, rim, rim, rim], spots.length)
    const m4 = new THREE.Matrix4(), tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.38, 0, 0)), one = new THREE.Vector3(1, 1, 1)
    spots.forEach(([x, z], i) => panel.setMatrixAt(i, m4.compose(new THREE.Vector3(x, ground(x, z) + 0.055, z), tilt, one)))
    panel.castShadow = panel.receiveShadow = true
    root.add(panel)
    anchors.push({ id: 'built', ...along(Math.max(0.06, share * 0.5), 0, 2.1) }, { id: 'todo', ...along(Math.min(0.96, share + (1 - share) / 2), 0, 2.1) })
  }

  // the work front: where the built part ends today, marked with a small accent flag
  if (isLine && share > 0 && share < 1) {
    const p = along(share, 0.62, 0)
    const y0 = ground(p.x, p.z)
    const pole = mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 6), M.ink); pole.position.set(p.x, y0 + 0.55, p.z)
    const flag = mesh(new THREE.BoxGeometry(0.34, 0.2, 0.012), M.accent); flag.position.set(p.x + 0.17, y0 + 0.98, p.z)
    root.add(pole, flag)
    frames.push((t) => { flag.rotation.y = Math.sin(t * 1.6) * 0.25 })
  }

  // ---------------------------------------------------------------- site works
  const site = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
    const o = planned ? ghost(geo, P, 1.7) : mesh(geo, mat)
    o.position.set(x, y, z); o.rotation.y = ry
    root.add(o)
    return o
  }

  if (coastal) {
    const sea = waterMaterial(P, 5)
    const s = new THREE.Mesh(new THREE.BoxGeometry(W * 0.52, 0.32, D), sea)
    s.position.set(W * 0.24, 0.16, 0)
    s.receiveShadow = true
    root.add(s)
    frames.push((t) => sea.normalMap!.offset.set(t * 0.01, t * 0.006))
  }

  if (params.kind === 'port') {
    // two breakwater arms enclosing the harbour, a quay with cranes, and a ship at berth
    const arm = (pts: THREE.Vector3[]) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.22, 8, false)
    site(arm([new THREE.Vector3(0.4, 0.3, -2.9), new THREE.Vector3(2.6, 0.3, -2.4), new THREE.Vector3(4.4, 0.3, -0.8)]), M.rock, 0, 0, 0)
    site(arm([new THREE.Vector3(0.4, 0.3, 2.9), new THREE.Vector3(2.4, 0.3, 2.5), new THREE.Vector3(3.6, 0.3, 1.2)]), M.rock, 0, 0, 0)
    const quay = rbox(0.9, 0.42, 4.2, 0.04)
    site(quay, M.clay, 0.75, 0.2, 0)
    const crane = (() => {
      const legs = mergeGeometries([0, 1, 2, 3].map((i) => { const g = new THREE.BoxGeometry(0.05, 1.1, 0.05); g.translate(i < 2 ? -0.2 : 0.2, 0.55, i % 2 ? -0.18 : 0.18); return g.toNonIndexed() }))!
      const boom = new THREE.BoxGeometry(1.6, 0.06, 0.08); boom.translate(0.45, 1.15, 0)
      const cab = new THREE.BoxGeometry(0.22, 0.14, 0.4); cab.translate(0, 1.05, 0)
      return mergeGeometries([legs, boom.toNonIndexed(), cab.toNonIndexed()])!
    })()
    for (const z of [-1.3, 0, 1.3]) site(crane, M.steel, 1.0, 0.41, z)
    const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.14, 0.14), M.clay, 60)
    const m4 = new THREE.Matrix4(); let k = 0
    for (let i = 0; i < 60; i++) { m4.setPosition(-1.4 + (i % 6) * 0.38, 0.45 + Math.floor(i / 30) * 0.15, -1.6 + Math.floor((i % 30) / 6) * 0.7); boxes.setMatrixAt(k++, m4) }
    boxes.castShadow = true
    if (!planned) root.add(boxes)
    const ship = mergeGeometries([rbox(3.0, 0.3, 0.6, 0.12).toNonIndexed(), (() => { const g = rbox(0.6, 0.4, 0.5, 0.05); g.translate(-1.1, 0.33, 0); return g.toNonIndexed() })()])!
    const shipObj = site(ship, M.white, 2.0, 0.36, 0.2, Math.PI / 2 + 0.05)
    frames.push((t) => { shipObj.position.y = 0.36 + Math.sin(t * 0.8) * 0.012 })
    anchors.push({ id: 'built', x: 0.8, y: 1.8, z: 0 }, { id: 'todo', x: 3.4, y: 0.8, z: -2.2 })
  }

  if (params.kind === 'gas') {
    // an offshore platform far out, a pipeline on the sea bed, and the terminal on land
    const deck = mergeGeometries([
      rbox(1.3, 0.16, 1.0, 0.04).toNonIndexed(),
      ...[0, 1, 2, 3].map((i) => { const g = new THREE.CylinderGeometry(0.06, 0.08, 1.2, 8); g.translate(i < 2 ? -0.5 : 0.5, -0.6, i % 2 ? -0.38 : 0.38); return g.toNonIndexed() }),
      (() => { const g = new THREE.BoxGeometry(0.5, 0.5, 0.5); g.translate(-0.25, 0.33, 0); return g.toNonIndexed() })(),
      (() => { const g = new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6); g.translate(0.45, 0.6, 0.3); return g.toNonIndexed() })(),
    ])!
    site(deck, M.white, 4.4, 1.0, -1.6)
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#F2A65A') }))
    flame.position.set(4.85, 2.18, -1.3)
    if (!planned) root.add(flame)
    frames.push((t) => flame.scale.setScalar(0.85 + Math.sin(t * 7) * 0.15))
    const line = new THREE.CatmullRomCurve3([new THREE.Vector3(4.4, 0.1, -1.6), new THREE.Vector3(2.2, 0.08, -0.6), new THREE.Vector3(0.2, 0.3, 0.2), new THREE.Vector3(-2.6, 0.5, 0.6)])
    const pts = line.getSpacedPoints(100)
    const builtPts = pts.filter((_, i) => i / 100 <= share)
    if (builtPts.length > 1) root.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(builtPts), 80, 0.06, 8, false), M.steel))
    const restPts = pts.filter((_, i) => i / 100 >= share)
    if (restPts.length > 1) root.add(ghost(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(restPts), 40, 0.06, 8, false), P))
    for (const [x, z] of [[-3.4, 0.2], [-3.4, 1.2], [-2.5, 1.5]]) site(new THREE.CylinderGeometry(0.38, 0.38, 0.5, 24), M.clay, x, ground(x, z) + 0.25, z)
    anchors.push({ id: 'built', x: 4.4, y: 2.0, z: -1.6 }, { id: 'todo', x: 0.2, y: 0.9, z: 0.2 })
  }

  if (params.kind === 'airport') {
    const runway = new THREE.BoxGeometry(9.6, 0.06, 0.9)
    site(runway, M.asphalt, 0, grade + 0.03, 1.3, -0.08)
    // runway markings
    if (!planned) {
      const mk = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.012, 0.05), M.white, 18)
      const m4 = new THREE.Matrix4()
      for (let i = 0; i < 18; i++) { m4.makeRotationY(-0.08); m4.setPosition(-4.25 + i * 0.5, grade + 0.067, 1.3 + (-4.25 + i * 0.5) * 0.08); mk.setMatrixAt(i, m4) }
      root.add(mk)
    }
    site(new THREE.BoxGeometry(6.0, 0.05, 0.35), M.asphalt, 0.3, grade + 0.03, 0.2, -0.08)
    // the terminal: a long low hall under a gently curved roof
    site(new THREE.BoxGeometry(5.2, 0.04, 1.4), M.asphalt, 0.4, grade + 0.02, -0.55, -0.08)
    const hall = rbox(3.6, 0.5, 1.2, 0.08)
    site(hall, new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#DDE3E8'), roughness: 0.15, metalness: 0.1, clearcoat: 1 }), 0.6, grade + 0.25, -1.3, -0.08)
    const roof = new THREE.CylinderGeometry(2.4, 2.4, 3.8, 32, 1, false, -0.42, 0.84)
    roof.rotateZ(Math.PI / 2); roof.scale(1, 0.32, 0.55); roof.translate(0, -0.18, 0)
    site(roof, M.white, 0.6, grade + 0.55, -1.3, -0.08)
    const tower = mergeGeometries([new THREE.CylinderGeometry(0.12, 0.16, 1.4, 12).toNonIndexed(), (() => { const g = new THREE.CylinderGeometry(0.3, 0.22, 0.25, 12); g.translate(0, 0.8, 0); return g.toNonIndexed() })()])!
    site(tower, M.clay, -3.2, grade + 0.7, -1.4)
    // an aircraft rolling for take-off along the runway
    const plane = mergeGeometries([
      (() => { const g = new THREE.CylinderGeometry(0.07, 0.07, 1.0, 10); g.rotateZ(Math.PI / 2); return g.toNonIndexed() })(),
      (() => { const g = new THREE.BoxGeometry(0.22, 0.02, 1.0); g.translate(0.05, 0, 0); return g.toNonIndexed() })(),
      (() => { const g = new THREE.BoxGeometry(0.12, 0.25, 0.02); g.translate(-0.45, 0.12, 0); return g.toNonIndexed() })(),
    ])!
    if (!planned) {
      const pl = mesh(plane, M.white)
      root.add(pl)
      frames.push((t) => {
        const c = (t * 0.07) % 1
        const x = -4.2 + c * 8.4
        const lift = Math.max(0, c - 0.65) * 3.0
        pl.position.set(x, grade + 0.14 + lift * 0.9, 1.3 + x * 0.08)
        pl.rotation.set(0, -0.08, lift * 0.25)
      })
    }
    anchors.push({ id: 'built', x: 0.6, y: 1.5, z: -1.1 }, { id: 'todo', x: 2, y: 1, z: 1.3 })
  }

  if (params.kind === 'city') {
    // a grid of avenues; the government complex at the centre with its towers
    for (let i = -2; i <= 2; i++) {
      site(new THREE.BoxGeometry(W - 1, 0.02, 0.16), M.asphalt, 0, 0.42, i * 1.3)
      site(new THREE.BoxGeometry(0.16, 0.02, D - 1), M.asphalt, i * 2.2, 0.42, 0)
    }
    const towers: [number, number, number][] = [[-1.2, -0.9, 2.6], [-0.4, -0.9, 2.6], [0.4, -0.9, 2.6], [1.2, -0.9, 2.6], [2.0, -0.9, 2.1]]
    for (const [x, z, h] of towers) site(rbox(0.5, h, 0.5, 0.05), M.clay, x, 0.42 + h / 2, z)
    const assembly = mergeGeometries([rbox(1.6, 0.5, 1.6, 0.06).toNonIndexed(), (() => { const g = new THREE.CylinderGeometry(0.06, 0.2, 1.9, 4); g.translate(0, 1.2, 0); return g.toNonIndexed() })()])!
    site(assembly, M.white, 0.2, 0.67, 1.4)
    const blocks = new THREE.BoxGeometry(1, 1, 1)
    for (let i = 0; i < 26; i++) {
      const x = (rand(i, seed) - 0.5) * (W - 1.5), z = (rand(i, seed + 5) - 0.5) * (D - 1.5)
      if (Math.abs(x) < 2.6 && Math.abs(z) < 2.3) continue
      const h = 0.3 + rand(i, 9) * 0.8
      const g = blocks.clone(); g.scale(0.7, h, 0.6)
      site(g, M.clay, x, 0.42 + h / 2, z)
    }
    anchors.push({ id: 'built', x: 0.2, y: 3.4, z: -0.9 }, { id: 'todo', x: 0.2, y: 2.4, z: 1.4 })
  }

  if (params.kind === 'steel') {
    const furnace = mergeGeometries([
      new THREE.CylinderGeometry(0.42, 0.55, 1.8, 20).toNonIndexed(),
      (() => { const g = new THREE.ConeGeometry(0.42, 0.5, 20); g.translate(0, 1.15, 0); return g.toNonIndexed() })(),
    ])!
    site(furnace, M.steel, -0.8, 0.4 + 0.9, -0.6)
    for (let i = 0; i < 3; i++) site(new THREE.CylinderGeometry(0.28, 0.28, 1.6, 18), M.clay, 0.4 + i * 0.7, 0.4 + 0.8, -1.4)
    site(new THREE.CylinderGeometry(0.1, 0.16, 3.2, 14), M.clay, 2.9, 0.4 + 1.6, -1.6)
    const conveyor = new THREE.BoxGeometry(3.4, 0.12, 0.22); conveyor.rotateZ(0.32)
    site(conveyor, M.steel, -2.6, 1.1, 0.4)
    for (let i = 0; i < 3; i++) site(rbox(2.6, 0.7, 0.9, 0.05), M.clay, 1.4, 0.4 + 0.35, 0.6 + i * 1.05)
    anchors.push({ id: 'built', x: -0.8, y: 2.8, z: -0.6 }, { id: 'todo', x: 1.4, y: 1.5, z: 1.6 })
  }

  // trees where nothing is built
  const tp: [number, number, number][] = []
  for (let i = 0; tp.length < 34 && i < 500; i++) {
    const x = (rand(i, seed + 21) - 0.5) * (W - 0.7), z = (rand(i, seed + 22) - 0.5) * (D - 0.7)
    if (isLine && distToRoute(x, z) < 1.2) continue
    if (!isLine && Math.abs(x) < 4.6 && Math.abs(z) < 2.6) continue
    if (coastal && x > -0.4) continue
    tp.push([x, ground(x, z), z])
  }
  if (!isLine) root.add(trees(tp, M, 0.8))

  const center = new THREE.Vector3(0, 0.6, 0)
  const az = -0.5, el = params.compact ? 0.68 : 0.6
  // the country fills the picture: its near corners may run past the edge, the work itself never does
  const country = new THREE.Box3(new THREE.Vector3(-W / 2 + 0.5, 0, -D / 2 + 0.9), new THREE.Vector3(W / 2 - 0.6, 1.0, D / 2 - 0.9))
  return {
    frame: (t) => {
      const turn = az + Math.sin((t / 24) * Math.PI * 2) * 0.07
      if (isLine) fitObject(stage, country, turn, params.compact ? el - 0.02 : el - 0.08)
      else fitBox(stage, center, W + 0.6, 1.4, D + 0.6, turn, el, params.compact ? 1.0 : 1.02)
      for (const f of frames) f(t)
    },
    anchors: () => anchors,
  }
}

export default build
