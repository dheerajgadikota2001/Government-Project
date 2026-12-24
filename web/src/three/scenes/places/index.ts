import { loadPicture } from '../../core'
import { openPack } from '../../pack'
import { commonFiles, loadClose, loadCommon } from '../shared'
import { FILES } from './files'

// The works that stand on their own real ground (three/scenes/place.ts), each fetched only when it is looked at.

/** One place's model: its pack, its pictures and the photographs all places share arrive side by side, with the code that draws them. */
export async function loadPlace(slug: string, small: boolean) {
  const f = FILES[slug], at = (n: string) => `/3d/p/${n}`
  if (!f) throw new Error(`no place called ${slug}`)
  const far = small ? f.farSmall : f.far
  const [scene, made, pack, photo, round, common] = await Promise.all([import('../place'), import('./structures'), openPack(at(f.pack)), loadPicture(at(small ? f.small : f.photo)), far ? loadPicture(at(far)) : null, loadCommon(small)])
  // A phone opens with the small pictures. In full screen, where the land fills all of it, the full ones follow.
  const finer = small ? { round: f.far ? () => loadPicture(at(f.far!)) : null, ground: () => loadPicture(at(f.photo)) } : undefined
  return { default: scene.makePlace(pack, made.PLACES[slug], photo, common, round, () => loadClose(small), finer) }
}

/** The same files, fetched and put by: they come with names that change with their contents, so the browser keeps them. */
export async function fetchPlace(slug: string, small: boolean) {
  const f = FILES[slug]
  if (!f) return
  const files = [f.pack, small ? f.small : f.photo, small ? f.farSmall : f.far].flatMap((n) => (n ? [`/3d/p/${n}`] : []))
  await Promise.all([import('../place'), import('./structures'), ...[...files, ...commonFiles(small)].map((u) => fetch(u).then((r) => r.arrayBuffer()))])
}
