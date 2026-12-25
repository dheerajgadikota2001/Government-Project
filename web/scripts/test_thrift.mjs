// The shorter lists of triangles a moving place is drawn from (src/three/scenes/thrift.ts). A mistake here is a hole in the
// land or a road that leaves its course, and shows only while the model moves. Run: npm run test:3d
import { build } from 'esbuild'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
const out = join(tmpdir(), `thrift-${process.pid}.mjs`)
await build({ entryPoints: [fileURLToPath(new URL('../src/three/scenes/thrift.ts', import.meta.url))], format: 'esm', bundle: true, outfile: out, logLevel: 'warning' })
const { sparse, belt, missed, worth, listsOf, choose } = await import(pathToFileURL(out).href)
let ok = true
const expect = (name, cond, more = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ` ${JSON.stringify(more)}`)); if (!cond) ok = false }

// 1. A tile, however much of it is left out, covers its square exactly once, faces up, and keeps every point of its rim.
const W = 101, at = (i) => [i % W, Math.floor(i / W)]
for (const [c0, c1, r0, r1] of [[0, 50, 0, 50], [50, 97, 0, 33], [10, 60, 40, 91], [0, 7, 0, 5], [3, 4, 0, 9]]) for (const s of [1, 2, 4]) {
  const ix = sparse(W, c0, c1, r0, r1, s), seen = new Set(ix), edges = new Map()
  let area = 0, down = 0, lost = 0, open = 0
  for (let k = 0; k < ix.length; k += 3) {
    const t = [ix[k], ix[k + 1], ix[k + 2]], [A, B, C] = t.map(at), z = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])
    if (z >= 0) down++
    area += Math.abs(z) / 2
    for (let e = 0; e < 3; e++) { const p = t[e], q = t[(e + 1) % 3], key = p < q ? `${p} ${q}` : `${q} ${p}`; edges.set(key, (edges.get(key) ?? 0) + 1) }
  }
  for (let y = r0; y <= r1; y++) for (let x = c0; x <= c1; x++) if ((x === c0 || x === c1 || y === r0 || y === r1) && !seen.has(y * W + x)) lost++
  for (const [k, n] of edges) {
    const [A, B] = k.split(' ').map((i) => at(+i)), rim = [[0, c0], [0, c1], [1, r0], [1, r1]].some(([d, v]) => A[d] === v && B[d] === v)
    if (n !== (rim ? 1 : 2) || (rim && Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) !== 1)) open++
  }
  expect(`tile ${c1 - c0} by ${r1 - r0}, every ${{ 1: 'point', 2: 'second point', 4: 'fourth point' }[s]}: ${ix.length / 3} triangles, no hole and no gap`, area === (c1 - c0) * (r1 - r0) && !down && !lost && !open, { area, down, lost, open })
}
expect('every second point leaves about a quarter of the triangles', sparse(W, 0, 50, 0, 50, 2).length < 0.3 * sparse(W, 0, 50, 0, 50, 1).length)

const pool = (c, e, r) => c < 20 && r < 20, wetOnly = sparse(W, 0, 50, 0, 50, 4, pool), bed = new Set(); { const ix = sparse(W, 0, 50, 0, 50, 4); for (let k = 0; k < ix.length; k += 3) bed.add(`${ix[k]} ${ix[k + 1]} ${ix[k + 2]}`) }
expect('water that leaves out the points its bed leaves out is made of the very same triangles', wetOnly.length > 0 && wetOnly.length < 2 * 25 * 3 * 4 && wetOnly.every((_, k) => k % 3 || bed.has(`${wetOnly[k]} ${wetOnly[k + 1]} ${wetOnly[k + 2]}`)), wetOnly.length)

