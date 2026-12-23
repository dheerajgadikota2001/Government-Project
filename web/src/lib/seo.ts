// Every page the site has, with the words and facts a machine needs before any script runs.
//
// WHY
// The site is a React app: without this, every address answers with an empty <div> until the
// script runs. Google runs scripts; most of the places people now ask do not. WhatsApp, Facebook and
// X link previews, Bing (and so Copilot), and the crawlers behind answer engines read the HTML only.
// A link to a project shared into a village WhatsApp group showed the same generic preview whichever
// page it pointed at. And a reader on a slow phone saw nothing at all until the code arrived.
//
// This module is read only at build time, by scripts/prerender.mjs. It is never part of the app's
// own download (it imports the whole register). The app shows the same words through titles.ts.
//
// RULES IT KEEPS
// Figures are the record's own, formatted the way the pages format them, never totalled or ranked
// beyond what the pages already show. Live data (tenders, the refresh log, the board) is not written
// here, because a copy frozen at build time would be shown as current: those pages carry their words
// only, and their live parts load in the browser.
import { districts, MERGED, type Project } from '@/lib/data'
import { byId, isAmrut, largest, paperOf, placeText, projects, todayDistricts, worksIn } from '@/lib/data-projects'
import { debtLines, departmentLines, factLines as rbiFactLines, incomeLines, outsideBudgetLines, periodLines, statesLines } from '@/lib/seo-hubs'
import claimsRaw from '@/data/claims.json'
import { CHECKS } from '@/lib/claim-checks'
import moneyRaw from '@/data/money.json'
import factsRaw from '@/data/statefacts.json'
import { clean, crore, croreTe, dateLong, lakhCrore, lakhCroreTe, dateTe, MONTHS, MONTHS_TE, num, PORTAL_WORDS, STATUS_WORDS, TYPE_WORDS, TODAY } from '@/lib/format'
import { events } from '@/lib/data-events'
import polavaramRaw from '@/data/polavaram.json'
import happenIndex from '@/data/happenings/index.json'
import editionsRaw from '@/data/editions.json'
import newsRaw from '@/data/news.json'
import { NEWER_EDITION } from '@/lib/data-facts'
import { ARG_PATHS, STATIC_PATHS } from '@/lib/route'
import { projectTab } from '@/lib/project-title'
import { placePoster } from '@/three/posters'
import { factLine } from '@/lib/space-facts'
import { PLACES } from '@/three/posters.gen'
import { deadlineRows, progressRows } from '@/lib/polavaram-rows'
import { docDescription, isPressSummit, docFacts, docRecs, docSiblings, docTab, docTitle, kindOf, summitDescription, summitFacts, summitName, summitReport, summits, summitTitle, type DocRec } from '@/lib/docs'
import { REPORTS, reportForSummit, type ReportEntry } from '@/lib/reports'
import { SPACE_COUNT, SPACE_OF } from '@/lib/space-sites'
import spaceRaw from '@/data/space.json'
import spaceNotesRaw from '@/data/space_notes.json'
import lenderRaw from '@/data/lender_reports.json'
import { CARD_NAME_MAX, CLAIM_Q, PAGE_WORDS, districtTitle, paperTitle, projectKey, projectQuestion, projectCardBase, projectQuestionTe, shortName, type Bi } from '@/lib/titles'

export const ORIGIN = 'https://apfactcheck.dheeco.com'
export { TODAY }

/** One line of the pre-rendered body: plain text, or text with a link. */
export type Line = { text: Bi; href?: string; external?: boolean }
/** What a page's share picture shows (the picture WhatsApp, Facebook and X put under a link). The build draws one picture
 *  per page and language from this: scripts/share-spec.mjs names the files, scripts/make_cards.py draws them. Every figure
 *  here is one the page's own lines already print, in the same words; a picture never says more than its page. */
export type Card =
  | {
      kind: 'project'
      /** The small label in the corner: the question the page answers. */
      tag: Bi
      title: Bi
      status: Bi
      /** Physical progress as printed, already formatted ("86.2"), or null when the paper prints none. */
      progress: string | null
      cost: Bi | null
      due: Bi | null
      place: Bi
      source: Bi
      /** The picture of the real place the work stands on (no file extension, no -n or -w), and the line printed under it. */
      poster: string | null
      posterLine: Bi | null
    }
  | { kind: 'place'; tag: Bi; title: Bi; line: Bi; source: Bi }

/** One short report a reader reads on its own: what happened, what it means for them, and the official paper it is from. */
export type Story = { kicker?: Bi; head: Bi; text: Bi; more?: Bi; source: Bi; href?: string; date?: string; when?: Bi }
/** A table as the page prints it (the app's NumTable): a header row, then rows. A cell may link to its paper. */
export type Table = { head: Bi[]; rows: ({ text: Bi; href?: string } | Bi)[][] }
/** A part of the page under its own heading, in the order the app shows it. `only` keeps a part to one language: the
 *  notice and Parliament lists are English titles as printed, and a Telugu page full of English reads as a poor page. */
export type Section = { heading: Bi; lede?: Bi; lines?: Line[]; stories?: Story[]; table?: Table; pictures?: { src: string; alt: Bi }[]; note?: Bi; only?: 'en' | 'te' }

export type PageOut = {
  /** The English address. The Telugu one is the same with /te in front. */
  path: string
  title: Bi
  /** The title in the tab, a search result and a link preview, when the heading is too long for those. */
  tabTitle?: Bi
  description: Bi
  /** Extra structured data nodes for this page (schema.org), beyond the page and breadcrumb ones. */
  ld?: object[]
  /** What the page is about (a place, for a district page): added to the page's own WebPage node. */
  about?: object
  /** A line a reader must see before the facts (a draft edition that no person has checked yet). */
  notice?: Bi
  /** A few facts or links under the heading, in the order a reader needs them. */
  lines: Line[]
  /** The rest of the page's readable content, under the page's own headings (9 Dec 2026). Before this, the plain HTML of
   *  Polavaram carried 133 words against the app's 4,757 and a district paper 77 against 1,902, so a crawler that does
   *  not run the app, and Google when its renderer skips a file, saw almost none of what the page says. */
  sections?: Section[]
  /** The closing line, when the page's figures are not all from government papers (a press summit). */
  note?: Bi
  /** The page's own share picture. Pages without one use the site's default picture. */
  card?: Card
  /** Breadcrumb trail above this page, for the structured data. */
  trail?: { name: Bi; path: string }[]
  /** Last change of what the page shows, for the sitemap. */
  lastmod: string
}

const same = (s: string): Bi => ({ en: s, te: s })
const P = (token: string, arg?: string) => (arg ? ARG_PATHS[token] + encodeURIComponent(arg) : STATIC_PATHS[token])

// The links every page carries at its foot, so a crawler that lands anywhere can reach everything.
const NAV: Line[] = [
  { text: { en: 'Projects', te: 'పనులు' }, href: P('projects') },
  { text: { en: 'My district', te: 'మా జిల్లా' }, href: P('districts') },
  { text: { en: 'District news', te: 'జిల్లా వార్తలు' }, href: P('news') },
  { text: { en: 'Money', te: 'డబ్బు' }, href: P('money') },
  { text: { en: 'Reports', te: 'నివేదికలు' }, href: P('reports') },
  { text: { en: 'Check a claim', te: 'నిజమేనా?' }, href: P('claims') },
  { text: { en: 'Government papers', te: 'ప్రభుత్వ పత్రాలు' }, href: P('papers') },
  { text: { en: 'Tenders', te: 'టెండర్లు' }, href: P('tenders') },
]
export const footerLinks = NAV
export const siteDescription: Bi = PAGE_WORDS.about.description

/** A description that fits a search result (about 160 characters). Whole sentences are kept and the last ones
 *  dropped, so it never stops inside a word or a name; only a first sentence longer than that is cut, at a
 *  word, with " …" (a space before it, so it cannot be read as a cut word). */
export const DESC_MAX = 158
export function fitDesc(t: string): string {
  const s = t.replace(/\s+/g, ' ').trim()
  if (s.length <= DESC_MAX) return s
  const parts = s.split(/(?<=(?:[a-z0-9)]|\p{Script=Telugu}){3}\.)\s+/u)
  let out = ''
  for (const p of parts) { const next = out ? `${out} ${p}` : p; if (next.length > DESC_MAX) break; out = next }
  // a sentence that ends after an abbreviation ("No.", "Dr.") is not split, and a kept part this short is not a description
  if (out.length >= 60) return out
  return s.slice(0, DESC_MAX - 2).replace(/[\s,;:.-]+\S*$/, '').replace(/[\s,;:.-]+$/, '') + ' …'
}

function staticPage(token: string, lines: Line[] = []): PageOut {
  const w = PAGE_WORDS[token]
  return { path: P(token), title: w.title, description: w.description, lines, lastmod: TODAY }
}

/* The Polavaram story */
// Polavaram's page tells its story in steps, chapters and questions, all from papers. None of it is in the plain HTML
// yet: a crawler sees the record's lines and nothing of why the cost, the progress and the date differ from paper to
// paper. These lines are the page's own sentences, with the paper each one cites linked. They are written only once
// the owner has signed the story off (status "reviewed" in web/data-inputs/polavaram_story_draft.json): the owner's
// rule is that the story goes live after that review, and the plain HTML reaches further than the page does.
const POLAVARAM_ID = 613
type PolStory = {
  story_status: string
  papers: Record<string, { short: string; url: string }>
  story: {
    steps: { date: string; source: string; text: Bi }[]
    chapters: { title: Bi; line?: Bi }[]
    questions: { q: Bi; a: Bi }[]
  }
}
const pol = polavaramRaw as unknown as PolStory
const monthOf = (ym: string): Bi => {
  const [y, m] = ym.split('-').map(Number)
  return m ? { en: `${MONTHS[m - 1]} ${y}`, te: `${y} ${MONTHS_TE[m - 1]}` } : same(String(y))
}
function polavaramLines(): Line[] {
  const out: Line[] = []
  if (pol.story_status !== 'reviewed') return out
  for (const s of pol.story.steps) {
    const when = monthOf(s.date), paper = pol.papers[s.source]
    out.push({ text: { en: `${when.en}: ${s.text.en}`, te: `${when.te}: ${s.text.te}` }, href: paper?.url, external: !!paper?.url })
  }
  for (const c of pol.story.chapters) if (c.line) out.push({ text: { en: `${c.title.en}. ${c.line.en}`, te: `${c.title.te}. ${c.line.te}` } })
  for (const q of pol.story.questions) out.push({ text: { en: `${q.q.en} ${q.a.en}`, te: `${q.q.te} ${q.a.te}` } })
  return out
}

