import * as React from 'react'
import { ChevronsLeftRight, Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLang } from '@/lib/i18n'
import { dateLong, dateTe } from '@/lib/format'
import raw from '@/data/space.json'
import notesRaw from '@/data/space_notes.json'

// One place from space, two winters side by side: slide to see what changed, or play the years.
//
// The pictures are Copernicus Sentinel-2, made by scripts/make_space_views.py by one rule for every place: the clearest
// winter day of every second year, and the newest clear day of this winter. Nothing is drawn on them. The words under
// a picture (src/data/space_notes.json) are our own reading, and the page says so. scripts/test_space.mjs checks the set.

type Bi = { en: string; te: string }
type Picture = { winter: number; date: string; file: string }
export type SpaceSite = { pictures: Picture[]; no_clear_day?: string[]; width_m: number }
/** What kind of work a place is, in the order the report shows them. */
export const SPACE_KINDS: [kind: string, name: Bi][] = [
  ['water', { en: 'Dams and lakes', te: 'ఆనకట్టలు, జలాశయాలు' }], ['capital', { en: 'The capital', te: 'రాజధాని' }], ['port', { en: 'Ports', te: 'ఓడరేవులు' }], ['airport', { en: 'Airports', te: 'విమానాశ్రయాలు' }],
  ['road', { en: 'Roads, railways and bridges', te: 'రోడ్లు, రైలు మార్గాలు, వంతెనలు' }], ['campus', { en: 'Campuses', te: 'క్యాంపస్‌లు' }], ['industry', { en: 'Factories and factory land', te: 'కర్మాగారాలు, పారిశ్రామిక నేల' }],
]
export type SpaceNote = { slug: string; project: number; kind: string; name: Bi; where: Bi; then: Bi; now: Bi; ask?: Bi }
const DATA = raw as unknown as { made: string; metres_per_dot: number; sites: Record<string, SpaceSite> }
export const SPACE_NOTES = (notesRaw as unknown as { sites: SpaceNote[] }).sites
export const spaceNote = (slug: string) => SPACE_NOTES.find((n) => n.slug === slug) ?? null
export const spaceMade = DATA.made
const src = (p: Picture) => `/space/${p.file}`
const STEP_MS = 1300

export function SpaceCompare({ slug, eager }: { slug: string; eager?: boolean }) {
  const { lang, tr } = useLang()
  const te = lang === 'te'
  const L = te ? 'te' : undefined
  const site = DATA.sites[slug], note = spaceNote(slug)
  const pics = site?.pictures ?? []
  const last = pics.length - 1
  const [then, setThen] = React.useState(0)
  const [at, setAt] = React.useState(50)
  const [playing, setPlaying] = React.useState(false)
  // Playing shows one whole picture after another, then goes back to the two side by side.
  React.useEffect(() => {
    if (!playing) return
    if (then >= last) { const t = setTimeout(() => { setPlaying(false); setThen(0); setAt(50) }, STEP_MS); return () => clearTimeout(t) }
    const t = setTimeout(() => setThen((i) => i + 1), STEP_MS)
    return () => clearTimeout(t)
  }, [playing, then, last])
  if (!site || !note || pics.length < 2) return null
  const day = (s: string) => (te ? dateTe(s) : dateLong(s))
  const a = pics[Math.min(then, last)], b = pics[last]
  const cut = playing ? 100 : at
  const alt = (p: Picture) => tr(`${note.name.en} from space on ${dateLong(p.date)}`, `${note.name.te}, అంతరిక్షం నుంచి, ${dateTe(p.date)}`)
  // A scale bar the reader can trust: one round length that fills between a tenth and a third of the picture.
  const km = [0.5, 1, 2].filter((k) => (k * 1000) / site.width_m < 0.34).pop() ?? 0.5
  const start = () => { if (playing) { setPlaying(false); setAt(50); return } setThen(0); setPlaying(true) }

  return (
    <figure className="min-w-0">
      <div className="relative aspect-[4/3] w-full select-none overflow-hidden rounded-2xl border border-border bg-secondary">
        <img src={src(b)} alt={alt(b)} width={1200} height={900} loading={eager ? 'eager' : 'lazy'} decoding="async" className="absolute inset-0 size-full object-cover" />
        {/* While the years play every picture is in the page at once, so each is ready when its turn comes. */}
        {(playing ? pics : [a]).map((p) => (
          <img key={p.file} src={src(p)} alt={p === a ? alt(p) : ''} width={1200} height={900} loading={eager ? 'eager' : 'lazy'} decoding="async"
            className={cn('absolute inset-0 size-full object-cover', p !== a && 'opacity-0')} style={{ clipPath: `inset(0 ${100 - cut}% 0 0)` }} />
        ))}
        <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-black/65 px-2 py-1 text-[13px] font-semibold text-white tnum md:text-[14px]" lang={L}>{day(a.date)}</span>
        {!playing ? <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-black/65 px-2 py-1 text-[13px] font-semibold text-white tnum md:text-[14px]" lang={L}>{day(b.date)}</span> : null}
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 border-x-2 border-b-2 border-white pb-1 text-center text-[11.5px] font-semibold leading-none text-white [text-shadow:0_1px_3px_rgb(0_0_0/.9)]" style={{ width: `${((km * 1000) / site.width_m) * 100}%` }} aria-hidden>{tr(`${km} km`, `${km} కి.మీ.`)}</span>
        {!playing ? (
          <>
            <span className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgb(0_0_0/.5)]" style={{ left: `${at}%` }} aria-hidden>
              <span className="absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white text-neutral-900 shadow-lg"><ChevronsLeftRight className="size-5" /></span>
            </span>
            <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))}
              aria-label={tr(`Slide between ${dateLong(a.date)} and ${dateLong(b.date)}`, `${dateTe(a.date)}, ${dateTe(b.date)} మధ్య జరపండి`)}
              className="absolute inset-0 size-full cursor-ew-resize touch-pan-y opacity-0" />
          </>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label={tr('Pick the earlier picture', 'పాత చిత్రం ఎంచుకోండి')}>
        <button type="button" onClick={start} className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-4 text-[14.5px] font-medium text-background" lang={L}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}{playing ? tr('Stop', 'ఆపండి') : tr('Play the years', 'ఏళ్లు చూపించు')}
        </button>
        {pics.slice(0, -1).map((p, i) => (
          <button key={p.file} type="button" aria-pressed={!playing && then === i} onClick={() => { setPlaying(false); setThen(i); setAt(50) }}
            className={cn('h-11 rounded-full border px-3.5 text-[14.5px] tnum', !playing && then === i ? 'border-foreground bg-secondary font-semibold' : 'border-border hover:border-foreground/40')}>{p.date.slice(0, 4)}</button>
        ))}
      </div>
    </figure>
  )
}

