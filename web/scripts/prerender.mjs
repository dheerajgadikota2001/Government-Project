// Writes a real HTML file for every page, in English and Telugu, after `vite build`.
// Also writes the sitemaps, robots.txt and the 404 page. Run by `npm run build`.
//
// Why: see the top of src/lib/seo.ts. In short, link previews, answer engines and slow phones all
// read the HTML before (or instead of) running the script, and that HTML used to be an empty <div>.
//
// What each file holds: the page's own title and description, its canonical address and its other
// language's address, Open Graph tags for link previews, a little structured data, and inside the
// app's root element the heading and the facts with their sources. The app replaces that body when
// its script runs; until then (and for anything that never runs it) the facts are readable.
//
// Every address the app can link to gets a file. Firebase then serves 404.html, with a real 404
// status, for anything else, instead of the home page for every typo (firebase.web.json).
//
// It refuses to write anything when the register looks empty, because hundreds of empty pages
// published with confidence are worse than none.
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { applyLastmod, serialise } from './lastmod.mjs'
import { loadSeo } from './load-seo.mjs'
import { CARD_DIR, cardsFor } from './share-spec.mjs'

// fileURLToPath, not URL.pathname: on Windows .pathname is "/C:/...", which no file call understands.
const WEB = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(WEB, process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'dist')
const TEMPLATE = join(DIST, 'index.html')
if (!existsSync(TEMPLATE)) { console.error('No dist/index.html. Run vite build first.'); process.exit(1) }

// The page list is TypeScript that imports the site's data (scripts/load-seo.mjs turns it into one module).
const seo = await loadSeo(WEB)

// Dates: a page's "last changed" moves only when what it shows moves (see scripts/lastmod.mjs). The state file
// is committed with the code, so every machine that builds gives the same dates.
const STATE = join(WEB, 'seo-lastmod.json')
const lastState = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {}
const dated = applyLastmod(seo.allPages(), lastState, seo.TODAY)
// House style: no long dash in what a reader sees. Department and source names arrive from the papers with one
// ("Urban Development \u2014 AMRUT 2.0"); the app's clean() turns it into a comma, and the plain HTML does the same
// here, in descriptions and lines. Titles are left as the app writes them (scripts/test_titles.mjs pins them).
const tidy = (s) => String(s).replace(/\s*\u2014\s*/g, ', ')
const tidyBi = (b) => ({ ...b, en: tidy(b.en), te: tidy(b.te) })
const tidyLine = (l) => ({ ...l, text: tidyBi(l.text) })
const tidyCell = (c) => ('text' in c ? { ...c, text: tidyBi(c.text) } : tidyBi(c))
const tidySection = (x) => ({
  ...x,
  heading: tidyBi(x.heading),
  ...(x.lede ? { lede: tidyBi(x.lede) } : {}),
  ...(x.note ? { note: tidyBi(x.note) } : {}),
  ...(x.lines ? { lines: x.lines.map(tidyLine) } : {}),
  ...(x.stories ? { stories: x.stories.map((st) => ({ ...st, ...(st.kicker ? { kicker: tidyBi(st.kicker) } : {}), ...(st.when ? { when: tidyBi(st.when) } : {}), head: tidyBi(st.head), text: tidyBi(st.text), ...(st.more ? { more: tidyBi(st.more) } : {}), source: tidyBi(st.source) })) } : {}),
  ...(x.table ? { table: { head: x.table.head.map(tidyBi), rows: x.table.rows.map((r) => r.map(tidyCell)) } } : {}),
})
const pages = dated.pages.map((p) => ({
  ...p,
  description: tidyBi(p.description),
  lines: p.lines.map(tidyLine),
  ...(p.notice ? { notice: tidyBi(p.notice) } : {}),
  ...(p.sections ? { sections: p.sections.map(tidySection) } : {}),
}))
{
  const text = serialise(dated.next)
  if (!existsSync(STATE) || readFileSync(STATE, 'utf8').replace(/\r\n?/g, '\n') !== text) writeFileSync(STATE, text)
}
const projects = pages.filter((p) => p.path.startsWith('/projects/'))
if (projects.length < 100) { console.error(`Only ${projects.length} project pages: the register looks empty. Nothing written.`); process.exit(1) }

