import * as React from 'react'
import { createPortal } from 'react-dom'
import { ArrowUpFromLine, Footprints, Navigation, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useLang } from '@/lib/i18n'
import { canUseWebGL, PHONE, settle, startLevel, type Level } from './governor'
import { createLabelPlacer } from './labels'
import { exploring } from './explore-state'
import { createHand, type Hand } from './hand'
import { openModel, readLook, type Model } from './engine'
import type { Anchor } from './messages'
import { shownFile } from './Poster'
import type { SceneName } from './scenes'

// A model, full screen, for the reader to turn and zoom. It opens from a model's card, so the page
// itself never catches a finger meant for scrolling or swiping. One finger turns the model, two
// fingers zoom and move it; on a computer, drag to turn and scroll to zoom. The model is drawn at up
// to three times the screen's pixels, so zooming in stays sharp. The reader cannot lose the model:
// the view stops above the ground line, inside a sensible distance, and Reset brings it back.
// On real ground the reader can go all the way down: tapping a label, or zooming in far enough, puts them there on foot.
// The hand is followed in the page (hand.ts); the drawing happens in its own thread (host.ts).
// Nothing laid over the model blurs what lies behind it: the browser would have to blur it again for every frame, and on a
// small chip that costs as much as the model.

const REDUCED = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches


