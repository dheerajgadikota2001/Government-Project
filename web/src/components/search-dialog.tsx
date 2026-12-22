import * as React from 'react'
import { BookOpen, Building2, CalendarRange, FileText, Landmark, Layers, MapPin, Phone, Scale, HandCoins, LayoutGrid } from 'lucide-react'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { districts, MERGED } from '@/lib/data'
import { placeText, projects } from '@/lib/data-projects'
import { papers } from '@/lib/data-papers'
import { go } from '@/lib/route'
import { useLang } from '@/lib/i18n'
import { clean, crore, STATUS_WORDS } from '@/lib/format'
import { EVENTS, track } from '@/lib/analytics'

// One box for English or Telugu: works, districts, papers and the parts of the site.
// This file carries the works register and the papers list it searches, so it is loaded only when
// a reader shows they want to search (see search.tsx). The keyboard shortcut lives in search.tsx.

const PAGES = [
  { token: 'cards', en: "Today's cards: straight facts, one at a time", te: 'నేటి కార్డులు', icon: Layers, words: 'cards today' },
  { token: 'projects', en: 'Projects: what is being built', te: 'పనులు', icon: Building2, words: 'works construction' },
  { token: 'districts', en: 'My district', te: 'మా జిల్లా', icon: MapPin, words: 'district village town' },
  { token: 'money', en: 'Money: how much does Andhra Pradesh owe?', te: 'డబ్బు, అప్పు', icon: Landmark, words: 'debt loans interest budget' },
  { token: 'money-departments', en: 'What each department planned and spent', te: 'శాఖల వ్యయం', icon: Landmark, words: 'department budget school health' },
  { token: 'governments', en: 'Governments by period', te: 'ప్రభుత్వాల వారీగా', icon: CalendarRange, words: 'period chief minister government' },
  { token: 'state-facts', en: 'State facts: 83 indicators', te: 'రాష్ట్ర గణాంకాలు', icon: LayoutGrid, words: 'income economy population' },
  { token: 'investments', en: 'Investment promises (MoUs)', te: 'పెట్టుబడి హామీలు', icon: HandCoins, words: 'mou company jobs summit' },
  { token: 'report-satellite-pictures', en: 'Big works seen from space, 2017 to 2026', te: 'అంతరిక్షం నుంచి పెద్ద పనులు', icon: BookOpen, words: 'satellite picture space photo before after port airport polavaram amaravati veligonda sentinel' },
  { token: 'report-world-bank-loans', en: 'World Bank loans: what the bank’s own papers say', te: 'ప్రపంచ బ్యాంకు రుణాలు: బ్యాంకు పత్రాలు ఏం చెబుతున్నాయి', icon: BookOpen, words: 'world bank loan amaravati contractors paid tanks schools health audit lender' },
  { token: 'report-summit-2026', en: 'Partnership Summit 2026: the full report', te: 'భాగస్వామ్య సదస్సు 2026: పూర్తి నివేదిక', icon: BookOpen, words: 'summit cii partnership vizag visakhapatnam 2026 report mou reliance kia sector' },
  { token: 'reports', en: 'Reports: one subject in full', te: 'నివేదికలు', icon: BookOpen, words: 'report summit in depth' },
  { token: 'claims', en: 'Check a claim', te: 'నిజమేనా?', icon: Scale, words: 'claim true false white paper' },
  { token: 'papers', en: 'Government papers', te: 'ప్రభుత్వ పత్రాలు', icon: FileText, words: 'documents gazette order' },
  { token: 'tenders', en: 'Tenders: what is being bought now', te: 'టెండర్లు', icon: FileText, words: 'tender bid contract' },
  { token: 'helplines', en: 'Helplines: who to call, where to go', te: 'సహాయ నంబర్లు', icon: Phone, words: 'phone call complaint grievance pension ration land police hospital electricity water' },
  { token: 'words', en: 'Words to know', te: 'తెలుసుకోవాల్సిన పదాలు', icon: BookOpen, words: 'meaning glossary' },
]

