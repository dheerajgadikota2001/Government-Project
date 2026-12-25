"""
Browser check of the real places in 3D, run against a built site (served locally) or any address.

    cd web
    npx vite build --outDir dist-check --emptyOutDir
    python scripts/check_3d_live.py --dist dist-check            # a built site
    python scripts/check_3d_live.py --url https://apfactcheck.dheeco.com

WHAT IT GUARDS, AND WHY
On 23 December 2026 the site froze ordinary Windows laptops: every card started its 3D by itself, and at the moment a
model came to rest it asked the graphics chip for 22 new programs, each of which stops the whole browser for up to two
seconds. The page's own thread stayed free, so every check we had then passed. These look at the chip's side:
  1. A page starts no 3D by itself: no drawing thread, no 3D context, none of the 3D's files. On Home, on a work's page and
     on the report from space, on a phone and on a computer, also after scrolling through, with the finger on a place's
     picture, and swiping from work to work.
     (A chart far down a page starts when the reader comes near it: see 3.)
  2. In full screen every program is made before the first frame. None is made later: not while the model rests and
     sharpens, not while a hand turns it, not on the way down to the ground, not there.
  3. The two charts that do live in a page (a claim's money, the district map) come to rest and then draw nothing.
And, as before:
  4. A place's picture is there with its names on it, and the next work's before the reader swipes to it.
  5. Full screen opens on that same picture, no frame shows an empty box, and a tap on a name takes the reader there. A drag
     that starts on a name turns the model like any other: on a phone names cover a good part of it.
  6. Home shows something all the while a reader moves from work to work, and stays at its top on small phones.
  7. Nothing in the page throws.
How much each place asks of a chip is counted by scripts/check_3d_load.py. How it feels on a real one is measured by
scripts/check_3d_chip.py, on a computer that has one.
Needs: pip install playwright pillow numpy (and a Chromium). Exit code 0 when everything passes.
"""

import argparse
import base64
import io
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_posters import INIT, ROOT, serve
from playwright.sync_api import sync_playwright

ok = True
# In the drawing thread: tell the page of every program made and every frame drawn.
IN_THREAD = """{ const P = WebGL2RenderingContext.prototype, link = P.linkProgram; let n = 0
P.linkProgram = function (p) { postMessage({ t: '__made', n: ++n }); return link.call(this, p) } }
"""
# In the page: count threads, 3D contexts, programs, frames.
IN_PAGE = """(() => { const c = window.__c = { threads: 0, contexts: 0, made: 0, frames: 0, up: null, failed: [] }
const W = window.Worker; window.Worker = class extends W { constructor(...a) { super(...a); c.threads++
  this.addEventListener('message', (e) => { const m = e.data; if (m.t === '__made') c.made = m.n; else if (m.t === 'frame') c.frames++; else if (m.t === 'up') c.up = m.programs; else if (m.t === 'failed') c.failed.push(m.why) }) } }
for (const C of [window.HTMLCanvasElement, window.OffscreenCanvas]) { const g = C.prototype.getContext; C.prototype.getContext = function (t, ...a) { if (/webgl/.test(t)) c.contexts++; return g.call(this, t, ...a) } } })()"""
PHONE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=1, is_mobile=True, has_touch=True)
COMPUTER = dict(viewport={"width": 1280, "height": 800}, device_scale_factor=1)


def expect(name, cond, more=""):
    global ok
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f": {more}"))
    ok = ok and bool(cond)


def visit(browser, base, path, shape, **more):
    ctx = browser.new_context(**shape, color_scheme="light", **more)
    ctx.add_init_script(INIT)
    ctx.add_init_script(IN_PAGE)

    def tap(route):
        got = route.fetch()
        route.fulfill(response=got, body=IN_THREAD + got.text())

    ctx.route("**/engine.worker*", tap)
    page = ctx.new_page()
    page.errors, page.files = [], []
    page.on("pageerror", lambda e: page.errors.append(str(e)))
    page.on("request", lambda r: page.files.append(r.url.replace(base, "")))
    page.goto(base + path, wait_until="load")
    return ctx, page


def counts(page):
    return page.evaluate("window.__c")


