import * as React from 'react'
import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLang } from '@/lib/i18n'
import { href } from '@/lib/route'
import { bigWorks, type BigWork } from '@/lib/bigworks'
import { clean, crore, croreTe, dateLong, dateTe, num } from '@/lib/format'
import { PaperChip, StatusWord, Te } from '@/components/kit'
import { Carousel, CarouselContent, CarouselItem, type CarouselApi } from '@/components/ui/carousel'
import { Poster } from '@/three/Poster'
import { placePoster } from '@/three/posters'
import { pageQuiet } from '@/three/governor'
import { SPACE_OF } from '@/lib/space-sites'
import { placeNote } from '@/lib/place-words'
import { hasPlace, PlaceModel } from '@/components/PlaceModel'

// The first screen's big works: one model at a time, chips to jump, swipe on phones.
// Only the work on screen runs its model; the others wait until they are swiped in.

/** The real place a work's model shows, on its newest satellite picture, when we know where the work stands. */
const placeOf = (w: BigWork) => (hasPlace(SPACE_OF[w.id]) ? SPACE_OF[w.id] : null)
/** A work's still picture: the place itself. */
export const stillOf = (w: BigWork) => { const place = placeOf(w); return place ? placePoster(place) : undefined }

/** Which day the picture under the model is from, and which part of it is drawn. */
const noteOf = (w: BigWork) => { const place = placeOf(w); return place ? placeNote(place, false) : null }

/** A work's baked picture (or its name until the picture arrives). It never leaves its card: the live place comes and goes
 *  on top of it, so a reader who moves on from a work, or swipes to one, never sees an empty box. */
function WorkStill({ w, near, here }: { w: BigWork; near: boolean; here: boolean }) {
  const { lang } = useLang()
  const poster = stillOf(w), known = !!placeOf(w)
  const [ok, setOk] = React.useState(false)
  // The other works' pictures wait for the first model: they must not delay the page's own load or
  // compete with the first model for a slow connection and processor. A reader on data
  // saver gets pictures only for the work in front of them.
  const [quiet, setQuiet] = React.useState(false)
  React.useEffect(() => {
    const saver = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    if (saver) return
    // after the work in front is live (measured: decoding pictures while it builds delays it on a slow
    // phone), or a few seconds after the page is quiet when it cannot go live
    let t = 0
    const go = () => setQuiet(true)
    window.addEventListener('apfc-3d-live', go, { once: true })
    pageQuiet().then(() => { t = window.setTimeout(go, 6000) })
    return () => { window.removeEventListener('apfc-3d-live', go); clearTimeout(t) }
  }, [])
  if (!known) return <NoPlace w={w} />
  return (
    <div className="relative size-full">
      {ok || here ? null : <div className="grid size-full place-items-center text-[13px] text-muted-foreground">{lang === 'te' ? w.te : w.name}</div>}
      {poster && (quiet || here || ok) ? <Poster base={poster} eager={near} onStatus={(s) => setOk(s === 'ok')} className={cn('absolute inset-0 size-full select-none object-cover', ok ? 'opacity-100' : 'opacity-0')} /> : null}
    </div>
  )
}

/** A work whose place no paper we have read gives. It gets no picture, rather than a drawn one that could pass for real. */
function NoPlace({ w }: { w: BigWork }) {
  const { tr, lang } = useLang()
  const L = lang === 'te' ? 'te' : undefined, on = Math.round(w.pct ?? 0)
  return (
    <div data-no-place className="flex size-full flex-col justify-center gap-5 px-6 md:px-8">
      <div className="flex h-24 items-stretch gap-[2px]" aria-hidden>
        {Array.from({ length: 100 }, (_, i) => <span key={i} className={cn('min-w-0 flex-1 rounded-[1px]', i < on ? 'bg-foreground' : 'bg-foreground/12')} />)}
      </div>
      <p className="max-w-[46ch] text-[14.5px] leading-relaxed text-foreground/85" lang={L}>
        {tr('No picture. None of the papers we have read says where on the map this work stands, so we do not guess it.', 'చిత్రం లేదు. ఈ పని పటంలో ఎక్కడ ఉందో మేము చదివిన ఏ పత్రమూ చెప్పలేదు; కాబట్టి ఊహించి చూపడం లేదు.')}
      </p>
    </div>
  )
}

