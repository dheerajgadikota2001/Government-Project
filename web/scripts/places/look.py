"""What a reader sees of a place's ground from close by: the picture of it with every edge drawn together, and which kind of land each ten metres is.

A satellite's dot is ten metres. Two things are made of it here:
  the ground picture    twice as many dots each way; an edge that the camera left soft is drawn together along its own line, and the contrast its blur took is given back.
                        A straight line stays where it is. A border in natural land is made ragged, within the ten metres of one dot: how it runs in there nobody has seen
  the kinds of land     dry grass, scrub, crop, ploughed soil, crushed stone, wood ... for each ten metres, from the four bands of the same pass, the tree heights,
                        the slope and ESA's land cover map (WorldCover 2021, CC BY 4.0). The model lays a close look at real land of that kind there (shared/land_sheets.py).
                        Sown land is told apart plot by plot, and each plot has a direction for its rows (plots, tilled)."""
from .maps import *
from .ground import CLEARED, dem_of, scene_of
import re
import cv2
O = C / 'out'
NAMES = ['dry', 'scrub', 'grass', 'heath', 'crop', 'stubble', 'plough', 'bare', 'spoil', 'wood']


def crisp(img, rounds=3, sig=3, eig=3, blend=.4):
    """Each edge drawn together along its own line, never across it."""
    out = img.copy(); K = np.ones((3, 3), np.uint8)
    for _ in range(rounds):
        gray = cv2.cvtColor(out, cv2.COLOR_BGR2GRAY); e = cv2.cornerEigenValsAndVecs(gray, eig * 2 + 1, 3); x, y = e[..., 2], e[..., 3]      # across the edge
        k = int(sig) * 2 + 1; gxx = cv2.Sobel(gray, cv2.CV_32F, 2, 0, ksize=k); gxy = cv2.Sobel(gray, cv2.CV_32F, 1, 1, ksize=k); gyy = cv2.Sobel(gray, cv2.CV_32F, 0, 2, ksize=k)
        m = x * x * gxx + 2 * x * y * gxy + y * y * gyy < 0
        new = cv2.erode(out, K); new[m] = cv2.dilate(out, K)[m]; out = cv2.addWeighted(out, 1 - blend, new, blend, 0)
    return out


def clarity(im, amount=.55):
    """The light and dark of things some metres across, which the camera's blur took away."""
    lab = cv2.cvtColor(im.astype(np.float32) / 255, cv2.COLOR_BGR2Lab); L = lab[..., 0]; s = im.shape[1] / 2048
    a = cv2.GaussianBlur(L, (0, 0), 2.0 * s); b = cv2.GaussianBlur(L, (0, 0), 7.0 * s)
    d = np.clip(L - a, -14, 14) * amount * 1.1 + np.clip(a - b, -12, 12) * amount * 1.3; lab[..., 0] = np.clip(L + d, 0, 100)
    return (np.clip(cv2.cvtColor(lab, cv2.COLOR_Lab2BGR), 0, 1) * 255 + .5).astype(np.uint8)


def straight(im, near, wide):
    """How far each spot lies in something drawn with a line: a road, a bund, a canal, the rim of a field, or in something small and bright like a roof. From nought to one."""
    L = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY).astype(np.float32); g = cv2.GaussianBlur(L, (0, 0), near); x, y = cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)
    a, b, c = (cv2.GaussianBlur(q, (0, 0), wide) for q in (x * x, y * y, x * y)); line = np.sqrt((a - b) ** 2 + 4 * c * c) / (a + b + 4.0)
    roof = cv2.GaussianBlur((L - cv2.GaussianBlur(L, (0, 0), wide) > 42).astype(np.float32), (0, 0), near * 1.5)
    return np.clip(np.maximum((line - .30) / .35, roof * 3), 0, 1)


