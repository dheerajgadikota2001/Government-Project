"""Joins each place's pack with its far land, copies all into the site under names that change with their contents, and lists
them in src/three/scenes/places/files.ts. Places that were not made again keep the files they have."""
import gzip, hashlib, json, re, struct
from .maps import WEB, C
import cv2, numpy as np

O = C / 'out'; D = WEB / 'public/3d/p'; LIST = WEB / 'src/three/scenes/places/files.ts'
FAR, FARS, WN = 2048, 960, 384


def webp(im, q, most=None):
    """A picture packed at quality `q`, or a little lower where it would weigh more than `most` KB."""
    b = cv2.imencode('.webp', im, [cv2.IMWRITE_WEBP_QUALITY, q])[1].tobytes()
    return webp(im, q - 3, most) if most and len(b) > most * 1024 and q > 25 else b



def tight(f):
    """The same numbers in the fewest bytes, none of them changed: a webp without loss takes a quarter less than a png."""
    from PIL import Image
    import io
    b = io.BytesIO(); a = Image.open(f).convert('RGB'); a.save(b, 'WEBP', lossless=True, quality=100, method=6)
    if (np.asarray(Image.open(io.BytesIO(b.getvalue())).convert('RGB')) != np.asarray(a)).any(): raise SystemExit(f'{f}: the map of kinds did not survive')
    return b.getvalue()


def steps(q):                      # each number as the step from what its three neighbours foretell
    p = np.pad(q, ((1, 0), (1, 0))); return q - (p[1:, :-1] + p[:-1, 1:] - p[:-1, :-1])


def joined(slug):
    blob = gzip.decompress((O / f'{slug}.pack').read_bytes()); n = struct.unpack('<I', blob[:4])[0]; head = json.loads(blob[4:4 + n]); body = bytearray(blob[4 + n:])
    f = O / f'{slug}.far.npz'
    if f.exists():
        z = np.load(f); h = np.round(z['h'] * 2).astype(np.int32); s = steps(h); s = np.where(s >= 0, s * 2, -s * 2 - 1).astype('<u2')
        wet = cv2.resize(z['wet'].astype(np.float32) / 15, (WN, WN), interpolation=cv2.INTER_AREA)
        up = (cv2.GaussianBlur(wet, (0, 0), .7) > .5).astype(np.uint8); d = cv2.distanceTransform(up, cv2.DIST_L2, 5) - cv2.distanceTransform(1 - up, cv2.DIST_L2, 5); sd = np.clip(128 + d * 26, 0, 255).astype(np.int32)
        secs = {'farland': (s & 255).astype(np.uint8).tobytes() + (s >> 8).astype(np.uint8).tobytes(), 'farwet': (steps(sd) & 255).astype(np.uint8).tobytes()}
        head['round'] = dict(half=round(float(z['R'])), A=round(float(z['A']), 3), k=float(z['k']), n=int(h.shape[0]), wn=WN)
        for k, b in secs.items(): head['at'][k] = [len(body), len(b)]; body += b
    hj = json.dumps(head, separators=(',', ':')).encode()
    return head, gzip.compress(struct.pack('<I', len(hj)) + hj + bytes(body), 9, mtime=0)


def files(slug):
    """One place's files: the pack, the kinds of its land, and the ground and the far picture. The ground comes in three sizes: for a computer, for a phone
    in the full screen, and for a first look; so does the land beyond."""
    head, data = joined(slug); im = cv2.imread(str(O / f'{slug}.near.webp')); less = lambda w, h, q, most=None: webp(cv2.resize(im, (w, h), interpolation=cv2.INTER_AREA), q, most)
    out = {'pack': (data, 'pack', ''), 'kinds': (tight(O / f'{slug}.kinds.png'), 'webp', '-k'), 'photo': ((O / f'{slug}.near.webp').read_bytes(), 'webp', ''), 'mid': (less(2048, 1536, 74), 'webp', '-m'), 'small': (less(1152, 864, 72, 170), 'webp', '-s')}
    if 'round' in head:
        far = cv2.imread(str(O / f'{slug}.far.webp'))
        # its middle lies under the place itself and is never seen: there it is made smooth, which costs next to nothing to send
        A, k = head['round']['A'], head['round']['k']; at = A * np.sinh(k * ((np.arange(far.shape[0]) + .5) / far.shape[0] * 2 - 1)); X, Y = np.meshgrid(np.abs(at), np.abs(at))
        under = ((X < head['width'] * .5 - 150) & (Y < head['width'] * .375 - 150)).astype(np.float32); under = cv2.GaussianBlur(cv2.erode(under, np.ones((9, 9))), (0, 0), 2)[..., None]; far = (far * (1 - under) + cv2.GaussianBlur(far, (0, 0), 24) * under + .5).astype(np.uint8)
        out['farFine'] = (webp(far, 84, 900), 'webp', '-g'); out['far'] = (webp(cv2.resize(far, (FAR, FAR), interpolation=cv2.INTER_AREA), 40, 320), 'webp', '-f'); out['farSmall'] = (webp(cv2.resize(far, (FARS, FARS), interpolation=cv2.INTER_AREA), 42), 'webp', '-fs')
    return head['date'], out


def publish(slugs):
    D.mkdir(parents=True, exist_ok=True)
    rows = dict(re.findall(r"^  '([a-z-]+)': (\{.*\}),$", LIST.read_text(encoding='utf-8'), re.M)) if LIST.exists() else {}
    for slug in slugs:
        day, made = files(slug); names = {}
        for k, (b, ext, tag) in made.items():
            names[k] = f"{slug}{tag}-{hashlib.sha256(b).hexdigest()[:8]}.{ext}"; (D / names[k]).write_bytes(b)
        rows[slug] = f"{{ date: '{day}', " + ', '.join(f"{k}: '{n}'" for k, n in names.items()) + ' }'
        print(slug, day, {k: f'{len(b) // 1024} KB' for k, (b, *_) in made.items()})
    keep = {n for r in rows.values() for n in re.findall(r"'([a-z-]+-[0-9a-f]{8}\.\w+)'", r)}
    for f in D.iterdir():
        if f.name not in keep: f.unlink()
    LIST.write_text("// Made by scripts/make_places.py. Do not edit by hand.\n// The files of each real place (public/3d/p) and the day of the satellite picture under it. A file's name changes with\n// what is in it, so a browser may keep it for a year and still never show an old one.\nexport type PlaceFiles = { date: string; pack: string; kinds: string; photo: string; mid: string; small: string; farFine?: string; far?: string; farSmall?: string }\nexport const FILES: Record<string, PlaceFiles> = {\n" + '\n'.join(f"  '{s}': {r}," for s, r in sorted(rows.items())) + '\n}\n', encoding='utf-8')