const ORIGIN = seo.ORIGIN
const LANGS = ['en', 'te']
const at = (path, lang) => (lang === 'te' ? (path === '/' ? '/te' : '/te' + path) : path)
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const SITE = { en: 'AP Fact Check', te: 'ఏపీ ఫ్యాక్ట్ చెక్' }
const SHARE_ALT = { en: 'AP Fact Check: Andhra Pradesh, from its own papers', te: 'ఏపీ ఫ్యాక్ట్ చెక్: ఆంధ్రప్రదేశ్, ప్రభుత్వ పత్రాల్లోనే' }
// A search result shows about 60 to 70 characters of a title. The site's name is added only when it fits within 70:
// on a long title it pushed the page's own words past the cut (1,043 titles over 70 in the crawl of 12 Nov), and
// search engines print the site's name on its own line anyway (WebSite structured data, og:site_name).
const TITLE_MAX = 70
const full = (t, lang) => {
  if (t[lang].startsWith(SITE[lang])) return t[lang]
  const named = `${t[lang]} | ${SITE[lang]}`
  return named.length <= TITLE_MAX ? named : t[lang]
}

// Line endings are made LF here. On Windows git checks index.html out with CRLF, and the browser hashes the
// inline script exactly as served: a CRLF script has a different hash from the one in the CSP
// (firebase.web.json), so the theme script would be blocked. The pages are always written with LF.
const template = readFileSync(TEMPLATE, 'utf8').replace(/\r\n?/g, '\n')
if (!template.includes('<title>AP Fact Check</title>') || !template.includes('<div id="root"></div>')) {
  console.error('dist/index.html does not have the expected <title> and empty root. Nothing written.')
  process.exit(1)
}

// The CSP is enforced: an inline script whose hash is not in firebase.web.json does not run in the
// browser (the theme would flash, silently). Checked here, on the machine that builds, so a changed
// index.html or a line-ending change fails the build instead of the live site.
{
  const fb = readFileSync(join(WEB, '..', 'firebase.web.json'), 'utf8')
  const missing = [...template.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => 'sha256-' + createHash('sha256').update(m[1]).digest('base64'))
    .filter((h) => !fb.includes(`'${h}'`))
  if (missing.length) {
    console.error(`An inline script in index.html is not allowed by the CSP in firebase.web.json: ${missing.join(', ')}. Add the hash there. Nothing written.`)
    process.exit(1)
  }
}

// Home opens on the first big work's 3D picture. Telling the browser about it in the HTML lets it
// fetch the picture while the script is still arriving (see src/three/posters.ts). The hint covers the
// two shapes (phone, desktop) in the viewer's system theme; a reader who chose a theme by hand gets
// the right picture a moment later, from the script.
const posterHints = (() => {
  const gen = readFileSync(join(WEB, 'src/three/posters.gen.ts'), 'utf8')
  const rev = /POSTER_REV = (\d+)/.exec(gen)?.[1]
  const first = /w(\d+): '([^']+)'/.exec(gen)
  if (!rev || !first) return []
  const base = `/3d/r${rev}/w${first[1]}-${first[2]}`
  return [['light', 'l'], ['dark', 'd']].flatMap(([scheme, t]) => [['(max-width: 525px)', 'n'], ['(min-width: 526px)', 'w']].map(([w, shape]) =>
    `<link rel="preload" as="image" type="image/webp" fetchpriority="high" href="${base}-${t}${shape}.webp" media="(prefers-color-scheme: ${scheme}) and ${w}">`))
})()