def drawn(im, metres, turns=16):
    """Faint straight lines: a track through scrub, the rim of a plot, a lane laid out for houses to come. One is hardly lighter than the land beside it, but it runs on for a
    hundred metres, and chance does not. Each spot is asked in sixteen directions: a line answers in one of them far more than in the rest. From nought to one, some ten metres
    to either side of the line included."""
    h, w = im.shape[:2]; s = metres / 5; L = cv2.cvtColor(im, cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32) * .392
    g = cv2.resize(L, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA); g -= cv2.GaussianBlur(g, (0, 0), 8); y, x = np.mgrid[-24:25, -24:25].astype(np.float32); said = []
    for i in range(turns):
        a = np.pi * i / turns; u, v = x * np.cos(a) + y * np.sin(a), y * np.cos(a) - x * np.sin(a); far = np.exp(-u * u / 128)
        lane = (1 - v * v / 1.3225) * np.exp(-v * v / 2.645) * far; lane -= lane.mean(); rim = v * np.exp(-v * v / 5.12) * far
        said += [np.abs(cv2.filter2D(g, cv2.CV_32F, k / np.sqrt((k * k).sum()))) * m for k, m in ((lane, 1), (rim, .8))]
    said = np.stack(said); usual = np.median(said, 0); near = np.sqrt(cv2.GaussianBlur(usual ** 2, (0, 0), 10)); p = np.clip(((said.max(0) - usual) / (near + 1.0) - 2.6) / 2.4, 0, 1)
    p = cv2.GaussianBlur(cv2.dilate(p, np.ones((5, 5), np.uint8)), (0, 0), 1.0); return np.clip(cv2.resize(p, (w, h), interpolation=cv2.INTER_LINEAR), 0, 1)


def ragged(im, metres, free):
    """Borders of natural land are ragged at every size. Drawn together by `crisp` they come out as smooth as a coast on a child's map: here each spot is taken from a few
    metres beside it, up to one dot of the satellite, by a pattern that is alike at all sizes. `free`: where that may be done, and how much."""
    h, w = im.shape[:2]; dx, dy = np.zeros((h, w), np.float32), np.zeros((h, w), np.float32); odd = np.random.default_rng(7)
    for wave, far in ((58, 6.0), (27, 3.6), (13, 2.0), (6.5, 1.1)):
        c = wave / metres / 2
        if c < 1: continue
        for d in (dx, dy):
            n = cv2.GaussianBlur(odd.standard_normal((int(h / c) + 4, int(w / c) + 4)).astype(np.float32), (0, 0), .6)
            n = cv2.resize(n, (int(n.shape[1] * c), int(n.shape[0] * c)), interpolation=cv2.INTER_CUBIC)[int(c):int(c) + h, int(c):int(c) + w]; d += n * (far / metres / n.std())
    X, Y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    return cv2.remap(im, X + dx * free, Y + dy * free, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)


def picture(slug):
    im = cv2.imread(str(O / f'{slug}.webp')); m = SITES[slug]['width_m'] / im.shape[1]; free = 1 - np.maximum(straight(im, 4 / m, 34 / m), drawn(im, m))
    # What differs from one ten metre dot to the next, without a line in it, is mostly chance. Enlarged, it covers dry land with spots like a leopard's. There the picture keeps
    # what several dots together say; what is finer than that comes from the close looks at real land of the same kind.
    k = free[..., None]; im = (im * (1 - k) + cv2.fastNlMeansDenoisingColored(im, None, 5, 5, 5, 17) * k + .5).astype(np.uint8)
    up = cv2.resize(im, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC); free = cv2.resize(free, (up.shape[1], up.shape[0]), interpolation=cv2.INTER_LINEAR)
    return clarity(ragged(cv2.addWeighted(crisp(up), .8, up, .2, 0), m / 2, free))


