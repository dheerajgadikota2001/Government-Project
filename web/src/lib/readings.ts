import { events } from '@/lib/data-events'

/** The newest thing the papers say about how far a work has come. */
export type WorkReading = {
  /** The share of work the newest government paper prints, or null when none prints one. */
  pct: number | null
  /** When no share is printed: the newest dated step the papers record. */
  step: string | null
  date: string | null
  paper: string | null
  url: string | null
}

const PCT = /([\d.]+)% physical progress/

/** Readings come only from government papers. A newspaper item is never used as one. */
export function readingOf(id: number): WorkReading {
  const ev = events[String(id)] ?? [], gov = ev.filter((e) => e.tier === 'government')
  const r = [...gov].reverse().find((e) => e.kind === 'reading' && PCT.test(e.title))
  if (r) return { pct: Number(r.title.match(PCT)![1]), step: null, date: r.date, paper: r.doc, url: r.url }
  const last = gov[gov.length - 1] ?? ev[ev.length - 1]
  return last ? { pct: null, step: last.title, date: last.date, paper: last.doc, url: last.url } : { pct: null, step: null, date: null, paper: null, url: null }
}