def quiet_pages(browser, base):
    print("\nPages start no 3D by themselves")
    for path in ("/", "/projects/613", "/te/projects/3", "/reports/satellite-pictures"):
        for shape, name in ((PHONE, "phone"), (COMPUTER, "computer")):
            ctx, page = visit(browser, base, path, shape)
            page.wait_for_timeout(2500)
            if path == "/":
                page.wait_for_selector("[data-work]", timeout=60000)
                page.locator("[data-work]").first.scroll_into_view_if_needed()
                works = page.locator("[role=tablist] [data-i]")
                for i in (1, 2, 5, 0):
                    works.nth(i).click()
                    page.wait_for_timeout(900)
            high = page.evaluate("document.body.scrollHeight")
            for y in range(0, min(high, 14000), 700):      # the district map on Polavaram's page lies below that
                page.evaluate("(y) => scrollTo(0, y)", y)
                page.wait_for_timeout(110)
            if shape is PHONE and page.locator("[data-picture]").count():      # a finger that only scrolls past starts on the picture
                page.locator("[data-picture]").first.scroll_into_view_if_needed()
                r = page.locator("[data-picture]").first.bounding_box()
                ctx.new_cdp_session(page).send("Input.synthesizeScrollGesture", {"x": r["x"] + r["width"] / 2, "y": r["y"] + r["height"] * 0.4, "yDistance": -260, "speed": 1200, "gestureSourceType": "touch"})
            page.wait_for_timeout(1500)
            c = counts(page)
            threed = [f for f in page.files if f.startswith(("/3d/p/", "/3d/s/")) or "/assets/three-" in f or "engine.worker" in f]
            expect(f"{path} on a {name}: no drawing thread, no 3D context, no 3D file", not c["threads"] and not c["contexts"] and not threed, (c, threed[:3]))
            expect(f"{path} on a {name}: nothing threw", not page.errors, page.errors[:2])
            ctx.close()


def pictures(browser, base):
    print("\nThe pictures and their names")
    for shape, name in ((PHONE, "phone"), (COMPUTER, "computer")):
        ctx, page = visit(browser, base, "/projects/613", shape)
        box = page.locator("[data-picture]").first
        box.scroll_into_view_if_needed()
        page.wait_for_function("(() => { const i = document.querySelector('[data-picture] img'); return i && i.complete && i.naturalWidth > 0 })()", timeout=30000)
        page.wait_for_timeout(600)
        r = box.bounding_box()
        seen = page.evaluate("[...document.querySelectorAll('[data-picture] [data-anchor]')].filter(e => e.style.visibility === 'visible').map(e => { const q = e.firstElementChild.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom] })")
        inside = [q for q in seen if q[0] >= r["x"] - 1 and q[2] <= r["x"] + r["width"] + 1 and q[1] >= r["y"] - 1 and q[3] <= r["y"] + r["height"] + 1]
        expect(f"on a {name} the picture stands with its names in it ({len(seen)})", len(seen) >= 2 and len(inside) == len(seen), seen)
        ctx.close()
        ctx, page = visit(browser, base, "/", shape)
        page.wait_for_selector("[data-work]", timeout=60000)
        page.wait_for_timeout(4000)
        there = page.evaluate("[...document.querySelectorAll('[data-work]')].slice(0, 2).map(a => { const i = a.querySelector('img[draggable=false]'); return !a.querySelector('[data-no-place]') ? !!i && i.complete && i.naturalWidth > 0 : true })")
        expect(f"on a {name} Home has the first two works' pictures before any swipe", all(there), there)
        bare = page.evaluate("[...document.querySelectorAll('[data-work]')].map((a, i) => [i, a.querySelector('[data-no-place]')?.innerText ?? null]).filter(([, t]) => t)")
        expect("a work whose place no paper gives says so and shows no picture", bare and all("No picture." in t for _, t in bare), bare)
        ctx.close()


