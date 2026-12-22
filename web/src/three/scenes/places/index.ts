import type { Builder } from '../../View3D'
import type { PlaceGround, PlaceParams } from '../place'

// The works that stand on their own real ground (three/scenes/place.ts), each loaded only when it is looked at.
// The airport, project 2, has a scene of its own, drawn from its published survey (three/scenes/bhogapuram.ts).
const GROUND: Record<string, () => Promise<{ GROUND: PlaceGround }>> = {
  polavaram: () => import('./polavaram'),
  amaravati: () => import('./amaravati'),
  ramayapatnam: () => import('./ramayapatnam'),
  machilipatnam: () => import('./machilipatnam'),
  mulapeta: () => import('./mulapeta'),
  'kadapa-steel': () => import('./kadapa-steel'),
  veligonda: () => import('./veligonda'),
  gandikota: () => import('./gandikota'),
  odalarevu: () => import('./odalarevu'),
}

/** One loader for each place, made once: View3D rebuilds a model when its loader changes. */
export const PLACE_LOADERS: Record<string, () => Promise<{ default: Builder<PlaceParams> }>> = Object.fromEntries(
  Object.entries(GROUND).map(([slug, ground]) => [slug, async () => {
    const [scene, land, made] = await Promise.all([import('../place'), ground(), import('./structures')])
    return { default: scene.makePlace(land.GROUND, made.PLACES[slug]) }
  }]),
)