// The "Every figure, from every paper" half of Polavaram's page, as plain HTML: progress, cost, dates, families, water and
// the newspaper reports, each table row with its paper. None of it is the story (that waits for review, above). The rows
// come from src/lib/polavaram-rows.ts, the same module the page draws from, and every other figure is read from
// polavaram.json here: nothing is copied from the page's own sentences, which name a month ("the August 2026 report")
// and would go stale here without anyone noticing.
type PolFigures = {
  papers: Record<string, { short: string; url?: string; date?: string }>
  cost_history: { date: string; value: number; label: string; label_te: string; scope: string; scope_te: string; src: string }[]
  money: { label: string; label_te: string; value: number; src: string }[]
  families: { total: number; resettled_by_2023_03: number; src: string; by_year: { year: string; year_te: string; n: number }[]; phase1: { date: string; n: number; label: string; label_te: string }[] }
  land: { needed: number; requested: number; acquired: number; pct_printed: number; src: string }
  water: { src: string; total_printed: number; rows: { paper: string; district: string; tmc: number }[] }
  press: { id: string; paper: string; date: string; url: string; summary: string; summary_te: string }[]
  press_read_on: string
}
const polF = polavaramRaw as unknown as PolFigures & Parameters<typeof progressRows>[0]
const day = (d: string): Bi => ({ en: dateLong(d), te: dateTe(d) })
const cell = (text: Bi, href?: string) => ({ text, href })
const paperCell = (src: string) => { const p = polF.papers[src]; return cell(same(p?.short ?? src), p?.url) }
const NEWS: Bi = { en: 'Newspaper says', te: 'పత్రిక చెప్పింది' }

function polavaramSections(): Section[] {
  const f = polF.families, l = polF.land, w = polF.water
  return [
    {
      heading: { en: 'How far along: it depends on what is counted', te: 'ఎంతవరకు వచ్చింది: ఏది లెక్కిస్తారో దాన్ని బట్టి' },
      lede: { en: 'The building works are much further along than the moving of families. These papers do not say how they measure progress, so read each row on its own.', te: 'నిర్మాణ పనులు కుటుంబాల తరలింపు కంటే చాలా ముందున్నాయి. ఈ పత్రాలు పురోగతిని ఎలా కొలుస్తాయో చెప్పవు, కాబట్టి ప్రతి వరుసను విడిగా చదవండి.' },
      table: {
        head: [{ en: 'Measure', te: 'కొలత' }, { en: 'Date', te: 'తేదీ' }, { en: 'Share', te: 'శాతం' }, { en: 'Paper', te: 'పత్రం' }],
        rows: progressRows(polF).map((r) => [r.measure, day(r.date), same(`${num(r.pct)}%`), cell(r.kind === 'press' ? { en: `${r.paper} (${NEWS.en})`, te: `${r.paper} (${NEWS.te})` } : same(r.paper), r.url)]),
      },
    },
    {
      heading: { en: 'What it costs: the cost has changed with each paper', te: 'ఖర్చు ఎంత: ప్రతి పత్రంతో వ్యయం మారింది' },
      lede: { en: 'Each row is a cost as one paper printed it. They cover different scopes and price years, so they are not added or compared as one series. A revised cost replaces the one before it.', te: 'ప్రతి వరుస ఒక పత్రం ముద్రించిన వ్యయం. అవి వేర్వేరు పరిధులు, వేర్వేరు ధరల సంవత్సరాలకు చెందినవి, అందుకే వాటిని కలపలేదు. సవరించిన వ్యయం ముందున్న వ్యయం స్థానంలో వస్తుంది.' },
      table: {
        head: [{ en: 'Date', te: 'తేదీ' }, { en: 'What happened', te: 'ఏం జరిగింది' }, { en: 'Scope', te: 'పరిధి' }, { en: 'Cost', te: 'వ్యయం' }, { en: 'Paper', te: 'పత్రం' }],
        rows: polF.cost_history.map((c) => [day(c.date), { en: c.label, te: c.label_te }, { en: c.scope, te: c.scope_te }, { en: crore(c.value), te: croreTe(c.value) }, paperCell(c.src)]),
      },
    },
    {
      heading: { en: 'Money spent and paid back', te: 'ఖర్చు, తిరిగి చెల్లింపు' },
      lede: { en: 'The state spends first. The Centre pays back the irrigation part.', te: 'ముందు రాష్ట్రం ఖర్చు చేస్తుంది. సాగునీటి భాగాన్ని కేంద్రం తిరిగి చెల్లిస్తుంది.' },
      lines: polF.money.map((m) => ({ text: { en: `${m.label}: ${crore(m.value)} (${polF.papers[m.src]?.short ?? m.src})`, te: `${m.label_te}: ${croreTe(m.value)} (${polF.papers[m.src]?.short ?? m.src})` }, href: polF.papers[m.src]?.url, external: true })),
    },
    {
      heading: { en: 'Every completion date a paper has given', te: 'పత్రాలు ఇచ్చిన ప్రతి పూర్తి తేదీ' },
      lede: { en: 'Each row is one paper: when it was printed, and the completion date it gave. The papers give the new date, rarely the reason.', te: 'ప్రతి వరుస ఒక పత్రం: అది ముద్రించిన తేదీ, అది ఇచ్చిన పూర్తి తేదీ. పత్రాలు కొత్త తేదీ ఇస్తాయి, కారణం అరుదుగా చెబుతాయి.' },
      table: {
        head: [{ en: 'Paper', te: 'పత్రం' }, { en: 'Printed', te: 'ముద్రించిన తేదీ' }, { en: 'Date given', te: 'ఇచ్చిన తేదీ' }, { en: 'Kind', te: 'రకం' }],
        rows: deadlineRows(polF).map((d) => [cell(d.paper, d.url), day(d.said), d.prec === 'year' ? same(d.target) : day(d.target), d.kind === 'press' ? NEWS : { en: 'Government record', te: 'ప్రభుత్వ రికార్డు' }]),
      },
    },
    {
      heading: { en: `Land and families: ${num(f.total, 0)} families have to move`, te: `భూమి, కుటుంబాలు: ${num(f.total, 0)} కుటుంబాలు తరలాల్సి ఉంది` },
      lede: { en: "The CAG counts the families, the land and the colonies from the department's own records, up to March 2023.", te: 'కుటుంబాలు, భూమి, కాలనీలను CAG శాఖ సొంత రికార్డుల నుంచి 2023 మార్చి వరకు లెక్కించింది.' },
      lines: [
        { text: { en: `${num(f.resettled_by_2023_03, 0)} of the ${num(f.total, 0)} families to be moved had been resettled by March 2023, as the CAG counts them.`, te: `2023 మార్చి నాటికి, తరలించాల్సిన ${num(f.total, 0)} కుటుంబాల్లో ${num(f.resettled_by_2023_03, 0)} కుటుంబాలకు పునరావాసం కల్పించారు, CAG లెక్క ప్రకారం.` }, href: polF.papers[f.src]?.url, external: true },
        ...f.by_year.map((r) => ({ text: { en: `Families resettled, ${r.year}: ${num(r.n, 0)}`, te: `పునరావాసం పొందిన కుటుంబాలు, ${r.year_te}: ${num(r.n, 0)}` } })),
        ...f.phase1.map((r) => ({ text: { en: `${r.label}, ${dateLong(r.date)}: ${num(r.n, 0)} families`, te: `${r.label_te}, ${dateTe(r.date)}: ${num(r.n, 0)} కుటుంబాలు` } })),
        { text: { en: `Land the project needs: ${num(l.needed, 0)} acres. Requested for acquisition: ${num(l.requested, 0)} acres. Acquired by March 2023: ${num(l.acquired, 0)} acres. The CAG prints ${num(l.pct_printed)}% of the land requested as acquired.`, te: `ప్రాజెక్టుకు కావాల్సిన భూమి: ${num(l.needed, 0)} ఎకరాలు. సేకరణకు కోరినది: ${num(l.requested, 0)} ఎకరాలు. 2023 మార్చి నాటికి సేకరించినది: ${num(l.acquired, 0)} ఎకరాలు. సేకరణకు కోరిన భూమిలో ${num(l.pct_printed)}% సేకరించినట్లు CAG ముద్రించింది.` }, href: polF.papers[l.src]?.url, external: true },
      ],
    },
    {
      heading: { en: 'Who gets the water: nine districts, once it is complete', te: 'నీరు ఎవరికి: పూర్తయ్యాక తొమ్మిది జిల్లాలకు' },
      lede: { en: `A Lok Sabha answer of 1 August 2024 lists the water each district is to get, in TMC (a thousand million cubic feet). These are amounts planned for when the project is complete.`, te: '2024 ఆగస్టు 1 నాటి లోక్‌సభ సమాధానం ప్రతి జిల్లాకు ఎంత నీరు రావాలో TMCలలో (వంద కోట్ల ఘనపుటడుగులు) చెబుతుంది. ఇవి ప్రాజెక్టు పూర్తయ్యాక వచ్చేలా ప్రణాళిక చేసిన పరిమాణాలు.' },
      table: { head: [{ en: 'District, as the answer spells it', te: 'జిల్లా, సమాధానంలో రాసినట్లు' }, same('TMC')], rows: w.rows.map((r) => [same(r.paper), same(num(r.tmc))]) },
      note: { en: `The answer prints a total of ${num(w.total_printed)} TMC for these nine districts.`, te: `ఈ తొమ్మిది జిల్లాలకు మొత్తం ${num(w.total_printed)} TMC అని సమాధానమే ముద్రించింది.` },
      lines: [{ text: same(polF.papers[w.src]?.short ?? w.src), href: polF.papers[w.src]?.url, external: true }],
    },
    {
      heading: { en: 'What newspapers have reported', te: 'పత్రికలు ఏం రాశాయి' },
      lede: { en: `Newspaper reports; the newest was read on ${dateLong(polF.press_read_on)}. Each is a claim, not a record: compare it with the government papers above. The summaries are ours, in plain words.`, te: `పత్రికల వార్తలు; తాజాది ${dateTe(polF.press_read_on)}న చదివాం. ప్రతిదీ ఒక మాట మాత్రమే, రికార్డు కాదు: పై ప్రభుత్వ పత్రాలతో పోల్చి చూడండి. సారాంశాలు మావి, సులువైన మాటల్లో.` },
      stories: polF.press.map((n): Story => ({ kicker: NEWS, head: { en: `${n.paper}, ${dateLong(n.date)}`, te: `${n.paper}, ${dateTe(n.date)}` }, text: { en: n.summary, te: n.summary_te }, source: { en: `Read the report in ${n.paper}`, te: `${n.paper}లో వార్త చదవండి` }, href: n.url, date: n.date, when: day(n.date) })),
    },
    {
      heading: { en: 'The papers this page uses', te: 'ఈ పేజీకి ఆధారమైన పత్రాలు' },
      lines: Object.values(polF.papers).sort((a, b) => String(b.date).localeCompare(String(a.date))).map((p) => ({ text: same(p.short), href: p.url, external: true })),
    },
  ]
}

