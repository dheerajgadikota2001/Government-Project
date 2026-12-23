import { byId } from '@/lib/data-projects'
import { readingOf } from '@/lib/readings'

// The big works on the first screen: the eight flagships we follow closely, and every other
// ongoing work whose paper prints ₹5,000 crore or more and whose newest government paper is the
// latest edition of its source. Readings come only from government papers; a newspaper item is
// never used as a reading here.

export type BigWork = {
  id: number
  name: string
  te: string
  /** The share of work the latest government paper prints, or null when none prints one. */
  pct: number | null
  date: string | null
  paper: string | null
  url: string | null
  /** When no share is printed: the newest dated step the papers record. */
  step: string | null
  cost: number | null
  status: string
  due: string | null
  place: string | null
}

const LIST: { id: number; name: string; te: string }[] = [
  { id: 613, name: 'Polavaram dam', te: 'పోలవరం' },
  { id: 4, name: 'Amaravati capital', te: 'అమరావతి రాజధాని' },
  { id: 3, name: 'Visakhapatnam Metro', te: 'విశాఖ మెట్రో' },
  { id: 2, name: 'Bhogapuram airport', te: 'భోగాపురం విమానాశ్రయం' },
  { id: 519, name: 'KG basin gas field', te: 'కేజీ బేసిన్ గ్యాస్' },
  { id: 5, name: 'Ramayapatnam port', te: 'రామాయపట్నం ఓడరేవు' },
  { id: 6, name: 'Machilipatnam port', te: 'మచిలీపట్నం ఓడరేవు' },
  { id: 7, name: 'Mulapeta port', te: 'మూలపేట ఓడరేవు' },
  { id: 8, name: 'Kadapa steel plant', te: 'కడప ఉక్కు కర్మాగారం' },
  { id: 619, name: 'Uttarandhra Sujala Sravanthi', te: 'ఉత్తరాంధ్ర సుజల స్రవంతి' },
  { id: 627, name: 'Telugu Ganga', te: 'తెలుగు గంగ' },
  { id: 628, name: 'Galeru Nagari', te: 'గాలేరు నగరి' },
  { id: 622, name: 'Veligonda', te: 'వెలిగొండ' },
  { id: 531, name: 'Nadikudi to Srikalahasti rail line', te: 'నడికుడి శ్రీకాళహస్తి రైలు మార్గం' },
  { id: 528, name: 'Kurnool green power line', te: 'కర్నూలు విద్యుత్ లైన్' },
]

export const bigWorks: BigWork[] = LIST.flatMap((w) => {
  const p = byId.get(w.id)
  if (!p) return []
  const { pct, date, paper, url, step } = readingOf(w.id)
  return [{ id: w.id, name: w.name, te: w.te, pct, date, paper, url, step, cost: p.c, status: p.st, due: p.due, place: p.d }]
})
