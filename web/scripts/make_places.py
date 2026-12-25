"""Makes the real places the 3D models show: public/3d/p and src/three/scenes/places/files.ts.

    python scripts/make_places.py                        # every place whose report has a newer picture than its model
    python scripts/make_places.py --only veligonda       # one place, whatever its age
    python scripts/make_places.py --only veligonda --map # and fetch its houses and roads from the map again
    python scripts/make_places.py --list                 # only say what is out of date

A NEW PLACE
 1. Add it to data-inputs/space_sites.json (a name, its project, the middle of the window, how wide it is) and run
    make_space_views.py --only <name>: that makes the then and now pictures of the report.
 2. Run this script for it.
 3. Trace what was built in src/three/scenes/places/structures.ts, in the picture's own 1200 by 900 dots, and name it in
    src/lib/place-words.ts, src/lib/space-sites.ts and src/data/space_notes.json. npm run test:space holds them together.
 4. Run make_posters.py for its still pictures.

WHERE EVERYTHING COMES FROM is said at the top of src/three/scenes/place.ts and in places/__init__.py. All of it is free
and open: Copernicus Sentinel-2 and DEM, OpenStreetMap, Google Open Buildings and Microsoft through Overture Maps, and the
tree heights of Meta and the World Resources Institute, and ESA WorldCover. Nothing is learned or invented by a model.

It takes five to eight minutes a place, nearly all of it reading. Needs: pip install -r scripts/places/requirements.txt
"""
import argparse
import json
import pathlib
import re
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
WEB = HERE.parent


def wanted():
    """The day each model should stand on: the newest picture of the report. Where that one has a few small clouds in it, which
    do no harm in a report but would lie on the model's ground, data-inputs/space_sites.json names a clearer day (`model`),
    and only for as long as that picture is the newest."""
    newest = {s: v['pictures'][-1]['date'] for s, v in json.loads((WEB / 'src/data/space.json').read_text(encoding='utf-8'))['sites'].items()}
    for s in json.loads((WEB / 'data-inputs/space_sites.json').read_text(encoding='utf-8'))['sites']:
        m = s.get('model')
        if m and newest.get(s['slug']) == m['instead_of']:
            newest[s['slug']] = m['day']
    return newest


def out_of_date():
    f = WEB / 'src/three/scenes/places/files.ts'
    has = dict(re.findall(r"^  '([a-z-]+)': \{ date: '([\d-]+)'", f.read_text(encoding='utf-8'), re.M)) if f.exists() else {}
    return {s: (has.get(s), d) for s, d in wanted().items() if has.get(s) != d}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--only', help='names, with commas between')
    ap.add_argument('--map', action='store_true', help='fetch the map (houses, roads) again')
    ap.add_argument('--list', action='store_true')
    a = ap.parse_args()
    late = out_of_date()
    for s, (has, d) in late.items():
        print(f'{s}: the model stands on {has or "nothing yet"}, and should stand on {d}')
    if a.list:
        return
    todo = a.only.split(',') if a.only else list(late)
    if not todo:
        print('Every model stands on its newest picture.')
        return
    from places import far, ground, look, maps, publish
    for s in todo:
        if s not in maps.SITES:
            sys.exit(f'{s} is not in data-inputs/space_sites.json')
    for s in todo:
        maps.layers(s, a.map)
        ground.make(s, wanted().get(s))
        far.make(s)
        look.make(s)
        publish.publish([s])
    print('Now: npm run test:space, then make_posters.py --only ' + ','.join(todo))


if __name__ == '__main__':
    main()
