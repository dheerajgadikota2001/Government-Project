"""
Draws the baked pictures ("posters") of the real places.

A poster is the model itself, drawn once from the real scene, for each place and each box shape (n = phone,
w = desktop). It is what the site shows: the live model opens over it only when a reader asks (components/PlaceModel.tsx
says why). By day a place looks the same whatever the page's colours, so one picture serves light and dark. See
src/three/posters.ts for how the site picks one.

Run after any change to a 3D scene (src/three/scenes, core.ts) and after a place gets a newer satellite picture:

    cd web
    npx vite build --mode posters --outDir dist-posters --emptyOutDir       # the one build in which the models run in the page
    python scripts/make_posters.py --dist dist-posters          # the places whose picture is out of date
    python scripts/make_posters.py --dist dist-posters --all    # every place
    python scripts/make_posters.py --dist dist-posters --confirm   # after a change that should not show (a name, a comment, speed)

`--confirm` draws three very different places again. If they are what their pictures show, it signs all pictures as drawn from
the code of today, without drawing the rest. If they are not, it changes nothing and says so.

Needs: pip install playwright pillow, and a Chromium (playwright install chromium). A computer with a graphics chip
takes a few seconds a picture; one without takes a minute or two.
It writes public/3d/r/<place>-<fingerprint>-n.webp and -w.webp, and lists them in src/three/posters.gen.ts. The name changes
with the picture, so a browser may keep one for a year and never show an old one. With each picture goes the spot where
every name stands in it. The list is saved after every place: a run that is stopped goes on where it left off.

How it stays honest: the poster is rendered by the same page and the same scene code the reader runs, with the
reader's "less motion" setting on so every picture is the model at rest, and the graphics chip reported as a good one
so the model is drawn at full level.
"""

import argparse
import functools
import hashlib
import http.server
import io
import json
import re
import sys
import threading
import time
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter, ImageStat
from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
GEN = ROOT / "src/three/posters.gen.ts"


BLOCK = r"^  '?{}'?: \{{\n.*?^  \}},\n"      # one place in structures.ts


def prints() -> dict[str, str]:
    """What each place's picture is drawn from, as a fingerprint: the code all places share, and what is said of that one place
    (its satellite picture and map, what was traced on it). A new picture of one place leaves the others as they are."""
    three = ROOT / "src/three"
    read = lambda f: f.read_text(encoding="utf-8").replace("\r", "")
    built, files = read(three / "scenes/places/structures.ts"), read(three / "scenes/places/files.ts")
    shared = "".join(read(f) for f in sorted((three / "scenes").glob("*.ts"))) + "".join(read(three / f) for f in ("scenes/places/index.ts", "scenes/places/shared.gen.ts", "core.ts", "film.ts", "light.ts", "kit.ts", "pack.ts"))
    shared += re.sub(BLOCK.format("[a-z-]+"), "", built, flags=re.M | re.S)
    out = {}
    for m in re.finditer(r"^  '([a-z-]+)': \{ date: .*$", files, re.M):
        block = re.search(BLOCK.format(m.group(1)), built, re.M | re.S)
        if block:
            out[m.group(1)] = hashlib.sha256((shared + m.group(0) + block.group(0)).encode("utf-8")).hexdigest()[:8]
    return out


def drawn() -> dict[str, dict]:
    """The pictures there are: day, file and fingerprint of each place."""
    old = GEN.read_text(encoding="utf-8") if GEN.exists() else ""
    return {m.group(1): dict(day=m.group(2), file=m.group(3), of=m.group(4), pins=json.loads(m.group(5))) for m in re.finditer(r"^  '([a-z-]+)': \{ day: '([\d-]+)', file: '([a-z0-9-]+)', of: '([0-9a-f]+)', pins: (\{\"n\".*\}) \},$", old, re.M)}



def save(have: dict[str, dict], out: Path):
    keep = {f"{v['file']}-{k}.webp" for v in have.values() for k in SHAPES}
    for f in out.glob("*.webp"):
        if f.name not in keep:
            f.unlink()
    body = "\n".join(f"  '{s}': {{ day: '{v['day']}', file: '{v['file']}', of: '{v['of']}', pins: {json.dumps(v['pins'], separators=(',', ':'))} }}," for s, v in sorted(have.items()))
    GEN.write_text(
        "// Written by scripts/make_posters.py. Do not edit by hand.\n"
        "// Each place that has a picture: the day of the satellite picture under it, its files (public/3d/r, one for a phone and\n"
        "// one for a computer), a fingerprint of what it was drawn from (test:posters fails when that has moved on), and where in\n"
        "// each picture the names stand: from -1 to 1, left to right and bottom to top.\n"
        "/** Width over height of the two pictures. */\n"
        f"export const SHAPES = {{ n: {SHAPE['n'][0]} / {SHAPE['n'][1]}, w: {SHAPE['w'][0]} / {SHAPE['w'][1]} }}\n"
        "type Spots = [id: string, x: number, y: number][]\n"
        "export const PLACES: Record<string, { day: string; file: string; of: string; pins: { n: Spots; w: Spots } }> = {\n" + body + "\n}\n", encoding="utf-8")


