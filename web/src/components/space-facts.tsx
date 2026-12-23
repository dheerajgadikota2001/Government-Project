import { useLang } from '@/lib/i18n'
import { PaperChip, StatusWord } from '@/components/kit'
import { clean, crore, croreTe, dateLong, dateTe, num } from '@/lib/format'
import { SPACE_FACTS } from '@/lib/space-facts'
import { cn } from '@/lib/utils'

/** Beside what the picture shows, what the papers print about the same work: share done, cost, date, each with its paper. */
export function SpaceFacts({ slug, className }: { slug: string; className?: string }) {
  const { lang, tr } = useLang()
  const f = SPACE_FACTS[slug]
  if (!f) return null
  const te = lang === 'te', L = te ? 'te' : undefined
  const rows: [string, React.ReactNode][] = []
  if (f.pct != null) rows.push([tr('Work done', 'జరిగిన పని'), `${num(f.pct)}%`])
  if (f.cost != null) rows.push([tr('Cost', 'వ్యయం'), te ? croreTe(f.cost) : crore(f.cost)])
  if (f.due) rows.push([tr('Completion date', 'గడువు'), <>{te ? dateTe(f.due.slice(0, 7)) : dateLong(f.due.slice(0, 7))}<span className="font-normal text-muted-foreground">, {tr('a plan', 'ప్రణాళిక మాత్రమే')}</span></>])
  const plan = f.cost != null && f.due ? tr('Cost and date', 'వ్యయం, గడువు') : f.cost != null ? tr('Cost', 'వ్యయం') : tr('Completion date', 'గడువు')
  const dated = (paper: string | null, date: string | null) => `${clean(paper)}${date && !/\b(19|20)\d\d\b/.test(paper ?? '') ? `, ${te ? dateTe(date) : dateLong(date)}` : ''}`
  return (
    <div className={cn('border-t border-border pt-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-[13.5px] font-semibold text-muted-foreground" lang={L}>{tr('What the papers print', 'పత్రాలు ముద్రించింది')}</p>
        <StatusWord status={f.status} />
      </div>
      {rows.length ? (
        <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-[15.5px] leading-snug" lang={L}>
          {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="font-semibold tnum">{v}</dd></div>)}
        </dl>
      ) : null}
      {f.step ? <p className="mt-2.5 line-clamp-4 text-[14.5px] leading-snug text-foreground/85" lang="en">{clean(f.step)}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {f.paper ? <PaperChip label={dated(f.paper, f.date)} url={f.url ?? undefined} /> : null}
        {(f.cost != null || f.due) && f.plan.url !== f.url ? <PaperChip label={`${plan}: ${clean(f.plan.paper)}`} url={f.plan.url ?? undefined} /> : null}
      </div>
    </div>
  )
}
