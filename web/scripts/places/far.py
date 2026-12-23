"""The land round a place, out to the horizon. Writes <slug>.far.webp and <slug>.far.npz to web/.cache/places/out. The picture and the heights are stored on a stretched grid: fine beside
the place, coarser with distance, so one small square holds 70 to 90 km. x = A sinh(k u), u from -1 to 1, and the same for y.
The day is the place's own day; where cloud stood that day over the far land, the clearest other days of the season fill in,
matched to it in brightness.

LIGHT ON THE HILLS. The light and shade the sun of that day left on the slopes is taken off, because the model has its own sun.
The model's land is drawn in a few thousand points out here, far too few to hold a gully, so the model's sun alone makes
every hill a smooth lump. What the points cannot hold is painted into the picture: the same sun on the survey's own slopes,
over the same sun on the model's. A hill then shows every ridge the survey has, and it costs the reader nothing."""
import collections, datetime as dt, gzip, json, re, struct, time, warnings
from .ground import v, SITES, OUT, SEA, paint, hill_light      # first: it points the map reader at this machine's certificates
from .maps import WEB
import cv2, numpy as np, httpx, rasterio
from rasterio.warp import reproject, transform, Resampling
from rasterio.transform import from_bounds

KK, N, GN = 3.4, 2048, 193
SUN_UP, SHADE = 41, .3                 # the model's sun above the horizon (place.ts), and how light its shade is beside full sun


def model_sun(slug):
    """Where the model's sun stands, degrees clockwise from north: place.ts puts it to the left of the place's own view."""
    t = (WEB / 'src/three/scenes/places/structures.ts').read_text(encoding='utf-8'); m = re.search(rf"^  (?:'{slug}'|{slug}): \{{.*?view: \{{ az: (-?[\d.]+)", t, re.M | re.S)
    if not m: raise SystemExit(f'{slug}: no view in structures.ts, so its sun is not known')
    return 180 - np.degrees(float(m.group(1)) - 1.85)


def light(a, b, sun):
    """The light on a slope that rises `a` metres in a metre eastwards and `b` southwards: the log of how bright it is beside level ground."""
    x, y, z = sun; return np.log((np.clip((-a * x - b * y + z) / np.sqrt(a * a + b * b + 1), 0, 1) + SHADE) / (z + SHADE)).astype(np.float32)


def many(items, asset, crs, b, w, h, how=Resampling.average, over=1, first=()):
    """One colour of one day over a window, joined from the satellite's tiles. Each tile was cleaned of haze on its own, so two
    neighbours seldom agree: every tile after the first is matched to what is already there, in the strip both have seen, and
    melts into it. `first` names the tile the place itself stands on: all others follow it."""
    out = np.zeros((h, w), np.float32); dst = from_bounds(*b, w, h)
    for it in sorted(items, key=lambda i: (i['id'] in first, float(str(i['properties'].get('s2:processing_baseline', '05.00'))[:5])), reverse=True):
        part = np.zeros((h, w), np.float32)
        try:
            with rasterio.open(it['assets'][asset]['href'], **({} if over is None else {'overview_level': over})) as s: reproject(rasterio.band(s, 1), part, dst_transform=dst, dst_crs=crs, resampling=how, src_nodata=0, dst_nodata=0)
        except rasterio.errors.RasterioIOError as e: print('   skipped a tile:', str(e)[:80]); continue
        if asset == 'scl': out = np.where(out > 0, out, part); continue
        if (part > 0).any() and not it['properties'].get('earthsearch:boa_offset_applied') and float(str(it['properties'].get('s2:processing_baseline', '05.00'))[:5]) >= 4 and np.percentile(part[part > 0], 1) >= 1000: part = np.where(part > 0, np.maximum(part - 1000, 1), 0)
        both = (out > 0) & (part > 0)
        if both.sum() > 4000 and (part > 0).sum() > both.sum():
            q = np.linspace(4, 96, 24); x, y = np.percentile(part[both], q), np.percentile(out[both], q); k = float(np.clip(np.polyfit(x, y, 1)[0], .6, 1.6)); part = np.where(part > 0, np.maximum(part * k + np.median(y - k * x), 1), 0)
            near = np.clip(cv2.distanceTransform((out > 0).astype(np.uint8), cv2.DIST_L2, 5) / max(8, w * .035), 0, 1); out = np.where(both, out * near + part * (1 - near), out)
        out = np.where(out > 0, out, part)
    return out


