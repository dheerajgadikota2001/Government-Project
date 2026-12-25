import { dateLong, dateTe } from '@/lib/format'
import { FILES } from '@/three/scenes/places/files'

// The words on and under the models that stand on real ground: the labels on the model and the account of how it was
// made. A label says what the satellite picture or the map shows, never how much of a work is done. scripts/test_space.mjs
// holds the labels to the pins in three/scenes/places/structures.ts.
type Bi = { en: string; te: string }

const WALL_S: Bi = { en: 'South sea wall', te: 'దక్షిణ సముద్ర గోడ' }, WALL_N: Bi = { en: 'North sea wall', te: 'ఉత్తర సముద్ర గోడ' }, QUAY: Bi = { en: 'Quay', te: 'ధక్కా' }
/** What each place is called. */
export const PLACE_NAMES: Record<string, Bi> = {
  polavaram: { en: 'Polavaram dam', te: 'పోలవరం ఆనకట్ట' }, amaravati: { en: 'Amaravati capital city', te: 'అమరావతి రాజధాని' }, bhogapuram: { en: 'Bhogapuram airport', te: 'భోగాపురం విమానాశ్రయం' },
  ramayapatnam: { en: 'Ramayapatnam port', te: 'రామాయపట్నం ఓడరేవు' }, machilipatnam: { en: 'Machilipatnam port', te: 'మచిలీపట్నం ఓడరేవు' }, mulapeta: { en: 'Mulapeta port', te: 'మూలపేట ఓడరేవు' },
  'kadapa-steel': { en: 'Kadapa steel plant site', te: 'కడప ఉక్కు కర్మాగారం స్థలం' }, veligonda: { en: 'Veligonda reservoir', te: 'వెలిగొండ జలాశయం' }, gandikota: { en: 'Gandikota reservoir', te: 'గండికోట జలాశయం' }, odalarevu: { en: 'Odalarevu gas terminal', te: 'ఓడలరేవు గ్యాస్ టెర్మినల్' },
  vamsadhara: { en: 'Vamsadhara reservoir', te: 'వంశధార జలాశయం' }, 'krishna-bridge': { en: 'Krishna bridge, Vijayawada bypass', te: 'కృష్ణా వంతెన, విజయవాడ బైపాస్' }, 'vijayawada-airport': { en: 'Vijayawada airport', te: 'విజయవాడ విమానాశ్రయం' },
  'rajahmundry-airport': { en: 'Rajahmundry airport', te: 'రాజమండ్రి విమానాశ్రయం' }, 'iit-tirupati': { en: 'IIT Tirupati', te: 'ఐఐటీ తిరుపతి' }, 'iiser-tirupati': { en: 'IISER Tirupati', te: 'ఐఐఎస్‌ఈఆర్ తిరుపతి' },
  'kurnool-coach': { en: 'Kurnool coach workshop', te: 'కర్నూలు రైలు బోగీల వర్క్‌షాప్' }, orvakal: { en: 'Orvakal industrial area', te: 'ఓర్వకల్ పారిశ్రామిక ప్రాంతం' }, kopparthy: { en: 'Kopparthy industrial area', te: 'కొప్పర్తి పారిశ్రామిక ప్రాంతం' },
  'nellore-barrage': { en: 'Nellore barrage', te: 'నెల్లూరు బ్యారేజీ' }, sabbavaram: { en: 'Highways at Sabbavaram', te: 'సబ్బవరం దగ్గర రహదారులు' }, mahendratanaya: { en: 'Mahendratanaya offshore reservoir', te: 'మహేంద్రతనయ ఆఫ్‌షోర్ జలాశయం' }, gorakallu: { en: 'Gorakallu reservoir', te: 'గోరకల్లు జలాశయం' },
  visakhapatnam: { en: 'Visakhapatnam city, where the metro is planned', te: 'విశాఖపట్నం నగరం, మెట్రో ప్రణాళిక ఉన్న చోటు' }, 'darsi-railway': { en: 'New railway at Darsi', te: 'దర్శి దగ్గర కొత్త రైలు మార్గం' }, 'brahmam-sagar': { en: 'Brahmam Sagar, Telugu Ganga', te: 'బ్రహ్మం సాగర్, తెలుగు గంగ' },
}
export const PLACE_PINS: Record<string, [id: string, words: Bi][]> = {
  polavaram: [['spillway', { en: 'Spillway: 48 gates', te: 'స్పిల్‌వే: 48 గేట్లు' }], ['middle', { en: 'New bank across the gap', te: 'మధ్యలో కొత్త గట్టు' }], ['upper', { en: 'Upper outer bank', te: 'ఎగువ బయటి గట్టు' }], ['lower', { en: 'Lower outer bank', te: 'దిగువ బయటి గట్టు' }]],
  ramayapatnam: [['south', WALL_S], ['berth', QUAY], ['filled', { en: 'Land filled in from the sea', te: 'సముద్రాన్ని పూడ్చిన నేల' }], ['north', WALL_N]],
  machilipatnam: [['south', { en: 'Sea wall', te: 'సముద్ర గోడ' }], ['basin', { en: 'Harbour dug into the shore', te: 'తీరంలో తవ్విన రేవు' }], ['berth', QUAY]],
  mulapeta: [['south', WALL_S], ['north', WALL_N], ['berth', QUAY]],
  veligonda: [['lake', { en: 'The lake: not there in January 2025', te: 'సరస్సు: జనవరి 2025లో లేదు' }], ['dam', { en: 'Dam in the gap', te: 'సందులో ఆనకట్ట' }], ['dam2', { en: 'Second dam', te: 'రెండో ఆనకట్ట' }]],
  amaravati: [['towers', { en: 'Tower blocks', te: 'ఎత్తైన భవనాలు' }], ['homes', { en: 'Rows of houses', te: 'వరుస ఇళ్లు' }], ['plots', { en: 'Plot layouts', te: 'ప్లాట్ల లేఅవుట్లు' }], ['bridge', { en: 'Krishna bridge', te: 'కృష్ణా వంతెన' }]],
  gandikota: [['dam', { en: 'Dam', te: 'ఆనకట్ట' }], ['lake', { en: 'Reservoir', te: 'జలాశయం' }], ['gorge', { en: 'The gorge', te: 'లోయ' }]],
  'kadapa-steel': [['cleared', { en: 'Ground cleared since November 2024', te: 'నవంబర్ 2024 తర్వాత చదును చేసిన నేల' }], ['old', { en: 'Old earthworks', te: 'పాత తవ్వకాలు' }]],
  odalarevu: [['tanks', { en: 'Storage tanks', te: 'నిల్వ ట్యాంకులు' }], ['terminal', { en: 'Gas terminal', te: 'గ్యాస్ టెర్మినల్' }], ['walls', { en: 'Walls on the beach', te: 'బీచ్‌లో గోడలు' }]],
  vamsadhara: [['lake', { en: 'The reservoir', te: 'జలాశయం' }], ['bank', { en: 'Earth bank', te: 'మట్టి గట్టు' }], ['barrage', { en: 'Gotta barrage', te: 'గొట్టా బ్యారేజీ' }]],
  'krishna-bridge': [['bridge', { en: 'New bridge over the Krishna', te: 'కృష్ణా నదిపై కొత్త వంతెన' }], ['town', { en: 'Vijayawada side', te: 'విజయవాడ వైపు' }], ['capital', { en: 'Amaravati side', te: 'అమరావతి వైపు' }]],
  bhogapuram: [['runway', { en: 'Runway 10/28: 3,800 m', te: 'రన్‌వే 10/28: 3,800 మీ' }], ['terminal', { en: 'Terminal', te: 'టెర్మినల్' }], ['apron', { en: 'Where aircraft park: 18 stands', te: 'విమానాలు నిలిపే చోటు: 18 స్టాండ్లు' }], ['tower', { en: 'Control tower', te: 'కంట్రోల్ టవర్' }], ['coast', { en: 'Bay of Bengal', te: 'బంగాళాఖాతం' }]],
  'vijayawada-airport': [['terminal', { en: 'New terminal', te: 'కొత్త టెర్మినల్' }], ['apron', { en: 'Where aircraft park', te: 'విమానాలు నిలిపే చోటు' }], ['runway', { en: 'Runway', te: 'రన్‌వే' }]],
  'rajahmundry-airport': [['terminal', { en: 'New terminal', te: 'కొత్త టెర్మినల్' }], ['old', { en: 'Old terminal', te: 'పాత టెర్మినల్' }], ['runway', { en: 'Runway', te: 'రన్‌వే' }]],
  'iit-tirupati': [['academic', { en: 'Academic buildings', te: 'విద్యా భవనాలు' }], ['hostels', { en: 'Hostels', te: 'హాస్టళ్లు' }], ['lake', { en: 'Pond', te: 'చెరువు' }], ['homes', { en: 'Faculty quarters', te: 'అధ్యాపకుల నివాసాలు' }]],
  'iiser-tirupati': [['academic', { en: 'Main buildings', te: 'ప్రధాన భవనాలు' }], ['track', { en: 'Running track', te: 'పరుగు ట్రాక్' }], ['blocks', { en: 'Tall blocks', te: 'ఎత్తైన భవనాలు' }]],
  'kurnool-coach': [['shed', { en: 'Workshop sheds', te: 'వర్క్‌షాప్ షెడ్లు' }], ['long', { en: 'The long shed', te: 'పొడవైన షెడ్డు' }], ['ground', { en: 'Open ground', te: 'ఖాళీ నేల' }]],
  orvakal: [['roads', { en: 'New roads laid out', te: 'వేసిన కొత్త రోడ్లు' }], ['plant', { en: 'A plant that already stands', te: 'ఇప్పటికే ఉన్న కర్మాగారం' }], ['site', { en: 'Ground being cleared', te: 'చదును చేస్తున్న నేల' }]],
  kopparthy: [['sheds', { en: 'Factory sheds', te: 'ఫ్యాక్టరీ షెడ్లు' }], ['plant', { en: 'Sheds by the road', te: 'రోడ్డు పక్క షెడ్లు' }], ['plots', { en: 'Plots with nothing on them yet', te: 'ఇంకా ఖాళీగా ఉన్న ప్లాట్లు' }], ['cleared', { en: 'Cleared ground', te: 'చదును చేసిన నేల' }]],
  'nellore-barrage': [['barrage', { en: 'Barrage', te: 'బ్యారేజీ' }], ['lake', { en: 'Water held back', te: 'నిలిపిన నీరు' }], ['sand', { en: 'River sand below it', te: 'దిగువన నది ఇసుక' }]],
  sabbavaram: [['junction', { en: 'Where the roads meet', te: 'రోడ్లు కలిసే చోటు' }], ['nh16', { en: 'NH-16', te: 'NH-16' }], ['raipur', { en: 'NH-130CD, towards Raipur', te: 'NH-130CD, రాయ్‌పూర్ వైపు' }], ['port', { en: 'NH-516C, being built', te: 'NH-516C, కడుతున్నారు' }]],
  mahendratanaya: [['bank', { en: 'The bank', te: 'గట్టు' }], ['end', { en: 'The wide bank stops here', te: 'వెడల్పు గట్టు ఇక్కడ ఆగింది' }], ['dry', { en: 'No lake behind it', te: 'దీని వెనుక సరస్సు లేదు' }]],
  gorakallu: [['lake', { en: 'The reservoir', te: 'జలాశయం' }], ['bank', { en: 'Earth bank', te: 'మట్టి గట్టు' }], ['canal', { en: 'Canal', te: 'కాలువ' }]],
  visakhapatnam: [['road', { en: 'The NH-16 road: no metro line on it yet', te: 'NH-16 రోడ్డు: ఇంకా మెట్రో లైన్ లేదు' }], ['hill', { en: 'Kailasagiri hill', te: 'కైలాసగిరి కొండ' }], ['beach', { en: 'Beach Road', te: 'బీచ్ రోడ్డు' }]],
  'darsi-railway': [['station', { en: 'Darsi station', te: 'దర్శి స్టేషన్' }], ['north', { en: 'Line to Gundlakamma', te: 'గుండ్లకమ్మ వైపు మార్గం' }], ['south', { en: 'Line towards Podili', te: 'పొదిలి వైపు మార్గం' }], ['town', { en: 'Darsi town', te: 'దర్శి పట్టణం' }]],
  'brahmam-sagar': [['bank', { en: 'Main bank', te: 'ప్రధాన గట్టు' }], ['lake', { en: 'The lake', te: 'జలాశయం' }], ['second', { en: 'Second bank', te: 'రెండో గట్టు' }], ['rim', { en: 'Shore the water has left', te: 'నీరు తగ్గిన ఒడ్డు' }]],
}

