import * as engine from './core'
import { THREE, type Stage } from './core'
import { createGovernor, type Level } from './governor'
import { loadScene } from './scenes'
import type { FromHost, Pose, ToHost } from './messages'
import type { SceneHandle } from './View3D'

// Builds and draws every 3D model. It normally runs in a thread of its own (engine.worker.ts), so however heavy a model
// is, the page beside it keeps scrolling. Where a browser cannot do that, the very same code runs in the page.
//
// HOW A MODEL SPENDS ITS TIME
//  1. It is fetched, built and drawn once, exactly as its baked picture shows it. When the chip has truly finished that
//     frame, the page lets it appear over the picture.
//  2. A model that stands still by nature (a place) moves for a few seconds, then sharpens itself (core.ts) and stops.
//     From then on it costs nothing until a finger, a new size or a new theme wakes it.
//  3. A model with moving parts (a train, an aircraft) is drawn at up to 30 frames a second while it is on screen.
// There is never more than one unfinished frame with the graphics chip. A slow chip therefore draws fewer frames; it does
// not build up a queue that would hold back the page's own drawing.

type Live = {
  id: number; stage: Stage; handle: SceneHandle; mode: 'inline' | 'explore'; reduced: boolean
  on: boolean; dirty: boolean; raf: number; t: number; last: number; sync: WebGLSync | null; sentAt: number; poseAt: number; pose: Pose | null
  gov: ReturnType<typeof createGovernor>; sharp: boolean;
  /** While a hand moves the model: the share of dots drawn, what a frame costs the chip in ms, and since when that has been too much or too little. */
  pace: number; cost: number; easy: number; heavy: number; pacedAt: number; lost: boolean; stop: () => void; anchorsSent: string; version: number
  /** Functions of the page the model may call, each standing in for a message. */
  calls: Record<string, unknown>
}

const raf = (f: (t: number) => void): number => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(f) : (setTimeout(() => f(performance.now()), 16) as unknown as number))

