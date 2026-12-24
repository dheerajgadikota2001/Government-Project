import type { Floor, Pose } from './messages'

// The reader's hand on a model: one finger turns it, two fingers zoom and move it; with a mouse, drag to turn, wheel to
// zoom, right button or Shift to move. It runs in the page and knows nothing of the 3D library: it only works out where
// the camera should be, and the drawing thread puts it there. Zooming goes towards the spot under the finger, as on a
// map, so a reader can fly down to one village and back.
//
// ON REAL GROUND the way down ends on the ground. Coming closer also lowers the gaze, from a bird's to a person's, until
// the reader stands there: eyes at a person's height, the sky above, the work ahead. Then a drag turns the head instead
// of the place, and the wheel, a pinch or the arrow keys walk. Zooming out lifts the reader back into the air.

export type Hand = { zoom: (f: number) => void; turn: (az: number, up: number) => void; reset: () => void; end: () => void; stand: (at: V, off?: number, face?: number, from?: [number, number]) => void; standing: () => boolean; sees: (p: { x: number; y: number; z: number }) => boolean }
type V = [number, number, number]

const within = (h: number[], x: number, z: number) => {
  let odd = false
  for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) if (h[i + 1] > z !== h[j + 1] > z && x < ((h[j] - h[i]) * (z - h[i + 1])) / (h[j + 1] - h[i + 1]) + h[i]) odd = !odd
  return odd
}
const LOW = 0.12, HIGH = Math.PI * 0.462          // from almost straight above to just over the ground, never under it
const EYE = 1.75, LIFT = 26                       // metres: a person's eyes; how far off a spot the reader stops being a bird

