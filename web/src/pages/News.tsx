import * as React from 'react'
import { Pause, Volume2 } from 'lucide-react'
import { useLang } from '@/lib/i18n'
import { districtBySlug, districts } from '@/lib/data'
import { href } from '@/lib/route'
import { useSpeaker } from '@/lib/speak'
import { PAGE_WORDS, paperTitle } from '@/lib/titles'
import { PREVIEW } from '@/lib/preview'
import { LeadStory, leadSpeech, type LeadItem } from '@/components/lead-story'
import raw from '@/data/news.json'

// Andhra Pradesh news from official sources: the lead items of all 28 district papers on one page, newest first.
//
// Why this page exists (9 Dec 2026): people look for "Andhra Pradesh news" and "<district> news", and the site's
// news-like content sat on 28 separate paper pages that nothing on the site gathered. This page puts every item in one
// place, with its district and its own date, and links each to its district paper.
//
// The items are written by scripts/build_district_happenings.py and gathered by scripts/build_news.mjs at every build.
// Nothing here is rewritten. They are not "today's" news: each carries the date of its source, and the page says the
// period they cover. The plain HTML of this page (seo.ts) prints the same items in the same order.

type Item = LeadItem & { d: string[] }
type News = { window: { from_en: string; to_en: string; from_te: string; to_te: string }; items: Item[] }
const NEWS = raw as unknown as News
// The newest 30 are printed in full; the rest open in place. seo.ts NEWS_FULL prints the same split in the plain HTML.
const FULL = 30
const MT = ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్']
const ME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export default function News() {
  const { lang, tr } = useLang()
  const te = lang === 'te'
  const L = te ? 'te' : undefined
  const [slug, setSlug] = React.useState('')
  const sp = useSpeaker()
  React.useEffect(() => () => sp.stop(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const items = React.useMemo(() => (slug ? NEWS.items.filter((it) => it.d.includes(slug)) : NEWS.items), [slug])
  const placeOf = (it: Item) => it.d.map((s) => { const d = districtBySlug.get(s); return d ? (te ? `${d.te} జిల్లా` : `${d.name} district`) : s }).join(', ')
  const one = (it: Item) => (sp.playing === `lead-${it.id}` ? sp.stop() : sp.play([{ id: `lead-${it.id}`, text: leadSpeech(it, te) }], te ? 'te' : 'en'))
  const latest = () => (sp.playing ? sp.stop() : sp.play(items.slice(0, 10).map((it) => ({ id: `lead-${it.id}`, text: leadSpeech(it, te) })), te ? 'te' : 'en'))
  const day = (s: string) => { const [y, m, d] = s.split('-').map(Number); return te ? `${d} ${MT[m - 1]} ${y}` : `${d} ${ME[m - 1]} ${y}` }
  const paperLinks = (it: Item) => <p className="mt-2 text-[13.5px]" lang={L}>{it.d.map((s, k) => {
    const d = districtBySlug.get(s)
    return d ? <React.Fragment key={s}>{k ? ' · ' : ''}<a className="font-medium underline underline-offset-4" href={href(`paper-${s}`)}>{te ? `${d.te} జిల్లా పత్రిక` : `${d.name} district paper`}</a></React.Fragment> : null
  })}</p>
  const w = NEWS.window
  const words = PAGE_WORDS.news

  return (
    <div className="mx-auto max-w-3xl px-4 pb-32 pt-6 md:pt-10">
      <p className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-[13.5px] leading-snug text-amber-900 dark:text-amber-200" lang={L}>
        {PREVIEW
          ? tr('Draft items, waiting for approval. They are shown here so the owner can check them.', 'ముసాయిదా అంశాలు; ఆమోదం కోసం వేచి ఉన్నాయి. యజమాని పరిశీలించడానికి ఇక్కడ చూపుతున్నాం.')
          : tr('A person has not yet checked these items line by line. Every item names its official source.', 'ఈ అంశాలను ఇంకా ఒక వ్యక్తి లైన్ లైన్‌గా సరిచూడలేదు. ప్రతి అంశం తన అధికారిక మూలాన్ని చూపుతుంది.')}
      </p>

      <header className="border-b-4 border-double border-foreground/80 pb-4">
        <p className="text-[12.5px] font-semibold uppercase tracking-[0.12em] text-muted-foreground" lang={L}>{tr('District news', 'జిల్లా వార్తలు')}</p>
        <h1 className="mt-1 font-serif text-[32px] font-bold leading-tight [text-wrap:balance] md:text-[44px]" lang={L}>{te ? words.title.te : words.title.en}</h1>
        <p className="mt-3 text-[16.5px] leading-relaxed text-muted-foreground" lang={L}>
          {te
            ? `కేంద్ర ప్రకటనలు, లోక్‌సభ జవాబులు, కలెక్టరేట్ నోటీసులు మన జిల్లాల గురించి ఏం చెప్పాయో, సులువైన మాటల్లో. ${w.from_te} నుంచి ${w.to_te} వరకు. ప్రతి అంశానికి దాని తేదీ, మూలం లింక్ ఉన్నాయి; తాజావి పైన.`
            : `What central releases, Lok Sabha answers and collectorate notices say about our districts, in plain words. ${w.from_en} to ${w.to_en}. Every item has its own date and a link to its source; the newest are first.`}
        </p>
      </header>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[15px]" lang={L}>
          <span className="font-medium">{tr('District', 'జిల్లా')}</span>
          <select value={slug} onChange={(e) => { setSlug(e.target.value); sp.stop() }}
            className="h-11 rounded-full border border-border bg-background px-4 text-[15px]">
            <option value="">{te ? `మొత్తం ${districts.length} జిల్లాలు` : `All ${districts.length} districts`}</option>
            {districts.map((d) => <option key={d.slug} value={d.slug}>{te ? d.te : d.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={latest} className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-[15px] font-medium text-background">
          {sp.playing ? <Pause className="size-4" /> : <Volume2 className="size-4" />}
          {sp.playing ? tr('Stop', 'ఆపండి') : tr('Listen to the newest 10', 'తాజా 10 వినండి')}
        </button>
      </div>
      {!(te ? sp.voices.te : sp.voices.en) ? (
        <p className="mt-2 text-[13px] text-muted-foreground" lang={L}>{tr('No English voice was found on this device, so Listen may stay silent.', 'ఈ ఫోన్‌లో తెలుగు గొంతు కనిపించలేదు, కాబట్టి వినండి పనిచేయకపోవచ్చు.')}</p>
      ) : null}

      <p className="mt-4 text-[13.5px] text-muted-foreground" lang={L}>
        {te ? `${items.length} అంశాలు` : `${items.length} items`}
        {slug ? <> · <a className="underline underline-offset-4" href={href(`paper-${slug}`)}>{tr('Open this district’s paper', 'ఈ జిల్లా పత్రిక తెరవండి')}</a></> : null}
      </p>

      <div>
        {items.slice(0, FULL).map((it, i) => (
          <LeadStory key={it.id} it={it} te={te} big={i === 0} place={placeOf(it)} speaking={sp.playing === `lead-${it.id}`} onListen={() => one(it)} footer={paperLinks(it)} />
        ))}
      </div>

      {items.length > FULL ? (
        <section className="mt-10" aria-labelledby="earlier">
          <h2 id="earlier" className="font-serif text-[22px] font-bold" lang={L}>{tr('Earlier items', 'ఇంతకు ముందు అంశాలు')}</h2>
          <p className="mt-1 text-[14px] text-muted-foreground" lang={L}>{tr('Tap one to read it here. Each is also printed in full on its district paper.', 'చదవడానికి దేన్నైనా నొక్కండి. ప్రతిదీ దాని జిల్లా పత్రికలోనూ పూర్తిగా ఉంది.')}</p>
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {items.slice(FULL).map((it) => (
              <li key={it.id}>
                {/* A closed <details> keeps the item in the page, so search engines and screen readers get all of it. */}
                <details className="group">
                  <summary className="cursor-pointer list-none py-3 text-[15.5px] leading-snug" lang={L}>
                    <span className="text-[12.5px] font-semibold text-[var(--chart-1)]">{day(it.date)} · {placeOf(it)}</span>
                    <span className="mt-0.5 block font-medium group-open:font-semibold">{te ? it.head_te : it.head_en}</span>
                  </summary>
                  <LeadStory it={it} te={te} place={placeOf(it)} speaking={sp.playing === `lead-${it.id}`} onListen={() => one(it)} footer={paperLinks(it)} />
                </details>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-10" aria-labelledby="papers">
        <h2 id="papers" className="font-serif text-[22px] font-bold" lang={L}>{tr('Every district paper', 'ప్రతి జిల్లా పత్రిక')}</h2>
        <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {districts.map((d) => <li key={d.slug}><a className="text-[15px] underline underline-offset-4" href={href(`paper-${d.slug}`)} lang={L}>{te ? paperTitle(d).te : paperTitle(d).en}</a></li>)}
        </ul>
      </section>

      <footer className="mt-10 border-t border-border pt-4 text-[13px] leading-relaxed text-muted-foreground" lang={L}>
        {tr('This page gathers the lead items of every district paper. It does not come out every day: an item is added when an official source publishes something new for a district.',
          'ఈ పేజీ ప్రతి జిల్లా పత్రికలోని ముఖ్యాంశాలను ఒకచోట చూపుతుంది. ఇది రోజూ రాదు: అధికారిక మూలం ఏదైనా జిల్లా గురించి కొత్తగా ప్రచురించినప్పుడే కొత్త అంశం చేరుతుంది.')}
      </footer>
    </div>
  )
}