// Each work's dated history, oldest first, as the page's "project road" shows it. A progress reading is rebuilt in
// Telugu from its own figures, as the page does. Any other event keeps the paper's English words on the English page;
// the Telugu page gets the date and the paper's link, so it does not fill up with English (seo-full-crawl, C1).
// AMRUT works are skipped: their list gives no date, and the page shows no road for them either.
const READING = /^([\d.]+)% physical progress/
const SPENT = /₹([\d,]+(?:\.\d+)?) crore spent/
const paperName = (doc: string) => (doc in PORTAL_WORDS ? PORTAL_WORDS[doc] : clean(doc))
function historyLines(p: Project): Line[] {
  const out: Line[] = []
  for (const e of events[String(p.id)] ?? []) {
    const t = clean(e.title), paper = paperName(e.doc), r = t.match(READING)
    const link = e.url ? { href: e.url, external: true } : {}
    if (r) {
      const sp = t.match(SPENT)
      const spent = sp ? Number(sp[1].replace(/,/g, '')) : null
      out.push({ text: {
        en: `${dateLong(e.date)}, ${paper}: ${r[1]}% physical progress${spent != null ? `, ${crore(spent)} spent so far` : ''}.`,
        te: `${dateTe(e.date)}, ${paper}: భౌతిక పురోగతి ${r[1]}%${spent != null ? `, ఇప్పటివరకు ${croreTe(spent)} ఖర్చు` : ''}.`,
      }, ...link })
    } else {
      out.push({ text: { en: `${dateLong(e.date)}: ${t} (${paper})`, te: `${dateTe(e.date)}: ఈ తేదీ ప్రభుత్వ పత్రం` }, ...link })
    }
  }
  return out
}

/* ------------------------------------------------------------------ one project */
/** The parts of a project page that only some projects have: Polavaram's story, the satellite pictures, Amaravati's accounts. */
function projectSections(id: number): Section[] | undefined {
  const out = id === POLAVARAM_ID ? polavaramSections() : []
  const pics = SPACE_OF[id] ? spaceSection(SPACE_OF[id], { en: 'Seen from space', te: 'అంతరిక్షం నుంచి' }, { text: { en: `All ${SPACE_COUNT} places seen from space`, te: `అంతరిక్షం నుంచి ${SPACE_COUNT} చోట్లు` }, href: P('report', 'satellite-pictures') }) : null
  if (pics) out.push(pics)
  if (id === AMARAVATI_ID) out.push(accountsSection())
  return out.length ? out : undefined
}
const AMARAVATI_ID = 4
function projectPage(p: Project): PageOut {
  const ty = TYPE_WORDS[p.ty], st = STATUS_WORDS[p.st]
  const shownName = p.cn ?? p.t
  const lines: Line[] = [
    { text: same(shownName) },
    ...(p.cn && p.cn !== p.t ? [{ text: { en: `Name as printed in the paper: ${p.t}`, te: `పత్రంలో ముద్రించిన పేరు: ${p.t}` } }] : []),
    { text: { en: `Kind of work: ${ty?.en ?? p.ty}`, te: `పని రకం: ${ty?.te ?? p.ty}` } },
    { text: { en: `Status in the record: ${st?.en ?? p.st}`, te: `రికార్డులో స్థితి: ${st?.te ?? p.st}` } },
    { text: { en: `Place: ${placeText(p, 'en')}`, te: `ప్రాంతం: ${placeText(p, 'te')}` } },
  ]
  if (p.c != null) lines.push({
    text: { en: `Cost as printed: ${crore(p.c)}. This is the estimate in that paper, not money spent.`, te: `ముద్రించిన వ్యయం: ${croreTe(p.c)}. ఇది ఆ పత్రంలోని అంచనా, ఖర్చు చేసిన డబ్బు కాదు.` },
    href: p.cu ?? undefined, external: true,
  })
  if (p.p != null) lines.push({ text: { en: `Physical progress as printed: ${num(p.p, 1)}%`, te: `ముద్రించిన భౌతిక పురోగతి: ${num(p.p, 1)}%` } })
  if (p.due) lines.push({ text: { en: `Expected completion as printed: ${dateLong(p.due)}`, te: `ముద్రించిన పూర్తి గడువు: ${dateTe(p.due)}` } })
  if (p.dept) lines.push({ text: { en: `Department: ${p.dept}`, te: `శాఖ: ${p.dept}` } })
  lines.push({ text: { en: `Paper: ${paperOf(p)}`, te: `పత్రం: ${paperOf(p)}` }, href: p.su ?? undefined, external: true })
  if (p.f && p.l) lines.push({ text: { en: `Papers on record from ${dateLong(p.f)} to ${dateLong(p.l)}`, te: `${dateTe(p.f)} నుంచి ${dateTe(p.l)} వరకు పత్రాలు రికార్డులో ఉన్నాయి` } })
  if (p.id === POLAVARAM_ID) lines.push(...polavaramLines())
  else if (!isAmrut(p)) lines.push(...historyLines(p))
  // Plain links out to the work's district and to a few works of the same kind there. Before 2 Nov 2026 a
  // project page linked only the site's menu, so 460 of 730 project pages had no plain link from any other
  // page and a crawler without JavaScript found them only through the sitemap.
  for (const name of todayDistricts(p)) {
    const d = districts.find((x) => x.name === name)
    if (!d) continue
    lines.push({ text: { en: `More works in ${d.name} district`, te: `${d.te} జిల్లాలో మరిన్ని పనులు` }, href: P('district', d.slug) })
    const near = worksIn(d.name).filter((q) => q.id !== p.id && !MERGED[q.id] && q.ty === p.ty).slice(0, 4)
    for (const q of near) { const k = projectKey(q); lines.push({ text: { en: k.en, te: k.te }, href: P('project', String(q.id)) }) }
  }
  const st2 = st ? `${st.en.toLowerCase()}` : p.st
  const started = p.st === 'tendered' || p.st === 'approved'
  const slug = SPACE_OF[p.id] ?? '', poster = placePoster(slug)
  const card: Card = {
    kind: 'project',
    tag: started ? { en: 'Has work started?', te: 'పనులు మొదలయ్యాయా?' } : { en: 'Is it finished?', te: 'పూర్తయిందా?' },
    // no bracket at the end (that tells two records of one name apart on the page), and the longest names are cut in the middle
    title: projectCardBase(p, CARD_NAME_MAX),
    status: st ?? same(p.st),
    progress: p.p != null ? num(p.p, 1) : null,
    cost: p.c != null ? { en: crore(p.c), te: croreTe(p.c) } : null,
    due: p.due ? { en: dateLong(p.due), te: dateTe(p.due) } : null,
    place: { en: placeText(p, 'en'), te: placeText(p, 'te') },
    source: same(paperOf(p)),
    poster: poster ?? null,
    posterLine: poster ? { en: `The place in 3D, from the satellite picture of ${dateLong(PLACES[slug].day)}. Contains modified Copernicus Sentinel data.`, te: `ఆ స్థలం 3Dలో, ${dateTe(PLACES[slug].day)} నాటి ఉపగ్రహ చిత్రం నుంచి. Contains modified Copernicus Sentinel data.` } : null,
  }
  return {
    card,
    path: P('project', String(p.id)),
    title: { en: projectQuestion(p), te: projectQuestionTe(p) },
    tabTitle: projectTab(p),
    // The description leads with the same words as the title (place and kind of work), not the whole printed
    // name: the printed name is on the page itself, and inside a description it pushed the status and cost past
    // the 160 characters a search result shows. Cut at a word, never inside one.
    description: {
      en: fitDesc(`${projectKey(p).en}: ${st2}, ${placeText(p, 'en')}.${p.c != null ? ` Cost as printed ${crore(p.c)}.` : ''} From ${paperOf(p)}, with the paper linked.`),
      te: fitDesc(`${projectKey(p).te}: ${st?.te ?? p.st}, ${placeText(p, 'te')}.${p.c != null ? ` ముద్రించిన వ్యయం ${croreTe(p.c)}.` : ''} ఆధారం: ${paperOf(p)}.`),
    },
    lines,
    sections: projectSections(p.id),
    trail: [{ name: PAGE_WORDS.projects.title, path: P('projects') }],
    lastmod: p.l && p.l <= TODAY ? p.l.slice(0, 10) : TODAY,
  }
}