def full_screen(browser, base, project, shape, name):
    print(f"\nFull screen, work {project}, {name}")
    ctx, page = visit(browser, base, f"/projects/{project}", shape)
    page.locator("[data-picture]").first.scroll_into_view_if_needed()
    page.wait_for_timeout(900)
    page.locator('button:has-text("Explore in 3D")').first.click()
    page.wait_for_selector("[role=dialog]", timeout=20000)
    still = page.evaluate("(() => { const d = document.querySelector('[role=dialog]'), i = d.querySelector('img'), r = i?.getBoundingClientRect(); return !!i && i.complete && i.naturalWidth > 0 && r.width >= innerWidth && r.height >= innerHeight })()")
    expect("it opens on the still picture, not on an empty fill", still)
    frames, stop = record(ctx, page)
    page.wait_for_function("window.__c.up || window.__c.failed.length", timeout=240000)
    page.wait_for_selector("[role=dialog] div.opacity-100 > canvas", timeout=90000)
    page.wait_for_timeout(4000)
    stop()
    w = page.viewport_size["width"]
    life = contrast(frames, w * 0.1, w * 0.9, 130, page.viewport_size["height"] * 0.6, w)
    whole = float(np.median([v for _, v in life] or [0]))
    expect(f"no empty box from the picture to the live place ({len(life)} frames looked at)", whole > 3 and all(v > whole * 0.45 for _, v in life), [v for _, v in life if v <= whole * 0.45][:4])
    c = counts(page)
    expect(f"every program was made before the first frame ({c['made']})", c["up"] and c["up"][0] == c["up"][1] == c["made"], c)
    first = c["made"]
    page.wait_for_timeout(12000)                           # it rests and sharpens
    expect("none is made while it sharpens", counts(page)["made"] == first, counts(page))
    x, y = w / 2, page.viewport_size["height"] * 0.45
    page.mouse.move(x, y)
    page.mouse.down()
    for k in range(20):
        page.mouse.move(x + k * 6, y)
        page.wait_for_timeout(90)
    page.mouse.up()
    page.wait_for_timeout(2500)
    expect("none while a hand turns it", counts(page)["made"] == first, counts(page))
    # a name that nothing else lies over, and room beside it to pull
    on = page.evaluate("(() => { for (const d of document.querySelectorAll('[role=dialog] [data-anchor] > div')) { const r = d.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if (r.width && x > 0 && x < innerWidth && y > 0 && y < innerHeight && d.contains(document.elementFromPoint(x, y))) return [x, y] } return null })()")
    if on:
        # the names stand on the model: where they are says how far it has turned, however few frames this machine draws
        spots = "[...document.querySelectorAll('[role=dialog] [data-anchor] > div')].map((d) => { const r = d.getBoundingClientRect(); return r.width ? [r.x + r.width / 2, r.y + r.height / 2] : null })"
        was, way, went = page.evaluate(spots), 1 if on[0] < w / 2 else -1, 0.0
        page.mouse.move(*on)
        page.mouse.down()
        for k in range(1, 15):
            page.mouse.move(on[0] + way * k * 7, on[1])
            page.wait_for_timeout(90)
        page.mouse.up()
        for _ in range(20):
            page.wait_for_timeout(500)
            went = max([((p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2) ** 0.5 for p, q in zip(was, page.evaluate(spots)) if p and q] or [0.0])
            if went > 20:
                break
        expect(f"a drag that starts on a name turns the model ({went:.0f} dots), and goes nowhere", went > 20 and page.locator("text=You are standing there").count() == 0, (on, went))
    else:
        print("   (no name was free to pull on)")
    before = counts(page)["frames"]
    names = page.locator('[role=group][aria-label="Go and stand there"] button')
    names.first.click()
    try:
        page.wait_for_selector("text=You are standing there", timeout=60000)
        there = True
    except Exception:
        there = False
    expect("a tap on a name takes the reader there, on foot", there and counts(page)["frames"] > before)
    # Grass, bushes and sharper trees come only now, with programs of their own: they too are made in the background, and
    # whatever is drawn afterwards needs no more.
    page.wait_for_timeout(25000)
    down = counts(page)["made"]
    page.mouse.down()
    for k in range(20):
        page.mouse.move(x + 114 - k * 9, y)
        page.wait_for_timeout(120)
    page.mouse.up()
    page.wait_for_timeout(9000)
    expect(f"none on the ground, once what grows there has come ({down - first} for it)", counts(page)["made"] == down, counts(page))
    page.keyboard.press("Escape")
    page.wait_for_timeout(1200)
    at = counts(page)["frames"]
    page.wait_for_timeout(2500)
    expect("closed, it draws nothing more", counts(page)["frames"] == at and page.locator("[role=dialog]").count() == 0)
    expect("nothing threw", not page.errors and not c["failed"], (page.errors[:2], c["failed"][:1]))
    ctx.close()


def charts(browser, base):
    print("\nThe two charts in a page come to rest")
    for path, what, words in (("/projects/613", "the district map", "Andhra Pradesh's districts"), ("/factcheck", "a claim's money", "Each claim is a glass stack")):
        ctx, page = visit(browser, base, path, COMPUTER)
        chart = page.locator(f'div[role=img][aria-label*="{words}"]').first
        chart.wait_for(state="attached", timeout=60000)
        page.wait_for_timeout(1500)
        chart.scroll_into_view_if_needed()
        try:
            page.wait_for_function("window.__c.up", timeout=90000)
        except Exception:
            expect(f"{what} comes up on {path}", False, counts(page))
            ctx.close()
            continue
        c = counts(page)
        expect(f"{what}: every program was made before the first frame ({c['made']})", c["up"][0] == c["up"][1], c)
        still = False
        for _ in range(30):
            a = counts(page)["frames"]
            page.wait_for_timeout(2000)
            if counts(page)["frames"] == a:
                still = True
                break
        expect(f"{what}: it comes to rest and draws nothing", still, counts(page))
        ctx.close()


def stays_put(browser, base):
    """The strip of works once pulled the page down to itself, so Home opened with its headline under the bar."""
    print("\nSmall phones")
    for w, h in ((360, 640), (390, 664), (360, 740)):
        ctx = browser.new_context(viewport={"width": w, "height": h}, is_mobile=True, has_touch=True)
        page = ctx.new_page()
        page.goto(base + "/", wait_until="load")
        page.wait_for_selector("[data-work]", state="attached", timeout=60000)
        page.wait_for_timeout(2500)
        y = page.evaluate("scrollY")
        expect(f"{w} by {h}: Home stays at its top", y == 0, f"it moved {y} pixels by itself")
        ctx.close()


def record(ctx, page):
    """The frames the browser really shows. A screenshot waits for the graphics chip and so never sees a gap."""
    cdp, frames = ctx.new_cdp_session(page), []

    def got(e):
        frames.append((e["metadata"].get("timestamp", 0), e["data"]))
        try:
            cdp.send("Page.screencastFrameAck", {"sessionId": e["sessionId"]})
        except Exception:                                  # the last frames may arrive while the page is closing
            pass

    cdp.on("Page.screencastFrame", got)
    cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 70, "everyNthFrame": 1})
    return frames, lambda: cdp.send("Page.stopScreencast")