/** The words for a place: what it was, what it is now, and what the picture cannot say. */
export function SpaceWords({ slug, className }: { slug: string; className?: string }) {
  const { lang, tr } = useLang()
  const te = lang === 'te'
  const L = te ? 'te' : undefined
  const n = spaceNote(slug), site = DATA.sites[slug]
  if (!n || !site) return null
  const pick = (b: Bi) => (te ? b.te : b.en)
  const p = site.pictures
  return (
    <div className={cn('text-[15.5px] leading-relaxed', className)} lang={L}>
      <p><b className="font-semibold">{te ? dateTe(p[0].date) : dateLong(p[0].date)}:</b> {pick(n.then)}</p>
      <p className="mt-2"><b className="font-semibold">{te ? dateTe(p[p.length - 1].date) : dateLong(p[p.length - 1].date)}:</b> {pick(n.now)}</p>
      {n.ask ? <p className="mt-2 text-muted-foreground">{pick(n.ask)}</p> : null}
      {site.no_clear_day?.length ? <p className="mt-2 text-[13.5px] text-muted-foreground">{tr(`No cloudless day was found in the winter of ${site.no_clear_day.join(', ')}.`, `${site.no_clear_day.join(', ')} చలికాలంలో మబ్బు లేని రోజు దొరకలేదు.`)}</p> : null}
    </div>
  )
}

/** Where the pictures come from. Copernicus asks for this line wherever its pictures are shown. */
export function SpaceCredit({ className }: { className?: string }) {
  const { lang, tr } = useLang()
  return (
    <p className={cn('text-[13px] leading-relaxed text-muted-foreground', className)} lang={lang === 'te' ? 'te' : undefined}>
      {tr('Contains modified Copernicus Sentinel data, 2017 to 2026. One dot is ten metres on the ground, so a lorry does not show and a runway does. Nothing is drawn on the pictures. The words are our own reading of them.',
        'కోపర్నికస్ సెంటినెల్ డేటా ఆధారంగా, 2017 నుంచి 2026. ఒక చుక్క నేల మీద పది మీటర్లు; కాబట్టి లారీ కనిపించదు, రన్‌వే కనిపిస్తుంది. చిత్రాలపై ఏమీ గీయలేదు. మాటలు మా పరిశీలన.')}
    </p>
  )
}
