// The satellite pictures, what is said about them, and the 3D models that stand on them, held to one another.
//
// WHY
// A picture from space is the site's strongest kind of evidence, because nobody has to be believed. It is worth that only
// while the date under it is the day it was taken, the words match what is in it, and the model beside it is made from the
// same picture. Those live in eight files. A new picture that reaches seven of them would tell a reader something untrue.
//
// WHAT IT CHECKS (no build needed): npm run test:space
//  1. every picture: the file is there, 1200 by 900 dots, small, and its name carries its date; no stray files
//  2. a place's pictures run from old to new, one to a winter, none covered by cloud
//  3. what we say about each place: every place once, both languages with the same numbers, no em dash
//  4. the pictures' places against the project pages, both ways
//  5. the reports: the pair on the card is two pictures of one place, and App.tsx knows every report's address
//  6. the models: made from the newest picture, same labels in the words as in the scene, nothing drawn off the picture
//  7. the models' files (public/3d/p and /s): there, named by their contents, small enough for a phone, no stray ones
//  8. the credits the licences ask for are printed where the pictures and the models are
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spaceFacts } from './build_space_facts.mjs'

const web = fileURLToPath(new URL('..', import.meta.url))
const read = (f) => readFileSync(join(web, f), 'utf8')
const json = (f) => JSON.parse(read(f))
let failed = 0
const fail = (m) => { failed++; console.error('FAIL', m) }
const pass = (m) => console.log('PASS', m)
/** One line for a group of checks: the faults, or a single pass. */
const group = (name, faults) => { if (faults.length) for (const f of faults.slice(0, 12)) fail(`${name}: ${f}`); else pass(name) }

// The site's own modules, bundled so the test reads what the site reads.
const entry = join(tmpdir(), `space-${process.pid}.mjs`)
await build({
  stdin: { contents: `export { SPACE_COUNT, SPACE_OF } from '@/lib/space-sites'; export { REPORTS } from '@/lib/reports'; export { PLACE_NAMES, PLACE_PINS, placeNote } from '@/lib/place-words'; export { PLACES } from '@/three/scenes/places/structures'; export { FILES } from '@/three/scenes/places/files'; export { SHARED } from '@/three/scenes/places/shared.gen'; export { bigWorks } from '@/lib/bigworks'; export { projects } from '@/lib/data-projects'`, resolveDir: web, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: entry, alias: { '@': join(web, 'src') }, logLevel: 'error',
})
const { SPACE_COUNT, SPACE_OF, REPORTS, PLACE_NAMES, PLACE_PINS, placeNote, PLACES, FILES, SHARED, bigWorks, projects } = await import(pathToFileURL(entry).href)
const space = json('src/data/space.json'), notes = json('src/data/space_notes.json')
const slugs = Object.keys(space.sites).sort()
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
const nums = (s) => (s.match(/\d[\d,.]*/g) ?? []).map((d) => d.replace(/[.,]$/, '')).sort().join(' ')

/** Width and height from a WebP file's own header, in any of its three forms. */
function webpSize(f) {
  const b = readFileSync(f), kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)]
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)] }
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
}

// 1 and 2
const files = [], order = []
for (const s of slugs) {
  const list = space.sites[s].pictures
  if (list.length < 2) order.push(`${s} has ${list.length} picture(s): nothing to compare`)
  for (const [i, p] of list.entries()) {
    const f = join(web, 'public/space', p.file)
    if (p.file !== `${s}-${p.date.replace(/-/g, '')}.webp`) files.push(`${p.file} does not carry its place and date (${p.date})`)
    if (!existsSync(f)) { files.push(`${p.file} is missing`); continue }
    const [w, h] = webpSize(f)
    if (w !== space.size[0] || h !== space.size[1]) files.push(`${p.file} is ${w} by ${h}`)
    if (statSync(f).size > 330 * 1024) files.push(`${p.file} is ${Math.round(statSync(f).size / 1024)} KB: too heavy for a phone`)
    if (p.covered > 0.06) files.push(`${p.file}: ${Math.round(p.covered * 100)}% of it is cloud or missing`)
    if (i && p.date <= list[i - 1].date) order.push(`${s}: ${p.date} comes after ${list[i - 1].date}`)
    if (p.date > space.made) order.push(`${s}: ${p.date} is later than the day the set was made (${space.made})`)
  }
}
const named = new Set(slugs.flatMap((s) => space.sites[s].pictures.map((p) => p.file)))
for (const f of readdirSync(join(web, 'public/space'))) if (!named.has(f)) files.push(`${f} is not used by any place`)
group(`${named.size} pictures are there, the right size, named by date, and clear`, files)
group(`each of the ${slugs.length} places runs from its oldest picture to its newest`, order)

