"""
How the 3D feels on a real graphics chip. Run it on an ordinary laptop, on a preview address, before it goes live.

    cd web
    python scripts/check_3d_chip.py --url https://<preview address>
    python scripts/check_3d_chip.py --dist dist                  # a built site on this computer

It opens a browser window of its own with nothing remembered, as a first visit is, and takes about a minute and a half. Leave the
window in front and the mouse alone.

WHY. The page, the browser and every other program draw with one chip, one after the other. When a model keeps it busy
everything else waits, though the page's own thread is free and every ordinary measurement says all is well. On
23 December 2026 a first visit to a work's page kept an Intel UHD 630 from everybody else for fifteen seconds. A machine
without a chip, such as the one our other checks run on, cannot see that.

HOW. A second, tiny drawing asks the same chip for next to nothing, over and over, and notes how long each answer takes:
about 5 ms on an idle laptop. That is how long the page's own drawing would have waited.
Needs: pip install playwright (and a Chromium). Exit code 0 when everything passes, 2 when this computer has no chip to ask.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from make_posters import ROOT, serve
from playwright.sync_api import sync_playwright

ok = True
IN_PAGE = """(() => {
  const c = window.__c = { up: null, frames: [], threads: 0, failed: [], level: [] }, W = window.Worker, now = () => performance.timeOrigin + performance.now()
  window.Worker = class extends W { constructor(...a) { super(...a); if (a[1]?.name !== 'apfc-3d') return; c.threads++
    this.addEventListener('message', (e) => { const m = e.data; if (m.t === 'frame') c.frames.push(now()); else if (m.t === 'up') c.up = { at: now(), ms: m.ms, programs: m.programs }; else if (m.t === 'level') c.level.push(m.level); else if (m.t === 'failed') c.failed.push(m.why) }) } }
  window.__ask = () => {
    const src = `const gl = new OffscreenCanvas(64, 64).getContext('webgl2'), out = []; let on = true
      onmessage = () => { on = false; postMessage(out) }
      const go = () => { if (!on) return; const t = performance.now(); gl.clearColor(Math.random(), 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush()
        const look = () => { if (gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.SIGNALED) { gl.deleteSync(s); out.push([performance.timeOrigin + t, performance.now() - t]); setTimeout(go, 6) } else setTimeout(look, 0) }; look() }; go()`
    const w = new W(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
    window.__answers = () => new Promise((r) => { w.onmessage = (e) => { w.terminate(); r(e.data) }; w.postMessage(0) })
  }
})()"""
CHIP = "(() => { const gl = document.createElement('canvas').getContext('webgl2'), e = gl?.getExtension('WEBGL_debug_renderer_info'), n = gl ? String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext(); return n })()"


def expect(name, cond, more=""):
    global ok
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  {more}"))
    ok = ok and bool(cond)


def told(answers, a, b):
    """Between two moments: how many answers, the middle one, the longest, and how much later than one screen frame they came in all."""
    d = sorted(w for t, w in answers if a <= t < b)
    if not d:
        return dict(n=0, middle=0, longest=0, late=0)
    return dict(n=len(d), middle=round(d[len(d) // 2], 1), longest=round(d[-1]), late=round(sum(max(0, w - 16.7) for w in d)))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url")
    ap.add_argument("--dist")
    ap.add_argument("--work", type=int, default=613)
    a = ap.parse_args()
    if not a.url and not a.dist:
        sys.exit("give --url <preview address> or --dist <built site>")
    srv, base = (None, a.url.rstrip("/")) if a.url else serve((ROOT / a.dist).resolve())
    with sync_playwright() as p:
        b = p.chromium.launch(headless=False, args=["--window-size=1400,900"])
        ctx = b.new_context(no_viewport=True)
        ctx.add_init_script(IN_PAGE)
        page = ctx.new_page()
        page.goto(base + "/", wait_until="load")
        chip = page.evaluate(CHIP)
        print("the chip:", chip or "none")
        if not chip or any(k in chip for k in ("SwiftShader", "llvmpipe", "Basic Render")):
            print("This browser draws without a graphics chip, so there is nothing to measure here.")
            sys.exit(2)
        now = lambda: page.evaluate("performance.timeOrigin + performance.now()")

        page.wait_for_timeout(2500)
        page.evaluate("__ask()")
        t0 = now()
        for _ in range(28):
            page.mouse.wheel(0, 260)
            page.wait_for_timeout(180)
        q = told(page.evaluate("__answers()"), t0 + 300, now())
        print("   Home, scrolling:", q)
        expect("Home leaves the chip alone", q["middle"] < 14 and q["longest"] < 90 and not page.evaluate("__c.threads"), q)

        page.goto(f"{base}/projects/{a.work}", wait_until="load")
        page.locator("[data-picture]").first.scroll_into_view_if_needed()
        page.wait_for_timeout(1500)
        page.evaluate("__ask()")
        page.wait_for_timeout(600)
        t0 = now()
        page.locator('button:has-text("Explore in 3D")').first.click()
        page.wait_for_function("__c.up || __c.failed.length", timeout=60000)
        up = page.evaluate("__c.up")
        if not up:
            sys.exit(f"the model did not come up: {page.evaluate('__c.failed')}")
        page.wait_for_timeout(9000)
        rest = now()
        box = page.locator("[role=dialog] canvas").bounding_box()
        x, y = box["x"] + box["width"] * 0.4, box["y"] + box["height"] * 0.45
        page.mouse.move(x, y)
        page.mouse.down()
        t1 = now()
        for k in range(450):                               # a hand moves more often than any screen can show
            page.mouse.move(x + k * 0.75, y)
            page.wait_for_timeout(8)
        t2 = now()
        page.mouse.up()
        page.wait_for_timeout(1500)
        t3 = now()
        page.locator('[role=group][aria-label="Go and stand there"] button').first.click()
        page.wait_for_timeout(14000)
        t4 = now()
        frames = page.evaluate("__c.frames")
        answers = page.evaluate("__answers()")
        opening, sharp, hand, down = told(answers, t0, up["at"]), told(answers, up["at"], rest), told(answers, t1, t2), told(answers, t3, t4)
        fps = round(sum(t1 <= f < t2 for f in frames) / ((t2 - t1) / 1000))
        print(f"   opened in {(up['at'] - t0) / 1000:.1f} s {up['ms']}, programs {up['programs']}, quality steps {page.evaluate('__c.level')}")
        for name, q in (("while it opened", opening), ("coming to rest", sharp), (f"a hand turning it, {fps} frames a second", hand), ("going down to the ground", down)):
            print(f"   {name}: {q}")
        expect("opening it never stops the browser for a third of a second", opening["longest"] < 330, opening)
        expect("coming to rest does not stop the browser", sharp["longest"] < 150 and sharp["late"] < 1500, sharp)
        expect("turning it is smooth: at least 30 frames a second", fps >= 30 and hand["longest"] < 90, (fps, hand))
        expect("going down does not stop the browser", down["longest"] < 330, down)
        b.close()
    if srv:
        srv.shutdown()
    print("\nAll checks passed." if ok else "\nFAILED")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