/* ------------------------------------------------------------------ one district, and its paper */
function districtPage(d: (typeof districts)[number]): PageOut {
  const works = worksIn(d.name).filter((p) => !MERGED[p.id])
  const lines: Line[] = []
  if (d.hq) lines.push({ text: { en: `Headquarters: ${d.hq}`, te: `ముఖ్య పట్టణం: ${d.hq}` } })
  if (d.formed) lines.push({ text: { en: `Formed on ${dateLong(d.formed)} from ${d.from} district.`, te: `${dateTe(d.formed)}న ${d.from} జిల్లా నుంచి ఏర్పడింది.` } })
  lines.push({ text: { en: `Project records that name this district: ${works.length}`, te: `ఈ జిల్లా పేరున్న పనుల రికార్డులు: ${works.length}` } })
  // Every work, not the first twelve: this list is how a crawler without JavaScript reaches a project page.
  for (const p of works) lines.push({ text: { en: `${p.cn ?? p.t} (${STATUS_WORDS[p.st]?.en ?? p.st})`, te: `${p.cn ?? p.t} (${STATUS_WORDS[p.st]?.te ?? p.st})` }, href: P('project', String(p.id)) })
  lines.push({ text: { en: `${d.name} district paper`, te: `${d.te} జిల్లా పత్రిక` }, href: P('paper', d.slug) })
  return {
    card: {
      kind: 'place', tag: { en: 'District', te: 'జిల్లా' }, title: districtTitle(d),
      line: works.length
        ? { en: `${works.length} project records name this district.`, te: `ఈ జిల్లా పేరున్న పనుల రికార్డులు: ${works.length}.` }
        : { en: 'Facts and official notices for this district.', te: 'ఈ జిల్లా గణాంకాలు, అధికారిక నోటీసులు.' },
      source: { en: 'Government papers, each one linked', te: 'ప్రభుత్వ పత్రాలు, ప్రతిదీ లింక్‌తో' },
    },
    path: P('district', d.slug),
    title: districtTitle(d),
    description: {
      en: `${d.name} district, Andhra Pradesh: its project records, official notices and facts, each from a government paper.`,
      te: `${d.te} జిల్లా, ఆంధ్రప్రదేశ్: పనుల రికార్డులు, అధికారిక నోటీసులు, గణాంకాలు, అన్నీ ప్రభుత్వ పత్రాల నుంచే.`,
    },
    lines,
    trail: [{ name: PAGE_WORDS.districts.title, path: P('districts') }],
    lastmod: TODAY,
  }
}

// What a district paper says, as plain HTML (9 Dec 2026). Each district's file is written by
// scripts/build_district_happenings.py; the app loads only the one district a reader opens, and the build reads all of
// them here (esbuild bundles the matching files for this template import). The words are the page's own: the stories
// as written, the notice and Parliament sentences as the page builds them. Left out on purpose, as the page leaves them
// out: merit and selection lists (they carry people's names) and the names of members who asked in Parliament.
type HLead = { id?: string; kind?: string; kicker_en: string; kicker_te: string; head_en: string; head_te: string; en: string; te: string; mean_en?: string; mean_te?: string; date: string; source_en: string; source_te: string; url: string }
type HRow = { date: string; title: string; url: string }
type Happen = {
  lead: HLead[]
  standard: { houses: HLead; health: HLead; intern: HLead }
  feed: { jobs: (HRow & { posts: { label: string; value: number }[] })[]; lists: HRow[]; tenders: HRow[]; announcements: HRow[]; press: HRow[]; events: HRow[]; pib: (HRow & { ministry?: string | null })[]; parliament: (HRow & { starred: boolean; no: string; subject: string })[] }
  counts: { site: number; parliament: number; pib: number }
  host: string; none_reason_en?: string | null; none_reason_te?: string | null
  reads: { site_en: string; site_te: string; pib_en: string; pib_te: string; site_why_en?: string; site_why_te?: string; pib_why_en?: string; pib_why_te?: string }
}
const HAPPEN: Record<string, Happen | null> = Object.fromEntries(await Promise.all(districts.map(async (d) =>
  [d.slug, await import(`../data/happenings/${d.slug}.json`).then((m) => m.default as Happen, () => null)] as const)))
const HW = (happenIndex as unknown as { window: { to: string; from_en: string; to_en: string; from_te: string; to_te: string } }).window
const EDITION = editionsRaw as unknown as { name_en: string; name_te: string; edition: number; date: string; status: string }

// The paper page writes its dates day first in both languages ("28 September 2026", "28 సెప్టెంబర్ 2026"; Paper.tsx dEn/dTe).
const paperDay = (s: string): Bi => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return { en: `${d} ${MONTHS[m - 1]} ${y}`, te: `${d} ${MONTHS_TE[m - 1]} ${y}` } }
const leadStory = (it: HLead): Story => ({
  kicker: { en: it.kicker_en, te: it.kicker_te }, head: { en: it.head_en, te: it.head_te }, text: { en: it.en, te: it.te },
  more: it.mean_en && it.mean_te ? { en: it.mean_en, te: it.mean_te } : undefined,
  source: { en: it.source_en, te: it.source_te }, href: it.url, date: it.date, when: paperDay(it.date),
})
const rowLine = (r: HRow, extra = ''): Line => ({ text: same(`${paperDay(r.date).en}: ${r.title}${extra}`), href: r.url, external: true })

function paperSections(d: (typeof districts)[number]): Section[] {
  const h = HAPPEN[d.slug]
  if (!h) return []
  const f = h.feed
  const rd = h.reads
  const std = [h.standard.houses, h.standard.health, h.standard.intern].filter(Boolean)
  const out: Section[] = [{
    heading: { en: 'What is happening in our district', te: 'మన జిల్లాలో జరుగుతున్నవి' },
    lede: h.lead.length === 0 && h.none_reason_en && h.none_reason_te ? { en: h.none_reason_en, te: h.none_reason_te } : undefined,
    stories: [...h.lead, ...std].map(leadStory),
  }]
  const site = h.counts.site
  out.push({
    heading: { en: 'Collectorate notices: jobs, tenders', te: 'కలెక్టరేట్ నోటీసులు: ఉద్యోగాలు, టెండర్లు' },
    lede: site === 0
      ? { en: `From ${HW.from_en} to ${rd.site_en}, the ${d.name} collectorate website posted no new notice.`, te: `${HW.from_te} నుంచి ${rd.site_te} వరకు ${d.te} కలెక్టరేట్ వెబ్‌సైట్‌లో కొత్త నోటీసు ఏదీ రాలేదు.` }
      : { en: `From ${HW.from_en} to ${rd.site_en}, the ${d.name} collectorate website posted ${site} notices.${f.press.length ? '' : ' It posted no press release in this period.'} Titles are shown exactly as the office printed them.`,
          te: `${HW.from_te} నుంచి ${rd.site_te} వరకు ${d.te} కలెక్టరేట్ వెబ్‌సైట్‌లో ${site} నోటీసులు వచ్చాయి.${f.press.length ? '' : ' ఈ కాలంలో పత్రికా ప్రకటన ఒక్కటీ లేదు.'} శీర్షికలు కార్యాలయం ముద్రించినట్టే (చాలావరకు ఆంగ్లంలో) ఉంచాం.` },
    lines: [{ text: same(h.host), href: `https://${h.host}`, external: true }],
    note: { en: `Read on ${rd.site_en}.${rd.site_why_en ? ` Since then ${rd.site_why_en}.` : ''}`, te: `${rd.site_te}న చదివాం.${rd.site_why_te ? ` ఆ తర్వాత ${rd.site_why_te}.` : ''}` },
  })
  // The page opens the newest SHOWN of each list and folds the rest behind "Show all" (Paper.tsx Collapse). The plain
  // HTML prints the same rows, so it never says more than the page shows (test_never_blank); a busy collectorate
  // (West Godavari posted 100 press releases in seven weeks) would otherwise outweigh the page itself.
  const SHOWN = 5
  const notices = [
    ...f.press.slice(0, SHOWN).map((r) => rowLine(r, ' (press release)')),
    ...f.jobs.slice(0, SHOWN).map((r) => rowLine(r, r.posts.length ? ` (${r.posts.map((p) => `${p.label}: ${p.value} posts`).join(', ')})` : ' (job notification)')),
    ...f.tenders.slice(0, SHOWN).map((r) => rowLine(r, ' (tender)')),
    ...f.announcements.slice(0, SHOWN).map((r) => rowLine(r, ' (announcement)')),
    ...f.events.slice(0, SHOWN).map((r) => rowLine(r, ' (event)')),
  ]
  // Merit and selection lists are counted and the newest linked on the collectorate site, never listed: they carry names.
  if (f.lists?.length) notices.push({ text: same(`${f.lists.length} merit and selection lists were published. They carry people's names, so we do not show them here. The newest is dated ${paperDay(f.lists[0].date).en}.`), href: f.lists[0].url, external: true })
  if (notices.length) out.push({ heading: { en: `${d.name} collectorate: the notices`, te: '' }, only: 'en', lines: notices, note: f.jobs.length ? same('Before you apply: these may be old notices whose dates have passed. Ask the office which posts are open today.') : undefined })
  out.push({
    heading: { en: 'Parliament and the Centre on our district', te: 'పార్లమెంటు, కేంద్రం మాటల్లో మన జిల్లా' },
    lede: {
      en: `In the Lok Sabha session from 20 July to 12 August 2026, ${h.counts.parliament} answers named ${d.name}. ${f.pib.length} Press Information Bureau releases named the district (PIB read on ${rd.pib_en}${rd.pib_why_en ? `; since then ${rd.pib_why_en}` : ''}). We do not print the names of the members who asked.`,
      te: `20 జూలై నుంచి 12 ఆగస్టు 2026 వరకు జరిగిన లోక్‌సభ సమావేశాల్లో ${h.counts.parliament} జవాబుల్లో ${d.te} పేరు వచ్చింది. ${f.pib.length} కేంద్ర ప్రభుత్వ (PIB) ప్రకటనల్లో మన జిల్లా పేరు ఉంది (PIB ${rd.pib_te}న చదివాం${rd.pib_why_te ? `; ఆ తర్వాత ${rd.pib_why_te}` : ''}). ప్రశ్న అడిగిన సభ్యుల పేర్లు ఇక్కడ వేయడం లేదు.`,
    },
  })
  const centre = [
    ...f.parliament.slice(0, 6).map((r): Line => ({ text: same(`${paperDay(r.date).en}: ${r.subject} (Lok Sabha, ${r.starred ? 'starred' : 'unstarred'} question ${r.no})`), href: r.url, external: true })),
    ...f.pib.slice(0, SHOWN).map((r) => rowLine(r, ` (Press Information Bureau${r.ministry ? `, ${r.ministry}` : ''})`)),
  ]
  if (centre.length) out.push({ heading: { en: `Lok Sabha answers and central releases that name ${d.name}`, te: '' }, only: 'en', lines: centre })
  return out
}

