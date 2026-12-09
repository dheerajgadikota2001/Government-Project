import * as React from 'react'
import { prerenderedHere } from '@/lib/prerendered'
import { useLang } from '@/lib/i18n'

// Why this file exists (1 Dec 2026): when one of a page's code or data files failed to arrive, React dropped the
// whole page, the facts the server had written included, and left a blank screen. Google's renderer skips files
// when it hits its own fetch limit, so Google saw our home page and Polavaram blank and indexed nothing new for
// weeks. A reader on a weak village connection got the same blank screen. Reproduced on the live site: Polavaram
// showed 4,619 words with every file and 0 with json-polavaram or View3D blocked.
//
// Three layers, so a missing file never costs more than its own part of the page:
//  1. lazyRetry: a file that fails is asked for once more after a short pause (most failures are a dropped request).
//  2. KeepFacts, around every page: if the page still cannot load, the facts the server wrote stay on screen, and
//     the reader gets a button to try again.
//  3. Optional, around extras (3D pictures, the search bar, decoration): if one fails, only that part is left out.

const PAUSE_MS = 1200

/** A dynamic import that tries once more before it gives up. */
export function lazyRetry<T>(load: () => Promise<T>): () => Promise<T> {
  return () => load().catch(() => new Promise<T>((resolve, reject) => setTimeout(() => load().then(resolve, reject), PAUSE_MS)))
}

type BoundaryProps = { children: React.ReactNode; fallback: React.ReactNode; resetKey?: string }
type BoundaryState = { failed: boolean; key?: string }

class Boundary extends React.Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false, key: this.props.resetKey }
  static getDerivedStateFromError() { return { failed: true } }
  // A new address is a new page: forget the last page's failure.
  static getDerivedStateFromProps(p: BoundaryProps, s: BoundaryState): Partial<BoundaryState> | null {
    return p.resetKey !== s.key ? { failed: false, key: p.resetKey } : null
  }
  componentDidCatch(error: unknown) {
    // Kept in the console for us; a reader sees the facts and the button, never an error text.
    console.warn('A part of the page did not load:', error)
  }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

function Failed() {
  const { tr } = useLang()
  const pre = prerenderedHere()
  return (
    <div>
      {pre ? <div dangerouslySetInnerHTML={{ __html: pre }} /> : null}
      <div className="mx-auto max-w-3xl px-4 py-8 text-center">
        <p className="text-[15px] text-muted-foreground">{tr('Part of this page did not load. Your connection may be slow.', 'ఈ పేజీలో కొంత భాగం రాలేదు. మీ నెట్ నెమ్మదిగా ఉండవచ్చు.')}</p>
        <button type="button" onClick={() => location.reload()} className="mt-3 inline-flex h-11 items-center rounded-full border border-border px-5 text-[15px] font-medium hover:border-foreground/40">
          {tr('Try again', 'మళ్లీ ప్రయత్నించండి')}
        </button>
      </div>
    </div>
  )
}

/** Around a whole page: on failure, the server's facts for this address stay up, with a way to try again. */
export function KeepFacts({ children, page }: { children: React.ReactNode; page: string }) {
  return <Boundary fallback={<Failed />} resetKey={page}>{children}</Boundary>
}

/** Around an extra the page can live without: on failure it is simply left out (or replaced by `fallback`). */
export function Optional({ children, fallback = null }: { children: React.ReactNode; fallback?: React.ReactNode }) {
  return <Boundary fallback={fallback}>{children}</Boundary>
}
