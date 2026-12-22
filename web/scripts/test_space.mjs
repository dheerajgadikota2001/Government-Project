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
//  6. the models: made from the newest picture, same labels and same stretch in the words as in the scene
//  7. the credit the Copernicus licence asks for is printed where the pictures are
import { build } from 'esbuild'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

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
  stdin: { contents: `export { SPACE_OF } from '@/lib/space-sites'; export { REPORTS } from '@/lib/reports'; export { PLACE_PINS, PLACE_VERT, placeNote } from '@/lib/place-words'; export { PLACES } from '@/three/scenes/places/structures'; export { PLACE_DATES } from '@/three/scenes/places/dates'; export { projects } from '@/lib/data-projects'`, resolveDir: web, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: entry, alias: { '@': join(web, 'src') }, logLevel: 'error',
})
const { SPACE_OF, REPORTS, PLACE_PINS, PLACE_VERT, placeNote, PLACES, PLACE_DATES, projects } = await import(pathToFileURL(entry).href)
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
group('what is said about each place is in both languages, with the same numbers, about pictures we have', words)

// 4
const pages = [], ids = new Set(projects.map((p) => p.id))
if (!same(Object.values(SPACE_OF), slugs)) pages.push('space-sites.ts and space.json do not list the same places')
for (const [id, slug] of Object.entries(SPACE_OF)) {
  if (!ids.has(Number(id))) pages.push(`project ${id} (${slug}) is not on the site`)
  const n = notes.sites.find((x) => x.slug === slug)
  if (n && n.project !== Number(id)) pages.push(`${slug}: the notes say project ${n.project}, space-sites.ts says ${id}`)
}
group('every place belongs to one project page, and the page finds it', pages)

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
const models = [], big = read('src/components/BigWorks.tsx')
for (const slug of Object.keys(PLACES)) {
  const g = read(`src/three/scenes/places/${slug}.ts`), newest = space.sites[slug]?.pictures.at(-1)
  if (!newest) { models.push(`${slug} has a model and no pictures`); continue }
  if (!g.includes(`/space/${newest.file}`)) models.push(`${slug}: the model does not stand on the newest picture (${newest.file}); run scripts/make_places.py`)
  if (PLACE_DATES[slug] !== newest.date) models.push(`${slug}: the words say ${PLACE_DATES[slug]}, the newest picture is of ${newest.date}`)
  if (PLACE_VERT[slug] !== PLACES[slug].vert) models.push(`${slug}: heights are stretched ${PLACES[slug].vert} times and the words say ${PLACE_VERT[slug]}`)
  if (!same(PLACE_PINS[slug]?.map(([id]) => id) ?? [], PLACES[slug].pins.map((p) => p.id))) models.push(`${slug}: the labels do not match the points in the scene`)
  for (const [id, w] of PLACE_PINS[slug] ?? []) if (nums(w.en) !== nums(w.te)) models.push(`${slug}.${id}: numbers differ between the languages`)
  for (const long of [true, false]) { const n = placeNote(slug, long); if (!n.en.includes(String(PLACES[slug].vert)) || !n.te.includes(String(PLACES[slug].vert))) models.push(`${slug}: the note under the model leaves out the stretch`) }
  for (const s of PLACES[slug].structures) {
    const pts = s.at ?? (s.a ? [s.a, s.b] : s.items ?? [])
    if (pts.some(([x, y]) => x < 0 || y < 0 || x > 1200 || y > 900)) models.push(`${slug}: a ${s.kind} is drawn outside the picture`)
  }
}
if (!same(Object.keys(PLACE_VERT), Object.keys(PLACES)) || !same(Object.keys(PLACE_DATES), Object.keys(PLACES))) models.push('place-words.ts, dates.ts and structures.ts do not list the same places')
if (!/SPACE_OF|placeOf/.test(big)) models.push('BigWorks.tsx no longer looks a place up by project')
group(`the ${Object.keys(PLACES).length} models on real ground stand on the newest picture, and the words agree with them`, models)

// 7
const credit = []
if (space.credit !== 'Contains modified Copernicus Sentinel data') credit.push('the credit line was changed')
for (const f of ['src/pages/SpaceReport.tsx', 'src/components/project-space.tsx']) if (!read(f).includes('<SpaceCredit')) credit.push(`${f} shows pictures without the credit`)
if (!/SpaceCredit[\s\S]*Contains modified Copernicus Sentinel data/.test(read('src/components/space-compare.tsx'))) credit.push('SpaceCredit no longer prints the line')
if (!placeNote('polavaram', true).en.includes('modified Copernicus Sentinel data')) credit.push('the note under the models leaves the credit out')
group('the Copernicus credit is printed with the pictures and the models', credit)

console.log(failed ? `\n${failed} fault(s).` : '\nAll satellite checks passed.')
process.exit(failed ? 1 : 0)
