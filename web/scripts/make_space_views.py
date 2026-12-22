"""Satellite pictures of the big works, the same way for every site and every government.

WHAT THIS IS FOR
Papers say what a department reports. A satellite shows what stands on the ground, and nobody in
the state or the centre controls it. Europe's Sentinel-2 passes over Andhra Pradesh every few days
and its archive is free and open, so a reader can put two dated pictures side by side.

THE RULE FOR CHOOSING PICTURES (chosen once, for every site, so no picture is picked to flatter)
- One picture for every second winter since the archive begins: 2016-17, 2018-19 ... and this winter.
  The same season each time, so a field is not green in one picture and brown in the next.
- Within a past winter (15 November to 31 January): the day with the least cloud and shadow over the
  site itself, read from the satellite's own cloud map. A tie goes to the day nearest 15 December.
- For this winter: the newest day with less than MAX_CLOUD over the site.
- A winter with no day under MAX_CLOUD is left out, and the site says so. Nothing is filled in.

WHAT IS DONE TO A PICTURE
Red, green and blue as the satellite measured them, 10 metres to a dot, north up. One brightness
curve for all pictures; the only per-picture step removes the even veil of haze (the darkest half
per cent is set to the same dark level). Then it is enlarged to a common size and lightly sharpened.
Nothing is drawn on it, moved or removed.

    pip install rasterio httpx pillow numpy
    python scripts/make_space_views.py                 # every site, every winter that is missing
    python scripts/make_space_views.py --only amaravati --redo
    python scripts/make_space_views.py --newest        # only look for a newer picture this winter

Writes public/space/<slug>-<yyyymmdd>.webp and src/data/space.json. The words beside the pictures
are written by hand in data-inputs/space_sites.json after looking at them; this script never writes words.
Data: Copernicus Sentinel-2 L2A through the Registry of Open Data on AWS (Element 84 Earth Search).
"""
from __future__ import annotations

import argparse
import collections
import concurrent.futures as cf
import datetime as dt
import json
import os
import pathlib

import httpx
import numpy as np

os.environ.setdefault('GDAL_DISABLE_READDIR_ON_OPEN', 'EMPTY_DIR')
os.environ.setdefault('AWS_NO_SIGN_REQUEST', 'YES')
os.environ.setdefault('GDAL_HTTP_MAX_RETRY', '4')
os.environ.setdefault('GDAL_HTTP_RETRY_DELAY', '2')
os.environ.setdefault('CPL_VSIL_CURL_ALLOWED_EXTENSIONS', '.tif')
if os.environ.get('SSL_CERT_FILE'):              # behind a proxy with its own certificate file
    os.environ.setdefault('GDAL_CURL_CA_BUNDLE', os.environ['SSL_CERT_FILE'])   # the one name rasterio's GDAL reads
import rasterio  # noqa: E402
from PIL import Image, ImageFilter  # noqa: E402
from rasterio.transform import from_bounds  # noqa: E402
from rasterio.warp import Resampling, reproject, transform  # noqa: E402

WEB = pathlib.Path(__file__).resolve().parent.parent
SITES = WEB / 'data-inputs' / 'space_sites.json'
OUT = WEB / 'public' / 'space'
DATA = WEB / 'src' / 'data' / 'space.json'
STAC = 'https://earth-search.aws.element84.com/v1/search'
COLLECTION = 'sentinel-2-l2a'
FIRST_WINTER = 2016
MAX_CLOUD = 0.03            # share of the site under cloud, cirrus or cloud shadow
SIZE = (1200, 900)          # every picture, 4:3
QUALITY = 80
CLOUDY = (3, 8, 9, 10)      # scene classes: cloud shadow, medium and high cloud, cirrus


def winters(today: dt.date) -> list[int]:
    """The years a winter starts in: every second one from the first, always ending with this winter."""
    now = today.year if today.month >= 11 else today.year - 1
    ys = list(range(FIRST_WINTER, now + 1, 2))
    return ys if ys[-1] == now else ys + [now]


def utm(lon: float) -> str:
    return f'EPSG:{32600 + int((lon + 180) // 6) + 1}'