def heights(crs, b, w, h, over):
    lon, lat = transform(crs, 'EPSG:4326', [b[0], b[2], b[2], b[0]], [b[1], b[1], b[3], b[3]]); out = np.full((h, w), np.nan, np.float32); dst = from_bounds(*b, w, h)
    for y in range(int(np.floor(min(lat))), int(np.floor(max(lat))) + 1):
        for x in range(int(np.floor(min(lon))), int(np.floor(max(lon))) + 1):
            n = f'N{y:02d}_00_E{x:03d}_00'; part = np.full((h, w), np.nan, np.float32)
            try:
                with rasterio.open(f'/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_{n}_DEM/Copernicus_DSM_COG_10_{n}_DEM.tif', **({} if over is None else {'overview_level': over})) as s: reproject(rasterio.band(s, 1), part, dst_transform=dst, dst_crs=crs, resampling=Resampling.bilinear, dst_nodata=np.nan)
            except rasterio.errors.RasterioIOError: continue            # open sea has no tile
            out = np.where(np.isnan(out), part, out)
    return np.nan_to_num(out, nan=0.0)


def find(b, crs, a, z):
    lon, lat = transform(crs, 'EPSG:4326', [b[0], b[2], b[2], b[0]], [b[1], b[1], b[3], b[3]])
    body = {'collections': [v.COLLECTION], 'bbox': [min(lon), min(lat), max(lon), max(lat)], 'limit': 200, 'datetime': f'{a}T00:00:00Z/{z}T23:59:59Z', 'query': {'eo:cloud_cover': {'lt': 70}}}
    r = httpx.post(v.STAC, json=body, timeout=90); r.raise_for_status(); d = collections.defaultdict(list)
    for f in r.json()['features']: d[f['properties']['datetime'][:10]].append(f)
    return d


