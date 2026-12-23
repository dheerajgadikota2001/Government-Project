import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Palette } from './core'

// Shared materials and shapes. Kept small on purpose: a handful of honest materials
// read as a crafted model; a hundred textures read as a video game.

export function mats(p: Palette) {
  const std = (color: THREE.Color, rough = 0.85, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra })
  return {
    clay: std(p.clay, 0.82),
    stone: std(p.stone, 0.95),
    stone2: std(p.stone2, 0.95),
    plinth: std(p.plinth, 0.9),
    plinthSide: std(p.plinthSide, 0.92),
    asphalt: std(p.asphalt, 0.75),
    steel: std(p.steel, 0.38, 0.55),
    rock: std(p.rock, 1),
    wood: std(p.wood, 0.9),
    accent: std(p.accent, 0.45, 0.05, { emissive: p.accent, emissiveIntensity: 0.12 }),
    accent2: std(p.accent2, 0.5),
    ink: std(p.ink, 0.6),
    white: std(new THREE.Color('#FFFFFF'), 0.6),
    glass: new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#E8EEF1'), roughness: 0.08, metalness: 0, transparent: true, opacity: 0.32, clearcoat: 1, depthWrite: false }),
  }
}
export type Mats = ReturnType<typeof mats>

export function rbox(w: number, h: number, d: number, r = 0.08, seg = 3) {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01))
}

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, cast = true, receive = true) {
  const m = new THREE.Mesh(geo, mat)
  m.castShadow = cast
  m.receiveShadow = receive
  return m
}

/** The stand every model sits on: a softly rounded slab with a darker rim. */
export function plinth(w: number, d: number, M: Mats, h = 0.6) {
  const g = new THREE.Group()
  const base = mesh(rbox(w, h, d, 0.28, 4), M.plinthSide)
  base.position.y = -h / 2
  const top = mesh(rbox(w - 0.12, 0.08, d - 0.12, 0.04, 2), M.plinth)
  top.position.y = -0.03
  g.add(base, top)
  return g
}

// Small value-noise: enough for an even scatter that looks the same every time, no library.
function hash(x: number, y: number, seed: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453
  return s - Math.floor(s)
}

export { mergeGeometries }

/** A seeded random number between 0 and 1, so every model looks the same on every visit. */
export function rand(i: number, seed = 1) { return hash(i * 1.37, seed * 7.1, seed) }