// The statewide news page (/news, pages/News.tsx): the same items in the same order. The page prints the newest 30 in
// full and the rest as dated headlines that open in place; the plain HTML prints the 30 in full and the rest as dated
// headlines linking to their district paper, where each is printed in full. That keeps the first paint light on a slow
// phone, and each report's full text in one place for a crawler.
type NewsItem = HLead & { id: string; d: string[]; page?: string; all?: boolean }
type AirHeadline = { date: string; title: string; url: string; d: string[] }
type NewsNotice = { date: string; title: string; url: string; kind: 'press' | 'job' | 'tender' | 'announcement' | 'event'; d: string[] }
const NEWS_DATA = newsRaw as unknown as { items: NewsItem[]; latest: NewsNotice[]; air: { read_on: string; items: AirHeadline[] } }
const NEWS_FULL = 30
const NOTICES_OPEN = 6 // News.tsx NOTICES_OPEN
const AIR_OPEN = 6 // News.tsx AIR_OPEN
const NOTICE_KIND = { press: ['press release', 'పత్రికా ప్రకటన'], job: ['jobs', 'ఉద్యోగాలు'], tender: ['tender', 'టెండర్'], announcement: ['announcement', 'ప్రకటన'], event: ['event', 'కార్యక్రమం'] } as const
function newsSections(): Section[] {
  const placeOf = (it: NewsItem): Bi => {
    if (!it.d.length || it.all) return { en: 'Whole state', te: 'రాష్ట్రమంతా' }
    const ds = it.d.map((s) => districts.find((x) => x.slug === s)).filter((x): x is (typeof districts)[number] => !!x)
    return { en: ds.map((x) => `${x.name} district`).join(', '), te: ds.map((x) => `${x.te} జిల్లా`).join(', ') }
  }
  const full = NEWS_DATA.items.slice(0, NEWS_FULL), rest = NEWS_DATA.items.slice(NEWS_FULL)
  const out: Section[] = []
  // News.tsx shows the newest collectorate notices first and opens the newest NOTICES_OPEN; the plain HTML prints the
  // same ones, so it never says more than the page shows (test_never_blank). Every notice is on its district paper too.
  if (NEWS_DATA.latest?.length) out.push({
    heading: { en: 'Newest notices from collectorate websites', te: 'కలెక్టరేట్ వెబ్‌సైట్లలో తాజా నోటీసులు' },
    lede: { en: 'Titles exactly as the office printed them. Each opens on the official site.', te: 'శీర్షికలు కార్యాలయం ముద్రించినట్టే ఉంచాం. ప్రతిదీ అధికారిక సైట్‌లో తెరుచుకుంటుంది.' },
    lines: NEWS_DATA.latest.slice(0, NOTICES_OPEN).map((n): Line => {
      const ds = n.d.map((s) => districts.find((x) => x.slug === s)).filter((x): x is (typeof districts)[number] => !!x)
      const dd = paperDay(n.date), [ken, kte] = NOTICE_KIND[n.kind]
      return { text: { en: `${dd.en}, ${ds.map((x) => x.name).join(', ')} (${ken}): ${n.title}`, te: `${dd.te}, ${ds.map((x) => x.te).join(', ')} (${kte}): ${n.title}` }, href: n.url, external: true }
    }),
  })
  if (NEWS_DATA.air?.items.length) out.push({
    heading: { en: 'Headlines from News On AIR', te: 'న్యూస్ ఆన్ ఎయిర్ శీర్షికలు' },
    lede: { en: 'The central government’s broadcaster, Akashvani. Headlines are its own words. We keep every one that names Andhra Pradesh or a place in it, whatever the subject.', te: 'ఇది కేంద్ర ప్రభుత్వ ప్రసార సంస్థ, ఆకాశవాణి. శీర్షికలు వారి మాటలే, ఆంగ్లంలో ఉంటాయి. ఆంధ్రప్రదేశ్ పేరు, లేదా ఇక్కడి ఊరి పేరు ఉన్న ప్రతి శీర్షికనూ, విషయం ఏదైనా, ఉంచుతాం.' },
    lines: NEWS_DATA.air.items.slice(0, AIR_OPEN).map((n): Line => { const dd = paperDay(n.date); return { text: { en: `${dd.en}: ${n.title}`, te: `${dd.te}: ${n.title}` }, href: n.url, external: true } }),
  })
  out.push({
    heading: { en: 'The newest items', te: 'తాజా అంశాలు' },
    stories: full.map((it) => { const st = leadStory(it), pl = placeOf(it); return { ...st, kicker: { en: `${st.kicker!.en} · ${pl.en}`, te: `${st.kicker!.te} · ${pl.te}` } } }),
  })
  if (rest.length) out.push({
    heading: { en: 'Earlier items', te: 'ఇంతకు ముందు అంశాలు' },
    lede: { en: 'A district’s item is also printed in full on its district paper.', te: 'జిల్లా అంశం దాని జిల్లా పత్రికలోనూ పూర్తిగా ఉంది.' },
    lines: rest.map((it) => { const pl = placeOf(it), dd = paperDay(it.date); return { text: { en: `${dd.en}, ${pl.en}: ${it.head_en}`, te: `${dd.te}, ${pl.te}: ${it.head_te}` }, ...(it.d.length && !it.all ? { href: P('paper', it.d[0]) } : { href: it.url, external: true }) } }),
  })
  out.push({
    heading: { en: 'Every district paper', te: 'ప్రతి జిల్లా పత్రిక' },
    lines: districts.map((d) => ({ text: paperTitle(d), href: P('paper', d.slug) })),
  })
  return out
}

function paperPage(d: (typeof districts)[number]): PageOut {
  return {
    card: {
      kind: 'place', tag: { en: 'Daily district page', te: 'రోజువారీ జిల్లా పేజీ' }, title: paperTitle(d),
      line: { en: 'Official notices, water, works and welfare, each with its source.', te: 'అధికారిక నోటీసులు, నీరు, పనులు, సంక్షేమం, ప్రతిదీ మూలంతో.' },
      source: { en: 'Government notices, each one linked', te: 'ప్రభుత్వ నోటీసులు, ప్రతిదీ లింక్‌తో' },
    },
    path: P('paper', d.slug),
    title: paperTitle(d),
    description: {
      en: `A daily page for ${d.name} district: official notices, water, works and welfare, each with the government source it came from. Can be read aloud.`,
      te: `${d.te} జిల్లాకు రోజువారీ పేజీ: అధికారిక నోటీసులు, నీరు, పనులు, సంక్షేమం, ప్రతిదీ ప్రభుత్వ మూలంతో. వినవచ్చు కూడా.`,
    },
    // The page shows this note while the edition is a draft; the plain HTML says the same (Paper.tsx, the non-preview line).
    notice: EDITION.status === 'draft' ? { en: 'A person has not yet checked this edition line by line. Every item names its official source.', te: 'ఈ సంచికను ఇంకా ఒక వ్యక్తి లైన్ లైన్‌గా సరిచూడలేదు. ప్రతి అంశం తన అధికారిక మూలాన్ని చూపుతుంది.' } : undefined,
    lines: [
      { text: { en: `${EDITION.name_en}, edition ${EDITION.edition}. Government papers only, no opinions. ${HW.from_en} to ${HW.to_en}.`, te: `${EDITION.name_te}, సంచిక ${EDITION.edition}. ప్రభుత్వ పత్రాలే, అభిప్రాయాలు కాదు. ${HW.from_te} నుంచి ${HW.to_te} వరకు.` } },
      { text: { en: `${d.name} district: projects and facts`, te: `${d.te} జిల్లా: పనులు, గణాంకాలు` }, href: P('district', d.slug) },
      { text: { en: `News from all ${districts.length} districts`, te: `మొత్తం ${districts.length} జిల్లాల వార్తలు` }, href: P('news') },
    ],
    sections: paperSections(d),
    trail: [{ name: districtTitle(d), path: P('district', d.slug) }],
    // The newest thing the page says, not the build day: a crawler that sees a new date with nothing new stops trusting it.
    lastmod: HW.to <= TODAY ? HW.to : TODAY,
  }
}

/* ------------------------------------------------------------------ one claim */
type Claim = {
  slug: string; question: string
  claims: { date: string; document: string; url: string; quote: string }[]
  record: { source: string; document: string; document_url?: string; figure: number; as_of?: string }[]
}
const claims = claimsRaw as unknown as Claim[]

function claimPage(c: Claim): PageOut {
  const q = CLAIM_Q[c.slug] ?? same(c.question)
  // The page's own words, from the same module the page reads: the short answer first (what a search result or an
  // answer engine quotes), then the claim and the record, then why they differ. Before 13 Nov 2026 only the middle
  // part was here, so a crawler saw two figures and no reason.
  const check = CHECKS.find((x) => x.slug === c.slug)
  const lines: Line[] = check ? [{ text: check.answer }] : []
  for (const k of c.claims) lines.push({ text: { en: `Said on ${dateLong(k.date)}, in ${k.document}: “${k.quote}”`, te: `${dateTe(k.date)}న, ${k.document}లో: “${k.quote}”` }, href: k.url, external: true })
  for (const r of c.record) lines.push({ text: { en: `${r.source}, ${r.document}: ${crore(r.figure, 0)}`, te: `${r.source}, ${r.document}: ${croreTe(r.figure, 0)}` }, href: r.document_url, external: true })
  if (check) {
    lines.push({ text: { en: `Why they differ: ${check.why.en}`, te: `ఎందుకు వేరుగా ఉన్నాయి: ${check.why.te}` } })
    lines.push({ text: { en: `${check.paperNote.en} The status describes the numbers, not the people.`, te: `${check.paperNote.te} స్థితి అంకెల గురించే, మనుషుల గురించి కాదు.` } })
  }
  return {
    path: P('claim', c.slug),
    title: q,
    description: {
      en: `${q.en} What was said, and what the RBI and the state's accounts print for the same day, with every source linked.`,
      te: `${q.te} ఏం చెప్పారు, అదే రోజుకు ఆర్బీఐ, రాష్ట్ర లెక్కలు ఏం ముద్రించాయి: ప్రతి మూలానికి లింకుతో.`,
    },
    lines,
    trail: [{ name: PAGE_WORDS.claims.title, path: P('claims') }],
    lastmod: TODAY,
  }
}

/* ------------------------------------------------------------------ one government paper, one investment summit */
const factLines = (facts: ReturnType<typeof docFacts>): Line[] =>
  facts.map((f) => ({ text: { en: `${f.label.en}: ${f.value.en}`, te: `${f.label.te}: ${f.value.te}` }, href: f.href, external: f.external }))

