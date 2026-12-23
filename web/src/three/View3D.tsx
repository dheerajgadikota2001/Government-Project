import * as React from 'react'
import { lazyRetry } from '@/components/safe'
import { cn } from '@/lib/utils'
import { useThemeTick } from '@/lib/design'
import { useLang } from '@/lib/i18n'
import { Rotate3d } from 'lucide-react'
import { createLabelPlacer, type Place } from './labels'
import { exploring, LayerDepth } from './explore-state'
import { canUseWebGL, pageQuiet, PHONE, settle, startLevel, type Level } from './governor'
import { afterLoad, holdEarlyLoad, loadEngine, openModel, plain, readLook, type Model } from './engine'
import type { SceneName } from './scenes'
import type { Anchor, Floor } from './messages'
import { Poster } from './Poster'

const Explore3D = React.lazy(lazyRetry(() => import('./Explore3D')))

// The one React door into the 3D models.
//  - A baked picture of the model (`poster`) fills the place at once, so there is never an empty box.
//  - The model is fetched, built and drawn in a thread of its own (engine.ts, host.ts). This file only makes room for it,
//    tells it when it is on screen, and moves the labels. The page never waits for it.
//  - The engine starts the moment the page has loaded. A device on data saver, or one that can only run the lightest
//    level, waits for a quiet moment before it downloads anything.
//  - A governor (governor.ts) watches how long each frame really takes and steps the model down when a phone struggles:
//    fewer pixels, cheaper shadows, then a still picture with "Tap to see in 3D".
//  - A model animates only while it is on screen, and never when the reader has asked for less motion.
//  - Phones keep at most two live models; a model that leaves keeps a still picture of itself.
//  - With no WebGL, or before the library arrives, the reader sees the flat version (`fallback`).
// Labels are ordinary HTML laid over the model, so they stay sharp, readable and translatable.

export type { Anchor }
export type SceneHandle = {
  /** Called every animated frame. */
  frame?: (t: number, dt: number) => void
  /** A model that comes to rest says after how many seconds: from then on it is only drawn when something changes. */
  settles?: number
  /** The shape of the land, for a hand that zooms down to it. */
  floor?: Floor
  /** How many model units are one metre, for a hand that may come down to a person's height. */
  metre?: number
  /** Where each label sits in the model; projected to the screen every frame. */
  anchors?: () => Anchor[]
  /** A tap or click on the model, in normalised device coordinates. */
  pick?: (x: number, y: number) => void
  hover?: (x: number, y: number) => void
  /** Update without rebuilding (for example a new year chosen). */
  update?: (params: unknown) => void
  dispose?: () => void
}
export type Builder<P> = (stage: import('./core').Stage, params: P, engine: typeof import('./core')) => SceneHandle

const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const LIVE_MAX = PHONE ? 2 : 4

// Live models, oldest first. When a new one needs room, the oldest that is off screen gives its place up.
const live: { id: number; visible: () => boolean; release: () => void }[] = []
let nextId = 1

type ViewState = 'idle' | 'loading' | 'live' | 'still' | 'flat' | 'resting'

