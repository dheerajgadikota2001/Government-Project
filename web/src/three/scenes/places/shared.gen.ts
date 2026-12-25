// Made by the scripts in scripts/places/shared. Do not edit by hand.
// The photographs every real place shares (public/3d/s): sky, grain of the ground, trees. A name changes with its contents.
export const SHARED = {
  'lightSky': 'light-sky-109e2833.bin',
  'lightRoom': 'light-room-6eb7856b.bin',
  'sky': 'sky-l-3130ea4a.webp',
  'skySmall': 'sky-s-f3ad7841.webp',
  'skyClose': 'sky-x-9e1ca225.webp',
  'skyCloseSmall': 'sky-m-20af4274.webp',
  'ground': 'ground-l-54357ae3.webp',
  'groundSmall': 'ground-s-31108bdc.webp',
  'trees': 'trees-l-0e00d893.webp',
  'treesSmall': 'trees-s-14f3b77a.webp',
  'leans': 'trees-l-n-0a90f65e.webp',
  'leansSmall': 'trees-s-n-579273ef.webp',
  'treesClose': 'trees-x-72d2b801.webp',
  'treesCloseSmall': 'trees-m-457c67de.webp',
  'leansClose': 'trees-x-n-354847e2.webp',
  'leansCloseSmall': 'trees-m-n-6e41c671.webp',
  'grass': 'grass-l-324bcad4.webp',
  'grassSmall': 'grass-s-a5959e4c.webp',
  'land': 'land-1d76278d.webp',
  'landSmall': 'land-s-8188c955.webp',
  'near': 'near-l-98f365e3.webp',
  'nearSmall': 'near-s-ff3ec033.webp',
  'crowns': 'crowns-de975b1e.bin',
  'crownLeaves': 'crowns-l-0409eee7.webp',
  'crownLeans': 'crowns-l-n-0fb887a5.webp',
  'bark': 'bark-l-237b3d5c.webp',
  'stones': 'stones-l-54066654.webp',
  'stoneLeans': 'stones-l-n-f08a36ab.webp',
  'stoneFar': 'stones-r-9be20970.png',
  'crownLeavesSmall': 'crowns-s-64b41be7.webp',
  'crownLeansSmall': 'crowns-s-n-5c344c54.webp',
  'barkSmall': 'bark-s-88c30714.webp',
  'stonesSmall': 'stones-s-507bf6b5.webp',
  'stoneLeansSmall': 'stones-s-n-acb3b29c.webp'
}

/** Each kind of tree: how broad it is for its height, and for each of the three heights it was photographed from, half its
 *  width, half its height, and where the middle of the photograph lies from the foot. All for a tree one unit tall. */
export const TREES: { kinds: { name: string; wide: number; rects: number[][] }[] } = {'kinds': [{'name': 'broad', 'wide': 1.331, 'rects': [[0.6656, 0.5096, 0.0, 0.4951], [0.664, 0.551, 0.0, 0.4628], [0.664, 0.682, 0.0, 0.2006]]}, {'name': 'palm', 'wide': 0.827, 'rects': [[0.4137, 0.5091, 0.0, 0.5067], [0.4139, 0.4942, 0.0, 0.4811], [0.4139, 0.4079, 0.0, 0.2698]]}, {'name': 'airy', 'wide': 1.274, 'rects': [[0.6372, 0.5121, 0.0, 0.5056], [0.6374, 0.5435, 0.0, 0.528], [0.6374, 0.6072, 0.0, 0.2486]]}, {'name': 'old', 'wide': 1.074, 'rects': [[0.537, 0.5121, 0.0, 0.5028], [0.54, 0.5447, 0.0, 0.4812], [0.54, 0.5576, 0.0, 0.2199]]}, {'name': 'bush', 'wide': 1.054, 'rects': [[0.5272, 0.5077, 0.0, 0.5021], [0.5238, 0.487, 0.0, 0.4322], [0.5275, 0.4944, 0.0, 0.1801]]}]}
