import * as engine from './core'
import { THREE, type Stage } from './core'
import { createGovernor, settingsFor, type Level } from './governor'
import { prepare } from './film'
import { lightOf } from './light'
import { fetchScene, loadScene } from './scenes'
import type { FromHost, Pose, ToHost } from './messages'
import type { SceneHandle } from './View3D'

// Builds and draws every 3D model. It normally runs in a thread of its own (engine.worker.ts), so however heavy a model
// is, the page beside it keeps scrolling. Where a browser cannot do that, the very same code runs in the page.
//
// HOW A MODEL SPENDS ITS TIME
//  1. Its files are fetched, it is built, and every program it needs is made in the background (film.ts, `prepare`). Then its
//     pictures are handed to the chip one by one. Only then is it drawn. When the chip has truly finished that first
//     frame, the page lets it appear over the still picture.
//  2. A model that stands still by nature (a place) is drawn when a hand moves it. When the hand rests it sharpens itself
//     (film.ts) and stops. From then on it costs nothing until a finger, a new size or a new theme wakes it.
//  3. The two charts move for a moment as they arrive and then rest in the same way.
// THE CHIP IS SHARED. The page, the browser's own window and every other program draw with the same chip. So there is never
// more than one unfinished frame with it, a moving frame is kept to about two thirds of the screen's own pace, and the looks
// of a resting model leave room between them.