/** What the reader should know about how the model was made: which part is a record, and which part is drawn. */
export function placeNote(slug: string, long: boolean): Bi {
  const day = FILES[slug].date
  const more: Bi = slug === 'bhogapuram' ? { en: ' The ends of the runway, the number of stands and the spot of the control tower are as the Airports Authority of India surveyed them.', te: ' రన్‌వే చివరలు, స్టాండ్ల సంఖ్య, కంట్రోల్ టవర్ చోటు భారత విమానాశ్రయాల సంస్థ సర్వే చేసిన ప్రకారం ఉన్నాయి.' } : { en: '', te: '' }
  return long ? {
    en: `The real place, in true proportion: nothing is stretched. The ground is a satellite picture of ${dateLong(day)} (contains modified Copernicus Sentinel data) laid on the measured shape of the land, out to the horizon. Trees stand where they were measured from space, as tall as they were (Meta and WRI); beyond the edge of the place, where the picture shows woods. Houses and roads are from OpenStreetMap, Google and Microsoft, through Overture Maps. The works are traced from the same picture. The satellite sees about 10 metres to a dot, so whatever is finer than that is drawn: the kind of tree, bushes, grass, stones and soil, how the edge of open land runs, the furrows of a field, windows and doors, rails, lamps, stairs and the walls of a ramp, the waves and their foam, the height of what was built where no survey gives it, and the sky. The close look of soil and fields comes from drone photographs of like land elsewhere (OpenAerialMap); which kind lies where is told by the satellite and ESA's land cover map.${more.en}`,
    te: `నిజమైన చోటు, నిజమైన కొలతల్లో: ఏదీ సాగదీయలేదు. నేల ${dateTe(day)} నాటి ఉపగ్రహ చిత్రం (కోపర్నికస్ సెంటినెల్ డేటా ఆధారంగా), కొలిచిన నేల ఆకారంపై, కనుచూపు మేర వరకు పరిచింది. చెట్లు అంతరిక్షం నుంచి కొలిచిన చోట్లలో, కొలిచిన ఎత్తులోనే ఉన్నాయి (మెటా, డబ్ల్యూఆర్‌ఐ); ఈ చోటు అంచు దాటాక, చిత్రంలో అడవి కనిపించే చోట ఉన్నాయి. ఇళ్లు, రోడ్లు ఓపెన్‌స్ట్రీట్‌మ్యాప్, గూగుల్, మైక్రోసాఫ్ట్ నుంచి, ఓవర్చర్ మ్యాప్స్ ద్వారా తీసుకున్నవి. నిర్మాణాలు అదే చిత్రం నుంచి గీసినవి. ఉపగ్రహం ఒక చుక్కలో సుమారు 10 మీటర్లు చూస్తుంది. అందుకే అంతకంటే చిన్నవి గీసినవి: చెట్టు రకం, పొదలు, గడ్డి, రాళ్లు, మట్టి, ఖాళీ నేల అంచుల తీరు, పొలం చాళ్లు, కిటికీలు, తలుపులు, రెయిలింగ్‌లు, దీపాలు, మెట్లు, ర్యాంపు గోడలు, అలలు, వాటి నురగ, సర్వే ఇవ్వని నిర్మాణాల ఎత్తు, ఆకాశం. దగ్గరగా కనిపించే నేల, పొలాల రూపం ఇలాంటి వేరే భూముల డ్రోన్ ఫోటోలది (ఓపెన్‌ఏరియల్‌మ్యాప్). ఏ రకం నేల ఎక్కడ ఉందో ఉపగ్రహం, ESA భూమి మ్యాప్ చెబుతాయి.${more.te}`,
  } : {
    en: `The real place, from a satellite picture of ${dateLong(day)}. Detail finer than 10 metres is drawn.`,
    te: `నిజమైన చోటు, ${dateTe(day)} ఉపగ్రహ చిత్రం నుంచి. 10 మీటర్ల కంటే చిన్న వివరాలు గీసినవి.`,
  }
}
