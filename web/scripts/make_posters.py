"""
Draws the baked pictures ("posters") of the real places.

A poster is the model itself, drawn once from the real scene, for each place and each box shape (n = phone,
w = desktop). The site shows it the instant a model's place appears, while the live model loads, and for a device
that rests the live model. By day a place looks the same whatever the page's colours, so one picture serves light
and dark. See src/three/posters.ts for how the site picks one.

Run after any change to a 3D scene (src/three/scenes, core.ts) and after a place gets a newer satellite picture:

    cd web
    npx vite build --outDir dist-posters --emptyOutDir
    python scripts/make_posters.py --dist dist-posters          # the places whose picture is out of date
    python scripts/make_posters.py --dist dist-posters --all    # every place

Needs: pip install playwright pillow, and a Chromium (playwright install chromium). A computer with a graphics chip
takes a few seconds a picture; one without takes a minute or two.
It writes public/3d/r/<place>-<fingerprint>-n.webp and -w.webp, and lists them in src/three/posters.gen.ts. The name changes
with the picture, so a browser may keep one for a year and never show an old one. The list is saved after every place: a
run that is stopped goes on where it left off.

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

from PIL import Image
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
    shared = "".join(read(f) for f in sorted((three / "scenes").glob("*.ts"))) + "".join(read(three / f) for f in ("scenes/places/index.ts", "scenes/places/shared.gen.ts", "core.ts", "kit.ts", "pack.ts"))
    shared += re.sub(BLOCK.format("[a-z-]+"), "", built, flags=re.M | re.S)
    out = {}
    for m in re.finditer(r"^  '([a-z-]+)': \{ date: .*$", files, re.M):
        block = re.search(BLOCK.format(m.group(1)), built, re.M | re.S)
        if block:
            out[m.group(1)] = hashlib.sha256((shared + m.group(0) + block.group(0)).encode("utf-8")).hexdigest()[:8]
    return out


def drawn() -> dict[str, dict[str, str]]:
    """The pictures there are: day, file and fingerprint of each place."""
    old = GEN.read_text(encoding="utf-8") if GEN.exists() else ""
    return {m.group(1): dict(day=m.group(2), file=m.group(3), of=m.group(4)) for m in re.finditer(r"^  '([a-z-]+)': \{ day: '([\d-]+)', file: '([a-z0-9-]+)', of: '([0-9a-f]+)' \},$", old, re.M)}


def save(have: dict[str, dict[str, str]], out: Path):
    keep = {f"{v['file']}-{k}.webp" for v in have.values() for k in SHAPES}
    for f in out.glob("*.webp"):
        if f.name not in keep:
            f.unlink()
    body = "\n".join(f"  '{s}': {{ day: '{v['day']}', file: '{v['file']}', of: '{v['of']}' }}," for s, v in sorted(have.items()))
    GEN.write_text(
        "// Written by scripts/make_posters.py. Do not edit by hand.\n"
        "// Each place that has a picture: the day of the satellite picture under it, its files (public/3d/r, one for a phone and\n"
        "// one for a computer), and a fingerprint of what it was drawn from; test:posters fails when that has moved on.\n"
        "export const PLACES: Record<string, { day: string; file: string; of: string }> = {\n" + body + "\n}\n", encoding="utf-8")


def places() -> dict[str, tuple[int, str]]:
    """Every place that has a model: its project page, and the day of the satellite picture under it."""
    days = dict(re.findall(r"^  '([a-z-]+)': \{ date: '([\d-]+)'", (ROOT / "src/three/scenes/places/files.ts").read_text(encoding="utf-8"), re.M))
    sites = json.loads((ROOT / "data-inputs/space_sites.json").read_text(encoding="utf-8"))["sites"]
    return {s["slug"]: (s["project"], days[s["slug"]]) for s in sites if s["slug"] in days}


SHAPES = {
    # key: (viewport, device scale factor, mobile): the box on a project's own page is 358 by 320 and about 1,120 by 460
    "n": ({"width": 390, "height": 844}, 2, True),
    "w": ({"width": 1280, "height": 900}, 1.35, False),
}
# Real ground holds far more detail than a drawn one, so a picture steps down in quality until it fits: the limit protects
# a phone on a slow line, and the live model replaces it in seconds.
QUALITIES = (88, 84, 80, 74, 68, 62, 56, 50, 44, 38)
MAX_KB = {"n": 90, "w": 150}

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


def at_rest(page, box, limit=420.0):
    """The model's picture once it has finished sharpening itself: the same picture three looks in a row."""
    same, last, end = 0, b"", time.time() + limit
    while time.time() < end:
        page.wait_for_timeout(2500)
        png = box.screenshot()
        same = same + 1 if png == last else 0
        last = png
        if same >= 2:
            return png
    return last


def capture(browser, base, shape, slug, project) -> bytes:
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
        sys.exit(f"{slug}: the live model never appeared ({errors[-1] if errors else 'no page error'})")
    page.wait_for_timeout(900)
    page.add_style_tag(content=HIDE_ALL_BUT_CANVAS)
    canvas = page.locator(f'[data-place="{slug}"] div.opacity-100 > canvas').first      # the box itself is hidden now, like everything else
    im = Image.open(io.BytesIO(at_rest(page, canvas))).convert("RGB")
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
    return buf.getvalue()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist", default="dist-posters", help="a built site (vite build), served locally")
    ap.add_argument("--only", help="comma separated places, whatever their age")
    ap.add_argument("--all", action="store_true", help="every place, whatever its age")
    a = ap.parse_args()
    dist = (ROOT / a.dist).resolve()
    if not (dist / "index.html").exists():
        sys.exit(f"no built site at {dist}")
    all_places, now = places(), prints()
    out = ROOT / "public/3d/r"
    out.mkdir(parents=True, exist_ok=True)
    have = {s: v for s, v in drawn().items() if s in all_places and all((out / f"{v['file']}-{k}.webp").exists() for k in SHAPES)}
    todo = a.only.split(",") if a.only else [s for s in all_places if a.all or have.get(s, {}).get("of") != now[s]]
    if not todo:
        print("Every picture is up to date.")
        return
    print(f"{len(todo)} of {len(all_places)} places to draw")
    srv, base = serve(dist)
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        for slug in todo:
            project, day = all_places[slug]
            pics = {shape: capture(browser, base, shape, slug, project) for shape in SHAPES}
            name = f"{slug}-{hashlib.sha256(b''.join(pics.values())).hexdigest()[:8]}"
            for shape, b in pics.items():
                (out / f"{name}-{shape}.webp").write_bytes(b)
            have[slug] = dict(day=day, file=name, of=now[slug])
            save(have, out)
        browser.close()
    srv.shutdown()
    print(f"{len(have)} of {len(all_places)} places have pictures in {out.relative_to(ROOT)}")
    if len(have) < len(all_places):
        print("still without: " + ", ".join(s for s in all_places if s not in have))


if __name__ == "__main__":
    main()
