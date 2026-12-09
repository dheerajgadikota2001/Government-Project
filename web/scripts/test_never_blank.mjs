// A page must never go blank because one of its files did not arrive (run: npm run test:never-blank, after npm run build).
//
// WHY
// On 1 Dec 2026 Search Console showed our pages "Crawled - currently not indexed", and the URL Inspection screenshot
// of the home page was empty. Google's renderer skips files when it hits its own fetch limit ("Other error" in the
// page resources list). The app had no error boundary, so one skipped file made React drop the whole page, including
// the facts the server had written into the HTML. Reproduced locally: Polavaram had 4,619 words with every file and
// 0 with json-polavaram or View3D blocked. A reader on a weak 2G connection in a village gets the same blank screen.
//
// HOW
// For each page below, one clean load lists every script and data file the page asks for. Then the page is loaded
// again once per file, with only that file refused (every attempt, so the retry in src/components/safe.tsx fails too).
// After each load the words inside #root are counted. A page passes when, with any one file refused, it still shows
// at least the words the server wrote for it (<main class="pre">). That is the floor Google and the reader keep.
//
// The site is served from dist exactly as Firebase would, with /api answered 503 so the data comes from the build.
// It needs Playwright's Chromium, which the site itself does not depend on. Once per computer:
//   npm i --no-save playwright && npx playwright install chromium
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

let chromium
try { ({ chromium } = await import('playwright')) } catch {
  console.error('Playwright is not installed. Once per computer: npm i --no-save playwright && npx playwright install chromium')
  process.exit(2)
}

const WEB = fileURLToPath(new URL('..', import.meta.url))
const DIST = path.join(WEB, 'dist')
const HOST = 'apfactcheck.dheeco.com'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain', '.glb': 'model/gltf-binary' }

// The pages Google and readers reach most, one of each kind. --quick checks only the first two.
const PAGES = ['/', '/projects/613', '/news', '/districts/chittoor', '/paper/krishna', '/investments', '/te/projects/613']
// --pages /news,/paper/krishna checks only those; --quick the first two; --addresses only the address checks at the end.
const only = process.argv.includes('--pages') ? process.argv[process.argv.indexOf('--pages') + 1].split(',') : null
const pages = only ?? (process.argv.includes('--addresses') ? [] : process.argv.includes('--quick') ? PAGES.slice(0, 2) : PAGES)

function fileFor(p) {
  const clean = decodeURIComponent(p.split('?')[0])
  for (const c of [path.join(DIST, clean), path.join(DIST, clean + '.html'), path.join(DIST, clean, 'index.html')]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
  }
  return null
}
const words = (s) => s.split(/\s+/).filter(Boolean).length


const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] })

// The floor: the words of the server's page itself, counted the same way as the app's (innerText of #root), in a browser
// with JavaScript off. Counting the HTML text directly split entities such as &amp; into extra words.
async function staticWords(url) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, javaScriptEnabled: false })
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url())
    const f = u.hostname === HOST ? fileFor(u.pathname) : null
    return f ? route.fulfill({ status: 200, body: fs.readFileSync(f), headers: { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' } }) : route.fulfill({ status: 204, body: '' })
  })
  const page = await ctx.newPage()
  await page.goto(`https://${HOST}${url}`, { waitUntil: 'load', timeout: 60000 })
  const n = words(await page.evaluate(() => document.getElementById('root')?.innerText ?? ''))
  await ctx.close()
  return n
}

async function load(url, refuse) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' })
  const asked = new Set()
  let refused = 0
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.hostname !== HOST) return route.fulfill({ status: 204, body: '' })
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 503, body: '{}', contentType: 'application/json' })
    if (/\.(js|json)$/.test(u.pathname)) asked.add(u.pathname)
    if (refuse && u.pathname === refuse) { refused++; return route.abort('failed') }
    const f = fileFor(u.pathname)
    const body = f ? fs.readFileSync(f) : fs.readFileSync(path.join(DIST, '404.html'))
    return route.fulfill({ status: f ? 200 : 404, body, headers: { 'content-type': TYPES[path.extname(f || '404.html')] || 'application/octet-stream' } })
  })
  const page = await ctx.newPage()
  const crashes = []
  page.on('pageerror', (e) => crashes.push(String(e).slice(0, 140)))
  await page.goto(`https://${HOST}${url}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {})
  // The retry waits 1.2 s; give the second attempt and React time to settle.
  await page.waitForTimeout(3500)
  const text = await page.evaluate(() => document.getElementById('root')?.innerText ?? '').catch(() => '')
  await ctx.close()
  return { words: words(text), asked: [...asked], refused, crashes }
}

let ok = true
for (const url of pages) {
  const floor = await staticWords(url)
  const clean = await load(url)
  const files = clean.asked.filter((f) => f.startsWith('/assets/'))
  console.log(`\n${url}: ${clean.words} words with every file, ${floor} written by the server, ${files.length} files to refuse one at a time`)
  if (clean.words < floor) { ok = false; console.log(`FAIL even with every file the page shows fewer words than the server wrote`) }
  for (const f of files) {
    const r = await load(url, f)
    const name = path.basename(f)
    if (!r.refused) { console.log(`SKIP ${name}: not asked for on this load`); continue }
    const pass = r.words >= floor
    if (!pass) ok = false
    if (!pass || process.argv.includes('--verbose')) console.log(`${pass ? 'PASS' : 'FAIL'} ${name} refused: ${r.words} words${r.crashes.length ? `  [${r.crashes[0]}]` : ''}`)
  }
  console.log(`done ${url}`)
}
// Addresses the site does not have. Firebase answers them with 404.html (as fileFor does above); the app must then say
// "not here" instead of reading the address as a record, offer the nearest district for a mistyped one, and record pages
// must end with the share card.
for (const [url, want, label] of [
  ['/paper/cGFydmF0aG', ['This page is not here'], 'a bad paper address shows not-found, not the first district'],
  ['/paper/krishnaa', ['This page is not here', 'Did you mean', 'Krishna district paper'], 'a mistyped district paper offers the right one'],
  ['/projects/99999999', ['This page is not here'], 'an unknown project number shows not-found'],
  ['/projects/613', ['Send this page to someone', 'WhatsApp'], 'a record page ends with the share card'],
  ['/news', ['Andhra Pradesh news from official sources', 'Send this page to someone'], 'the news page renders with its share card'],
]) {
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' })
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.hostname !== HOST) return route.fulfill({ status: 204, body: '' })
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 503, body: '{}', contentType: 'application/json' })
    const f = fileFor(u.pathname)
    return route.fulfill({ status: f ? 200 : 404, body: fs.readFileSync(f ?? path.join(DIST, '404.html')), headers: { 'content-type': TYPES[path.extname(f || '404.html')] || 'application/octet-stream' } })
  })
  const page = await ctx.newPage()
  await page.goto(`https://${HOST}${url}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(2500)
  const text = await page.evaluate(() => document.body.innerText).catch(() => '')
  const missing = want.filter((w) => !text.includes(w))
  if (missing.length) ok = false
  console.log(`${missing.length ? 'FAIL' : 'PASS'} ${label}${missing.length ? `  [missing: ${missing.join(', ')}]` : ''}`)
  await ctx.close()
}

await browser.close()
console.log(ok ? '\nNo page went below its server-written facts with any one file refused.' : '\nSome page lost its facts when a file was refused. Wrap that part in <Optional> or the page in <KeepFacts> (src/components/safe.tsx).')
process.exit(ok ? 0 : 1)