def worldcover(crs, b, w, h):
    x0, y0, x1, y1 = corners(crs, b); out = np.zeros((h, w), np.uint8); dst = from_bounds(*b, w, h)
    for la in sorted({int(y // 3 * 3) for y in (y0, y1)}):
        for lo in sorted({int(x // 3 * 3) for x in (x0, x1)}):
            with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02d}E{lo:03d}_Map.tif') as s:
                part = np.zeros((h, w), np.uint8); reproject(rasterio.band(s, 1), part, dst_transform=dst, dst_crs=crs, resampling=Resampling.nearest); out = np.where(part > 0, part, out)
    return out


def measured(slug, day):
    """The four bands of the pass the model stands on, the land cover, how much of each ten metres trees cover, and the height of the land. Kept, so it is fetched once."""
    f = O / f'{slug}.look.npz'
    if f.exists() and str(np.load(f)['day']) == day:
        return np.load(f)
    site = SITES[slug]; crs, b, day, items = scene_of(site, day); w, h = round(site['width_m'] / 10), round(site['width_m'] * .075)
    bands = np.stack([v.read(items, k, crs, b, w, h) for k in ('red', 'green', 'blue', 'nir')]).astype(np.float32) / 10000
    tall = chm(crs, b, w * 5, h * 5, Resampling.average); wood = cv2.resize((tall > 3).astype(np.float32), (w, h), interpolation=cv2.INTER_AREA)
    np.savez_compressed(f, a=bands, wc=worldcover(crs, b, w, h), wood=wood, dem=dem_of(crs, b, w, h), day=day)
    return np.load(f)


def kinds(m, stand, field, shore):
    r, g, b, n = m['a']; wc, wood, dem = m['wc'], m['wood'], cv2.GaussianBlur(m['dem'], (0, 0), 2)
    nd = (n - r) / np.maximum(n + r, 1e-3); lum = .3 * r + .55 * g + .15 * b; red = r / np.maximum(g, 1e-3); sl = np.hypot(cv2.Sobel(dem, cv2.CV_32F, 1, 0, scale=1 / 80), cv2.Sobel(dem, cv2.CV_32F, 0, 1, scale=1 / 80))
    wd = cv2.GaussianBlur(wood, (0, 0), 1.0); farm = (wc == 40) & ~field
    k = np.zeros(nd.shape, np.uint8)                                          # dry grass and fallow, unless something says otherwise
    k[(sl > .12) & (nd < .42)] = 1                                            # stony slopes
    k[(nd >= .34) & (nd < .5)] = 3; k[nd >= .5] = 2
    k[farm & (nd >= .45) & (sl < .08)] = 4; k[farm & (nd >= .28) & (nd < .45) & (sl < .08)] = 5
    low = farm & (nd < .28) & (sl < .08); k[low] = np.where(red > 1.28, 6, 5)[low]
    k[(nd < .24) & ~farm & (lum > .10)] = 7; k[(nd < .2) & (red < 1.10) & (lum > .08)] = 8     # ground that machines work on; crushed stone
    k[(wd > .42) & (nd > .42) & stand] = 9
    k[(shore < 110) & (nd < .25)] = 7; k[(shore < 60) & (k > 3) & (k < 7)] = 3                 # a beach is smooth, and nobody ploughs it
    out = k.copy(); best = np.zeros(k.shape, np.float32)                      # one dot alone among others is noise
    for i in range(len(NAMES)):
        s = cv2.GaussianBlur((k == i).astype(np.float32), (0, 0), 1.1) + (k == i) * .12; q = s > best; best[q] = s[q]; out[q] = i
    return out


def stands(head, body, w, h):
    """Where a measured tree of the pack stands near by. The heights of trees are some years old. A grove that was felled since, for a runway, say, is not in the pack, and no
    wood is drawn there either, however green the ground has grown over it."""
    o, n = head['at']['trees']; b = body[o:o + n]; p = 0; bare = np.ones((h, w), np.uint8); m = head['width'] / w

    def number():
        nonlocal p
        v = s = 0
        while True:
            c = b[p]; p += 1; v |= (c & 127) << s; s += 7
            if c < 128: return v
    step = lambda: (lambda z: -(z + 1) // 2 if z & 1 else z // 2)(number())
    for _ in range(3):
        x = y = 0
        for _ in range(number()): x += step(); y += step(); p += 2; bare[min(h - 1, int(y / 2 / m)), min(w - 1, int(x / 2 / m))] = 0
    return cv2.distanceTransform(bare, cv2.DIST_L2, 5) * m < max(45, head['far'] * 2.2)


def airfield(slug, metres, w, h):
    """The land beside a runway. The land cover map is of 2021, and where an airport has grown since it still says field: nobody ploughs there."""
    out = np.zeros((h, w), np.uint8); one = re.search(rf"^  '?{slug}'?: \{{\n(.*?)^  \}},\n", (WEB / 'src/three/scenes/places/structures.ts').read_text(encoding='utf-8'), re.S | re.M)
    for a in re.findall(r"kind: 'runway', a: \[([\d., ]+)\], b: \[([\d., ]+)\]", one[1] if one else ''):
        (x0, y0), (x1, y1) = ([float(v) * w / 1200 for v in q.split(',')] for q in a); cv2.line(out, (round(x0), round(y0)), (round(x1), round(y1)), 1, max(1, round(600 / metres)))
    if slug in CLEARED: cv2.fillPoly(out, [np.round(np.array(CLEARED[slug]) * w / 1200).astype(np.int32)], 1)
    return out > 0


def settled(slug, head, body, w, h):
    """The land among buildings: the houses and mapped outlines of the pack, and the halls, blocks and tanks we traced. The land cover map is of 2021. A colony, a campus or a terminal built since
    lies in it as field, and the model ploughed between the houses. A farmhouse alone in its fields does not count. Round an airport's terminal all is built land for a quarter of a kilometre."""
    S = 2; m = head['width'] / (w * S); built = np.zeros((h * S, w * S), np.float32); far = np.ones((h * S, w * S), np.uint8)

    def reader(name):
        o, n = head['at'][name]; b = body[o:o + n]; p = 0

        def number():
            nonlocal p
            v = s = 0
            while True:
                c = b[p]; p += 1; v |= (c & 127) << s; s += 7
                if c < 128: return v

        def byte():
            nonlocal p
            p += 1; return b[p - 1]
        return number, byte, lambda: (lambda z: -(z + 1) // 2 if z & 1 else z // 2)(number())
    number, byte, step = reader('homes')
    for _ in range(2):
        x = y = 0
        for _ in range(number()):
            x += step(); y += step(); a = number() / 2 * number() / 2; byte(); byte(); built[min(h * S - 1, int(y / 2 / m)), min(w * S - 1, int(x / 2 / m))] += a / (m * m)
    number, byte, step = reader('shapes'); rings = []
    for _ in range(number()):
        byte(); x = y = 0; ring = []
        for _ in range(number()): x += step(); y += step(); ring.append((x / 2 / m, y / 2 / m))
        rings.append(ring)
    one = re.search(rf"^  '?{slug}'?: \{{\n(.*?)^  \}},\n", (WEB / 'src/three/scenes/places/structures.ts').read_text(encoding='utf-8'), re.S | re.M); one = one[1] if one else ''; D = w * S / 1200
    for kind, rest in re.findall(r"kind: '(hall|blocks|tanks)',[^\[]*(\[\s*\[.*?\]\s*,?\s*\])", one, re.S):
        each = [[float(v) for v in q.split(',')] for q in re.findall(r'\[([-\d., ]+)\]', rest)]
        if kind == 'hall': rings.append([(x * D, y * D) for x, y in each]); cv2.fillPoly(far, [np.round(np.array(rings[-1])).astype(np.int32)], 0); continue
        for q in each: built[min(h * S - 1, int(q[1] * D)), min(w * S - 1, int(q[0] * D))] += (q[2] * q[3] if kind == 'blocks' else 3.14 * q[2] ** 2) / (m * m)
    for ring in rings: cv2.fillPoly(built, [np.round(np.array(ring)).astype(np.int32)], 1)
    share = lambda metres: cv2.GaussianBlur(built, (0, 0), metres / m, borderType=cv2.BORDER_REFLECT)
    court = cv2.distanceTransform(far, cv2.DIST_L2, 5) * m < 250 if not far.all() else np.zeros(far.shape, bool)
    return cv2.resize(((share(28) > .06) | (share(60) > .05) | court).astype(np.uint8), (w, h), interpolation=cv2.INTER_NEAREST) > 0


def seaside(head, body, dem):
    """How many metres each ten metres lie from the open sea: from water of the pack that is large and lies no higher than the sea does."""
    (gx, gy), (o, n), (h, w) = head['wet'], head['at']['water'], dem.shape
    wet = np.cumsum(np.cumsum(np.frombuffer(body[o:o + n], np.uint8).reshape(gy, gx).astype(np.uint32), 0), 1) & 255; count, lab = cv2.connectedComponents((wet > 128).astype(np.uint8)); low = cv2.resize(dem, (gx, gy))
    sea = np.isin(lab, [i for i in range(1, count) if (lab == i).sum() > .06 * lab.size and np.median(low[lab == i]) < 2.5])
    return cv2.resize(cv2.distanceTransform((~sea).astype(np.uint8), cv2.DIST_L2, 5) * head['width'] / gx if sea.any() else np.full((gy, gx), 1e4, np.float32), (w, h), interpolation=cv2.INTER_AREA)


def plots(m, k):
    """Which way the rows of each plot run: 0 to 63 for a half turn, from east over south. A plot is a patch of one colour with an edge round it. The plots of a village lie on one grid, and its
    direction is measured, some 400 metres at a time, from all their edges together; the rows run along the longer side of a plot. Rows are finer than the satellite sees: this is how farmers
    here plough, and not what it saw."""
    r, g, b, n = m['a']; h, w = r.shape; nd = (n - r) / np.maximum(n + r, 1e-3)
    im = np.dstack([cv2.bilateralFilter(v.astype(np.float32), 5, .035, 1.4) for v in (nd * .5, r * 1.6, g * 1.6)])
    gx = [cv2.Sobel(im[..., i], cv2.CV_32F, 1, 0) for i in range(3)]; gy = [cv2.Sobel(im[..., i], cv2.CV_32F, 0, 1) for i in range(3)]; edge = np.sqrt(sum(x * x + y * y for x, y in zip(gx, gy)))
    # four directions a quarter turn apart count as one: that is the grid
    z = sum(((x + 1j * y) ** 4) / np.maximum((x * x + y * y) ** 1.5, 1e-9) for x, y in zip(gx, gy)); S = 40; H, W = -(-h // S), -(-w // S)
    block = lambda v: cv2.GaussianBlur(cv2.resize(np.pad(v.astype(np.float32), ((0, H * S - h), (0, W * S - w))), (W, H), interpolation=cv2.INTER_AREA), (0, 0), .8)
    grid = np.angle(block(z.real) + 1j * block(z.imag)) / 4
    e = cv2.GaussianBlur(edge, (0, 0), .9); low = (e <= cv2.erode(e, np.ones((3, 3)))) | (e < np.percentile(e, 12)); marks = cv2.connectedComponents(low.astype(np.uint8))[1].astype(np.int32)
    lab = cv2.watershed(cv2.cvtColor(np.clip(e / np.percentile(e, 99) * 255, 0, 255).astype(np.uint8), cv2.COLOR_GRAY2BGR), marks)
    while (lab <= 0).any(): lab = np.where(lab > 0, lab, np.maximum(cv2.dilate(lab.astype(np.float32), np.ones((3, 3))), 0).astype(np.int32))
    yy, xx = np.mgrid[0:h, 0:w]; f = lab.ravel(); size = np.maximum(np.bincount(f), 1); mean = lambda v: np.bincount(f, v.ravel().astype(np.float64)) / size
    cx, cy = mean(xx), mean(yy); vx, vy, vxy = mean(xx * xx) - cx * cx + .08, mean(yy * yy) - cy * cy + .08, mean(xx * yy) - cx * cy; d = np.hypot(vx - vy, 2 * vxy); long = .5 * np.arctan2(2 * vxy, vx - vy); lean = d / (vx + vy)
    a = grid[np.minimum(H - 1, (cy / S).astype(int)), np.minimum(W - 1, (cx / S).astype(int))]; across = np.abs(np.sin(long - a)) > np.abs(np.cos(long - a))
    dice = np.modf(np.sin(np.arange(len(size)) * 12.9898) * 43758.5453)[0] % 1; across = np.where(size < 12, False, np.where(lean > .22, across, dice < .4))
    return (np.round((a + across * np.pi / 2) / np.pi * 64).astype(int) % 64)[lab], lab


def tilled(m, k, never):
    """The kinds of land plot by plot. A field is not ploughed here and stubble there: each plot takes what most of it is, and a plot that is mostly sown is sown to its edges. A sown dot is
    written as 12 + 64 for each further kind + the direction of its rows; every other kind keeps its own number."""
    turn, lab = plots(m, k); f = lab.ravel(); size = np.maximum(np.bincount(f), 1); sown = [np.bincount(f, (k == i).ravel()) for i in (4, 5, 6)]; most = np.argmax(sown, 0) + 4; share = sum(sown) / size; small = size < 400
    k = k.copy(); is_sown = (k >= 4) & (k <= 6); plain = (k == 0) | (k == 3); k[is_sown] = most[lab][is_sown]; more = plain & ~never & (share > .6)[lab] & small[lab]; k[more] = most[lab][more]; k[is_sown & (share < .25)[lab]] = 0
    return np.where((k >= 4) & (k <= 6), 12 + (k.astype(int) - 4) * 64 + turn, k).astype(np.uint8)


def land(slug):
    """Which kind of land lies where, beside the place's pack: <slug>.kinds.png."""
    import gzip, struct
    g = gzip.decompress((O / f'{slug}.pack').read_bytes()); n = struct.unpack('<I', g[:4])[0]; head, body = json.loads(g[4:4 + n]), g[4 + n:]; m = measured(slug, head['date']); h, w = m['wood'].shape
    never, shore = airfield(slug, head['width'] / w, w, h) | settled(slug, head, body, w, h), seaside(head, body, m['dem']); k = tilled(m, kinds(m, stands(head, body, w, h), never, shore), never | (shore < 60))
    (O / f'{slug}.kinds.png').write_bytes(cv2.imencode('.png', k)[1].tobytes())
    share = {NAMES[i]: round(float(c / k.size), 2) for i, c in zip(*np.unique(np.where(k > 11, 4 + (k.astype(int) - 12) // 64, k), return_counts=True))}; print(slug, head['date'], share, flush=True)


def make(slug):
    """Writes both beside the place's pack: <slug>.near.webp and <slug>.kinds.png."""
    land(slug)
    (O / f'{slug}.near.webp').write_bytes(cv2.imencode('.webp', picture(slug), [cv2.IMWRITE_WEBP_QUALITY, 72])[1].tobytes())
