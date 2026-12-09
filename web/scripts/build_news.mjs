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

const KEEP = ['kicker_en', 'kicker_te', 'head_en', 'head_te', 'en', 'te', 'mean_en', 'mean_te', 'date', 'source_en', 'source_te', 'url']
const bySlug = new Map(districts.items.map((d) => [d.slug, d]))
const seen = new Map()
const files = readdirSync(DIR).filter((f) => f.endsWith('.json') && f !== 'index.json').sort()
for (const f of files) {
  const slug = f.slice(0, -5)
  if (!bySlug.has(slug)) { console.error(`build_news: ${f} is not a district the site knows (src/data/districts.json).`); process.exit(1) }
  const h = JSON.parse(readFileSync(join(DIR, f), 'utf8'))
  for (const it of h.lead ?? []) {
    for (const k of ['head_en', 'head_te', 'en', 'te', 'date', 'url', 'source_en', 'source_te']) {
      if (!it[k]) { console.error(`build_news: ${f} lead "${it.id ?? it.head_en}" has no ${k}. Fix it in scripts/build_district_happenings.py.`); process.exit(1) }
    }
    const key = `${it.url}\n${it.head_en}`
    const prev = seen.get(key)
    if (prev) { if (!prev.d.includes(slug)) prev.d.push(slug); continue }
    const item = Object.fromEntries(KEEP.filter((k) => it[k] != null && it[k] !== '').map((k) => [k, it[k]]))
    item.id = `${slug}-${it.id ?? seen.size}`
    item.d = [slug]
    seen.set(key, item)
  }
}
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
if (items.length < 50) { console.error(`build_news: only ${items.length} items from ${files.length} district files. The district files look empty; nothing written.`); process.exit(1) }
const out = JSON.stringify({ window: index.window, items, latest }, null, 1) + '\n'
if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) writeFileSync(OUT, out)
console.log(`News: ${items.length} items from ${files.length} district papers, ${items.at(-1).date} to ${items[0].date}; newest notice ${latest[0]?.date}.`)
