// Writes src/data/space_facts.json: what the papers print about each work on the page of satellite pictures.
//
// WHY A SEPARATE FILE
// The register and its events are about 1.3 MB of data. The page of pictures needs six facts of twenty-six works from them,
// and a village phone should not fetch the rest. This keeps those facts alone, each with the paper it is printed in.
//
// It runs at the start of every build (package.json "build"), so the file cannot drift from the register. It is committed
// too, so `npm run dev` and the type check work on a fresh clone. Same input, same output, byte for byte.
import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const WEB = fileURLToPath(new URL('..', import.meta.url))
const OUT = join(WEB, 'src/data/space_facts.json')

export async function spaceFacts() {
  const out = join(tmpdir(), `space-facts-${process.pid}.mjs`)
  await build({
    stdin: { contents: `export { byId, paperOf } from '@/lib/data-projects'; export { readingOf } from '@/lib/readings'`, resolveDir: WEB, loader: 'ts' },
    bundle: true, format: 'esm', platform: 'node', outfile: out, alias: { '@': join(WEB, 'src') }, logLevel: 'error',
  })
  const { byId, paperOf, readingOf } = await import(pathToFileURL(out).href)
  const { sites } = JSON.parse(readFileSync(join(WEB, 'src/data/space_notes.json'), 'utf8'))
  return Object.fromEntries(sites.map(({ slug, project }) => {
    const p = byId.get(project)
    if (!p) throw new Error(`${slug}: project ${project} is not in the register`)
    // the cost and the completion date may stand in another paper than the newest reading: each keeps its own
    return [slug, { status: p.st, ...readingOf(project), cost: p.c, due: p.st === 'completed' ? null : p.due, plan: { paper: paperOf(p), url: p.cu ?? p.su ?? null } }]
  }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const facts = await spaceFacts()
  writeFileSync(OUT, JSON.stringify(facts, null, 1) + '\n')
  console.log(`What the papers print about ${Object.keys(facts).length} places: src/data/space_facts.json`)
}