export function BigWorkModel({ w, compact }: { w: BigWork; compact?: boolean }) {
  const place = placeOf(w)
  return place ? <PlaceModel slug={place} compact={compact} /> : <NoPlace w={w} />
}

// Due dates in these papers are a month, not a day: print them as the paper does. The date has no time in it, so it is
// read and printed in one time zone; printed in the reader's own, 1 June 2027 was "May 2027" everywhere in America.
const monthYear = (d: string) => new Date(d + (d.length === 7 ? '-01' : '')).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function Reading({ w }: { w: BigWork }) {
  const { tr, lang } = useLang()
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusWord status={w.status} size="md" />
        {w.place ? <span className="text-[13px] text-muted-foreground">{w.place}</span> : null}
      </div>
      <a href={href('project-' + w.id)} className="mt-1 block font-heading text-[24px] font-semibold leading-tight tracking-tight hover:underline md:text-[28px]">
        {lang === 'te' ? <Te>{w.te}</Te> : w.name}
      </a>
      <div lang={lang === 'te' ? 'en' : 'te'} className="text-[14px] text-muted-foreground">{lang === 'te' ? w.name : w.te}</div>
      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
        {w.pct != null ? (
          <div>
            <div className="font-heading text-[44px] font-semibold leading-none tracking-tight tnum md:text-[52px]">{num(w.pct)}%</div>
            <div className="mt-1 text-[13.5px] text-muted-foreground">{tr('of the work done, as the paper prints it', 'పని పూర్తయింది, పత్రం ప్రకారం')}</div>
          </div>
        ) : w.status === 'completed' ? (
          <div>
            <div className="font-heading text-[30px] font-semibold leading-tight">{tr('Finished and open', 'పూర్తయి ప్రారంభమైంది')}</div>
            <div className="mt-1 text-[13.5px] text-muted-foreground">{tr('No paper prints a share; the work is in use', 'పనిలో ఉంది')}</div>
          </div>
        ) : (
          <div className="max-w-md">
            <div className="text-[15px] font-semibold">{tr('No share of work printed yet', 'పని శాతం ఇంకా ప్రచురించలేదు')}</div>
            {w.step ? <div className="mt-1 line-clamp-3 text-[14px] leading-snug text-foreground/85">{clean(w.step)}</div> : null}
          </div>
        )}
        {w.cost != null ? (
          <div>
            <div className="font-heading text-[22px] font-semibold leading-none tnum">{lang === 'te' ? croreTe(w.cost) : crore(w.cost)}</div>
            <div className="mt-1 text-[13px] text-muted-foreground">{tr('cost as printed', 'ముద్రించిన వ్యయం')}</div>
          </div>
        ) : null}
        {w.due && w.status !== 'completed' ? (
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-foreground/45 px-2.5 py-0.5 text-[13px] font-semibold">{lang === 'te' ? `గడువు ${dateTe(w.due.slice(0, 7))}` : `Due ${monthYear(w.due)}`}</div>
            <div className="mt-1 text-[12.5px] text-muted-foreground">{tr('a plan, not an event', 'ప్రణాళిక మాత్రమే')}</div>
          </div>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {w.paper ? <PaperChip label={`${clean(w.paper)}${w.date && !/\b(19|20)\d\d\b/.test(w.paper) ? `, ${dateLong(w.date)}` : ''}`} url={w.url ?? undefined} /> : null}
        <a href={href('project-' + w.id)} className="inline-flex items-center gap-1 text-[14px] font-medium underline-offset-4 hover:underline">{tr('The full story', 'పూర్తి కథ')}<ArrowRight className="size-4" /></a>
      </div>
    </div>
  )
}

export function BigWorks({ className }: { className?: string }) {
  const { tr, lang } = useLang()
  const [api, setApi] = React.useState<CarouselApi>()
  const [active, setActive] = React.useState(0)
  const chipsRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!api) return
    const on = () => setActive(api.selectedScrollSnap())
    api.on('select', on); on()
    return () => { api.off('select', on) }
  }, [api])
  // Keep the chosen chip in view. Only the strip moves: scrollIntoView also pulled the whole page down to the strip,
  // so on a small phone Home opened 150 pixels down with its own headline under the bar.
  React.useEffect(() => {
    const strip = chipsRef.current, el = strip?.querySelector<HTMLElement>(`[data-i="${active}"]`)
    if (!strip || !el) return
    const at = strip.getBoundingClientRect(), chip = el.getBoundingClientRect()
    strip.scrollTo({ left: strip.scrollLeft + chip.left - at.left - (at.width - chip.width) / 2, behavior: 'smooth' })
  }, [active])
  return (
    <div className={cn('min-w-0', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <div className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{tr('Big works, latest reading', 'పెద్ద పనులు, తాజా సమాచారం')}</div>
        <div className="text-[12.5px] text-muted-foreground tnum">{active + 1} / {bigWorks.length}</div>
      </div>
      <div ref={chipsRef} className="-mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label={tr('Choose a big work', 'పనిని ఎంచుకోండి')}>
        {bigWorks.map((w, i) => (
          <button key={w.id} data-i={i} type="button" role="tab" aria-selected={i === active} onClick={() => api?.scrollTo(i)}
            className={cn('shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors',
              i === active ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground/80 hover:border-foreground/40')}>
            {lang === 'te' ? <span lang="te">{w.te}</span> : w.name}
          </button>
        ))}
      </div>
      <Carousel setApi={setApi} opts={{ align: 'start', loop: false }} className="mt-1">
        <CarouselContent>
          {bigWorks.map((w, i) => (
            <CarouselItem key={w.id}>
              <article data-work={w.id} data-pct={w.pct ?? 'none'} className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_24px_48px_-28px_rgba(0,0,0,.35)]" aria-roledescription="slide" aria-label={lang === 'te' ? `${bigWorks.length}లో ${i + 1}: ${w.te}` : `${i + 1} of ${bigWorks.length}: ${w.name}`}>
                <div className="relative h-[260px] bg-[radial-gradient(120%_90%_at_50%_0%,var(--color-muted),transparent_70%)] sm:h-[320px] lg:h-[340px]">
                  <WorkStill w={w} near={Math.abs(i - active) <= 1} here={i === active} />
                  {i === active && placeOf(w) ? <div className="absolute inset-0"><BigWorkModel w={w} /></div> : null}
                  {/* on its own plate: the model fills the frame, and grey words on a satellite picture cannot be read */}
                  {noteOf(w) ? <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-[9.5rem] flex"><span className="rounded-md bg-background/92 px-2 py-1 text-[11px] leading-snug text-foreground/80 ring-1 ring-border" lang={lang === 'te' ? 'te' : undefined}>{tr(noteOf(w)!.en, noteOf(w)!.te)}</span></div> : null}
                </div>
                <div className="p-5 md:p-6"><Reading w={w} /></div>
              </article>
            </CarouselItem>
          ))}
        </CarouselContent>
      </Carousel>
      <div className="mt-3 flex items-center justify-center gap-1.5" aria-hidden>
        {bigWorks.map((w, i) => <span key={w.id} className={cn('h-1.5 rounded-full transition-all', i === active ? 'w-6 bg-foreground' : 'w-1.5 bg-foreground/25')} />)}
      </div>
    </div>
  )
}
