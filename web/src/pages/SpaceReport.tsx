import { ChevronLeft } from 'lucide-react'
import { useLang } from '@/lib/i18n'
import { href } from '@/lib/route'
import { useTitle } from '@/lib/titles'
import { Page, PageHead } from '@/components/shell'
import { KindBadge } from '@/components/kit'
import { dateLong, dateTe } from '@/lib/format'
import { reportBySlug } from '@/lib/reports'
import { SPACE_NOTES, SpaceCompare, SpaceCredit, SpaceWords, spaceMade } from '@/components/space-compare'

// Ten places in Andhra Pradesh from space, one clear winter day every second year (/reports/satellite-pictures).
//
// Why this page exists (21 Dec 2026): a paper can say 90 per cent and a speech can say finished, but the ground can be
// looked at. The pictures are free, official and dated, and anyone can fetch the same ones. The page prints what we see
// and what a picture cannot say. The same slider stands on each project's own page.
export default function SpaceReport() {
  const { lang, tr } = useLang()
  const te = lang === 'te'
  const L = te ? 'te' : undefined
  const r = reportBySlug.get('satellite-pictures')!
  useTitle(r.title, lang)
  return (
    <Page className="pt-10 md:pt-14">
      <a href={href('reports')} className="mb-4 inline-flex items-center gap-1 text-[14px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{tr('Reports', 'నివేదికలు')}</a>
      <PageHead eyebrow={te ? r.eyebrow.te : r.eyebrow.en} q={r.title} lede={te ? r.description.te : r.description.en} />
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] text-muted-foreground" lang={L}>
        <span>{tr(`Newest pictures fetched ${dateLong(spaceMade)}`, `తాజా చిత్రాలు తెచ్చింది ${dateTe(spaceMade)}`)}</span><KindBadge kind="satellite" />
      </div>
      <nav aria-label={tr('Places on this page', 'ఈ పేజీలోని చోట్లు')} className="mt-7 flex flex-wrap gap-2">
        {SPACE_NOTES.map((n) => <a key={n.slug} href={`#${n.slug}`} className="inline-flex h-10 items-center rounded-full border border-border bg-card px-4 text-[14.5px] hover:border-foreground/40" lang={L}>{te ? n.name.te : n.name.en}</a>)}
      </nav>
      <div className="mt-12 space-y-16 md:space-y-20">
        {SPACE_NOTES.map((n, i) => (
          <section key={n.slug} id={n.slug} className="scroll-mt-24">
            <h2 className="text-[26px] font-semibold leading-tight tracking-tight md:text-[32px]" lang={L}>{te ? n.name.te : n.name.en}</h2>
            <p className="mt-0.5 text-[14.5px] text-muted-foreground" lang={L}>{te ? n.where.te : n.where.en}</p>
            <div className="mt-4 grid items-start gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
              <SpaceCompare slug={n.slug} eager={i === 0} />
              <div>
                <SpaceWords slug={n.slug} />
                <a href={href(`project-${n.project}`)} className="mt-4 inline-flex h-11 items-center rounded-full border border-foreground/30 px-4 text-[14.5px] font-medium hover:border-foreground" lang={L}>{tr('What the papers say about it', 'పత్రాలు దీని గురించి ఏం చెబుతున్నాయి')}</a>
              </div>
            </div>
          </section>
        ))}
      </div>
      <div className="mt-16 max-w-3xl space-y-2 border-t border-border pt-5">
        <SpaceCredit />
        <p className="text-[13px] leading-relaxed text-muted-foreground" lang={L}>
          {tr('How the days were picked: for every place, the clearest day between 15 November and 31 January of every second winter, and the newest clear day of this one. The same rule and the same brightness for all, so no picture was chosen to flatter or to shame.',
            'రోజులు ఎలా ఎంచుకున్నాం: ప్రతి చోటికీ, రెండేళ్లకోసారి నవంబర్ 15 నుంచి జనవరి 31 మధ్య అత్యంత స్పష్టమైన రోజు; ఈ చలికాలానికి తాజా స్పష్టమైన రోజు. అన్నింటికీ ఒకే నియమం, ఒకే వెలుగు. ఎవరినీ పొగడటానికో, తప్పుపట్టడానికో ఏ చిత్రాన్నీ ఎంచుకోలేదు.')}
        </p>
      </div>
    </Page>
  )
}
