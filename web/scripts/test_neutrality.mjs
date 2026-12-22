// No party, no politician, no judging word in the site's own words (run: npm run test:neutrality, after npm run build).
//
// WHY
// The site checks what governments and newspapers print. It is only useful if a reader of any party can trust
// it, so the site's own sentences never name a party, never name a politician, and never call anything a lie
// or a scam. A name may appear only where someone else printed it:
//   - inside a named source's quote (any `quote` field), word for word;
//   - in the title of an official release, as the release printed it (district happenings feeds);
//   - in a title as the register printed it (register_papers items);
//   - in a government period's label, which names each government by its dates and its Chief Minister, the same
//     way for every government (periods.json `cm`, and the two files that print those labels).
// Everything else fails, with the file, the field and the words around the hit.
//
// THREE LAYERS, so a name cannot slip in by any route:
//   1. every string in src/data/**/*.json, judged by the field it sits in;
//   2. every string the code shows (string literals, template text, JSX text in src/**/*.ts(x)), read with the
//      TypeScript parser rather than a regex, so `false` the boolean is never mistaken for a word;
//   3. every built page in dist (both languages): visible text, titles, descriptions and structured data,
//      after removing the allowed source text above. This catches text the build assembles from parts.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const web = fileURLToPath(new URL('..', import.meta.url))
const src = join(web, 'src')
const dist = join(web, 'dist')
let ok = true
let failures = 0
const expect = (name, cond, extra = '') => {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond || !extra ? '' : `  [${extra}]`))
  if (!cond) { ok = false; failures++ }
}

// ---- what is not allowed in our own words
// Parties, English and Telugu. "YSR" alone is not here: "YSR Kadapa" is the name of a district.
// "CPI" alone is not here: it is the Consumer Price Index. "Congress" is whole-word only; a body such as the Indian Roads Congress is allowed by name below.
const PARTY = [
  /\bTDP\b/, /\bTelugu Desam\b/i, /\bYSRCP\b/, /\bYSRC\b/, /\bYSR ?Congress\b/i, /\bJana ?Sena\b/i, /\bBJP\b/, /\bCongress\b/,
  /\bBharatiya Janata\b/i, /\bCPI\(M\)/, /\bCPI ?\(Marxist\)/i,
  /తెలుగుదేశం/, /టీడీపీ/, /వైఎస్సార్‌?\s?సీపీ/, /వైసీపీ/, /వైకాపా/, /జనసేన/, /బీజేపీ/, /భాజపా/, /కాంగ్రెస్/,
]
// Politicians. Surnames shared with place and work names (Naidu, Reddy) are not banned alone; the given names
// are. "జగన్" is followed by a check so "జగన్నాథ" (Jagannatha) is not mistaken for it.
const PERSON = [
  /\bChandrababu\b/i, /\bJagan\b/, /\bJagan ?Mohan\b/i, /\bLokesh\b/i, /\bPawan Kalyan\b/i, /\bNarendra Modi\b/i, /\bModi\b/,
  /\bRahul Gandhi\b/i, /\bSharmila\b/i, /\bPurandeswari\b/i, /\bBalakrishna\b/i, /\bVijayasai\b/i, /\bBotcha\b/i,
  /చంద్రబాబు/, /జగన్(?!న)/, /లోకేష్/, /లోకేశ్/, /పవన్ కళ్యాణ్/, /పవన్‌? ?కల్యాణ్/, /మోదీ/, /మోడీ/, /షర్మిల/, /పురందేశ్వరి/,
]
// Judging words: the site states what a paper prints and what the record shows, and lets the reader judge.
// "lies" and "lying" alone are not here ("it lies inside the district"); nor is plain అబద్ధం (false), which the
// method notes use to say what the site will not call a claim.
const JUDGING = [
  /\bpropaganda\b/i, /\blied\b/i, /\bliars?\b/i, /\btold (a )?lies\b/i, /\bscams?\b/i, /\bfake\b/i, /\bhoax\b/i,
  /\bloot(ed|ing)?\b/i, /\bbetray(ed|al)?\b/i, /\bshameful\b/i, /\bmisleading\b/i, /\bfalsely\b/i, /\bdisgrace(ful)?\b/i,
  /అబద్ధాలు/, /అబద్ధం చెప్ప/, /అబద్ధపు/, /దుష్ప్రచార/, /తప్పుడు ప్రచార/, /కుంభకోణ/, /దోపిడీ/, /ద్రోహ/,
]
const RULES = [['party name', PARTY], ['politician name', PERSON], ['judging word', JUDGING]]