def places() -> dict[str, tuple[int, str]]:
    """Every place that has a model: its project page, and the day of the satellite picture under it."""
    days = dict(re.findall(r"^  '([a-z-]+)': \{ date: '([\d-]+)'", (ROOT / "src/three/scenes/places/files.ts").read_text(encoding="utf-8"), re.M))
    sites = json.loads((ROOT / "data-inputs/space_sites.json").read_text(encoding="utf-8"))["sites"]
    return {s["slug"]: (s["project"], days[s["slug"]]) for s in sites if s["slug"] in days}


SHAPES = {
    # key: (viewport, device scale factor, mobile)
    "n": ({"width": 390, "height": 844}, 3, True),
    "w": ({"width": 1280, "height": 900}, 2, False),
}
# The box on a project's own page under each of them, which gives the picture its shape. `capture` checks it.
SHAPE = {"n": (356, 320), "w": (1086, 460)}
# The picture is what most readers ever see of a place, so it is as sharp as their screen. It steps down in quality only
# until it fits; the limit protects a phone on a slow line.
QUALITIES = (86, 82, 78, 74, 70, 66, 62, 58, 54, 50, 44, 38)
MAX_KB = {"n": 190, "w": 400}
CHROMIUM = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]

# Make the sandbox look like a machine with a good graphics chip, so the model is drawn at full level.
INIT = """
(() => {
  const fake = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)';
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    const g = C.prototype.getParameter;
    C.prototype.getParameter = function (p) { return p === 0x9246 ? fake : g.call(this, p); };
  }
  Object.defineProperty(navigator, 'deviceMemory', { value: 8, configurable: true });
  // a program that stands in for a chip smears a picture seen at a flat angle; the shaders then do that part themselves (place-looks.ts)
  globalThis.flatByHand = true;
  // the site's own switch for test machines that draw with software WebGL
  try { localStorage.setItem('apfc-qa-3d', '1') } catch (e) {}
})();
"""
# square corners too: the card that shows the picture rounds its own
HIDE_ALL_BUT_CANVAS = "*{visibility:hidden!important;border-radius:0!important;background:transparent!important;box-shadow:none!important;border-color:transparent!important}canvas{visibility:visible!important}"


def serve(dist: Path):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a, **k):
            pass

        def do_GET(self):
            # a page the build has not written out as a file of its own is drawn by the app, as on the real host
            path = self.path.split("?")[0]
            if "." not in path.rsplit("/", 1)[-1] and not (dist / path.strip("/") / "index.html").exists():
                self.path = "/index.html"
            return super().do_GET()

    handler = functools.partial(Quiet, directory=str(dist))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


def at_rest(page, slug, canvas, limit=420.0):
    """The model's picture once the model itself says that it is finished. It used to be taken when three looks in a row were the
    same, and on a busy machine that was sometimes before the light of the sky had been gathered: walls in shade came out dark blue."""
    page.wait_for_selector(f'[data-place="{slug}"] [data-rest]', state="attached", timeout=limit * 1000)
    page.wait_for_timeout(300)
    return canvas.screenshot()


def capture(browser, base, shape, slug, project) -> tuple[bytes, list, Image.Image]:
    """One picture as the file it becomes, where its names stand in it, and the picture itself before it was made small."""
    viewport, dpr, mobile = SHAPES[shape]
    ctx = browser.new_context(viewport=viewport, device_scale_factor=dpr, is_mobile=mobile, has_touch=mobile, color_scheme="light", reduced_motion="reduce")
    ctx.add_init_script(INIT)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(base) or r.request.url[:5] in ("data:", "blob:") else r.abort())
    page.goto(f"{base}/projects/{project}", wait_until="load")
    box = page.locator(f'[data-place="{slug}"] > div').first
    box.scroll_into_view_if_needed()
    try:
        page.wait_for_selector(f'[data-place="{slug}"] div.opacity-100 > canvas', timeout=240000)
    except PlaywrightTimeout:
        sys.exit(f"{slug}: the live model never appeared ({errors[-1] if errors else 'no page error: was the site built with --mode posters?'})")
    page.wait_for_timeout(900)
    here = box.bounding_box()
    if (round(here["width"]), round(here["height"])) != SHAPE[shape]:
        sys.exit(f"{slug} ({shape}): the box on the page is now {here['width']:.0f} by {here['height']:.0f}; SHAPE says {SHAPE[shape]}")
    page.add_style_tag(content=HIDE_ALL_BUT_CANVAS)
    canvas = page.locator(f'[data-place="{slug}"] div.opacity-100 > canvas').first      # the box itself is hidden now, like everything else
    im = Image.open(io.BytesIO(at_rest(page, slug, canvas))).convert("RGB")
    held = page.locator(f'[data-place="{slug}"] [data-points]')
    spots = json.loads(held.first.get_attribute("data-points")) if held.count() else []
    if not spots:
        sys.exit(f"{slug} ({shape}): the model said nothing of where its names stand; was the site built with --mode posters?")
    if len(im.resize((64, 64)).getcolors(4096) or range(4096)) < 200:
        sys.exit(f"{slug} ({shape}): the picture is empty")
    for quality in QUALITIES:
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=quality, method=6)
        kb = len(buf.getvalue()) / 1024
        if kb <= MAX_KB[shape]:
            break
    if kb > MAX_KB[shape]:
        sys.exit(f"{slug} ({shape}): {kb:.0f} KB is over the {MAX_KB[shape]} KB limit")
    print(f"  {shape} {slug:20s} {im.width}x{im.height} {kb:5.1f} KB (quality {quality})", flush=True)
    ctx.close()
    return buf.getvalue(), spots, im