// Where two waters meet, a few small squares are laid by hand. The larger square round them must give up only those: left out whole, it was a hole with the green bed in it.
for (const s of [2, 4]) {
  const theirs = new Set(['9 9', '10 9', '21 30']), own = (x, y) => !theirs.has(`${x} ${y}`), ix = sparse(W, 0, 50, 0, 50, s, (c, e, r, b) => { for (let y = r; y < b; y++) for (let x = c; x < e; x++) if (!own(x, y)) return 'each'; return true }, own), over = new Map()
  for (let k = 0; k < ix.length; k += 3) {                                  // which small squares does each triangle lie over, and by how much
    const [A, B, C] = [ix[k], ix[k + 1], ix[k + 2]].map(at), x0 = Math.min(A[0], B[0], C[0]), x1 = Math.max(A[0], B[0], C[0]), y0 = Math.min(A[1], B[1], C[1]), y1 = Math.max(A[1], B[1], C[1]), side = (P, Q, x, y) => (Q[0] - P[0]) * (y - P[1]) - (Q[1] - P[1]) * (x - P[0])
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) for (const [u, v] of [[0.21, 0.37], [0.79, 0.63]]) { const q = [side(A, B, x + u, y + v), side(B, C, x + u, y + v), side(C, A, x + u, y + v)]; if (q.every((n) => n < 0) || q.every((n) => n > 0)) over.set(`${x} ${y}`, (over.get(`${x} ${y}`) ?? 0) + 1) }
  }
  let holes = 0, twice = 0; for (let y = 0; y < 50; y++) for (let x = 0; x < 50; x++) { const n = over.get(`${x} ${y}`) ?? 0; if (n < (own(x, y) ? 2 : 0)) holes++; if (n > (own(x, y) ? 2 : 0)) twice++ }
  expect(`water round three squares laid by hand, every ${s === 2 ? 'second' : 'fourth'} point: only those three are left out`, !holes && !twice, { holes, twice })
}

// 1b. The rings round a place: whatever stretches keep their points, they cover the belt exactly once and no seam opens.
const few = []; for (let k = 0; k <= 60; k++) if (k % 3 === 0 || k === 31) few.push(k)
let dice = 7; const throwIt = () => (dice = (dice * 16807) % 2147483647) / 2147483647
for (const share of [1, 0.6, 0.3, 0]) {
  const RINGS = 9, V = 61, keep = Array.from({ length: (RINGS + 1) * few.length }, () => throwIt() < share), whole = (j, q) => !j || keep[j * few.length + q], ix = belt(V, RINGS, few, 0, few.length - 1, whole), pt = (i) => [i % V, Math.floor(i / V)], edges = new Map()
  let area = 0, wrong = 0, open = 0, sign = 0
  for (let k = 0; k < ix.length; k += 3) {
    const t = [ix[k], ix[k + 1], ix[k + 2]], [A, B, C] = t.map(pt), z = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])
    sign ||= Math.sign(z); if (Math.sign(z) !== sign) wrong++
    area += Math.abs(z) / 2
    for (let e = 0; e < 3; e++) { const p = t[e], q = t[(e + 1) % 3], key = p < q ? `${p} ${q}` : `${q} ${p}`; edges.set(key, (edges.get(key) ?? 0) + 1) }
  }
  for (const [k, n] of edges) { const [A, B] = k.split(' ').map((i) => pt(+i)), rim = (A[1] === B[1] && (A[1] === 0 || A[1] === RINGS)) || (A[0] === B[0] && (A[0] === 0 || A[0] === 60)); if (n !== (rim ? 1 : 2)) open++ }
  const inner = new Set(ix.filter((i) => i < V))
  expect(`rings with ${share * 100}% of their stretches whole: ${ix.length / 3} triangles, no hole and no gap`, area === 60 * RINGS && !wrong && !open && inner.size === V, { area, wrong, open, inner: inner.size })
}