/** Every rule that matches, with 50 characters either side. */
function hits(text) {
  const out = []
  for (const [kind, list] of RULES) for (const re of list) {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')
    for (const m of text.matchAll(g)) out.push({ kind, word: m[0], around: text.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).replace(/\s+/g, ' ') })
  }
  return out
}

// Names of bodies that contain a banned word but are not a party. Add only a body's full official name.
const BODIES = ['Indian Roads Congress', 'Indian National Congress Committee Hall']

// ---- the period labels: each government by its dates and its Chief Minister, the same way for every one
const periods = JSON.parse(readFileSync(join(src, 'data/periods.json'), 'utf8')).periods
const PERIOD_LABELS = ['N. Chandrababu Naidu', 'Y.S. Jagan Mohan Reddy', 'ఎన్. చంద్రబాబు నాయుడు', 'వై.ఎస్. జగన్ మోహన్ రెడ్డి']
const PERIOD_FILES = new Set(['src/pages/Periods.tsx', 'src/lib/claim-checks.ts'])
expect('every government period names its Chief Minister in the one allowed form', periods.every((p) => PERIOD_LABELS.includes(p.cm)), periods.map((p) => p.cm).join(', '))
expect('the period labels name every government that has a period (none left out, none extra)',
  new Set(periods.map((p) => p.cm)).size * 2 === PERIOD_LABELS.length, PERIOD_LABELS.join(', '))

/** Text with every allowed phrase taken out, so only our own words are left to judge. */
const strip = (text, allowed) => {
  let t = text
  for (const a of allowed) if (a && t.includes(a)) t = t.split(a).join(' ⟨source⟩ ')
  return t
}

