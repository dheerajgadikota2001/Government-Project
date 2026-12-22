// Writes src/data/news.json: every district paper's lead items in one list, newest first, for the /news page.
//
// WHY A SEPARATE FILE
// The district papers keep one file per district (src/data/happenings/<slug>.json, about 1.1 MB for all 28), and a
// paper loads only its own. The /news page shows the lead items of all 28 at once. Loading all 28 files on a village
// phone to show their leads would cost about four times the bytes the page needs, so this keeps the leads alone.
//
// It runs at the start of every build (package.json "build"), so the file cannot drift from the district files. It is
// committed too, so `npm run dev` and the type check work on a fresh clone. Same input, same output, byte for byte.
//
// State-wide items (editorial/state.json) join the list with no district; they pass the same gate as the papers'
// stories (scripts/check_editorial.py) before anything here runs. And `air` is the newest headlines of News On AIR,
// the central government's broadcaster, that name the state or a place in it (backend/scripts/read_news_on_air.py):
// headlines as printed, with their link, kept apart from our own items.
//
// An item that more than one district names (one central release, one Lok Sabha answer) is the same report: it is
// kept once, with every district that carries it. Nothing in an item is rewritten here.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = fileURLToPath(new URL('..', import.meta.url))
const DIR = join(WEB, 'src/data/happenings')
const OUT = join(WEB, 'src/data/news.json')
const districts = JSON.parse(readFileSync(join(WEB, 'src/data/districts.json'), 'utf8'))
const index = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8'))

const KEEP = ['kicker_en', 'kicker_te', 'head_en', 'head_te', 'en', 'te', 'mean_en', 'mean_te', 'date', 'source_en', 'source_te', 'url', 'page']
const bySlug = new Map(districts.items.map((d) => [d.slug, d]))
const seen = new Map()
const sets = new Map()
const files = readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'index.json').sort()
for (const f of files) {
  const slug = f.slice(0, -5)
  if (!bySlug.has(slug)) { console.error(`build_news: ${f} is not a district the site knows (src/data/districts.json).`); process.exit(1) }
  const h = JSON.parse(readFileSync(join(DIR, f), 'utf8'))
  for (const it of h.lead ?? []) {
    for (const k of ['head_en', 'head_te', 'en', 'te', 'date', 'url', 'source_en', 'source_te']) {
      if (!it[k]) { console.error(`build_news: ${f} lead "${it.id ?? it.head_en}" has no ${k}. Fix it in scripts/build_district_happenings.py.`); process.exit(1) }
    }
    // A figure printed for every district (school dropout, workers needed) is a story in each paper and ONE story here:
    // the state-wide one of the same set, with a link to every paper that has its own figure. 26 alike would bury the rest.
    if (it.set) { sets.set(it.set, [...(sets.get(it.set) ?? []), slug]); continue }
    const key = `${it.url}\n${it.head_en}`
    const prev = seen.get(key)
    if (prev) { if (!prev.d.includes(slug)) prev.d.push(slug); continue }
    const item = Object.fromEntries(KEEP.filter((k) => it[k] != null && it[k] !== '').map((k) => [k, it[k]]))
    item.id = `${slug}-${it.id ?? seen.size}`
    item.d = [slug]
    seen.set(key, item)
  }
}
const state = JSON.parse(readFileSync(join(WEB, 'editorial/state.json'), 'utf8'))
for (const it of state.lead) {
  const item = Object.fromEntries(KEEP.filter((k) => it[k] != null && it[k] !== '').map((k) => [k, it[k]]))
  if (it.set && !sets.has(it.set)) { console.error(`build_news: state story ${it.id} speaks for the set ${it.set}, and no district paper has it.`); process.exit(1) }
  seen.set(`${it.url}\n${it.head_en}`, { ...item, id: `state-${it.id}`, d: it.set ? sets.get(it.set) : [], ...(it.set ? { all: true } : {}) })
  sets.delete(it.set)
}
if (sets.size) { console.error(`build_news: no state-wide story for the set ${[...sets.keys()].join(', ')}: write one in editorial/state.json.`); process.exit(1) }
const items = [...seen.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))

// The newest collectorate notices of all 28 papers, titles as printed. Stories are written by hand and so lag; this
// list moves with every refresh of the district store (backend/scripts/refresh_district_happenings.py), so the page
// never shows only old news while new notices sit on the papers. Personal lists are never in it: they are counted on
// the papers, not shown. A notice two districts carry (one hospital serving both) is kept once, with both districts.
const LATEST = 40
const KINDS = [['press', 'press'], ['jobs', 'job'], ['tenders', 'tender'], ['announcements', 'announcement'], ['events', 'event']]
const notices = new Map()
for (const f of files) {
  const slug = f.slice(0, -5)
  const h = JSON.parse(readFileSync(join(DIR, f), 'utf8'))
  for (const [key, kind] of KINDS) {
    for (const r of h.feed?.[key] ?? []) {
      const k = `${r.url}\n${r.title}`
      const prev = notices.get(k)
      if (prev) { if (!prev.d.includes(slug)) prev.d.push(slug); continue }
      notices.set(k, { date: r.date, title: r.title, url: r.url, kind, d: [slug] })
    }
  }
}
const latest = [...notices.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title)).slice(0, LATEST)
// The broadcaster's headlines: the newest 40, each with the districts its headline names.
const AIR = 40
const slugOf = new Map(districts.items.map((d) => [d.name, d.slug]))
const store = JSON.parse(readFileSync(join(WEB, '../backend/seed/news_on_air.json'), 'utf8'))
const air = { read_on: store.read_on, items: store.items.slice(0, AIR).map((x) => ({ date: x.date, title: x.title, url: x.url, d: x.districts.map((n) => slugOf.get(n)) })) }
if (air.items.some((x) => x.d.includes(undefined))) { console.error('build_news: a News On AIR item names a district the site does not know.'); process.exit(1) }
if (items.length < 50) { console.error(`build_news: only ${items.length} items from ${files.length} district files. The district files look empty; nothing written.`); process.exit(1) }
const out = JSON.stringify({ window: index.window, items, latest, air }, null, 1) + '\n'
if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) writeFileSync(OUT, out)
console.log(`News: ${items.length} items from ${files.length} district papers, ${items.at(-1).date} to ${items[0].date}; newest notice ${latest[0]?.date}; newest broadcast headline ${air.items[0]?.date}.`)