def contrast(frames, x0, x1, y0, y1, width=390):
    """How much there is to see in one part of the page, frame by frame: an empty box has next to none."""
    out = []
    for at, data in frames:
        im = np.asarray(Image.open(io.BytesIO(base64.b64decode(data))).convert("L"), float)
        k = im.shape[1] / width
        out.append((at, round(float(im[int(y0 * k):int(y1 * k), int(x0 * k):int(x1 * k)].std()), 1)))
    return out


def moving_on(browser, base):
    """A card once went blank for a third of a second as the reader left it."""
    print("\nFrom work to work on Home")
    ctx, page = visit(browser, base, "/", PHONE, reduced_motion="reduce")
    page.wait_for_selector("[data-work] img", timeout=60000)
    page.locator("[data-work]").first.scroll_into_view_if_needed()
    page.wait_for_timeout(3000)
    r = page.locator("[data-work]").first.bounding_box()
    gaps, looked = [], 0
    for i in (1, 2, 0):
        frames, stop = record(ctx, page)
        page.locator(f'[role=tablist] [data-i="{i}"]').click()
        page.wait_for_timeout(2500)
        stop()
        life = contrast(frames, 40, 350, max(75, r["y"] + 10), r["y"] + 140)
        looked += len(life)
        gaps.append([v for _, v in life if v < 6])         # an empty card measures about 3, the plainest place about 13
    # A real gap shows on almost every move. A busy browser may also move a strip one frame before it has painted it
    # (seen once in 170 moves): that is said here, and does not fail the check.
    odd = [g for g in gaps if g]
    if len(odd) == 1 and len(odd[0]) == 1:
        print(f"   one frame of {looked} was not painted in time by the browser")
    expect(f"something to see all the while ({looked} frames looked at)", looked > 5 and not (len(odd) > 1 or any(len(g) > 1 for g in gaps)), gaps)
    ctx.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dist")
    ap.add_argument("--url")
    a = ap.parse_args()
    if not a.dist and not a.url:
        sys.exit("give --dist <built site> or --url <address>")
    srv = None
    base = a.url.rstrip("/") if a.url else None
    if a.dist:
        srv, base = serve((ROOT / a.dist).resolve())
    t = time.time()
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        quiet_pages(b, base)
        pictures(b, base)
        moving_on(b, base)
        stays_put(b, base)
        charts(b, base)
        full_screen(b, base, 613, dict(COMPUTER, viewport={"width": 900, "height": 560}), "computer")
        full_screen(b, base, 622, PHONE, "phone")
        b.close()
    if srv:
        srv.shutdown()
    print(f"\n{'All checks passed.' if ok else 'FAILED'} ({time.time() - t:.0f} s)")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
