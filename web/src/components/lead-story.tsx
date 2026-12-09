import type * as React from 'react'
import { ArrowUpRight, Pause, Volume2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useLang } from '@/lib/i18n'

// One short report from an official source, as the district paper prints it: what kind of news, the headline, what
// happened, what it means for the reader, the source with its link, and a button to hear it read aloud. The district
// paper (pages/Paper.tsx) and the statewide news page (pages/News.tsx) both use this card, so a report reads the same
// wherever it appears.

export type LeadItem = {
  id: string; kicker_en: string; kicker_te: string; head_en: string; head_te: string; en: string; te: string
  mean_en?: string; mean_te?: string; date: string; source_en: string; source_te: string; url: string
}

/** The words read aloud for one report: headline, then what happened, then what it means. */
export const leadSpeech = (it: LeadItem, te: boolean) => [(te ? it.head_te : it.head_en) + '.', te ? it.te : it.en, (te ? it.mean_te : it.mean_en) ?? ''].join(' ')

export function LeadStory({ it, te, speaking, onListen, big, place, footer }: { it: LeadItem; te: boolean; speaking: boolean; onListen: () => void; big?: boolean
  /** Where the report is from, shown beside its kind (the news page names the district; a district paper does not need to). */
  place?: string
  /** Extra links under the source (the news page links the district paper). */
  footer?: React.ReactNode }) {
  const { tr } = useLang()
  const L = te ? 'te' : undefined
  return (
    <article id={`lead-${it.id}`} className={cn('scroll-mt-24 border-b border-border py-5', speaking && 'rounded-xl bg-[color-mix(in_oklab,var(--chart-1)_8%,transparent)] px-3')}>
      <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-[var(--chart-1)]" lang={L}>{te ? it.kicker_te : it.kicker_en}{place ? <span className="font-medium normal-case tracking-normal text-muted-foreground"> · {place}</span> : null}</p>
      <h3 className={cn('mt-1 font-serif font-bold leading-snug [text-wrap:balance]', big ? 'text-[26px] md:text-[32px]' : 'text-[21px] md:text-[24px]')} lang={L}>{te ? it.head_te : it.head_en}</h3>
      <p className="mt-2 text-[17px] leading-relaxed md:text-[18px]" lang={L}>{te ? it.te : it.en}</p>
      {(te ? it.mean_te : it.mean_en) ? <p className="mt-2 border-l-4 border-[var(--chart-1)] pl-3 text-[15.5px] leading-relaxed text-foreground/85" lang={L}>{te ? it.mean_te : it.mean_en}</p> : null}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <a href={it.url} target="_blank" rel="noreferrer" className="min-w-0 text-[12.5px] leading-snug text-muted-foreground underline-offset-4 hover:underline" lang={L}>
          {tr('Source', 'మూలం')}: {te ? it.source_te : it.source_en}<ArrowUpRight className="ml-0.5 inline size-3.5" />
        </a>
        <button type="button" onClick={onListen} className="inline-flex h-10 items-center gap-2 rounded-full border border-border px-4 text-[14px] font-medium hover:border-foreground/40">
          {speaking ? <Pause className="size-4" /> : <Volume2 className="size-4" />}{speaking ? tr('Stop', 'ఆపండి') : tr('Listen', 'వినండి')}
        </button>
      </div>
      {footer}
    </article>
  )
}
