import * as THREE from 'three'

// What grows and lies loose round the reader: woods, bushes, grass, stones.
//
// None of it is stored. Each kind is a square of seeds that moves along with the reader; every seed keeps its own spot on the land, so
// whoever comes back finds the same tuft. Whether anything comes up at a spot is asked once, when the square reaches it: of the map
// of kinds, of the satellite's colour, of the maps of water, roads and roofs. Before each drawing those in view are handed to the chip
// and no others: of forty thousand seeds that is a few thousand.

type Dots = { w: number; h: number; data: ArrayLike<number> }
/** The maps of a place, as numbers. `dots`: the satellite picture at half its size; `high`: the height of the land in model units. */
export type Land = { dots: Dots; free: Dots; kinds: Dots; wet: Dots; high: { nx: number; ny: number; data: ArrayLike<number> } }

export const fract = (v: number) => v - Math.floor(v)
export const ease = (a: number, b: number, t: number) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u) }
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const s = i / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
// the same two as in the shaders (place-looks.ts, PATCHES)
const hash = (x: number, y: number) => { let a = fract(x * 0.1031), b = fract(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c) }
export const soft = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b }
export const growth = (x: number, y: number) => ease(0.32, 0.66, soft(x / 8.6, y / 8.6) * 0.62 + soft(x / 2.3 + 17, y / 2.3 + 17) * 0.38)

/** Questions to the maps of a place, at a spot of the picture: from nought to one across and down. */
export function askLand(land: Land) {
  const four = (d: Dots, u: number, v: number, n: number, o: number) => { const x = Math.min(d.w - 1.001, Math.max(0, u * d.w - 0.5)), y = Math.min(d.h - 1.001, Math.max(0, v * d.h - 0.5)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = (j * d.w + i) * n + o, w = d.w * n; return (d.data[k] * (1 - a) + d.data[k + n] * a) * (1 - b) + (d.data[k + w] * (1 - a) + d.data[k + w + n] * a) * b }
  const colour: [number, number, number] = [0, 0, 0]
  return {
    /** Nothing grows on a road, a roof, paving, a work or water. */
    free: (u: number, v: number) => u > 0 && v > 0 && u < 1 && v < 1 && four(land.free, u, v, 4, 0) > 153 && four(land.wet, u, v, 1, 0) < 119.8,
    /** Whether the satellite saw water there: over 128 it did. */
    wet: (u: number, v: number) => four(land.wet, u, v, 1, 0),
    // from 12 on it is sown land, with the direction of its rows (place-looks.ts, kindAt)
    kind: (u: number, v: number) => { const k = land.kinds, q = k.data[(Math.min(k.h - 1, Math.floor(v * k.h)) * k.w + Math.min(k.w - 1, Math.floor(u * k.w))) * 4]; return q > 11 ? 4 + ((q - 12) >> 6) : q },
    high: (u: number, v: number) => { const { nx, ny, data } = land.high, x = Math.min(nx - 1.001, Math.max(0, u * (nx - 1))), y = Math.min(ny - 1.001, Math.max(0, v * (ny - 1))), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = j * nx + i; return (data[k] * (1 - a) + data[k + 1] * a) * (1 - b) + (data[k + nx] * (1 - a) + data[k + nx + 1] * a) * b },
    /** The satellite's colour there, as light. The same three numbers are used again by the next call. */
    seen: (u: number, v: number) => { const d = land.dots, x = Math.min(d.w - 1.001, Math.max(0, u * d.w - 0.5)), y = Math.min(d.h - 1.001, Math.max(0, v * d.h - 0.5)), i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = (j * d.w + i) * 4, w = d.w * 4; for (let c = 0; c < 3; c++) colour[c] = (LINEAR[d.data[k + c]] * (1 - a) + LINEAR[d.data[k + 4 + c]] * a) * (1 - b) + (LINEAR[d.data[k + w + c]] * (1 - a) + LINEAR[d.data[k + w + 4 + c]] * a) * b; return colour },
  }
}
export type Ask = ReturnType<typeof askLand>

/** The sloping sides of banks, for stones to lie on: how high a side stands at a spot, or nothing where there is none. */
export function sidesOf(solids: { at: number[]; half: number; top: number; run: number; shelf?: [number, number]; flat?: boolean }[]) {
  const banks = solids.filter((s) => !s.flat && s.run > 1.2).map((s) => { const xs = s.at.filter((_, i) => !(i & 1)), zs = s.at.filter((_, i) => i & 1), wide = s.half + (s.shelf?.[1] ?? 0) + s.run * 0.8; return { ...s, box: [Math.min(...xs) - wide, Math.min(...zs) - wide, Math.max(...xs) + wide, Math.max(...zs) + wide] } })
  return (x: number, z: number, land: number) => {
    let y = land
    for (const s of banks) {
      if (x < s.box[0] || z < s.box[1] || x > s.box[2] || z > s.box[3]) continue
      let near = Infinity
      for (let i = 0; i + 3 < s.at.length; i += 2) { const ax = s.at[i], az = s.at[i + 1], dx = s.at[i + 2] - ax, dz = s.at[i + 3] - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); near = Math.min(near, Math.hypot(x - ax - dx * k, z - az - dz * k)) }
      let out = near - s.half
      if (out < 0) return null
      if (s.shelf) out -= Math.min(s.shelf[1], Math.max(0, out - s.shelf[0]))
      y = Math.max(y, s.top - out / s.run)
    }
    return y > land ? y : null
  }
}
export type Sides = ReturnType<typeof sidesOf>

