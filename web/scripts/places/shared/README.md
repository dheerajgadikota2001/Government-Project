# The photographs every place shares

Soil, rock, concrete, tar, plaster, the sky, five kinds of tree, eight clumps of grass, eight stones, and twelve kinds of
land as a drone sees them. They were made once, on 22 and 24 December 2026, and are downloaded once by a reader, whatever number of places they open. You only need this folder to
change how soil, trees or the sky look.

| What | From | Licence |
|---|---|---|
| 12 ground photographs | Poly Haven: `dirt_aerial_03`, `aerial_ground_rock`, `aerial_grass_rock`, `rocky_terrain_03`, `dry_ground_rocks`, `forrest_ground_01`, `rocks_ground_02`, `gravelly_sand`, `concrete_layers_02`, `rocky_trail`, `worn_asphalt`, `grey_plaster_02` | CC0 |
| The sky | Poly Haven: `kloofendal_48d_partly_cloudy_puresky` | CC0 |
| Four scanned trees and bushes | Poly Haven: `jacaranda_tree`, `tree_small_02`, `island_tree_01`, `searsia_lucida` | CC0 |
| Grass | Poly Haven: `grass_medium_01`, `grass_medium_02` | CC0 |
| Eight stones | Poly Haven: `namaqualand_stones_01`, `namaqualand_rocks_01`, `namaqualand_boulders_01` | CC0 |
| Land from close by: dry grass, scrub, grass, heath, crop, stubble, ploughed soil, bare soil, crushed stone, wood, sand | OpenAerialMap, six drone photographs; who took them is in `public/3d/licences.txt` | CC BY 4.0: name them |
| The coconut palm | our own, built leaf by leaf in `palm.py` | ours |

Nothing that stood on the photographed land is kept: no vehicle, no machine, no road. The pieces are cut from open ground only
(`land_tiles.py` lists the outlines), because a reader could take such a thing for something at the work he is looking at.

Crop, stubble and ploughed soil each come from single fields, turned until their rows lie level. The model turns them to the direction of every plot, which
`../look.py` (plots) works out from the plot's own edges in the satellite picture.

They lend their grain, not their colour: the colour of every spot of ground and every tree comes from the satellite picture
of the place itself.

```
pip install bpy opencv-python-headless OpenEXR pillow numpy
python get.py tex <the twelve names>; python get.py sky kloofendal_48d_partly_cloudy_puresky
python get.py model jacaranda_tree tree_small_02 island_tree_01 searsia_lucida grass_medium_01 grass_medium_02
bash bakeall.sh          # photographs the trees from every side
python make_shared.py; python make_trees.py; python make_grass.py

# real land from close by: 256 metres at 25 cm a dot, and 32 metres at 6 cm
python get.py drone; python land_tiles.py far; python land_tiles.py mid; python land_sheets.py
# the trees right round a reader, leaf by leaf (Blender's python for wood.py), and the stones
python get.py model namaqualand_stones_01 namaqualand_rocks_01 namaqualand_boulders_01 rock_07 rock_09 stone_01
python crowns/bake.py; python crowns/wood.py; python crowns/boughs.py; python crowns/palm.py; python crowns/pack.py
python stones/bake.py; python stones/pack.py

python publish_shared.py # into public/3d/s, and lists them in src/three/scenes/places/shared.gen.ts
```
