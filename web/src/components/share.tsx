import * as React from 'react'
import { Check, Link2, MessageCircle, Share2 } from 'lucide-react'
import { useLang } from '@/lib/i18n'
import { EVENTS, track } from '@/lib/analytics'
import type { Route } from '@/lib/route'

// Send this page to someone: WhatsApp, the phone's own share sheet, or the link copied.
//
// Why (analytics review, 1 Dec 2026): in Andhra Pradesh a link travels by WhatsApp, and until now only the cards had a
// share dialog, so share_opened stayed at 0 for the month. Every record page now ends with this card. What travels is
// the page's own title and its clean address (no query, no fragment); the picture comes from the page's share image,
// which WhatsApp reads from the link itself.
//
// Counted as share_opened (WhatsApp or the share sheet) and share_text_copied (the link), each with the page's kind
// and record id. A wa.me link is not a "source click" (src/lib/analytics.ts describeOutbound leaves it out).

/** The pages that are one record a reader may want to send on. Hubs and help pages are left out. */
export const SHARE_PAGES = new Set(['project', 'district', 'paper', 'news', 'doc', 'summit', 'report', 'claim'])

export function ShareCard({ route }: { route: Route }) {
  const { tr, lang } = useLang()
  const [copied, setCopied] = React.useState(false)
  const [canShare, setCanShare] = React.useState(false)
  React.useEffect(() => { setCanShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function') }, [])
  React.useEffect(() => { setCopied(false) }, [route.page, route.arg])
  const L = lang === 'te' ? 'te' : undefined
  const where = { page_kind: route.page, content_id: route.arg }
  const url = () => location.origin + location.pathname
  const text = () => `${document.title}\n${url()}`

  const native = async () => {
    track(EVENTS.SHARE_OPENED, { share_method: 'native', ...where })
    try { await navigator.share({ title: document.title, url: url() }) } catch { /* the reader closed the sheet */ }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url())
      setCopied(true)
      track(EVENTS.SHARE_TEXT_COPIED, { share_method: 'copy_link', ...where })
    } catch { /* no clipboard (old browser, http): the address bar still has the link */ }
  }
  const btn = 'inline-flex h-11 items-center gap-2 rounded-full border border-border px-5 text-[15px] font-medium hover:border-foreground/40'
  return (
    <aside className="mx-auto mt-12 max-w-3xl px-4" aria-label={tr('Share this page', 'ఈ పేజీని పంపండి')}>
      <div className="rounded-2xl border border-border bg-card p-5">
        <p className="text-[17px] font-semibold" lang={L}>{tr('Send this page to someone who should see it', 'చూడాల్సిన వారికి ఈ పేజీని పంపండి')}</p>
        <p className="mt-1 text-[14px] text-muted-foreground" lang={L}>{tr('Every figure on it links to the government paper it comes from.', 'ఇందులోని ప్రతి అంకెకు దాని ప్రభుత్వ పత్రం లింక్ ఉంది.')}</p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <a className={`${btn} bg-foreground text-background hover:border-foreground`} href={`https://wa.me/?text=${encodeURIComponent(typeof document === 'undefined' ? '' : text())}`}
            target="_blank" rel="noopener noreferrer" onClick={(e) => { e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(text())}`; track(EVENTS.SHARE_OPENED, { share_method: 'whatsapp', ...where }) }}>
            <MessageCircle className="size-4" aria-hidden />WhatsApp
          </a>
          {canShare ? <button type="button" className={btn} onClick={native} lang={L}><Share2 className="size-4" aria-hidden />{tr('Share', 'పంపండి')}</button> : null}
          <button type="button" className={btn} onClick={copy} lang={L}>
            {copied ? <Check className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}{copied ? tr('Link copied', 'లింక్ కాపీ అయింది') : tr('Copy link', 'లింక్ కాపీ చేయండి')}
          </button>
        </div>
      </div>
    </aside>
  )
}