export default function SearchDialogBody({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { lang } = useLang()
  const [q, setQ] = React.useState('')
  const ql = q.trim().toLowerCase()
  const works = React.useMemo(() => {
    if (ql.length < 2) return projects.filter((p) => [613, 2, 3, 519, 622].includes(p.id))
    return projects.filter((p) => !MERGED[p.id] && (p.t.toLowerCase().includes(ql) || (p.d ?? '').toLowerCase().includes(ql))).slice(0, 12)
  }, [ql])
  const docs = React.useMemo(() => (ql.length < 2 ? [] : papers.documents.filter((d: any) => (d.title + ' ' + d.publisher).toLowerCase().includes(ql)).slice(0, 6)), [ql])
  const districtHits = districts.filter((d) => !ql || d.name.toLowerCase().includes(ql) || d.te.includes(q.trim()))
  const pageHits = PAGES.filter((p) => !ql || p.en.toLowerCase().includes(ql) || p.te.includes(q.trim()) || ql.split(/\s+/).some((w) => w.length > 2 && p.words.includes(w)))
  // Counted, never recorded: that a search happened and whether it found anything. The words themselves
  // never leave this component (lib/analytics.ts, "what is never sent"). Sent once, when the box closes
  // by any route (Escape, the shortcut again, a tap outside, a result), for the last thing typed, so a
  // reader typing a word letter by letter is one search, not seven.
  const last = React.useRef<{ typed: boolean; found: boolean }>({ typed: false, found: false })
  if (ql.length >= 2) last.current = { typed: true, found: works.length + docs.length + districtHits.length + pageHits.length > 0 }
  React.useEffect(() => {
    if (open || !last.current.typed) return
    track(EVENTS.SEARCH_PERFORMED, { had_results: last.current.found })
    last.current = { typed: false, found: false }
  }, [open])
  const close = (o: boolean) => onOpenChange(o)
  const pick = (token: string, kind: string) => { track(EVENTS.SEARCH_RESULT_CLICK, { result_type: kind }); close(false); setQ(''); go(token) }
  return (
    <CommandDialog open={open} onOpenChange={close} title="Search" description="Search works, districts and papers">
      <CommandInput placeholder={lang === 'te' ? 'పని, జిల్లా లేదా పత్రం వెతకండి' : 'Search a work, a district or a paper'} value={q} onValueChange={setQ} />
      <CommandList className="max-h-[60vh]">
        <CommandEmpty>Nothing matches. Try a district name, or a word like "dam" or "road".</CommandEmpty>
        <CommandGroup heading={ql.length < 2 ? 'Works people look up' : 'Works'}>
          {works.map((p) => (
            <CommandItem key={p.id} value={`work ${p.id} ${p.t} ${p.d ?? ''}`} onSelect={() => pick(`project-${p.id}`, 'work')}>
              <Building2 className="text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <div className="truncate">{clean(p.t)}</div>
                <div className="text-[12px] text-muted-foreground">{placeText(p, 'en')} · {STATUS_WORDS[p.st]?.en}{p.c ? ` · ${crore(p.c)}` : ''}</div>
              </div>
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandGroup heading="Districts">
          {districtHits.slice(0, ql ? 8 : 6).map((d) => (
            <CommandItem key={d.slug} value={`district ${d.name} ${d.te}`} onSelect={() => pick(`district-${d.slug}`, 'district')}>
              <MapPin className="text-muted-foreground" />{d.name}<span lang="te" className="ml-2 text-muted-foreground">{d.te}</span>
            </CommandItem>
          ))}
        </CommandGroup>
        {docs.length ? (
          <CommandGroup heading="Papers">
            {docs.map((d: any) => (
              <CommandItem key={d.id} value={`paper ${d.title} ${d.publisher}`} onSelect={() => { track(EVENTS.SEARCH_RESULT_CLICK, { result_type: 'paper' }); close(false); window.open(d.url, '_blank', 'noopener') }}>
                <FileText className="text-muted-foreground" />
                <div className="min-w-0 flex-1"><div className="truncate">{clean(d.title)}</div><div className="text-[12px] text-muted-foreground">{d.publisher}</div></div>
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        <CommandGroup heading="Parts of the site">
          {pageHits.map((p) => (
            <CommandItem key={p.token} value={`page ${p.en} ${p.te} ${p.words}`} onSelect={() => pick(p.token, 'page')}>
              <p.icon className="text-muted-foreground" />{lang === 'te' ? <span lang="te">{p.te}</span> : p.en}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