def frame(site: dict):
    lon, lat = site['centre']
    w = site['width_m']
    h = w * SIZE[1] / SIZE[0]
    crs = utm(lon)
    (x,), (y,) = transform('EPSG:4326', crs, [lon], [lat])
    return crs, (x - w / 2, y - h / 2, x + w / 2, y + h / 2)


def find(site: dict, start: dt.date, end: dt.date) -> dict[str, list[dict]]:
    """Scenes over the site, grouped by day: one pass can be cut into two neighbouring tiles."""
    crs, b = frame(site)
    lons, lats = transform(crs, 'EPSG:4326', [b[0], b[2], b[2], b[0]], [b[1], b[1], b[3], b[3]])
    box = [min(lons), min(lats), max(lons), max(lats)]
    body = {'collections': [COLLECTION], 'bbox': box, 'limit': 100,
            'datetime': f'{start}T00:00:00Z/{end}T23:59:59Z', 'query': {'eo:cloud_cover': {'lt': 85}}}
    r = httpx.post(STAC, json=body, timeout=90)
    r.raise_for_status()
    days = collections.defaultdict(list)
    for f in r.json()['features']:
        days[f['properties']['datetime'][:10]].append(f)
    return days


def read(items: list[dict], asset: str, crs: str, bounds, w: int, h: int, how=Resampling.cubic) -> np.ndarray:
    """One band over the site from one day's tiles, 0 where the satellite has nothing."""
    dst = from_bounds(*bounds, w, h)
    out = np.zeros((h, w), np.float32)
    base = lambda it: float(str(it['properties'].get('s2:processing_baseline', '05.00'))[:5])
    # One day can be on file twice, as first processed and as processed again later with a better haze correction.
    # The newer goes first and fills the picture; the older only fills what the newer lacks. Mixed the other way,
    # the winter of 2020 showed a pale band across Veligonda that is not on the ground.
    for it in sorted(items, key=base, reverse=True):
        part = np.zeros((h, w), np.float32)
        with rasterio.open(it['assets'][asset]['href']) as s:
            reproject(rasterio.band(s, 1), part, dst_transform=dst, dst_crs=crs, resampling=how, src_nodata=0, dst_nodata=0)
        if how is not Resampling.nearest and base(it) >= 4 and not it['properties'].get('earthsearch:boa_offset_applied') and (part > 0).any():
            # Since 2022 ESA adds 1,000 to every value, and the archive says for each scene whether it has taken that
            # off again. For January 2025 it says no when the answer is yes, and the pictures came out nearly black.
            # So the numbers decide: with the 1,000 still in, next to nothing can be under it.
            if np.percentile(part[part > 0], 1) >= 1000:
                part = np.where(part > 0, np.maximum(part - 1000, 1), 0)
        out = np.where(out > 0, out, part)
    return out


def bad_share(items: list[dict], crs: str, bounds) -> float:
    """Share of the site that is cloud, shadow or not covered at all, from the scene's own class map."""
    w = max(60, int((bounds[2] - bounds[0]) / 40))
    h = int(w * SIZE[1] / SIZE[0])
    scl = read(items, 'scl', crs, bounds, w, h, Resampling.nearest)
    return float((np.isin(scl, CLOUDY) | (scl == 0)).mean())


def choose(site: dict, year: int, today: dt.date):
    crs, b = frame(site)
    start, end = dt.date(year, 11, 15), dt.date(year + 1, 1, 31)
    now = end >= today
    if now:
        start, end = dt.date(year, 11, 1), today
    days = find(site, start, end)

    def score(day):
        try:
            return day, bad_share(days[day], crs, b)
        except Exception as e:                       # noqa: BLE001  one unreadable day must not lose the winter
            return day, e
    with cf.ThreadPoolExecutor(6) as ex:
        tried = list(ex.map(score, sorted(days)))
    unread = [(d, e) for d, e in tried if isinstance(e, Exception)]
    scored = [(d, s) for d, s in tried if not isinstance(s, Exception)]
    if unread:
        print(f"    {site['slug']} {year}: {len(unread)} of {len(tried)} days not read ({str(unread[0][1])[:90]})")
    # A day we could not read is not a cloudy day. Saying "no clear day" on the strength of a dropped
    # connection would put a false line on the page, so the run stops instead.
    if len(unread) * 4 > len(tried):
        raise SystemExit(f"{site['slug']} {year}: too many days could not be read; nothing written for it. Run again.")
    good = [(d, s) for d, s in scored if s <= MAX_CLOUD]
    if not good:
        return None, scored
    if now:
        best = max(good)                              # the newest clear day
    else:
        mid = dt.date(year, 12, 15)
        best = min(good, key=lambda t: (round(t[1], 2), abs((dt.date.fromisoformat(t[0]) - mid).days)))
    return (best[0], best[1], days[best[0]]), scored