// Who the site is, for the search engines and answer engines that read the home page. Only what is true and
// already public on the site: its name, address, logo and languages. No social profiles are claimed.
//
// The name needs telling apart. "AP Fact Check" is also the Associated Press's fact-checking unit, and a search for
// this site's name returned theirs (checked 14 Nov 2026). An answer engine asked about "AP Fact Check" describes the
// Associated Press unless the page says, in data it reads, which AP this is. So the nodes name the state, the
// country and the owner, and say plainly that the site is not the Associated Press's.
const SITE_ABOUT = 'An Andhra Pradesh (India) public-data site: government projects, state finances, districts and official papers, each figure with its government paper. Not connected with the Associated Press or its AP Fact Check.'
function siteNodes(lang) {
  return [
    {
      '@type': 'WebSite', '@id': ORIGIN + '/#website', url: ORIGIN + '/', name: SITE.en,
      alternateName: [SITE.te], inLanguage: ['en', 'te'], publisher: { '@id': ORIGIN + '/#org' },
    },
    {
      '@type': 'Organization', '@id': ORIGIN + '/#org', name: SITE.en,
      alternateName: [SITE.te, 'Andhra Pradesh Fact Check', 'AP Fact Check (Andhra Pradesh)', 'AP Fact Check Andhra Pradesh by Dheeco'], url: ORIGIN + '/',
      logo: { '@type': 'ImageObject', url: ORIGIN + '/icon-512.png', width: 512, height: 512 },
      description: seo.siteDescription[lang],
      disambiguatingDescription: SITE_ABOUT,
      areaServed: { '@type': 'State', name: 'Andhra Pradesh', alternateName: 'ఆంధ్రప్రదేశ్', containedInPlace: { '@type': 'Country', name: 'India' } },
      knowsAbout: ['Andhra Pradesh government projects', 'Polavaram Irrigation Project', 'Andhra Pradesh state debt and finances',
        'Andhra Pradesh budget', 'Andhra Pradesh districts', 'CAG audit reports on Andhra Pradesh', 'MoSPI project monitoring', 'Andhra Pradesh investment summits'],
      // The same @id dheeco.com gives this site in its own Organization node (subOrganization), so the two sites state
      // the same owner from both ends. Google treats this subdomain as a separate, new site; the trusted parent says so.
      parentOrganization: { '@type': 'Organization', '@id': 'https://dheeco.com/#organization', name: 'Dheeco', url: 'https://dheeco.com/' },
    },
  ]
}

// Share pictures: each page with a card gets its own picture when it has been drawn (scripts/make_cards.py, npm run cards);
// otherwise it shows the site's default picture and the build says how many did. Only the pictures the pages name are
// copied into dist, so a stale one in the cache is never published.
const cardOf = new Map()   // "path|lang" -> { file, title } for pictures that exist
let cardsWanted = 0
{
  mkdirSync(join(DIST, 'share'), { recursive: true })
  for (const c of cardsFor(pages, WEB)) {
    cardsWanted++
    const from = join(CARD_DIR(WEB), c.file)
    if (!existsSync(from)) continue
    copyFileSync(from, join(DIST, 'share', c.file))
    cardOf.set(`${c.path}|${c.lang}`, { file: c.file, title: c.spec.title })
  }
}
const imageOf = (p, lang) => {
  const c = cardOf.get(`${p.path}|${lang}`)
  return c ? { src: `${ORIGIN}/share/${c.file}`, alt: `${c.title}. ${SITE[lang]}` } : { src: `${ORIGIN}/share/default.png`, alt: SHARE_ALT[lang] }
}

