// Checks the baked pictures of the real places (see scripts/make_posters.py and src/three/posters.ts):
//  - every place that has a model has its two pictures (phone and desktop), and they are small,
//  - each was drawn over the satellite picture the model stands on today,
//  - the picture Home fetches first is the picture of the first work Home shows,
//  - neither the scene code nor what is said of that place has changed since its picture was drawn,
//  - no old picture is left behind.
//  - the spot of every name is known, and at least two names stand in every picture.
// The picture is what a page shows; the live model opens over it. When the two no longer agree the place would change before
// the reader's eyes. This test is what tells you to draw them again.
// Run: npm run test:posters
import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(tmpdir(), `posters-${process.pid}.mjs`)
await build({
  stdin: { contents: `export { bigWorks } from '@/lib/bigworks'; export { SPACE_OF } from '@/lib/space-sites'; export { FILES } from '@/three/scenes/places/files'; export { PLACE_PINS } from '@/lib/place-words'; export * from '@/three/posters.gen'; export { FIRST_PLACE } from '@/three/posters'`, resolveDir: root, loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': join(root, 'src') }, logLevel: 'error',
})
const { bigWorks, SPACE_OF, FILES, PLACE_PINS, PLACES, FIRST_PLACE } = await import(pathToFileURL(out).href)

let ok = true
const expect = (name, cond, more = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : more ? `: ${more}` : '')); if (!cond) ok = false }

// What each picture is drawn from, as a fingerprint. Written the same way in make_posters.py (prints).
const three = join(root, 'src/three'), read = (f) => readFileSync(f, 'utf8').replace(/\r/g, '')
const built = read(join(three, 'scenes/places/structures.ts')), files = read(join(three, 'scenes/places/files.ts'))
const block = (name, flags) => new RegExp(`^  '?${name}'?: \\{\\n[\\s\\S]*?^  \\},\\n`, flags)
const shared = readdirSync(join(three, 'scenes')).filter((f) => f.endsWith('.ts')).sort().map((f) => read(join(three, 'scenes', f))).join('')
  + ['scenes/places/index.ts', 'scenes/places/shared.gen.ts', 'core.ts', 'film.ts', 'light.ts', 'kit.ts', 'pack.ts'].map((f) => read(join(three, f))).join('') + built.replace(block('[a-z-]+', 'gm'), '')
const print = (slug) => createHash('sha256').update(shared + files.match(new RegExp(`^  '${slug}': \\{ date: .*$`, 'm'))?.[0] + built.match(block(slug, 'm'))?.[0]).digest('hex').slice(0, 8)

const dir = join(root, 'public/3d/r'), MOST = { n: 190, w: 400 }
const slugs = Object.keys(FILES), missing = slugs.filter((s) => !(s in PLACES)), have = slugs.filter((s) => s in PLACES), absent = [], big = [], named = []
for (const slug of have) {
  const both = Object.entries(MOST).map(([v, most]) => {
    const name = `${PLACES[slug].file}-${v}.webp`, f = join(dir, name)
    if (!existsSync(f)) { absent.push(name); return Buffer.alloc(0) }
    if (statSync(f).size > most * 1024) big.push(`${name} is ${Math.round(statSync(f).size / 1024)} KB, over ${most}`)
    return readFileSync(f)
  })
  if (PLACES[slug].file !== `${slug}-${createHash('sha256').update(Buffer.concat(both)).digest('hex').slice(0, 8)}`) named.push(slug)
}
const stale = have.filter((s) => PLACES[s].day !== FILES[s].date), moved = have.filter((s) => PLACES[s].of !== print(s))
expect(`all ${slugs.length} places have pictures`, !missing.length, `none for ${missing.join(', ')}`)
expect('every picture was drawn over the ground the model stands on now', !stale.length, stale.map((s) => `${s} shows ${PLACES[s].day}, the model ${FILES[s].date}`).join('; '))
expect('every picture was drawn by the code, and from the tracing, that is there now', !moved.length, `run scripts/make_posters.py; it redraws only ${moved.join(', ')}`)
expect('both files exist for each place, named by what is in them', !absent.length && !named.length, [...absent, ...named].slice(0, 4).join(', '))
expect('a phone\'s picture is under 190 KB, a computer\'s under 400', !big.length, big.join('; '))
expect('the picture fetched first is that of the first work Home shows', SPACE_OF[bigWorks[0]?.id] === FIRST_PLACE, `${FIRST_PLACE} is fetched, Home opens on ${SPACE_OF[bigWorks[0]?.id]}`)
// Some names belong to things outside the picture (a canal round the corner). They are written in the 3D only, but their spot
// has to be known all the same, and enough of the others must stand in the picture to say what it shows.
const lost = have.flatMap((s) => (PLACE_PINS[s] ?? []).flatMap(([id]) => ['n', 'w'].filter((v) => !PLACES[s].pins[v].some((p) => p[0] === id && Number.isFinite(p[1]) && Number.isFinite(p[2]))).map((v) => `${s}: ${id} (${v})`)))
expect('the spot of every name is known in both pictures', !lost.length, lost.slice(0, 6).join(', '))
const mute = have.flatMap((s) => ['n', 'w'].filter((v) => PLACES[s].pins[v].filter((p) => Math.abs(p[1]) < 0.985 && Math.abs(p[2]) < 0.985).length < 2).map((v) => `${s} (${v})`))
expect('at least two names stand in every picture', !mute.length, mute.join(', '))
const wanted = new Set(have.flatMap((s) => Object.keys(MOST).map((v) => `${PLACES[s].file}-${v}.webp`)))
const extra = existsSync(dir) ? readdirSync(dir).filter((f) => !wanted.has(f)) : []
const folders = readdirSync(join(root, 'public/3d')).filter((d) => !['p', 'r', 's', 'licences.txt'].includes(d))
expect('no leftover pictures', !extra.length && !folders.length, [...extra, ...folders].slice(0, 4).join(', '))
console.log(ok ? '\nAll poster checks passed.' : '\nPoster checks failed.')
process.exit(ok ? 0 : 1)
