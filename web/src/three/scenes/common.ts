import * as THREE from 'three'
import type { Stage } from '../core'

/** Place the camera so a box of the given size fills the canvas from a given angle (width-limited or height-limited). */
export function fitBox(stage: Stage, center: THREE.Vector3, width: number, height: number, depth: number, azimuth: number, elevation: number, margin = 1.08) {
  if (stage.locked) return
  stage.fitTarget = center.clone()
  const cam = stage.camera
  const vfov = THREE.MathUtils.degToRad(cam.fov)
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * cam.aspect)
  // the box as seen from this angle: its width grows a little with depth when turned
  const seenW = width * Math.cos(azimuth) + depth * Math.abs(Math.sin(azimuth))
  const seenH = height * Math.cos(elevation) + depth * Math.sin(elevation)
  const dist = Math.max((seenW * margin) / 2 / Math.tan(hfov / 2), (seenH * margin) / 2 / Math.tan(vfov / 2)) + depth / 2
  const dir = new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
  cam.position.copy(center).addScaledVector(dir, dist)
  cam.lookAt(center)
  cam.updateProjectionMatrix()
}

export type Margins = { x: number; top: number; bottom: number }
const _corners = Array.from({ length: 8 }, () => new THREE.Vector3())
const _p = new THREE.Vector3(), _dir = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3()

/**
 * Frame the camera so the whole model fits the canvas, whatever its shape, with a margin on every side.
 * It projects the eight corners of the model's box and searches for the nearest distance at which all
 * of them sit inside the margins, then centres the result. So a model never touches or crosses the
 * edge of its card, on a narrow phone or a wide screen. Margins are in parts of the half-frame.
 */
export function fitObject(stage: Stage, box: THREE.Box3, azimuth: number, elevation: number, m: Margins = { x: 0.07, top: 0.12, bottom: 0.07 }) {
  stage.fitBounds = box
  if (stage.locked) return
  const cam = stage.camera
  const min = box.min, max = box.max
  let k = 0
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) _corners[k++].set(x, y, z)
  const target = box.getCenter(new THREE.Vector3())
  _dir.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
  const size = box.getSize(_p).length() || 1
  const place = (d: number) => {
    cam.position.copy(target).addScaledVector(_dir, d)
    cam.lookAt(target)
    cam.updateMatrixWorld(true)
  }
  const extent = () => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = false
    for (const c of _corners) {
      _p.copy(c).project(cam)
      if (_p.z > 1) behind = true
      x0 = Math.min(x0, _p.x); x1 = Math.max(x1, _p.x); y0 = Math.min(y0, _p.y); y1 = Math.max(y1, _p.y)
    }
    return { x0, x1, y0, y1, behind }
  }
  const fits = (e: ReturnType<typeof extent>) => !e.behind && e.x0 >= -1 + m.x && e.x1 <= 1 - m.x && e.y0 >= -1 + m.bottom && e.y1 <= 1 - m.top
  cam.updateProjectionMatrix()
  let d = size
  for (let pass = 0; pass < 2; pass++) {
    let lo = size * 0.2, hi = size * 30
    for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; place(mid); if (fits(extent())) hi = mid; else lo = mid }
    d = hi
    place(d)
    if (pass === 0) {
      // centre what the reader sees inside the margins, then fit again from there
      const e = extent()
      const cx = (e.x0 + e.x1) / 2, cy = (e.y0 + e.y1) / 2 - (m.top - m.bottom) / 2
      const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * d, halfW = halfH * cam.aspect
      _right.setFromMatrixColumn(cam.matrixWorld, 0); _up.setFromMatrixColumn(cam.matrixWorld, 1)
      target.addScaledVector(_right, cx * halfW).addScaledVector(_up, cy * halfH)
    }
  }
  stage.fitTarget = target
  return d
}

/**
 * Frame a real place for a phone, whose box is about as tall as it is wide, or taller. Shown whole, a wide site would be a
 * strip across the middle with land from outside the place, which is known less finely, spread out before it. So the
 * reader comes closer, the sides run out of the frame (`over`, in parts of the half-frame), and the works stand low in it,
 * with the land behind them above. The spot the reader turns round stays on the ground.
 */
export function fitTall(stage: Stage, box: THREE.Box3, azimuth: number, elevation: number, m: { over: number; top: number; bottom: number }) {
  stage.fitBounds = box
  if (stage.locked) return
  const cam = stage.camera, min = box.min, max = box.max, target = box.getCenter(new THREE.Vector3()), size = box.getSize(_p).length() || 1
  let k = 0
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) _corners[k++].set(x, y, z)
  _dir.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
  const place = (d: number) => { cam.position.copy(target).addScaledVector(_dir, d); cam.lookAt(target); cam.updateMatrixWorld(true) }
  const seen = () => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, behind = false
    for (const c of _corners) { _p.copy(c).project(cam); if (_p.z > 1) behind = true; x0 = Math.min(x0, _p.x); x1 = Math.max(x1, _p.x); y0 = Math.min(y0, _p.y); y1 = Math.max(y1, _p.y) }
    return { x0, x1, y0, y1, behind }
  }
  cam.updateProjectionMatrix()
  let d = size
  for (let pass = 0; pass < 5; pass++) {
    let lo = size * 0.15, hi = size * 30
    for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; place(mid); const e = seen(); if (!e.behind && e.x1 - e.x0 <= 2 + 2 * m.over && e.y1 - e.y0 <= 2 - m.top - m.bottom) hi = mid; else lo = mid }
    d = hi; place(d)
    const e = seen(), half = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * d, on = ((e.y0 + 1 - m.bottom) * half * 0.8) / Math.sin(elevation)
    _right.setFromMatrixColumn(cam.matrixWorld, 0)
    target.addScaledVector(_right, ((e.x0 + e.x1) / 2) * half * cam.aspect)
    target.x -= Math.sin(azimuth) * on; target.z -= Math.cos(azimuth) * on
    place(d)
  }
  stage.fitTarget = target
}