/** `n` seeds spread evenly over a square, one to a cell, so nothing clumps and nothing is left bald: four numbers each. */
export function seedsOf(n: number) {
  const side = Math.round(Math.sqrt(n)), a = new Float32Array(side * side * 4), odd = (i: number, k: number) => { const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s) }
  for (let i = 0; i < side * side; i++) a.set([((i % side) + odd(i, 1)) / side, (Math.floor(i / side) + odd(i, 2)) / side, odd(i, 3), odd(i, 4)], i * 4)
  return a
}

/** Six numbers a plant or a stone has besides its spot: how high it stands, its size, then four of its own (trees.ts says which). */
export type Comes = (u: number, v: number, x: number, z: number, dice1: number, dice2: number, out: Float32Array, at: number) => boolean

/** One square of seeds. `span` is its side in model units, `comes` says what comes up where. */
export class Field {
  readonly n: number; readonly at: THREE.InstancedBufferAttribute; readonly how: THREE.InstancedBufferAttribute
  /** Where the square lies, and how far from its middle things begin to shrink away, as a share of half its side. */
  readonly ring = { value: new THREE.Vector4(0, 0, 1, 0.8) }
  count = 0
  private cx: Int32Array; private cz: Int32Array; private up: Uint8Array; readonly all: Float32Array
  constructor(private seeds: Float32Array, readonly span: number, private comes: Comes, room: number, fade: number) {
    this.n = seeds.length / 4; this.cx = new Int32Array(this.n).fill(0x7fffffff); this.cz = new Int32Array(this.n); this.up = new Uint8Array(this.n); this.all = new Float32Array(this.n * 8)
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4); this.how = new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4); this.at.setUsage(THREE.DynamicDrawUsage); this.how.setUsage(THREE.DynamicDrawUsage); this.ring.value.set(0, 0, span / 2, fade)
  }
  /** Lays the square round a spot. Only seeds that this carries to new ground are asked again. */
  settle(x: number, z: number) {
    const { seeds: s, span, cx, cz, up, all } = this; this.ring.value.x = x; this.ring.value.y = z
    for (let i = 0, o = 0; i < this.n; i++, o += 4) {
      const bx = s[o] * span, bz = s[o + 1] * span, ix = Math.floor((x - bx) / span + 0.5), iz = Math.floor((z - bz) / span + 0.5)
      if (ix === cx[i] && iz === cz[i]) continue
      cx[i] = ix; cz[i] = iz; const px = bx + ix * span, pz = bz + iz * span, k = i * 8; all[k] = px; all[k + 2] = pz; up[i] = this.comes(px / 16 + 0.5, pz / 12 + 0.5, px, pz, s[o + 2], s[o + 3], all, k) ? 1 : 0
    }
  }
  /** Those a camera has in view, or whose shadow it may have. `planes`: the four sides of the view; `size`: how high the highest stands, times how far its shadow falls. */
  pick(planes: THREE.Plane[], size: number, reach = 1e9, eye?: THREE.Vector3) {
    const { up, all, n } = this, at = this.at.array as Float32Array, how = this.how.array as Float32Array, room = at.length / 4, c = planes.map((p) => [p.normal.x, p.normal.y, p.normal.z, p.constant] as const), [a0, a1, a2, a3] = c; let m = 0
    for (let i = 0, k = 0; i < n && m < room; i++, k += 8) {
      if (!up[i]) continue
      const x = all[k], y = all[k + 1], z = all[k + 2], r = -all[k + 3] * size
      if (x * a0[0] + y * a0[1] + z * a0[2] + a0[3] < r || x * a1[0] + y * a1[1] + z * a1[2] + a1[3] < r || x * a2[0] + y * a2[1] + z * a2[2] + a2[3] < r || x * a3[0] + y * a3[1] + z * a3[2] + a3[3] < r) continue
      if (eye && Math.abs(x - eye.x) + Math.abs(z - eye.z) > reach * 1.42) continue
      const o = m++ * 4; at[o] = x; at[o + 1] = y; at[o + 2] = z; at[o + 3] = all[k + 3]; how[o] = all[k + 4]; how[o + 1] = all[k + 5]; how[o + 2] = all[k + 6]; how[o + 3] = all[k + 7]
    }
    this.count = m
    for (const b of [this.at, this.how]) { b.clearUpdateRanges(); b.addUpdateRange(0, Math.max(1, m) * 4); b.needsUpdate = true }
    return m
  }
  /** Every one that came up within `far` of a spot. */
  near(x: number, z: number, far: number, take: (k: number, d: number) => void) {
    const { up, all, n } = this
    for (let i = 0, k = 0; i < n; i++, k += 8) { if (!up[i]) continue; const dx = all[k] - x, dz = all[k + 2] - z; if (dx > far || dx < -far || dz > far || dz < -far) continue; const d = Math.hypot(dx, dz); if (d < far) take(k, d) }
  }
}
