// Reads a place's pack: one small file with the land's shape, its water, and every tree, building and road on it.
// Made by scripts/make_places.py; the writer and this reader are the two halves of one format.
//
// WHY A FORMAT OF OUR OWN
// A place holds up to 26,000 buildings and 20,000 trees. As ordinary JSON that is several megabytes. Here each number
// is written as the step from its neighbour, which is nearly always small and fits in one byte, and the whole is then
// gzipped: 40 to 250 KB for a place. The browser unzips it itself (DecompressionStream); no decoder is downloaded.

export type Homes = { n: number; big: number; x: Float32Array; y: Float32Array; w: Float32Array; d: Float32Array; turn: Float32Array; h: Float32Array }
export type Trees = { n: number; quarter: number; half: number; x: Float32Array; y: Float32Array; h: Float32Array; r: Float32Array }
export type Line = { kind: number; bridge: boolean; at: Float32Array }
export type Shape = { h: number; at: Float32Array }
export type Area = { kind: number; rings: Float32Array[] }
export type Pack = {
  slug: string; date: string; width: number; nx: number; ny: number; base: number
  /** Where the sun stood when the satellite passed: degrees clockwise from north, and degrees up. */
  sun: [number, number]
  /** How far apart trees were thinned to, in metres; 0 when every crown is here. */
  far: number
  heights: Float32Array; wet: Uint8Array; wetSize: [number, number]
  trees: Trees; homes: Homes; shapes: Shape[]; roads: Line[]; areas: Area[]
  /** The land round the place out to the horizon, on a square grid stretched by x = A sinh(k u), u from -1 to 1. */
  round: { half: number; A: number; k: number; n: number; heights: Float32Array; wn: number; wet: Uint8Array } | null
}

export async function unzip(res: Response): Promise<ArrayBuffer> {
  if (typeof DecompressionStream !== 'undefined' && res.body) {
    return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  }
  // Safari before 16.4 cannot unzip by itself: only those phones fetch this small helper
  const { gunzipSync } = await import('three/addons/libs/fflate.module.js')
  return gunzipSync(new Uint8Array(await res.arrayBuffer())).buffer as ArrayBuffer
}

class Reader {
  private i = 0
  private b: Uint8Array
  constructor(b: Uint8Array) { this.b = b }
  byte() { return this.b[this.i++] }
  /** A whole number, seven bits to a byte. */
  u() { let n = 0, s = 1, c: number; do { c = this.b[this.i++]; n += (c & 127) * s; s *= 128 } while (c & 128); return n }
  /** A step up or down. */
  s() { const n = this.u(); return n % 2 ? -(n + 1) / 2 : n / 2 }
  /** A line of points, half a metre to a step. */
  points(n: number) { const out = new Float32Array(n * 2); let x = 0, y = 0; for (let k = 0; k < n; k++) { x += this.s(); y += this.s(); out[2 * k] = x / 2; out[2 * k + 1] = y / 2 } return out }
}