export function View3D<P extends object>({ scene, params, className, style, fallback, label, children, interactive, onReady, aspect, explorable, paused, poster }: {
  /** Which model, by name (scenes/index.ts). */
  scene: SceneName
  params: P
  className?: string
  style?: React.CSSProperties
  /** The flat version: shown without WebGL, while loading, and as the still picture's backup. */
  fallback?: React.ReactNode
  /** What the model shows, read by screen readers. */
  label: string
  /** HTML laid over the model; elements with data-anchor="id" follow that anchor. */
  children?: React.ReactNode
  interactive?: boolean
  onReady?: () => void
  aspect?: number
  /** Offer "Explore in 3D": the model opens full screen for the reader to turn and zoom. */
  explorable?: boolean
  /** Hold the model still without letting it go (for example while another picture covers it). */
  paused?: boolean
  /** Base of the baked picture files (see posters.ts); omit when none matches the data. */
  poster?: string
}) {
  const { tr } = useLang()
  const [open, setOpen] = React.useState(false)
  const wrap = React.useRef<HTMLDivElement>(null)
  const host = React.useRef<HTMLDivElement>(null)
  const overlay = React.useRef<HTMLDivElement>(null)
  const [state, setState] = React.useState<ViewState>('idle')
  const stateRef = React.useRef<ViewState>('idle')
  stateRef.current = state
  const [still, setStill] = React.useState<string | null>(null)
  // which picture arrived, not only that one did: another place's picture starts from "not yet" by itself
  const [came, setCame] = React.useState<{ base: string; s: 'ok' | 'fail' } | null>(null)
  const posterOk = !!poster && came?.base === poster && came.s === 'ok'
  // `near` only ever turns on: a model that has loaded stays loaded until the live budget asks for its place.
  const [near, setNear] = React.useState(false)
  // Bumped when a model that gave its place up comes back on screen, so it comes back to life.
  const [wake, setWake] = React.useState(0)
  const visibleRef = React.useRef(false)
  // Set when the reader taps "See in 3D" on a model the governor put to rest: from then on it may
  // go down to the lightest live level but never back to a still picture on its own.
  const askedRef = React.useRef(false)
  const paramsRef = React.useRef(params)
  paramsRef.current = params
  const modelRef = React.useRef<Model | null>(null)
  // puts the labels back in their places after this component has drawn them anew
  const labelsRef = React.useRef<(() => void) | null>(null)
  const tick = useThemeTick()
  // a model inside a full-screen story keeps drawing while the story is open; models in the page pause
  const depth = React.useContext(LayerDepth)
  const depthRef = React.useRef(depth)
  depthRef.current = depth
  const pausedRef = React.useRef(!!paused)
  pausedRef.current = !!paused
  // tells the model whether to draw: on screen, not covered, not in a hidden tab
  const tellRef = React.useRef<(() => void) | null>(null)
  React.useEffect(() => { tellRef.current?.() }, [paused])

  // Watch distance to the screen: load when near, animate when visible.
  React.useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ioNear = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true) }, { rootMargin: '400px 0px' })
    const ioVis = new IntersectionObserver(([e]) => {
      const was = visibleRef.current
      visibleRef.current = e.isIntersecting
      tellRef.current?.()
      if (e.isIntersecting && !was && stateRef.current === 'still') setWake((n) => n + 1)
    }, { threshold: 0.05 })
    ioNear.observe(el); ioVis.observe(el)
    return () => { ioNear.disconnect(); ioVis.disconnect() }
  }, [])

  // new data for the model: only what can have changed is sent, and only when it has
  const sentRef = React.useRef('')
  React.useEffect(() => {
    const now = JSON.stringify(plain(params))
    if (now === sentRef.current) return
    sentRef.current = now
    modelRef.current?.send({ t: 'params', params: plain(params) } as never)
  }, [params])
  React.useEffect(() => { labelsRef.current?.() })

  // Set while the component is leaving the page, so a rebuild (new theme) can keep a picture and a leave does not pay for one.
  const leaving = React.useRef(false)
  React.useEffect(() => { leaving.current = false; return () => { leaving.current = true } }, [])

  React.useEffect(() => {
    if (!near) return
    let cancelled = false
    let cleanup: (() => void) | null = null
    const run = async () => {
      const start = startLevel()
      // This device or this visit has shown it cannot keep a live model smooth: hold a still or the
      // flat drawing and let the reader ask for the model, instead of making the page stutter.
      if (start === 0 && !askedRef.current) { setState('resting'); return }
      setState((s) => (s === 'live' ? s : 'loading'))
      if (!holdEarlyLoad()) await afterLoad().then(() => { void loadEngine() })
      else await pageQuiet()
      if (cancelled) return
      if (!canUseWebGL()) { setState('flat'); return }
      const box = wrap.current, place = host.current
      if (!box || !place) return
      // make room within the budget of live models
      while (live.length >= LIVE_MAX) (live.find((l) => !l.visible()) ?? live[0]).release()
      // Every model gets a fresh canvas. A canvas whose context was let go cannot hold a new one,
      // and some phones refuse a new context outright: then the reader keeps the flat version.
      const canvas = document.createElement('canvas')
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block'
      place.appendChild(canvas)
      const id = nextId++
      const r = box.getBoundingClientRect(), size = { w: Math.max(1, Math.round(r.width)), h: Math.max(1, Math.round(r.height)) }
      let model: Model | null = null, up = false, over = false, anchors: Anchor[] | null = null, view: number[] | null = null
      const placer = createLabelPlacer(box, () => overlay.current, !!REDUCED)
      const labels = () => { if (view && up) placer(anchors, view) }
      const tell = () => model?.send({ t: 'run', on: visibleRef.current && !pausedRef.current && !document.hidden && exploring.n <= depthRef.current } as never)
      const ro = new ResizeObserver(() => {
        const q = box.getBoundingClientRect(), w = Math.max(1, Math.round(q.width)), h = Math.max(1, Math.round(q.height))
        if (w === size.w && h === size.h) return
        size.w = w; size.h = h
        model?.send({ t: 'size', w, h, dpr: window.devicePixelRatio || 1 } as never)
      })
      const forget = () => {
        over = true
        ro.disconnect()
        document.removeEventListener('visibilitychange', tell); exploring.off(tell)
        if (modelRef.current === model) modelRef.current = null
        if (labelsRef.current === labels) labelsRef.current = null
        if (tellRef.current === tell) tellRef.current = null
        const i = live.findIndex((l) => l.id === id)
        if (i >= 0) live.splice(i, 1)
      }
      /** Let the model go. `keep` first takes a still picture, so the place never goes blank. */
      const release = (keep = true, then: ViewState = 'still') => {
        if (over) return
        forget()
        const gone = () => { model?.end(); canvas.remove() }
        if (!keep || !model) { model?.send({ t: 'close' } as never); gone(); return }
        // the canvas stays where it is, showing its last frame, until its picture is ready to take its place
        finish = (blob) => { if (blob && !leaving.current) { const url = URL.createObjectURL(blob); setStill((old) => { if (old) URL.revokeObjectURL(old); return url }) } setState(then); gone() }
        model.send({ t: 'release' } as never)
      }
      let finish: ((b: Blob | null) => void) | null = null
      live.push({ id, visible: () => visibleRef.current, release: () => release() })
      cleanup = () => release(!leaving.current && up)
      model = await openModel({
        scene, params: paramsRef.current, canvas, ...size, level: Math.max(1, start) as Level, floor: (askedRef.current || !PHONE ? 1 : 0) as Level, mode: 'inline', look: readLook(), reduced: !!REDUCED,
        light: PHONE || start < 3,
      }, (m) => {
        if (m.t === 'still') { finish?.(m.blob); return }
        if (over) return
        if (m.t === 'frame') { view = m.m; if (m.anchors) anchors = m.anchors; labels() }
        else if (m.t === 'up') {
          up = true
          try { performance.measure('3d:load', { start: performance.now() - m.ms.first - m.ms.build - m.ms.load, duration: m.ms.load }); performance.measure('3d:build', { start: performance.now() - m.ms.first - m.ms.build, duration: m.ms.build }); performance.measure('3d:first', { start: performance.now() - m.ms.first, duration: m.ms.first }) } catch { /* old browsers */ }
          // one breath, so the first frame is on the glass before the picture under it fades
          requestAnimationFrame(() => requestAnimationFrame(() => {
            if (over) return
            setState('live')
            setStill((old) => { if (old) URL.revokeObjectURL(old); return null })
            labels(); onReady?.()
            window.dispatchEvent(new Event('apfc-3d-live'))
          }))
        } else if (m.t === 'call') (paramsRef.current as Record<string, (...a: unknown[]) => void>)[m.name]?.(...m.args)
        else if (m.t === 'level') { settle(m.level); if (m.level === 0) release(true, 'resting') }
        // A phone can take the graphics chip back (little memory, a background app). Then the model rests
        // and the device starts one level lower next time, instead of showing a black box.
        else if (m.t === 'lost') { settle(Math.max(PHONE ? 0 : 1, m.level) as Level); release(false); setState('resting') }
        // a model that cannot be built must say why in the console, then fall back to the flat version
        else if (m.t === 'failed') { console.error('[3D] could not show the model:', m.why); forget(); model?.end(); canvas.remove(); setState((s) => (s === 'still' ? s : 'flat')) }
      })
      if (over) { model.send({ t: 'close' } as never); model.end(); return }
      sentRef.current = JSON.stringify(plain(paramsRef.current))
      modelRef.current = model; labelsRef.current = labels; tellRef.current = tell
      ro.observe(box)
      document.addEventListener('visibilitychange', tell); exploring.on(tell)
      tell()
    }
    run().catch((err) => { console.error('[3D] model failed:', err); setState('flat') })
    return () => { cancelled = true; cleanup?.() }
  }, [near, tick, wake, scene]) // eslint-disable-line react-hooks/exhaustive-deps

  const onPointer = (e: React.PointerEvent, kind: 'pick' | 'hover') => {
    const box = wrap.current
    if (!modelRef.current || !box) return
    const r = box.getBoundingClientRect()
    modelRef.current.send({ t: kind, x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 } as never)
  }

  // The flat drawing is only for a reader who cannot get the 3D model. Shown while the model loads,
  // it read as an old picture swapped for a new one a moment later, so a quiet placeholder holds the place instead.
  const resting = state === 'resting'
  const showFlat = !posterOk && (state === 'flat' || (resting && !still))
  const showWait = !showFlat && !resting && state !== 'live' && !still && !posterOk
  const canExplore = explorable && state !== 'flat'
  return (
    <>
    <div ref={wrap} className={cn('relative isolate overflow-hidden', canExplore && !interactive && 'cursor-zoom-in', className)} style={{ ...(aspect ? { aspectRatio: String(aspect) } : {}), ...style }}
      role="img" aria-label={label}
      onClick={canExplore && !interactive ? () => setOpen(true) : undefined}
      onPointerUp={interactive ? (e) => onPointer(e, 'pick') : undefined}
      onPointerMove={interactive ? (e) => onPointer(e, 'hover') : undefined}>
      {showFlat ? <div className="absolute inset-0">{fallback}</div> : null}
      {showWait ? (
        <div aria-hidden className="absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-2 text-[12.5px] text-muted-foreground">
            <span className="size-8 animate-spin rounded-full border-2 border-foreground/15 border-t-foreground/50 motion-reduce:animate-none" />
            <span>{tr('Loading the 3D model', '3D నమూనా వస్తోంది')}</span>
          </div>
        </div>
      ) : null}
      {/* It stays whole under the live place until that has fully appeared: two half clear pictures would let the grey through. */}
      {poster ? (
        <Poster base={poster} eager onStatus={(s) => setCame({ base: poster, s })}
          className={cn('pointer-events-none absolute inset-0 size-full select-none object-cover transition-opacity duration-500', state === 'live' ? 'opacity-0 delay-500 duration-0' : posterOk ? 'opacity-100' : 'opacity-0')} />
      ) : null}
      {still && state !== 'live' ? <img src={still} alt="" className="absolute inset-0 size-full object-cover" /> : null}
      <div ref={host} className={cn('absolute inset-0 transition-opacity duration-500', state === 'live' ? 'opacity-100' : 'opacity-0')} />
      <div ref={overlay} className={cn('pointer-events-none absolute inset-0 transition-opacity duration-500', state === 'live' ? 'opacity-100' : 'opacity-0')}>
        {children}
      </div>
      {resting ? (
        <button type="button" onClick={(e) => { e.stopPropagation(); askedRef.current = true; setState('idle'); setWake((n) => n + 1) }}
          className="absolute left-2.5 top-2.5 z-[2] inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background/90 px-3 py-1.5 text-[12.5px] font-semibold shadow-sm backdrop-blur hover:bg-accent">
          <Rotate3d className="size-4" aria-hidden />{tr('Tap to see in 3D', '3Dలో చూడటానికి నొక్కండి')}
        </button>
      ) : null}
      {canExplore ? (
        <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true) }}
          className="absolute bottom-2.5 right-2.5 z-[2] inline-flex items-center gap-1.5 rounded-full border border-border bg-background/90 px-3 py-1.5 text-[12.5px] font-semibold shadow-sm backdrop-blur hover:bg-accent">
          <Rotate3d className="size-4" aria-hidden />{tr('Explore in 3D', '3Dలో చూడండి')}
        </button>
      ) : null}
    </div>
    {/* Outside the box on purpose. React hands a portal's clicks up the tree it was rendered in, so inside
        the box the close button's click reached the box's own "open" and the viewer opened again at once. */}
    {open ? (
      <React.Suspense fallback={null}>
        <Explore3D scene={scene} params={params} label={label} poster={poster} onClose={() => setOpen(false)}>{children}</Explore3D>
      </React.Suspense>
    ) : null}
    </>
  )
}

/** A label that follows a point in the model. Its own corner sits on the point; `place` picks which corner.
 *  Labels make room for each other: `priority` goes first, `fixed` never moves (ruler ticks). A `spare` label
 *  is left out where the picture is small, so a phone sees the model and not only its labels. */
export function Pin({ id, place = 'top', children, className, priority, fixed, spare }: { id: string; place?: Place; children: React.ReactNode; className?: string; priority?: number; fixed?: boolean; spare?: boolean }) {
  const shift = { top: 'translate(-50%, calc(-100% - 6px))', bottom: 'translate(-50%, 6px)', left: 'translate(calc(-100% - 8px), -50%)', right: 'translate(8px, -50%)', center: 'translate(-50%, -50%)' }[place]
  return (
    <div data-anchor={id} data-place={place} data-priority={priority} data-fixed={fixed ? '' : undefined} data-spare={spare ? '' : undefined} className="absolute left-0 top-0 will-change-transform" style={{ visibility: 'hidden' }}>
      <div className={cn('whitespace-nowrap', className)} style={{ transform: shift }}>{children}</div>
      <span data-leader="" aria-hidden className="absolute left-0 top-0 h-px origin-left bg-foreground/40" style={{ display: 'none' }} />
    </div>
  )
}
