import { loadPicture } from '../../core'
import { openPack } from '../../pack'
import { commonFiles, loadClose, loadCommon, loadSheets } from '../shared'
import { FILES } from './files'

// The works that stand on their own real ground (three/scenes/place.ts), each fetched only when it is looked at.

/** One place's model: its pack, its pictures and the photographs all places share arrive side by side, with the code that draws them. */
export async function loadPlace(slug: string, small: boolean) {
  const f = FILES[slug], at = (n: string) => `/3d/p/${n}`, whole = import.meta.env?.MODE === 'posters'
  if (!f) throw new Error(`no place called ${slug}`)
  const far = whole ? f.farFine : small ? f.farSmall : f.far
  const [scene, made, pack, photo, round, common, kinds] = await Promise.all([import('../place'), import('./structures'), openPack(at(f.pack)), loadPicture(at(whole ? f.photo : small ? f.small : f.mid)), far ? loadPicture(at(far)) : null, loadCommon(small, whole), whole ? loadPicture(at(f.kinds)) : null])
  // It opens with pictures as fine as they can be told apart from where a place is first seen. In full screen, where a reader goes closer, the full ones follow at once.
  // The map of the kinds of land is asked for with the close looks at them: nobody sees it before.
  const about = () => loadPicture(at(f.kinds)), finer = whole ? undefined : small ? { kinds: about, round: f.far ? () => loadPicture(at(f.far!)) : null, ground: () => loadPicture(at(f.mid)), sheets: loadSheets(true) } : { kinds: about, round: f.farFine ? () => loadPicture(at(f.farFine!)) : null, ground: () => loadPicture(at(f.photo)), sheets: loadSheets(false) }
  return { default: scene.makePlace(pack, made.PLACES[slug], photo, common, round, () => loadClose(small), finer, kinds, small) }
}

/** The same files, fetched and put by: they come with names that change with their contents, so the browser keeps them. */
export async function fetchPlace(slug: string, small: boolean) {
  const f = FILES[slug]
  if (!f) return
  const files = [f.pack, small ? f.small : f.mid, small ? f.farSmall : f.far].flatMap((n) => (n ? [`/3d/p/${n}`] : []))
  await Promise.all([import('../place'), import('./structures'), ...[...files, ...commonFiles(small)].map((u) => fetch(u).then((r) => r.arrayBuffer()))])
}
