import * as THREE from 'three'
import type { Pack } from '../pack'
import { mesh } from '../kit'
import { groundLook, waterLook, type Round, type Shared } from './place-looks'
import { farWoods, type Mix, type Sheets } from './trees'

// The land round a place, out to the horizon: real hills, rivers and towns, 70 to 90 km from side to side.
//
// It starts exactly on the edge of the place's own land, point for point, so no seam can open between the two, and
// grows outwards in rings, each a little wider than the last. What is near keeps its detail and what is far costs
// next to nothing: the whole ring is one drawing of a few thousand points.

export function farLand(G: Pack, o: { look: Shared; pic: THREE.Texture; ripple: THREE.Texture; tint: THREE.Color; sea: boolean; K: number; V: number; base: number; edge: [x: number, y: number, z: number][]; rings: number; level: number; sheets: Sheets; mix: Mix }) {
  const F = G.round!, { K, V, edge } = o, M = edge.length - 1, half = (G.width / 2) * K, S = (F.half / (G.width / 2)) * 0.995
  const wet = new THREE.DataTexture(F.wet, F.wn, F.wn, THREE.RedFormat); wet.minFilter = wet.magFilter = THREE.LinearFilter; wet.unpackAlignment = 1; wet.needsUpdate = true
  const R: Round = { pic: o.pic, wet, A: F.A, k: F.k }
  const height = (x: number, z: number) => {
    const g = (m: number) => Math.min(F.n - 1.001, Math.max(0, (Math.asinh(m / F.A) / F.k / 2 + 0.5) * (F.n - 1))), u = g(x / K), v = g(z / K), i = Math.floor(v) * F.n + Math.floor(u), a = u % 1, b = v % 1
    return F.heights[i] * (1 - a) * (1 - b) + F.heights[i + 1] * a * (1 - b) + F.heights[i + F.n] * (1 - a) * b + F.heights[i + F.n + 1] * a * b
  }
  const rows = o.rings, pos = new Float32Array((rows + 1) * (M + 1) * 3), ix = new Uint32Array(rows * M * 6)
  for (let j = 0, i = 0; j <= rows; j++) {
    const s = Math.exp((Math.log(S) * j) / rows), t = Math.min(1, Math.max(0, (s - 1) / 0.2)), mix = t * t * (3 - 2 * t)
    for (let k = 0; k <= M; k++, i += 3) {
      const x = edge[k][0] * s, z = edge[k][2] * s, far = Math.max(0, Math.hypot(x, z) - half) / K
      pos[i] = x; pos[i + 2] = z
      // the earth is round: land 30 km off lies some sixty metres lower than a flat map says
      pos[i + 1] = edge[k][1] * (1 - mix) + (height(x, z) - o.base) * V * mix - ((far * far) / 14.8e6) * K
    }
  }
  let n = 0
  for (let j = 0; j < rows; j++) for (let k = 0; k < M; k++) { const a = j * (M + 1) + k, b = a + 1, c = a + M + 1, d = c + 1; ix[n++] = a; ix[n++] = b; ix[n++] = c; ix[n++] = b; ix[n++] = d; ix[n++] = c }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeVertexNormals()
  const land = mesh(g, groundLook(o.look, R), false, true), out = new THREE.Group()
  land.frustumCulled = false; land.userData.noFit = true; out.add(land)
  out.add(farWoods(o.look, o.sheets, R, F, { base: o.base, mix: o.mix, level: o.level }))
  if (F.wet.some((v) => v > 100)) { const w = new THREE.Mesh(g, waterLook(o.look, o.ripple, o.tint, o.sea, R)); w.position.y = 0.0025; w.frustumCulled = false; w.renderOrder = 1; w.userData.noFit = true; out.add(w) }
  return out
}
