import * as React from 'react'
import { Rotate3d } from 'lucide-react'
import { lazyRetry } from '@/components/safe'
import { useLang } from '@/lib/i18n'
import { View3D, Pin } from '@/three/View3D'
import { createLabelPlacer } from '@/three/labels'
import { Poster } from '@/three/Poster'
import { placePins, placePoster, WIDE_FROM, SHAPE } from '@/three/posters'
import { FILES } from '@/three/scenes/places/files'
import { PLACE_NAMES, PLACE_PINS, placeNote } from '@/lib/place-words'

// One real place, as the newest satellite picture and the land survey show it. The same picture serves a work's card on
// Home, its own page and the report from space, so all three always show the same day.
//
// THE PAGE SHOWS A FINISHED PICTURE; THE 3D OPENS WHEN A READER ASKS FOR IT.
// The model used to start by itself in every card. It turned a little for six seconds and came to rest on exactly the view
// of its own baked picture. For that the reader's graphics chip worked at its limit, and on a first visit it was blocked for
// fifteen seconds making programs, measured on 23 December 2026 on an Intel UHD 630, the chip of an ordinary office
// laptop. The page, and every other program on that computer, draws with the same chip. Now a page asks nothing of it.
// scripts/check_3d_live.py fails if a page ever starts the 3D by itself again.

const Explore3D = React.lazy(lazyRetry(() => import('@/three/Explore3D')))
/** The one build in which the models do run in their cards: scripts/make_posters.py draws the pictures from it. */
const DRAWING = import.meta.env.MODE === 'posters'

/** What the models are made from, and the terms of each source. Some of them ask for this wherever their data is shown. */
const LICENCES = `/3d/licences.txt`
export const pinCls = 'rounded-full bg-background/92 px-2.5 py-1 text-[12px] font-semibold shadow-sm ring-1 ring-border'

/** Is there a model of this place? */
export const hasPlace = (slug: string | undefined): slug is string => !!slug && !!FILES[slug] && !!PLACE_PINS[slug]

/** Fetch what the full screen needs, the moment a pointer reaches for it: it then opens that much sooner. A finger on the glass
 *  says nothing yet: most of them only scroll past, and must not cost their reader the download. A tap opens it anyway. */
const primed = new Set<string>()
function reachFor(slug: string, e?: React.PointerEvent) {
  if (primed.has(slug) || e?.pointerType === 'touch') return
  primed.add(slug)
  void import('@/three/Explore3D').catch(() => {})
  void import('@/three/engine').then((m) => m.prime(`place:${slug}`)).catch(() => primed.delete(slug))
}

/** The picture with its names, and the way into the 3D. `picture` false: the card already shows the picture itself. */
export function PlaceModel({ slug, compact, picture = true }: { slug: string; compact?: boolean; picture?: boolean }) {
  const { tr, lang } = useLang()
  const te = lang === 'te', name = PLACE_NAMES[slug]
  const label = te ? `${name.te}: నిజమైన చోటు, తాజా ఉపగ్రహ చిత్రం నుంచి` : `${name.en}: the real place, from the newest satellite picture`
  const pins = PLACE_PINS[slug].map(([id, words], i) => <Pin key={id} id={id} priority={3 - i} spare={i > 2}><span className={pinCls} lang={te ? 'te' : undefined}>{te ? words.te : words.en}</span></Pin>)
  const box = React.useRef<HTMLDivElement>(null), names = React.useRef<HTMLDivElement>(null)
  const [open, setOpen] = React.useState(false)
  const [ok, setOk] = React.useState(!picture)
  // The names stand where the picture was drawn with them. The picture fills its box and is cut at two sides; the names move with it.
  React.useLayoutEffect(() => {
    const el = box.current
    if (!el || DRAWING) return
    const place = createLabelPlacer(el, () => names.current, true)
    const put = () => {
      const w = el.clientWidth, h = el.clientHeight
      if (!w || !h) return
      const wide = w / h >= WIDE_FROM, k = w / h / SHAPE[wide ? 'w' : 'n'], across = k < 1 ? 1 / k : 1, up = k > 1 ? k : 1
      // a name is written only where the thing it names can be seen: the others wait in the 3D, where a reader can go to them
      place(placePins(slug, wide).map(([id, x, y]) => ({ id, x, y, z: 0 })), [across, 0, 0, 0, 0, up, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], (p) => Math.abs(p.x * across) < 0.985 && Math.abs(p.y * up) < 0.985)
    }
    put()
    const ro = new ResizeObserver(put)
    ro.observe(el)
    // a name is wider or narrower once its own letters have arrived
    let here = true
    void document.fonts?.ready.then(() => { if (here) put() })
    return () => { here = false; ro.disconnect() }
  }, [slug, lang, ok])
  if (DRAWING) return <View3D poster={placePoster(slug)} scene={`place:${slug}`} params={{ compact }} className="size-full" label={label}>{pins}</View3D>
  return (
    <>
      <div ref={box} data-picture={slug} className="relative isolate size-full cursor-zoom-in overflow-hidden" onClick={() => setOpen(true)} onPointerDown={(e) => reachFor(slug, e)}>
        <div role="img" aria-label={label} className="absolute inset-0">
          {ok ? null : <div className="grid size-full place-items-center text-[13px] text-muted-foreground">{te ? name.te : name.en}</div>}
          {picture ? <Poster base={placePoster(slug)!} eager onStatus={(s) => setOk(s === 'ok')} className={`absolute inset-0 size-full select-none object-cover ${ok ? '' : 'opacity-0'}`} /> : null}
          {/* these names stand still, so none of them needs a layer of its own on the graphics chip */}
          <div ref={names} className={`pointer-events-none absolute inset-0 [&_[data-anchor]]:will-change-auto ${ok ? '' : 'opacity-0'}`}>{pins}</div>
        </div>
        <button type="button" onPointerEnter={(e) => reachFor(slug, e)} onFocus={() => reachFor(slug)} onClick={(e) => { e.stopPropagation(); setOpen(true) }}
          className="absolute bottom-2.5 right-2.5 z-[2] inline-flex items-center gap-1.5 rounded-full border border-border bg-background/95 px-3 py-1.5 text-[12.5px] font-semibold shadow-sm hover:bg-accent">
          <Rotate3d className="size-4" aria-hidden />{tr('Explore in 3D', '3Dలో చూడండి')}
        </button>
      </div>
      {/* outside the box on purpose: React hands a portal's clicks up the tree it was rendered in, and the close button's would open it again */}
      {open ? (
        <React.Suspense fallback={null}>
          <Explore3D scene={`place:${slug}`} params={{ compact }} label={label} poster={placePoster(slug)} onClose={() => setOpen(false)}>{pins}</Explore3D>
        </React.Suspense>
      ) : null}
    </>
  )
}

/** The model on a work's own page, with the account of how it was made under it. */
export function PlaceBlock({ slug, className, children }: { slug: string; className?: string; children?: React.ReactNode }) {
  const { tr } = useLang()
  const note = placeNote(slug, true)
  return (
    <div id="in-3d" className={`scroll-mt-20 overflow-hidden rounded-2xl border border-border bg-muted ${className ?? ''}`} data-place={slug}>
      <div className="relative h-[320px] sm:h-[460px]"><PlaceModel slug={slug} /></div>
      <div className="border-t border-border bg-card px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">{tr(note.en, note.te)} <a href={LICENCES} className="whitespace-nowrap underline underline-offset-2 hover:text-foreground">{tr('Sources and licences', 'మూలాలు, లైసెన్సులు')}</a>{children}</div>
    </div>
  )
}
