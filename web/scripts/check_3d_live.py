"""
Browser check of the real places in 3D on the Home page, run against a built site (served locally) or any address.

    cd web
    npx vite build --outDir dist-check --emptyOutDir
    python scripts/check_3d_live.py --dist dist-check            # a built site
    python scripts/check_3d_live.py --url https://apfactcheck.dheeco.com

It opens Home as a phone, then as a desktop, and checks:
  1. The first work's picture is on screen before its live model.
  2. The next work's picture is already there before the reader swipes to it.
  3. Swiping through several works brings each live model up, and letting a model go never marks
     the device as slow. (Closing a model once did: the browser reports a model's own clean-up the same
     way as a graphics chip being taken away, and the site saved "slow" for fourteen days.)
     A work whose place no paper gives has no model: its card says so instead.
  4. Nothing in the page throws.
  5. On small phones Home opens at its top and stays there until the reader moves it.
  6. When the live place takes over from its still picture, no frame shows an empty box. The same on Home, when a
     reader moves from one work to the next.
  7. Full screen opens on the still picture, and a tap on a name takes the reader there.
Needs: pip install playwright (and a Chromium). Exit code 0 when everything passes.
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


def expect(name, cond, more=""):
    global ok
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f": {more}"))
    ok = ok and bool(cond)


def level(page):
    return page.evaluate("localStorage.getItem('apfc-3d-level')")


def live(page, wid):
    return page.locator(f'[data-work="{wid}"] div.opacity-100 > canvas').count() > 0


def poster_loaded(page, wid):
    return page.evaluate("(w) => { const i = document.querySelector(`[data-work=\"${w}\"] img[draggable=false]`); return !!i && i.complete && i.naturalWidth > 0 }", wid)


def run(browser, base, name, viewport, dpr, mobile):
    print(f"\n{name}")
    # "Less motion" keeps the model at rest and the speed governor off: a software renderer is slow by nature
    # and would (rightly) be stepped down, which is not what this check is about.
    ctx = browser.new_context(viewport=viewport, device_scale_factor=dpr, is_mobile=mobile, has_touch=mobile, color_scheme="light", reduced_motion="reduce")
    ctx.add_init_script(INIT)
    ctx.add_init_script("document.addEventListener('load', (e) => { const t = e.target; if (t && t.tagName === 'IMG' && /\\/3d\\/r/.test(t.src) && window.__posterAt == null) window.__posterAt = performance.now() }, true)")
    # the moment a live model shows: its canvas is there from the start and turns visible with its first picture
    ctx.add_init_script("const t = setInterval(() => { if (document.querySelector('div.opacity-100 > canvas')) { window.__liveAt = performance.now(); clearInterval(t) } }, 100)")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base + "/", wait_until="commit")
    page.wait_for_selector("[data-work]", timeout=120000)
    works = page.evaluate("[...document.querySelectorAll('[data-work]')].map(a => Number(a.dataset.work))")
    first, second = works[0], works[1]
    bare = page.evaluate("[...document.querySelectorAll('[data-work]')].filter(a => a.querySelector('[data-no-place]')).map(a => Number(a.dataset.work))")
    for _ in range(1200):
        if live(page, first):
            break
        page.wait_for_timeout(100)
    # 1 and 2: pictures first. Times come from inside the page, so a busy page cannot skew them.
    t = page.evaluate("({ poster: window.__posterAt ?? null, built: window.__liveAt ?? null, engine: (performance.getEntriesByType('resource').find(r => /worker/.test(r.name)) ?? {}).startTime ?? null })")
    if t["poster"] is None:
        print("   no baked pictures on this build (they are not required to run the rest)")
    else:
        print(f"   picture loaded at {t['poster']/1000:.1f} s, engine asked for at {(t['engine'] or 0)/1000:.1f} s, live model drawn at {(t['built'] or 0)/1000:.1f} s (software graphics: slow by nature)")
        expect("the first work's picture arrived before its live model", t["built"] is None or t["poster"] < t["built"])
        expect("the next work's picture is ready before the swipe", poster_loaded(page, second))
    expect("the first live model comes up", live(page, first), "it never appeared")
    expect("no slow mark after the first model", level(page) is None, level(page))
    # 3: swipe through several works, back and forth
    swipe = [works[3], works[5], works[0], works[2]]
    for wid in swipe:
        page.locator(f'[data-i="{works.index(wid)}"]').click()
        for _ in range(900):
            if live(page, wid):
                break
            page.wait_for_timeout(100)
        expect(f"work {wid}: its live model comes up", live(page, wid), "it never appeared")
        expect(f"work {wid}: no slow mark saved", level(page) is None, level(page))
    for wid in bare:
        page.locator(f'[data-i="{works.index(wid)}"]').click()
        page.wait_for_timeout(600)
        expect(f"work {wid}: no place is known, and the card says so", page.locator(f'[data-work="{wid}"] canvas').count() == 0 and 'No picture.' in page.locator(f'[data-work="{wid}"]').inner_text())
    expect("nothing in the page threw", not errors, errors[:2])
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


def no_gap(browser, base):
    """The box once stood empty for up to a second and a half on a slow chip: the page took the still picture away as soon
    as the first live frame was asked for, not when it was finished. And a card went blank as the reader left it."""
    print("\nFrom the still picture to the live place")
    phone = dict(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
    for calm in (False, True, False, True):                # the gap showed in most runs, not in all: look more than once
        ctx = browser.new_context(**phone, reduced_motion="reduce" if calm else "no-preference")
        ctx.add_init_script(INIT)
        page = ctx.new_page()
        page.goto(base + "/projects/622", wait_until="load")
        box = page.locator("[data-place] > div").first
        box.wait_for(timeout=60000)
        box.scroll_into_view_if_needed()
        page.evaluate("scrollBy(0, -90)")
        frames, stop = record(ctx, page)
        page.wait_for_selector("[data-place] div.opacity-100 > canvas", timeout=90000)
        up = time.time()
        page.wait_for_timeout(5000)
        stop()
        r = box.bounding_box()
        life = contrast(frames, r["x"] + 10, r["x"] + r["width"] - 10, max(75, r["y"] + 10), min(700, r["y"] + r["height"] * 0.45))
        before = [v for t, v in life if t <= up][-1:]      # the last frame of the still picture
        after = [(round(t - up, 2), v) for t, v in life if t > up]
        whole = before[0] if before else float(np.median([v for _, v in after] or [0]))      # a button that appears later has more contrast than any land
        empty = [x for x in after if x[1] < whole * 0.45]
        expect(f"no empty box{', with less motion asked for' if calm else ''} ({len(after)} frames looked at)", whole > 3 and not empty, empty[:4] or "nothing was recorded")
        if calm:                                           # full screen: the same picture stands there until the live place does
            page.locator('button:has-text("Explore in 3D")').first.click()
            page.wait_for_selector("[role=dialog]", timeout=20000)
            still = page.evaluate("(() => { const d = document.querySelector('[role=dialog]'), i = d.querySelector('img'), r = i?.getBoundingClientRect(); return !!i && i.complete && i.naturalWidth > 0 && r.width >= innerWidth && r.height >= innerHeight })()")
            expect("full screen opens on the still picture, not on an empty fill", still)
        else:                                              # and with normal motion a tap on a name flies the reader down to it
            page.locator('button:has-text("Explore in 3D")').first.click()
            names = page.locator('[role=group][aria-label="Go and stand there"] button')
            names.first.wait_for(timeout=90000)
            page.wait_for_selector("[role=dialog] div.opacity-100 > canvas", timeout=90000)
            names.first.click()
            try:
                page.wait_for_selector("text=You are standing there", timeout=30000)
                there = True
            except Exception:
                there = False
            expect("a tap on a name takes the reader there, on foot", there)
        ctx.close()

    ctx = browser.new_context(**phone, reduced_motion="reduce")
    ctx.add_init_script(INIT)
    page = ctx.new_page()
    page.goto(base + "/", wait_until="load")
    page.wait_for_selector("[data-work] div.opacity-100 > canvas", timeout=120000)
    page.locator("[data-work]").first.scroll_into_view_if_needed()
    page.wait_for_timeout(1500)
    r = page.locator("[data-work]").first.bounding_box()
    gaps, looked = [], 0
    for i in (1, 2, 0):
        frames, stop = record(ctx, page)
        page.locator(f'[role=tablist] [data-i="{i}"]').click()
        page.wait_for_timeout(5000)
        stop()
        life = contrast(frames, 40, 350, max(75, r["y"] + 10), r["y"] + 140)
        looked += len(life)
        gaps.append([v for _, v in life if v < 6])         # an empty card measures about 3, the plainest place about 13
    # A real gap shows on almost every move. A busy browser may also move a strip one frame before it has painted it
    # (seen once in 170 moves): that is said here, and does not fail the check.
    odd = [g for g in gaps if g]
    if len(odd) == 1 and len(odd[0]) == 1:
        print(f"   one frame of {looked} was not painted in time by the browser")
    expect(f"Home: something to see all the while a reader moves from work to work ({looked} frames looked at)", looked > 9 and not (len(odd) > 1 or any(len(g) > 1 for g in gaps)), gaps)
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
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        run(b, base, "Phone", {"width": 390, "height": 844}, 2, True)
        run(b, base, "Desktop", {"width": 1440, "height": 900}, 1, False)
        stays_put(b, base)
        no_gap(b, base)
        b.close()
    if srv:
        srv.shutdown()
    print("\nAll checks passed." if ok else "\nFAILED")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
