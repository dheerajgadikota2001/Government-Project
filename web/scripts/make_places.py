"""The ground under the 3D models of real places: src/three/scenes/places/<slug>.ts, one small file per place.

A model of a work used to stand on an invented hill. Since December 2026 it stands on the place itself: the newest
satellite picture (public/space, make_space_views.py) laid over the measured shape of the land. This script makes what
the picture alone cannot give, all from free official data, by one rule for every place:

- the land's shape: Copernicus DEM GLO-30, surveyed 2011 to 2015, on a grid of 161 by 121 points;
- the water: where the satellite's green and infrared bands say water on the day of the picture. Lakes and rivers lie
  flat at the height of their own shore, because a reservoir filled since 2015 is a valley in the survey;
- trees and houses: ESA WorldCover 2021, the ten-metre land cover map, says tree or built-up; a tree is kept only where
  the picture's own infrared still shows leaves. They are symbols: placed where the ground has them, drawn larger than
  life so they can be seen, coloured from the picture.

Structures (dams, breakwaters, quays, blocks) are not made here. They are traced by hand from the picture, in the
picture's own dots: src/three/scenes/places/structures.ts.

    python scripts/make_places.py                    # every place with a picture, except the airport (it has its own scene)
    python scripts/make_places.py --only polavaram
"""
import argparse
import base64
import json
import pathlib
import re
import sys

import cv2
import httpx
import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import make_space_views as sv  # noqa: E402  (sets the certificate file for the satellite reader)

import rasterio  # noqa: E402
from rasterio.transform import from_bounds  # noqa: E402
from rasterio.warp import Resampling, reproject, transform  # noqa: E402

OUT = sv.WEB / 'src' / 'three' / 'scenes' / 'places'
W, H = sv.SIZE
NX, NY = 161, 121
MASK = (400, 300)
MOST_TREES, MOST_HOUSES = 2600, 1100
OWN_SCENE = {'bhogapuram'}
SEA = {'ramayapatnam', 'machilipatnam', 'mulapeta', 'odalarevu', 'bhogapuram'}
# Water that meets across a dam is two waters: these lines, in picture dots, keep them apart.
CUTS = {
    'polavaram': [[(262, 288), (452, 344)], [(396, 812), (560, 690)], [(300, 285), (240, 440)]],
    'gandikota': [[(436, 478), (462, 526)], [(0, 422), (44, 398)]],
}


# The land cover map calls a building yard built-up too. Inside these boxes (x0, y0, x1, y1 in picture dots) what
# stands is the work itself, so no house symbol is put there.
NOT_HOUSES = {
    'polavaram': [(0, 0, 690, 900), (690, 0, 1200, 625)],
    'amaravati': [(268, 176, 386, 625)],
    'kadapa-steel': [(150, 230, 640, 660)],
    'odalarevu': [(475, 285, 790, 620)],
    'gandikota': [(130, 400, 330, 520)],
    'mulapeta': [(60, 380, 470, 640)],
    'ramayapatnam': [(110, 560, 460, 740)],
    'veligonda': [(600, 0, 790, 110)],
}
# The channel below Polavaram's spillway was dug after the survey: it runs into the river, so it lies at the river's height.
SAME_LEVEL = {'polavaram': [((330, 520), (560, 830))]}


def scenes(ids: list[str]) -> list[dict]:
    r = httpx.post(sv.STAC, json={'collections': [sv.COLLECTION], 'ids': ids, 'limit': len(ids)}, timeout=90)
    r.raise_for_status()
    got = r.json()['features']
    if len(got) != len(ids):
        raise SystemExit(f'asked for {ids}, got {[g["id"] for g in got]}')
    return got


def warp(urls: list[str], crs: str, b, how, w=W, h=H) -> np.ndarray:
    dst, out = from_bounds(*b, w, h), np.full((h, w), np.nan, np.float32)
    for u in urls:
        part = np.full((h, w), np.nan, np.float32)
        with rasterio.open('/vsicurl/' + u) as s:
            reproject(rasterio.band(s, 1), part, dst_transform=dst, dst_crs=crs, resampling=how, dst_nodata=np.nan)
        out = np.where(np.isnan(out), part, out)
    return out


