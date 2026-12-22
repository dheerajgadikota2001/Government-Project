import * as THREE from 'three'

// Surface detail drawn once on canvases: no image files to download, and sharp up close.
// Each texture tiles seamlessly (the noise is sampled on a torus), so a small canvas can cover a
// large surface many times without a visible seam. Made once per page and shared by every model.

const cache = new Map<string, THREE.CanvasTexture>()

// The noise here is asked for millions of times while a model is being built, so its random numbers are read from a
// table. The kit's own noise works each one out with a sine: on a phone that was most of the wait for a model.
const TABLE = new Float32Array(65536)
for (let i = 0, s = 1234567; i < 65536; i++) { s = Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9 | 0; TABLE[i] = ((s ^ (s >>> 13)) >>> 0) / 4294967296 }
function noise(x: number, y: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), k = Math.imul(seed, 83492791)
  const x0 = Math.imul(xi, 73856093), x1 = Math.imul(xi + 1, 73856093), y0 = Math.imul(yi, 19349663), y1 = Math.imul(yi + 1, 19349663)
  const a = TABLE[(x0 ^ y0 ^ k) & 65535], b = TABLE[(x1 ^ y0 ^ k) & 65535], c = TABLE[(x0 ^ y1 ^ k) & 65535], d = TABLE[(x1 ^ y1 ^ k) & 65535]
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
function fbm(x: number, y: number, seed: number, oct: number) {
  let f = 0, amp = 0.5, fr = 1
  for (let i = 0; i < oct; i++) { f += amp * noise(x * fr, y * fr, seed + i * 13); amp *= 0.5; fr *= 2 }
  return f
}

function tileable(N: number, f: (u: number, v: number) => number) {
  // sample noise on a torus so the left edge meets the right and the top meets the bottom
  const h = new Float32Array(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = (x / N) * Math.PI * 2, b = (y / N) * Math.PI * 2
    h[y * N + x] = f(Math.cos(a) + Math.cos(b) * 0.37, Math.sin(a) + Math.sin(b) * 0.37 + Math.cos(b) * 0.61)
  }
  return h
}

/** A normal map from tileable noise: `rough` for rock, `fine` for concrete, `ground` for soil. */
export function normalTex(kind: 'rock' | 'fine' | 'ground', repeat = 1) {
  const key = 'n-' + kind
  let tex = cache.get(key)
  if (!tex) {
    const N = 512
    const cfg = { rock: { s: 3.2, o: 5, k: 2.4, seed: 31 }, fine: { s: 7, o: 3, k: 1.6, seed: 47 }, ground: { s: 6, o: 4, k: 1.8, seed: 59 } }[kind]
    const h = tileable(N, (u, v) => fbm(u * cfg.s + 11, v * cfg.s + 3, cfg.seed, cfg.o))
    const cv = document.createElement('canvas'); cv.width = cv.height = N
    const ctx = cv.getContext('2d')!
    const img = ctx.createImageData(N, N)
    const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)]
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * cfg.k, dy = (at(x, y + 1) - at(x, y - 1)) * cfg.k
      const l = Math.hypot(dx, dy, 1)
      const i = (y * N + x) * 4
      img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255; img.data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255; img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255; img.data[i + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    tex = new THREE.CanvasTexture(cv)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = 8
    cache.set(key, tex)
  }
  const t = tex.clone()
  t.needsUpdate = true
  t.repeat.set(repeat, repeat)
  return t
}

/** Concrete or rock colour with gentle blotches, so large surfaces are not flat paint. */
export function colorTex(base: string, spread = 0.07, repeat = 1, seed = 5) {
  const key = `c-${base}-${spread}-${seed}`
  let tex = cache.get(key)
  if (!tex) {
    const N = 256
    const h = tileable(N, (u, v) => fbm(u * 5 + seed, v * 5, seed, 4))
    const cv = document.createElement('canvas'); cv.width = cv.height = N
    const ctx = cv.getContext('2d')!
    const img = ctx.createImageData(N, N)
    // the canvas holds sRGB values: read the colour back in sRGB, or every surface comes out too dark
    const c = { r: 0, g: 0, b: 0 }
    new THREE.Color(base).getRGB(c, THREE.SRGBColorSpace)
    for (let i = 0; i < N * N; i++) {
      const k = 1 + (h[i] - 0.5) * spread * 2
      img.data[i * 4] = Math.min(255, c.r * 255 * k); img.data[i * 4 + 1] = Math.min(255, c.g * 255 * k); img.data[i * 4 + 2] = Math.min(255, c.b * 255 * k); img.data[i * 4 + 3] = 255
    }
    ctx.putImageData(img, 0, 0)
    tex = new THREE.CanvasTexture(cv)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.anisotropy = 8
    cache.set(key, tex)
  }
  const t = tex.clone()
  t.needsUpdate = true
  t.repeat.set(repeat, repeat)
  return t
}
