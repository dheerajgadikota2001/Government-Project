import * as THREE from 'three'
import { BUMP, GRAIN, named, type Shared } from './place-looks'

// The small parts of large works: ribs and arms of a gate, rails, lamp posts, girders, doors. A reader sees them only from close by, so
// they are drawn only for a reader who is close by (place.ts), each kind once and then copied.
//
// A picture from above cannot show them. They are drawn the way such works are usually made, and the note under the model says so.

type V3 = [x: number, y: number, z: number]
/** What a part is made of: plaster or concrete, painted steel, zinc, glass. */
export const MADE = { stone: 0, paint: 1, zinc: 2, glass: 3 } as const

/** Boxes, beams and pipes put together into one shape. All sizes are metres; `x` runs along the work, `y` up, `z` across it. */
export class Parts {
  private p: number[] = []; private n: number[] = []; private u: number[] = []; private c: number[] = []; private k: number[] = []
  private tint = new THREE.Color('#B9B4A8'); private made = 0
  /** The colour and the stuff of everything that follows. */
  of(tint: string, made: number = MADE.stone) { this.tint = new THREE.Color(tint); this.made = made; return this }
  /** A flat piece with four corners, seen from the side they go round against the clock. */
  face(a: V3, b: V3, c: V3, d: V3, wide?: number, high?: number) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), C = new THREE.Vector3(...c), D = new THREE.Vector3(...d), N = new THREE.Vector3().subVectors(C, A).cross(new THREE.Vector3().subVectors(D, B)).normalize(), w = wide ?? A.distanceTo(B), h = high ?? A.distanceTo(D)
    const uv = [[0, 0], [w, 0], [w, h], [0, h]], at = [A, B, C, D]
    for (const i of [0, 1, 2, 0, 2, 3]) { this.p.push(at[i].x, at[i].y, at[i].z); this.n.push(N.x, N.y, N.z); this.u.push(uv[i][0] + a[0] * 0.37, uv[i][1] + a[1]); this.c.push(this.tint.r, this.tint.g, this.tint.b); this.k.push(this.made) }
    return this
  }
  /** A straight piece from `a` to `b`, `w` wide along `side` and `h` deep across it. */
  beam(a: V3, b: V3, w: number, h: number, side: V3 = [1, 0, 0], ends = true) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = new THREE.Vector3().subVectors(B, A).normalize(), s = new THREE.Vector3(...side); s.addScaledVector(l, -s.dot(l)).normalize(); const t = new THREE.Vector3().crossVectors(l, s)
    const q = (o: THREE.Vector3, x: number, y: number): V3 => [o.x + s.x * x * w + t.x * y * h, o.y + s.y * x * w + t.y * y * h, o.z + s.z * x * w + t.z * y * h], e = 0.5
    this.face(q(A, e, -e), q(A, e, e), q(B, e, e), q(B, e, -e)); this.face(q(A, -e, e), q(A, -e, -e), q(B, -e, -e), q(B, -e, e)); this.face(q(A, e, e), q(A, -e, e), q(B, -e, e), q(B, e, e)); this.face(q(A, -e, -e), q(A, e, -e), q(B, e, -e), q(B, -e, -e))
    if (ends) { this.face(q(B, -e, -e), q(B, e, -e), q(B, e, e), q(B, -e, e)); this.face(q(A, -e, e), q(A, e, e), q(A, e, -e), q(A, -e, -e)) }
    return this
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number) { return this.beam([x, y - h / 2, z], [x, y + h / 2, z], w, d, [1, 0, 0]) }
  /** A rolled steel beam: a web between two flanges, `h` deep, the flanges `w` wide along `side`. */
  steel(a: V3, b: V3, w: number, h: number, side: V3 = [1, 0, 0]) {
    const l = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = new THREE.Vector3(...side); s.addScaledVector(l, -s.dot(l)).normalize(); const t = new THREE.Vector3().crossVectors(l, s), off = (o: V3, k: number): V3 => [o[0] + t.x * k, o[1] + t.y * k, o[2] + t.z * k], f = Math.max(0.03, h * 0.06)
    this.beam(a, b, f, h - f, side, false); this.beam(off(a, h / 2 - f / 2), off(b, h / 2 - f / 2), w, f, side); this.beam(off(a, f / 2 - h / 2), off(b, f / 2 - h / 2), w, f, side); return this
  }
  pipe(a: V3, b: V3, r0: number, r1 = r0, sides = 8, ends = true) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), l = new THREE.Vector3().subVectors(B, A).normalize(), s = Math.abs(l.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); s.addScaledVector(l, -s.dot(l)).normalize(); const t = new THREE.Vector3().crossVectors(l, s), long = A.distanceTo(B)
    const at = (o: THREE.Vector3, r: number, i: number) => { const g = (i / sides) * Math.PI * 2, c = Math.cos(g), d = Math.sin(g); return { n: new THREE.Vector3(s.x * c + t.x * d, s.y * c + t.y * d, s.z * c + t.z * d), p: new THREE.Vector3(o.x + (s.x * c + t.x * d) * r, o.y + (s.y * c + t.y * d) * r, o.z + (s.z * c + t.z * d) * r) } }
    for (let i = 0; i < sides; i++) {
      const q = [at(A, r0, i), at(A, r0, i + 1), at(B, r1, i + 1), at(B, r1, i)], w = (Math.PI * 2 * r0) / sides, uv = [[i * w, 0], [(i + 1) * w, 0], [(i + 1) * w, long], [i * w, long]]
      for (const k of [0, 1, 2, 0, 2, 3]) { this.p.push(q[k].p.x, q[k].p.y, q[k].p.z); this.n.push(q[k].n.x, q[k].n.y, q[k].n.z); this.u.push(uv[k][0], uv[k][1]); this.c.push(this.tint.r, this.tint.g, this.tint.b); this.k.push(this.made) }
      if (ends) for (const [o, r, m] of [[A, r0, -1], [B, r1, 1]] as const) { const c = [o, at(o, r, m > 0 ? i : i + 1).p, at(o, r, m > 0 ? i + 1 : i).p]; for (const v of c) { this.p.push(v.x, v.y, v.z); this.n.push(l.x * m, l.y * m, l.z * m); this.u.push(v.x, v.z); this.c.push(this.tint.r, this.tint.g, this.tint.b); this.k.push(this.made) } }
    }
    return this
  }
  /** The shape in model units. */
  shape(K: number) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p.map((v) => v * K), 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aMade', new THREE.Float32BufferAttribute(this.k, 1))
    return g
  }
  get faces() { return this.p.length / 9 }
}

