"""
Bakes the light a model stands in, once, into two small files (public/3d/s/light-*.bin).

    cd web
    python scripts/places/light.py

WHY. three.js can work this light out on the reader's own graphics chip, and the site used to let it. The programs for
that stop a small chip on Windows for well over a second, and with it everything else the browser is drawing. The answer
is the same on every device, so it is worked out here and shipped, fetched only with a 3D model.

WHAT IS IN THEM. Each is a soft picture of all directions, blurred to several strengths, in three.js's own layout (PMREM, "CubeUV"):
  sky   a clear sky with the sun 41 degrees up, due south of the picture (three/scenes/place.ts turns it to the place's sun)
  room  the plain bright room the two charts stand in
Each number is a 16 bit float. Red, green and blue are written one after the other, each as the step from its left
neighbour, low bytes first and then high bytes, and the whole is gzipped (src/three/light.ts reads it back).

Needs: pip install playwright numpy, and a Chromium. Run it again only when the sun's height or three.js changes.
"""
import base64
import functools
import gzip
import hashlib
import http.server
import json
import re
import struct
import sys
import threading
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
SUN_UP, SIZE = 41, 64

PAGE = """<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>
<script type="module">
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { Sky } from 'three/addons/objects/Sky.js'
const r = new THREE.WebGLRenderer(), p = new THREE.PMREMGenerator(r), size = %d
const read = (t) => { const b = new Uint16Array(t.width * t.height * 4); r.readRenderTargetPixels(t, 0, 0, t.width, t.height, b); let s = ''; const u = new Uint8Array(b.buffer); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return { w: t.width, h: t.height, b: btoa(s) } }
const sky = new Sky(); sky.scale.setScalar(1000)
Object.assign(sky.material.uniforms.turbidity, { value: 6 }); sky.material.uniforms.rayleigh.value = 0.9; sky.material.uniforms.mieCoefficient.value = 0.004; sky.material.uniforms.mieDirectionalG.value = 0.82
sky.material.uniforms.sunPosition.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - %d), 0)
const s = new THREE.Scene(); s.add(sky)
window.out = { rev: THREE.REVISION, sky: read(p.fromScene(s, 0, 0.1, 2000, { size })), room: read(p.fromScene(new RoomEnvironment(), 0.04, 0.1, 100, { size })) }
</script>""" % (SIZE, SUN_UP)


def pack(raw: dict) -> tuple[bytes, int, int]:
    w, h = raw["w"], raw["h"]
    a = np.frombuffer(base64.b64decode(raw["b"]), "<u2").reshape(h, w, 4)[:, :, :3]
    a = (a + 8) & 0xFFF0                                   # the last four bits are finer than an eye can tell: one part in a hundred
    steps = np.diff(a.astype(np.int64), axis=1, prepend=0) & 0xFFFF
    zig = np.where(steps < 0x8000, steps * 2, (0x10000 - steps) * 2 - 1).astype("<u4") & 0xFFFF
    planes = np.moveaxis(zig, 2, 0).reshape(-1)
    return bytes((planes & 255).astype(np.uint8)) + bytes((planes >> 8).astype(np.uint8)), w, h


def main():
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path == "/light.html":
                self.send_response(200); self.send_header("content-type", "text/html"); self.end_headers(); self.wfile.write(PAGE.encode())
            else:
                super().do_GET()

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        page = b.new_page()
        page.on("pageerror", lambda e: sys.exit(f"the page failed: {e}"))
        page.goto(f"http://127.0.0.1:{srv.server_address[1]}/light.html")
        page.wait_for_function("window.out", timeout=60000)
        got = page.evaluate("window.out")
        b.close()
    srv.shutdown()
    out, gen = ROOT / "public/3d/s", ROOT / "src/three/scenes/places/shared.gen.ts"
    for f in out.glob("light-*.bin"):
        f.unlink()
    text = re.sub(r"  'light(Sky|Room)?': '[^']*',\n", "", gen.read_text(encoding="utf-8"))
    for k in ("room", "sky"):
        data, w, h = pack(got[k])
        head = json.dumps({"v": 1, "of": k, "up": SUN_UP, "three": got["rev"], "w": w, "h": h}, separators=(",", ":")).encode()
        whole = gzip.compress(struct.pack("<I", len(head)) + head + data, 9, mtime=0)
        name = f"light-{k}-{hashlib.sha256(whole).hexdigest()[:8]}.bin"
        (out / name).write_bytes(whole)
        text = text.replace("export const SHARED = {\n", f"export const SHARED = {{\n  'light{k.title()}': '{name}',\n", 1)
        print(name, f"{len(whole) / 1024:.0f} KB", w, h, "three r" + got["rev"])
    gen.write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