# A dam among hills and water; a city with all its lanes and the sea; roofs and trees close by.
LOOK = ("polavaram", "visakhapatnam", "nellore-barrage")
# How much further than its own file a new picture may be from the old one and still be the same, of 255: on average, and at the worst spot.
# A house that is gone hardly moves the average; it is the worst spot that tells.
SHOWS = (0.25, 8)


def apart(a, b):
    """How far two pictures are from each other, on average and at the worst spot. Both a little out of focus: the grain that a small file leaves is not a change."""
    d = ImageChops.difference(*(im.convert("RGB").filter(ImageFilter.GaussianBlur(3)) for im in (a, b)))
    return sum(ImageStat.Stat(d).mean) / 3, max(most for _, most in d.getextrema())


def confirm(browser, base, all_places, now, have, out):
    stale = [s for s in all_places if have.get(s, {}).get("of") != now[s]]
    if not stale:
        print("Every picture is up to date.")
        return
    bare = [s for s in stale if s not in have]
    if bare:
        sys.exit("no picture yet of " + ", ".join(bare) + ": run without --confirm")
    look = ([s for s in LOOK if s in stale] + [s for s in stale if s not in LOOK])[:3]
    print(f"{len(stale)} pictures to sign; looking at {', '.join(look)}")
    for slug in look:
        for shape in SHAPES:
            small, _, new = capture(browser, base, shape, slug, all_places[slug][0])
            old = Image.open(out / f"{have[slug]['file']}-{shape}.webp")
            own, off = apart(new, Image.open(io.BytesIO(small))), apart(new, old) if new.size == old.size else (255.0, 255)
            print(f"    differs by {off[0]:.2f} of 255 and at the worst spot by {off[1]}; its own file by {own[0]:.2f} and {own[1]}", flush=True)
            if off[0] > own[0] + SHOWS[0] or off[1] > own[1] + SHOWS[1]:
                sys.exit(f"{slug} ({shape}) does not look the same any more. Nothing was signed: draw them with --all")
    for s in stale:
        have[s]["of"] = now[s]
    save(have, out)
    print(f"The same. {len(stale)} pictures signed.")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist", default="dist-posters", help="a built site (vite build), served locally")
    ap.add_argument("--only", help="comma separated places, whatever their age")
    ap.add_argument("--all", action="store_true", help="every place, whatever its age")
    ap.add_argument("--confirm", action="store_true", help="draw three places, and if they look the same sign all pictures as up to date")
    a = ap.parse_args()
    dist = (ROOT / a.dist).resolve()
    if not (dist / "index.html").exists():
        sys.exit(f"no built site at {dist}")
    all_places, now = places(), prints()
    out = ROOT / "public/3d/r"
    out.mkdir(parents=True, exist_ok=True)
    have = {s: v for s, v in drawn().items() if s in all_places and all((out / f"{v['file']}-{k}.webp").exists() for k in SHAPES)}
    if a.confirm:
        srv, base = serve(dist)
        with sync_playwright() as p:
            confirm(p.chromium.launch(args=CHROMIUM), base, all_places, now, have, out)
        srv.shutdown()
        return
    todo = a.only.split(",") if a.only else [s for s in all_places if a.all or have.get(s, {}).get("of") != now[s]]
    if not todo:
        print("Every picture is up to date.")
        return
    print(f"{len(todo)} of {len(all_places)} places to draw")
    srv, base = serve(dist)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=CHROMIUM)
        for slug in todo:
            project, day = all_places[slug]
            got = {shape: capture(browser, base, shape, slug, project) for shape in SHAPES}
            pics = {shape: b for shape, (b, _, _) in got.items()}
            name = f"{slug}-{hashlib.sha256(b''.join(pics.values())).hexdigest()[:8]}"
            for shape, b in pics.items():
                (out / f"{name}-{shape}.webp").write_bytes(b)
            have[slug] = dict(day=day, file=name, of=now[slug], pins={shape: spots for shape, (_, spots, _) in got.items()})
            save(have, out)
        browser.close()
    srv.shutdown()
    print(f"{len(have)} of {len(all_places)} places have pictures in {out.relative_to(ROOT)}")
    if len(have) < len(all_places):
        print("still without: " + ", ".join(s for s in all_places if s not in have))


if __name__ == "__main__":
    main()
