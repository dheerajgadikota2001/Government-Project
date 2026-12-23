// The Reports section: one subject at a time, in full (/reports and /reports/<slug>).
//
// This file is small on purpose. The home page and the menu read it, and neither should download a report's
// data to show a card. A report's figures live in its own data file (the summit's in summit_reports.json);
// the three figures on its card are copied here as printed, and scripts/test_summit_reports.mjs fails the
// build if any of them is not word for word a figure in that file, with the same report behind it. The World Bank
// report's card is held the same way by test_lender_reports.mjs, and the satellite pictures by test_space.mjs.
import { SPACE_COUNT } from './space-sites'

export type Bi = { en: string; te: string }

/** One figure on a report's card: the amount as printed, what it counts, and what printed it: a summit's report and
 *  group, or a programme of the World Bank report. */
export type CardFigure = { amount: Bi; what: Bi } & ({ report: string; group: string } | { from: string })

export type ReportEntry = {
  slug: string
  /** What the report is built from. It picks the page that draws it (pages/Reports.tsx ReportPage). */
  kind: 'summit' | 'lenders' | 'space'
  /** Whose word the figures are, for the badge on the card (format.ts KIND_WORDS). */
  badge: 'press' | 'lender' | 'satellite'
  /** The summit whose reports this is built from (summit_reports.json). */
  summit?: string
  eyebrow: Bi
  /** The heading and the tab title: a name a reader would search with, not a question. */
  title: Bi
  description: Bi
  /** The search-result description: 158 characters or fewer, so search engines show it whole. */
  meta: Bi
  /** The day the report first went up, and the day its figures were last checked. */
  published: string
  checked: string
  card: CardFigure[]
  /** Two pictures of one place on the card instead of figures: files under public/space. */
  pair?: { place: Bi; then: { file: string; date: string }; now: { file: string; date: string } }
  /** Said on every card: what is still missing before these are the state's own figures. */
  missing: Bi
}

