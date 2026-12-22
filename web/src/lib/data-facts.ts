import factsRaw from '@/data/statefacts.json'

// State indicators year by year (about 98 KB raw).
// Kept in its own module so only the pages that show it download it.

export const facts = factsRaw as any

/** A newer edition that we know of and could not read. Said on the page, so nobody takes these for the newest figures there
 *  are. Take this out when the 2025-26 edition's figures are in statefacts.json. */
export const NEWER_EDITION = {
  en: '79 of these 83 indicators come from the Reserve Bank’s Handbook of Statistics on Indian States 2024-25. The bank published the 2025-26 edition on 30 November 2026. Its tables open only after a picture code, so we have not copied them yet.',
  te: 'ఈ 83 సూచికల్లో 79 రిజర్వ్ బ్యాంక్ హ్యాండ్‌బుక్ ఆఫ్ స్టాటిస్టిక్స్ ఆన్ ఇండియన్ స్టేట్స్ 2024-25 నుంచి తీసుకున్నవి. బ్యాంక్ 2025-26 సంచికను 30 నవంబర్ 2026న విడుదల చేసింది. దాని పట్టికలు చిత్రంలోని కోడ్ టైప్ చేస్తేనే తెరుచుకుంటాయి. అందుకే వాటిని ఇంకా చేర్చలేదు.',
}