def make(slug):
    t0 = time.time(); site = SITES[slug]; wm = site['width_m']
    blob = gzip.decompress((OUT / f'{slug}.pack').read_bytes()); day = json.loads(blob[4:4 + struct.unpack('<I', blob[:4])[0]])['date']      # the place's own day
    crs, b = v.frame(site); cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
    R = max(36000., wm * 3.3); A = R / np.sinh(KK); near = min(R, max(9000., wm * 1.5))
    wide = (cx - R, cy - R, cx + R, cy + R); close = (cx - near, cy - near, cx + near, cy + near); n1, n2 = 1800, int(near * 2 / 10)
    end = dt.date.today(); d0 = dt.date.fromisoformat(day); days = find(wide, crs, min(d0, end - dt.timedelta(days=150)), end); own = v.find(site, d0, d0).get(day, [])
    if day not in days: days[day] = own
    mine = {i['id'] for i in own}
    c = 240; seen = {}
    for d, it in days.items():
        # looked at every hundred metres: a small white cloud between two looks would lie on the model's land
        t = many(it, 'scl', crs, wide, 3 * c, 3 * c, Resampling.nearest, 1); seen[d] = ~np.isin(t, (0, 1, 3, 8, 9, 10))
    # The satellite's own map of clouds misses many small ones. So the clearest days near the place's own day are set against
    # each other: a spot that is bright and white, and is neither on the other days, is a cloud. Bright alone is not enough:
    # a harvested field and a dry river bed are brighter than they were a month before.
    few = [day] + sorted((d for d in seen if d != day), key=lambda d: (~seen[d]).mean() + .003 * abs((dt.date.fromisoformat(d) - d0).days))[:8]
    look = {k: np.stack([np.where(seen[d], many(days[d], k, crs, wide, 3 * c, 3 * c, Resampling.average, 2, mine) / 10000, np.nan) for d in few]) for k in ('blue', 'red')}
    with np.errstate(all='ignore'), warnings.catch_warnings():
        warnings.simplefilter('ignore'); usual = np.nanpercentile(look['blue'], 35, axis=0)
        for d, x, y in zip(few, look['blue'], look['red']): seen[d] = seen[d] & ~((x > .15) & (x > usual + .07) & (y < x * 1.35))
    ix = (np.arange(3 * c) + .5) / (3 * c) * 2 * R - R; seen[day] |= (np.abs(ix)[None, :] < wm * .5) & (np.abs(ix)[:, None] < wm * .375)      # the place itself was clear: that is why it stands on this day
    seen = {d: ~cv2.dilate((~seen[d]).reshape(c, 3, c, 3).any((1, 3)).astype(np.uint8), np.ones((3, 3))).astype(bool) for d in few}
    order = [day]; left = ~seen[day]
    while left.mean() > .002 and len(order) < 7:
        gain = {d: g for d in seen if d not in order and (g := (seen[d] & left).mean()) >= .0015}
        if not gain: break
        best = max(gain, key=lambda d: gain[d] - .0006 * abs((dt.date.fromisoformat(d) - d0).days))
        order.append(best); left &= ~seen[best]
    layers = {}
    for tag, bb, n, over in (('wide', wide, n1, 0), ('close', close, n2, None)):
        got = None; have = None
        for d in order:
            r = np.stack([many(days[d], k, crs, bb, n, n, Resampling.average, over, mine) for k in ('red', 'green', 'blue', 'nir')]) / 10000
            m = cv2.warpAffine(seen[d].astype(np.float32), np.float32([[1, 0, 0], [0, 1, 0]]), (c, c))
            if tag == 'close': i0 = (R - near) / (2 * R) * c; m = cv2.warpAffine(m, np.float32([[n / (c * near / R), 0, -i0 * n / (c * near / R)], [0, n / (c * near / R), -i0 * n / (c * near / R)]]), (n, n))
            else: m = cv2.resize(m, (n, n))
            ok = (m > .5) & (r[0] > 0)
            if got is None: got, have = r, ok.astype(np.float32); base = r; continue
            both = ok & (have > .5)
            if both.sum() > 4000: r = r * np.array([np.clip(np.median(got[k][both]) / max(1e-4, np.median(r[k][both])), .6, 1.6) for k in range(4)], np.float32)[:, None, None]
            w = cv2.GaussianBlur((have > .5).astype(np.float32), (0, 0), 6); w = np.where(have > .5, np.clip((w - .5) * 2, 0, 1), 0); w = np.where(ok, w, 1)
            fill = (have <= .5) & ok; got = np.where((have > .5)[None], got * w + r * (1 - w), np.where(fill[None], r, got)); have = np.maximum(have, ok)
        hole = (have < .5).astype(np.uint8)
        if hole.any():
            for k in range(4): small = cv2.resize(got[k], (n // 4, n // 4), interpolation=cv2.INTER_AREA); hs = cv2.resize(hole, (n // 4, n // 4), interpolation=cv2.INTER_NEAREST); q = cv2.GaussianBlur(small * (1 - hs), (0, 0), 14) / np.maximum(cv2.GaussianBlur((1 - hs).astype(np.float32), (0, 0), 14), 1e-3); got[k] = np.where(hole == 1, cv2.resize(q, (n, n)), got[k])
        layers[tag] = got.astype(np.float32); print(f'   {tag}: {len(order)} days {order}, still empty {hole.mean():.4f}, {time.time() - t0:.0f}s', flush=True)
    dw, dc = heights(crs, wide, 1200, 1200, 0), heights(crs, close, 1200, 1200, None)
    # onto the stretched grid
    def axis(n): u = (np.arange(n) + .5) / n * 2 - 1 if n == N or n == N // 2 else np.linspace(-1, 1, n); return A * np.sinh(KK * u)
    def onto(imgs, half, n, ax):
        X, Y = np.meshgrid(ax, ax); return [cv2.remap(i, ((X + half) / (2 * half) * i.shape[1] - .5).astype(np.float32), ((Y + half) / (2 * half) * i.shape[0] - .5).astype(np.float32), cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE) for i in imgs]
    ax = axis(N); X, Y = np.meshgrid(np.abs(ax), np.abs(ax)); mix = np.clip((near * .97 - np.maximum(X, Y)) / (near * .12), 0, 1).astype(np.float32)
    # each far dot stands for a wider piece of land: blur by that width first, or it sparkles
    lw = [cv2.GaussianBlur(i, (0, 0), 1.0) for i in layers['wide']]
    raw = np.stack([a * mix + w * (1 - mix) for a, w in zip(onto(list(layers['close']), near, N, ax), onto(lw, R, N, ax))]); raw = np.maximum(raw, 1e-4)
    # far out at sea there is nothing to see but the seams between days and between tiles: it becomes one even sea, and only
    # the water near a shore keeps its mud and its shallows
    open_sea = (raw[1] - raw[3]) / np.maximum(raw[1] + raw[3], 1e-3) > .02; open_sea &= raw[3] < .16
    if slug in SEA:                                          # no island lies off this coast: a patch cut off out there is a cloud or its shadow
        n_, tag_, st_, _ = cv2.connectedComponentsWithStats((~open_sea).astype(np.uint8), connectivity=8); small = np.zeros(n_, bool); small[1:] = st_[1:, cv2.CC_STAT_AREA] < .02 * N * N
        inland = cv2.erode((~open_sea & ~small[tag_]).astype(np.uint8), np.ones((3, 3))); far_out = cv2.distanceTransform(1 - inland, cv2.DIST_L2, 5) > 40; open_sea |= small[tag_] & far_out
    if open_sea.mean() > .02:
        off = np.clip((cv2.distanceTransform(open_sea.astype(np.uint8), cv2.DIST_L2, 5) - 18) / 60, 0, 1); m = open_sea.astype(np.float32); soft = lambda x: cv2.resize(cv2.GaussianBlur(cv2.resize(x, (256, 256), interpolation=cv2.INTER_AREA), (0, 0), 9), (N, N), interpolation=cv2.INTER_CUBIC)
        raw = np.stack([x * (1 - off) + soft(np.minimum(x, np.percentile(x[open_sea], 80)) * m) / np.maximum(soft(m), 1e-3) * off for x in raw]).astype(np.float32); raw = np.maximum(raw, 1e-4)
    # the light left on the slopes, measured on the even grid and taken off
    it = own[0]['properties']; az, el = float(it['view:sun_azimuth']), float(it['view:sun_elevation']); sx, sy, sz = np.sin(np.radians(az)) * np.cos(np.radians(el)), -np.cos(np.radians(az)) * np.cos(np.radians(el)), np.sin(np.radians(el))
    def face_of(h, m): g = cv2.GaussianBlur(h, (0, 0), 1.2); a, bb = cv2.Sobel(g, cv2.CV_32F, 1, 0, scale=1 / (8 * m)), cv2.Sobel(g, cv2.CV_32F, 0, 1, scale=1 / (8 * m)); return np.log((np.clip((-a * sx - bb * sy + sz) / np.sqrt(a * a + bb * bb + 1), 0, 1) + .3) / (sz + .3)), np.hypot(a, bb)
    fw, stw = face_of(dw, 2 * R / 1200); wl = layers['wide']; ndwi = (wl[1] - wl[3]) / np.maximum(wl[1] + wl[3], 1e-3); wetw = ((ndwi > .02) & (wl[3] < .16)).astype(np.float32)
    left = hill_light(wl, cv2.resize(fw, (n1, n1)), cv2.resize(stw, (n1, n1)), wetw); fc, _ = face_of(dc, 2 * near / 1200)
    face = onto([fc.astype(np.float32)], near, N, ax)[0] * mix + onto([fw.astype(np.float32)], R, N, ax)[0] * (1 - mix)
    ndwi = (raw[1] - raw[3]) / np.maximum(raw[1] + raw[3], 1e-3); wet = cv2.GaussianBlur(((ndwi > .02) & (raw[3] < .16)).astype(np.float32), (0, 0), .8)
    gx = A * np.sinh(KK * np.linspace(-1, 1, GN)); g = onto([dc], near, GN, gx)[0]; Xg, Yg = np.meshgrid(np.abs(gx), np.abs(gx)); mg = np.clip((near * .97 - np.maximum(Xg, Yg)) / (near * .12), 0, 1)
    blur = cv2.GaussianBlur(dw, (0, 0), 2.2); g = g * mg + onto([blur], R, GN, gx)[0] * (1 - mg)
    # the slopes of the survey against the slopes of the model, whose rings of points stand some fifteen of these dots apart
    turn, up = np.radians(model_sun(slug)), np.radians(SUN_UP); sun = np.sin(turn) * np.cos(up), -np.cos(turn) * np.cos(up), np.sin(up); step = np.gradient(ax)
    at = ((np.arange(N) + .5) / N * (GN - 1)).astype(np.float32); own_land = cv2.GaussianBlur(cv2.remap(g.astype(np.float32), *np.meshgrid(at, at), cv2.INTER_LINEAR), (0, 0), 8)
    # slopes are read on the survey's own even grid and only then laid on the stretched one: read there, an enlarged survey shows its dots as a comb
    def slopes(h, m, soft): h = cv2.GaussianBlur(h, (0, 0), soft); return [cv2.Sobel(h, cv2.CV_32F, *d, scale=1 / (8 * m)) for d in ((1, 0), (0, 1))]
    a, bb = (p * mix + q * (1 - mix) for p, q in zip(onto(slopes(dc, 2 * near / 1200, 1.4), near, N, ax), onto(slopes(dw, 2 * R / 1200, .9), R, N, ax)))
    ridges = np.clip(light(a, bb, sun) - light(np.gradient(own_land, axis=1) / step[None, :], np.gradient(own_land, axis=0) / step[:, None], sun), -.75, .5) * (1 - wet)
    relight = [np.exp(np.clip(-k * face, -.5, .5) * (1 - wet) + ridges) for k in left]
    # the same haze is taken off as from the place itself, measured on the place itself
    nw, nh = int(round(wm / 10)), int(round(wm * .075)); here = [many(own, k, crs, b, nw // 2, nh // 2, Resampling.average, 0) / 10000 for k in ('red', 'green', 'blue')]; veil = [np.percentile(x[x > 0], .5) for x in here]
    # a far wood can be darker than the darkest spot of the place the haze was measured on: its range is drawn in, so it stays a
    # dark wood with all its folds and does not sink into black
    def not_black(x, dry): lo = min(float(np.percentile(x[dry], .3)), .011); return np.where(x < .05, .011 + (np.maximum(x, lo) - lo) * (.039 / (.05 - lo)), x)
    dry = wet < .1; lit = [not_black(x * rl - vv + .012, dry) + vv - .012 for x, rl, vv in zip(raw[:3], relight, veil)]
    img = paint(lit, veil, [np.float32(1)] * 3, np.float32(1)); img = cv2.addWeighted(img, 1.35, cv2.GaussianBlur(img, (0, 0), 1.3), -.35, 0)
    cv2.imwrite(str(OUT / f'{slug}.far.webp'), img[:, :, ::-1], [cv2.IMWRITE_WEBP_QUALITY, 96])                # kept fine here: publish.py makes the reader's files from it
    np.savez_compressed(OUT / f'{slug}.far.npz', h=g.astype(np.float32), wet=(np.clip(cv2.resize(wet, (512, 512), interpolation=cv2.INTER_AREA), 0, 1) * 15 + .5).astype(np.uint8), R=R, A=A, k=KK, days=np.array(order))
    print(f"{slug}: far land {2 * R / 1000:.0f} km, picture {(OUT / f'{slug}.far.webp').stat().st_size // 1024} KB, land {g.min():.0f}..{g.max():.0f} m, light left {np.round(left, 2)}, {time.time() - t0:.0f}s", flush=True)