def picture(site: dict, items: list[dict]) -> Image.Image:
    crs, b = frame(site)
    w = int(round((b[2] - b[0]) / 10))
    h = int(round((b[3] - b[1]) / 10))
    bands = [read(items, k, crs, b, w, h) / 10000 for k in ('red', 'green', 'blue')]
    out = []
    for v in bands:
        veil = np.percentile(v[v > 0], 0.5)
        x = np.clip((v - veil + 0.012) / 0.27, 0, 1) ** (1 / 1.85)
        out.append((x * 255 + 0.5).astype(np.uint8))
    im = Image.fromarray(np.dstack(out))
    im = im.resize(SIZE, Image.LANCZOS)
    r = max(1.0, SIZE[0] / w * 0.9)
    return im.filter(ImageFilter.UnsharpMask(radius=r, percent=70, threshold=1))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('--only')
    ap.add_argument('--redo', action='store_true')
    ap.add_argument('--newest', action='store_true')
    a = ap.parse_args()
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).date()
    sites = json.loads(SITES.read_text(encoding='utf-8'))['sites']
    have = json.loads(DATA.read_text(encoding='utf-8')) if DATA.exists() else {'sites': {}}
    OUT.mkdir(parents=True, exist_ok=True)
    for site in sites:
        slug = site['slug']
        if a.only and slug not in a.only.split(','):
            continue
        old = {p['winter']: p for p in have['sites'].get(slug, {}).get('pictures', [])}
        pics, missing = [], []
        ys = winters(today)
        for y in ys:
            newest = y == ys[-1]
            if y in old and not a.redo and not newest:
                pics.append(old[y])
                continue
            if a.newest and not newest:
                continue
            got, scored = choose(site, y, today)
            label = f'{y}-{(y + 1) % 100:02d}'
            if not got:
                least = min((s for _, s in scored), default=1.0)
                print(f'{slug} {label}: no clear day of {len(scored)} (least {least:.0%} covered)')
                if y in old:
                    pics.append(old[y])
                else:
                    missing.append(label)
                continue
            day, bad, items = got
            name = f"{slug}-{day.replace('-', '')}.webp"
            if y in old and old[y]['date'] == day and not a.redo:
                pics.append(old[y])
                continue
            picture(site, items).save(OUT / name, quality=QUALITY, method=6)
            if y in old and old[y]['file'] != name:
                (OUT / old[y]['file']).unlink(missing_ok=True)
            pics.append({'winter': y, 'date': day, 'file': name, 'covered': round(bad, 4),
                         'scenes': sorted(i['id'] for i in items)})
            print(f'{slug} {label}: {day}, {bad:.1%} covered, {(OUT / name).stat().st_size // 1024} KB, from {len(scored)} days')
        have['sites'][slug] = {'width_m': site['width_m'], 'pictures': pics, 'no_clear_day': missing}
    order = [s['slug'] for s in sites]
    have = {'made': today.isoformat(), 'size': list(SIZE), 'metres_per_dot': 10,
            'credit': 'Contains modified Copernicus Sentinel data',
            'sites': {k: have['sites'][k] for k in order if k in have['sites']}}
    DATA.write_text(json.dumps(have, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"{sum(len(v['pictures']) for v in have['sites'].values())} pictures of {len(have['sites'])} sites")
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
