import raw from '@/data/space_facts.json'
import type { WorkReading } from '@/lib/readings'
import { clean, crore, croreTe, dateLong, dateTe, num } from '@/lib/format'

/** What the papers print about the work on each satellite picture (made at every build by scripts/build_space_facts.mjs). */
export type SpaceFact = WorkReading & { status: string; cost: number | null; due: string | null; plan: { paper: string; url: string | null } }
export const SPACE_FACTS = raw as unknown as Record<string, SpaceFact>

/** The same facts in one line, for the page's plain text. */
export function factLine(slug: string): { en: string; te: string } | null {
  const f = SPACE_FACTS[slug]
  if (!f) return null
  const en: string[] = [], te: string[] = []
  if (f.pct != null) { en.push(`${num(f.pct)}% of the work done (${clean(f.paper)})`); te.push(`జరిగిన పని ${num(f.pct)}% (${clean(f.paper)})`) }
  else if (f.step) { en.push(`the newest paper: ${clean(f.step)} (${clean(f.paper)}, ${dateLong(f.date)})`); te.push(`తాజా పత్రం: ${clean(f.step)} (${clean(f.paper)}, ${dateTe(f.date)})`) }
  if (f.cost != null) { en.push(`cost ${crore(f.cost)}`); te.push(`ముద్రించిన వ్యయం ${croreTe(f.cost)}`) }
  if (f.due) { en.push(`completion date ${dateLong(f.due.slice(0, 7))}, a plan`); te.push(`గడువు ${dateTe(f.due.slice(0, 7))}, ప్రణాళిక మాత్రమే`) }
  return en.length ? { en: `As printed: ${en.join('; ')}.`, te: `పత్రాల్లో ముద్రించినట్టు: ${te.join('; ')}.` } : null
}