function head(p, lang, { noindex = false } = {}) {
  const img = imageOf(p, lang)
  const url = ORIGIN + at(p.path, lang)
  const tab = (p.tabTitle ?? p.title)[lang]   // short enough for a search result; the heading keeps the full words
  const tags = [
    `<meta name="description" content="${esc(p.description[lang])}">`,
    // max-image-preview:large lets Google show the share picture at full size (Discover, rich results).
    noindex ? '<meta name="robots" content="noindex">' : '<meta name="robots" content="max-image-preview:large">',
    ...(noindex ? [] : [`<link rel="canonical" href="${url}">`]),
    ...(noindex ? [] : [
      `<link rel="alternate" hreflang="en" href="${ORIGIN + at(p.path, 'en')}">`,
      `<link rel="alternate" hreflang="te" href="${ORIGIN + at(p.path, 'te')}">`,
      `<link rel="alternate" hreflang="x-default" href="${ORIGIN + at(p.path, 'en')}">`,
    ]),
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(SITE[lang])}">`,
    `<meta property="og:title" content="${esc(tab)}">`,
    `<meta property="og:description" content="${esc(p.description[lang])}">`,
    `<meta property="og:locale" content="${lang === 'te' ? 'te_IN' : 'en_IN'}">`,
    noindex ? '' : `<meta property="og:url" content="${url}">`,
    // A page with figures of its own has its own picture; every other page, and any whose picture is not drawn yet,
    // shows the site's default, so a shared link never appears as bare text.
    `<meta property="og:image" content="${img.src}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(img.alt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:image" content="${img.src}">`,
    ...(p.path === '/' && !noindex ? posterHints : []),
  ].filter(Boolean)
  if (!noindex) {
    const crumbs = [{ name: lang === 'te' ? 'హోమ్' : 'Home', path: '/' }, ...(p.trail ?? []).map((t) => ({ name: t.name[lang], path: t.path })), { name: tab, path: p.path }]
    const ld = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', '@id': url, url, name: tab, description: p.description[lang], inLanguage: lang, dateModified: p.lastmod, isPartOf: { '@type': 'WebSite', name: SITE.en, url: ORIGIN + '/' }, ...(p.about ? { about: p.about } : {}) },
        ...(p.path === '/' ? siteNodes(lang) : []),
        ...(p.ld ?? []),
        ...(p.path === '/' ? [] : [{ '@type': 'BreadcrumbList', itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: ORIGIN + at(c.path, lang) })) }]),
      ],
    }
    // "<" is escaped so no text in the data can close the script element.
    tags.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
  }
  return tags.join('\n    ')
}

function line(l, lang) {
  const t = esc(l.text[lang])
  if (!l.href) return `<li>${t}</li>`
  const href = l.external ? l.href : at(l.href, lang)
  return `<li><a href="${esc(href)}"${l.external ? ' rel="noopener" target="_blank"' : ''}>${t}</a></li>`
}

// A part of the page under its own heading (seo.ts Section). Plain, semantic HTML: h2, p, ul, table, article with h3.
// Short reports are <article>s with their date in a <time>, so a crawler can tell one item from the next and when it is from.
function cellHtml(c, lang) {
  const text = 'text' in c ? c.text : c
  return 'text' in c && c.href ? `<a href="${esc(c.href)}" rel="noopener" target="_blank">${esc(text[lang])}</a>` : esc(text[lang])
}
function section(x, lang) {
  if (x.only && x.only !== lang) return ''
  const parts = [`<h2>${esc(x.heading[lang])}</h2>`]
  if (x.lede) parts.push(`<p>${esc(x.lede[lang])}</p>`)
  for (const g of x.pictures ?? []) parts.push(`<figure><img src="${esc(g.src)}" alt="${esc(g.alt[lang])}" width="1200" height="900" loading="lazy" decoding="async"><figcaption>${esc(g.alt[lang])}</figcaption></figure>`)
  if (x.table && x.table.rows.length) {
    parts.push(`<table><thead><tr>${x.table.head.map((h) => `<th scope="col">${esc(h[lang])}</th>`).join('')}</tr></thead><tbody>${x.table.rows.map((r) => `<tr>${r.map((c) => `<td>${cellHtml(c, lang)}</td>`).join('')}</tr>`).join('')}</tbody></table>`)
  }
  for (const st of x.stories ?? []) {
    const when = st.date ? `<time datetime="${esc(st.date)}">${esc(st.when ? st.when[lang] : lang === 'te' ? dateTe(st.date) : dateEn(st.date))}</time>` : ''
    const kicker = st.kicker || when ? `<p class="pre-kicker">${st.kicker ? esc(st.kicker[lang]) : ''}${st.kicker && when ? ' · ' : ''}${when}</p>` : ''
    const src = st.href ? `<a href="${esc(st.href)}" rel="noopener" target="_blank">${esc(st.source[lang])}</a>` : esc(st.source[lang])
    parts.push(`<article>${kicker}<h3>${esc(st.head[lang])}</h3><p>${esc(st.text[lang])}</p>${st.more ? `<p>${esc(st.more[lang])}</p>` : ''}<p class="pre-src">${lang === 'te' ? 'ఆధారం' : 'Source'}: ${src}</p></article>`)
  }
  if (x.lines?.length) parts.push(`<ul>${x.lines.map((l) => line(l, lang)).join('')}</ul>`)
  if (x.note) parts.push(`<p class="pre-note">${esc(x.note[lang])}</p>`)
  return `<section>${parts.join('')}</section>`
}
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTHS_TE = ['జనవరి', 'ఫిబ్రవరి', 'మార్చి', 'ఏప్రిల్', 'మే', 'జూన్', 'జూలై', 'ఆగస్టు', 'సెప్టెంబర్', 'అక్టోబర్', 'నవంబర్', 'డిసెంబర్']
const dateEn = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return !m ? String(y) : !d ? `${MONTHS_EN[m - 1]} ${y}` : `${d} ${MONTHS_EN[m - 1]} ${y}` }
const dateTe = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return !m ? String(y) : !d ? `${y} ${MONTHS_TE[m - 1]}` : `${y} ${MONTHS_TE[m - 1]} ${d}` }

