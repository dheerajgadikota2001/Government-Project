import { ArrowRight } from 'lucide-react'
import { useLang } from '@/lib/i18n'
import { href } from '@/lib/route'
import { KindBadge, PaperChip, Section } from '@/components/kit'
import { dateLong, dateTe } from '@/lib/format'
import raw from '@/data/lender_reports.json'

type Bi = { en: string; te: string }
type Paper = { id: string; title: string; publisher: string; date: string; url: string }
const D = raw as unknown as {
  papers: Paper[]
  programmes: { key: string; paper: string; answer: Bi; rating: { value: Bi; what: Bi } }[]
  accounts: { covers: Bi; flow: { what: Bi; value: Bi; note?: Bi }[]; all: { value: Bi; paid: Bi } }
}

/** Amaravati's money in short, on its own project page: the audited year and the lender's newest word. The full table
 *  of 32 contracts is on the World Bank report. Figures as printed; scripts/test_lender_reports.mjs checks them. */
export default function AmaravatiAccounts({ className }: { className?: string }) {
  const { lang, tr } = useLang()
  const te = lang === 'te'
  const L = te ? 'te' : undefined
  const pick = (b: Bi) => (te ? b.te : b.en)
  const p = D.programmes.find((x) => x.key === 'amaravati')!
  const paper = (id: string) => { const x = D.papers.find((y) => y.id === id)!; return <PaperChip label={`${x.publisher}. ${x.title}`} date={te ? dateTe(x.date) : dateLong(x.date)} url={x.url} /> }
  const cards = [
    { value: D.accounts.all.value, what: { en: 'The value of the 32 contracts signed', te: 'ఒప్పుకున్న 32 కాంట్రాక్టుల విలువ' } },
    { value: D.accounts.all.paid, what: { en: 'Paid on them by 31 March 2026', te: '31 మార్చి 2026 నాటికి వాటికి చెల్లింపు' } },
    D.accounts.flow[0],
  ]
  return (
    <Section id="accounts" className={className} eyebrow={tr('The money', 'డబ్బు')} title={tr('What the audited accounts say', 'ఆడిట్ అయిన లెక్కలు ఏం చెబుతున్నాయి')} lede={<span lang={L}>{pick(D.accounts.covers)}</span>}>
      <dl className="grid gap-3 sm:grid-cols-3">
        {cards.map((m) => (
          <div key={m.what.en} className="rounded-xl border border-border bg-card px-4 py-3.5" lang={L}>
            <dd className="font-heading text-[24px] font-semibold leading-tight tnum md:text-[27px]">{pick(m.value)}</dd>
            <dt className="mt-1 text-[13.5px] leading-snug text-muted-foreground">{pick(m.what)}.{'note' in m && m.note ? ` ${pick(m.note)}` : ''}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-3xl text-[15.5px] leading-relaxed" lang={L}>{pick(p.answer)} {tr(`The Bank’s own team rates the progress ${p.rating.value.en} and the risk Substantial.`, `పని ప్రగతి ${p.rating.value.te} అని, ప్రమాదావకాశం గణనీయం అని బ్యాంకు బృందం రేటింగ్ ఇచ్చింది.`)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2"><KindBadge kind="audit" />{paper('accounts')}{paper(p.paper)}</div>
      <a href={href('report-world-bank-loans')} className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-full bg-foreground px-4 text-[14.5px] font-semibold text-background hover:bg-foreground/85" lang={L}>{tr('See all 32 contracts', '32 కాంట్రాక్టులూ చూడండి')}<ArrowRight className="size-4" /></a>
    </Section>
  )
}
