"""
Counts what one moving frame of every place asks of the graphics chip. Nothing is really drawn, so it needs no chip.

    cd web
    npx vite build --outDir dist-check --emptyOutDir
    python scripts/check_3d_load.py --dist dist-check                # all places, ordinary laptop and weak phone
    python scripts/check_3d_load.py --dist dist-check --only 3,613   # these works alone

WHY
On the chip built into an ordinary laptop a moving frame takes as long as its triangles take: 0.04 ms for every thousand
(Intel UHD 630, 23 December 2026). Visakhapatnam once had 501,000 of them, 20 ms where a smooth frame has 16 for everything. A new
place, or more of anything on an old one, brings that back without a single test noticing. So there is a limit, and this
counts against it: a hand turns every place a good way round, and the heaviest frame is the one that counts. Frames that also
draw the shadows anew are left out of that and counted apart: there may only be a few of them in a turn.
Less in movement must never become less to look at. So it also compares what is drawn when the model stands still, on an ordinary
laptop and on a strong chip: that has to be the same to the last triangle.
Needs: pip install playwright (and a Chromium). Exit code 0 when every place keeps inside the limits.
"""

import argparse
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_posters import INIT, ROOT, serve
from playwright.sync_api import sync_playwright

# level, the chip that starts there, the most triangles a moving frame may ask for
KINDS = [
    ("ordinary laptop", "ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)", 250_000),
    # half the land's points and a quarter of the trees, but all houses and works: with less of them such a phone showed bare hills and gates without steel. Not yet measured on a real one.
    ("weak phone", "Mali-G57", 200_000),
]
GOOD = "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)"
STILL = ("visakhapatnam", "polavaram", "nellore-barrage", "veligonda", "mahendratanaya")                            # the places compared at rest
SHADOWS = 0.25                                             # at most this share of a turn's frames may draw the shadows anew
# In the drawing thread: every order is counted by what it draws, and not carried out.
IN_THREAD = r"""{ const P = WebGL2RenderingContext.prototype, o = { fs: P.fenceSync, ss: P.shaderSource, as: P.attachShader, up: P.useProgram }
const text = new Map(), what = new Map(); let now = '', got = {}
P.shaderSource = function (s, t) { text.set(s, t); return o.ss.call(this, s, t) }
P.attachShader = function (p, s) { const t = text.get(s) || ''
  if (/uniform mat4 way/.test(t)) what.set(p, 'film')
  else if (/gl_Position/.test(t)) what.set(p, (/vHighPrecisionZW/.test(t) ? 'shadow of ' : '') + (/farPic/.test(t) ? 'far trees' : /aAt;/.test(t) ? 'trees' : /blades|uGrown/.test(t) ? 'bushes and grass' : /aIn/.test(t) ? 'houses' : /aRoad/.test(t) ? 'roads' : /aWall/.test(t) ? 'large buildings' : /define USE_INSTANCING/.test(t) ? 'parts of the work' : 'land, water and works'))
  return o.as.call(this, p, s) }
P.useProgram = function (p) { now = what.get(p) || '?'; return o.up.call(this, p) }
const add = (n) => { got[now] = (got[now] || 0) + n }
P.drawElements = (m, c) => add(c / 3); P.drawElementsInstanced = (m, c, t, f, n) => add(c / 3 * n); P.drawArrays = (m, f, c) => add(c / 3); P.drawArraysInstanced = (m, f, c, n) => add(c / 3 * n); P.drawRangeElements = (m, a, b, c) => add(c / 3)
P.fenceSync = function (...a) { if (Object.keys(got).length) postMessage({ t: '__asked', got }); got = {}; return o.fs.apply(this, a) } }
"""
IN_PAGE = """(() => { const f = window.__asked = []; window.__up = window.__failed = window.__look = null; const W = window.Worker
window.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener('message', (e) => { const m = e.data
  if (m.t === '__asked') { if (m.got.film) f.push(m.got); else { window.__look = m.got; window.__at = performance.now() } } else if (m.t === 'up') window.__up = 1; else if (m.t === 'failed') window.__failed = m.why }) } } })()"""


def places():
    """One work for every place, as the site itself pairs them."""
    text = (ROOT / "src/lib/space-sites.ts").read_text(encoding="utf-8")
    inside = re.search(r"SPACE_OF[^{]*\{(.*?)\n\}", text, re.S).group(1)
    first = {}
    for work, slug in re.findall(r"(\d+):\s*'([\w-]+)'", inside):
        first.setdefault(slug, int(work))
    return {work: slug for slug, work in first.items()}