export default function Explore3D({ scene, params, label, poster, children, onClose }: {
  scene: SceneName
  params: object
  label: string
  poster?: string
  children?: React.ReactNode
  onClose: () => void
}) {
  const { tr } = useLang()
  const box = React.useRef<HTMLDivElement>(null)
  const host = React.useRef<HTMLDivElement>(null)
  const overlay = React.useRef<HTMLDivElement>(null)
  const closeBtn = React.useRef<HTMLButtonElement>(null)
  const api = React.useRef<Hand | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [ready, setReady] = React.useState(false)
  // the same place as its card showed it a moment ago: the screen is never empty while the live one opens
  const [still] = React.useState(() => (poster ? shownFile(poster) : undefined))
  const real = scene.startsWith('place:')
  // on foot, or in the air; and the labels a reader can walk up to
  const [foot, setFoot] = React.useState(false)
  const [spots, setSpots] = React.useState<{ id: string; words: string }[]>([])
  const anchorsRef = React.useRef<Anchor[] | null>(null)
  const needle = React.useRef<SVGSVGElement>(null)
  const go = (id: string) => { const a = anchorsRef.current?.find((x) => x.id === id); if (a) api.current?.stand(a.look ?? [a.x, a.y, a.z], a.off, a.face, a.from) }

  // Hold the page still behind the model, and give focus to Close so the keyboard works at once.
  React.useEffect(() => {
    exploring.n++
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === '+' || e.key === '=') api.current?.zoom(0.85)
      else if (e.key === '-') api.current?.zoom(1.18)
      else if (e.key === 'ArrowLeft') api.current?.turn(-0.12, 0)
      else if (e.key === 'ArrowRight') api.current?.turn(0.12, 0)
      else if (e.key === 'ArrowUp') api.current?.turn(0, -0.08)
      else if (e.key === 'ArrowDown') api.current?.turn(0, 0.08)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => { exploring.n--; document.body.style.overflow = prev; window.removeEventListener('keydown', onKey) }
  }, [onClose])

  React.useEffect(() => {
    let over = false, model: Model | null = null, anchors: Anchor[] | null = null, view: number[] | null = null
    const el = box.current, place = host.current
    if (!el || !place) return
    if (!canUseWebGL()) { setFailed(true); return }
    const canvas = document.createElement('canvas')
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none'
    place.appendChild(canvas)
    const at = () => { const r = el.getBoundingClientRect(); return { w: Math.max(1, Math.round(r.width)), h: Math.max(1, Math.round(r.height)) } }
    const placer = createLabelPlacer(el, () => overlay.current, !!REDUCED)
    const ro = new ResizeObserver(() => { model?.send({ t: 'size', ...at(), dpr: window.devicePixelRatio || 1 } as never) })
    const seen = () => model?.send({ t: 'run', on: !document.hidden } as never)
    openModel({
      // The reader asked for this view, so it never drops to a still picture; it only gets lighter.
      scene, params, canvas, ...at(), level: Math.max(1, startLevel()) as Level, floor: 1, mode: 'explore', look: readLook(), reduced: !!REDUCED,
      // a phone asks for the same small files its card already has, so the full screen opens at once; the full pictures
      // take their place while it is open (scenes/place.ts)
      light: PHONE || startLevel() < 3,
    }, (m) => {
      if (over) return
      if (m.t === 'frame') { view = m.m; if (m.anchors) anchorsRef.current = anchors = m.anchors; if (view) placer(anchors, view, api.current?.standing() ? api.current.sees : undefined) }
      else if (m.t === 'up') {
        // A real place holds detail down to a single house, so the reader may go much closer to it than to a drawn model.
        api.current = createHand(canvas, { pose: m.pose, fov: m.fov, bounds: m.bounds, floor: m.floor, nearest: real ? 0.035 : 0.2, furthest: real ? 1.6 : 1.8, metre: m.metre, calm: !!REDUCED, onStand: setFoot, names: overlay.current, move: (p, fov) => { model?.send({ t: 'pose', p, fov } as never); if (needle.current) needle.current.style.transform = `rotate(${(Math.atan2(p[0] - p[3], p[2] - p[5]) * 180) / Math.PI - 45}deg)` } })
        setSpots([...(overlay.current?.querySelectorAll<HTMLElement>('[data-anchor]') ?? [])].map((x) => ({ id: x.dataset.anchor!, words: x.textContent?.trim() ?? '' })).filter((x) => x.words))
        requestAnimationFrame(() => requestAnimationFrame(() => { if (!over) setReady(true) }))
      } else if (m.t === 'call') (params as Record<string, (...a: unknown[]) => void>)[m.name]?.(...m.args)
      else if (m.t === 'level') settle(m.level)
      else if (m.t === 'failed' || m.t === 'lost') { if (m.t === 'failed') console.error('[3D] could not open the model full screen:', m.why); setFailed(true) }
    }).then((got) => {
      model = got
      if (over) { got.send({ t: 'close' } as never); got.end(); return }
      ro.observe(el); document.addEventListener('visibilitychange', seen)
    }).catch((err) => { console.error('[3D] full screen failed:', err); setFailed(true) })
    return () => { over = true; ro.disconnect(); document.removeEventListener('visibilitychange', seen); api.current?.end(); api.current = null; model?.send({ t: 'close' } as never); model?.end(); canvas.remove() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const btn = 'grid size-11 place-items-center rounded-full border border-border bg-background/95 shadow-sm hover:bg-accent'
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={label} className={`fixed inset-0 z-[100] select-none ${real ? 'bg-[linear-gradient(#6f97cb,#d3dfe9_46%,#a89b86_54%,#7b6f5d)]' : 'bg-[radial-gradient(120%_80%_at_50%_30%,var(--color-card),var(--color-muted))]'}`}>
      <div ref={box} className="absolute inset-0">
        {still ? <img src={still} alt="" aria-hidden draggable={false} decoding="sync" className={`pointer-events-none absolute inset-0 size-full select-none object-cover ${ready ? 'opacity-0 transition-opacity delay-500 duration-0' : ''}`} /> : null}
        <div ref={host} className={`absolute inset-0 transition-opacity duration-500 ${ready ? 'opacity-100' : 'opacity-0'}`} />
        <div ref={overlay} onClick={(e) => { const id = (e.target as HTMLElement).closest<HTMLElement>('[data-anchor]')?.dataset.anchor; if (real && id) go(id) }}
          className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${ready ? 'opacity-100' : 'opacity-0'} ${real ? '[&_[data-anchor]>div]:pointer-events-auto [&_[data-anchor]>div]:cursor-pointer [&_[data-anchor]>div]:touch-none' : ''}`}>{children}</div>
      </div>
      {/* top: what this is, and the way out */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3" style={{ paddingTop: 'max(12px, env(safe-area-inset-top, 0px))', paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))', paddingRight: 'max(12px, env(safe-area-inset-right, 0px))' }}>
        <div className="pointer-events-auto max-w-[70%] rounded-xl bg-background/92 px-3 py-2 text-[13.5px] font-semibold leading-snug shadow-sm">{label}</div>
        <button ref={closeBtn} type="button" onClick={onClose} aria-label={tr('Close', 'మూసివేయండి')} className={`pointer-events-auto ${btn}`}><X className="size-5" /></button>
      </div>
      {/* bottom: how to move it, and buttons for those who prefer to tap */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-3" style={{ paddingBottom: 'max(14px, env(safe-area-inset-bottom, 0px))', paddingLeft: 'max(12px, env(safe-area-inset-left, 0px))', paddingRight: 'max(12px, env(safe-area-inset-right, 0px))' }}>
        <div className="pointer-events-auto rounded-xl bg-background/92 px-3 py-2 text-[12.5px] text-muted-foreground shadow-sm">
          {failed ? tr('This phone could not open the model. Close to go back.', 'ఈ ఫోన్‌లో మోడల్ తెరవలేకపోయాం. వెనక్కి వెళ్లడానికి మూసివేయండి.')
            : !ready ? tr('One moment, it is opening.', 'ఒక్క క్షణం, తెరుచుకుంటోంది.')
            : foot ? tr('You are standing there. Drag to look round, scroll or pinch to walk.', 'మీరు ఇప్పుడు అక్కడే నిలబడి ఉన్నారు. చుట్టూ చూడటానికి లాగండి, నడవడానికి రెండు వేళ్లతో పెంచండి.')
            : tr('Drag to turn. Pinch, scroll or tap twice to go closer.', 'తిప్పడానికి లాగండి. దగ్గరగా వెళ్లడానికి రెండు వేళ్లతో పెంచండి, లేదా రెండుసార్లు తట్టండి.')}
        </div>
        {real && spots.length && !failed ? (
          <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-full bg-background/92 p-1 shadow-sm [scrollbar-width:none] max-sm:order-first max-sm:w-full sm:flex-wrap sm:rounded-3xl [&::-webkit-scrollbar]:hidden" role="group" aria-label={tr('Go and stand there', 'అక్కడికి వెళ్లి నిలబడండి')}>
            <Footprints className="ml-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
            {spots.map((x) => <button key={x.id} type="button" onClick={() => go(x.id)} className="shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12.5px] font-semibold hover:bg-accent">{x.words}</button>)}
          </div>
        ) : null}
        <div className="pointer-events-auto flex gap-2">
          {real ? <span className={`${btn} pointer-events-none max-sm:hidden`} aria-hidden title="N"><Navigation ref={needle} className="size-5" style={{ transform: 'rotate(-45deg)' }} /></span> : null}
          <button type="button" onClick={() => api.current?.zoom(foot ? 1.5 : 1.18)} aria-label={foot ? tr('Rise into the air', 'పైకి వెళ్లండి') : tr('Zoom out', 'దూరంగా')} className={btn}>{foot ? <ArrowUpFromLine className="size-5" /> : <ZoomOut className="size-5" />}</button>
          <button type="button" onClick={() => api.current?.zoom(0.85)} aria-label={foot ? tr('Walk forward', 'ముందుకు నడవండి') : tr('Zoom in', 'దగ్గరగా')} className={btn}><ZoomIn className="size-5" /></button>
          <button type="button" onClick={() => api.current?.reset()} aria-label={tr('Reset the view', 'మొదటి దృశ్యం')} className={btn}><RotateCcw className="size-5" /></button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
