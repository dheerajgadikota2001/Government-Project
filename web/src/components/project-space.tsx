import { useLang } from '@/lib/i18n'
import { href } from '@/lib/route'
import { Section } from '@/components/kit'
import { SpaceCompare, SpaceCredit, SpaceWords } from '@/components/space-compare'
import { SPACE_COUNT } from '@/lib/space-sites'

/** The satellite pictures on a project's own page. Loaded only on the pages that have them (lib/space-sites.ts). */
export default function ProjectSpace({ slug, className }: { slug: string; className?: string }) {
  const { lang, tr } = useLang()
  const L = lang === 'te' ? 'te' : undefined
  return (
    <Section id="from-space" className={className} eyebrow={tr('Seen from space', 'అంతరిక్షం నుంచి')} title={tr('Slide to see what changed on the ground', 'జరిపి చూడండి, నేల మీద ఏం మారిందో')}>
      <div className="grid items-start gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <SpaceCompare slug={slug} />
        <div>
          <SpaceWords slug={slug} />
          <SpaceCredit className="mt-4" />
          <a href={href('report-satellite-pictures')} className="mt-3 inline-block text-[14px] font-medium underline underline-offset-4" lang={L}>{tr(`All ${SPACE_COUNT} places seen from space`, `అంతరిక్షం నుంచి ${SPACE_COUNT} చోట్లు`)}</a>
        </div>
      </div>
    </Section>
  )
}