function docPage(d: DocRec): PageOut {
  const k = kindOf(d)
  const lines: Line[] = [...factLines(docFacts(d)), { text: k.what }]
  for (const s of docSiblings(d)) lines.push({ text: same(s.title), href: P('doc', s.slug) })
  const t = docTitle(d)
  return {
    card: {
      kind: 'place', tag: { en: k.en, te: k.te }, title: same(shortName(d.title, 52)),
      line: { en: d.period ? `${d.publisher || 'Government paper'}, ${d.period}.` : `${d.publisher || 'Government paper'}.`, te: d.period ? `${d.publisher || 'ప్రభుత్వ పత్రం'}, ${d.period}.` : `${d.publisher || 'ప్రభుత్వ పత్రం'}.` },
      source: same(d.publisher || 'Government of Andhra Pradesh'),
    },
    path: P('doc', d.slug),
    title: t,
    tabTitle: docTab(d),
    description: docDescription(d),
    ld: [{
      '@type': 'Report',
      name: t.en,
      url: ORIGIN + P('doc', d.slug),
      sameAs: d.url,
      about: 'Andhra Pradesh',
      ...(d.publisher ? { publisher: { '@type': 'Organization', name: d.publisher } } : {}),
      ...(d.date ? { datePublished: d.date } : {}),
      inLanguage: d.language === 'Telugu' ? 'te' : 'en',
    }],
    lines,
    trail: [{ name: PAGE_WORDS.papers.title, path: P('papers') }],
    lastmod: d.checked && d.checked <= TODAY ? d.checked.slice(0, 10) : d.date && d.date <= TODAY ? d.date.slice(0, 10) : TODAY,
  }
}

/** The reported figures of a summit, in the same words the page prints, for crawlers and answer engines. */
function summitReportLines(key: string): Line[] {
  const x = summitReport(key)
  if (!x) return []
  const R = new Map(x.reports.map((r) => [r.id, r]))
  const lines: Line[] = [{ text: x.headline }, { text: x.official_check }]
  for (const g of x.groups) {
    const fs = x.figures.filter((f) => f.group === g.id)
    if (!fs.length) continue
    lines.push({ text: { en: `${g.label.en}: ${fs.map((f) => `${R.get(f.report)!.outlet}, ${f.words.en}`).join('; ')}. ${g.note.en}`, te: `${g.label.te}: ${fs.map((f) => `${R.get(f.report)!.outlet}, ${f.words.te}`).join('; ')}. ${g.note.te}` } })
  }
  for (const st of x.pipeline) if (st.readings.length)
    lines.push({ text: { en: `${st.label.en}: ${st.readings.map((r) => `${r.words.en} (${R.get(r.report)!.outlet})`).join('; ')}`, te: `${st.label.te}: ${st.readings.map((r) => `${r.words.te} (${R.get(r.report)!.outlet})`).join('; ')}` } })
  for (const c of x.companies) lines.push({ text: { en: `${c.name}: ${c.crore >= 1e5 ? `₹${num(c.crore / 1e5)} lakh crore` : crore(c.crore, 0)}${c.jobs ? `, ${num(c.jobs, 0)} jobs` : ''}${c.place ? `, ${c.place}` : ''}, ${c.day ? `Day ${c.day}` : 'day not stated'}, as ${R.get(c.report)!.outlet} reported`, te: `${c.name}: ${c.crore >= 1e5 ? `₹${num(c.crore / 1e5)} లక్షల కోట్లు` : croreTe(c.crore, 0)}${c.jobs ? `, ${num(c.jobs, 0)} ఉద్యోగాలు` : ''}${c.place ? `, ${c.place}` : ''}, ${c.day ? `${c.day}వ రోజు` : 'రోజు చెప్పలేదు'}, ${R.get(c.report)!.outlet} నివేదిక ప్రకారం` } })
  for (const w of x.watch) lines.push({ text: w })
  for (const r of x.reports) lines.push({ text: same(`${r.outlet}, ${r.date ?? 'date not printed'}: “${r.quote}”`), href: r.url, external: true })
  return lines
}

/** The full report's own lines, beyond the summit page's: the sector splits, the places named and the differences. */
function reportExtraLines(key: string): Line[] {
  const x = summitReport(key)
  if (!x) return []
  const R = new Map(x.reports.map((r) => [r.id, r]))
  const lines: Line[] = []
  for (const sc of x.sectors ?? [])
    lines.push({ text: { en: `${sc.label.en}: ${sc.rows.map((r) => `${r.name.en}, ${r.words.en}`).join('; ')}. ${sc.note.en}`, te: `${sc.label.te}: ${sc.rows.map((r) => `${r.name.te}, ${r.words.te}`).join('; ')}. ${sc.note.te}` } })
  for (const d of x.differences ?? [])
    lines.push({ text: { en: `${d.subject.en}: ${d.readings.map((r) => `${r.words.en} (${R.get(r.report)!.outlet})`).join('; ')}. ${d.note.en}`, te: `${d.subject.te}: ${d.readings.map((r) => `${r.words.te} (${R.get(r.report)!.outlet})`).join('; ')}. ${d.note.te}` } })
  for (const n of [...(x.companies_notes ?? []), ...(x.not_read ?? [])]) lines.push({ text: n })
  return lines
}

/* The satellite pictures (components/space-compare.tsx): the first and the newest picture of a place, and our words. */
type SpaceNote = { slug: string; project: number; name: Bi; where: Bi; then: Bi; now: Bi; ask?: Bi }
const SPACE_NOTES = (spaceNotesRaw as unknown as { sites: SpaceNote[] }).sites
const SPACE_PICS = (spaceRaw as unknown as { sites: Record<string, { pictures: { date: string; file: string }[] }> }).sites
const SPACE_CREDIT: Bi = {
  en: 'Contains modified Copernicus Sentinel data, 2017 to 2026. The words are our own reading of the pictures.',
  te: 'కోపర్నికస్ సెంటినెల్ డేటా ఆధారంగా, 2017 నుంచి 2026. మాటలు చిత్రాలపై మా పరిశీలన.',
}
function spaceSection(slug: string, heading?: Bi, ...more: Line[]): Section | null {
  const n = SPACE_NOTES.find((x) => x.slug === slug), pics = SPACE_PICS[slug]?.pictures
  if (!n || !pics?.length) return null
  const a = pics[0], b = pics[pics.length - 1]
  const alt = (d: string): Bi => ({ en: `${n.name.en} from space, ${dateLong(d)}`, te: `${n.name.te}, అంతరిక్షం నుంచి, ${dateTe(d)}` })
  return {
    heading: heading ?? n.name, lede: n.where,
    pictures: [a, b].map((x) => ({ src: `/space/${x.file}`, alt: alt(x.date) })),
    lines: [
      { text: { en: `${dateLong(a.date)}: ${n.then.en}`, te: `${dateTe(a.date)}: ${n.then.te}` } },
      { text: { en: `${dateLong(b.date)}: ${n.now.en}`, te: `${dateTe(b.date)}: ${n.now.te}` } },
      ...(n.ask ? [{ text: n.ask }] : []), ...more,
    ],
    note: SPACE_CREDIT,
  }
}

/* The World Bank report (pages/LenderReport.tsx): the same parts in the same order, every figure with its paper. */
type LMoney = { what: Bi; value: Bi; page: number; note?: Bi }
const LENDER = lenderRaw as unknown as {
  papers: { id: string; title: string; publisher: string; date: string; url: string }[]
  programmes: { key: string; paper: string; project: string; short: Bi; about: Bi; ran: Bi; rating: { value: Bi; what: Bi }; answer: Bi; money: LMoney[]
    results: { what: Bi; before?: Bi; target: Bi | null; reached: Bi }[]; reasons_title?: Bi; reasons?: { text: Bi }[]; note?: Bi }[]
  accounts: { paper: string; covers: Bi; flow: LMoney[]; all: { value: Bi; paid: Bi }; contracts: { rows: { what: Bi; company: string; value: string; paid: string }[] }[] }
  not_found: Bi[]
}
const lenderPaper = (id: string): Line => { const p = LENDER.papers.find((x) => x.id === id)!; return { text: { en: `Paper: ${p.publisher}. ${p.title}, ${dateLong(p.date)}`, te: `పత్రం: ${p.publisher}. ${p.title}, ${dateTe(p.date)}` }, href: p.url, external: true } }
const moneyLine = (m: LMoney): Line => ({ text: { en: `${m.what.en}: ${m.value.en}.${m.note ? ` ${m.note.en}` : ''}`, te: `${m.what.te}: ${m.value.te}.${m.note ? ` ${m.note.te}` : ''}` } })
function accountsSection(): Section {
  const a = LENDER.accounts
  return {
    heading: { en: 'Amaravati’s audited accounts, contract by contract', te: 'అమరావతి ఆడిట్ లెక్కలు, కాంట్రాక్టు వారీగా' }, lede: a.covers,
    lines: [...a.flow.map(moneyLine),
      { text: { en: `All contracts, as printed: ${a.all.value.en} signed, ${a.all.paid.en} paid by 31 March 2026.`, te: `అన్ని కాంట్రాక్టులు, ముద్రించినట్టే: ఒప్పుకున్నది ${a.all.value.te}, 31 మార్చి 2026 నాటికి చెల్లించింది ${a.all.paid.te}.` } },
      lenderPaper(a.paper)],
    table: {
      head: [{ en: 'Work', te: 'పని' }, { en: 'Company', te: 'కంపెనీ' }, { en: 'Contract, ₹ crore', te: 'కాంట్రాక్టు, ₹ కోట్లు' }, { en: 'Paid by 31 March 2026, ₹ crore', te: '31 మార్చి 2026 నాటికి చెల్లించింది, ₹ కోట్లు' }],
      rows: a.contracts.flatMap((c) => c.rows.map((x) => [x.what, same(x.company), same(x.value), same(x.paid)])),
    },
  }
}
function lenderSections(): Section[] {
  return [
    ...LENDER.programmes.map((p): Section => ({
      heading: p.short, lede: { en: `${p.about.en} ${p.ran.en}`, te: `${p.about.te} ${p.ran.te}` },
      lines: [
        { text: p.answer },
        { text: { en: `Rating: ${p.rating.value.en}. ${p.rating.what.en}.`, te: `రేటింగ్: ${p.rating.value.te}. ${p.rating.what.te}.` } },
        ...p.money.map(moneyLine),
        ...p.results.map((x): Line => ({ text: {
          en: `${x.what.en}: ${x.before ? `${x.before.en} before; ` : ''}${x.target ? `target ${x.target.en}; ` : ''}reached ${x.reached.en}.`,
          te: `${x.what.te}: ${x.before ? `ముందు ${x.before.te}; ` : ''}${x.target ? `లక్ష్యం ${x.target.te}; ` : ''}జరిగింది ${x.reached.te}.` } })),
        ...(p.reasons ?? []).map((x): Line => ({ text: { en: `${p.reasons_title!.en}: ${x.text.en}`, te: `${p.reasons_title!.te}: ${x.text.te}` } })),
        ...(p.note ? [{ text: p.note }] : []),
        lenderPaper(p.paper),
      ],
    })),
    accountsSection(),
    { heading: { en: 'What we could not find', te: 'మాకు దొరకనివి' }, lines: LENDER.not_found.map((text) => ({ text })) },
  ]
}