function body(p, lang) {
  const other = lang === 'te' ? 'en' : 'te'
  const nav = seo.footerLinks.map((l) => `<a href="${at(l.href, lang)}">${esc(l.text[lang])}</a>`).join(' · ')
  // A project page's plain version gets the same heading size as the app's page (see index.css), so a phone does not
  // see a small heading replaced by a bigger one: that second, bigger paint is what Google counts as the load time.
  // Measured on 10 project pages (4G phone, slow CPU): the load time stays at the first paint, 1.2 to 2.3 s, instead of 4.3 s.
  // Other pages are left alone: their app content differs from this text, so matching one heading did not help.
  const kind = /^\/projects\/\d+$/.test(p.path) ? ' data-kind="project"' : ''
  // The closing note used to say "The full page is loading." It sat on every English page, and a search snippet or an
  // answer engine could quote it as if it were the page's content. It now says only what is true of every page, and
  // data-nosnippet keeps it out of snippets anyway.
  return `<main class="pre"${kind} lang="${lang}">
      <p class="pre-site"><a href="${at('/', lang)}">${esc(SITE[lang])}</a> · <a href="${at(p.path, other)}" lang="${other}" hreflang="${other}">${other === 'te' ? 'తెలుగు' : 'English'}</a></p>
      <h1>${esc(p.title[lang])}</h1>
      <p class="pre-lede">${esc(p.description[lang])}</p>
      ${p.notice ? `<p class="pre-notice">${esc(p.notice[lang])}</p>` : ''}
      ${p.lines.length ? `<ul>${p.lines.map((l) => line(l, lang)).join('')}</ul>` : ''}
      ${(p.sections ?? []).map((x) => section(x, lang)).join('')}
      <p class="pre-note" data-nosnippet>${p.note ? esc(p.note[lang]) : lang === 'te' ? 'ఇక్కడ ప్రతి అంకె ప్రభుత్వ పత్రం నుంచే, ఆ పత్రానికి లింకుతో.' : 'Every number here is from a government paper, with the paper linked.'}</p>
      <nav class="pre-nav">${nav} · <a href="https://dheeco.com/">${lang === 'te' ? 'AP Fact Check, Dheeco రూపొందించింది' : 'AP Fact Check by Dheeco'}</a> · <a href="https://strata.dheeco.com/">${lang === 'te' ? 'Dheeco నుండి మరొకటి: Strata, AI వార్తలు' : 'Also by Dheeco: Strata, AI news'}</a></nav>
    </main>`
}

