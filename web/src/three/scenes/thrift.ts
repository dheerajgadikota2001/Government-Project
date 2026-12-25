import * as THREE from 'three'

// Fewer triangles where nobody can tell.
//
// On the chip built into an ordinary laptop a moving frame takes as long as its triangles take: about 0.04 ms for every
// thousand (measured on an Intel UHD 630, 23 December 2026). A town of 26,000 houses with all its lanes had half a million
// of them, twenty milliseconds where a smooth frame has sixteen for everything. So a thing whose detail has become finer than a
// dot is drawn from a shorter list of the same points. The points themselves stay with the chip and only the list
// changes, so going from one to the other costs nothing.
//
// This is for a model in movement. At rest everything is drawn with all it has.

/** Several lists of triangles over one set of points, in one index; `show` says which of them is drawn. */
export type Lists = { geo: THREE.BufferGeometry; show: (which: number) => void }
export function listsOf(share: Record<string, THREE.BufferAttribute>, lists: ArrayLike<number>[], box: THREE.Box3): Lists {
  const geo = new THREE.BufferGeometry(), all = new Uint32Array(lists.reduce((a, l) => a + l.length, 0)), from: number[] = []
  let k = 0
  for (const l of lists) { from.push(k); all.set(l, k); k += l.length }
  for (const [name, a] of Object.entries(share)) geo.setAttribute(name, a)
  geo.setIndex(new THREE.BufferAttribute(all, 1)); geo.boundingBox = box; geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
  const show = (i: number) => { geo.setDrawRange(from[i], lists[i].length) }
  show(0)
  return { geo, show }
}

/** A part of the model that has shorter lists, and how far off the truth each of them is. While the model moves, a piece shows the
 *  shortest list whose fault is finer than a dot. `away`: how far the piece is from the eye, in the unit of `fault`. */
export type Piece = { lists: Pick<Lists, 'show'>; away: (eye: THREE.Vector3) => number; fault: number[]; now: number }
/** Choose for a drawing whose dots are `dot` wide, as a tangent; 0 asks for everything there is. */
export function choose(pieces: Piece[], eye: THREE.Vector3, dot: number) {
  for (const p of pieces) {
    const fine = p.away(eye) * dot * 0.8
    let i = p.fault.length - 1
    // a piece that shows a shorter list keeps it a little longer than it would take it up, so none goes back and forth
    while (i > 0 && p.fault[i] >= fine * (p.now >= i ? 1.25 : 1)) i--
    if (i !== p.now) { p.now = i; p.lists.show(i) }
  }
}

/** How far the eye is from a box; never nought. */
const _p = new THREE.Vector3()
export const awayFrom = (box: THREE.Box3, eye: THREE.Vector3) => Math.max(1e-4, box.clampPoint(eye, _p).distanceTo(eye))

/** Lists that lie on each other, like water on its bed, and change together: made the same way, neither comes through the other. */
export const together = (a: Pick<Lists, 'show'>, b: Pick<Lists, 'show'> | null): Pick<Lists, 'show'> => (b ? { show: (i) => { a.show(i); b.show(i) } } : a)

/** One tile of a grid of points, `w` to a row, with only every `s`-th point inside it. Along its rim every point stays, so it
 *  always meets its neighbours, however few of their points they are showing. `want` leaves out whole squares: from column c to e,
 *  from row r to b; or it says 'each', and the square keeps all its points, less the small ones that `own` does not want. */
export function sparse(w: number, c0: number, c1: number, r0: number, r1: number, s: number, want?: (c: number, e: number, r: number, b: number) => boolean | 'each', own: (x: number, y: number) => boolean = () => true): number[] {
  const out: number[] = [], at = (x: number, y: number) => y * w + x
  for (let r = r0; r < r1; r += s) for (let c = c0; c < c1; c += s) {
    const e = Math.min(c1, c + s), b = Math.min(r1, r + s)
    const how = want ? want(c, e, r, b) : true
    if (!how) continue
    // sides of this square that lie on the rim and have points of their own between the corners: left, foot, right, top
    const rim = [c === c0 && b - r > 1, b === r1 && e - c > 1, e === c1 && b - r > 1, r === r0 && e - c > 1]
    // the square is a fan of triangles opened from a corner that no such side touches
    const from = [0, 1, 2, 3].find((k) => !rim[k] && !rim[(k + 3) % 4])
    if (from == null || how === 'each') {                  // a sliver of a tile, one square wide, keeps all its points as well
      for (let y = r; y < b; y++) for (let x = c; x < e; x++) if (own(x, y)) out.push(at(x, y), at(x, y + 1), at(x + 1, y), at(x + 1, y), at(x, y + 1), at(x + 1, y + 1))
      continue
    }
    const ring: number[] = [], corner: number[] = []
    corner.push(ring.length); ring.push(at(c, r)); if (rim[0]) for (let y = r + 1; y < b; y++) ring.push(at(c, y))
    corner.push(ring.length); ring.push(at(c, b)); if (rim[1]) for (let x = c + 1; x < e; x++) ring.push(at(x, b))
    corner.push(ring.length); ring.push(at(e, b)); if (rim[2]) for (let y = b - 1; y > r; y--) ring.push(at(e, y))
    corner.push(ring.length); ring.push(at(e, r)); if (rim[3]) for (let x = e - 1; x > c; x--) ring.push(at(x, r))
    const o = corner[from], n = ring.length
    for (let i = 1; i < n - 1; i++) out.push(ring[o], ring[(o + i) % n], ring[(o + i + 1) % n])
  }
  return out
}