function reportPage(r: ReportEntry): PageOut {
  const lastmod = [r.published, r.checked].filter((d) => d <= TODAY).sort().pop() ?? TODAY
  const trail = [{ name: PAGE_WORDS.reports.title, path: P('reports') }]
  const ld = [{ '@type': 'Report', name: r.title.en, url: ORIGIN + P('report', r.slug), about: 'Andhra Pradesh, India', datePublished: r.published, dateModified: r.checked, inLanguage: ['en', 'te'] }]
  if (r.kind === 'space') return {
    card: { kind: 'place', tag: { en: 'Report', te: 'నివేదిక' }, title: r.title,
      line: { en: 'Slide between two winters and see what changed on the ground.', te: 'రెండు చలికాలాల మధ్య జరిపి, నేల మీద ఏం మారిందో చూడండి.' },
      source: { en: 'Copernicus Sentinel-2 satellite pictures, dated', te: 'కోపర్నికస్ సెంటినెల్-2 ఉపగ్రహ చిత్రాలు, తేదీలతో' } },
    note: r.missing, path: P('report', r.slug), title: r.title, description: r.meta, ld, trail, lastmod,
    lines: [{ text: r.description }],
    sections: SPACE_NOTES.map((n) => spaceSection(n.slug, undefined, ...[factLine(n.slug)].flatMap((t) => (t ? [{ text: t }] : [])), { text: { en: `What the papers say about ${n.name.en}`, te: `${n.name.te} గురించి పత్రాలు ఏం చెబుతున్నాయి` }, href: P('project', String(n.project)) })).filter((x): x is Section => !!x),
  }
  if (r.kind === 'lenders') return {
    card: { kind: 'place', tag: { en: 'Report', te: 'నివేదిక' }, title: r.title,
      line: { en: `${r.card[0].amount.en} ${r.card[0].what.en}.`, te: `${r.card[0].amount.te} ${r.card[0].what.te}.` },
      source: { en: 'The World Bank’s own papers, each one linked', te: 'ప్రపంచ బ్యాంకు సొంత పత్రాలు, ప్రతిదీ లింక్‌తో' } },
    note: r.missing, path: P('report', r.slug), title: r.title, description: r.meta, ld, trail, lastmod,
    lines: [{ text: r.description }, ...r.card.map((f): Line => ({ text: { en: `${f.amount.en} ${f.what.en}`, te: `${f.amount.te} ${f.what.te}` } }))],
    sections: lenderSections(),
  }
  const key = r.summit!
  const s = summits.find((x) => x.key === key)
  return {
    card: { kind: 'place', tag: { en: 'Report', te: 'నివేదిక' }, title: r.title,
      line: { en: `${r.card[0].amount.en}: ${r.card[0].what.en}. A promise, not money spent.`, te: `${r.card[0].amount.te}: ${r.card[0].what.te}. హామీ మాత్రమే, ఖర్చు కాదు.` },
      source: { en: 'Newspaper reports, each named; the state has not published its list yet', te: 'వార్తా నివేదికలు, పేరుతో; రాష్ట్రం తన జాబితా ఇంకా ప్రచురించలేదు' } },
    note: r.missing,
    path: P('report', r.slug),
    title: r.title,
    description: r.meta,
    ld,
    lines: [
      ...r.card.map((f): Line => ({ text: { en: `${f.amount.en}: ${f.what.en}`, te: `${f.amount.te}: ${f.what.te}` } })),
      ...summitReportLines(key), ...reportExtraLines(key),
      ...(s ? [{ text: summitTitle(s), href: P('summit', s.key) }] : []),
    ],
    trail, lastmod,
  }
}

function summitPage(s: (typeof summits)[number]): PageOut {
  const t = summitTitle(s)
  return {
    card: {
      kind: 'place', tag: { en: 'Investment summit', te: 'పెట్టుబడుల సదస్సు' }, title: summitName(s),
      line: isPressSummit(s)
        ? { en: `${num(s.mou_count, 0)} MoUs and ${lakhCrore(s.investment_crore)} reported. A promise, not money spent.`, te: `${num(s.mou_count, 0)} ఎంఓయూలు, ${lakhCroreTe(s.investment_crore)} అని నివేదిక. హామీ మాత్రమే, ఖర్చు కాదు.` }
        : { en: `${num(s.mou_count, 0)} MoUs and ${crore(s.investment_crore, 0)} announced. A promise, not money spent.`, te: `${num(s.mou_count, 0)} ఎంఓయూలు, ${croreTe(s.investment_crore, 0)} ప్రకటించారు. హామీ మాత్రమే, ఖర్చు కాదు.` },
      source: isPressSummit(s)
        ? { en: `A news report (${s.source_publisher}); the state has not published its total yet`, te: 'వార్తా నివేదిక; రాష్ట్రం తన మొత్తాన్ని ఇంకా ప్రచురించలేదు' }
        : { en: 'The state’s own paper is linked', te: 'రాష్ట్ర పత్రం లింక్ చేశాం' },
    },
    ...(isPressSummit(s) ? { note: { en: 'These figures are from a news report, marked as such, until the state publishes its own. The report is linked.', te: 'రాష్ట్రం తన అంకెలు ప్రచురించే వరకు ఈ అంకెలు వార్తా నివేదిక నుంచి, అలాగే గుర్తించాం. నివేదికకు లింక్ ఉంది.' } } : {}),
    path: P('summit', s.key),
    title: t,
    description: summitReport(s.key)?.meta_description ?? summitDescription(s),
    lines: [...(reportForSummit(s.key) ? [{ text: reportForSummit(s.key)!.title, href: P('report', reportForSummit(s.key)!.slug) }] : []), ...summitReportLines(s.key), ...factLines(summitFacts(s))],
    trail: [{ name: PAGE_WORDS.investments.title, path: P('investments') }],
    // A summit page changes when its reports are rechecked, not only when the summit ends.
    lastmod: [s.end_date.slice(0, 10), summitReport(s.key)?.checked ?? ''].filter((d) => d && d <= TODAY).sort().pop() ?? TODAY,
  }
}

/* ------------------------------------------------------------------ the project register as a dataset */
const withLd = (page: PageOut, ...ld: object[]): PageOut => ({ ...page, ld })

/** The register of project records, described for Google Dataset Search. It says only what the register is:
 *  no licence and no download are claimed, because neither exists. */
function datasetNode(): object {
  const live = projects.filter((p) => !MERGED[p.id])
  const first = live.map((p) => p.f).filter(Boolean).sort()[0]?.slice(0, 10)
  const last = live.map((p) => p.l).filter((d): d is string => !!d && d <= TODAY).sort().at(-1)?.slice(0, 10)
  return {
    '@type': 'Dataset',
    name: 'Andhra Pradesh government project records',
    description: `${live.length} government project records for Andhra Pradesh, each with its status, cost as printed, physical progress and expected completion where a paper prints them, and the government paper every figure came from, linked. Compiled from MoSPI reports, AMRUT lists, state orders and other official papers.`,
    url: ORIGIN + P('projects'),
    isAccessibleForFree: true,
    inLanguage: ['en', 'te'],
    spatialCoverage: { '@type': 'Place', name: 'Andhra Pradesh, India' },
    ...(first && last ? { temporalCoverage: `${first}/${last}` } : {}),
    variableMeasured: ['Status in the record', 'Cost as printed (crore rupees)', 'Physical progress as printed (percent)', 'Expected completion as printed', 'District', 'Department', 'Source paper'],
    creator: { '@id': ORIGIN + '/#org' },
  }
}

/* ------------------------------------------------------------------ the money and facts tables as datasets */
// Google Dataset Search lists pages whose tables are described this way. Every value below is read from
// the same data files the pages show, so the description cannot claim a year or a table the page lacks.
// No licence and no download are claimed, because neither exists.
type MoneyData = { series: { indicator: string; points: { fy_end: number }[] }[]; departments: { rows: { y: string; s: string }[] }[] }
type FactsData = { indicators: { points: { fy_end: number }[] }[] }
const money = moneyRaw as unknown as MoneyData
const facts = factsRaw as unknown as FactsData
/** A financial year that ends in March of `end` runs from April of the year before. */
const fyCoverage = (firstEnd: number, lastEnd: number) => `${firstEnd - 1}-04-01/${lastEnd}-03-31`
const fyEnd = (label: string) => Number(label.slice(0, 4)) + 1   // "2014-15" ends in 2015