// 2. How far off the truth a thinned tile is.
const flat = new Float32Array(W * W).fill(7), slope = Float32Array.from({ length: W * W }, (_, i) => (i % W) * 0.8 + Math.floor(i / W) * 0.3), hills = Float32Array.from({ length: W * W }, (_, i) => 30 * Math.sin((i % W) / 6))
expect('level land and an even slope lose nothing', missed(flat, W, 0, 50, 0, 50, 4) === 0 && missed(slope, W, 0, 50, 0, 50, 4) < 1e-4)
expect('hills lose more the more is left out', missed(hills, W, 0, 50, 0, 50, 2) > 0.1 && missed(hills, W, 0, 50, 0, 50, 4) > missed(hills, W, 0, 50, 0, 50, 2))
const dam = flat.slice(), marked = new Uint8Array(W * W); dam[25 * W + 25] = 19; marked[25 * W + 25] = 1
expect('one spot out of place in a level tile is let go, but not under a dam or along a shore', missed(dam, W, 0, 50, 0, 50, 2) === 0 && missed(dam, W, 0, 50, 0, 50, 2, marked) === 12)

// 3. A road keeps the points that hold it to its course, and both its ends.
const road = Array.from({ length: 200 }, (_, i) => [i * 10, Math.sin(i / 30) * 40, i > 100 ? 12 : 3])
for (const slack of [0.2, 1.5]) {
  const keep = worth(road, slack)
  let worst = 0
  for (let j = 1; j < keep.length; j++) for (let i = keep[j - 1]; i <= keep[j]; i++) {
    const a = road[keep[j - 1]], b = road[keep[j]], l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2, t = ((road[i][0] - a[0]) * (b[0] - a[0]) + (road[i][1] - a[1]) * (b[1] - a[1])) / l
    worst = Math.max(worst, Math.hypot(road[i][0] - a[0] - (b[0] - a[0]) * t, road[i][1] - a[1] - (b[1] - a[1]) * t), Math.abs(road[i][2] - a[2] - (b[2] - a[2]) * t))
  }
  expect(`a road held to ${slack} m: ${keep.length} of 200 points, never more than ${worst.toFixed(2)} m off`, worst <= slack + 1e-6 && keep[0] === 0 && keep.at(-1) === 199 && keep.length < 60, { worst, keep: keep.length })
}
expect('a straight, level lane is its two ends', worth(Array.from({ length: 90 }, (_, i) => [i * 9, i * 3, 5]), 0.2).length === 2)

// 4. One index holds all the lists, and each is found again.
const { geo, show } = listsOf({}, [[0, 1, 2, 2, 1, 3], [4, 5, 6], [7, 8, 9, 9, 8, 10]], { getBoundingSphere: () => null })
show(1); const one = [...geo.index.array].slice(geo.drawRange.start, geo.drawRange.start + geo.drawRange.count)
show(2); const two = [...geo.index.array].slice(geo.drawRange.start, geo.drawRange.start + geo.drawRange.count)
expect('each list is drawn whole and alone', one.join() === '4,5,6' && two.join() === '7,8,9,9,8,10', { one, two })

// 5. A piece shows the shortest list whose fault is finer than a dot, everything at rest, and does not go back and forth.
const shown = [], piece = { lists: { show: (i) => shown.push(i) }, away: (far) => far, fault: [0, 1, 4], now: 0 }, see = (far, dot) => { choose([piece], far, dot); return piece.now }
expect('near by everything, further off less and less', see(500, 0.001) === 0 && see(1500, 0.001) === 1 && see(6000, 0.001) === 2, shown)
expect('coming back it keeps the shorter list a little longer', see(4500, 0.001) === 2 && see(3500, 0.001) === 1 && see(1100, 0.001) === 1 && see(900, 0.001) === 0, shown)
expect('at rest it is drawn with all it has, however far', see(9000, 0.001) === 2 && see(9000, 0) === 0, shown)
console.log(ok ? '\nAll thrift checks passed.' : '\nFAILED')
process.exit(ok ? 0 : 1)