export async function openPack(url: string): Promise<Pack> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const buf = await unzip(res), n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))
  if (head.v !== 1) throw new Error(`${url}: unknown pack version ${head.v}`)
  const sec = (k: string) => new Uint8Array(buf, 4 + n + head.at[k][0], head.at[k][1])
  const { nx, ny } = head as { nx: number; ny: number }

  // the land: each height was written as the step from what its three neighbours foretell
  const lo = sec('land'), N = nx * ny, q = new Int32Array(N), heights = new Float32Array(N)
  for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
    const z = lo[i] | (lo[N + i] << 8), step = z & 1 ? -(z + 1) / 2 : z / 2
    q[i] = step + (x ? q[i - 1] : 0) + (y ? q[i - nx] : 0) - (x && y ? q[i - nx - 1] : 0)
    heights[i] = head.base + q[i] / 5
  }
  const [ww, wh] = head.wet as [number, number], ws = sec('water'), wet = new Uint8Array(ww * wh)
  for (let y = 0, i = 0; y < wh; y++) for (let x = 0; x < ww; x++, i++) wet[i] = ws[i] + (x ? wet[i - 1] : 0) + (y ? wet[i - ww] : 0) - (x && y ? wet[i - ww - 1] : 0)

  const rt = new Reader(sec('trees')), groups: number[] = [], tv: number[] = []
  for (let g = 0; g < 3; g++) { const c = rt.u(); groups.push(c); let x = 0, y = 0; for (let k = 0; k < c; k++) { x += rt.s(); y += rt.s(); tv.push(x / 2, y / 2, rt.byte() / 2, rt.byte() / 4) } }
  const tn = tv.length / 4, pick = (v: number[], w: number, k: number) => { const a = new Float32Array(v.length / w); for (let i = 0; i < a.length; i++) a[i] = v[i * w + k]; return a }
  const trees: Trees = { n: tn, quarter: groups[0], half: groups[0] + groups[1], x: pick(tv, 4, 0), y: pick(tv, 4, 1), h: pick(tv, 4, 2), r: pick(tv, 4, 3) }

  const rb = new Reader(sec('homes')), hv: number[] = []; let big = 0
  for (let g = 0; g < 2; g++) { const c = rb.u(); if (!g) big = c; let x = 0, y = 0; for (let k = 0; k < c; k++) { x += rb.s(); y += rb.s(); hv.push(x / 2, y / 2, rb.u() / 2, rb.u() / 2, (rb.byte() * 1.5 * Math.PI) / 180, rb.byte() / 2) } }
  const homes: Homes = { n: hv.length / 6, big, x: pick(hv, 6, 0), y: pick(hv, 6, 1), w: pick(hv, 6, 2), d: pick(hv, 6, 3), turn: pick(hv, 6, 4), h: pick(hv, 6, 5) }

  const rs = new Reader(sec('shapes')), shapes: Shape[] = []
  for (let k = rs.u(); k > 0; k--) { const h = rs.byte() / 2; shapes.push({ h, at: rs.points(rs.u()) }) }
  const rr = new Reader(sec('roads')), roads: Line[] = []
  for (let k = rr.u(); k > 0; k--) { const c = rr.byte(); roads.push({ kind: c & 15, bridge: !!(c & 16), at: rr.points(rr.u()) }) }
  const ra = new Reader(sec('areas')), areas: Area[] = []
  for (let k = ra.u(); k > 0; k--) { const kind = ra.byte(), rings: Float32Array[] = []; for (let r = ra.u(); r > 0; r--) rings.push(ra.points(ra.u())); areas.push({ kind, rings }) }
  let round: Pack['round'] = null
  if (head.round) {
    const { half, A, k, n, wn } = head.round as { half: number; A: number; k: number; n: number; wn: number }, fl = sec('farland'), M = n * n, z = new Int32Array(M), far = new Float32Array(M), fw = sec('farwet'), pool = new Uint8Array(wn * wn)
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const v = fl[i] | (fl[M + i] << 8); z[i] = (v & 1 ? -(v + 1) / 2 : v / 2) + (x ? z[i - 1] : 0) + (y ? z[i - n] : 0) - (x && y ? z[i - n - 1] : 0); far[i] = z[i] / 2 }
    for (let y = 0, i = 0; y < wn; y++) for (let x = 0; x < wn; x++, i++) pool[i] = fw[i] + (x ? pool[i - 1] : 0) + (y ? pool[i - wn] : 0) - (x && y ? pool[i - wn - 1] : 0)
    round = { half, A, k, n, heights: far, wn, wet: pool }
  }
  return { slug: head.slug, date: head.date, width: head.width, nx, ny, base: head.base, sun: head.sun, far: head.far, heights, wet, wetSize: [ww, wh], trees, homes, shapes, roads, areas, round }
}