export const REPORTS: ReportEntry[] = [
  {
    slug: 'satellite-pictures',
    kind: 'space',
    badge: 'satellite',
    eyebrow: { en: 'Seen from space', te: 'అంతరిక్షం నుంచి' },
    title: { en: 'Andhra Pradesh’s big projects seen from space, 2017 to 2026', te: 'అంతరిక్షం నుంచి ఆంధ్రప్రదేశ్ పెద్ద ప్రాజెక్టులు, 2017 నుంచి 2026 వరకు' },
    description: {
      en: `${SPACE_COUNT} places, one clear winter day every second year, from the European Sentinel-2 satellite. Slide across and see what changed on the ground: dams and lakes, ports, airports, highways, campuses and factory land. Then open any of them in 3D and stand there.`,
      te: `${SPACE_COUNT} చోట్లు, రెండేళ్లకో స్పష్టమైన చలికాలపు రోజు, యూరప్ సెంటినెల్-2 ఉపగ్రహం నుంచి. జరిపి చూస్తే నేల మీద ఏం మారిందో కనిపిస్తుంది: ఆనకట్టలు, జలాశయాలు, ఓడరేవులు, విమానాశ్రయాలు, రహదారులు, క్యాంపస్‌లు, పారిశ్రామిక నేల. తర్వాత ఏ చోటునైనా 3Dలో తెరిచి అక్కడ నిలబడి చూడండి.`,
    },
    meta: {
      en: 'Satellite pictures of Amaravati, Polavaram, the new ports, airports, dams and highways, one clear winter day every second year. See what changed.',
      te: 'అమరావతి, పోలవరం, కొత్త ఓడరేవులు, విమానాశ్రయాలు, ఆనకట్టలు, రహదారుల ఉపగ్రహ చిత్రాలు, రెండేళ్లకో స్పష్టమైన చలికాలపు రోజు. ఏం మారిందో చూడండి.',
    },
    published: '2026-12-22',
    checked: '2026-12-22',
    card: [],
    pair: {
      place: { en: 'Veligonda reservoir, Prakasam and Markapuram', te: 'వెలిగొండ జలాశయం, ప్రకాశం, మార్కాపురం' },
      then: { file: 'veligonda-20170124.webp', date: '2017-01-24' }, now: { file: 'veligonda-20261213.webp', date: '2026-12-13' },
    },
    missing: { en: 'A picture shows the ground. It does not show the money, or who did the work. What we say about each one is our own reading.', te: 'చిత్రం నేలను చూపుతుంది. డబ్బును, పని ఎవరు చేశారో చూపదు. ప్రతి చిత్రం గురించి మేము చెప్పేది మా పరిశీలన.' },
  },
  {
    slug: 'world-bank-loans',
    kind: 'lenders',
    badge: 'lender',
    eyebrow: { en: 'World Bank loans to Andhra Pradesh', te: 'ఆంధ్రప్రదేశ్‌కు ప్రపంచ బ్యాంకు రుణాలు' },
    title: { en: 'World Bank loans in Andhra Pradesh: what was planned, what was done', te: 'ఆంధ్రప్రదేశ్‌లో ప్రపంచ బ్యాంకు రుణాలు: అనుకున్నది ఏమిటి, జరిగింది ఏమిటి' },
    description: {
      en: 'Four loans, for farm tanks, health centres, schools and Amaravati, read from the Bank’s own papers: the money agreed and used, the targets met and missed, and the reasons it prints. Then Amaravati’s audited accounts, contract by contract.',
      te: 'చెరువులు, ఆరోగ్య కేంద్రాలు, బడులు, అమరావతి కోసం నాలుగు రుణాలు, బ్యాంకు సొంత పత్రాల నుంచి: ఒప్పుకున్న డబ్బు, వాడిన డబ్బు, అందుకున్న లక్ష్యాలు, తప్పినవి, అది చెప్పిన కారణాలు. తర్వాత అమరావతి ఆడిట్ లెక్కలు, కాంట్రాక్టు వారీగా.',
    },
    meta: {
      en: 'Four World Bank loans in Andhra Pradesh, from its own papers: a plan for 1,000 tanks that finished 147, and what 32 Amaravati contracts have been paid.',
      te: 'ఆంధ్రప్రదేశ్‌లో నాలుగు ప్రపంచ బ్యాంకు రుణాలు, దాని పత్రాల నుంచి: 1,000 చెరువుల ప్రణాళికలో 147 పూర్తి; 32 అమరావతి కాంట్రాక్టులకు ఎంత చెల్లించారు.',
    },
    published: '2026-12-22',
    checked: '2026-12-21',
    card: [
      { amount: { en: '147', te: '147' }, what: { en: 'tanks finished out of 1,000 planned, under the irrigation loan', te: 'చెరువులు పూర్తి; సాగునీటి రుణం కింద అనుకున్నవి 1,000' }, from: 'irrigation' },
      { amount: { en: '768', te: '768' }, what: { en: 'health centres passed the state’s quality check; the target was 390', te: 'ఆరోగ్య కేంద్రాలు రాష్ట్ర నాణ్యత పరీక్ష నెగ్గాయి; లక్ష్యం 390' }, from: 'health' },
      { amount: { en: '₹2,234.94 crore', te: '₹2,234.94 కోట్లు' }, what: { en: 'paid on Amaravati’s contracts by March 2026, out of ₹12,234.70 crore signed', te: 'అమరావతి కాంట్రాక్టులకు మార్చి 2026 నాటికి చెల్లింపు; ఒప్పందాల విలువ ₹12,234.70 కోట్లు' }, from: 'amaravati' },
    ],
    missing: { en: 'These are the lender’s own reports and an auditor’s figures. We have not found the state’s reply to the irrigation review.', te: 'ఇవి రుణదాత సొంత నివేదికలు, ఆడిటర్ అంకెలు. సాగునీటి సమీక్షపై రాష్ట్రం సమాధానం మాకు దొరకలేదు.' },
  },
  {
    slug: 'summit-2026',
    kind: 'summit',
    badge: 'press',
    summit: 'ps2026',
    eyebrow: { en: 'Partnership Summit 2026, Visakhapatnam', te: 'భాగస్వామ్య సదస్సు 2026, విశాఖపట్నం' },
    title: { en: 'Partnership Summit 2026: every reported promise, checked', te: 'భాగస్వామ్య సదస్సు 2026: నివేదించిన ప్రతి హామీ, సరిచూసి' },
    description: {
      en: 'The 12 and 13 November summit in full: what was expected before, the totals and why they differ, each day, every sector, the districts named, every company named, where newspapers disagree, and what earlier summits led to. Promises, not money spent.',
      te: 'నవంబర్ 12, 13 సదస్సు పూర్తిగా: ముందు ఆశించినది, మొత్తాలు, అవి ఎందుకు వేరు, ప్రతి రోజు, ప్రతి రంగం, పేర్కొన్న జిల్లాలు, పేర్కొన్న ప్రతి కంపెనీ, పత్రికలు ఎక్కడ విభేదించాయి, గత సదస్సులు ఏమయ్యాయి. హామీలు, ఖర్చు చేసిన డబ్బు కాదు.',
    },
    meta: {
      en: 'Partnership Summit 2026 as a dashboard: 303 MoUs and ₹9,88,957 crore as the Chief Minister said, by sector and district, and where newspapers disagree.',
      te: 'భాగస్వామ్య సదస్సు 2026 డాష్‌బోర్డ్: ముఖ్యమంత్రి చెప్పిన 303 ఎంఓయూలు, ₹9,88,957 కోట్లు, రంగాలు, జిల్లాల వారీగా, పత్రికలు ఎక్కడ విభేదించాయి.',
    },
    published: '2026-11-24',
    checked: '2026-12-21',
    card: [
      { amount: { en: '₹9,88,957 crore', te: '₹9,88,957 కోట్లు' }, what: { en: '303 MoUs, the summit and October’s regional meetings together, in the Chief Minister’s words', te: '303 ఎంఓయూలు, సదస్సు, అక్టోబర్ ప్రాంతీయ సమావేశాలు కలిపి, ముఖ్యమంత్రి మాటల్లో' }, report: 'tt', group: 'both' },
      { amount: { en: '₹9,02,434 crore', te: '₹9,02,434 కోట్లు' }, what: { en: '109 MoUs at the summit itself, in the Chief Minister’s words', te: 'సదస్సులోనే 109 ఎంఓయూలు, ముఖ్యమంత్రి మాటల్లో' }, report: 'tt', group: 'summit' },
      { amount: { en: '₹5,84,355 crore', te: '₹5,84,355 కోట్లు' }, what: { en: 'The first day alone, 73 MoUs and 15 government orders', te: 'మొదటి రోజే, 73 ఎంఓయూలు, 15 ప్రభుత్వ ఉత్తర్వులు' }, report: 'hans', group: 'day1' },
    ],
    missing: { en: 'The state has not yet published its own list of these MoUs. Every figure is a newspaper report, named.', te: 'ఈ ఎంఓయూల సొంత జాబితాను రాష్ట్రం ఇంకా ప్రచురించలేదు. ప్రతి అంకె వార్తా నివేదికదే, పేరుతో సహా.' },
  },
]

export const reportBySlug = new Map(REPORTS.map((r) => [r.slug, r]))
/** The report built from a summit's reports, for the summit page's link to it. */
export const reportForSummit = (key: string) => REPORTS.find((r) => r.summit === key) ?? null
