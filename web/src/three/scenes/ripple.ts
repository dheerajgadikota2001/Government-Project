import * as THREE from 'three'
import { rand } from '../kit'

/** Small waves for water to be lit by: thirty-four of them, whole waves to a tile, all heading roughly one way. Made once. */
let seaTex: THREE.CanvasTexture | null = null
export function seaNormal() {
  if (seaTex) return seaTex
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N
  const g = c.getContext('2d')!, img = g.createImageData(N, N)
  const waves = Array.from({ length: 34 }, (_, i) => {
    const k = 3 + Math.floor(rand(i, 61) * 17), a = 0.9 + (rand(i, 67) - 0.5) * 2.1          // whole waves per tile, around one heading
    const kx = Math.round(k * Math.cos(a)), ky = Math.round(k * Math.sin(a)), len = Math.max(1, Math.hypot(kx, ky))
    return { kx, ky, amp: 0.9 / Math.pow(len, 0.55), ph: rand(i, 71) * Math.PI * 2 }
  })
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0
    for (const w of waves) { const s = Math.cos(((w.kx * x + w.ky * y) / N) * Math.PI * 2 + w.ph) * w.amp * 0.045; dx += s * w.kx; dy += s * w.ky }
    const l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4
    img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255; img.data[i + 1] = ((-dy / l) * 0.5 + 0.5) * 255; img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255; img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  seaTex = new THREE.CanvasTexture(c)
  seaTex.wrapS = seaTex.wrapT = THREE.RepeatWrapping
  seaTex.anisotropy = 8
  return seaTex
}