function render(p, lang, opts) {
  return template
    .replace('<html lang="en">', `<html lang="${lang}">`)
    .replace('<title>AP Fact Check</title>', `<title>${esc(full(p.tabTitle ?? p.title, lang))}</title>\n    ${head(p, lang, opts)}`)
    .replace('<div id="root"></div>', `<div id="root">${body(p, lang)}</div>`)
}

// Home's English page is index.html itself, so the root address and every cached shell hold it.
let files = 0
for (const p of pages) {
  for (const lang of LANGS) {
    const where = at(p.path, lang)
    const file = where === '/' ? join(DIST, 'index.html') : join(DIST, where, 'index.html')
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, render(p, lang))
    files++
  }
}
// The 404 page is the app too: its script shows the "not here" page, in the reader's language.
// It marks itself (data-kind="notfound"): Firebase serves this file, with a real 404 status, for every address it has no
// file for, including a bad record inside a known section (/paper/cGFydmF0aG, a link pasted with a citation mark).
// The app reads that mark for the first address and shows "not here" instead of guessing a record (src/lib/prerendered.ts).
writeFileSync(join(DIST, '404.html'), render(seo.notFoundPage, 'en', { noindex: true }).replace('<main class="pre"', '<main class="pre" data-kind="notfound"'))

/* ------------------------------------------------------------------ sitemaps and robots.txt */
const NOTE = '<!-- Written by web/scripts/prerender.mjs at build time, from the same page list as the pages. -->'
for (const lang of LANGS) {
  const urls = pages.map((p) => `  <url>
    <loc>${ORIGIN + at(p.path, lang)}</loc>
    <lastmod>${p.lastmod}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="${ORIGIN + at(p.path, 'en')}"/>
    <xhtml:link rel="alternate" hreflang="te" href="${ORIGIN + at(p.path, 'te')}"/>
    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN + at(p.path, 'en')}"/>
  </url>`).join('\n')
  writeFileSync(join(DIST, `sitemap-${lang}.xml`), `<?xml version="1.0" encoding="UTF-8"?>\n${NOTE}\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`)
}
const newest = pages.reduce((m, p) => (p.lastmod > m ? p.lastmod : m), '')
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n${NOTE}\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${LANGS.map((l) => `  <sitemap>\n    <loc>${ORIGIN}/sitemap-${l}.xml</loc>\n    <lastmod>${newest}</lastmod>\n  </sitemap>`).join('\n')}\n</sitemapindex>\n`)
writeFileSync(join(DIST, 'robots.txt'), `# Public data site. Everything here may be crawled and indexed.
#
# /api/ is NOT blocked on purpose. Blocking it also stops a search engine's renderer from fetching the
# live data a page shows, and the page then looks broken to it. The API keeps its JSON out of search
# results itself, with an "X-Robots-Tag: noindex" header on every answer.
User-agent: *
Allow: /

Sitemap: ${ORIGIN}/sitemap.xml
`)

// llms.txt: a plain map of the site for the AI assistants that read it (the llmstxt.org format). It
// carries no figures, only what the site is, the rules every page keeps, and where the main pages are, so
// nothing here can go out of date against the data. Counts are taken from the page list of this build.
{
  const count = (prefix) => pages.filter((p) => p.path.startsWith(prefix)).length
  const link = (path, name, note) => `- [${name}](${ORIGIN}${path}): ${note}`
  writeFileSync(join(DIST, 'llms.txt'), `# ${SITE.en} (${SITE.te})

> ${seo.siteDescription.en}

${SITE_ABOUT} Written for anyone who follows Andhra Pradesh: people in the state, Telugu speakers in Telangana and other states, and Telugu families abroad. The full text of every page, with its figures and papers, is in ${ORIGIN}/llms-full.txt.

Every figure on this site is taken from a government paper (state budget books, CAG reports and accounts, RBI, MoSPI, Parliament answers, Press Information Bureau releases, district collectorate sites) and is shown with that paper's name, date and link. Newspapers appear only as labelled reports, never mixed with government figures; where the state has not published a figure (the 2026 Partnership Summit), the Reports section shows each newspaper's figure with the paper named and marked as a news report. Figures are shown as printed: the site adds no totals, shares or rankings of its own. When two official papers disagree, both are shown. Every page exists in English and in Telugu (the Telugu address adds /te in front).

