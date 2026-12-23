"""One small file per place for the 3D models: land shape, water, trees, buildings, roads, runways. All of it real map data.
Writes <slug>.pack (gzip inside) and <slug>.webp (the ground picture, 2048 by 1536) to web/.cache/places/out."""
import gzip, json, pathlib, pickle, struct, sys, time, datetime as dt
import cv2, numpy as np, shapely, shapely.wkb, shapely.ops
from shapely import affinity
from shapely.geometry import box as sbox, Polygon, LineString
from pyproj import Transformer
from .sharpen import *
from .maps import C, SITES, layer_file

OUT = C / 'out'; OUT.mkdir(exist_ok=True)
W, H = 1200, 900                       # the dots every hand-traced list uses
GW, GH = 2048, 1536                    # the ground picture
MAXCLOUD = .03
# an open beach where waves break white: white dots cut off from the land there are surf, not islands
SURF = {'odalarevu'}
# a beach at low tide is wet sand, which passes for water. Here sand is told from sea by its colour, except inside the outline
# given: there the sea wall stirs up mud of the same colour, and it is water
WETSAND = {'machilipatnam': [(748, 472), (803, 436), (868, 398), (933, 340), (998, 282), (1012, 268), (1060, 262), (1200, 262), (1200, 700), (790, 500)]}
# ground laid bare for the work after the houses and the trees on it were last mapped: none of those are drawn there
CLEARED = {'bhogapuram': [(0, 352), (480, 434), (486, 262), (640, 246), (822, 268), (812, 444), (940, 466), (1112, 578), (1088, 684), (900, 646), (0, 482)]}
SEA = {'ramayapatnam', 'machilipatnam', 'mulapeta', 'odalarevu', 'bhogapuram', 'visakhapatnam'}
# how hard the surveyed surface is smoothed, in metres: a flat site keeps no bumps from trees and roofs of ten years ago
# the smallest water that is drawn, in square metres: a campus pond counts where the work is a campus
LEAST = {'iit-tirupati': 2500, 'iiser-tirupati': 2500}
SMOOTH = {'vijayawada-airport': 150, 'rajahmundry-airport': 150, 'iiser-tirupati': 90, 'kurnool-coach': 160, 'nellore-barrage': 90, 'krishna-bridge': 90, 'amaravati': 90, 'orvakal': 70, 'kopparthy': 80, 'iit-tirupati': 60, 'sabbavaram': 60, 'visakhapatnam': 80, 'darsi-railway': 90,
          'ramayapatnam': 90, 'machilipatnam': 90, 'mulapeta': 90, 'odalarevu': 90, 'kadapa-steel': 60}
CUTS = {
    'polavaram': [[(262, 288), (452, 344)], [(396, 812), (560, 690)], [(300, 285), (240, 440)]],
    'gandikota': [[(436, 478), (462, 526)], [(0, 422), (44, 398)]],
    'nellore-barrage': [[(645, 355), (755, 505)]],
    'vamsadhara': [[(940, 215), (1080, 245)]],
}
SAME_LEVEL = {'polavaram': [((330, 520), (560, 830))]}
# in a gorge the land's points stand too far apart to hold the foot of a cliff, and the water would climb it: there the land is
# kept level so many dots out from the shore
SHORE = {'gandikota': 17}
# where the map holds a road that is only the lake's edge at another height of its water: at Gandikota a line hugs both banks
# at the foot of the gorge, and the satellite sees no road there. A line that keeps this close to the shore, in metres, is left out
WATERLINE = {'gandikota': 62}
MOST_TREES, MOST_HOMES = 20000, 26000
SURE = .70
WIDTH = {'motorway': 22, 'trunk': 11, 'primary': 9, 'secondary': 8, 'tertiary': 7, 'residential': 4.6, 'living_street': 4.6, 'unclassified': 5, 'service': 4.2, 'unknown': 4.2, 'track': 3.2, 'building': 11}
ROADCODE = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'unclassified': 5, 'residential': 6, 'living_street': 6, 'service': 7, 'unknown': 7, 'track': 8, 'rail': 9, 'building': 10}