/** Land in rings of `w` points each, one round the other. `few` are the points of a ring that always stay; between two of them lies a
 *  stretch, and `whole` says of stretch q of ring j whether its other points are drawn too. Where a ring with all its points meets one
 *  with few, the two are sewn together, so no gap opens. Stretches q0 to q1; `want` leaves out what is not asked for. */
export function belt(w: number, rings: number, few: ArrayLike<number>, q0: number, q1: number, whole: (j: number, q: number) => boolean, want?: (j: number, q: number) => boolean): number[] {
  const out: number[] = []
  for (let q = q0; q < q1; q++) for (let j = 0; j < rings; j++) {
    if (want && !want(j, q)) continue
    const a = j * w, b = a + w, k0 = few[q], k1 = few[q + 1], mid = Math.floor((k0 + k1 + 1) / 2), inner = whole(j, q), outer = whole(j + 1, q)
    if (inner && outer) for (let k = k0; k < k1; k++) out.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k)
    else if (inner) { for (let k = k0; k < k1; k++) out.push(a + k, a + k + 1, k < mid ? b + k0 : b + k1); out.push(a + mid, b + k1, b + k0) }
    else if (outer) { for (let k = k0; k < k1; k++) out.push(k < mid ? a + k0 : a + k1, b + k + 1, b + k); out.push(a + k0, a + k1, b + mid) }
    else out.push(a + k0, a + k1, b + k0, a + k1, b + k1, b + k0)
  }
  return out
}

/** How far the land left out of such a tile lies above or below what is drawn instead, in the unit of `h`: all but the worst
 *  twentieth of it. Points marked in `exact` count one by one: under a dam or along a shore even one wrong spot shows, as earth that
 *  comes up through a floor or lies over the water. */
export function missed(h: ArrayLike<number>, w: number, c0: number, c1: number, r0: number, r1: number, s: number, exact?: ArrayLike<number>) {
  const off: number[] = []
  let worst = 0
  for (let r = r0; r < r1; r += s) for (let c = c0; c < c1; c += s) {
    const e = Math.min(c1, c + s), b = Math.min(r1, r + s), a = h[r * w + c], d = h[r * w + e], f = h[b * w + c], g = h[b * w + e]
    for (let y = r; y < b; y++) for (let x = c; x < e; x++) {
      if (y === r && x === c) continue
      const u = (x - c) / (e - c), v = (y - r) / (b - r)
      const i = y * w + x, by = Math.abs(h[i] - (a * (1 - u) * (1 - v) + d * u * (1 - v) + f * (1 - u) * v + g * u * v))
      off.push(by)
      if (exact?.[i] && by > worst) worst = by
    }
  }
  if (!off.length) return 0
  off.sort((p, q) => p - q)
  return Math.max(worst, off[Math.floor(off.length * 0.95)])
}

/** Which points of a line in the land, [x, y, height] in metres, can stand for all of it: with the others left out it runs
 *  nowhere more than `slack` metres beside, above or below its true course. The two ends always stay. */
export function worth(line: [number, number, number][], slack: number): number[] {
  const keep = new Uint8Array(line.length), todo: [number, number][] = [[0, line.length - 1]]
  keep[0] = keep[line.length - 1] = 1
  while (todo.length) {
    const [a, b] = todo.pop()!, [ax, ay, az] = line[a], dx = line[b][0] - ax, dy = line[b][1] - ay, dz = line[b][2] - az, l = dx * dx + dy * dy
    let worst = slack, at = -1
    for (let i = a + 1; i < b; i++) {
      const px = line[i][0] - ax, py = line[i][1] - ay, t = l ? Math.min(1, Math.max(0, (px * dx + py * dy) / l)) : 0
      const off = Math.max(Math.hypot(px - dx * t, py - dy * t), Math.abs(line[i][2] - az - dz * t))
      if (off > worst) { worst = off; at = i }
    }
    if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]) }
  }
  const out: number[] = []; for (let i = 0; i < keep.length; i++) if (keep[i]) out.push(i)
  return out
}
