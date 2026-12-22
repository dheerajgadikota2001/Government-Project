import { dateLong, dateTe, num } from '@/lib/format'
import { PLACE_DATES } from '@/three/scenes/places/dates'

// The words on and under the models that stand on real ground: the labels on the model and the one-line account of how
// it was made. A label says what the satellite picture shows, never how much of a work is done. scripts/test_space.mjs
// holds the labels to the pins in three/scenes/places/structures.ts and the stretch to its `vert`.
type Bi = { en: string; te: string }

/** How many times heights are stretched in each model, so a bank ten metres high can be seen. */
export const PLACE_VERT: Record<string, number> = { polavaram: 1.25, ramayapatnam: 2.2, machilipatnam: 2.4, mulapeta: 2.2, veligonda: 2, amaravati: 2, gandikota: 1.3, 'kadapa-steel': 1.6, odalarevu: 2 }

const WALL_S: Bi = { en: 'South sea wall', te: 'దక్షిణ సముద్ర గోడ' }, WALL_N: Bi = { en: 'North sea wall', te: 'ఉత్తర సముద్ర గోడ' }, QUAY: Bi = { en: 'Quay', te: 'ధక్కా' }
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
}

/** What the reader should know about how the model was made. */
export function placeNote(slug: string, long: boolean): Bi {
  const day = PLACE_DATES[slug], x = num(PLACE_VERT[slug], 2)
  return long ? {
    en: `The ground is a satellite picture of ${dateLong(day)} (contains modified Copernicus Sentinel data), laid on the measured shape of the land. What stands on it is traced from that picture: place and length are real, heights are drawn and stretched ${x} times so they can be seen. Trees and houses are symbols, put where ESA’s land cover map has them. The share of work done is in the words on this page, not in the model.`,
    te: `నేల ${dateTe(day)} నాటి ఉపగ్రహ చిత్రం (కోపర్నికస్ సెంటినెల్ డేటా ఆధారంగా), కొలిచిన నేల ఆకారంపై పరిచింది. దానిపై నిలిచినవి ఆ చిత్రం నుంచి గీసినవి: చోటు, పొడవు నిజమైనవి; ఎత్తులు మేము గీసినవి, కనిపించేలా ${x} రెట్లు పెంచాం. చెట్లు, ఇళ్లు గుర్తులు మాత్రమే; ఈఎస్ఏ భూ వినియోగ పటం చూపిన చోట ఉంచాం. ఎంత పని పూర్తయిందో ఈ పేజీలోని మాటలు చెబుతాయి, నమూనా కాదు.`,
  } : {
    en: `The real place: satellite picture of ${dateLong(day)}. Heights drawn, ${x} times.`,
    te: `నిజమైన చోటు: ${dateTe(day)} ఉపగ్రహ చిత్రం. ఎత్తులు గీసినవి, ${x} రెట్లు.`,
  }
}