function moneyDatasetNodes(): Record<string, object> {
  const base = { isAccessibleForFree: true, inLanguage: ['en', 'te'], spatialCoverage: { '@type': 'Place', name: 'Andhra Pradesh, India' }, creator: { '@id': ORIGIN + '/#org' } }
  const debtEnds = money.series.flatMap((x) => x.points.map((p) => p.fy_end))
  const deptYears = money.departments.flatMap((d) => d.rows.map((r) => fyEnd(r.y)))
  const factEnds = facts.indicators.flatMap((i) => i.points.map((p) => p.fy_end))
  return {
    money: {
      '@type': 'Dataset', ...base,
      name: 'Andhra Pradesh state debt and deficits, year by year',
      description: 'Andhra Pradesh state government outstanding liabilities, off-budget borrowings, guarantees, gross state domestic product, fiscal deficit and revenue deficit by financial year, each figure as printed by the Reserve Bank of India, the Comptroller and Auditor General of India or the Government of Andhra Pradesh budget papers, with the paper linked.',
      url: ORIGIN + P('money'),
      temporalCoverage: fyCoverage(Math.min(...debtEnds), Math.max(...debtEnds)),
      variableMeasured: ['Outstanding liabilities (crore rupees)', 'Off-budget borrowings (crore rupees)', 'Guarantees (crore rupees)', 'Gross state domestic product (crore rupees)', 'Fiscal deficit (crore rupees)', 'Revenue deficit (crore rupees)'],
    },
    'money-departments': {
      '@type': 'Dataset', ...base,
      name: 'Andhra Pradesh department spending: budget estimates, revised estimates and actuals',
      description: `Budget estimate, revised estimate and actual figure for each of the ${money.departments.length} demands for grants of the Government of Andhra Pradesh, by financial year, where the state budget books print them, with the audited spending in the CAG Appropriation Accounts beside them. Figures as printed, with the book and page linked.`,
      url: ORIGIN + P('money-departments'),
      temporalCoverage: fyCoverage(Math.min(...deptYears), Math.max(...deptYears)),
      variableMeasured: ['Budget estimate (crore rupees)', 'Revised estimate (crore rupees)', 'Actual figure (crore rupees)'],
    },
    'state-facts': {
      '@type': 'Dataset', ...base,
      name: 'Andhra Pradesh state indicators from the Reserve Bank of India',
      description: `${facts.indicators.length} indicators for Andhra Pradesh on the economy, state finances, social sectors, industry and infrastructure, banking, agriculture, employment and prices, by year, as printed in the Reserve Bank of India's Handbook of Statistics on Indian States and State Finances: A Study of Budgets, each with its table named.`,
      url: ORIGIN + P('state-facts'),
      temporalCoverage: fyCoverage(Math.min(...factEnds), Math.max(...factEnds)),
    },
  }
}

/** A district page is about a place. Saying so lets search engines tie the page to the district itself. */
const districtPlace = (d: (typeof districts)[number]): object => ({
  '@type': 'AdministrativeArea', name: `${d.name} district`, alternateName: `${d.te} జిల్లా`,
  containedInPlace: { '@type': 'State', name: 'Andhra Pradesh', containedInPlace: { '@type': 'Country', name: 'India' } },
})

/* ------------------------------------------------------------------ all of them */
export function allPages(): PageOut[] {
  const moneyDatasets = moneyDatasetNodes()
  const big = largest(12).map((p): Line => ({ text: { en: `${p.t}: ${crore(p.c)} as printed`, te: `${p.t}: ముద్రించిన ${croreTe(p.c)}` }, href: P('project', String(p.id)) }))
  const dlinks = districts.map((d): Line => ({ text: { en: d.name, te: d.te }, href: P('district', d.slug) }))
  const clinks = claims.map((c): Line => ({ text: CLAIM_Q[c.slug] ?? same(c.question), href: P('claim', c.slug) }))
  const paperLinks = [...docRecs.filter((d) => d.src === 'paper'), ...docRecs.filter((d) => d.src === 'register').sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, 40)]
    .map((d): Line => ({ text: docTab(d), href: P('doc', d.slug) }))
  // Works that name no district (state-wide lines, multi-district roads) are listed on the projects hub, so
  // every project page has at least one plain link to it.
  const noDistrict = worksIn(null).filter((p) => !MERGED[p.id])
    .map((p): Line => ({ text: { en: `${p.cn ?? p.t} (${STATUS_WORDS[p.st]?.en ?? p.st})`, te: `${p.cn ?? p.t} (${STATUS_WORDS[p.st]?.te ?? p.st})` }, href: P('project', String(p.id)) }))
  const moneyLinks: Line[] = [
    { text: { en: 'Spending by department', te: 'శాఖల వారీగా ఖర్చు' }, href: P('money-departments') },
    { text: { en: 'Andhra Pradesh among the states', te: 'రాష్ట్రాల మధ్య ఆంధ్రప్రదేశ్' }, href: P('money-states') },
    { text: { en: 'State facts from the Reserve Bank of India', te: 'రిజర్వ్ బ్యాంక్ నుంచి రాష్ట్ర గణాంకాలు' }, href: P('state-facts') },
  ]
  const out: PageOut[] = [
    staticPage('home', [...NAV, ...REPORTS.map((r): Line => ({ text: r.title, href: P('report', r.slug) })), ...largest(6).map((p): Line => ({ text: { en: `${projectKey(p).en}: ${crore(p.c)} as printed`, te: `${projectKey(p).te}: ముద్రించిన ${croreTe(p.c)}` }, href: P('project', String(p.id)) })), ...debtLines(1), ...dlinks]),
    staticPage('cards'),
    withLd(staticPage('projects', [{ text: { en: `${projects.filter((p) => !MERGED[p.id]).length} project records. The largest by printed cost:`, te: `${projects.filter((p) => !MERGED[p.id]).length} పనుల రికార్డులు. ముద్రించిన వ్యయం ప్రకారం పెద్దవి:` } }, ...big, { text: { en: 'Works by district:', te: 'జిల్లాల వారీగా పనులు:' } }, ...dlinks, ...(noDistrict.length ? [{ text: { en: 'Works that name no single district:', te: 'ఒకే జిల్లా పేరు లేని పనులు:' } }, ...noDistrict] : [])]), datasetNode()),
    staticPage('districts', dlinks),
    withLd(staticPage('money', [...debtLines(), ...incomeLines(), ...outsideBudgetLines(), ...moneyLinks]), moneyDatasets.money),
    withLd(staticPage('money-departments', [...departmentLines(), { text: { en: 'Debt, income and interest', te: 'అప్పు, ఆదాయం, వడ్డీ' }, href: P('money') }]), moneyDatasets['money-departments']),
    staticPage('money-states', [...statesLines(), { text: { en: 'Debt, income and interest', te: 'అప్పు, ఆదాయం, వడ్డీ' }, href: P('money') }]),
    withLd(staticPage('state-facts', [{ text: NEWER_EDITION }, ...rbiFactLines()]), moneyDatasets['state-facts']),
    staticPage('investments', [...REPORTS.map((r): Line => ({ text: r.title, href: P('report', r.slug) })), ...summits.map((s): Line => ({ text: summitTitle(s), href: P('summit', s.key) }))]),
    staticPage('reports', REPORTS.flatMap((r): Line[] => [{ text: r.title, href: P('report', r.slug) }, { text: r.description }, ...r.card.map((f): Line => ({ text: { en: `${f.amount.en}: ${f.what.en}`, te: `${f.amount.te}: ${f.what.te}` } })), { text: r.missing }])), staticPage('governments', [...periodLines(), ...moneyLinks.slice(2), { text: { en: 'Debt, income and interest', te: 'అప్పు, ఆదాయం, వడ్డీ' }, href: P('money') }]),
    staticPage('claims', clinks),
    { ...staticPage('news', [{ text: { en: `${NEWS_DATA.items.length} items: the ${districts.length} district papers and the whole state. ${HW.from_en} to ${HW.to_en}, newest first. Each has its own date and source.`, te: `${districts.length} జిల్లా పత్రికలు, రాష్ట్రమంతటి నుంచి ${NEWS_DATA.items.length} అంశాలు. ${HW.from_te} నుంచి ${HW.to_te} వరకు, తాజావి ముందు. ప్రతిదానికీ దాని తేదీ, మూలం ఉన్నాయి.` } }]),
      notice: EDITION.status === 'draft' ? { en: 'A person has not yet checked these items line by line. Every item names its official source.', te: 'ఈ అంశాలను ఇంకా ఒక వ్యక్తి లైన్ లైన్‌గా సరిచూడలేదు. ప్రతి అంశం తన అధికారిక మూలాన్ని చూపుతుంది.' } : undefined,
      sections: newsSections(), lastmod: HW.to <= TODAY ? HW.to : TODAY },
    staticPage('papers', paperLinks), staticPage('tenders'), staticPage('updates'), staticPage('helplines'), staticPage('words'),
    staticPage('community'), staticPage('sources'), staticPage('about'), staticPage('disclaimer'), staticPage('privacy'),
  ]
  for (const p of projects) if (!MERGED[p.id]) out.push(projectPage(p))
  for (const d of districts) { out.push({ ...districtPage(d), about: districtPlace(d) }); out.push(paperPage(d)) }
  for (const c of claims) out.push(claimPage(c))
  for (const d of docRecs) out.push(docPage(d))
  for (const s of summits) out.push(summitPage(s))
  for (const r of REPORTS) out.push(reportPage(r))
  // Search engines show about 160 characters. A description written longer (the summit pages' own ledes run to
  // 250) is kept whole on the page itself; the meta tag gets whole sentences that fit, never a cut word.
  for (const p of out) p.description = { en: fitDesc(p.description.en), te: fitDesc(p.description.te) }
  return distinctDescriptions(out)
}

/** Two pages with one description look like one page to a search engine, and it picks one to show. It happened to
 *  works in one town with the same kind, status and printed cost, and to papers printed in several volumes under one
 *  name (86 groups, 176 pages in the crawl of 12 Nov). The record number is what tells them apart, so a shared
 *  description gets it after its first sentence, where the cut to 160 characters cannot drop it. */
function distinctDescriptions(pages: PageOut[]): PageOut[] {
  for (const lang of ['en', 'te'] as const) {
    const seen = new Map<string, PageOut[]>()
    for (const p of pages) seen.set(p.description[lang], [...(seen.get(p.description[lang]) ?? []), p])
    for (const group of seen.values()) {
      if (group.length < 2) continue
      for (const p of group) {
        const rec = p.path.match(/^\/projects\/(\d+)$/)?.[1] ?? p.path.match(/^\/documents\/.*-r(\d+)$/)?.[1]
        if (!rec) continue
        const tag = lang === 'en' ? `Record ${rec}.` : `రికార్డు ${rec}.`
        const d = p.description[lang]
        const at = d.search(/(?<=(?:[a-z0-9)]|\p{Script=Telugu}){3}\.)\s+/u)
        const joined = at > 0 ? `${d.slice(0, at)} ${tag}${d.slice(at)}` : `${tag} ${d}`
        p.description = { ...p.description, [lang]: fitDesc(joined.replace(/ …$/, '')) }
      }
    }
  }
  return pages
}

/** Record ids shown under another record's page: the old address moves there for good. */
export const mergedRedirects = () => Object.entries(MERGED).map(([from, to]) => ({ from: P('project', from), to: P('project', String(to)) }))
export const hasProject = (id: number) => byId.has(id)

export const notFoundPage: PageOut = {
  path: '/404', title: PAGE_WORDS.notfound.title, description: PAGE_WORDS.notfound.description,
  lines: [...NAV], lastmod: TODAY,
}