export function createHost(post: (m: FromHost, transfer?: Transferable[]) => void) {
  const models = new Map<number, Live>()
  const closed = new Set<number>()
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3()

  const report = (L: Live) => {
    const c = L.stage.camera
    c.updateMatrixWorld()
    m4.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
    const anchors = L.handle.anchors?.() ?? null, key = anchors ? JSON.stringify(anchors) : ''
    post({ t: 'frame', id: L.id, m: m4.toArray(), anchors: key === L.anchorsSent ? null : anchors })
    L.anchorsSent = key
  }
  const aimCamera = (L: Live) => {
    if (!L.pose) return
    const c = L.stage.camera
    c.position.set(L.pose[0], L.pose[1], L.pose[2]); c.up.set(0, 1, 0); c.lookAt(v3.set(L.pose[3], L.pose[4], L.pose[5]))
  }
  const fence = (L: Live, now: number) => {
    const gl = L.stage.renderer.getContext() as WebGL2RenderingContext
    if (typeof gl.fenceSync !== 'function') return
    L.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); L.sentAt = now
    gl.flush()
  }
  /** True while the chip is still on the frame we gave it. */
  const busy = (L: Live, now: number) => {
    if (!L.sync) return false
    const gl = L.stage.renderer.getContext() as WebGL2RenderingContext
    if (gl.getSyncParameter(L.sync, gl.SYNC_STATUS) !== gl.SIGNALED) return true
    gl.deleteSync(L.sync); L.sync = null
    L.cost += (now - L.sentAt - L.cost) * 0.4
    return false
  }
  const draw = (L: Live, now: number) => {
    const dt = L.last ? Math.min(0.05, (now - L.last) / 1000) : 0
    L.last = now
    if (!L.reduced) L.t += dt
    const t = L.reduced ? 0 : L.t
    L.handle.frame?.(t, L.reduced ? 0 : dt)
    L.stage.onFrame.forEach((f) => f(t, dt))
    aimCamera(L)
    L.stage.render()
    L.sharp = false
    report(L)
    fence(L, now)
  }
  /** While a hand moves the model, only as many dots are drawn as the chip can manage about thirty times a second. The
   *  browser stretches them smoothly over the same frame, and the moment the hand rests every dot is drawn again. If even
   *  the fewest dots are too many, the model itself goes one level down, and the device remembers it. */
  const FEWEST = 0.42
  const keepPace = (L: Live, now: number) => {
    if (L.cost > 38) { L.easy = 0; if (L.pace > FEWEST) { L.pace = Math.max(FEWEST, L.pace * 0.8); L.cost = 28; L.pacedAt = now } else if (L.cost > 75 && ++L.heavy > 12 && L.stage.level > 1) { L.heavy = 0; const to = (L.stage.level - 1) as Level; L.stage.setLevel(to); post({ t: 'level', id: L.id, level: to }) } }
    else { L.heavy = 0; if (L.cost < 19 && L.pace < 1 && ++L.easy > 20 && now - L.pacedAt > 900) { L.easy = 0; L.pace = Math.min(1, L.pace * 1.2); L.pacedAt = now } }
    L.stage.setPace(L.pace)
  }
  const wake = (L: Live) => { if (!L.raf && L.on && !L.lost) { L.last = 0; L.raf = raf((n) => tick(L, n)) } }
  const tick = (L: Live, now: number) => {
    L.raf = 0
    if (!L.on || L.lost || !models.has(L.id)) { L.gov.reset(600); return }
    const next = () => { L.raf = raf((n) => tick(L, n)) }
    if (busy(L, now)) { next(); return }
    if (L.version !== L.stage.version) { L.version = L.stage.version; L.dirty = true }
    const quiet = L.handle.settles
    const resting = L.reduced || (quiet != null && (L.mode === 'explore' || L.t >= quiet))
    if (resting) {
      const held = L.mode === 'explore' && now - L.poseAt < 130
      if (L.dirty) { L.dirty = false; L.gov.reset(300); if (held) keepPace(L, now); else L.stage.setPace(1); draw(L, now); next(); return }
      // a hand still on the model may move again at any moment: wait a beat before the slow, sharp drawing
      if (now - L.poseAt < 130) { next(); return }
      if (L.stage.pace < 1) { L.stage.setPace(1); draw(L, now); next(); return }
      if (!L.sharp) {
        const more = L.stage.sharpen()
        fence(L, now)
        if (more) { next(); return }
        L.sharp = true
        report(L)
      }
      return                                             // nothing left to draw: the thread sleeps
    }
    L.dirty = false
    L.gov.sample(now)
    if (now - L.last < 1000 / 31) { next(); return }     // 30 a second is plenty for slow motion, and kinder to a battery
    draw(L, now); next()
  }

  const open = async (m: Extract<ToHost, { t: 'open' }>) => {
    const t0 = performance.now()
    let stage: Stage | null = null
    try {
      const mod = await loadScene(m.scene, m.light)
      if (closed.delete(m.id)) return
      const t1 = performance.now()
      engine.screenOf.dpr = m.dpr
      stage = engine.createStage(m.canvas as HTMLCanvasElement, Math.max(1, m.level) as Level, m.mode, m.look, { w: m.w, h: m.h }, m.scene.startsWith('place:'))
      const calls: Record<string, unknown> = {}
      for (const name of m.calls) calls[name] = (...args: unknown[]) => post({ t: 'call', id: m.id, name, args })
      const handle = mod.default(stage, { ...(m.params as object), ...calls }, engine)
      const L: Live = {
        id: m.id, stage, handle, mode: m.mode, reduced: m.reduced, on: true, dirty: true, raf: 0, t: 0, last: 0, sync: null, sentAt: 0, poseAt: 0, pose: null, sharp: false, lost: false, stop: () => {}, anchorsSent: '', version: stage.version, calls,
        // a hand starts at no more than about one and a half dots to a point of the screen: in motion the eye sees no more
        pace: Math.min(1, Math.max(FEWEST, 1.6 / stage.renderer.getPixelRatio())), cost: 20, easy: 0, heavy: 0, pacedAt: 0,
        gov: createGovernor({ start: stage.level, floor: m.floor, onChange: (level) => { post({ t: 'level', id: m.id, level }); if (level > 0) { L.stage.setLevel(level); L.dirty = true } } }),
      }
      stage.resize(m.w, m.h)
      handle.frame?.(0, 0)
      const t2 = performance.now()
      // every shader is compiled before the first frame, side by side where the chip allows it
      try { await stage.renderer.compileAsync(stage.scene, stage.camera) } catch { /* older browsers compile on the first draw */ }
      if (closed.delete(m.id)) { try { handle.dispose?.() } catch { /* ignore */ } stage.dispose(); return }
      const onLost = (e: Event) => {
        e.preventDefault()
        if (L.lost) return
        L.lost = true
        post({ t: 'lost', id: L.id, level: Math.max(0, L.stage.level - 1) as Level })
      }
      m.canvas.addEventListener('webglcontextlost', onLost as EventListener)
      L.stop = () => {
        m.canvas.removeEventListener('webglcontextlost', onLost as EventListener)
        L.lost = true
        models.delete(L.id)
        try { handle.dispose?.() } catch { /* ignore */ }
        try { L.stage.dispose() } catch { /* ignore */ }
      }
      models.set(L.id, L)
      if (m.mode === 'explore') stage.locked = true
      const t3 = performance.now()
      draw(L, t3)
      // "Up" lets the page take its still picture away, so it is said only when the chip has finished this first frame.
      // The call above returns long before that on a slow chip, and the reader would look at an empty box meanwhile.
      // Eight seconds is the end of patience: a browser that never answers still gets its model.
      await new Promise<void>((done) => { const look = () => { if (L.lost || performance.now() - t3 > 8000 || !busy(L, performance.now())) done(); else raf(look) }; raf(look) })
      if (L.lost) return
      L.cost = 20                                        // the first frame also carried every picture to the chip: it says nothing about the next one
      const c = stage.camera, f = stage.fitTarget ?? new THREE.Vector3(), b = stage.fitBounds ?? new THREE.Box3().setFromCenterAndSize(f, new THREE.Vector3(10, 4, 10))
      const now = performance.now()
      post({ t: 'up', id: L.id, pose: [c.position.x, c.position.y, c.position.z, f.x, f.y, f.z], fov: c.fov, bounds: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z], floor: handle.floor ?? null, metre: handle.metre ?? 0, ms: { load: Math.round(t1 - t0), build: Math.round(t2 - t1), first: Math.round(now - t2) } })
      L.anchorsSent = ''; report(L)
      wake(L)
    } catch (err) {
      closed.delete(m.id)
      try { stage?.dispose() } catch { /* ignore */ }
      post({ t: 'failed', id: m.id, why: String((err as Error)?.stack ?? err).slice(0, 600) })
    }
  }

  return (m: ToHost) => {
    if (m.t === 'open') { void open(m); return }
    const L = models.get(m.id)
    if (!L) { if (m.t === 'close' || m.t === 'release') closed.add(m.id); return }
    switch (m.t) {
      case 'size': engine.screenOf.dpr = m.dpr; L.stage.resize(m.w, m.h); L.stage.changed(); L.gov.reset(); L.dirty = true; if (L.on) { if (L.sync) { (L.stage.renderer.getContext() as WebGL2RenderingContext).deleteSync(L.sync); L.sync = null } draw(L, performance.now()) } wake(L); break
      case 'params': L.handle.update?.({ ...(m.params as object), ...L.calls }); L.dirty = true; wake(L); break
      case 'run': L.on = m.on; if (m.on) { L.gov.reset(600); wake(L) } break
      case 'pose': if (m.fov && Math.abs(L.stage.camera.fov - m.fov) > 0.01) { L.stage.camera.fov = m.fov; L.stage.camera.updateProjectionMatrix() } L.pose = m.p; L.poseAt = performance.now(); L.dirty = true; wake(L); break
      case 'pick': L.handle.pick?.(m.x, m.y); L.dirty = true; wake(L); break
      case 'hover': L.handle.hover?.(m.x, m.y); L.dirty = true; wake(L); break
      case 'release': {
        // The drawing is not kept after a frame, so the picture is taken in the same breath as a fresh one.
        const c = L.stage.renderer.domElement as unknown as OffscreenCanvas & HTMLCanvasElement
        const done = (blob: Blob | null) => post({ t: 'still', id: m.id, blob })
        try {
          L.stage.render()
          if (typeof c.convertToBlob === 'function') c.convertToBlob({ type: 'image/webp', quality: 0.86 }).then(done, () => done(null))
          else c.toBlob(done, 'image/webp', 0.86)
        } catch { done(null) }
        L.stop(); break
      }
      case 'close': L.stop(); break
    }
  }
}