class Bits:
    """Whole numbers, small ones in one byte. Neighbours are written as steps from each other, so most are small."""
    def __init__(s): s.b = bytearray()
    def u(s, n):
        n = int(n)
        while n > 127: s.b.append(n & 127 | 128); n >>= 7
        s.b.append(n)
    def i(s, n): n = int(n); s.u(n * 2 if n >= 0 else -n * 2 - 1)
    def byte(s, n): s.b.append(int(max(0, min(255, n))))


def morton(x, y):
    def sp(v):
        v = v.astype(np.uint64) & 0xffff
        for s, m in ((8, 0x00ff00ff), (4, 0x0f0f0f0f), (2, 0x33333333), (1, 0x55555555)): v = (v | (v << np.uint64(s))) & np.uint64(m)
        return v
    return sp(x) | (sp(y) << np.uint64(1))


def scene_of(site, day=None):
    """The day asked for, or the newest clear one."""
    crs, b = v.frame(site)
    end = dt.date.fromisoformat(day) if day else dt.date.today()
    days = v.find(site, end - dt.timedelta(days=0 if day else 52), end)
    if day: return crs, b, day, days[day]
    for limit in (.006, MAXCLOUD):
        for d in sorted(days, reverse=True):
            if v.bad_share(days[d], crs, b) <= limit: return crs, b, d, days[d]
    raise SystemExit(f"{site['slug']}: no clear day")


