// Which project pages carry satellite pictures, by project id. Kept apart from the pictures' own data so a project page
// that has none never downloads any of it. scripts/test_space.mjs holds this to src/data/space.json, both ways.
export const SPACE_OF: Record<number, string> = {
  613: 'polavaram', 4: 'amaravati', 2: 'bhogapuram', 5: 'ramayapatnam', 6: 'machilipatnam', 7: 'mulapeta', 8: 'kadapa-steel', 622: 'veligonda', 628: 'gandikota', 519: 'odalarevu',
}