// ======================================================================================== 1. data files
// Field rules: where someone else's words may sit. A path is the keys from the file's top, with # for a list item.
const SOURCE_FIELD = [
  { file: /./, path: /(^|\.)quote$/, why: 'a named source’s quote' },
  { file: /^happenings\//, path: /^feed\.[a-z_]+\.#\.title$/, why: 'an official release’s title as printed' },
  { file: /^register_papers\.json$/, path: /^items\.#\.t$/, why: 'a title as the register printed it' },
  { file: /^news\.json$/, path: /^(latest|air\.items)\.#\.title$/, why: 'a headline or notice title as its publisher printed it' },
  { file: /^periods\.json$/, path: /^periods\.#\.cm$/, why: 'a government period’s label' },
]
const allowedText = new Set([...PERIOD_LABELS, ...BODIES])
const walkJson = function* (o, path) {
  if (Array.isArray(o)) for (const v of o) yield* walkJson(v, [...path, '#'])
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) yield* walkJson(v, [...path, k])
  else if (typeof o === 'string') yield [path.join('.'), o]
}
const files = (dir, ext) => readdirSync(dir).flatMap((e) => {
  const p = join(dir, e)
  return statSync(p).isDirectory() ? files(p, ext) : ext.some((x) => e.endsWith(x)) ? [p] : []
})

const dataHits = []
let dataStrings = 0
for (const f of files(join(src, 'data'), ['.json'])) {
  const rel = relative(join(src, 'data'), f).split('\\').join('/')
  let doc
  try { doc = JSON.parse(readFileSync(f, 'utf8')) } catch { continue }
  for (const [path, s] of walkJson(doc, [])) {
    // A web address is where a source sits, not something the site says.
    if (/^https?:\/\//.test(s)) continue
    dataStrings++
    const field = SOURCE_FIELD.find((r) => r.file.test(rel) && r.path.test(path))
    if (field) {
      allowedText.add(s)
      // A quote may carry anything its source said, but a period label or a release title is held to names only:
      // a judging word there would be ours, not the source's.
      if (field.why !== 'a named source’s quote') for (const h of hits(s).filter((h) => h.kind === 'judging word')) dataHits.push({ rel, path, ...h })
      continue
    }
    for (const h of hits(strip(s, BODIES))) dataHits.push({ rel, path, ...h })
  }
}
expect(`data files: no party, politician or judging word outside a source's own words (${dataStrings.toLocaleString('en-IN')} strings read)`,
  dataHits.length === 0, dataHits.slice(0, 8).map((h) => `${h.rel} ${h.path}: ${h.kind} "${h.word}" in "…${h.around}…"`).join(' | '))

// ======================================================================================== 2. code strings
const codeHits = []
let codeStrings = 0
for (const f of files(src, ['.ts', '.tsx'])) {
  const rel = relative(web, f).split('\\').join('/')
  if (rel.startsWith('src/vendor/') || rel.endsWith('.d.ts')) continue
  const text = readFileSync(f, 'utf8')
  const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true, f.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const allowedHere = PERIOD_FILES.has(rel) ? [...PERIOD_LABELS, ...BODIES] : BODIES
  const visit = (node) => {
    let s = null
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      // Module paths are not shown to anyone.
      if (!(ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent))) s = node.text
    } else if (ts.isJsxText(node)) s = node.getText()
    if (s) {
      codeStrings++
      const line = sf.getLineAndCharacterOfPosition(node.getStart()).line + 1
      for (const h of hits(strip(s, allowedHere))) codeHits.push({ rel, line, ...h })
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}
expect(`code: no party, politician or judging word in text the site shows (${codeStrings.toLocaleString('en-IN')} strings read)`,
  codeHits.length === 0, codeHits.slice(0, 8).map((h) => `${h.rel}:${h.line} ${h.kind} "${h.word}" in "…${h.around}…"`).join(' | '))

// ======================================================================================== 3. built pages
const decode = (s) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
/** What a reader or a crawler is told: visible text, the title, descriptions, labels and structured data. */
function pageText(html) {
  const parts = []
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try { for (const [, s] of walkJson(JSON.parse(m[1]), [])) parts.push(s) } catch { parts.push(m[1]) }
  }
  for (const m of html.matchAll(/\s(?:content|alt|title|aria-label)="([^"]*)"/g)) parts.push(decode(m[1]))
  const body = html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
    // A quotation the page marks up as one is someone else's words.
    .replace(/<blockquote[\s\S]*?<\/blockquote>/g, ' ⟨source⟩ ').replace(/<q[\s>][\s\S]*?<\/q>/g, ' ⟨source⟩ ')
    .replace(/<[^>]+>/g, ' ')
  parts.push(decode(body))
  return parts.join(' \n ').replace(/[ \t]+/g, ' ')
}
if (!existsSync(join(dist, 'index.html'))) {
  expect('built pages exist (run npm run build first)', false, 'dist/index.html is missing')
} else {
  const allowed = [...allowedText].sort((a, b) => b.length - a.length)
  const pageHits = []
  let pages = 0
  for (const f of files(dist, ['.html'])) {
    pages++
    const rel = '/' + relative(dist, f).split('\\').join('/').replace(/(^|\/)index\.html$/, '')
    for (const h of hits(strip(pageText(readFileSync(f, 'utf8')), allowed))) pageHits.push({ rel, ...h })
  }
  const byPage = new Map()
  for (const h of pageHits) byPage.set(h.rel, (byPage.get(h.rel) ?? 0) + 1)
  expect(`built pages: no party, politician or judging word in our own words, English and Telugu (${pages.toLocaleString('en-IN')} pages read)`,
    pageHits.length === 0, `${byPage.size} pages; ` + pageHits.slice(0, 8).map((h) => `${h.rel}: ${h.kind} "${h.word}" in "…${h.around}…"`).join(' | '))
}

// ======================================================================================== the check checks itself
// If a rule stopped matching (a typo in a pattern, a broken strip), every layer above would pass on anything.
const planted = [
  ['from the Telugu Desam Party’s announcement', 'party name'], ['తెలుగుదేశం పార్టీ ప్రకటన', 'party name'],
  ['before minister Nara Lokesh', 'politician name'], ['మంత్రి నారా లోకేష్', 'politician name'], ['YSRCP government', 'party name'],
  ['this is propaganda', 'judging word'], ['ఇవి అబద్ధాలు', 'judging word'], ['they told lies', 'judging word'],
]
for (const [s, kind] of planted) expect(`the check catches a planted ${kind}: "${s}"`, hits(s).some((h) => h.kind === kind))
const clean = ['YSR Kadapa district', 'Sri Gorle Sriramulu Naidu Madduvalasa Reservoir Project', 'Tanuku Jagananna colony', 'జగన్నాథ ఆలయం',
  'Kandula Obul Reddy Gundlakamma Reservoir Project', 'Indian Roads Congress', 'CPI inflation, food and beverages', 'it lies inside the lit district', 'the work failed to keep to the planned order', 'claim true false']
for (const s of clean) expect(`the check lets a place, work or plain word through: "${s}"`, hits(strip(s, BODIES)).length === 0, hits(strip(s, BODIES)).map((h) => h.word).join(', '))
expect('a period label is allowed only in the files that print period labels', hits(strip('Chief Minister N. Chandrababu Naidu', BODIES)).length > 0 && hits(strip('Chief Minister N. Chandrababu Naidu', PERIOD_LABELS)).length === 0)

console.log(ok ? '\nAll neutrality checks passed.' : `\n${failures} neutrality check(s) failed.`)
process.exit(ok ? 0 : 1)
