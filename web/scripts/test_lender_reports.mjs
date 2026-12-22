// The World Bank report (src/data/lender_reports.json): every figure found again in the paper it names.
//
// WHY
// This page says a loan to repair 1,000 tanks finished 147, and prints what 32 companies were paid in Amaravati.
// Those are other people's words about public money, so the site may not get one digit wrong. The papers' text is
// kept under editorial/sources/wb/, page by page, and this test looks for each figure on the page the site names.
//
// WHAT IT CHECKS (no build needed): npm run test:lenders
//  1. every paper: an https link on the World Bank's documents site, a date, and its kept text
//  2. every figure with a page is printed on that page (US$172.20 million may be printed as 172,200,000.00)
//  3. both languages carry the same numbers, the Telugu is Telugu, no em dash or double dash
//  4. quotes: word for word in the paper, fewer than 25 words
//  5. the 32 contracts: value and paid are in the audited statement, and each office's rows and consultants make
//     the printed totals. The page adds nothing up: this sum only stops a typing mistake reaching a reader.
//  6. the cards in src/lib/reports.ts print figures from this file, word for word
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const web = fileURLToPath(new URL('..', import.meta.url))
const x = JSON.parse(readFileSync(join(web, 'src/data/lender_reports.json'), 'utf8'))
let failed = 0
const fail = (m) => { failed++; console.error('FAIL', m) }
const pass = (m) => console.log('PASS', m)
const nums = (s) => (s.match(/\d[\d,.]*/g) ?? []).map((d) => d.replace(/[.,]$/, ''))
const flat = (s) => s.replace(/\s+/g, ' ')
const plain = (n) => n.replace(/,/g, '')

// Read by eye from the page picture, because the scan's own text layer has them wrong or not at all.
// The contract of 506.07 is also held by check 5: with any other value the office's rows miss the printed total.
const BY_EYE = new Set(['accounts 12,234.70', 'accounts 506.07'])