def turn(browser, base, work, chip, still=False):
    """The frames of a hand turning a place once round; or, `still`, what one look at the resting model draws."""
    ctx = browser.new_context(viewport={"width": 1536, "height": 864}, device_scale_factor=1)
    assert GOOD in INIT, "make_posters.py names another chip now"
    ctx.add_init_script(INIT.replace(GOOD, chip))
    ctx.add_init_script(IN_PAGE)

    def tap(route):
        got = route.fetch()
        route.fulfill(response=got, body=IN_THREAD + got.text())

    ctx.route("**/engine.worker*", tap)
    page = ctx.new_page()
    try:
        page.goto(f"{base}/projects/{work}", wait_until="load")
        page.wait_for_timeout(300)
        page.locator('button:has-text("Explore in 3D")').first.click()
        page.wait_for_function("window.__up || window.__failed", timeout=90000)
        if page.evaluate("window.__failed"):
            return None, page.evaluate("window.__failed")
        # its last look: bushes and finer pictures join a moment after the first ones
        page.wait_for_function(f"window.__look && performance.now() - window.__at > {2500 if still else 900}", timeout=90000)
        if still:
            return page.evaluate("window.__look"), None
        page.evaluate("window.__asked.length = 0")
        page.mouse.move(500, 470)
        page.mouse.down()
        for k in range(90):
            page.mouse.move(500 + k * 8, 470)
            page.wait_for_timeout(16)
        frames = page.evaluate("window.__asked")
        page.mouse.up()
        return frames, None
    finally:
        ctx.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist", required=True)
    ap.add_argument("--only", help="works by number, with commas between")
    a = ap.parse_args()
    which, bad, t = places(), 0, time.time()
    if a.only:
        which = {int(w): which.get(int(w), "?") for w in a.only.split(",")}
    srv, base = serve((ROOT / a.dist).resolve())
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        for name, chip, most in KINDS:
            print(f"\nOn an {name}: at most {most:,} triangles in a moving frame" if name[0] in "aeiou" else f"\nOn a {name}: at most {most:,} triangles in a moving frame")
            for work, slug in which.items():
                frames, why = turn(b, base, work, chip)
                plain = [f for f in frames or [] if not any(k.startswith("shadow") for k in f)]
                if len(plain) < 10:
                    bad += 1
                    print(f"FAIL {slug} ({work}): {why or f'only {len(frames or [])} moving frames were seen'}")
                    continue
                worst = max(plain, key=lambda f: sum(f.values()))
                total, again = round(sum(worst.values())), 1 - len(plain) / len(frames)
                fine = total <= most and again <= SHADOWS
                bad += not fine
                parts = ", ".join(f"{k} {round(v):,}" for k, v in sorted(worst.items(), key=lambda x: -x[1])[:3])
                print(f"{'PASS' if fine else 'FAIL'} {slug} ({work}): {total:,}, of which {parts}; shadows anew in {again:.0%} of {len(frames)} frames", flush=True)
        print("\nStanding still, an ordinary laptop draws what a strong chip draws")
        for work, slug in list(which.items()) if a.only else [(w, s) for w, s in which.items() if s in STILL]:
            (one, why), (two, why2) = (turn(b, base, work, chip, still=True) for chip in (KINDS[0][1], GOOD))
            # shadows are left out, as every look has the sun elsewhere; so are the specks of wood beyond the place, sown by whichever picture came first
            differ = {k: (round((one or {}).get(k, 0)), round((two or {}).get(k, 0))) for k in {**(one or {}), **(two or {})} if not k.startswith("shadow") and k != "far trees" and (one or {}).get(k) != (two or {}).get(k)}
            same = bool(one) and bool(two) and not differ
            bad += not same
            print(f"{'PASS' if same else 'FAIL'} {slug} ({work}): " + (f"{sum(v for k, v in one.items() if not k.startswith('shadow')):,.0f} triangles" if same else f"{why or why2 or differ}"), flush=True)
        b.close()
    srv.shutdown()
    print(f"\n{'Every place keeps inside the limits.' if not bad else f'{bad} FAILED'} ({time.time() - t:.0f} s)")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