export function createHand(el: HTMLElement, o: { pose: Pose; fov: number; bounds: [number, number, number, number, number, number]; floor: Floor | null; nearest: number; furthest: number; metre?: number; calm: boolean; move: (p: Pose, fov?: number) => void; onStand?: (on: boolean) => void; names?: HTMLElement | null }): Hand {
  const home = { t: [o.pose[3], o.pose[4], o.pose[5]] as V, az: 0, pol: 0, d: 0 }
  const rel: V = [o.pose[0] - o.pose[3], o.pose[1] - o.pose[4], o.pose[2] - o.pose[5]]
  home.d = Math.hypot(...rel); home.pol = Math.acos(rel[1] / home.d); home.az = Math.atan2(rel[0], rel[2])
  const s = { t: [...home.t] as V, az: home.az, pol: home.pol, d: home.d }
  const M = o.metre ?? 0, real = !!(M && o.floor)
  const near = real ? 14 * M : home.d * o.nearest, far = home.d * o.furthest, b = o.bounds, tan = Math.tan((o.fov * Math.PI) / 360)
  const clamp = (v: number, a: number, z: number) => Math.min(z, Math.max(a, v)), ease = (k: number) => k * k * (3 - 2 * k)
  /** Standing: where the feet are, which way the face is turned, and how far up it looks. */
  let me: { x: number; z: number; yaw: number; up: number } | null = null
  /** The land's height at a spot of the model. */
  const land = (x: number, z: number) => {
    const f = o.floor
    if (!f) return 0
    let y = bare(f, x, z)
    // a bank or a dam in the way is walked over
    for (const s of f.solids ?? []) {
      if (s.flat) { if (within(s.at, x, z)) y = Math.max(y, s.top); continue }
      let near = Infinity
      for (let i = 0; i + 3 < s.at.length; i += 2) {
        const ax = s.at[i], az = s.at[i + 1], dx = s.at[i + 2] - ax, dz = s.at[i + 3] - az, k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
        near = Math.min(near, Math.hypot(x - ax - dx * k, z - az - dz * k))
      }
      let out = Math.max(0, near - s.half)
      if (s.shelf) out -= clamp(out - s.shelf[0], 0, s.shelf[1])
      y = Math.max(y, s.top - out / s.run)
    }
    return y
  }
  /** Whether a house stands on a spot. A reader put inside one would see its walls gone and its roof hang in the air. */
  const housed = (x: number, z: number) => {
    const f = o.floor, h = f?.homes; if (!f || !h) return false
    const c = Math.floor((x / f.w + 0.5) * h.nx), r = Math.floor((z / f.d + 0.5) * h.ny), i = r * h.nx + c
    return c >= 0 && r >= 0 && c < h.nx && r < h.ny && (h.bits[i >> 3] & (1 << (i & 7))) > 0
  }
  /** Room to stand: no wall within a few steps, and none right before the eyes on the way to what is looked at. */
  const roomy = (x: number, z: number, at: V) => {
    if (housed(x, z)) return false
    for (let k = 0; k < 8; k++) if (housed(x + Math.sin(k * 0.785) * 5 * M, z + Math.cos(k * 0.785) * 5 * M)) return false
    const l = Math.hypot(at[0] - x, at[2] - z) || 1, far = Math.min(40 * M, l - 6 * M)
    for (let d = 7 * M; d < far; d += 2.5 * M) if (housed(x + ((at[0] - x) / l) * d, z + ((at[2] - z) / l) * d)) return false
    return true
  }
  /** The nearest spot with room to stand, or the spot itself where houses stand too close for any. */
  const room = (x: number, z: number, at: V): [number, number] => {
    if (o.floor?.homes) for (let r = 0; r <= 96; r += 6) for (let k = 0; k < (r ? 16 : 1); k++) {
      const u = x + Math.sin(k * 0.3927) * r * M, v = z + Math.cos(k * 0.3927) * r * M
      if (roomy(u, v, at)) return [u, v]
    }
    return [x, z]
  }
  const bare = (f: Floor, x: number, z: number) => {
    const u = clamp((x / f.w + 0.5) * (f.nx - 1), 0, f.nx - 1.001), v = clamp((z / f.d + 0.5) * (f.ny - 1), 0, f.ny - 1.001), i = Math.floor(v) * f.nx + Math.floor(u), a = u % 1, c = v % 1
    return f.y[i] * (1 - a) * (1 - c) + f.y[i + 1] * a * (1 - c) + f.y[i + f.nx] * (1 - a) * c + f.y[i + f.nx + 1] * a * c
  }
  const settle = () => {
    s.pol = clamp(s.pol, LOW, HIGH); s.d = clamp(s.d, near, far)
    if (o.floor) {
      const w = o.floor.w * 0.49, d = o.floor.d * 0.49
      s.t[0] = clamp(s.t[0], -w, w); s.t[2] = clamp(s.t[2], -d, d)
      // seen whole, the model is framed as its maker meant; closer in, the hand follows the ground itself
      const k = clamp((1 - s.d / home.d) * 2.2, 0, 1)
      s.t[1] = home.t[1] + (land(s.t[0], s.t[2]) + (real ? Math.min(s.d * 0.12, 6 * M) : 0) - home.t[1]) * ease(k)
    } else for (let i = 0; i < 3; i++) s.t[i] = clamp(s.t[i], b[i] - 0.3, b[i + 3] + 0.3)
  }
  const from = (pol: number): V => [s.t[0] + s.d * Math.sin(pol) * Math.sin(s.az), s.t[1] + s.d * Math.cos(pol), s.t[2] + s.d * Math.sin(pol) * Math.cos(s.az)]
  /** Where the camera is: over the land, always. Behind a hill it rises until it can see over. */
  const eye = (): V => {
    let e = from(s.pol)
    const gap = real ? EYE * M + s.d * 0.03 : 0.015 + s.d * 0.05
    if (o.floor) for (let p = s.pol, i = 0; i < 40 && p > LOW && e[1] < land(e[0], e[2]) + gap; i++) e = from((p = Math.max(LOW, p - 0.035)))
    return e
  }
  /** A person sees wider than a map does: the lens opens as the reader comes down. */
  const lens = () => (real ? o.fov + (me ? 26 : 26 * ease(clamp(1 - (s.d / M - 40) / 700, 0, 1))) : o.fov)
  const send = () => {
    if (me) {
      const y = land(me.x, me.z) + EYE * M, c = Math.cos(me.up)
      o.move([me.x, y, me.z, me.x - Math.sin(me.yaw) * c * M * 20, y + Math.sin(me.up) * M * 20, me.z - Math.cos(me.yaw) * c * M * 20], lens())
      return
    }
    settle(); const e = eye(); o.move([e[0], e[1], e[2], s.t[0], s.t[1], s.t[2]], lens())
  }

  /** The spot of land under a place on the glass. */
  const under = (x: number, y: number): V => {
    const r = el.getBoundingClientRect(), nx = ((x - r.left) / r.width) * 2 - 1, ny = 1 - ((y - r.top) / r.height) * 2, k = r.width / Math.max(1, r.height), tn = Math.tan((lens() * Math.PI) / 360)
    const e = eye(), l = Math.hypot(s.t[0] - e[0], s.t[1] - e[1], s.t[2] - e[2]) || 1, f: V = [(s.t[0] - e[0]) / l, (s.t[1] - e[1]) / l, (s.t[2] - e[2]) / l]
    const right: V = [Math.cos(s.az), 0, -Math.sin(s.az)], up: V = [right[1] * f[2] - right[2] * f[1], right[2] * f[0] - right[0] * f[2], right[0] * f[1] - right[1] * f[0]]
    const d: V = [0, 1, 2].map((i) => f[i] + right[i] * nx * tn * k + up[i] * ny * tn) as V
    if (d[1] > -0.02) return [...s.t]
    // walk to the land: three guesses at its height are enough
    let level = s.t[1], away = s.d
    for (let i = 0; i < 4; i++) { away = Math.min(s.d * 4, Math.max(0, (level - e[1]) / d[1])); if (!o.floor) break; level = land(e[0] + d[0] * away, e[2] + d[2] * away) }
    return [e[0] + d[0] * away, level, e[2] + d[2] * away]
  }
  /** How low a reader looks from so far off, when nothing else was asked: a bird's view from high up, a person's close by. */
  const gaze = (d: number) => { const m = d / M; return Math.PI / 2 - (0.10 + 0.52 * ease(clamp(Math.log(m / 40) / Math.log(40), 0, 1))) }
  const setStand = (on: typeof me) => { const was = !!me; me = on; if (was !== !!on) o.onStand?.(!!on) }
  const zoomAt = (f: number, at?: V) => {
    if (me) { walk((1 - f) * 34); return }
    if (real && f < 1 && s.d * f < LIFT * M) { land2(); return }
    const d = clamp(s.d * f, near, far), k = 1 - d / s.d
    if (at) { s.t[0] += (at[0] - s.t[0]) * k; s.t[2] += (at[2] - s.t[2]) * k }
    if (real && f < 1 && d < home.d * 0.7) { const g = gaze(d); if (s.pol < g) s.pol += (g - s.pol) * clamp(k * 2.4, 0, 0.5) }
    s.d = d
  }
  /** The last step down: the reader's feet touch the ground where the camera was, facing what it looked at. */
  const land2 = () => { const e = eye(), [x, z] = housed(e[0], e[2]) ? room(e[0], e[2], s.t as V) : [e[0], e[2]]; setStand({ x, z, yaw: s.az, up: -0.03 }) }
  /** Up again: the reader rises over the spot they stood on. */
  const lift = () => { if (!me) return; const m = me; s.az = m.yaw; s.d = LIFT * 2.6 * M; s.pol = gaze(s.d); s.t = [m.x - Math.sin(m.yaw) * s.d * 0.9, 0, m.z - Math.cos(m.yaw) * s.d * 0.9]; setStand(null) }
  const walk = (metres: number) => {
    if (!me) return
    if (metres < -9) { lift(); send(); return }                       // a clear step back is a wish to rise
    const w = o.floor!.w * 0.49, d = o.floor!.d * 0.49, g = metres * M
    // in short steps, so nobody walks through a wall by taking a long one; who already stands in a house may leave it
    for (let n = Math.max(1, Math.ceil(Math.abs(metres) / 1.5)), i = 0; i < n; i++) {
      const x = clamp(me.x - (Math.sin(me.yaw) * g) / n, -w, w), z = clamp(me.z - (Math.cos(me.yaw) * g) / n, -d, d)
      const step = Math.sign(metres) * 2.5 * M, u = x - Math.sin(me.yaw) * step, v = z - Math.cos(me.yaw) * step      // he stops a step before the wall
      if (o.floor!.shut?.some((h) => within(h, u, v)) || (housed(u, v) && !housed(me.x, me.z))) return
      me.x = x; me.z = z
    }
  }
  const slide = (dx: number, dy: number) => {
    if (me) { walk(dy * 0.12); return }
    const u = (2 * s.d * tan) / Math.max(1, el.clientHeight), c = Math.cos(s.az), n = Math.sin(s.az)
    const fwd = (dy * u) / Math.max(0.35, Math.cos(s.pol))
    s.t[0] += -dx * u * c - fwd * n; s.t[2] += dx * u * n - fwd * c
  }
  const spin = (az: number, up: number) => { if (me) { me.yaw -= az * 0.42; me.up = clamp(me.up - up * 0.42, -0.9, 1.1) } else { s.az += az; s.pol += up } }

  // ---------------------------------------------------------------- what is still moving after the finger has left
  let raf = 0, last = 0, va = 0, vp = 0
  let glide: { from: typeof s; to: { t: V; az: number; pol: number; d: number }; at: number; ms: number; then?: () => void } | null = null
  const run = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(step) } }
  const step = (now: number) => {
    raf = 0
    const dt = Math.min(50, now - last) / 16.7; last = now
    if (glide) {
      const q = Math.min(1, (now - glide.at) / glide.ms), e = glide.ms > 900 ? ease(q) : 1 - (1 - q) ** 3, { from: a, to: z } = glide
      for (let i = 0; i < 3; i++) s.t[i] = a.t[i] + (z.t[i] - a.t[i]) * e
      s.az = a.az + (z.az - a.az) * e; s.pol = a.pol + (z.pol - a.pol) * e; s.d = a.d * (z.d / a.d) ** e
      send()
      if (q < 1) run(); else { const f = glide.then; glide = null; if (f) { f(); send() } }
      return
    }
    if (Math.abs(va) + Math.abs(vp) > 0.0002) { spin(va * dt, vp * dt); const k = 0.9 ** dt; va *= k; vp *= k; send(); run() }
  }
  const to = (z: Partial<typeof s>, ms = 320, then?: () => void) => {
    va = vp = 0
    // the short way round
    let az = z.az ?? s.az; while (az - s.az > Math.PI) az -= Math.PI * 2; while (az - s.az < -Math.PI) az += Math.PI * 2
    const goal = { t: [...(z.t ?? s.t)] as V, az, pol: clamp(z.pol ?? s.pol, LOW, HIGH), d: clamp(z.d ?? s.d, near, far) }
    if (o.calm) { s.t = goal.t; s.az = goal.az; s.pol = goal.pol; s.d = goal.d; then?.(); send(); return }
    glide = { from: { t: [...s.t] as V, az: s.az, pol: s.pol, d: s.d }, to: goal, at: performance.now(), ms, then }; run()
  }

  // ---------------------------------------------------------------- fingers, mouse and wheel
  const down = new Map<number, { x: number; y: number }>()
  let moved = 0, tapAt = 0, tapX = 0, tapY = 0
  const onDown = (e: PointerEvent) => {
    // A finger that comes down on a name may be tapping it or starting to turn the model. The name keeps it until it moves.
    if (e.currentTarget === el) el.setPointerCapture?.(e.pointerId)
    down.set(e.pointerId, { x: e.clientX, y: e.clientY }); glide = null; va = vp = 0
    if (down.size === 1) moved = 0
  }
  const onMove = (e: PointerEvent) => {
    const p = down.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    moved += Math.abs(dx) + Math.abs(dy)
    if (e.currentTarget !== el && moved > 8) el.setPointerCapture?.(e.pointerId)      // from here on it is a hand on the model, and no tap
    if (down.size === 1) {
      if (e.buttons & 2 || e.shiftKey) slide(dx, dy)
      else { const k = (Math.PI * 2 * 0.62) / Math.max(1, el.clientHeight); va = -dx * k * 0.5 + va * 0.5; vp = -dy * k * 0.5 + vp * 0.5; spin(-dx * k, -dy * k) }
    } else if (down.size === 2) {
      const q = [...down].find(([id]) => id !== e.pointerId)![1]
      const was = Math.hypot(p.x - q.x, p.y - q.y), is = Math.hypot(e.clientX - q.x, e.clientY - q.y)
      if (was > 8 && is > 8) zoomAt(was / is, me ? undefined : under((e.clientX + q.x) / 2, (e.clientY + q.y) / 2))
      if (!me) slide(dx / 2, dy / 2)
    }
    p.x = e.clientX; p.y = e.clientY
    send()
  }
  const onUp = (e: PointerEvent) => {
    if (!down.delete(e.pointerId)) return
    if (down.size) { va = vp = 0; return }
    if (moved < 8 && e.currentTarget !== el) { va = vp = 0; return }
    if (moved < 8) {
      // a second tap in the same place flies down to it
      const now = performance.now()
      if (!me && now - tapAt < 320 && Math.hypot(e.clientX - tapX, e.clientY - tapY) < 26) {
        const at = under(e.clientX, e.clientY), d = s.d * 0.42
        to({ d: Math.max(d, near), t: [s.t[0] + (at[0] - s.t[0]) * 0.9, s.t[1], s.t[2] + (at[2] - s.t[2]) * 0.9], ...(real ? { pol: Math.max(s.pol, s.pol + (gaze(d) - s.pol) * 0.6) } : {}) }, 520, real && d < LIFT * M ? land2 : undefined); tapAt = 0
      } else { tapAt = now; tapX = e.clientX; tapY = e.clientY }
      va = vp = 0; return
    }
    if (o.calm) { va = vp = 0; return }
    run()
  }
  const onWheel = (e: WheelEvent) => {
    e.preventDefault(); glide = null
    zoomAt(Math.exp(clamp(e.deltaY * (e.deltaMode ? 18 : 1), -240, 240) * 0.0016), me ? undefined : under(e.clientX, e.clientY)); send()
  }
  const noMenu = (e: Event) => e.preventDefault()
  // the names lie over the model: a hand that starts on one of them turns the model all the same
  const both = [el, ...(o.names ? [o.names] : [])]
  for (const x of both) {
    x.addEventListener('pointerdown', onDown); x.addEventListener('pointermove', onMove); x.addEventListener('pointerup', onUp); x.addEventListener('pointercancel', onUp)
    x.addEventListener('wheel', onWheel, { passive: false }); x.addEventListener('contextmenu', noMenu)
  }
  return {
    zoom: (f) => {
      if (me) { if (f > 1) { lift(); to({ d: s.d * 1.6 }) } else { walk(9); send() } return }
      const d = (glide?.to.d ?? s.d) * f
      if (real && f < 1 && d < LIFT * M) { land2(); send(); return }
      to({ d, ...(real && f < 1 && d < home.d * 0.7 ? { pol: Math.max(s.pol, s.pol + (gaze(d) - s.pol) * 0.4) } : {}) })
    },
    turn: (az, up) => { if (me) { me.yaw -= az; me.up = clamp(me.up - up, -0.9, 1.1); send(); return } to({ az: (glide?.to.az ?? s.az) + az, pol: (glide?.to.pol ?? s.pol) + up }) },
    reset: () => { if (me) lift(); to({ t: home.t, az: home.az, pol: home.pol, d: home.d }, 900) },
    /** Fly to a spot and stand before it, `off` metres away on the side the reader is already on. */
    stand: (at, off = 70, face, from) => {
      if (!real) return
      if (me) lift()
      if (from) { off = Math.hypot(from[0] - at[0], from[1] - at[2]) / M; face = (Math.atan2(from[0] - at[0], from[1] - at[2]) * 180) / Math.PI }
      // step to the side where the ground is not higher than the spot itself, so nothing hides it
      let best = face != null ? (face * Math.PI) / 180 : s.az, score = Infinity
      if (face == null) for (let k = 0; k < 16; k++) { const a = s.az + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.39, x = at[0] + Math.sin(a) * off * M, z = at[2] + Math.cos(a) * off * M, rise = Math.max(0, (land(x, z) - at[1]) / M), c = rise * 0.6 + Math.abs(k) * 1.1; if (c < score) { score = c; best = a } }
      const [x, z] = room(at[0] + Math.sin(best) * off * M, at[2] + Math.cos(best) * off * M, at), y = land(x, z) + EYE * M
      best += Math.atan2(Math.sin(Math.atan2(x - at[0], z - at[2]) - best), Math.cos(Math.atan2(x - at[0], z - at[2]) - best)); off = Math.hypot(x - at[0], z - at[2]) / M
      to({ t: at, az: best, pol: Math.PI / 2 - 0.09, d: Math.max(near, off * M) }, 2600, () => setStand({ x, z, yaw: best, up: clamp(Math.atan2(at[1] - y, off * M) * 0.6, -0.12, 0.5) }))
    },
    standing: () => !!me,
    /** From the air every label shows. On foot only what lies ahead with no hill, bank or dam in the way. */
    sees: (p) => {
      if (!me) return true
      const e: V = [me.x, land(me.x, me.z) + EYE * M, me.z], k = el.clientWidth / Math.max(1, el.clientHeight), side = Math.atan(Math.tan((lens() * Math.PI) / 360) * k)
      let turn = Math.atan2(e[0] - p.x, e[2] - p.z) - me.yaw; while (turn > Math.PI) turn -= Math.PI * 2; while (turn < -Math.PI) turn += Math.PI * 2
      if (Math.abs(turn) > side) return false
      for (let i = 1; i < 28; i++) { const t = i / 28; if (land(e[0] + (p.x - e[0]) * t, e[2] + (p.z - e[2]) * t) > e[1] + (p.y - e[1]) * t + 1.2 * M) return false }
      return true
    },
    end: () => { cancelAnimationFrame(raf); for (const x of both) { x.removeEventListener('pointerdown', onDown); x.removeEventListener('pointermove', onMove); x.removeEventListener('pointerup', onUp); x.removeEventListener('pointercancel', onUp); x.removeEventListener('wheel', onWheel); x.removeEventListener('contextmenu', noMenu) } },
  }
}
