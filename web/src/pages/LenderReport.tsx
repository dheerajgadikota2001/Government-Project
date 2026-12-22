import * as React from 'react'
import { ArrowUpRight, Check, ChevronLeft, CircleDashed, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLang } from '@/lib/i18n'
import { href } from '@/lib/route'
import { useTitle } from '@/lib/titles'
import { Page, PageHead } from '@/components/shell'
import { KindBadge, PaperChip, Section, ShortAnswer } from '@/components/kit'
import { dateLong, dateTe } from '@/lib/format'
import { reportBySlug } from '@/lib/reports'
import raw from '@/data/lender_reports.json'

// What the World Bank's own papers say about four loans in Andhra Pradesh, and the audited accounts of the Amaravati
// programme (/reports/world-bank-loans).
//
// Why this page exists (21 Dec 2026): the state does not publish what became of these loans in one place, and the
// lender does, on its own site, in long English papers. Every figure here is as one of those papers prints it, with its
// page; scripts/test_lender_reports.mjs finds each one again in the kept text. Nothing is added up or converted: a bar
// is drawn to the two printed numbers beside it. A loan that ran under more than one government is said to have done so.

type Bi = { en: string; te: string }
type Money = { what: Bi; value: Bi; page: number; note?: Bi }
type Result = { what: Bi; before?: Bi; target: Bi | null; reached: Bi; met: boolean | null; page: number }
type Programme = {
  key: string; paper: string; project: string; short: Bi; name: Bi; about: Bi; ran: Bi
  rating: { value: Bi; what: Bi; page: number }; loan: { agreed: Bi; used: Bi; page: number }
  answer: Bi; money: Money[]; results: Result[]; reasons_title?: Bi; reasons?: { text: Bi; page: number }[]; quote: { text: string; page: number }; note?: Bi
}
type Contract = { what: Bi; company: string; value: string; paid: string }
type Data = {
  checked: string
  papers: { id: string; title: string; publisher: string; date: string; pages: number; url: string }[]
  programmes: Programme[]
  accounts: {
    paper: string; year: string; covers: Bi; flow: Money[]; spent: Money[]; lenders: { who: string; date: string; value: Bi; page: number }[]
    lenders_total: { value: Bi; page: number }; lenders_note: Bi
    contracts: { office: string; name: Bi; page: number; last: number; rows: Contract[]; total: { value: string; paid: string }; consultants: string }[]
    all: { value: Bi; paid: Bi; page: number }
  }
  not_found: Bi[]
}
const D = raw as unknown as Data
const paperOf = new Map(D.papers.map((p) => [p.id, p]))
/** The number inside a printed amount, for the length of a bar only. It is never shown. */
const size = (s: string) => Number((s.match(/[\d,.]+/)?.[0] ?? '0').replace(/,/g, ''))
const RUNNING = new Set(['schools', 'amaravati'])

