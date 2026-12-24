import * as THREE from 'three'
import { unzip } from './pack'
import { SHARED } from './scenes/places/shared.gen'

// The light a model stands in, worked out beforehand (scripts/places/light.py says how and why). Reading it takes a
// millisecond or two; working it out on a small graphics chip under Windows stopped the whole browser for over a second.

const kept = new Map<string, Promise<{ data: Uint16Array<ArrayBuffer>; w: number; h: number }>>()

const read = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  const buf = await unzip(res), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { v: number; w: number; h: number }
  if (head.v !== 1) throw new Error(`${url}: unknown light version ${head.v}`)
  const { w, h } = head, N = w * h, lo = new Uint8Array(buf, 4 + n, N * 3), hi = new Uint8Array(buf, 4 + n + N * 3, N * 3), data = new Uint16Array(N * 4)
  for (let c = 0, i = 0; c < 3; c++) for (let y = 0; y < h; y++) for (let x = 0, v = 0; x < w; x++, i++) {
    const z = lo[i] | (hi[i] << 8)
    v = (v + (z & 1 ? -(z + 1) / 2 : z / 2)) & 0xffff
    data[(y * w + x) * 4 + c] = v
  }
  for (let i = 3; i < data.length; i += 4) data[i] = 0x3c00                       // one, as a half
  return { data, w, h }
}

/** `sky`: a clear sky with the sun due south, 41 degrees up. `room`: the plain bright room of the charts. */
export async function lightOf(which: 'sky' | 'room'): Promise<THREE.DataTexture> {
  const url = `/3d/s/${which === 'sky' ? SHARED.lightSky : SHARED.lightRoom}`
  if (!kept.has(url)) kept.set(url, read(url).catch((e) => { kept.delete(url); throw e }))
  const { data, w, h } = await kept.get(url)!
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType, THREE.CubeUVReflectionMapping as unknown as THREE.Mapping, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping, THREE.LinearFilter, THREE.LinearFilter)
  t.generateMipmaps = false; t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true
  return t
}
