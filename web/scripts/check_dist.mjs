// Run by Firebase just before every deploy (the "predeploy" step in firebase.web.json), and by hand:
//   node web/scripts/check_dist.mjs [folder]
// It refuses a deploy of a build that is missing its pre-rendered pages. On 22 Oct 2026 a build on
// Windows stopped after `vite build` (the pre-render step refused a CRLF index.html), left only the
// empty shell in web/dist, and that went to the preview and nearly to the live site: every address but
// the home page answered 404. Nothing is deployed unless every check here passes.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = process.argv[2] ?? join(root, 'dist')
const problems = []
const count = (dir, name) => {
  let n = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) n += count(p, name)
    else if (e.name === name) n++
  }
  return n
}
if (!existsSync(join(dist, 'index.html'))) problems.push(`${dist} has no index.html: run npm run build in web first`)
else {
  const pages = count(dist, 'index.html')
  if (pages < 1000) problems.push(`only ${pages} pages in ${dist} (a full build has about 1618). The pre-render step did not run or did not finish: read the output of npm run build above the last line.`)
  const home = readFileSync(join(dist, 'index.html'), 'utf8')
  if (!home.includes('class="pre"')) problems.push('the home page has no pre-rendered content')
  if (home.includes('\r')) problems.push('the home page has CRLF line endings: the security hash of its theme script will not match')
  for (const f of ['404.html', 'sitemap.xml', 'robots.txt']) if (!existsSync(join(dist, f))) problems.push(`${f} is missing`)
  const pics = existsSync(join(dist, '3d')) ? readdirSync(join(dist, '3d'), { recursive: true }).filter((f) => /\.(webp|pack)$/.test(f)).length : 0
  if (pics < 190) problems.push(`only ${pics} files of the real places in dist/3d (expected about 200)`)
  for (const f of ['favicon.svg', 'favicon.ico', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'manifest.webmanifest', 'share/default.png']) if (!existsSync(join(dist, f))) problems.push(`${f} is missing (icons and the app manifest)`)
  if (!home.includes('rel="manifest"')) problems.push('the home page does not link the app manifest')
  // Every project, district and daily page has its own share picture, and the file it names is there. A page whose
  // picture is not drawn falls back to the default; that is allowed only on purpose (SHARE_CARDS_OPTIONAL=1).
  {
    let plain = 0, dead = 0, own = 0
    for (const base of ['projects', 'districts', 'paper', 'te/projects', 'te/districts', 'te/paper']) {
      const dir = join(dist, base)
      if (!existsSync(dir)) continue
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const f = join(dir, e.name, 'index.html')
        if (!e.isDirectory() || !existsSync(f)) continue
        const src = /<meta property="og:image" content="[^"]*\/share\/([^"]+)">/.exec(readFileSync(f, 'utf8'))?.[1]
        if (!src || src === 'default.png') plain++
        else if (!existsSync(join(dist, 'share', src))) dead++
        else own++
      }
    }
    if (dead) problems.push(`${dead} pages name a share picture that is not in dist/share`)
    if (plain && !process.env.SHARE_CARDS_OPTIONAL) problems.push(`${plain} pages have no picture of their own yet (${own} do). Run: npm run cards, then npm run build. To deploy anyway, set SHARE_CARDS_OPTIONAL=1.`)
    else if (plain) console.warn(`Note: ${plain} pages show the default share picture (SHARE_CARDS_OPTIONAL is set).`)
  }
  if (statSync(join(dist, 'index.html')).size < 5000) problems.push('the home page is only the empty shell')
  // Bing and AI search: the IndexNow key file and llms.txt must ship with the pages.
  if (!readdirSync(dist).some((f) => /^[0-9a-f]{32}\.txt$/.test(f))) problems.push('the IndexNow key file is missing from dist (it lives in web/public)')
  // Bing's ownership proof. The old site shipped it; the new one dropped it at the cutover on 22 Oct 2026 and
  // nobody noticed, because nothing checked. Without it Bing Webmaster Tools stops treating us as the owner.
  const bing = join(dist, 'BingSiteAuth.xml')
  if (!existsSync(bing) || !/<user>[0-9A-F]{32}<\/user>/.test(readFileSync(bing, 'utf8'))) problems.push('BingSiteAuth.xml is missing or has no user id (it lives in web/public): Bing would stop treating the site as ours')
  if (!existsSync(join(dist, 'llms.txt'))) problems.push('llms.txt is missing: the pre-render step did not finish')
  // Visitor counting. The redesign shipped without it and nobody noticed for weeks (28 Oct 2026): the old
  // site's tag lived in a folder the new site does not build, and the new security policy blocked Google's
  // hosts besides. So a deploy now needs both: the measurement id and Google's tag address in the built
  // code, and a security policy in firebase.web.json that lets the tag load and send.
  {
    const id = (/MEASUREMENT_ID[^'"]*['"](G-[A-Z0-9]{6,})['"]/.exec(readFileSync(join(root, 'src/lib/analytics.ts'), 'utf8')) ?? [])[1]
    const js = existsSync(join(dist, 'assets')) ? readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(dist, 'assets', f), 'utf8')).join('\n') : ''
    if (!process.env.ANALYTICS_OFF) {
      if (!id) problems.push('src/lib/analytics.ts names no measurement id (G-...)')
      else if (!js.includes(id)) problems.push(`the built code does not carry the measurement id ${id}: visitors would not be counted. (A build with VITE_GA_MEASUREMENT_ID set to empty does this; to deploy without counting on purpose, set ANALYTICS_OFF=1.)`)
      if (!js.includes('googletagmanager.com/gtag/js')) problems.push('the built code does not load Google\'s tag: visitors would not be counted')
      const hosting = JSON.parse(readFileSync(join(root, '..', 'firebase.web.json'), 'utf8')).hosting
      const csp = (hosting.headers ?? []).flatMap((h) => h.headers ?? []).find((h) => h.key === 'Content-Security-Policy')?.value ?? ''
      const dir = (name) => (new RegExp(`(?:^|;)\\s*${name}\\s+([^;]*)`).exec(csp) ?? [, ''])[1]
      if (!dir('script-src').includes('googletagmanager.com')) problems.push('firebase.web.json: script-src does not allow googletagmanager.com, so the tag would be blocked')
      if (!dir('connect-src').includes('google-analytics.com')) problems.push('firebase.web.json: connect-src does not allow google-analytics.com, so nothing counted would reach Google')
    }
  }
}
// The deploy target itself. On 3 Dec 2026 a plain `firebase deploy` (no --config) read firebase.json, which still
// pointed at the September app in ap-nadu-nedu/dist and ran no check, and that two-month-old site stayed live for
// days. Both files must now say the same thing, so whichever one a command picks, it publishes web/dist and runs
// this script first. This check can only run when the command reached this script, so the real protection is that
// firebase.json carries the same predeploy step; this keeps the two from drifting apart again.
{
  const read = (f) => { try { return JSON.parse(readFileSync(join(root, '..', f), 'utf8')) } catch { return null } }
  const a = read('firebase.json'), b = read('firebase.web.json')
  if (!a || !b) problems.push('firebase.json or firebase.web.json is missing or not valid JSON')
  else {
    if (JSON.stringify(a) !== JSON.stringify(b)) problems.push('firebase.json and firebase.web.json differ: a deploy without --config would publish something else. Copy firebase.web.json over firebase.json.')
    for (const [name, c] of [['firebase.json', a], ['firebase.web.json', b]]) {
      if (c.hosting?.public !== 'web/dist') problems.push(`${name} publishes "${c.hosting?.public}", not web/dist`)
      if (!JSON.stringify(c.hosting?.predeploy ?? '').includes('check_dist.mjs')) problems.push(`${name} does not run web/scripts/check_dist.mjs before a deploy`)
    }
  }
}
if (problems.length) {
  console.error('\nDo not deploy this build:\n - ' + problems.join('\n - ') + '\n')
  process.exit(1)
}
console.log('dist looks complete: safe to deploy.')