// 3
const words = []
if (!same(notes.sites.map((n) => n.slug), slugs)) words.push('space_notes.json and space.json do not list the same places')
for (const n of notes.sites) for (const [k, v] of Object.entries(n)) {
  if (!v || typeof v !== 'object' || !('en' in v)) continue
  if (!v.te || !/[\u0C00-\u0C7F]/.test(v.te)) words.push(`${n.slug}.${k}: no Telugu`)
  else if (nums(v.en) !== nums(v.te)) words.push(`${n.slug}.${k}: numbers differ (${nums(v.en)} / ${nums(v.te)})`)
  if (/—|--/.test(v.en + v.te)) words.push(`${n.slug}.${k}: a dash we do not use`)
}
// a year or month named in the words must be the day of one of that place's own pictures
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
for (const n of notes.sites) for (const k of ['then', 'now']) for (const m of (n[k]?.en ?? '').matchAll(/picture of (\w+) (20\d\d)/g)) {
  const want = `${m[2]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}`
  if (!space.sites[n.slug].pictures.some((p) => p.date.startsWith(want))) words.push(`${n.slug}.${k}: names a picture of ${m[1]} ${m[2]}, and there is none`)
}
const kinds = new Set([...read('src/components/space-compare.tsx').matchAll(/\['(\w+)', \{ en: '/g)].map((m) => m[1]))
for (const n of notes.sites) {
  if (!kinds.has(n.kind)) words.push(`${n.slug}: its kind of work, ${n.kind}, is not one the report page shows`)
  if (JSON.stringify(n.name) !== JSON.stringify(PLACE_NAMES[n.slug])) words.push(`${n.slug}: the report and the model call it by different names`)
}
group('what is said about each place is in both languages, with the same numbers, about pictures we have', words)

// the facts beside the pictures are the register's, today's
const facts = [], printed = json('src/data/space_facts.json'), now = await spaceFacts()
if (JSON.stringify(printed) !== JSON.stringify(now)) facts.push('space_facts.json is not what the register prints; run node scripts/build_space_facts.mjs')
for (const [slug, f] of Object.entries(now)) if (!f.paper || (f.pct == null && !f.step)) facts.push(`${slug}: no paper says how far the work has come`)
group(`what the papers print about each of the ${Object.keys(now).length} works stands beside its pictures, each fact with its paper`, facts)

// 4
const pages = [], ids = new Set(projects.map((p) => p.id))
if (!same(new Set(Object.values(SPACE_OF)), slugs) || SPACE_COUNT !== slugs.length) pages.push('space-sites.ts and space.json do not list the same places')
for (const [id, slug] of Object.entries(SPACE_OF)) {
  if (!ids.has(Number(id))) pages.push(`project ${id} (${slug}) is not on the site`)
}
// several records may share a place (three highways meet at Sabbavaram); the report links to one of them
for (const n of notes.sites) if (SPACE_OF[n.project] !== n.slug) pages.push(`${n.slug}: the report links to project ${n.project}, whose page shows ${SPACE_OF[n.project] ?? 'no place'}`)
group('every place belongs to a project page, and the page finds it', pages)

// 5
const reps = [], app = read('src/App.tsx')
for (const r of REPORTS) {
  if (r.kind !== 'summit' && !app.includes(`r.arg === '${r.slug}'`)) reps.push(`App.tsx does not send /reports/${r.slug} to its own page`)
  if (!r.pair) continue
  const slug = r.pair.now.file.replace(/-\d{8}\.webp$/, ''), list = space.sites[slug]?.pictures ?? []
  for (const k of ['then', 'now']) if (!list.some((p) => p.file === r.pair[k].file && p.date === r.pair[k].date)) reps.push(`${r.slug}: the card's "${k}" picture is not one of ${slug}'s`)
  if (list.at(-1)?.file !== r.pair.now.file) reps.push(`${r.slug}: the card's newest picture is not the newest we have (${list.at(-1)?.file})`)
  if (r.pair.then.date >= r.pair.now.date) reps.push(`${r.slug}: the card's pictures are in the wrong order`)
}
group(`the ${REPORTS.length} reports have a page, and the pair on the card is the oldest story against the newest day`, reps)

// 6
// a small cloud on the newest picture is no harm in the report, but it would lie on the model's ground: space_sites.json then
// names a clearer day for the model, and the note under it prints that day
const CLEARER = Object.fromEntries(json('data-inputs/space_sites.json').sites.filter((s) => s.model && s.model.instead_of === space.sites[s.slug]?.pictures.at(-1)?.date).map((s) => [s.slug, s.model.day]))
const models = []
for (const slug of Object.keys(PLACES)) {
  const newest = space.sites[slug]?.pictures.at(-1)
  if (!newest) { models.push(`${slug} has a model and no pictures`); continue }
  if (FILES[slug]?.date !== (CLEARER[slug] ?? newest.date)) models.push(`${slug}: the model stands on the picture of ${FILES[slug]?.date} and should stand on that of ${CLEARER[slug] ?? newest.date}; run scripts/make_places.py`)
  if (!same(PLACE_PINS[slug]?.map(([id]) => id) ?? [], PLACES[slug].pins.map((p) => p.id))) models.push(`${slug}: the labels do not match the points in the scene`)
  for (const [id, w] of PLACE_PINS[slug] ?? []) if (nums(w.en) !== nums(w.te)) models.push(`${slug}.${id}: numbers differ between the languages`)
  const off = ([x, y]) => x < 0 || y < 0 || x > 1200 || y > 900
  for (const s of PLACES[slug].structures) if ((s.kind === 'hall' || typeof s.at?.[0] !== 'number' ? s.at ?? (s.a ? [s.a, s.b] : s.items ?? []) : [s.at]).some(off)) models.push(`${slug}: a ${s.kind} is drawn outside the picture`)
  for (const p of PLACES[slug].pins) if ([p.at, p.from, p.look].some((q) => q && off(q))) models.push(`${slug}.${p.id}: the label, or the spot a reader is put on, is outside the picture`)
}
if (!same(Object.keys(PLACES), slugs) || !same(Object.keys(FILES), slugs) || !same(Object.keys(PLACE_NAMES), slugs) || !same(Object.keys(PLACE_PINS), slugs)) models.push('structures.ts, files.ts, place-words.ts and space.json do not list the same places')
group(`the ${Object.keys(PLACES).length} models stand on the newest picture of their place, and the words agree with them`, models)

// 7
const packs = [], LIMIT = { pack: 300, kinds: 200, photo: 1500, mid: 560, small: 180, farFine: 800, far: 325, farSmall: 100 }, seen = { p: new Set(), s: new Set() }
const checkFile = (dir, name, most) => {
  seen[dir].add(name)
  const f = join(web, 'public/3d', dir, name)
  if (!existsSync(f)) { packs.push(`${dir}/${name} is missing`); return 0 }
  const b = readFileSync(f)
  if (createHash('sha256').update(b).digest('hex').slice(0, 8) !== name.match(/-([0-9a-f]{8})\.\w+$/)?.[1]) packs.push(`${dir}/${name}: the name does not match what is in it, and browsers keep it for a year`)
  if (b.length > most * 1024) packs.push(`${dir}/${name} is ${Math.round(b.length / 1024)} KB, over ${most}`)
  return b.length / 1024
}
const phone = [], desk = []
for (const [slug, f] of Object.entries(FILES)) { const kb = Object.fromEntries(Object.entries(LIMIT).map(([k, most]) => [k, f[k] ? checkFile('p', f[k], most) : (packs.push(`${slug} has no ${k} file`), 0)])); phone.push(kb.pack + kb.small + kb.farSmall); desk.push(kb.pack + kb.mid + kb.far) }
for (const [k, name] of Object.entries(SHARED)) checkFile('s', name, /Close$/.test(k) ? 950 : 600)
for (const dir of ['p', 's']) for (const f of readdirSync(join(web, 'public/3d', dir))) if (!seen[dir].has(f)) packs.push(`3d/${dir}/${f} is not used by any model`)
const kbOf = (re) => Object.entries(SHARED).filter(([k]) => re.test(k)).reduce((n, [, f]) => n + statSync(join(web, 'public/3d/s', f)).size / 1024, 0)
// What a reader downloads to see one place from the air, all that places share included. The full picture of the ground, the kinds of land and the close looks at
// them come after it, and only to one who opens the full screen (three/scenes/places/index.ts).
const onPhone = /^(lightSky|(sky|ground|trees|leans)Small)$/, onDesk = /^(lightSky|groundSmall|sky|trees|leans)$/, first = Math.max(...phone) + kbOf(onPhone)
if (first > 860) packs.push(`the heaviest place costs a phone ${Math.round(first)} KB, over 860`)
group(`the models' files are there, named by their contents, and small (a phone: ${Math.round(Math.min(...phone))} to ${Math.round(Math.max(...phone))} KB a place, ${Math.round(kbOf(onPhone))} KB once for all; a computer: ${Math.round(Math.min(...desk))} to ${Math.round(Math.max(...desk))} and ${Math.round(kbOf(onDesk))})`, packs)

// a big work on Home either shows its real place or says that no paper gives one; nothing is drawn in its stead
const drawn = readdirSync(join(web, 'src/three/scenes')).filter((f) => /^(dam|works|cityworks|skyline|glasses)\./.test(f))
group(`${bigWorks.filter((w) => SPACE_OF[w.id]).length} of the ${bigWorks.length} big works stand on their own ground; the others get no picture, never a drawn one`, drawn.map((f) => `${f}: a drawn model of a work is back`))

// 8
const credit = []
if (space.credit !== 'Contains modified Copernicus Sentinel data') credit.push('the credit line was changed')
for (const f of ['src/pages/SpaceReport.tsx', 'src/components/project-space.tsx']) if (!read(f).includes('<SpaceCredit')) credit.push(`${f} shows pictures without the credit`)
if (!/SpaceCredit[\s\S]*Contains modified Copernicus Sentinel data/.test(read('src/components/space-compare.tsx'))) credit.push('SpaceCredit no longer prints the line')
for (const who of ['modified Copernicus Sentinel data', 'OpenStreetMap', 'Google', 'Overture', 'Meta', 'OpenAerialMap']) if (!placeNote('polavaram', true).en.includes(who)) credit.push(`the note under the models leaves out ${who}`)
const terms = existsSync(join(web, 'public/3d/licences.txt')) ? read('public/3d/licences.txt') : ''
for (const who of ['modified Copernicus Sentinel data', 'WorldDEM-30 © DLR e.V. 2010-2014', '© OpenStreetMap contributors', 'ODbL', 'Google Open Buildings', 'Meta and World Resources Institute', 'Poly Haven', 'ESA WorldCover', 'OpenAerialMap']) if (!terms.includes(who)) credit.push(`public/3d/licences.txt leaves out ${who}`)
if (!read('src/components/PlaceModel.tsx').includes('/3d/licences.txt')) credit.push('the note under the models does not link to the licences')
group('every source is credited with the pictures and the models', credit)

console.log(failed ? `\n${failed} fault(s).` : '\nAll satellite checks passed.')
process.exit(failed ? 1 : 0)