/** The skin of all small parts: each has its own colour, and weathers as what it is made of. */
export function partsLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#FFFFFF', vertexColors: true, roughness: 0.8, metalness: 0, envMapIntensity: 0.7, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.grain = S.grain; sh.uniforms.grainOn = S.grainOn; sh.uniforms.fine = S.fine; sh.uniforms.sunny = S.sunny
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aMade; varying float vMade, vFoot; varying vec2 vM; varying vec3 vWp;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvMade = aMade; vM = uv; vec4 wq = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwq = instanceMatrix * wq;\n#endif\nvWp = (modelMatrix * wq).xyz / ${S.K.toFixed(8)};`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vMade; varying vec2 vM; varying vec3 vWp; uniform float sunny; vec2 mt, rise; float rusty;\n${GRAIN}\n${BUMP}`)
      .replace('#include <color_fragment>', `
        mt = vM + floor(vWp.x * 0.05 + vWp.z * 0.05) * 3.7; rise = vec2(0.0); rusty = 0.0; vec2 fw = fwidth(vM) * fine; float dotM = max(fw.x, fw.y), odd = soft(vWp.xz * 0.21 + vWp.y * 0.13); vec3 c = vColor.rgb;
        if (vMade < 0.5) {
          vec3 g1 = mix(vec3(1.0), ground1(mt, 8.0, 3.4) * ground1(mt + 9.0, 11.0, 9.0), 0.85 * grainOn); float run = soft(vec2(vM.x * 1.3 + vWp.x * 0.1, vM.y * 0.12)) * 0.6 + soft(vec2(vM.x * 4.7, vM.y * 0.3 + vWp.z)) * 0.4;
          c = film(c) * 1.12 * g1 * (1.0 - 0.32 * smoothstep(0.45, 0.95, run)); if (dotM < 0.3) rise = climb(mt, 8.0, 3.4, dotM) * 0.008;
        } else if (vMade < 1.5) {
          // painted steel: rain washes dust down it, and rust comes through where the paint has gone, at edges and where water stands
          float run = soft(vec2(vM.x * 2.1 + vWp.x * 0.3, vM.y * 0.35 + vWp.z * 0.2)) * 0.55 + soft(vWp.xz * 1.9 + vWp.y * 1.3) * 0.45; rusty = smoothstep(0.66, 0.86, run + 0.10 * (ground1(mt, 11.0, 2.2).g - 1.0) * grainOn);
          c = film(c) * mix(vec3(1.0), ground1(mt, 11.0, 5.0), 0.6 * grainOn) * (0.90 + 0.18 * odd); c = mix(c, vec3(0.115, 0.052, 0.026) * mix(vec3(1.0), ground1(mt, 8.0, 1.3), grainOn), rusty * 0.72);
        } else if (vMade < 2.5) c = film(c) * (0.86 + 0.24 * odd) * mix(vec3(1.0), ground1(mt, 11.0, 3.0), 0.5 * grainOn);
        diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMade < 0.5 ? 0.92 : vMade < 1.5 ? mix(0.48, 0.95, rusty) : vMade < 2.5 ? 0.42 : 0.12;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMade > 1.5 && vMade < 2.5 ? 0.55 : 0.0;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (rise != vec2(0.0)) normal = leaned(normal, -vViewPosition, vM, rise);')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= sunny;')
  }
  return named(m, `parts ${S.WM}`)
}

/** The back of a radial gate, as seen from below the dam: upright ribs on the curved skin, three girders across them, and on each side the arms that
 *  carry the push of the water to a pin in the pier, braced against each other. Foot of the skin at y = 0, pin at `pin` along z. */
export function gateBack(wide: number, tall: number, rad: number, pin: number) {
  const g = new Parts(), mid = tall / 2, spot = (f: number, r: number, x: number): V3 => { const y = f * tall, a = Math.asin(y / rad); return [x, mid + Math.sin(a) * r, pin - Math.cos(a) * r] }, SEG = 10, ribs = Math.max(6, Math.round(wide / 1.15))
  g.of('#8E979A', MADE.paint)
  for (let i = 0; i <= ribs; i++) {
    const x = -wide / 2 + 0.15 + ((wide - 0.3) * i) / ribs
    for (let k = 0; k < SEG; k++) {
      const a = -0.5 + k / SEG, b = -0.5 + (k + 1) / SEG
      g.face(spot(a, rad - 0.02, x), spot(b, rad - 0.02, x), spot(b, rad - 0.42, x), spot(a, rad - 0.42, x), tall / SEG, 0.4)
      g.face(spot(a, rad - 0.42, x - 0.1), spot(a, rad - 0.42, x + 0.1), spot(b, rad - 0.42, x + 0.1), spot(b, rad - 0.42, x - 0.1), 0.2, tall / SEG)
    }
  }
  const at = [-0.34, 0.0, 0.33], arm = wide * 0.31
  for (const f of at) { const a = spot(f, rad - 1.15, -wide / 2 + 0.1), b = spot(f, rad - 1.15, wide / 2 - 0.1), up = spot(f + 0.001, rad, 0), dn = spot(f - 0.001, rad, 0); g.steel(a, b, 0.55, 1.45, [0, up[1] - dn[1], up[2] - dn[2]]) }
  for (const sx of [-1, 1]) {
    const x0 = sx * arm, x1 = sx * (wide / 2 - 0.75), leg = (f: number, r: number): V3 => { const t = r / rad, p = spot(f, r, 0); return [x1 + (x0 - x1) * t, p[1], p[2]] }
    for (const f of at) g.steel(leg(f, 0.5), leg(f, rad - 1.8), 0.5, 0.85, [1, 0, 0])
    // the braces between the arms: upright where they are far apart, slanted between
    for (const [lo, hi] of [[at[0], at[1]], [at[1], at[2]]]) for (const [r0, r1] of [[0.86, 0.86], [0.86, 0.62], [0.62, 0.62], [0.62, 0.38], [0.38, 0.38]]) g.beam(leg(lo, rad * r0), leg(hi, rad * r1), 0.22, 0.22, [1, 0, 0], false)
    g.of('#5E6366', MADE.paint).pipe([x1 - 1.0, mid, pin], [x1 + 1.0, mid, pin], 0.72, 0.72, 16); g.of('#8E979A', MADE.paint)
  }
  return g
}
/** The ram that lifts a gate: a thick cylinder hung from the pier, and the bright rod that comes out of it. */
export function ram(from: V3, to: V3) {
  const at = (f: number): V3 => [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f, from[2] + (to[2] - from[2]) * f]
  return new Parts().of('#A9AFB0', MADE.paint).pipe(at(0), at(0.6), 0.44, 0.44, 14).pipe(at(0.585), at(0.615), 0.56, 0.56, 14).pipe(at(0), at(0.02), 0.58, 0.58, 14).of('#C9CCCD', MADE.zinc).pipe(at(0.6), at(1), 0.2, 0.2, 12).of('#5E6366', MADE.paint).pipe(at(0.965), at(1), 0.4, 0.4, 12)
}
/** The room of the pumps that work the rams: plastered walls, a slab for a roof, a door, windows, and the steps up to it. */
export function pumpRoom(w: number, h: number, d: number) {
  const g = new Parts().of('#CFCABB').box(0, h / 2, 0, w, h, d).box(0, h + 0.09, 0, w + 0.9, 0.18, d + 0.9).box(0, h + 0.27, 0, w + 0.2, 0.2, d + 0.2).of('#77726A').box(0, 0.12, 0, w + 0.3, 0.24, d + 0.3)
  for (const s of [-1, 1]) {
    const z = s * (d / 2 + 0.02)
    g.of('#4F6470', MADE.paint).box(-w * 0.27, 1.3, z, 1.05, 2.1, 0.06).of('#8B8578').box(-w * 0.27, 2.42, z + s * 0.2, 1.4, 0.08, 0.45)
    g.of('#20282C', MADE.glass).box(w * 0.2, 1.75, z, 1.3, 1.0, 0.05).of('#B9B3A4').box(w * 0.2, 2.32, z + s * 0.2, 1.7, 0.08, 0.45).box(w * 0.2, 1.2, z + s * 0.06, 1.5, 0.07, 0.16).of('#D8D5CC', MADE.paint).box(w * 0.2, 1.75, z + s * 0.03, 0.05, 1.0, 0.04).box(w * 0.2, 1.75, z + s * 0.03, 1.3, 0.05, 0.04)
  }
  return g.of('#8D9494', MADE.zinc).pipe([w / 2 + 0.12, 0, d * 0.3], [w / 2 + 0.12, h, d * 0.3], 0.06, 0.06, 6, false).box(w * 0.3, h + 0.75, 0, 0.9, 0.75, 0.6)
}
/** One length of pipe rail along x: posts every two metres and three pipes. */
export function pipeRail(long: number, high = 1.1, tint = '#C7C3B4') {
  const g = new Parts().of(tint, MADE.paint), n = Math.max(1, Math.round(long / 2)); for (let i = 0; i < n; i++) g.pipe([-long / 2 + ((i + 0.5) * long) / n, 0, 0], [-long / 2 + ((i + 0.5) * long) / n, high, 0], 0.03, 0.03, 5, false)
  for (const y of [high, high * 0.66, high * 0.33]) g.pipe([-long / 2, y, 0], [long / 2, y, 0], y === high ? 0.03 : 0.022, undefined, 5, false)
  return g
}
/** A street lamp, its arm along z. */
export function lamp(high = 9, reach = 1.8) {
  return new Parts().of('#A7ABA9', MADE.zinc).pipe([0, 0, 0], [0, high, 0], 0.11, 0.06, 8, false).pipe([0, high - 0.04, 0], [0, high + 0.35, reach * 0.75], 0.045, 0.04, 6, false).pipe([0, 0, 0], [0, 0.5, 0], 0.17, 0.17, 8).of('#6E7273', MADE.paint).beam([0, high + 0.36, reach * 0.7], [0, high + 0.42, reach * 0.7 + 0.75], 0.26, 0.1, [1, 0, 0]).of('#E9E6DA', MADE.glass).beam([0, high + 0.31, reach * 0.74], [0, high + 0.36, reach * 0.7 + 0.7], 0.2, 0.03, [1, 0, 0])
}
/** The back of a flat gate that slides up in grooves: a skin of plate, beams across it, and a post at each end with its wheels. */
export function leafBack(wide: number, tall: number) {
  const g = new Parts().of('#7F898C', MADE.paint), n = Math.max(3, Math.round(tall / 1.1))
  for (let i = 0; i < n; i++) g.steel([-wide / 2 + 0.2, ((i + 0.5) * tall) / n, 0.42], [wide / 2 - 0.2, ((i + 0.5) * tall) / n, 0.42], 0.3, 0.75, [0, 1, 0])
  const ribs = Math.max(3, Math.round(wide / 1.8)); for (let i = 0; i <= ribs; i++) { const x = -wide / 2 + 0.2 + ((wide - 0.4) * i) / ribs; g.beam([x, 0, 0.42], [x, tall, 0.42], 0.05, 0.6, [1, 0, 0], false) }
  for (const s of [-1, 1]) { g.of('#7F898C', MADE.paint).beam([s * (wide / 2 - 0.1), 0, 0.42], [s * (wide / 2 - 0.1), tall, 0.42], 0.3, 0.85, [1, 0, 0]); g.of('#4A4D4F', MADE.paint); for (const y of [0.18, 0.5, 0.82]) g.pipe([s * (wide / 2 - 0.05), tall * y, 0.42], [s * (wide / 2 + 0.18), tall * y, 0.42], 0.3, 0.3, 12) }
  return g
}
/** The winch that lifts a flat gate: two drums, a motor between them, and the ropes down to the gate. */
export function winch(wide: number, down: number) {
  const g = new Parts().of('#4E6E86', MADE.paint), x = wide * 0.4
  for (const s of [-1, 1]) { g.of('#4E6E86', MADE.paint).pipe([s * x - 0.8, 0.75, 0], [s * x + 0.8, 0.75, 0], 0.42, 0.42, 14).box(s * x - 1.0, 0.55, 0, 0.18, 1.1, 1.2).box(s * x + 1.0, 0.55, 0, 0.18, 1.1, 1.2); g.of('#33363A', MADE.zinc); for (const o of [-0.25, 0.25]) g.pipe([s * x + o, 0.6, 0], [s * x + o, -down, 0], 0.028, 0.028, 5, false) }
  return g.of('#6B7072', MADE.zinc).pipe([-x, 0.75, 0], [x, 0.75, 0], 0.09, 0.09, 8, false).of('#4E6E86', MADE.paint).box(0, 0.6, 0, 1.6, 1.1, 1.1).of('#8B9194', MADE.zinc).box(0, 1.35, 0, 1.9, 0.08, 1.4)
}
/** A vent on a workshop's ridge: a drum of blades that turns in the wind. */
export function vent() {
  const g = new Parts().of('#9BA1A1', MADE.zinc).pipe([0, 0, 0], [0, 0.35, 0], 0.3, 0.3, 10, false).pipe([0, 0.35, 0], [0, 0.55, 0], 0.32, 0.46, 12, false).pipe([0, 0.55, 0], [0, 0.8, 0], 0.46, 0.4, 12, false).pipe([0, 0.8, 0], [0, 0.95, 0], 0.4, 0.05, 12, false)
  g.of('#5C6163', MADE.zinc); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.beam([Math.cos(a) * 0.42, 0.36, Math.sin(a) * 0.42], [Math.cos(a + 0.25) * 0.42, 0.84, Math.sin(a + 0.25) * 0.42], 0.05, 0.03, [-Math.sin(a), 0, Math.cos(a)], false) }
  return g
}
/** Posts and two rails along a line of points, as on any deck, stair or roof edge. */
function railing(g: Parts, at: V3[], high = 1.05, every = 1) {
  g.of('#D9D9D3', MADE.paint)
  at.forEach((p, i) => { if (i % every === 0) g.beam(p, [p[0], p[1] + high, p[2]], 0.05, 0.05, [1, 0, 0], false); if (i) for (const h of [0.55, 1]) g.beam([at[i - 1][0], at[i - 1][1] + high * h, at[i - 1][2]], [p[0], p[1] + high * h, p[2]], 0.045, 0.045, [0, 1, 0], false) })
  return g
}

/** What stands on and against a large steel tank: the stair that winds up its side, a rail round the roof, a stiffening ring, the pipes at its foot, a manhole and vents. */
export function tankParts(r: number, h: number) {
  const g = new Parts(), on = (a: number, q: number, y: number): V3 => [Math.cos(a) * q, y, Math.sin(a) * q], n = Math.max(24, Math.round((r * 2 * Math.PI) / 2.6)), steps = Math.ceil(h / 0.24), turn = 0.29 / (r + 0.5)
  g.of('#C9CAC4', MADE.paint)
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; g.beam(on(a, r + 0.12, h * 0.82), on(b, r + 0.12, h * 0.82), 0.24, 0.12, [0, 1, 0], false); g.beam(on(a, r + 0.05, h - 0.04), on(b, r + 0.05, h - 0.04), 0.1, 0.1, [0, 1, 0], false) }
  g.of('#A9ACA9', MADE.zinc); const walk: V3[] = []
  for (let i = 0; i <= steps; i++) { const a = 0.4 + i * turn, y = Math.min(h, 0.2 + i * 0.24), p = on(a, r + 0.5, y); g.beam([Math.cos(a) * (r + 0.05), y, Math.sin(a) * (r + 0.05)], [Math.cos(a) * (r + 0.95), y, Math.sin(a) * (r + 0.95)], 0.26, 0.04, [-Math.sin(a), 0, Math.cos(a)], false); if (i % 4 === 0 || i === steps) walk.push(on(a, r + 0.95, y)); void p }
  railing(g, walk); const top: V3[] = []; for (let i = 0; i <= n; i++) top.push(on((i / n) * Math.PI * 2, r - 0.15, h)); railing(g, top)
  g.of('#8F938F', MADE.paint); for (const a of [2.2, 2.32]) { g.pipe(on(a, r - 0.1, 0.9), on(a, r + 3.2, 0.9), 0.28, 0.28, 10); g.pipe(on(a, r + 1.4, 0.9), on(a, r + 1.65, 0.9), 0.46, 0.46, 12); g.pipe(on(a, r + 3.2, 0.9), on(a, r + 3.2, -0.4), 0.28, 0.28, 10); g.pipe(on(a, r + 1.52, 1.1), on(a, r + 1.52, 1.75), 0.05, 0.05, 6); g.pipe(on(a - 0.18 / r, r + 1.52, 1.75), on(a + 0.18 / r, r + 1.52, 1.75), 0.22, 0.22, 10) }
  g.of('#B9BAB3', MADE.paint).pipe(on(3.6, r - 0.05, 1.1), on(3.6, r + 0.22, 1.1), 0.42, 0.42, 14); for (const a of [0.9, 3.0, 5.1]) g.pipe([Math.cos(a) * r * 0.45, h + r * 0.035, Math.sin(a) * r * 0.45], [Math.cos(a) * r * 0.45, h + r * 0.035 + 0.9, Math.sin(a) * r * 0.45], 0.14, 0.14, 8).pipe([Math.cos(a) * r * 0.45, h + r * 0.035 + 0.9, Math.sin(a) * r * 0.45], [Math.cos(a) * r * 0.45, h + r * 0.035 + 1.05, Math.sin(a) * r * 0.45], 0.3, 0.3, 8)
  return g
}

/** A working ship of some length, bow towards +x, afloat at y = 0: a hull with its curves, a house with windows aft, hatches, a crane, masts and rails.
 *  `fine`: with everything a reader sees from the quay. */
export function ship(L: number, paint: string, fine: boolean) {
  const g = new Parts(), W = Math.max(7, L * 0.18), D = Math.max(2.6, L * 0.062), N = fine ? 30 : 14, clamp = (v: number) => Math.min(1, Math.max(0, v))
  const deckW = (t: number) => (t < 0.1 ? 0.82 + 1.8 * t : t < 0.62 ? 1 : 1 - clamp((t - 0.62) / 0.38) ** 2.3) * (W / 2), waterW = (t: number) => (t < 0.18 ? 0.55 + 2.5 * t : t < 0.55 ? 1 : 1 - clamp((t - 0.55) / 0.45) ** 1.7) * (W / 2) * 0.97
  const sheer = (t: number) => D * (1 + 0.55 * clamp((t - 0.6) / 0.4) ** 2 + 0.14 * clamp((0.16 - t) / 0.16) ** 2), T = (i: number) => { const u = i / N; return u + 0.10 * Math.sin(u * Math.PI * 2) * -0.5 }
  // a point of the hull: t along it, y above the water
  const at = (t: number, y: number, side: number): V3 => { const top = sheer(t), k = clamp((y + 0.9) / (top + 0.9)) ** 1.5, w = waterW(t) + (deckW(t) - waterW(t)) * k; return [(t - 0.5) * L * 0.955 + (t > 0.55 ? ((t - 0.55) / 0.45) ** 2 * L * 0.045 * k : 0) - 0.0225 * L * (1 - k) * 0, y, side * w] }
  const band = (y0: (t: number) => number, y1: (t: number) => number, tint: string, inner = 0) => { g.of(tint, MADE.paint); for (let i = 0; i < N; i++) for (const s of [1, -1]) { const a = T(i), b = T(i + 1), p = at(a, y0(a), s), q = at(b, y0(b), s), r = at(b, y1(b), s), v = at(a, y1(a), s); if (inner) for (const o of [p, q, r, v]) o[2] -= s * inner; if (s > 0) g.face(p, q, r, v, Math.hypot(q[0] - p[0], q[2] - p[2])); else g.face(q, p, v, r, Math.hypot(q[0] - p[0], q[2] - p[2])) } }
  const boot = 0.25 + D * 0.08
  band(() => -0.9, () => boot, '#7A2F25'); band(() => boot, (t) => boot + (sheer(t) - boot) * 0.5, paint); band((t) => boot + (sheer(t) - boot) * 0.5, sheer, paint)
  band((t) => sheer(t) - 0.12, (t) => sheer(t) + 0.1, '#C9C6BB', -0.06)
  // the flat stern, and the bulwark that keeps the seas off the fore deck
  { const y = [-0.9, boot, sheer(0)]; for (let k = 0; k < 2; k++) { g.of(k ? paint : '#7A2F25', MADE.paint).face(at(0, y[k], -1), at(0, y[k], 1), at(0, y[k + 1], 1), at(0, y[k + 1], -1)) } }
  const wall = (t: number) => sheer(t) + (t > 0.74 ? 1.1 * clamp((t - 0.74) / 0.05) : 0); band(sheer, wall, paint); band(sheer, wall, '#B9B6AB', 0.12)
  g.of('#6B4438', MADE.paint); for (let i = 0; i < N; i++) { const a = T(i), b = T(i + 1), p = at(a, sheer(a), 1), q = at(b, sheer(b), 1), r = at(b, sheer(b), -1), v = at(a, sheer(a), -1); g.face(p, q, r, v) }
  // the house aft: two decks, the bridge on top with windows all round, a funnel behind it
  const X = (t: number) => (t - 0.5) * L * 0.955, x0 = X(0.075), long = Math.max(6, L * 0.17), y0 = sheer(0.12), tiers = L > 52 ? 2 : 1, h = 2.5, wide = W * 0.78
  const windows = (xa: number, xb: number, y: number, z: number, high: number, step: number, w: number) => { if (!fine) return; const n = Math.max(1, Math.floor((xb - xa) / step)); for (const s of [1, -1]) for (let i = 0; i < n; i++) { const x = xa + ((i + 0.5) / n) * (xb - xa), o = z + 0.03; g.of('#1B2428', MADE.glass); if (s > 0) g.face([x - w / 2, y, o], [x + w / 2, y, o], [x + w / 2, y + high, o], [x - w / 2, y + high, o]); else g.face([x + w / 2, y, -o], [x - w / 2, y, -o], [x - w / 2, y + high, -o], [x + w / 2, y + high, -o]) } }
  let y = y0
  for (let k = 0; k < tiers; k++) { const in1 = k * 0.7; g.of('#E3E2DB', MADE.paint).box(x0 + long / 2, y + h / 2, 0, long - in1 * 1.5, h, wide - in1); g.of('#D2D1CA', MADE.paint).box(x0 + long / 2, y + h + 0.05, 0, long + 0.5 - in1, 0.12, wide + 0.9 - in1); windows(x0 + 1, x0 + long - 1, y + 1.15, (wide - in1) / 2, 0.75, 1.9, 0.65); if (fine) { const zz = (wide + 0.8 - in1) / 2, a = x0 - 0.2 + in1 * 0.5, b = x0 + long + 0.2 - in1 * 0.5, m = Math.round((b - a) / 1.5); for (const s of [1, -1]) railing(g, Array.from({ length: m + 1 }, (_, i): V3 => [a + ((b - a) * i) / m, y + h + 0.1, s * zz])); g.of('#7C5A45', MADE.paint).box(x0 + long * 0.72, y + 1.0, wide / 2 - in1 / 2 + 0.02, 0.8, 1.9, 0.06) } y += h + 0.1 }
  const bl = long * 0.62, bx = x0 + long * 0.60, bw = wide * 0.86; g.of('#E9E8E2', MADE.paint).box(bx, y + 1.2, 0, bl, 2.4, bw); g.of('#C4C3BC', MADE.paint).box(bx + 0.1, y + 2.5, 0, bl + 0.9, 0.14, bw + 0.9)
  g.of('#182125', MADE.glass); for (const s of [1, -1]) { const q: V3[] = [[bx - bl / 2 + 0.3, y + 1.15, s * (bw / 2 + 0.03)], [bx + bl / 2 - 0.1, y + 1.15, s * (bw / 2 + 0.03)], [bx + bl / 2 - 0.1, y + 2.1, s * (bw / 2 + 0.03)], [bx - bl / 2 + 0.3, y + 2.1, s * (bw / 2 + 0.03)]]; g.face(...((s > 0 ? q : [q[1], q[0], q[3], q[2]]) as [V3, V3, V3, V3])) }
  g.face([bx + bl / 2 + 0.03, y + 1.15, bw / 2 - 0.2], [bx + bl / 2 + 0.03, y + 1.15, -bw / 2 + 0.2], [bx + bl / 2 + 0.03, y + 2.1, -bw / 2 + 0.2], [bx + bl / 2 + 0.03, y + 2.1, bw / 2 - 0.2])
  if (fine) { g.of('#E9E8E2', MADE.paint); for (let i = 1; i < 7; i++) { g.box(bx + bl / 2 + 0.05, y + 1.62, -bw / 2 + (bw * i) / 7, 0.05, 0.98, 0.12); for (const s of [1, -1]) g.box(bx - bl / 2 + (bl * i) / 7, y + 1.62, s * (bw / 2 + 0.05), 0.12, 0.98, 0.05) } }
  const fx = x0 + long * 0.16; g.of('#8C2F25', MADE.paint).box(fx, y + 1.5, 0, long * 0.16, 3, wide * 0.24); g.of('#22262A', MADE.paint).box(fx, y + 3.2, 0, long * 0.165, 0.5, wide * 0.25); if (fine) for (const s of [-0.3, 0.3]) g.pipe([fx, y + 3.3, s], [fx - 0.1, y + 4, s], 0.14, 0.14, 8)
  // masts: one on the bridge with the radar bar and lamps, one forward
  const my = y + 2.6; g.of('#DAD9D2', MADE.paint).pipe([bx - 0.4, my, 0], [bx - 0.4, my + L * 0.07 + 1.5, 0], 0.13, 0.07, 8); g.of('#C8C7C0', MADE.paint).box(bx - 0.1, my + L * 0.05 + 0.6, 0, 0.18, 0.16, 2.3); const fmx = X(0.86), fy = sheer(0.86); g.of('#DAD9D2', MADE.paint).pipe([fmx, fy, 0], [fmx, fy + L * 0.09, 0], 0.16, 0.08, 8)
  // the hold: raised rims with covers on, and a crane beside them on longer ships
  const h0 = X(0.30), h1 = X(0.72), nH = L > 60 ? 3 : 2, hl = (h1 - h0) / nH; for (let i = 0; i < nH; i++) { const cx = h0 + hl * (i + 0.5), cy = sheer(0.5); g.of('#8D8A80', MADE.paint).box(cx, cy + 0.55, 0, hl * 0.86, 1.1, W * 0.6); g.of('#A79C82', MADE.paint).box(cx, cy + 1.2, 0, hl * 0.88, 0.22, W * 0.63); if (fine) for (let k = 1; k < 6; k++) g.of('#968B72', MADE.paint).box(cx - hl * 0.44 + (hl * 0.88 * k) / 6, cy + 1.36, 0, 0.12, 0.1, W * 0.63) }
  if (L > 48) { const cx = h0 + hl * (nH > 2 ? 1 : 0.98), cy = sheer(0.5), cz = W * 0.36; g.of('#C7A032', MADE.paint).pipe([cx, cy, cz], [cx, cy + 6, cz], 0.55, 0.45, 10).box(cx, cy + 6.6, cz, 1.8, 1.4, 1.6).beam([cx + 0.8, cy + 6.4, cz], [cx + L * 0.2, cy + 7.6, cz], 0.5, 0.6, [0, 0, 1]) }
  if (fine) {
    const side = (s: number, a: number, b: number) => { const m = Math.round(((b - a) * L) / 1.6), v: V3[] = []; for (let i = 0; i <= m; i++) { const t = a + ((b - a) * i) / m, p = at(t, sheer(t), s); v.push([p[0], p[1], p[2] - s * 0.12]) } railing(g, v) }; for (const s of [1, -1]) side(s, 0.02, 0.74)
    // lifeboats, the anchor winch, bollards, tyres hung along the side, the anchors
    for (const s of [1, -1]) { const lx = x0 + long * 0.35, lz = s * (wide / 2 + 0.75), ly = y0 + tiers * 2.6 - 0.9; g.of('#C6501F', MADE.paint).beam([lx - 1.9, ly, lz], [lx + 1.9, ly, lz], 1.15, 1.0, [0, 0, 1]).beam([lx + 1.9, ly + 0.1, lz], [lx + 2.6, ly + 0.25, lz], 0.7, 0.6, [0, 0, 1]); g.of('#DAD9D2', MADE.paint); for (const o of [-1.4, 1.4]) g.beam([lx + o, ly + 1.5, lz], [lx + o, ly - 1.0, s * wide * 0.5], 0.12, 0.12) }
    g.of('#4B5054', MADE.paint).pipe([X(0.83), sheer(0.83) + 0.7, -1.4], [X(0.83), sheer(0.83) + 0.7, 1.4], 0.55, 0.55, 12).box(X(0.83), sheer(0.83) + 0.3, 0, 1.6, 0.6, 3.2)
    g.of('#25292C', MADE.paint); for (const t of [0.05, 0.3, 0.7, 0.8]) for (const s of [1, -1]) { const p = at(t, sheer(t), s); for (const o of [-0.35, 0.35]) g.pipe([p[0] + o, p[1], p[2] - s * 0.7], [p[0] + o, p[1] + 0.65, p[2] - s * 0.7], 0.14, 0.17, 8) }
    for (let i = 0; i < 7; i++) for (const s of [1, -1]) { const t = 0.14 + i * 0.09, p = at(t, sheer(t) - 1.0, s); g.pipe([p[0], p[1], p[2]], [p[0], p[1], p[2] + s * 0.3], 0.5, 0.5, 12) }
    for (const s of [1, -1]) { const p = at(0.9, sheer(0.9) - 1.3, s); g.beam([p[0], p[1] + 0.5, p[2] + s * 0.1], [p[0], p[1] - 0.8, p[2] + s * 0.1], 0.18, 0.18).beam([p[0] - 0.6, p[1] - 0.6, p[2] + s * 0.12], [p[0] + 0.6, p[1] - 0.6, p[2] + s * 0.12], 0.16, 0.2) }
  }
  return g
}