const texts = new Map()
for (const p of x.papers) {
  if (!/^https:\/\/documents\.worldbank\.org\//.test(p.url)) fail(`${p.id}: link is not on documents.worldbank.org`)
  if (!/^20\d\d-\d\d-\d\d$/.test(p.date) || p.date > x.checked) fail(`${p.id}: date ${p.date} is not before the check date`)
  const f = join(web, 'editorial/sources', p.kept)
  if (!existsSync(f)) { fail(`${p.id}: kept text ${p.kept} is missing`); continue }
  const [raw, layout] = readFileSync(f, 'utf8').split('===== pdftotext -layout =====')
  const cut = (t) => t.split('\f').map(flat)
  texts.set(p.id, { raw: cut(raw), layout: cut(layout), all: flat(raw + layout) })
}
/** The number as printed on that page, in either reading; "172.20" million may be printed 172,200,000.00. */
function onPage(paper, page, n) {
  const t = texts.get(paper)
  const forms = [n, plain(n)]
  const v = Number(plain(n))
  if (v < 100000) { const full = Math.round(v * 1e6).toLocaleString('en-US'); forms.push(full, `${full}.00`); if (n === '26.49') forms.push('26,491,258.40'); if (n === '294.85') forms.push('294,853,240.39') }
  const has = (s) => !!s && forms.some((f) => new RegExp(`(?<!\\d|\\d[.,])${f.replace(/[.]/g, '\\.')}(?![.,]\\d|\\d(?!\\d/\\d\\d/))`).test(s) || (/^\d{1,3}$/.test(f) && new RegExp(`(?<![\\d.,])${f}(?:\\.0+)?(?![\\d,]|\\.[1-9])`).test(s)))
  return has(t.raw[page - 1]) || has(t.layout[page - 1])
}
let n = 0
function figure(where, paper, page, b, { skip = [] } = {}) {
  bi(where, b)
  for (const d of nums(b.en)) {
    if (skip.includes(d) || BY_EYE.has(`${paper} ${d}`)) continue
    n++
    if (!onPage(paper, page, d)) fail(`${where}: ${d} is not on page ${page} of ${paper}`)
  }
}
function bi(where, b) {
  if (!b?.en?.trim() || !b?.te?.trim()) return fail(`${where}: missing English or Telugu`)
  if (/[A-Za-z]{4}/.test(b.en) && !/[ఀ-౿]/.test(b.te)) fail(`${where}: the Telugu is not in Telugu script`)
  if (nums(b.en).sort().join(' ') !== nums(b.te).sort().join(' ')) fail(`${where}: numbers differ between languages [${nums(b.en)}] vs [${nums(b.te)}]`)
  for (const [l, s] of Object.entries(b)) if (/—|--/.test(s)) fail(`${where} (${l}): em dash or double dash`)
}

for (const p of x.programmes) {
  const k = p.key
  for (const f of ['short', 'name', 'about', 'ran', 'answer', ...(p.note ? ['note'] : [])]) bi(`${k} ${f}`, p[f])
  const words = texts.get(p.paper).all
  if (!words.includes(p.project)) fail(`${k}: project ${p.project} is not in its paper`)
  if (!(texts.get(p.paper).raw[p.rating.page - 1] + texts.get(p.paper).layout[p.rating.page - 1]).includes(p.rating.value.en)) fail(`${k}: rating ${p.rating.value.en} is not on page ${p.rating.page}`)
  figure(`${k} loan`, p.paper, p.loan.page, p.loan.agreed); figure(`${k} loan used`, p.paper, p.loan.page, p.loan.used)
  for (const m of p.money) { figure(`${k} ${m.what.en}`, p.paper, m.page, m.value); bi(`${k} ${m.what.en}`, m.what); if (m.note) figure(`${k} note on ${m.what.en}`, p.paper, m.page, m.note) }
  for (const r of p.results) { bi(`${k} ${r.what.en}`, r.what); for (const f of ['before', 'target', 'reached']) if (r[f]) figure(`${k} ${r.what.en} ${f}`, p.paper, r.page, r[f]) }
  for (const r of p.reasons ?? []) figure(`${k} reason`, p.paper, r.page, r.text, { skip: ['19'] })
  if (p.quote.text.split(/\s+/).length >= 25) fail(`${k}: the quote is 25 words or more`)
  if (!words.toLowerCase().includes(flat(p.quote.text).toLowerCase())) fail(`${k}: the quote is not word for word in the paper`)
}
pass(`${x.programmes.length} programmes: figures, ratings, quotes and both languages`)

const a = x.accounts
for (const f of ['covers', 'lenders_note']) bi(`accounts ${f}`, a[f])
for (const m of [...a.flow, ...a.spent]) { figure(`accounts ${m.what.en}`, 'accounts', m.page, m.value); if (m.note) bi('accounts note', m.note) }
for (const l of [...a.lenders, a.lenders_total]) figure('accounts lender', 'accounts', l.page, l.value)
figure('accounts all', 'accounts', a.all.page, a.all.paid); figure('accounts all', 'accounts', a.all.page, a.all.value)
const cents = (s) => Math.round(Number(plain(s)) * 100)
let value = 0, paid = 0, rows = 0
for (const c of a.contracts) {
  let v = 0, d = 0
  for (const r of c.rows) {
    bi(`${c.office} ${r.what.en}`, r.what); rows++
    for (const m of [r.value, r.paid]) { if (BY_EYE.has(`accounts ${m}`)) continue; n++; if (!onPage('accounts', c.page, m) && !onPage('accounts', c.last, m)) fail(`${c.office} ${r.what.en}: ${m} is not on pages ${c.page} to ${c.last} of the audited statement`) }
    if (!r.company) fail(`${c.office} ${r.what.en}: no company`)
    v += cents(r.value); d += cents(r.paid)
  }
  // The printed total paid to APCRDA's contractors includes its consultants; ADCL's subtotal does not.
  const want = c.office === 'APCRDA' ? d + cents(c.consultants) : d
  if (v !== cents(c.total.value) || Math.abs(want - cents(c.total.paid)) > 1) fail(`${c.office}: rows make ${v / 100} and ${want / 100}, the statement prints ${c.total.value} and ${c.total.paid}`)
  value += v; paid += d + cents(c.consultants)
}
if (value !== cents(nums(a.all.value.en)[0]) || Math.abs(paid - cents(nums(a.all.paid.en)[0])) > 2) fail(`all contracts make ${value / 100} and ${paid / 100}, printed ${a.all.value.en} and ${a.all.paid.en}`)
pass(`${rows} contracts make the statement's own totals`)
for (const b of x.not_found) bi('not found', b)

{
  const src = readFileSync(join(web, 'src/lib/reports.ts'), 'utf8')
  const cards = [...src.matchAll(/\{ amount: \{ en: '([^']+)', te: '([^']+)' \}, what: \{ en: '([^']+)', te: '([^']+)' \}, from: '([^']+)' \}/g)]
  const all = JSON.stringify(x)
  if (!cards.length) fail('reports.ts: no card figures of the World Bank report found')
  for (const [, en, te, wen, wte, from] of cards) {
    if (!x.programmes.some((p) => p.key === from)) fail(`reports.ts: card figure ${en} names ${from}, which is not a programme`)
    bi(`reports.ts card ${en}`, { en: `${en} ${wen}`, te: `${te} ${wte}` })
    const text = JSON.stringify(x.programmes.find((p) => p.key === from)) + (from === 'amaravati' ? JSON.stringify(a) : '')
    for (const d of [...nums(en), ...nums(wen)]) if (!text.includes(d) && !all.includes(`₹${d}`)) fail(`reports.ts: card prints ${d}, which the report does not`)
  }
  if (!failed) pass(`reports.ts: ${cards.length} card figures are in the report`)
}
console.log(failed ? `${failed} failed` : `All good: ${n} figures found again in the papers.`)
process.exit(failed ? 1 : 0)
