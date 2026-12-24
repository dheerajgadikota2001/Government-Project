import type { DataTexture } from 'three'
import { loadPicture } from '../core'
import { lightOf } from '../light'
import { SHARED } from './places/shared.gen'

// The photographs every real place shares: the sky, the grain of the ground, and the trees. They are fetched with the
// first place a reader opens and come out of the browser's own store for every place after it.

export type Grain = { size: number; layers: number; data: Uint8Array<ArrayBuffer> }
export type Woods = { pic: ImageBitmap; nor: ImageBitmap }
export type Common = { sky: ImageBitmap; grain: Grain; woods: Woods; light: DataTexture }

const url = (f: string) => `/3d/s/${f}`
const kept = new Map<string, Promise<Grain>>()

/** The twelve ground photographs, cut out of their one sheet. Kept for the visit: every model needs the same ones. */
function grain(small: boolean) {
  const f = small ? SHARED.groundSmall : SHARED.ground
  if (!kept.has(f)) kept.set(f, loadPicture(url(f)).then((im) => {
    const size = im.width / 4, rows = im.height / size, layers = 4 * rows, data = new Uint8Array(size * size * 4 * layers)
    const c = document.createElement('canvas'); c.width = c.height = size
    const g = c.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
    for (let i = 0; i < layers; i++) { g.drawImage(im, (i % 4) * size, Math.floor(i / 4) * size, size, size, 0, 0, size, size); data.set(g.getImageData(0, 0, size, size).data, i * size * size * 4) }
    im.close()
    return { size, layers, data }
  }).catch((e) => { kept.delete(f); throw e }))
  return kept.get(f)!
}

/** The files `loadCommon` reads. */
export const commonFiles = (small: boolean) => [SHARED.lightSky, ...(small ? [SHARED.skySmall, SHARED.groundSmall, SHARED.treesSmall, SHARED.leansSmall] : [SHARED.sky, SHARED.ground, SHARED.trees, SHARED.leans])].map(url)

export async function loadCommon(small: boolean): Promise<Common> {
  const [light, sky, g, pic, nor] = await Promise.all([lightOf('sky'), loadPicture(url(small ? SHARED.skySmall : SHARED.sky)), grain(small), loadPicture(url(small ? SHARED.treesSmall : SHARED.trees)), loadPicture(url(small ? SHARED.leansSmall : SHARED.leans))])
  return { light, sky, grain: g, woods: { pic, nor } }
}
/** For a reader who has come down to the ground: sharper photographs of the same trees and the same sky, and grass. */
export type Close = { woods: Woods; grass: ImageBitmap; sky: ImageBitmap }
export const loadClose = async (small: boolean): Promise<Close> => {
  const [pic, nor, grass, sky] = await Promise.all([loadPicture(url(small ? SHARED.treesCloseSmall : SHARED.treesClose)), loadPicture(url(small ? SHARED.leansCloseSmall : SHARED.leansClose)), loadPicture(url(small ? SHARED.grassSmall : SHARED.grass)), loadPicture(url(small ? SHARED.skyCloseSmall : SHARED.skyClose))])
  return { woods: { pic, nor }, grass, sky }
}
