"""The four steps that turn a spot on the map into a place a reader can stand in. Run them with scripts/make_places.py.

  maps.py      what others have measured or drawn there: houses, roads, runways, tree heights, building heights
  ground.py    the ground picture (one real day of Sentinel-2, the camera's known blur undone), the shape of the land, the
               water, and every tree, house and road of the window, in one small file
  far.py       the land round the window out to the horizon, 70 to 90 km across: 10 metres to a dot beside it, coarser with
               distance. It judges clouds for itself, because the satellite's own cloud map misses small ones
  publish.py   both joined, under names that change with their contents, listed in src/three/scenes/places/files.ts

sharpen.py undoes the camera's blur; its strength is the figure ESA publishes for the camera, not a taste.
shared/ made, once, the photographs every place uses: soil, rock, concrete, the sky, trees and grass (see its README).
Working files go to web/.cache/places, which git ignores.
"""