def tiles(crs: str, b) -> tuple[list[str], list[str]]:
    lon, lat = transform(crs, 'EPSG:4326', [b[0], b[2], b[2], b[0]], [b[1], b[1], b[3], b[3]])
    dem, cover = set(), set()
    for x in lon:
        for y in lat:
            n = f'N{int(y):02d}_00_E{int(x):03d}_00'
            dem.add(f'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{n}_DEM/Copernicus_DSM_COG_10_{n}_DEM.tif')
            cover.add(f'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{int(y) // 3 * 3:02d}E{int(x) // 3 * 3:03d}_Map.tif')
    return sorted(dem), sorted(cover)


def scatter(ok: np.ndarray, most: int, gap: int, rgb: np.ndarray, seed: int, lift: float) -> bytes:
    """Up to `most` points where ok, no two nearer than `gap` dots, the same ones on every run."""
    ys, xs = np.nonzero(ok)
    order = np.random.default_rng(seed).permutation(len(xs))
    taken, out = np.zeros(((H + gap - 1) // gap + 1, (W + gap - 1) // gap + 1), bool), bytearray()
    n = 0
    for k in order:
        x, y = int(xs[k]), int(ys[k])
        if taken[y // gap, x // gap]:
            continue
        taken[y // gap, x // gap] = True
        r, g, bl = (min(255, int(v * lift)) for v in rgb[y, x])
        out += bytes((*int(x / W * 65535).to_bytes(2, 'little'), *int(y / H * 65535).to_bytes(2, 'little'), r, g, bl, int(k * 7919 % 256)))
        n += 1
        if n >= most:
            break
    return bytes(out)


def make(site: dict, pic: dict) -> str:
    slug = site['slug']
    crs, b = sv.frame(site)
    items = scenes(pic['scenes'])
    red, green, nir = (sv.read(items, k, crs, b, W, H) for k in ('red', 'green', 'nir'))
    ndvi = (nir - red) / np.maximum(nir + red, 1)
    ndwi = (green - nir) / np.maximum(green + nir, 1)
    water = ((ndwi > 0.02) & (nir < 1700)).astype(np.uint8)
    water = cv2.morphologyEx(cv2.morphologyEx(water, cv2.MORPH_OPEN, np.ones((3, 3))), cv2.MORPH_CLOSE, np.ones((5, 5)))
    dem_urls, cover_urls = tiles(crs, b)
    dem = np.nan_to_num(warp(dem_urls, crs, b, Resampling.bilinear), nan=0.0)
    cover = warp(cover_urls, crs, b, Resampling.nearest)

    # lakes, rivers and the sea lie flat
    apart = water.copy()
    for line in CUTS.get(slug, []):
        cv2.polylines(apart, [np.array(line, np.int32)], False, 0, 7)
    count, label, stats, _ = cv2.connectedComponentsWithStats(apart, connectivity=8)
    levels, by_label = [], {}
    flat = cv2.GaussianBlur(dem, (0, 0), 2.0)
    for i in range(1, count):
        if stats[i, cv2.CC_STAT_AREA] < 500:
            continue
        body = (label == i).astype(np.uint8)
        shore = (cv2.dilate(body, np.ones((9, 9))) == 1) & (water == 0)
        touches_east = body[:, -3:].any() or body[-3:, :].any()
        level = 0.0 if slug in SEA and touches_east and np.median(dem[body == 1]) < 3 else float(np.percentile(dem[shore], 25)) if shore.any() else float(np.median(dem[body == 1]))
        by_label[i] = level
    for (x0, y0), (x1, y1) in SAME_LEVEL.get(slug, []):
        by_label[label[y0, x0]] = by_label[label[y1, x1]]
    for i, level in by_label.items():
        flat[cv2.dilate((label == i).astype(np.uint8), np.ones((3, 3))) == 1] = level
        levels.append((int(stats[i, cv2.CC_STAT_AREA]), round(level, 1)))
    xs = np.clip(np.linspace(0, W - 1, NX).round().astype(int), 0, W - 1)
    ys = np.clip(np.linspace(0, H - 1, NY).round().astype(int), 0, H - 1)
    if slug in SEA:
        # Land made since the survey (a filled quay, a yard) is sea in it: lift every broad piece of today's land clear of the water.
        broad = cv2.morphologyEx((water == 0).astype(np.uint8), cv2.MORPH_OPEN, np.ones((15, 15))) == 1
        flat = np.where(broad, np.maximum(flat, 2.5), flat)
    grid = cv2.GaussianBlur(flat, (0, 0), 1.6)[np.ix_(ys, xs)]
    base = float(np.floor(grid.min()))
    dm = np.round((grid - base) * 10).clip(0, 32000).astype('<i2').tobytes()

    small = cv2.resize(water * 255, MASK, interpolation=cv2.INTER_AREA)
    ok, png = cv2.imencode('.png', small)

    img = cv2.cvtColor(cv2.imread(str(sv.OUT / pic['file'])), cv2.COLOR_BGR2RGB)
    soft = cv2.GaussianBlur(img, (0, 0), 1.2)
    leaves = ((cover == 10) | (cover == 95)) & (ndvi > 0.42) & (water == 0)
    # roads are built-up too, one or two dots wide: opening the map with a wider square leaves villages and drops lines
    built = cv2.morphologyEx((cover == 50).astype(np.uint8), cv2.MORPH_OPEN, np.ones((9, 9))) == 1
    for x0, y0, x1, y1 in NOT_HOUSES.get(slug, []):
        built[y0:y1, x0:x1] = False
    roofs = built & (ndvi < 0.34) & (water == 0)
    trees = scatter(leaves, MOST_TREES, 6, soft, 7, 1.0)
    houses = scatter(roofs, MOST_HOUSES, 6, img, 11, 1.08)
    b64 = lambda x: base64.b64encode(x).decode()
    text = (
        f'// Made by scripts/make_places.py from the picture of {pic["date"]}. Do not edit by hand.\n'
        '// Land shape: Copernicus DEM GLO-30, (c) DLR e.V. 2010-2014 and (c) Airbus Defence and Space GmbH 2014-2018, provided under\n'
        '// COPERNICUS by the European Union and ESA. Water: Copernicus Sentinel-2. Trees and houses: ESA WorldCover 2021 (CC BY 4.0).\n'
        f"import type {{ PlaceGround }} from '../place'\n"
        f'export const GROUND: PlaceGround = {{\n'
        f"  slug: '{slug}', picture: '/space/{pic['file']}', date: '{pic['date']}', width: {site['width_m']}, nx: {NX}, ny: {NY}, base: {base:g},\n"
        f"  dm: '{b64(dm)}',\n  water: 'data:image/png;base64,{b64(png.tobytes())}',\n  trees: '{b64(trees)}',\n  houses: '{b64(houses)}',\n}}\n")
    (OUT / f'{slug}.ts').write_text(text, encoding='utf-8')
    return (f'{slug}: {len(text) // 1024} KB, land {grid.min():.0f} to {grid.max():.0f} m, waters {sorted(levels, reverse=True)[:4]}, '
            f'{len(trees) // 8} trees, {len(houses) // 8} houses')


def write_dates(pics: dict) -> None:
    """The day of each model's picture, for the note under it: small, so a page can print it before the model loads."""
    rows = []
    for f in sorted(OUT.glob('*.ts')):
        if f.stem in pics and f.stem not in OWN_SCENE:
            rows.append(f"  '{f.stem}': '{re.search(r"date: '([^']+)'", f.read_text(encoding='utf-8'))[1]}',")
    (OUT / 'dates.ts').write_text('// Made by scripts/make_places.py: the day of the satellite picture under each model.\n'
                                  'export const PLACE_DATES: Record<string, string> = {\n' + '\n'.join(rows) + '\n}\n', encoding='utf-8')


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--only')
    a = ap.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    pics = json.loads(sv.DATA.read_text(encoding='utf-8'))['sites']
    for site in json.loads(sv.SITES.read_text(encoding='utf-8'))['sites']:
        if site['slug'] in OWN_SCENE or (a.only and site['slug'] not in a.only.split(',')):
            continue
        print(make(site, pics[site['slug']]['pictures'][-1]), flush=True)
    write_dates(pics)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