def dem_of(crs, b, w, h):
    lon, lat = transform(crs, 'EPSG:4326', [b[0], b[2], b[2], b[0]], [b[1], b[1], b[3], b[3]])
    out = np.full((h, w), np.nan, np.float32); dst = from_bounds(*b, w, h)
    for n in sorted({f'N{int(y):02d}_00_E{int(x):03d}_00' for x in lon for y in lat}):
        part = np.full((h, w), np.nan, np.float32)
        with rasterio.open(f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{n}_DEM/Copernicus_DSM_COG_10_{n}_DEM.tif') as s:
            reproject(rasterio.band(s, 1), part, dst_transform=dst, dst_crs=crs, resampling=Resampling.cubic, dst_nodata=np.nan)
        out = np.where(np.isnan(out), part, out)
    return np.nan_to_num(out, nan=0.0)


def limit_halo(sharp, soft):
    """Undoing a blur overshoots beside a very bright roof. Keep every dot near what its own surroundings really hold."""
    k = np.ones((9, 9), np.uint8)
    lo, hi = cv2.erode(soft, k), cv2.dilate(soft, k)
    span = hi - lo
    return np.clip(sharp, lo - .10 * span, hi + .35 * span)


def hill_light(raw, face, steep, wet):
    """How much of the sun's light and shade is still on the slopes, colour by colour: 1 all of it, 0 none, below 0 where the
    picture's maker took out too much (steep hills often come back with pale green shade). Measured here, never assumed:
    ground of the same greenness is compared with itself on lit and unlit slopes."""
    h, w = raw.shape[1:]; s = lambda a: cv2.resize(a.astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)
    f, st, we = s(face), s(steep), s(wet); nd = (raw[3] - raw[0]) / np.maximum(raw[3] + raw[0], 1e-3)
    use = (st > .10) & (we < .02) & (raw[:3].min(0) > .004)
    if use.sum() < 1500: return np.zeros(3)
    out = []
    for band in raw[:3]:
        num = den = 0.
        for lo in np.arange(.1, .9, .1):
            m = use & (nd >= lo) & (nd < lo + .1)
            if m.sum() < 250 or f[m].std() < .04: continue
            x, y = f[m], np.log(band[m]); edges = np.quantile(x, np.linspace(0, 1, 9)); k = np.clip(np.searchsorted(edges, x) - 1, 0, 7)
            xm = np.array([np.median(x[k == i]) for i in range(8) if (k == i).any()]); ym = np.array([np.median(y[k == i]) for i in range(8) if (k == i).any()])
            num += np.polyfit(xm, ym, 1)[0] * m.sum(); den += m.sum()
        out.append(num / den if den else 0.)
    return np.clip(np.array(out), -1.2, 1.2)


def clean_shore(img, water, band):
    """A dot on the shore is part water, part land, and smears both. Within `band` of the shore each side takes the colour
    of its own nearest clean ground, so the land ends and the water begins on one line."""
    from scipy.ndimage import distance_transform_edt as edt
    out = img.copy()
    for side in (water, ~water):
        deep = edt(side); clean = deep > band
        if not clean.any() or not side.any(): continue
        away, (iy, ix) = edt(~clean, return_indices=True)
        rim = side & ~clean & (away < band * 1.6)                    # a pond too small to have clean water keeps its own look
        fill = cv2.GaussianBlur(img[iy, ix], (0, 0), max(.8, band * .22))
        k = np.clip((band * 1.0 - deep) / (band * .55), 0, 1)[..., None]
        out = np.where(rim[..., None], img * (1 - k) + fill * k, out)
    return np.clip(out, 0, 255).astype(np.uint8)


def paint(bands, veil, relight, grain):
    """Reflectance to a picture: haze off, a soft shoulder for bright roofs and sand, earth kept brown."""
    img = []
    for x, vv, rl in zip(bands, veil, relight):
        y = np.clip((x * rl * grain - vv + .012) / .27, 0, 4) ** (1 / 1.85)
        y = np.where(y < .72, y, .72 + .28 * (1 - np.exp(-(y - .72) / .28)))          # bright sand and roofs keep their detail
        img.append((np.clip(y, 0, 1) * 255 + .5).astype(np.uint8))
    img = np.dstack(img).astype(np.float32)
    # the haze taken off each colour leaves the darkest ground purple: colour fades out where there is little light
    r_, g_, b_ = img[..., 0], img[..., 1], img[..., 2]; pink = np.clip(np.minimum(r_, b_) - g_, 0, None)      # no soil is mauve
    img = np.dstack([r_ - .35 * pink, g_ + .45 * pink, b_ - .75 * pink])
    r_, g_, b_ = img[..., 0], img[..., 1], img[..., 2]                                  # and red earth is brown red, not pink
    rosy = np.clip(b_ - .86 * g_, 0, None) * np.clip((r_ - g_) / 40, 0, 1)
    img = np.dstack([r_ - .1 * rosy, g_ + .25 * rosy, b_ - .8 * rosy])
    grey = (img @ np.array([.30, .55, .15], np.float32))[..., None]; keep = .55 + .45 * np.clip((grey - 34) / 60, 0, 1)
    img = np.clip(grey + (img - grey) * keep, 0, 255).astype(np.uint8)
    return img


def make(slug, day=None):
    t0 = time.time(); site = SITES[slug]; w_m = site['width_m']; h_m = w_m * .75
    crs, b, day, items = scene_of(site, day)
    nw, nh = int(round(w_m / 10)), int(round(h_m / 10))
    raw = np.stack([v.read(items, k, crs, b, nw, nh) for k in ('red', 'green', 'blue', 'nir')]) / 10000
    sun = items[0]['properties']; az, el = float(sun['view:sun_azimuth']), float(sun['view:sun_elevation'])
    print(slug, day, f'sun {az:.0f} deg, {el:.0f} up', f'{nw}x{nh}', flush=True)

    clear = np.zeros((H, W), np.uint8)
    if slug in CLEARED: cv2.fillPoly(clear, [np.array(CLEARED[slug], np.int32)], 1)

    # ---------------------------------------------------------------- land shape
    nx = int(np.clip(round(w_m / 32), 112, 300)); ny = int(round((nx - 1) * .75)) + 1
    dem = dem_of(crs, b, W, H); perdot = w_m / W
    red, green, blue, nir = (cv2.resize(x.astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC) for x in raw)
    ndvi = (nir - red) / np.maximum(nir + red, 1e-3); ndwi = (green - nir) / np.maximum(green + nir, 1e-3)
    wet = ((ndwi > .02) & (nir < .17)).astype(np.uint8)
    if slug in WETSAND:
        sea = np.zeros((H, W), np.uint8); cv2.fillPoly(sea, [np.array(WETSAND[slug], np.int32)], 1)
        wet[(red > .95 * green) & (nir > .03) & (sea == 0)] = 0
    wet = cv2.morphologyEx(cv2.morphologyEx(wet, cv2.MORPH_OPEN, np.ones((5, 5))), cv2.MORPH_CLOSE, np.ones((5, 5)))
    # a puddle or a shadow of a few dots is not a water worth moving
    n, lab, st, _ = cv2.connectedComponentsWithStats(wet, connectivity=8)
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] * perdot ** 2 < LEAST.get(slug, 9000): wet[lab == i] = 0
    if slug in SURF or slug in WETSAND:
        n, lab, st, _ = cv2.connectedComponentsWithStats((wet == 0).astype(np.uint8), connectivity=4)
        for i in range(1, n):
            if st[i, cv2.CC_STAT_AREA] * perdot ** 2 < (60000 if slug in SURF else 15000): wet[lab == i] = 1
    if slug in SURF:
        # and what still clings to the beach: white, bright, with water on the sea's side of it
        white = ((red > .20) & (blue > .17) & (np.abs(red - blue) < .07)).astype(np.uint8); near = cv2.dilate(wet, np.ones((9, 9)))
        wet = ((wet == 1) | ((white == 1) & (near == 1) & (np.indices(wet.shape)[0] > 480))).astype(np.uint8)
        wet = cv2.morphologyEx(wet, cv2.MORPH_CLOSE, np.ones((7, 7)))
    apart = wet.copy()
    for line in CUTS.get(slug, []): cv2.polylines(apart, [np.array(line, np.int32)], False, 0, 7)
    n, lab, st, _ = cv2.connectedComponentsWithStats(apart, connectivity=8)
    flat = cv2.GaussianBlur(dem, (0, 0), max(1.6, SMOOTH.get(slug, 36) / perdot / 2)); levels = {}
    for i in range(1, n):
        if st[i, cv2.CC_STAT_AREA] < 160: continue
        body = (lab == i).astype(np.uint8); shore = (cv2.dilate(body, np.ones((11, 11))) == 1) & (wet == 0)
        sea = slug in SEA and (body[:, -3:].any() or body[-3:, :].any()) and np.median(dem[body == 1]) < 3
        levels[i] = 0.0 if sea else float(np.percentile(flat[shore], 25)) if shore.any() else float(np.median(dem[body == 1]))
    for (x0, y0), (x1, y1) in SAME_LEVEL.get(slug, []): levels[lab[y0, x0]] = levels[lab[y1, x1]]
    if slug in SEA:
        broad = cv2.morphologyEx((wet == 0).astype(np.uint8), cv2.MORPH_OPEN, np.ones((15, 15))) == 1
        flat = np.where(broad, np.maximum(flat, 2.5), flat)
    for i, level in levels.items(): flat[(cv2.dilate((lab == i).astype(np.uint8), np.ones((SHORE.get(slug, 5),) * 2)) == 1) & ((lab == i) | (wet == 0) | (SHORE.get(slug, 5) == 5))] = level
    xs = np.linspace(0, W - 1, nx).round().astype(int); ys = np.linspace(0, H - 1, ny).round().astype(int)
    grid = cv2.GaussianBlur(flat, (0, 0), max(1.2, W / nx * .45))[np.ix_(ys, xs)]
    base = float(np.floor(grid.min())); q = np.round((grid - base) * 5).astype(np.int32)      # a fifth of a metre
    # each height as the step from what its neighbours foretell
    p = np.pad(q, ((1, 0), (1, 0))); step = q - (p[1:, :-1] + p[:-1, 1:] - p[:-1, :-1])
    zz = np.where(step >= 0, step * 2, -step * 2 - 1).astype('<u2')
    land = (zz & 255).astype(np.uint8).tobytes() + (zz >> 8).astype(np.uint8).tobytes()

    # ---------------------------------------------------------------- the ground picture: one real day, its known blur undone
    sc = 4 if nw <= 520 else 3 if nw <= 760 else 2
    fine = fuse([raw[:3]], [(0, 0)], sc, [1], lam=.016)
    size = (nw * sc, nh * sc)
    soft = np.stack([cv2.resize(x.astype(np.float32), size, interpolation=cv2.INTER_CUBIC) for x in raw[:3]])
    # only light and dark is sharpened; colour stays as the camera gave it, or bright roofs grow coloured rims
    lum = lambda a: .30 * a[0] + .55 * a[1] + .15 * a[2]
    ratio = np.clip(limit_halo(lum(fine).astype(np.float32), lum(soft)) / np.maximum(lum(soft), 1e-3), .45, 2.2)
    fine = soft * ratio
    fine = np.stack([cv2.resize(x, (GW, GH), interpolation=cv2.INTER_AREA if size[0] > GW else cv2.INTER_CUBIC) for x in fine])
    veil = [np.percentile(x[x > 0], .5) for x in raw[:3]]
    # the hills' own light and shade is taken out of the picture, because the model lights them itself
    gz = cv2.GaussianBlur(cv2.resize(dem, (GW, GH), interpolation=cv2.INTER_CUBIC), (0, 0), max(1.5, 24 / (w_m / GW)))
    m = w_m / GW; dzx, dzy = cv2.Sobel(gz, cv2.CV_32F, 1, 0, scale=1 / (8 * m)), cv2.Sobel(gz, cv2.CV_32F, 0, 1, scale=1 / (8 * m))
    sx, sy, sz = np.sin(np.radians(az)) * np.cos(np.radians(el)), -np.cos(np.radians(az)) * np.cos(np.radians(el)), np.sin(np.radians(el))
    cosi = (-dzx * sx - dzy * sy + sz) / np.sqrt(dzx ** 2 + dzy ** 2 + 1)
    wetg = cv2.GaussianBlur(cv2.resize(wet.astype(np.float32), (GW, GH)), (0, 0), 1.5)
    face = np.log((np.clip(cosi, 0, 1) + .3) / (sz + .3)); left = hill_light(raw, face, np.hypot(dzx, dzy), wetg)
    print('  light left on the slopes, red green blue:', np.round(left, 2), flush=True)
    relight = [np.exp(np.clip(-k * face, -.5, .5) * (1 - wetg)) for k in left]
    # the crowns of real trees, one metre survey, give the picture the grain a ten metre camera cannot see
    trees = chm(crs, b, GW, GH) * (1 - cv2.resize(clear, (GW, GH), interpolation=cv2.INTER_NEAREST))
    nd = cv2.resize(ndvi, (GW, GH), interpolation=cv2.INTER_LINEAR); green_now = np.clip((nd - .30) / .14, 0, 1) * (1 - wetg)
    crown = cv2.GaussianBlur(trees, (0, 0), .7) * green_now
    cx, cy = cv2.Sobel(crown, cv2.CV_32F, 1, 0, scale=1 / (8 * m)), cv2.Sobel(crown, cv2.CV_32F, 0, 1, scale=1 / (8 * m))
    lit = (-cx * sx - cy * sy + sz) / np.sqrt(cx ** 2 + cy ** 2 + 1) / sz
    low = np.clip((cv2.GaussianBlur(crown, (0, 0), max(1.2, 6 / m)) - crown) / 6, 0, 1)
    grain = np.clip(lit, .55, 1.35) * (1 - .42 * low)
    grain = 1 + (grain - 1) * .8
    img = paint(fine, veil, relight, grain)
    soft8 = clean_shore(cv2.bilateralFilter(img, 5, 14, 1.6), cv2.GaussianBlur(cv2.resize(wet.astype(np.float32), (GW, GH), interpolation=cv2.INTER_CUBIC), (0, 0), 1.6 * GW / W / 2) > .5, 24 / (w_m / GW))
    cv2.imwrite(str(OUT / f'{slug}.webp'), soft8[:, :, ::-1], [cv2.IMWRITE_WEBP_QUALITY, 74])
    kb = (OUT / f'{slug}.webp').stat().st_size // 1024

    # ---------------------------------------------------------------- water: how far each dot is from the shore, so the shore stays a clean line close up
    up = cv2.GaussianBlur(cv2.resize(wet.astype(np.float32), (W * 2, H * 2), interpolation=cv2.INTER_CUBIC), (0, 0), 1.6) > .5
    d = cv2.distanceTransform(up.astype(np.uint8), cv2.DIST_L2, 5) - cv2.distanceTransform((~up).astype(np.uint8), cv2.DIST_L2, 5)
    sdf = np.clip(128 + cv2.resize(d, (W // 2, H // 2), interpolation=cv2.INTER_AREA) * 5, 0, 255).astype(np.int32)
    p = np.pad(sdf, ((1, 0), (1, 0))); water = ((sdf - (p[1:, :-1] + p[:-1, 1:] - p[:-1, :-1])) & 255).astype(np.uint8).tobytes()

    # ---------------------------------------------------------------- map outlines, in metres from the window's top left corner
    tr = Transformer.from_crs('EPSG:4326', crs, always_xy=True).transform
    window = sbox(0, 0, w_m, h_m)
    def local(wkb):
        g = shapely.ops.transform(tr, shapely.wkb.loads(wkb)); return affinity.affine_transform(g, [1, 0, 0, -1, -b[0], b[3]])
    load = lambda ty: pickle.load(open(layer_file(slug, ty), 'rb'))
    at = lambda a, x, y: a[min(H - 1, max(0, int(y / perdot))), min(W - 1, max(0, int(x / perdot)))]
    taken = clear.copy()                     # nothing is planted here
    def mark(g, grow=0):
        g = g.buffer(grow) if grow else g
        for poly in getattr(g, 'geoms', [g]):
            if poly.geom_type == 'Polygon': cv2.fillPoly(taken, [np.round(np.asarray(poly.exterior.coords) / perdot).astype(np.int32)], 1)

    lines = []
    to_shore = np.where(wet > 0, cv2.distanceTransform((wet > 0).astype(np.uint8), cv2.DIST_L2, 5), cv2.distanceTransform((wet == 0).astype(np.uint8), cv2.DIST_L2, 5)) * perdot
    for wkb, sub, cl, name, ref, flags, *_ in load('segment'):
        kind = 'rail' if sub == 'rail' else 'building' if 'is_under_construction' in (flags or []) else cl      # a road being built is bare earth, not tar
        if kind not in ROADCODE: continue
        g = local(wkb).intersection(window)
        for part in getattr(g, 'geoms', [g]):
            if part.geom_type != 'LineString' or part.length < 6: continue
            if slug in WATERLINE and kind in ('unclassified', 'unknown', 'track') and part.length > 300:
                spots = [part.interpolate(k / 80, normalized=True) for k in range(81)]
                if np.mean([to_shore[min(H - 1, max(0, int(q.y / perdot))), min(W - 1, max(0, int(q.x / perdot)))] < WATERLINE[slug] for q in spots]) > .5: print(f'  left out: a road {part.length:.0f} m long that keeps to the waterline'); continue
            part = part.simplify(.9); lines.append((ROADCODE[kind], part, 'is_bridge' in (flags or []), ref)); mark(part, 3 + WIDTH.get(kind, 5) / 2)
    lines.sort(key=lambda t: -t[0])
    R = Bits(); R.u(len(lines))
    for code, g, bridge, ref in lines:
        pts = np.round(np.asarray(g.coords) * 2).astype(int); R.byte(code | (16 if bridge else 0)); R.u(len(pts)); px = py = 0
        for x, y in pts: R.i(x - px); R.i(y - py); px, py = x, y

    # runways, aprons, sports grounds: surfaces a reader knows by their shape
    AREA = {'runway': 0, 'taxiway': 1, 'taxilane': 1, 'apron': 2, 'helipad': 2, 'pitch': 3, 'track': 4, 'parking': 5, 'stadium': 3}
    areas = []
    for wkb, sub, cl, name, *_ in load('infrastructure') + load('land_use'):
        if cl not in AREA: continue
        g = local(wkb)
        if g.geom_type in ('LineString', 'MultiLineString') and cl in ('runway', 'taxiway', 'taxilane'):
            if cl == 'runway': continue
            g = g.buffer(9, cap_style='flat')
        g = g.intersection(window)
        for part in getattr(g, 'geoms', [g]):
            if part.geom_type == 'Polygon' and part.area > 60: areas.append((AREA[cl], part.simplify(.6), name)); mark(part, 2)
    A = Bits(); A.u(len(areas))
    for code, g, _ in areas:
        rings = [g.exterior, *g.interiors]; A.byte(code); A.u(len(rings))
        for r in rings:
            pts = np.round(np.asarray(r.coords)[:-1] * 2).astype(int); A.u(len(pts)); px = py = 0
            for x, y in pts: A.i(x - px); A.i(y - py); px, py = x, y

    BH, BP = bheight(crs, b, W * 2, H * 2)
    homes, shapes, gone = [], [], [0, 0, 0]
    for wkb, height, floors, src, cl, name, sure, *_ in load('building'):
        if sure is not None and sure < SURE: gone[2] += 1; continue           # the mapping program itself was not sure
        g = local(wkb)
        for part in getattr(g, 'geoms', [g]):
            if part.geom_type != 'Polygon' or part.area < 12: continue
            if part.area > 40000: continue                                      # the outline of a whole campus, not of a building
            c = part.centroid
            if not (2 < c.x < w_m - 2 and 2 < c.y < h_m - 2): continue
            if at(clear, c.x, c.y): gone[1] += 1; continue
            if at(wet, c.x, c.y): gone[0] += 1; continue                       # under a lake that has filled since
            if at(ndvi, c.x, c.y) > .68: gone[1] += 1; continue                # leaves now grow where it stood
            r = part.minimum_rotated_rectangle; e = np.asarray(r.exterior.coords)[:4]
            a1, a2 = e[1] - e[0], e[2] - e[1]; l1, l2 = np.hypot(*a1), np.hypot(*a2)
            if l1 < 1 or l2 < 1: continue
            x0, y0, x1, y1 = (int(z / perdot * 2) for z in part.bounds); win = np.s_[y0:y1 + 1, x0:x1 + 1]
            hh, pp = BH[win], BP[win]; ok = pp > .3
            tall = float(np.percentile(hh[ok], 70)) if ok.any() else 0
            if height: tall = float(height)
            elif floors: tall = max(tall, floors * 3.2)
            if tall < 2.4: tall = 3.3 if part.area < 90 else 4.2 if part.area < 250 else 6.5 if part.area < 1200 else 9
            fill = part.area / (l1 * l2)
            if part.area > 260 and fill < .78 or part.area > 4000: shapes.append((part.simplify(.8), min(120, tall), name))
            else:
                k = np.sqrt(fill); ang = np.degrees(np.arctan2(a1[1], a1[0])) % 90
                if abs((np.degrees(np.arctan2(a1[1], a1[0])) % 180) - ang) > 45: l1, l2 = l2, l1
                homes.append((c.x, c.y, l1 * k, l2 * k, ang, min(120, tall)))
            mark(part, 1.5)
    homes = np.array(homes, np.float64).reshape(-1, 6)
    # a box the size of a room, alone in a field, is as a rule a stack of straw that the mapping program took for a house
    if len(homes) > 4:
        from scipy.spatial import cKDTree
        away = cKDTree(homes[:, :2]).query(homes[:, :2], k=4)[0]; stack = (homes[:, 2] * homes[:, 3] < 40) & ((away[:, 1] > 30) | (away[:, 3] > 60))
        gone.append(int(stack.sum())); homes = homes[~stack]
    dropped = max(0, len(homes) - MOST_HOMES)
    if dropped: homes = homes[np.argsort(-homes[:, 2] * homes[:, 3])[:MOST_HOMES]]
    q = np.c_[np.round(homes[:, :2] * 2), np.round(homes[:, 2:4] * 2), np.round(homes[:, 4] / 1.5), np.round(homes[:, 5] * 2)].astype(int)
    B = Bits()
    big = homes[:, 2] * homes[:, 3] > np.percentile(homes[:, 2] * homes[:, 3], 60) if len(homes) else np.zeros(0, bool)
    for part in (q[big], q[~big]):          # larger ones first: a small phone draws only those
        o = np.argsort(morton(part[:, 0] >> 1, part[:, 1] >> 1)) if len(part) else []
        B.u(len(part)); px = py = 0
        for x, y, l1, l2, an, tall in part[o] if len(part) else []: B.i(x - px); B.i(y - py); B.u(l1); B.u(l2); B.byte(an); B.byte(tall); px, py = x, y
    S = Bits(); S.u(len(shapes))
    for g, tall, _ in shapes:
        pts = np.round(np.asarray(g.exterior.coords)[:-1] * 2).astype(int); S.byte(tall * 2); S.u(len(pts)); px = py = 0
        for x, y in pts: S.i(x - px); S.i(y - py); px, py = x, y

    # ---------------------------------------------------------------- trees: the tops of real crowns, kept only where leaves still show
    tw = int(min(6000, w_m / 2)); th = int(tw * .75); tm = w_m / tw
    top = cv2.GaussianBlur(chm(crs, b, tw, th, Resampling.max), (0, 0), max(.6, 1.4 / tm))
    k = 2 * int(round(3 / tm)) + 1; peak = (top >= cv2.dilate(top, np.ones((max(3, k), max(3, k))))) & (top > 3)
    ok = cv2.resize(((ndvi > .38) & (taken == 0) & (wet == 0)).astype(np.uint8), (tw, th), interpolation=cv2.INTER_NEAREST) == 1
    ty, tx = np.nonzero(peak & ok); hts = top[ty, tx]; all_trees = len(tx); cell = 0.
    if all_trees > MOST_TREES:
        lo, hi = 3., 80.
        for _ in range(18):
            cell = (lo + hi) / 2; key = (ty * tm // cell).astype(np.int64) * 100003 + (tx * tm // cell).astype(np.int64)
            if len(np.unique(key)) > MOST_TREES: lo = cell
            else: hi = cell
        cell = hi; key = (ty * tm // cell).astype(np.int64) * 100003 + (tx * tm // cell).astype(np.int64)
        o = np.lexsort((-hts, key)); first = np.r_[True, np.diff(key[o]) != 0]; pick = o[first]; tx, ty, hts = tx[pick], ty[pick], hts[pick]
    # where many crowns stand for one symbol, the symbol is as wide as the wood it stands for
    cover = cv2.blur((top > 3).astype(np.float32), (max(3, int(cell / tm) | 1),) * 2)[ty, tx] if cell else np.ones(len(tx))
    rad = np.maximum(hts * .22 + 1.1, .60 * cell * np.sqrt(cover)) if len(tx) else np.zeros(0)
    q = np.c_[np.round(tx * tm * 2), np.round(ty * tm * 2), np.round(hts * 2), np.round(rad * 4)].astype(int)
    order = np.random.default_rng(7).permutation(len(q)); T = Bits(); cutsat = [0, len(q) // 4, len(q) // 2, len(q)]
    for a0, a1 in zip(cutsat, cutsat[1:]):   # a quarter, a quarter, a half: each an even sample of the whole
        part = q[order[a0:a1]]; part = part[np.argsort(morton(part[:, 0] >> 1, part[:, 1] >> 1))] if len(part) else part
        T.u(len(part)); px = py = 0
        for x, y, tall, r in part: T.i(x - px); T.i(y - py); T.byte(tall); T.byte(r); px, py = x, y

    secs = dict(land=land, water=water, trees=bytes(T.b), homes=bytes(B.b), shapes=bytes(S.b), roads=bytes(R.b), areas=bytes(A.b))
    head = dict(v=1, slug=slug, date=day, width=w_m, nx=nx, ny=ny, base=base, sun=[round(az, 1), round(el, 1)], wet=[W // 2, H // 2], at={}, far=round(cell, 1))
    body = bytearray()
    for name, s in secs.items(): head['at'][name] = [len(body), len(s)]; body += s
    hj = json.dumps(head, separators=(',', ':')).encode(); blob = struct.pack('<I', len(hj)) + hj + bytes(body)
    gz = gzip.compress(blob, 9, mtime=0); (OUT / f'{slug}.pack').write_bytes(gz)
    print(f"  picture {kb} KB, pack {len(gz) // 1024} KB:", {k: round(len(gzip.compress(s, 9)) / 1024) for k, s in secs.items()},
          f"| land {grid.min():.0f}..{grid.max():.0f} m {nx}x{ny} | {len(homes)} homes (left out {dropped}), {len(shapes)} shaped, {gone} gone | {len(lines)} roads | {len(areas)} areas | {all_trees} trees, {len(q)} kept, cell {cell:.0f} m | {time.time() - t0:.0f}s", flush=True)
    names = sorted({(n or '')[:40] for _, _, n in shapes if n}); refs = sorted({r for *_, r in lines if r})
    print('  named:', names[:14], '| road numbers:', refs[:8])
