import type { Builder } from '../View3D'

// Every model on the site, by name. A model is asked for by its name because the thread that draws it cannot be handed
// a function from the page.

type Loader = () => Promise<{ default: Builder<never> }>
export const SCENES = {
  money: () => import('./money'),
  apmap: () => import('./apmap'),
} as unknown as Record<string, Loader>

export type SceneName = 'money' | 'apmap' | `place:${string}`

/** `small` asks for the lighter ground picture: a model in a card on a phone never shows more than that. */
export function loadScene(name: string, small: boolean): Promise<{ default: Builder<unknown> }> {
  if (name.startsWith('place:')) return import('./places').then((m) => m.loadPlace(name.slice(6), small)) as Promise<{ default: Builder<unknown> }>
  const load = SCENES[name]
  if (!load) return Promise.reject(new Error(`no model called ${name}`))
  return load() as unknown as Promise<{ default: Builder<unknown> }>
}

/** Fetch the same files into the browser's own store, and unpack nothing. */
export async function fetchScene(name: string, small: boolean) {
  if (name.startsWith('place:')) await import('./places').then((m) => m.fetchPlace(name.slice(6), small))
}