export default function LenderReport() {
  const { lang, tr } = useLang()
  const te = lang === 'te'
  const L = te ? 'te' : undefined
  const pick = (b: Bi) => (te ? b.te : b.en)
  const day = (s: string) => (te ? dateTe(s) : dateLong(s))
  const r = reportBySlug.get('world-bank-loans')!
  useTitle(r.title, lang)
  const paper = (id: string, page?: number) => {
    const p = paperOf.get(id)!
    return <PaperChip label={`${p.publisher}. ${p.title}`} date={day(p.date)} url={page ? `${p.url}#page=${page}` : p.url} kind={id === 'accounts' ? undefined : 'lender'} />
  }
  const at = (id: string, page: number) => (
    <a href={`${paperOf.get(id)!.url}#page=${page}`} target="_blank" rel="noreferrer" className="whitespace-nowrap text-[12px] text-muted-foreground underline-offset-2 hover:underline">{tr(`page ${page}`, `పేజీ ${page}`)}</a>
  )

  return (
    <Page className="pt-10 md:pt-14">
      <a href={href('reports')} className="mb-4 inline-flex items-center gap-1 text-[14px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" />{tr('Reports', 'నివేదికలు')}</a>
      <PageHead eyebrow={pick(r.eyebrow)} q={r.title} lede={pick(r.description)} />
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] text-muted-foreground" lang={L}>
        <span>{tr(`${D.papers.length} papers read`, `${D.papers.length} పత్రాలు చదివాం`)}</span><span aria-hidden>·</span>
        <span>{tr(`Figures checked ${dateLong(D.checked)}`, `అంకెలు సరిచూసింది ${dateTe(D.checked)}`)}</span>
        <KindBadge kind="lender" />
      </div>

      {/* the four at a glance */}
      <ul className="mt-9 grid gap-4 sm:grid-cols-2">
        {D.programmes.map((p) => {
          const share = Math.min(100, (size(p.loan.used.en) / size(p.loan.agreed.en)) * 100)
          return (
            <li key={p.key}>
              <a href={`#${p.key}`} className="flex h-full flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:border-foreground/40" lang={L}>
                <span className="flex items-start justify-between gap-3">
                  <span className="text-[18px] font-semibold leading-snug">{pick(p.short)}</span>
                  <Rating p={p} />
                </span>
                <span className="mt-2 block text-[14.5px] leading-relaxed text-foreground/85">{pick(p.answer)}</span>
                <span className="mt-auto block pt-4" aria-hidden>
                  <span className="block h-3 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--foreground)_10%,transparent)]"><span className="block h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${share}%` }} /></span>
                </span>
                <span className="mt-1.5 flex flex-wrap justify-between gap-x-4 text-[13px] text-muted-foreground tnum">
                  <span>{RUNNING.has(p.key) ? tr('Paid so far', 'ఇప్పటివరకు ఇచ్చింది') : tr('Used', 'వాడింది')}: <b className="font-semibold text-foreground">{pick(p.loan.used)}</b></span>
                  <span>{tr('Agreed', 'ఒప్పుకున్నది')}: {pick(p.loan.agreed)}</span>
                </span>
              </a>
            </li>
          )
        })}
      </ul>

      <div className="mt-16 space-y-20">
        {D.programmes.map((p) => (
          <Section key={p.key} id={p.key} eyebrow={tr(`Loan project ${p.project}`, `రుణ ప్రాజెక్టు ${p.project}`)} title={pick(p.short)} lede={<><span lang={L}>{pick(p.about)}</span> <span className="text-muted-foreground" lang={L}>{pick(p.ran)}</span></>}>
            <div className="space-y-6">
              <div className="max-w-3xl"><ShortAnswer>{pick(p.answer)}</ShortAnswer></div>
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
                <div>
                  <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground" lang={L}>{tr('The money', 'డబ్బు')}</h3>
                  <dl className="mt-2 divide-y divide-border border-y border-border">
                    {p.money.map((m) => (
                      <div key={m.what.en} className="py-2.5" lang={L}>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4"><dt className="text-[14.5px]">{pick(m.what)}</dt><dd className="font-semibold tnum">{pick(m.value)}</dd></div>
                        <div className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{m.note ? `${pick(m.note)} ` : ''}{at(p.paper, m.page)}</div>
                      </div>
                    ))}
                  </dl>
                  <p className="mt-3 text-[14px] leading-relaxed" lang={L}><b className="font-semibold">{pick(p.rating.value)}</b>. {pick(p.rating.what)}. {at(p.paper, p.rating.page)}</p>
                </div>
                <div>
                  <h3 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-muted-foreground" lang={L}>{tr('Planned and done', 'అనుకున్నది, జరిగింది')}</h3>
                  <ul className="mt-2 divide-y divide-border border-y border-border">
                    {p.results.map((x) => (
                      <li key={x.what.en} className="py-3" lang={L}>
                        <div className="flex items-start gap-2.5">
                          <Mark met={x.met} running={RUNNING.has(p.key)} />
                          <div className="min-w-0 flex-1">
                            <div className="text-[15px] font-medium leading-snug">{pick(x.what)}</div>
                            <div className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-[14px] tnum">
                              {x.before ? <span className="text-muted-foreground">{tr('Before', 'ముందు')} {pick(x.before)}</span> : null}
                              {x.target ? <span className="text-muted-foreground">{tr('Target', 'లక్ష్యం')} {pick(x.target)}</span> : null}
                              <span className="font-semibold">{RUNNING.has(p.key) ? tr('So far', 'ఇప్పటివరకు') : tr('Reached', 'జరిగింది')} {pick(x.reached)}</span>
                              {at(p.paper, x.page)}
                            </div>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              {p.reasons ? (
                <div className="max-w-3xl">
                  <h3 className="text-[16px] font-semibold" lang={L}>{pick(p.reasons_title!)}</h3>
                  <ul className="mt-2 space-y-2">
                    {p.reasons.map((x) => <li key={x.text.en} className="border-l-2 border-foreground/25 pl-3 text-[15px] leading-relaxed" lang={L}>{pick(x.text)} {at(p.paper, x.page)}</li>)}
                  </ul>
                </div>
              ) : null}
              <blockquote className="max-w-3xl rounded-lg bg-secondary/60 px-4 py-3">
                <p className="text-[15.5px] italic leading-relaxed" lang="en">“{p.quote.text}”</p>
                <footer className="mt-1 text-[13px] text-muted-foreground" lang={L}>{tr('The paper’s own words', 'పత్రం సొంత మాటలు (ఆంగ్లం)')}, {at(p.paper, p.quote.page)}</footer>
              </blockquote>
              {p.note ? <p className="max-w-3xl text-[14px] leading-relaxed text-muted-foreground" lang={L}>{pick(p.note)}</p> : null}
              <div className="flex flex-wrap gap-2">{paper(p.paper)}</div>
            </div>
          </Section>
        ))}

        <Accounts pick={pick} day={day} at={at} paper={paper} />

        <Section id="missing" title={tr('What we could not find', 'మాకు దొరకనివి')}>
          <ul className="max-w-3xl list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed" lang={L}>{D.not_found.map((x) => <li key={x.en}>{pick(x)}</li>)}</ul>
          <p className="mt-6 max-w-3xl text-[14px] leading-relaxed text-muted-foreground" lang={L}>
            {tr('How we checked: each paper was read in full and its text kept. Every figure on this page is looked for again, by a program, on the page of the paper we name. The audited accounts are a scan; the figures the scan garbled were read by eye, and the 32 contracts make the accounts’ own printed totals.',
              'ఎలా సరిచూశాం: ప్రతి పత్రాన్నీ పూర్తిగా చదివి, దాని పాఠాన్ని భద్రపరిచాం. ఈ పేజీలోని ప్రతి అంకెనూ మేము చెప్పిన పేజీలో ఒక ప్రోగ్రాం మళ్లీ వెతుకుతుంది. ఆడిట్ లెక్కలు స్కాన్ చేసినవి; స్కాన్‌లో సరిగా రాని అంకెలను కంటితో చదివాం. 32 కాంట్రాక్టుల మొత్తం ఆ లెక్కల్లో ముద్రించిన మొత్తానికి సరిపోతుంది.')}
          </p>
        </Section>
      </div>
    </Page>
  )
}

function Rating({ p }: { p: Programme }) {
  const { lang } = useLang()
  const bad = p.rating.value.en === 'Unsatisfactory'
  return <span className={cn('shrink-0 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold', bad ? 'border-[color-mix(in_oklab,var(--destructive)_60%,transparent)] text-destructive' : 'border-foreground/30 text-foreground/85')}>{lang === 'te' ? p.rating.value.te : p.rating.value.en}</span>
}

/** Met, missed or still to come. A target of a loan that is still running is never called missed. */
function Mark({ met, running }: { met: boolean | null; running: boolean }) {
  const { tr } = useLang()
  const [Icon, word] = met ? [Check, tr('Target met', 'లక్ష్యం అందుకుంది')] as const : running ? [CircleDashed, tr('Not there yet', 'ఇంకా చేరలేదు')] as const : [X, tr('Target missed', 'లక్ష్యం తప్పింది')] as const
  return <span className={cn('mt-0.5 grid size-5 shrink-0 place-items-center rounded-full', met ? 'bg-foreground text-background' : 'border border-foreground/40 text-foreground/70')} role="img" aria-label={word} title={word}><Icon className="size-3.5" /></span>
}

function Accounts({ pick, day, at, paper }: { pick: (b: Bi) => string; day: (s: string) => string; at: (id: string, page: number) => React.ReactNode; paper: (id: string) => React.ReactNode }) {
  const { lang, tr } = useLang()
  const L = lang === 'te' ? 'te' : undefined
  const a = D.accounts
  const biggest = Math.max(...a.contracts.flatMap((c) => c.rows.map((r) => size(r.value))))
  const most = Math.max(...a.spent.map((s) => size(s.value.en)))
  return (
    <Section id="accounts" eyebrow={tr('Amaravati, 2025-26', 'అమరావతి, 2025-26')} title={tr('The audited accounts, contract by contract', 'ఆడిట్ అయిన లెక్కలు, కాంట్రాక్టు వారీగా')} lede={<span lang={L}>{pick(a.covers)}</span>}>
      <div className="space-y-10">
        <div className="flex flex-wrap items-center gap-2"><KindBadge kind="audit" />{paper(a.paper)}</div>
        <dl className="grid gap-3 sm:grid-cols-3">
          {a.flow.map((m) => (
            <div key={m.what.en} className="rounded-xl border border-border bg-card px-4 py-3.5" lang={L}>
              <dd className="font-heading text-[24px] font-semibold leading-tight tnum md:text-[27px]">{pick(m.value)}</dd>
              <dt className="mt-1 text-[13.5px] leading-snug text-muted-foreground">{pick(m.what)}. {m.note ? `${pick(m.note)} ` : ''}{at(a.paper, m.page)}</dt>
            </div>
          ))}
        </dl>
        <div className="grid gap-8 lg:grid-cols-2">
          <div>
            <h3 className="text-[16px] font-semibold" lang={L}>{tr('What the year’s money went on', 'ఆ ఏడాది డబ్బు దేనికి ఖర్చయింది')}</h3>
            <ul className="mt-3 space-y-3">
              {a.spent.map((m) => (
                <li key={m.what.en} lang={L}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 text-[14.5px]"><span>{pick(m.what)}</span><b className="font-semibold tnum">{pick(m.value)}</b></div>
                  <div className="mt-1 h-2.5 rounded-full bg-[color-mix(in_oklab,var(--foreground)_8%,transparent)]" aria-hidden><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(size(m.value.en) / most) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-[16px] font-semibold" lang={L}>{tr('What the lenders paid the central government', 'రుణదాతలు కేంద్ర ప్రభుత్వానికి ఇచ్చింది')}</h3>
            <ul className="mt-2 divide-y divide-border border-y border-border">
              {a.lenders.map((x) => <li key={x.who + x.date} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-[14.5px]" lang={L}><span>{x.who === 'ADB' ? tr('Asian Development Bank', 'ఆసియా అభివృద్ధి బ్యాంకు') : tr('World Bank', 'ప్రపంచ బ్యాంకు')}, {day(x.date)}</span><b className="font-semibold tnum">{pick(x.value)}</b></li>)}
              <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-2 text-[14.5px] font-semibold" lang={L}><span>{tr('Total as printed', 'ముద్రించిన మొత్తం')}</span><span className="tnum">{pick(a.lenders_total.value)} {at(a.paper, a.lenders_total.page)}</span></li>
            </ul>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted-foreground" lang={L}>{pick(a.lenders_note)}</p>
          </div>
        </div>
        <div>
          <h3 className="text-[19px] font-semibold" lang={L}>{tr('32 contracts: what was signed, what has been paid', '32 కాంట్రాక్టులు: ఒప్పుకున్నది ఎంత, చెల్లించింది ఎంత')}</h3>
          <p className="mt-1 max-w-3xl text-[14.5px] leading-relaxed text-muted-foreground" lang={L}>
            {tr(`Paid up to 31 March 2026. All together, as printed: ${a.all.paid.en} paid, ${a.all.value.en} signed.`, `31 మార్చి 2026 వరకు చెల్లింపులు. ముద్రించిన మొత్తం: చెల్లించింది ${a.all.paid.te}, ఒప్పుకున్నది ${a.all.value.te}.`)} {at(a.paper, a.all.page)}
            {' '}{tr('The bar is as long as the contract; the dark part is what has been paid.', 'గీత పొడవు కాంట్రాక్టు విలువ; ముదురు భాగం చెల్లించింది.')}
          </p>
          {a.contracts.map((c) => (
            <div key={c.office} className="mt-6">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-b-2 border-foreground/70 pb-1.5" lang={L}>
                <h4 className="text-[15.5px] font-semibold">{pick(c.name)} <span className="font-normal text-muted-foreground">({c.office})</span></h4>
                <span className="text-[13.5px] text-muted-foreground tnum">{tr(`₹${c.total.paid} crore paid, ₹${c.total.value} crore signed`, `చెల్లించింది ₹${c.total.paid} కోట్లు, ఒప్పుకున్నది ₹${c.total.value} కోట్లు`)}</span>
              </div>
              <ol className="divide-y divide-border">
                {c.rows.map((x) => (
                  <li key={x.what.en + x.company} className="grid gap-x-5 gap-y-1.5 py-2.5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
                    <div lang={L}><div className="text-[14.5px] leading-snug">{pick(x.what)}</div><div className="text-[13px] text-muted-foreground" lang="en">{x.company}</div></div>
                    <div>
                      <div className="flex justify-between gap-4 text-[13.5px] tnum" lang={L}><b className="font-semibold">{tr(`₹${x.paid} crore paid`, `చెల్లించింది ₹${x.paid} కోట్లు`)}</b><span className="text-muted-foreground">{tr(`of ₹${x.value} crore`, `₹${x.value} కోట్లలో`)}</span></div>
                      <div className="mt-1 h-2.5" aria-hidden><div className="h-full overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--foreground)_12%,transparent)]" style={{ width: `${(size(x.value) / biggest) * 100}%` }}><div className="h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${(size(x.paid) / size(x.value)) * 100}%` }} /></div></div>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ))}
          <p className="mt-3 text-[13.5px] leading-relaxed text-muted-foreground" lang={L}>{tr('Company names are as the accounts print them. Fees to consultants are outside the rows above.', 'కంపెనీల పేర్లు లెక్కల్లో ఉన్నట్టే ఉంచాం. కన్సల్టెంట్ల ఫీజులు పై వరుసల్లో లేవు.')} <a className="inline-flex items-center gap-0.5 underline underline-offset-4" href={href('project-4')}>{tr('Amaravati’s own page', 'అమరావతి పేజీ')}<ArrowUpRight className="size-3.5" /></a></p>
        </div>
      </div>
    </Section>
  )
}
