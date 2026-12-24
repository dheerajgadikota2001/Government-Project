// Baked pictures of the real places ("posters"): one per place and per shape of box.
// A poster is what the reader sees the instant a model's place appears: the model itself, drawn once by
// scripts/make_posters.py from the real scene, on a good graphics chip's settings, whatever the reader's own can do. It is
// what a page shows; the live model opens over it when a reader asks (components/PlaceModel.tsx). By day a place looks
// the same whatever the page's colours, so one picture serves light and dark.
import { PLACES, SHAPES } from './posters.gen'

/** The base of a place's picture files, or undefined when it has none. The name changes with the picture, so a browser may keep it. */
export const placePoster = (slug: string): string | undefined => (PLACES[slug] ? `/3d/r/${PLACES[slug].file}` : undefined)

/** Wide boxes (desktop) and narrow boxes (phones) have their own framing. */
export const WIDE_FROM = 1.7
/** Width over height of each picture. */
export const SHAPE = SHAPES
/** Where the names stand in a picture: from -1 to 1, left to right and bottom to top. */
export const placePins = (slug: string, wide: boolean): [id: string, x: number, y: number][] => PLACES[slug]?.pins[wide ? 'w' : 'n'] ?? []
export const posterSrc = (base: string, wide: boolean) => `${base}-${wide ? 'w' : 'n'}.webp`

/** The place Home opens on (lib/bigworks.ts lists its work first; test:posters holds the two together). */
export const FIRST_PLACE = 'polavaram'
export const firstPosterBase = () => placePoster(FIRST_PLACE)

/** Fetch the first work's picture early, from Home, before the big works have even arrived. */
export function preloadFirstPoster() {
  const base = firstPosterBase()
  if (!base || typeof window === 'undefined') return
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (nav.connection?.saveData) return
  const img = new Image()
  img.decoding = 'async'
  img.src = posterSrc(base, window.innerWidth >= 526)
}