## Main pages

${[
  link('/projects', 'Projects', `${count('/projects/')} government project records, each with status, cost and progress as printed and the paper behind each figure`),
  link('/districts', 'Districts', `${count('/districts/')} district pages for the 28 districts of Andhra Pradesh`),
  link('/finances', 'State debt and finances', 'debt, deficits, income and interest by year, as RBI, the CAG and the budget papers print them'),
  link('/finances/departments', 'Department spending', 'budget estimate, revised estimate and actual figure for every demand for grants'),
  link('/state-facts', 'State facts', 'Reserve Bank of India indicators for Andhra Pradesh'),
  link('/investments', 'Investment promises', 'investment summit MoUs and what the state reported as grounded'),
  link('/reports', 'Reports', 'one subject in full, such as the 2026 Partnership Summit: every reported figure, the paper behind it, and where papers disagree'),
  link('/documents', 'Government papers', `${count('/documents/')} official papers, each with its own page and its official link`),
  link('/factcheck', 'Claims', 'statements checked against the papers'),
].join('\n')}

## About

${[
  link('/about', 'About', 'why the site exists and the rules it keeps'),
  link('/sources', 'Sources and method', 'where the figures come from and how they are read'),
].join('\n')}

Sitemap: ${ORIGIN}/sitemap.xml
`)
}

// llms-full.txt: the plain text of every English page, in one file, for the answer engines that read it instead of
// crawling 1,500 pages. It is the same words the pages' plain HTML carries (title, description, lines, with each
// line's link), written by the same build, so it can never say more or less than the site. Telugu pages are named
// by address; their text is the same record in Telugu.
{
  const out = [`# ${SITE.en}: every page in full`, '', SITE_ABOUT, '',
    `Each section is one page. The Telugu page is the same address with /te in front. Built ${seo.TODAY}.`, '']
  for (const p of pages) {
    out.push(`## ${p.title.en}`, `${ORIGIN}${p.path}`, '', p.description.en)
    if (p.notice) out.push(`Note: ${p.notice.en}`)
    for (const l of p.lines) out.push(`- ${l.text.en}${l.href ? ` (${l.external ? l.href : ORIGIN + l.href})` : ''}`)
    for (const x of p.sections ?? []) {
      if (x.only && x.only !== 'en') continue
      out.push('', `### ${x.heading.en}`)
      if (x.lede) out.push(x.lede.en)
      if (x.table?.rows.length) {
        out.push(`| ${x.table.head.map((h) => h.en).join(' | ')} |`, `|${x.table.head.map(() => ' --- |').join('')}`)
        for (const r of x.table.rows) out.push(`| ${r.map((c) => ('text' in c ? c.text.en : c.en).replace(/\|/g, '/')).join(' | ')} |`)
      }
      for (const st of x.stories ?? []) out.push('', `${st.kicker ? st.kicker.en + ', ' : ''}${st.date ? (st.when?.en ?? dateEn(st.date)) + ': ' : ''}${st.head.en}`, st.text.en, ...(st.more ? [st.more.en] : []), `Source: ${st.source.en}${st.href ? ` (${st.href})` : ''}`)
      for (const l of x.lines ?? []) out.push(`- ${l.text.en}${l.href ? ` (${l.external ? l.href : ORIGIN + l.href})` : ''}`)
      if (x.note) out.push(x.note.en)
    }
    out.push('')
  }
  writeFileSync(join(DIST, 'llms-full.txt'), out.join('\n'))
}

console.log(`Share pictures: ${cardOf.size} of ${cardsWanted} pages with figures have their own picture${cardOf.size < cardsWanted ? `; the other ${cardsWanted - cardOf.size} show the default. Run: npm run cards` : ''}.`)
console.log(`Pre-rendered ${files} pages (${pages.length} addresses in English and Telugu), 404.html, sitemaps, robots.txt and llms.txt.`)
