// Which project pages carry satellite pictures, by project id. Kept apart from the pictures' own data so a project page
// that has none never downloads any of it. scripts/test_space.mjs holds this to src/data/space.json, both ways.
// One place can answer for more than one record: three highways meet at Sabbavaram, and two records name one workshop.
export const SPACE_OF: Record<number, string> = {
  613: 'polavaram', 4: 'amaravati', 2: 'bhogapuram', 5: 'ramayapatnam', 6: 'machilipatnam', 7: 'mulapeta', 8: 'kadapa-steel', 622: 'veligonda', 628: 'gandikota', 519: 'odalarevu',
  614: 'vamsadhara', 634: 'gorakallu', 636: 'mahendratanaya', 647: 'nellore-barrage', 611: 'krishna-bridge', 550: 'sabbavaram', 709: 'sabbavaram', 713: 'sabbavaram',
  514: 'vijayawada-airport', 515: 'rajahmundry-airport', 517: 'iit-tirupati', 518: 'iiser-tirupati', 688: 'kurnool-coach', 684: 'kurnool-coach', 680: 'orvakal', 681: 'kopparthy',
  3: 'visakhapatnam', 531: 'darsi-railway', 627: 'brahmam-sagar',
}
/** How many places there are pictures of. Every page that names a number of places takes it from here. */
export const SPACE_COUNT = new Set(Object.values(SPACE_OF)).size
