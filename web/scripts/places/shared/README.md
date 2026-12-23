# The photographs every place shares

Soil, rock, concrete, tar, plaster, the sky, five kinds of tree and eight clumps of grass. They were made once, on
22 December 2026, and are downloaded once by a reader, whatever number of places they open. You only need this folder to
change how soil, trees or the sky look.

| What | From | Licence |
|---|---|---|
| 12 ground photographs | Poly Haven: `dirt_aerial_03`, `aerial_ground_rock`, `aerial_grass_rock`, `rocky_terrain_03`, `dry_ground_rocks`, `forrest_ground_01`, `rocks_ground_02`, `gravelly_sand`, `concrete_layers_02`, `rocky_trail`, `worn_asphalt`, `grey_plaster_02` | CC0 |
| The sky | Poly Haven: `kloofendal_48d_partly_cloudy_puresky` | CC0 |
| Four scanned trees and bushes | Poly Haven: `jacaranda_tree`, `tree_small_02`, `island_tree_01`, `searsia_lucida` | CC0 |
| Grass | Poly Haven: `grass_medium_01`, `grass_medium_02` | CC0 |
| The coconut palm | our own, built leaf by leaf in `palm.py` | ours |

They lend their grain, not their colour: the colour of every spot of ground and every tree comes from the satellite picture
of the place itself.

```
pip install bpy opencv-python-headless OpenEXR pillow numpy
python get.py tex <the twelve names>; python get.py sky kloofendal_48d_partly_cloudy_puresky
python get.py model jacaranda_tree tree_small_02 island_tree_01 searsia_lucida grass_medium_01 grass_medium_02
bash bakeall.sh          # photographs the trees from every side
python make_shared.py; python make_trees.py; python make_grass.py
python publish_shared.py # into public/3d/s, and lists them in src/three/scenes/places/shared.gen.ts
```
