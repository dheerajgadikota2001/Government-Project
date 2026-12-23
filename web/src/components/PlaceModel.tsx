import * as React from 'react'
import { useLang } from '@/lib/i18n'
import { View3D, Pin } from '@/three/View3D'
import { placePoster } from '@/three/posters'
import { FILES } from '@/three/scenes/places/files'
import { PLACE_NAMES, PLACE_PINS, placeNote } from '@/lib/place-words'

// One real place, as the newest satellite picture and the land survey show it. The same model serves a work's card on
// Home, its own page and the report from space, so all three always show the same day.

/** What the models are made from, and the terms of each source. Some of them ask for this wherever their data is shown. */
const LICENCES = `/3d/licences.txt`
export const pinCls = 'rounded-full bg-background/92 px-2.5 py-1 text-[12px] font-semibold shadow-sm ring-1 ring-border backdrop-blur'

/** Is there a model of this place? */
export const hasPlace = (slug: string | undefined): slug is string => !!slug && !!FILES[slug] && !!PLACE_PINS[slug]

export function PlaceModel({ slug, compact }: { slug: string; compact?: boolean }) {
  const { lang } = useLang()
  const te = lang === 'te', name = PLACE_NAMES[slug]
  return (
    <View3D explorable poster={placePoster(slug)} scene={`place:${slug}`} params={{ compact }} className="size-full"
      label={te ? `${name.te}: నిజమైన చోటు, తాజా ఉపగ్రహ చిత్రం నుంచి` : `${name.en}: the real place, from the newest satellite picture`}
      fallback={<div className="grid size-full place-items-center text-[13px] text-muted-foreground">{te ? name.te : name.en}</div>}>
      {PLACE_PINS[slug].map(([id, words], i) => <Pin key={id} id={id} priority={3 - i} spare={i > 2}><span className={pinCls} lang={te ? 'te' : undefined}>{te ? words.te : words.en}</span></Pin>)}
    </View3D>
  )
}

/** The model on a work's own page, with the account of how it was made under it. */
export function PlaceBlock({ slug, className, children }: { slug: string; className?: string; children?: React.ReactNode }) {
  const { tr } = useLang()
  const note = placeNote(slug, true)
  return (
    <div id="in-3d" className={`scroll-mt-20 overflow-hidden rounded-2xl border border-border bg-muted ${className ?? ''}`} data-place={slug}>
      <div className="relative h-[320px] sm:h-[460px]"><PlaceModel slug={slug} /></div>
      <div className="border-t border-border bg-card px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">{tr(note.en, note.te)} <a href={LICENCES} className="whitespace-nowrap underline underline-offset-2 hover:text-foreground">{tr('Sources and licences', 'మూలాలు, లైసెన్సులు')}</a>{children}</div>
    </div>
  )
}
