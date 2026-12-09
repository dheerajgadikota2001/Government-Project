// The rows of Polavaram's "How far along" and "A date that keeps moving" tables, in both languages.
//
// The page (src/pages/Polavaram.tsx) draws them as charts and tables; the build (src/lib/seo.ts) writes the same rows
// into the page's plain HTML, for Google, Bing, link previews and readers whose phone cannot run the app. Both read
// them from here, so the two can never say different things. Until 9 Dec 2026 the rows were built inside the page
// only, and the plain HTML for Polavaram carried 133 words against the page's 4,757.
//
// Government rows come first, newest MoSPI report first and then the other papers in the order the data lists them.
// Newspaper rows come last and always carry kind 'press', so whoever shows them can mark them "Newspaper says".
import type { Bi } from '@/lib/titles'

type Paper = { short: string; url?: string }
type PolLike = {
  papers: Record<string, Paper>
  progress: { measure: string; measure_te: string; date: string; pct: number; src: string }[]
  deadlines: { said: string; target: string; prec: string; paper: string; src?: string }[]
  press: { paper: string; date: string; url: string; figures: { kind: string; label: string; label_te: string; date?: string; pct?: number; target?: string; prec?: string }[] }[]
}

export type ProgressRow = { measure: Bi; date: string; pct: number; paper: string; url?: string; kind: 'gov' | 'press' }
export type DeadlineRow = { said: string; target: string; prec: 'month' | 'year'; paper: Bi; url?: string; kind: 'gov' | 'press' }

export function progressRows(pol: PolLike): ProgressRow[] {
  const gov = (p: PolLike['progress'][number]): ProgressRow => ({
    measure: { en: p.measure, te: p.measure_te }, date: p.date, pct: p.pct, paper: pol.papers[p.src]?.short ?? p.src, url: pol.papers[p.src]?.url, kind: 'gov',
  })
  return [
    ...pol.progress.filter((p) => p.src.startsWith('mospi')).reverse().map(gov),
    ...pol.progress.filter((p) => !p.src.startsWith('mospi')).map(gov),
    ...pol.press.flatMap((n) => n.figures.filter((f) => f.kind === 'progress').map((f): ProgressRow => ({
      measure: { en: f.label, te: f.label_te }, date: f.date!, pct: f.pct!, paper: n.paper, url: n.url, kind: 'press',
    }))),
  ]
}

export function deadlineRows(pol: PolLike): DeadlineRow[] {
  return [
    ...pol.deadlines.map((d): DeadlineRow => ({ said: d.said, target: d.target, prec: d.prec === 'year' ? 'year' : 'month', paper: { en: d.paper, te: d.paper }, url: d.src ? pol.papers[d.src]?.url : undefined, kind: 'gov' })),
    ...pol.press.flatMap((n) => n.figures.filter((f) => f.kind === 'deadline').map((f): DeadlineRow => ({
      said: n.date.slice(0, 7), target: f.target!, prec: f.prec === 'year' ? 'year' : 'month', paper: { en: `${n.paper}: ${f.label}`, te: `${n.paper}: ${f.label_te}` }, url: n.url, kind: 'press',
    }))),
  ]
}