type Live = {
  id: number; stage: Stage; handle: SceneHandle; mode: 'inline' | 'explore'; reduced: boolean
  on: boolean; dirty: boolean; raf: number; t: number; last: number; sync: WebGLSync | null; sentAt: number; poseAt: number; pose: Pose | null
  gov: ReturnType<typeof createGovernor>; sharp: boolean
  /** What a moving frame and a resting look cost the chip in ms, which of the two it is on now, how many frames in a row were too much even with the fewest dots, and when the share of dots last changed. */
  cost: number; lookCost: number; looking: boolean; heavy: number; pacedAt: number; freeAt: number; lost: boolean; stop: () => void; anchorsSent: string; version: number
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
  const fence = (L: Live, looking = false) => {
    const gl = L.stage.renderer.getContext() as WebGL2RenderingContext
    if (typeof gl.fenceSync !== 'function') return
    const mine = (L.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)); L.sentAt = performance.now(); L.looking = looking
    gl.flush()
    // Asked every couple of milliseconds, not once a screen frame: a frame of 10 and one of 16 would look the same.
    const look = () => { if (L.sync === mine && !L.lost && busy(L)) setTimeout(look, 2) }
    setTimeout(look, 2)
  }
  /** True while the chip is still on the frame we gave it. */
  const busy = (L: Live) => {
    if (!L.sync) return false
    const gl = L.stage.renderer.getContext() as WebGL2RenderingContext
    if (gl.getSyncParameter(L.sync, gl.SYNC_STATUS) !== gl.SIGNALED) return true
    gl.deleteSync(L.sync); L.sync = null
    L.freeAt = performance.now()
    const took = L.freeAt - L.sentAt
    if (L.looking) L.lookCost = took; else L.cost += (took - L.cost) * 0.3
    return false
  }
  const draw = (L: Live, now: number) => {
    const dt = L.last ? Math.min(0.05, (now - L.last) / 1000) : L.handle.moving?.() ? 1 / 60 : 0
    L.last = now
    if (!L.reduced) L.t += dt
    const t = L.reduced ? 0 : L.t
    L.handle.frame?.(t, L.reduced ? 0 : dt)
    L.stage.onFrame.forEach((f) => f(t, dt))
    aimCamera(L)
    L.stage.render()
    L.sharp = false
    report(L)
    fence(L)
  }
  /** While a hand moves a place, only as many dots are drawn as the chip can manage well inside one frame of the screen; the
   *  film makes the full picture of them. If even the fewest are too many, the model itself goes one level down, and the
   *  device remembers it. The weakest have nowhere to go: theirs may be fewer still, and if that is not enough the moving picture
   *  itself is made smaller. A coarse frame is better than a late one, and the rest is as sharp as before. */
  const fewest = (L: Live) => (L.stage.level > 1 ? 0.5 : 0.36), ROOM = 12.5
  const start = (L: Live) => { const c = L.stage.renderer.domElement; L.stage.pace = Math.min(1, Math.max(fewest(L), Math.sqrt(settingsFor(L.stage.level, L.mode).moving / Math.max(1, c.width * c.height)))) }
  const keepPace = (L: Live, now: number) => {
    if (!L.stage.film) return
    const wait = now - L.pacedAt
    if (L.cost > ROOM * 1.2 && wait > 160) {
      if (L.stage.pace > fewest(L)) { L.stage.pace = Math.max(fewest(L), L.stage.pace * Math.max(0.78, Math.sqrt(ROOM / L.cost))); L.pacedAt = now; L.heavy = 0 }
      else if (L.stage.level < 2) { if (L.cost > 30 && L.stage.ease === 1 && ++L.heavy > 6) { L.heavy = 0; L.pacedAt = now; L.stage.ease = 0.55 } }
      else if (L.cost > 45 && ++L.heavy > 6) { L.heavy = 0; L.pacedAt = now; const to = (L.stage.level - 1) as Level; L.stage.setLevel(to); start(L); post({ t: 'level', id: L.id, level: to }) }
    } else if (L.cost < ROOM * 0.72 && L.stage.pace < 1 && wait > 500) { L.stage.pace = Math.min(1, L.stage.pace * 1.1); L.pacedAt = now }
  }
  const wake = (L: Live) => { if (!L.raf && L.on && !L.lost) { L.last = 0; L.raf = raf((n) => tick(L, n)) } }
  const tick = (L: Live, now: number) => {
    L.raf = 0
    if (!L.on || L.lost || !models.has(L.id)) { L.gov.reset(600); return }
    const next = () => { L.raf = raf((n) => tick(L, n)) }
    if (busy(L)) { next(); return }
    if (L.version !== L.stage.version) { L.version = L.stage.version; L.dirty = true }
    const quiet = L.handle.settles
    const resting = L.reduced || (quiet != null && (L.mode === 'explore' || L.t >= quiet))
    if (resting) {
      if (L.dirty || L.handle.moving?.()) { L.dirty = false; L.gov.reset(300); keepPace(L, now); draw(L, now); next(); return }
      // a hand still on the model may move again at any moment: wait a beat before the slow, sharp drawing
      if (now - L.poseAt < 130) { next(); return }
      if (!L.sharp) {
        // the looks leave the chip a third of its time for everybody else
        if (now - L.freeAt < Math.min(24, L.lookCost * 0.5)) { next(); return }
        const more = L.stage.sharpen()
        if (L.stage.film) fence(L, true)
        if (more) { next(); return }
        L.sharp = true
        report(L)
        post({ t: 'rest', id: L.id })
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
      // what a surface throws back decides its program, so the light is there before any program is asked for
      if (!m.scene.startsWith('place:')) stage.scene.environment = await lightOf('room')
      const handle = mod.default(stage, { ...(m.params as object), ...calls }, engine)
      const L: Live = {
        id: m.id, stage, handle, mode: m.mode, reduced: m.reduced, on: true, dirty: true, raf: 0, t: 0, last: 0, sync: null, sentAt: 0, poseAt: 0, pose: null, sharp: false, lost: false, stop: () => {}, anchorsSent: '', version: stage.version, calls,
        cost: ROOM, lookCost: 0, looking: false, heavy: 0, pacedAt: 0, freeAt: 0,
        gov: createGovernor({ start: stage.level, floor: m.floor, onChange: (level) => { post({ t: 'level', id: m.id, level }); if (level > 0) { L.stage.setLevel(level); L.dirty = true } } }),
      }
      stage.resize(m.w, m.h)
      handle.frame?.(0, 0)
      const t2 = performance.now()
      try { await prepare(stage, stage.film) } catch (err) { console.warn('[3D] programs will be made as they are needed:', err) }
      await stage.hand(stage.pictures)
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
      const t3 = performance.now(), made = stage.renderer.info.programs?.length ?? 0
      if (stage.film) stage.pace = 1
      draw(L, t3)
      // "Up" lets the page take its still picture away, so it is said only when the chip has finished this first frame.
      // The call above returns long before that on a slow chip, and the reader would look at an empty box meanwhile.
      // Eight seconds is the end of patience: a browser that never answers still gets its model.
      await new Promise<void>((done) => { const look = () => { if (L.lost || performance.now() - t3 > 8000 || !busy(L)) done(); else raf(look) }; raf(look) })
      if (L.lost) return
      L.cost = ROOM; start(L)                            // the first frame was drawn in full: it says nothing about the next one
      const c = stage.camera, f = stage.fitTarget ?? new THREE.Vector3(), b = stage.fitBounds ?? new THREE.Box3().setFromCenterAndSize(f, new THREE.Vector3(10, 4, 10))
      const now = performance.now()
      post({ t: 'up', id: L.id, pose: [c.position.x, c.position.y, c.position.z, f.x, f.y, f.z], fov: c.fov, bounds: [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z], floor: handle.floor ?? null, metre: handle.metre ?? 0, ms: { load: Math.round(t1 - t0), build: Math.round(t2 - t1), first: Math.round(now - t2) }, programs: [made, stage.renderer.info.programs?.length ?? 0] })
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
    if (m.t === 'prime') { void fetchScene(m.scene, m.light).catch(() => { /* opening it will ask again, and say why it failed */ }); return }
    const L = models.get(m.id)
    if (!L) { if (m.t === 'close' || m.t === 'release') closed.add(m.id); return }
    switch (m.t) {
      case 'size': engine.screenOf.dpr = m.dpr; L.stage.resize(m.w, m.h); if (L.stage.film) start(L); L.stage.changed(); L.gov.reset(); L.dirty = true; if (L.on) { if (L.sync) { (L.stage.renderer.getContext() as WebGL2RenderingContext).deleteSync(L.sync); L.sync = null } draw(L, performance.now()) } wake(L); break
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
