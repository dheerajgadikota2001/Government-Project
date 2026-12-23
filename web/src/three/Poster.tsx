import * as React from 'react'
import { posterSrc, WIDE_FROM } from './posters'

/** Pictures this page has already shown. The browser still holds them, so the next box that needs one can count on it from
 *  its very first frame and shows no waiting sign. */
const arrived = new Set<string>()
/** The file of a picture that is on the device already, whichever of its two shapes that is. */
export const shownFile = (base: string) => [posterSrc(base, true), posterSrc(base, false)].find((f) => arrived.has(f))

/** The baked picture of a model. It picks the file for the box's shape, tells
 *  its owner whether it arrived (`onStatus`), and renders nothing until it is mounted so the server
 *  and the first client render agree. */
export function Poster({ base, className, eager, onStatus }: { base: string; className?: string; eager?: boolean; onStatus?: (s: 'ok' | 'fail') => void }) {
  const ref = React.useRef<HTMLImageElement>(null)
  const [src, setSrc] = React.useState<string | null>(null)
  const cb = React.useRef(onStatus)
  cb.current = onStatus
  React.useLayoutEffect(() => {
    const box = ref.current?.parentElement
    const pick = () => {
      const r = box?.getBoundingClientRect()
      const wide = r && r.height > 0 ? r.width / r.height >= WIDE_FROM : window.innerWidth >= 768
      const file = posterSrc(base, !!wide)
      setSrc(file)
      if (arrived.has(file)) cb.current?.('ok')          // told before the first paint, so nothing blinks
    }
    pick()
    if (!box || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(pick)
    ro.observe(box)
    return () => ro.disconnect()
  }, [base])
  return (
    <img ref={ref} src={src ?? undefined} alt="" aria-hidden decoding={src && arrived.has(src) ? 'sync' : 'async'} loading={eager ? 'eager' : 'lazy'}
      {...(eager ? { fetchPriority: 'high' as const } : {})}
      draggable={false} className={className} style={src ? undefined : { visibility: 'hidden' }}
      onLoad={() => { if (src) arrived.add(src); cb.current?.('ok') }} onError={() => cb.current?.('fail')} />
  )
}
