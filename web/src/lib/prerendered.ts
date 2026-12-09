// The page the server wrote (scripts/prerender.mjs) is shown again by the app while the first page's
// code is still arriving, so a reader on a slow phone keeps reading facts instead of a loading mark.
// It is used for the first address only: after any move inside the app it is no longer that page.
let html: string | null = null
let path: string | null = null

let missing = false

export function keepPrerendered(root: HTMLElement) {
  const main = root.querySelector('main.pre')
  if (main) { html = main.outerHTML; path = location.pathname; missing = main.getAttribute('data-kind') === 'notfound' }
}

/** True when the server answered this address with its 404 page. The server knows every address the site has; the app
 *  only knows the shape of one, so /paper/<anything> looked like a district paper and showed the first district's.
 *  Read for the first address only, like the page above. */
export function servedAsMissing(): boolean {
  return missing && typeof location !== 'undefined' && location.pathname === path
}

/** The pre-rendered page for the current address, or null once the reader has moved on. */
export function prerenderedHere(): string | null {
  return html && typeof location !== 'undefined' && location.pathname === path ? html : null
}
