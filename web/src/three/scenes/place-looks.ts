import * as THREE from 'three'
import type { Mirror } from '../film'
import { SKY, type Sky } from './air'
import type { Ring } from './crowns'

// The surfaces of a real place: ground, water, buildings, trees and roads. Each is a standard lit material with a few
// lines added, so light, shadow and reflections stay the engine's own. Three rules run through all of them:
//  - colour comes from the satellite picture at that very spot; nothing is painted a colour the picture does not have;
//  - an edge is worked out for each dot on the screen, never stored as a picture, so it stays sharp at any zoom;
//  - a detail finer than a screen dot fades to its average instead of flickering.

export type Shared = {
  /** The satellite picture; `UV = (x / 16 + .5, z / 12 + .5)`, north at the top. */
  pic: THREE.Texture
  /** How far each spot is from the shore: under one half is land, over one half is water. Beside a sea two more values: where its colour is asked elsewhere, and how open the water is (`openWater`). */
  shore: THREE.Texture
  /** Photographs of real ground, twelve kinds, each turned into lighter and darker than its surroundings. */
  grain: { value: THREE.DataArrayTexture }
  /** 0 until those photographs have arrived. */
  grainOn: { value: number }
  /** Close looks at real land seen from a drone, one square of 256 metres for each kind, as lighter and darker than its own ten metres. */
  land: { value: THREE.DataArrayTexture }
  /** The same kinds from closer by: squares of 32 metres. */
  near: { value: THREE.DataArrayTexture }
  landOn: { value: number }
  /** Which kind of land lies where: a number for each ten metres. */
  kinds: { value: THREE.Texture | null }
  /** See Stage.sunny. */
  sunny: { value: number }
  /** The sky over the place, and the frame before: what water has to mirror. */
  sky: Sky; mirror: Mirror | null
  /** How far round the reader trees are built up in full (crowns.ts). */
  ring: Ring
  /** The bushes as they look from the air: painted on the ground, on the very spots where they stand when the reader comes down (trees.ts, groundCover). `wide`, `near`: the
   *  two squares of seeds; `ringW`, `ringN`: where the standing ones lie round him, and `up`: how far those are grown; `sun`: the way to the sun. */
  thorns: { wide: { value: THREE.Texture }; near: { value: THREE.Texture }; ringW: { value: THREE.Vector4 }; ringN: { value: THREE.Vector4 }; up: { value: THREE.Vector2 }; sun: { value: THREE.Vector3 } }
  /** Model units in one metre along the ground, and in height. */
  K: number; V: number
  /** Metres across the picture. */
  WM: number
  /** Half the height of the view, as a tangent over its dots: turns a distance into the size of one dot. */
  dot: { value: number }
  /** See Stage.fine. */
  fine: { value: number }
}
/** The land round the place, on a stretched grid: x = A sinh(k u). */
export type Round = { pic: THREE.Texture; wet: THREE.Texture; A: number; k: number }

/** Where things grow thick and where the soil lies bare: patches a few metres wide, the same for the grass and for the
 *  ground under it. No land is evenly grown, and evenly spread tufts are what makes a meadow look laid by a machine. */
export const PATCHES = `
  float hash(vec2 p){ vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float soft(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  // \`blur\`: 1 where the small patches are finer than a screen dot and only the large ones can still be seen
  float growth(vec2 m, float blur){ return smoothstep(0.32, 0.66, soft(m / 8.6) * 0.62 + mix(soft(m / 2.3 + 17.0), 0.5, blur) * 0.38); }`
/** Reading a photograph at a flat angle. A graphics chip does it by itself: it takes several dots along the long way and stays sharp.
 *  The program that stands in for a chip where our own pictures are drawn (scripts/make_posters.py) does not, and there far ground
 *  came out as a smear. It says so with `flatByHand`, and then the same is done here in plain steps. */
const BY_HAND = (globalThis as { flatByHand?: boolean }).flatByHand === true
const FLAT = (name: string, sampler: string, at: string) => !BY_HAND ? `#define ${name} textureGrad` : `
  vec4 ${name}(${sampler} s, ${at} p, vec2 x, vec2 y) {
    // the long and the short way of the strip of ground a dot covers, in dots of the photograph
    vec2 n = vec2(textureSize(s, 0).xy), g = x * n, h = y * n; float xx = g.x * g.x + h.x * h.x, yy = g.y * g.y + h.y * h.y, xy = g.x * g.y + h.x * h.y, t = 0.5 * (xx + yy), d = sqrt(max(0.0, 0.25 * (xx - yy) * (xx - yy) + xy * xy)), l1 = sqrt(t + d), l2 = sqrt(max(t - d, 0.0));
    vec2 e = abs(xy) > 1e-9 * t ? normalize(vec2(t + d - yy, xy)) : xx > yy ? vec2(1.0, 0.0) : vec2(0.0, 1.0); float k = clamp(ceil(l1 / max(l2, 0.7) - 0.2), 1.0, 14.0); vec2 far = e * l1 / n, side = vec2(-e.y, e.x) * l2 / n; vec4 c = vec4(0.0);
    for (float i = 0.0; i < k; i++) { ${at} q = p; q.xy += far * ((i + 0.5) / k - 0.5); c += textureGrad(s, q, far / k, side); }
    return c / k;
  }`
/** Which photograph is which, and how many metres it is across. The order is that of scripts/make_shared.py. */
export const GRAIN = `
  uniform highp sampler2DArray grain; uniform float grainOn, fine;
  ${FLAT('flatSheet', 'highp sampler2DArray', 'vec3')}
  ${PATCHES}
  #ifdef OWN_SLOPES
    vec2 slopeX, slopeY;                                          // metres to a dot of the picture, to the right and down, where the program works them out itself
    #define DX(a, size) (slopeX / size)
    #define DY(a, size) (slopeY / size)
  #else
    #define DX(a, size) (dFdx(a) * fine)
    #define DY(a, size) (dFdy(a) * fine)
  #endif
  // the shoulder of a photograph: bright sand and concrete in full sun keep their grain instead of burning out
  vec3 film(vec3 c){ c = 0.50 * pow(max(c, vec3(0.0)), vec3(0.92)); return c * (1.0 - 0.24 * smoothstep(0.20, 0.46, max(c.r, max(c.g, c.b)))); }
  // One kind of ground at a spot given in metres. The photograph is laid down shifted by a different amount in every
  // patch, and neighbouring patches melt into each other where their light and dark agree, so the eye finds no repeat.
  vec3 ground1(vec2 m, float layer, float size) {
    vec2 a = m / size, ax = DX(a, size), ay = DY(a, size); float n = soft(a * 0.55 + layer * 7.3) * 9.0, i = floor(n), f = n - i;
    vec3 p = flatSheet(grain, vec3(a + sin(vec2(3.1, 7.7) * i), layer), ax, ay).rgb, q = flatSheet(grain, vec3(a + sin(vec2(3.1, 7.7) * (i + 1.0)), layer), ax, ay).rgb;
    vec3 c = mix(p, q, smoothstep(0.2, 0.8, f - 0.5 * dot(p - q, vec3(1.0))));
    return c * 2.0;
  }`
/** High and low, read out of the same photographs: a stone is lighter than the dust between stones, and stands above it.
 *  `climb` measures the photograph itself a step to the side, never the screen, so the relief has no squares in it. */
export const BUMP = `
  vec2 climb(vec2 m, float layer, float size, float e) {        // e: metres to a screen dot
    vec2 a = m / size; a += sin(vec2(3.1, 7.7) * floor(soft(a * 0.55 + layer * 7.3) * 9.0 + 0.5));
    float n = float(textureSize(grain, 0).x), d = max(e / size, 1.0 / n), l = log2(d * n), c = textureLod(grain, vec3(a, layer), l).g;
    return (vec2(textureLod(grain, vec3(a + vec2(d, 0.0), layer), l).g, textureLod(grain, vec3(a + vec2(0.0, d), layer), l).g) - c) * 2.0 / (d * size) * grainOn;
  }
  vec3 leaned(vec3 n, vec3 at, vec2 m, vec2 s) {                // s: how many metres the surface rises in a metre along m.x and m.y
    vec3 q0 = dFdx(at), q1 = dFdy(at), p1 = cross(q1, n), p0 = cross(n, q0); vec2 a = dFdx(m), b = dFdy(m);
    vec3 T = p1 * a.x + p0 * b.x, B = p1 * a.y + p0 * b.y; float d = max(dot(T, T), dot(B, B));
    return d == 0.0 ? n : normalize(n - (T * s.x + B * s.y) * inversesqrt(d));
  }`

/** The two close looks at real land, `look1` from 25 centimetres a dot and `look2` from six, for a kind of ground and a spot in metres. */
export const LOOKS = `
  uniform highp sampler2DArray land, nearLand; uniform float landOn;
// One close look at a spot given in metres. It is laid down shifted by a different amount in every patch, and neighbouring
  // patches melt into each other where their light and dark agree, so the eye finds no repeat. Sown land is shifted along its rows
  // only: they run on from one end of a field to the other.
  #define SHIFT(kind) (kind > 3.5 && kind < 6.5 ? vec2(3.1, 0.0) : vec2(3.1, 7.7))
  #define LOOK(name, sheet, size, patch) vec3 name(vec2 m, float kind) { \\
    vec2 a = m / size, ax = DX(a, size), ay = DY(a, size); float n = soft(m / patch + kind * 7.3) * 8.0, i = floor(n), f = n - i; \\
    vec3 p = flatSheet(sheet, vec3(a + sin(SHIFT(kind) * i), kind), ax, ay).rgb, q = flatSheet(sheet, vec3(a + sin(SHIFT(kind) * (i + 1.0)), kind), ax, ay).rgb; \\
    return mix(p, q, smoothstep(0.38, 0.62, f - 0.7 * dot(p - q, vec3(0.6)))) * 3.0; }
  LOOK(look1, land, 256.0, 190.0)
  LOOK(look2, nearLand, 32.0, 41.0)
  // how much of the colour of a close look is taken over, and all of its light and dark
  vec3 tint(vec3 r, float much) { return mix(vec3(dot(r, vec3(0.3, 0.55, 0.15))), r, much); }`

/** Which kind of land lies at a spot. Of the four dots of the map round it the one that weighs most wins, so a border runs straight from dot to dot and not in steps. Numbers up to 11 are a
 *  kind; from 12 on it is one of the three sown ones, and the rest of the number says which way its rows run (scripts/places/look.py, plots): `turn`, or -1 where there are no rows. */
const KIND = `
  float kindAt(vec2 uv, out float turn) {
    vec2 n = vec2(textureSize(kinds, 0)), p = uv * n - 0.5, f = fract(p), a = (floor(p) + 0.5) / n, d = 1.0 / n;
    vec4 v = floor(vec4(textureLod(kinds, a, 0.0).r, textureLod(kinds, a + vec2(d.x, 0.0), 0.0).r, textureLod(kinds, a + vec2(0.0, d.y), 0.0).r, textureLod(kinds, a + d, 0.0).r) * 255.0 + 0.5), w = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    vec4 s = vec4(dot(w, step(abs(v - v.x), vec4(0.5))), dot(w, step(abs(v - v.y), vec4(0.5))), dot(w, step(abs(v - v.z), vec4(0.5))), dot(w, step(abs(v - v.w), vec4(0.5)))); float b = max(max(s.x, s.y), max(s.z, s.w)), q = s.x >= b ? v.x : s.y >= b ? v.y : s.z >= b ? v.z : v.w;
    turn = q > 11.5 ? mod(q - 12.0, 64.0) * 0.0490873852 : -1.0; return q > 11.5 ? 4.0 + floor((q - 12.0) / 64.0) : q;
  }`

const head = (sh: { vertexShader: string; fragmentShader: string }, v: string, f: string) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${v}`)
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${f}`)
}

/** Where the shaders find the place's picture and its water: by metres from the middle, in the window or round it. */
const FIND = (S: Shared, R?: Round) => R
  ? `uniform sampler2D pic; uniform sampler2D shoreMap; uniform sampler2D ownPic;
     vec2 spot(vec2 m) { return asinh(m / ${R.A.toFixed(2)}) / ${(R.k * 2).toFixed(5)} + 0.5; }
     // The far picture was made apart from the place's own, so where the two meet they never quite agree, and at sea that
     // shows as a line. There it takes on the place's colour, and lets go of it over the next two kilometres.
     vec3 met(vec3 c, vec2 m, float most) {
       const vec2 h = vec2(${(S.WM / 2).toFixed(1)}, ${(S.WM * 0.375).toFixed(1)}); vec2 e = clamp(m, -h, h); float d = length(m - e); if (d > 2400.0) return c;
       float dotFar = ${(R.k * 2).toFixed(4)} * sqrt(${(R.A * R.A).toFixed(1)} + 0.5 * dot(e, e)) / float(textureSize(pic, 0).x), dotOwn = ${S.WM.toFixed(1)} / float(textureSize(ownPic, 0).x);
       vec3 own = textureLod(ownPic, e / (2.0 * h) + 0.5, log2(170.0 / dotOwn)).rgb, there = textureLod(pic, spot(e), log2(170.0 / dotFar)).rgb;
       return c * mix(vec3(1.0), clamp(own / max(there, vec3(0.002)), 1.0 / most, most), 1.0 - smoothstep(0.0, 2400.0, d));
     }
     // Water beside water: of six looks along the rim those that fall on water count, the darker ones most. A pale islet or a bridge by the rim coloured the whole river beyond it.
     vec3 metWet(vec3 c, vec2 m) {
       const vec2 h = vec2(${(S.WM / 2).toFixed(1)}, ${(S.WM * 0.375).toFixed(1)}); vec2 e = clamp(m, -h, h); float d = length(m - e); if (d > 2400.0) return c;
       float dotFar = ${(R.k * 2).toFixed(4)} * sqrt(${(R.A * R.A).toFixed(1)} + 0.5 * dot(e, e)) / float(textureSize(pic, 0).x), dotOwn = ${S.WM.toFixed(1)} / float(textureSize(ownPic, 0).x); vec4 own = vec4(0.0); vec3 there = vec3(0.0);
       for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472; vec2 q = clamp(e + 150.0 * vec2(cos(a), sin(a)), -h, h); vec3 o = textureLod(ownPic, q / (2.0 * h) + 0.5, log2(70.0 / dotOwn)).rgb; float w = exp(-26.0 * dot(o, vec3(0.3, 0.55, 0.15))) * smoothstep(0.55, 0.8, texture2D(shoreMap, spot(q)).r) + 1e-7; own += vec4(o, 1.0) * w; there += textureLod(pic, spot(q), log2(70.0 / dotFar)).rgb * w; }
       return c * mix(vec3(1.0), clamp(own.rgb / max(there, vec3(0.002) * own.a), 1.0 / 6.0, 6.0), 1.0 - smoothstep(0.0, 2400.0, d));
     }`
  : `uniform sampler2D pic; uniform sampler2D shoreMap;
     vec2 spot(vec2 m) { return m / vec2(${S.WM.toFixed(1)}, ${(S.WM * 0.75).toFixed(1)}) + 0.5; }`
/** three.js keeps one compiled program for all materials whose hook reads the same. Ours are written from numbers, so each says which it is. */
export const named = <M extends THREE.Material>(m: M, key: string) => { m.customProgramCacheKey = () => key; return m }
const wire = (sh: { uniforms: Record<string, unknown> }, S: Shared, R?: Round) => {
  sh.uniforms.pic = { value: R ? R.pic : S.pic }; sh.uniforms.shoreMap = { value: R ? R.wet : S.shore }
  if (R) sh.uniforms.ownPic = { value: S.pic }
  sh.uniforms.grain = S.grain; sh.uniforms.grainOn = S.grainOn; sh.uniforms.fine = S.fine; sh.uniforms.sunny = S.sunny
}

/** What an open coast needs, land and water alike. `SHORE_M`: how many metres the map of the shore counts from end to end. `openSea`: one where a spot looks out on a mile of water with no wall
 *  across it; a pond, a creek or a harbour does not. `runUp`: how far up and down the last of the waves runs there, some places more than others. */
const COAST = (S: Shared) => `\n#define SHORE_M ${((255 * S.WM) / (20 * (S.shore.image as { width: number }).width)).toFixed(2)}
  float openSea(vec2 m) { return smoothstep(0.55, 0.85, textureLod(shoreMap, spot(m), 0.0).b); }
  float runUp(vec2 m) { return soft(m / 41.0) * smoothstep(0.2, 0.7, soft(m / 170.0 + 5.0)); }`
/** Foam lies on water as a net, the walls between cells of all sizes: nought on a wall, up to one in the middle of a cell. */
const NET = `
  float net(vec2 p) { vec2 i = floor(p), f = p - i; float a = 8.0, b = 8.0; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 g = vec2(x, y), o = g + vec2(hash(i + g), hash(i + g + 19.7)) - f; float d = dot(o, o); if (d < a) { b = a; a = d; } else b = min(b, d); } return sqrt(b) - sqrt(a); }`
/** The ground. Its colour is the satellite's at every spot. Closer than the satellite can see, real photographs of soil,
 *  scrub, grass, rock and sand lend it their grain, chosen by that same colour and by how steep the land is. */
export function groundLook(S: Shared, R?: Round, sea = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0, envMapIntensity: 0.55 })
  m.onBeforeCompile = (sh) => {
    wire(sh, S, R); Object.assign(sh.uniforms, { uDot: S.dot, land: S.land, nearLand: S.near, landOn: S.landOn, kinds: S.kinds, tick: S.mirror?.tick ?? { value: 0 } })
    head(sh, 'varying vec3 vW, vNw;', `#define OWN_SLOPES\n#define WIDE_M ${S.WM.toFixed(1)}\nvarying vec3 vW, vNw; uniform float uDot, tick; uniform sampler2D kinds; vec2 rise = vec2(0.0), lift = vec2(0.0); float wetSand = 0.0;\n${FIND(S, R)}\n${GRAIN}\n${BUMP}${sea ? COAST(S) : ''}
      ${FLAT('flatPic', 'highp sampler2D', 'vec2')}
      // The picture, enlarged with a brush that keeps its edges: its own dots never show as squares, and a field still ends where it ends.
      vec3 smoothPic(vec2 uv) {
        vec2 n = vec2(textureSize(pic, 0)), p = uv * n - 0.5, f = fract(p), c = floor(p) + 0.5, w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w3 = f * f * (-0.5 + 0.5 * f), w2 = 1.0 - w0 - w1 - w3, w12 = w1 + w2;
        vec2 a = (c - 1.0) / n, b = (c + w2 / w12) / n, d = (c + 2.0) / n;
        vec4 s = vec4(textureLod(pic, vec2(b.x, a.y), 0.0).rgb, 1.0) * (w12.x * w0.y) + vec4(textureLod(pic, vec2(a.x, b.y), 0.0).rgb, 1.0) * (w0.x * w12.y) + vec4(textureLod(pic, b, 0.0).rgb, 1.0) * (w12.x * w12.y)
          + vec4(textureLod(pic, vec2(d.x, b.y), 0.0).rgb, 1.0) * (w3.x * w12.y) + vec4(textureLod(pic, vec2(b.x, d.y), 0.0).rgb, 1.0) * (w12.x * w3.y);
        return max(vec3(0.0), s.rgb / s.a);
      }
${LOOKS}${R ? '' : KIND + THORNS}`)
    if (!R) Object.assign(sh.uniforms, { thornsW: S.thorns.wide, thornsN: S.thorns.near, ringW: S.thorns.ringW, ringN: S.thorns.ringN, thornsUp: S.thorns.up, sunWay: S.thorns.sun })
    sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz; vNw = normal;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 mt = vW.xz / ${S.K.toFixed(8)}, uv0 = spot(mt);
      vec3 nW = normalize(vNw), wx = dFdx(vW) * fine / ${S.K.toFixed(8)}, wy = dFdy(vW) * fine / ${S.K.toFixed(8)};
      // Close looks are laid on from above. On a steep face that would draw them out into streaks, so there they are laid on from the
      // side it faces. Where two sides meet, chance decides for each dot, a new throw in every look, and the average is a clean blend.
      vec2 mg = mt; slopeX = wx.xz; slopeY = wy.xz;
      { vec3 far3 = pow(abs(nW), vec3(5.0)); far3.y *= 1.6; float r3 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + tick * 0.7548777) * (far3.x + far3.y + far3.z);
        if (r3 > far3.y) { bool sx = r3 - far3.y < far3.x; mg = (sx ? vW.zy : vW.xy) / ${S.K.toFixed(8)}; slopeX = sx ? wx.zy : wx.xy; slopeY = sx ? wy.zy : wy.xy; } }
      // metres to a dot of the picture. Seen flat, a dot covers a long thin strip of ground: the photographs are read along it, so
      // it is its width that says how fine a detail still shows, until the strip is more than twelve times as long as it is wide
      float longM = max(length(slopeX), length(slopeY)), dotM = max(abs(slopeX.x * slopeY.y - slopeX.y * slopeY.x) / max(longM, 1e-6), longM / 12.0), dotR = sqrt(dotM * longM);
      vec2 gx = dFdx(uv0) * fine, gy = dFdy(uv0) * fine, texels = fwidth(uv0) * fine * vec2(textureSize(pic, 0)); float big = max(texels.x, texels.y);  // picture dots to a screen dot
      // Land does not change in soft ten metre steps. Where the picture passes from one ground to another, the border is broken up as
      // borders are: by a real pattern of stones and growth, up to a few metres to either side; the bund of a field strays less.
      float near1 = landOn * (1.0 - smoothstep(4.0, 9.0, dotM)); vec2 uv = uv0; float kind = 0.0, turn = -1.0;
      if (near1 > 0.0) {
        ${R ? '' : 'float k0 = floor(textureLod(kinds, uv0, 0.0).r * 255.0 + 0.5);'}
        vec2 stray = (flatSheet(land, vec3(mt / 173.0, 1.0), dFdx(mt) * fine / 173.0, dFdy(mt) * fine / 173.0).rg - 0.33) * vec2(1.0, -1.0) + (vec2(soft(mt / 5.0), soft(mt / 5.0 + 31.0)) - 0.5) * 0.7;
        uv = spot(mt + stray * near1 * ${R ? '7.0' : '(k0 > 11.5 ? 2.0 : 7.0)'});
        ${R ? '' : 'kind = kindAt(uv, turn);'}
      }
      ${R ? '' : `// From the air a dot of the screen covers a metre or a few, and one of the satellite's ten. Enlarged as it is, such a picture is all soft blots. Real land is broken up at
      // every size, and much the same at each: so the pattern of the same ground from nearer by is laid on some four times as large, and the borders stray along it.
      float air = landOn * smoothstep(0.5, 1.6, dotM) * (1.0 - smoothstep(14.0, 32.0, dotM)); vec3 b4 = vec3(1.0);
      if (air > 0.0) {
        float k4 = floor(textureLod(kinds, uv0, 0.0).r * 255.0 + 0.5), row = step(11.5, k4); k4 = row > 0.5 ? 1.0 : k4 > 8.5 && k4 < 9.5 ? 2.0 : k4;
        slopeX /= 4.3; slopeY /= 4.3; b4 = look1(mg / 4.3 + 91.0, k4); slopeX *= 4.3; slopeY *= 4.3;
        uv = spot(mt + ((uv - uv0) * vec2(WIDE_M, WIDE_M * 0.75)) + clamp(b4.rg - 1.0, vec2(-0.6), vec2(0.6)) * vec2(1.0, -1.0) * mix(15.0, 6.0, row) * air);
        b4 = mix(vec3(1.0), pow(max(tint(b4, 0.6), vec3(0.1)), vec3(mix(1.0, 0.45, row))), air);
      }`}
      // a border strays, but never so far that dry ground takes its colour from the water
      float bank = texture2D(shoreMap, uv0).r; ${R ? '' : '{ float there = textureLod(shoreMap, uv, 0.0).r; if (bank < 0.5 && there > 0.42) uv = mix(uv, uv0, smoothstep(0.42, 0.49, there)); }'}
      vec3 seen = flatPic(pic, uv, gx, gy).rgb;
      if (big < 0.9) seen = mix(smoothPic(uv), seen, smoothstep(0.6, 0.9, big));
      ${R ? 'seen = met(seen, mt, 2.0);' : `// Beyond the rim lies the wide picture, whose dots are some fifteen metres. Over the last stretch before it the fine one lets go of its sharpness, or the rim shows as a ruled line.
      { vec2 left = vec2(${(S.WM / 2).toFixed(1)}, ${(S.WM * 0.375).toFixed(1)}) - abs(mt); float rim = min(left.x, left.y); if (rim < 190.0) seen = mix(textureLod(pic, uv, log2(16.0 / ${S.WM.toFixed(1)} * float(textureSize(pic, 0).x))).rgb, seen, smoothstep(0.0, 190.0, rim)); }`}
      vec3 k = textureLod(pic, uv, ${R ? '0.0' : '1.0'}).rgb; float lum = dot(k, vec3(0.3, 0.55, 0.15)), steep = smoothstep(0.90, 0.72, nW.y), close0 = dotM * ${((2 * Math.tan(Math.PI / 12)) / 900).toFixed(8)} / (uDot * fine);
      ${R ? 'kind = k.g > k.r * 1.04 ? (lum < 0.075 ? 9.0 : 2.0) : steep > 0.3 ? 1.0 : 0.0;' : ''}
      // From above a wood is one dark roof; come down under it and there is dry grass and leaf litter in a lighter shade. How far
      // down is a matter of distance, not of how many dots are drawn: a wood must not change its light when the model comes to rest.
      float under = 1.0 - smoothstep(0.25, 2.2, close0);
      { float dk = dot(seen, vec3(0.3, 0.55, 0.15)), shade = (1.0 - smoothstep(0.035, 0.095, dk)) * under; seen = mix(seen, mix(seen * 2.1, vec3(0.098, 0.090, 0.054), 0.55), shade * 0.85); }
      ${R ? '' : 'if (turn > -0.5) { vec2 q = vec2(cos(turn), sin(turn)); mat2 to = mat2(q.x, -q.y, q.y, q.x); mg = to * mg; slopeX = to * slopeX; slopeY = to * slopeY; }      // the rows of this plot'}
      if (dotM < 40.0 && landOn > 0.0) {
        if (kind > 8.5 && under > 0.5) kind = 2.0;
        vec3 r = tint(look1(mg, kind), kind > 6.5 && kind < 8.5 ? 0.45 : 0.8);
        ${R ? '' : `{ float up = smoothstep(0.5, 3.0, dotM), sown = step(3.5, kind) * step(kind, 6.5);
          r = min(r, vec3(mix(9.0, 1.6, smoothstep(0.4, 1.4, dotM))));
          r = pow(max(r, vec3(0.03)), vec3(1.0 + mix(0.9, 0.2, sown) * up + (kind > 6.5 && kind < 8.5 ? 0.8 * up : 0.0))) * b4; }                  // the finest of it has run together by then, and its contrast with it`}
        if (dotM < 1.6) {
          // bare soil differs little from spot to spot, so what there is of it is brought out more
          float bare = kind > 6.5 && kind < 8.5 ? 1.75 : kind < 0.5 || kind > 9.5 ? 1.45 : 1.15, on = 1.0 - smoothstep(0.6, 1.6, dotM); vec3 r2 = tint(look2(mg, kind), 0.8);
          r *= mix(vec3(1.0), pow(max(r2, vec3(0.02)), vec3(bare)), on);
          // lumps and hollows of a hand to a metre across, read from the same look: what stands out catches the light
          if (dotR < 0.5) { float d = max(dotR * 1.5, 0.09), s0 = float(textureSize(nearLand, 0).x), l = log2(d / 32.0 * s0); vec2 b = mg / 32.0; b += sin(SHIFT(kind) * floor(soft(mg / 41.0 + kind * 7.3) * 8.0 + 0.5));
            float h0 = textureLod(nearLand, vec3(b, kind), l).g; lift += (vec2(textureLod(nearLand, vec3(b + vec2(d / 32.0, 0.0), kind), l).g, textureLod(nearLand, vec3(b + vec2(0.0, d / 32.0), kind), l).g) - h0) * 3.0 / d * 0.11 * bare * (1.0 - smoothstep(0.25, 0.5, dotR)) * landOn; }
        }
        seen *= mix(vec3(1.0), max(r, vec3(0.05)), landOn);
      }
      ${R ? `// Hills some kilometres off are seen at five and ten metres a dot, where the far picture has nothing left to tell and single crowns do not show. What does
      // show there is clumps and clearings, folds and gullies: the pattern of the same ground from nearer by, laid on eight times as large. On level land it is fields that
      // are green, and not woods: there it stays faint.
      float hilly = smoothstep(0.9985, 0.988, nW.y), broad = smoothstep(1.2, 4.0, dotM) * (1.0 - smoothstep(35.0, 90.0, dotM)) * landOn * mix(0.42, 1.0, hilly);
      if (broad > 0.0) { slopeX /= 7.7; slopeY /= 7.7; float k8 = hilly > 0.5 && (kind > 8.5 || (kind > 1.5 && kind < 2.5)) ? 9.0 : 1.0; vec2 m8 = mg / 7.7 + 53.0; vec3 b8 = tint(look1(m8, k8), 0.25); seen *= mix(vec3(1.0), pow(max(b8, vec3(0.08)), vec3(k8 > 5.0 ? 0.85 : 1.2)), broad);
        float d8 = max(longM, 9.0) / 7.7, l8 = log2(d8 / 256.0 * float(textureSize(land, 0).x)); vec2 u8 = m8 / 256.0; u8 += sin(vec2(3.1, 7.7) * floor(soft(m8 / 190.0 + k8 * 7.3) * 8.0 + 0.5)); float h8 = textureLod(land, vec3(u8, k8), l8).g;
        lift += (vec2(textureLod(land, vec3(u8 + vec2(d8 / 256.0, 0.0), k8), l8).g, textureLod(land, vec3(u8 + vec2(0.0, d8 / 256.0), k8), l8).g) - h8) * 3.0 / d8 * 0.55 * broad; slopeX *= 7.7; slopeY *= 7.7; }` : ''}
      ${R ? '' : `// bushes, wherever none stands yet
      if (dotR < 5.0 && landOn > 0.0 && kind != 4.0 && kind != 6.0 && kind != 10.0) {
        vec3 to = normalize(vW - cameraPosition), k1 = textureLod(pic, uv0, 1.0).rgb; float e = max(dotR, 0.12), fade = landOn * (1.0 - smoothstep(2.8, 5.0, dotR)), dim = 0.0; vec2 bush = vec2(0.0);
        float w1 = 1.0 - thornsUp.x * (1.0 - smoothstep(ringW.w, 1.0, distance(vW.xz, ringW.xy) / ringW.z)), w2 = 1.0 - thornsUp.y * (1.0 - smoothstep(ringN.w, 1.0, distance(vW.xz, ringN.xy) / ringN.z));
        if (w1 > 0.0) balls(thornsW, 1900.0, 1.35, 0.16, mt, k1, to, e, w1, bush, dim);
        if (w2 > 0.0) balls(thornsN, 420.0, 1.0, 0.05, mt, k1, to, e, w2, bush, dim);
        seen *= 1.0 - 0.62 * dim * fade; seen = mix(seen, mix(vec3(0.060, 0.070, 0.028), k1, 0.25) * bush.y * mix(0.7, 1.5, smoothstep(0.02, 0.11, dot(k1, vec3(0.3, 0.55, 0.15)))), bush.x * fade);
      }`}
      if (grainOn > 0.0 && dotM < 0.6) {
        // closer than a drone flies: soil, litter, stone and sand, chosen by what the ground looks like at this very spot
        float l1 = dot(seen, vec3(0.3, 0.55, 0.15)), green = smoothstep(-0.004, 0.022, seen.g - seen.r), pale = smoothstep(0.24, 0.42, l1) * (1.0 - green), stony = max(steep, kind > 0.5 && kind < 1.5 ? 0.5 : kind > 7.5 && kind < 8.5 ? 0.8 : 0.0) * (1.0 - 0.7 * green);
        vec4 n = vec4((1.0 - green) * (1.0 - pale), green, stony, pale); n.xyw *= 1.0 - stony; n /= max(0.001, n.x + n.y + n.z + n.w);
        vec3 c = vec3(0.0);
        if (n.x > 0.05) c += n.x * ground1(mg, 4.0, 4.0); else c += n.x;
        if (n.y > 0.05) c += n.y * ground1(mg, 5.0, 2.4); else c += n.y;
        if (n.z > 0.05) c += n.z * ground1(mg, 6.0, 4.0); else c += n.z;
        if (n.w > 0.05) c += n.w * ground1(mg, 7.0, 2.5); else c += n.w;
        float gs = 1.0 - smoothstep(0.3, 0.6, dotM);
        seen *= mix(vec3(1.0), max(c, vec3(0.02)), gs * grainOn);
        // the light catches clods and stones on the side it comes from
        rise += climb(mg, stony > 0.5 ? 6.0 : pale > 0.5 ? 7.0 : green > 0.5 ? 5.0 : 4.0, green > 0.5 && stony < 0.5 ? 2.4 : 4.0, dotR) * 0.030 * (1.0 - smoothstep(0.2, 0.5, dotR));
      }
      // the look of a photograph taken here: sunlit sand is not a lamp, earth is brown and not pink, and no soil is bluer than it is green
      { seen = film(seen); float l0 = dot(seen, vec3(0.3, 0.55, 0.15)); seen = max(vec3(0.0), mix(vec3(l0), seen, 1.12));
        // the satellite's red is purer than an eye or a camera sees it: red earth is a brown, not a paint, and sand is not mustard
        float q = seen.r / (seen.g + 0.001); if (q > 1.0) seen.r = seen.g * (1.0 + 0.85 * (1.0 - exp((1.0 - q) / 0.85)));
        float warm = smoothstep(1.06, 1.38, q), leafy = smoothstep(1.0, 1.25, seen.g / (seen.r + 0.001)); seen.b = clamp(seen.b, seen.g * mix(0.40, 0.68, smoothstep(0.10, 0.24, l0) * (1.0 - leafy)), seen.g * (0.86 - 0.24 * max(warm, leafy)) + 0.002);
        // dry earth seen from space is greyer than underfoot: the air between takes some of its warmth
        seen *= mix(vec3(1.06, 1.0, 0.90), vec3(1.0), max(max(leafy, warm), 1.0 - under));
        // nor is a pond of duckweed or a young field a lamp of pure green
        float lamp = leafy * smoothstep(0.045, 0.12, l0); seen.r = max(seen.r, seen.g * 0.58 * lamp); seen.b = max(seen.b, seen.g * 0.44 * lamp); seen *= 1.0 - 0.38 * leafy * smoothstep(0.11, 0.24, l0); }
      diffuseColor.rgb = seen;
      // the wet margin: ground a few metres from the water is darker
      diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(0.42, 0.5, bank);
      ${sea ? `// each wave leaves the sand dark and smooth as far as it ran up the beach
      { float from = (0.5 - bank) * SHORE_M; if (from < 26.0) { float run = 5.0 + 19.0 * runUp(mt), leaf = diffuseColor.g / (diffuseColor.r + 0.001);
          wetSand = (1.0 - smoothstep(run * 0.55, run, from + (soft(mt / 5.3) - 0.5) * 3.4 + (soft(mt / 1.4) - 0.5) * 0.9)) * (1.0 - smoothstep(0.94, 1.06, leaf)) * openSea(mt); diffuseColor.rgb *= mix(vec3(1.0), vec3(0.56, 0.55, 0.56), wetSand); rise *= 1.0 - 0.75 * wetSand; } }` : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${sea ? 'roughnessFactor = mix(roughnessFactor, 0.34, wetSand * 0.8);' : ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (rise + lift != vec2(0.0)) { vec2 up = rise + lift; vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), p1 = cross(q1, normal), p0 = cross(normal, q0), T = p1 * slopeX.x + p0 * slopeY.x, B = p1 * slopeX.y + p0 * slopeY.y; float d = max(dot(T, T), dot(B, B)); if (d > 0.0) normal = normalize(normal - (T * up.x + B * up.y) * inversesqrt(d)); }')
  }
  return named(m, `ground ${S.WM} ${R ? R.A : ''} ${sea}`)
}

/** Bushes seen from the air. A standing one is a round thing of a few metres; from high up it is a few dots, with a lit side and a shadow, and there are thousands. So there they are
 *  worked out on the ground itself: each seed's ball, as the eye and as the sun see it against the ground. Which seeds came up, how tall and how wide, is asked just as in trees.ts. */
const THORNS = `
  uniform highp sampler2D thornsW, thornsN; uniform vec4 ringW, ringN; uniform vec2 thornsUp; uniform vec3 sunWay;
  // m: metres; k: the satellite's colour; to: from the eye to the ground there; e: metres to a dot; much: less than one where the standing ones are coming up. Gives how much of the dot is bush, its light, and how much is shadow.
  void balls(highp sampler2D seeds, float span, float big, float thin, vec2 m, vec3 k, vec3 to, float e, float much, inout vec2 bush, inout float dim) {
    float n = float(textureSize(seeds, 0).x), cell = span / n, l = dot(k, vec3(0.3, 0.55, 0.15)), green = smoothstep(-0.004, 0.022, k.g - k.r), dark = 1.0 - smoothstep(0.045, 0.125, l), often = max(dark * (0.45 + 0.5 * green), thin * (1.0 - smoothstep(0.16, 0.34, l)));
    if (often <= 0.0) return;
    float s = max(-to.y, 0.42), c = sqrt(1.0 - s * s); vec2 v = normalize(to.xz + 1e-6), w = normalize(sunWay.xz);
    vec2 b = floor((m - v * big * c / s * 0.9) / cell - 0.5);
    for (int i = 0; i < 4; i++) {
      vec2 g = b + vec2(i & 1, i >> 1); vec4 q = texelFetch(seeds, ivec2(mod(g, n)), 0); if (q.z > often) continue;
      float tall = (0.9 + 2.3 * fract(q.z * 91.7) * (0.5 + 0.5 * dark)) * big, r = 0.53 * tall * (0.8 + 0.6 * fract(q.w * 37.3)); vec2 at = m - (floor(g / n) + q.xy) * span;
      // against the ground a ball is an ellipse, drawn out the way one looks, and so is its shadow the way the light goes
      vec2 a = at - v * r * c / s; float x = dot(a, v) * s, y = dot(a, vec2(-v.y, v.x)), d = length(vec2(x, y)), part = clamp((r - d) / e + 0.5, 0.0, 1.0) * min(1.0, r / e) * much;
      if (part > bush.x) { vec2 u = vec2(x, y) / r; float z = sqrt(max(0.0, 1.0 - dot(u, u))); vec3 up = vec3(v.x * s, c, v.y * s), side = vec3(-v.y, 0.0, v.x); bush = vec2(part, (0.42 + 0.95 * max(0.0, dot(up * u.x + side * u.y - to * z, sunWay))) * (0.7 + 0.6 * fract(q.w * 7.7))); }
      float su = sunWay.y, cu = sqrt(1.0 - su * su); a = at + w * r * cu / su; d = length(vec2(dot(a, w) * su, dot(a, vec2(-w.y, w.x)))); dim = max(dim, clamp((r * 0.94 - d) / e + 0.5, 0.0, 1.0) * min(1.0, r / e) * much);
    }
  }`

/** What a smooth face of water throws back: the land and the works behind it, found in the frame before by following the way of the
 *  light, and where nothing stands in that way, the sky. */
const MIRROR = `
  uniform sampler2D mirrorPic, mirrorDeep; uniform mat4 mirrorWay; uniform vec4 mirrorPart; uniform float mirrorOn, tick;
  // chance for a dot: neighbours differ, and from look to look it goes round evenly
  float dice(vec2 p, float step1) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))) + tick * step1); }
  vec3 mirrored(vec3 p, vec3 r, float first, float odd) {
    vec3 open = skyAt(r); if (mirrorOn < 0.5) return open;
    vec4 a = mirrorWay * vec4(p, 1.0), b = mirrorWay * vec4(r, 0.0); float t0 = 0.0, t = first * (0.6 + odd), front = 0.0;
    for (int i = 0; i < STEPS; i++) {
      vec4 q = a + b * t; if (q.w <= 0.0) return open;
      vec2 uv = q.xy / q.w * 0.5 + 0.5; if (abs(uv.x - 0.5) > 1.5 || uv.y < -0.5 || (uv.y > 1.0 && (uv.y > 1.8 || q.w > FAR_UP))) return open; uv = clamp(uv, vec2(0.002), vec2(0.998));      // what lies just outside the picture is taken to be like its rim
      float d = mirrorPart.w / (textureLod(mirrorDeep, uv * mirrorPart.xy, 0.0).r * 2.0 - 1.0 + mirrorPart.z), in1 = q.w - d;
      if (in1 > 0.0) {
        if (in1 > (q.w - front) * 1.6 + q.w * 0.004) { t0 = t; front = q.w; t *= GROW; continue; }      // it passes behind something near
        for (int k = 0; k < 5; k++) { float m = 0.5 * (t0 + t); vec4 s = a + b * m; vec2 w = clamp(s.xy / s.w * 0.5 + 0.5, vec2(0.002), vec2(0.998)); if (s.w > mirrorPart.w / (textureLod(mirrorDeep, w * mirrorPart.xy, 0.0).r * 2.0 - 1.0 + mirrorPart.z)) t = m; else t0 = m; }
        q = a + b * t; uv = clamp(q.xy / q.w * 0.5 + 0.5, vec2(0.002), vec2(0.998));
        return min(textureLod(mirrorPic, uv * mirrorPart.xy, 0.0).rgb, vec3(6.0));
      }
      t0 = t; front = q.w; t *= GROW;
    }
    return open;
  }`
/** Water, only where the satellite sees it, with a shore that stays a clean line however close the reader comes. */
/** White water below an open gate: the spot where it begins, which way it runs, how wide and how long it is, in metres. */
export type Fall = [x: number, y: number, wayX: number, wayY: number, wide: number, long: number]
/** A strip along a dam where the water is laid by hand (`all`), and the water of the land's squares ends: where it starts, which way it runs, on which hand it lies, from where to where
 *  along the dam, and how far out, in metres. Two waters one over the other looked darker than one, and showed the squares' edges as steps in the lake. */
export type Bare = [x: number, y: number, wayX: number, wayY: number, hand: number, from: number, to: number, out: number]
export function waterLook(S: Shared, ripple: THREE.Texture, tint: THREE.Color, sea: boolean, R?: Round, all = false, falls: Fall[] = [], bare: Bare[] = []) {
  const m = new THREE.MeshStandardMaterial({
    color: tint, roughness: 0.13, metalness: 0.0, normalMap: ripple, normalScale: new THREE.Vector2(0.12, 0.12), transparent: true, depthWrite: false,
    // Drawn as if a hair nearer, so that it wins from the bed right under it. Far out that must grow with the slant of the view. Close by it must not: there two dots of slant are five metres and
    // more along the line of sight, a moving picture has fewer and larger dots, and in it the river swallowed whatever stood less than two metres out of it, an islet or the foot of a bank.
    envMapIntensity: 0, polygonOffset: true, polygonOffsetFactor: R ? -2 : 0, polygonOffsetUnits: R ? -2 : -6,
  })
  const N = S.mirror
  m.onBeforeCompile = (sh) => {
    wire(sh, S, R); Object.assign(sh.uniforms, S.sky, { uDot: S.dot, drift: { value: ripple.offset } }, N ? { mirrorPic: N.pic, mirrorDeep: N.deep, mirrorWay: N.way, mirrorPart: N.part, mirrorOn: N.on, tick: N.tick } : { mirrorOn: { value: 0 }, tick: { value: 0 } })
    // Water laid by hand along a dam (`all`): at the dam it is there whatever the picture makes of the dam's own shadow; towards its edges it goes over into what the picture shows.
    const EDGE = all ? 'varying vec2 vEdge;' : ''
    head(sh, `varying vec3 vW; ${EDGE}`, `${EDGE}\n#define STEPS 30\n#define GROW 1.4\n#define FAR_UP ${(160 * S.K).toFixed(8)}\nvarying vec3 vW; uniform float uDot; ${FIND(S, R)}\n${PATCHES}\n${SKY}\n${MIRROR}\nvec3 waveN = vec3(0.0, 1.0, 0.0); float odd1 = 0.5, evenly = 0.0, slack = 0.0, froth = 0.0;${sea && !R ? COAST(S) + NET : falls.length ? NET : ''}`)
    sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;${all ? ' vEdge = uv;' : ''}`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 mt = vW.xz / ${S.K.toFixed(8)}, vP = spot(mt);
      vec2 sh = texture2D(shoreMap, vP).rg; ${all ? 'float own = sh.r; sh.r = mix(1.0, own, max(smoothstep(0.35, 1.0, vEdge.y), 1.0 - smoothstep(0.0, 0.05, min(vEdge.x, 1.0 - vEdge.x))));' : ''} float sd = sh.r, dotS = length(fwidth(mt)) * 0.7;
      float w = max(fwidth(sd) * 0.75, 0.004);
      ${bare.map(([x, y, a, b, hand, from, to, out]) => `{ vec2 d = mt - vec2(${x.toFixed(2)}, ${y.toFixed(2)}); float u = dot(d, vec2(${a.toFixed(6)}, ${b.toFixed(6)})), v = dot(d, vec2(${(-b * hand).toFixed(6)}, ${(a * hand).toFixed(6)})); if (u > ${from.toFixed(2)} && u < ${to.toFixed(2)} && v >= 0.0 && v < ${out.toFixed(2)}) discard; }`).join('\n      ')}
      float inside = smoothstep(0.5 - w, 0.5 + w, sd);
      if (inside < 0.01) discard;
      // How much water lies between its face and what is under it, in metres along the line of sight, from the frame before: none, and it is a wall that
      // stands in the water and not water; a little, and the shore shows through.
      float under = 50.0;
      ${R ? '' : `if (mirrorOn > 0.5) {
        // The depth picture says how far off its own dots are, at their middles. So the water's face is asked for there too, and not at this dot: on a slant the two lie metres apart, and the bed
        // of a river came through in bands. One over the distance is a straight slope on the screen, so it can be read off from here.
        vec4 q = mirrorWay * vec4(vW, 1.0); vec2 at = q.xy / q.w * 0.5 + 0.5, n = vec2(textureSize(mirrorDeep, 0)) * mirrorPart.xy, u = dFdx(at), v = dFdy(at), mid = (floor(at * n) + 0.5) / n - at; float one = 1.0 / q.w; vec2 d = vec2(dFdx(one), dFdy(one)); float area = u.x * v.y - u.y * v.x;
        if (abs(area) > 1e-12) one = max(one * 0.5, one + (mid.x * (d.x * v.y - d.y * u.y) + mid.y * (d.y * u.x - d.x * v.x)) / area);
        if (q.w > 0.0 && at.x > 0.0 && at.x < 1.0 && at.y > 0.0 && at.y < 1.0) under = (mirrorPart.w / (textureLod(mirrorDeep, at * mirrorPart.xy, 0.0).r * 2.0 - 1.0 + mirrorPart.z) - 1.0 / one) / ${S.K.toFixed(8)};
      }`}
      // from far off a dot of the depth picture is metres thick, and says nothing about a hand's breadth of water
      float px = length(fwidth(mt)) * 0.7; under = mix(under, 50.0, smoothstep(1.2, 3.5, px)); float deep = smoothstep(0.5, 0.86, sd); inside *= smoothstep(-0.02 * px, 0.06 + mix(0.35, 0.02, smoothstep(0.0, 0.4, deep)) * px, under);
      if (inside < 0.01) discard;
      vec3 seen = textureLod(pic, vP, ${R ? '1.0' : '3.0'}).rgb;             // the water's own colour that day
      // Waves break white along an open coast, and the satellite saw where, as clouds of its ten metre dots. Here each cloud is what it was: rows of breakers that run along the
      // shore, sharp and white where they fall, each leaving a net of foam behind it on the side of the sea. Under it the water has the colour of the sea round about.
      float surf = 0.0, face = 0.0, pale = ${R ? '0.0' : all ? 'max(sh.g, (1.0 - smoothstep(0.5, 0.8, own)) * (1.0 - smoothstep(0.35, 1.0, vEdge.y)))' : 'sh.g'};      // where the picture shows no water, but a dam or its rock, the colour is asked elsewhere
      ${sea && !R ? `{ float lo = min(seen.r, min(seen.g, seen.b)), hi = max(seen.r, max(seen.g, seen.b)), l = dot(seen, vec3(0.3, 0.55, 0.15)), off = (sd - 0.5) * SHORE_M; bool white = l > 0.20 && lo > 0.62 * hi;
        if (sd > 0.5 && (white || off < 24.0)) {
          vec2 n1 = texture2D(normalMap, mt / 230.0 + drift * 0.3).xy - 0.5, n2 = texture2D(normalMap, mat2(-0.32, 0.95, -0.95, -0.32) * mt / 83.0 - drift * 0.4).xy - 0.5; float thick = 0.0;
          if (white) {
            pale = max(pale, smoothstep(0.24, 0.38, l) * smoothstep(0.66, 0.80, lo / hi)); vec3 c = textureLod(pic, spot(mt + n1 * 50.0 + n2 * 22.0), 2.0).rgb;
            float was = lo / hi; lo = min(c.r, min(c.g, c.b)); hi = max(c.r, max(c.g, c.b)); surf = smoothstep(0.20, 0.28, l) * smoothstep(0.62, 0.72, was) * smoothstep(0.26, 0.74, dot(c, vec3(0.3, 0.55, 0.15))) * smoothstep(0.66, 0.86, lo / hi) * (1.0 - sh.g) * openSea(mt); pale = max(pale, smoothstep(0.0, 0.2, surf));          // beside a sea wall it is the wall's own pale stones that the satellite saw
            if (surf > 0.0) {
              // the map of the shore counts only so many metres; further out they are counted from a spot nearer to it
              float out1 = off; if (off > 0.34 * SHORE_M) { float q = 240.0; for (int i = 0; i < 24; i++) { float a = float(i % 8) * 0.7854, far = 60.0 + 60.0 * float(i / 8), s = textureLod(shoreMap, spot(mt + vec2(cos(a), sin(a)) * far), 0.0).r; if (s < 0.985) q = min(q, (s - 0.5) * SHORE_M + far); } out1 = mix(off, q, smoothstep(0.34, 0.47, off / SHORE_M)); }
              float r = 9.0 * log(1.0 + max(0.0, out1 + (n1.x + n1.y) * 45.0 + n2.y * 18.0) / 150.0), row = floor(r), f = r - row, whole = smoothstep(0.30, 0.62, soft(mt / 58.0 + row * 31.7)), next = smoothstep(0.30, 0.62, soft(mt / 58.0 + (row + 1.0) * 31.7));
              thick = surf * (0.24 + 1.5 * pow(1.0 - f, 2.6) * whole); face = smoothstep(0.88, 0.98, f) * next * smoothstep(0.1, 0.5, surf);
            }
          }
          if (off < 24.0) { float reach = 3.5 + 13.0 * runUp(mt); thick = max(thick, (1.0 - off / reach) * (0.62 + 0.62 * soft(mt / 7.0)) * openSea(mt)); }      // the last of each wave runs up the beach of the open sea; a pond or a creek has none
          if (thick > 0.0) {
            // the finer meshes and the bubbles show only where a dot of the screen is finer than they are
            float v = net((mt + n2 * 14.0) / 7.5) * 0.60 + net(mt / 2.6 + 7.0) * 0.40, aa = 0.02 + dotS * 0.16, n3 = 1.0 - smoothstep(0.25, 0.9, dotS), n4 = 1.0 - smoothstep(0.05, 0.25, dotS), n5 = 1.0 - smoothstep(0.012, 0.05, dotS);
            if (n3 > 0.0) v += ((soft(mt * 1.7) - 0.5) * 0.34 + (soft(mt * 4.6 + 3.0) - 0.5) * 0.22) * n3; if (n4 > 0.0) v += (net(mt / 0.42) - 0.38) * 0.42 * n4; if (n5 > 0.0) v += (net(mt / 0.11) - 0.38) * 0.40 * n5;
            float q = thick * 0.78 - v; froth = mix(smoothstep(-aa, aa, q) * (0.50 + 0.50 * smoothstep(0.0, 0.40, q)), clamp(thick * 0.85, 0.0, 1.0), smoothstep(1.5, 5.0, dotS)) * smoothstep(0.0, 0.10, thick);
          }
        } }` : ''}
      ${R ? '' : `if (pale > 0.0) {                                                         // of eight looks round about, those that fall on water count, the darker ones most
        vec4 sum = vec4(0.0); for (int i = 0; i < 8; i++) { float a = float(i) * 0.7854, far = (i & 1) == 0 ? 120.0 : 175.0; vec2 q = spot(mt + vec2(cos(a), sin(a)) * far); vec3 c = textureLod(pic, q, 3.5).rgb; float w = exp(-26.0 * dot(c, vec3(0.3, 0.55, 0.15))) * smoothstep(0.62, 0.8, texture2D(shoreMap, q).r); sum += vec4(c, 1.0) * w; }
        if (sum.a > 1e-6) seen = mix(seen, sum.rgb / sum.a, pale);
      }`}
      ${R ? 'seen = metWet(seen, mt);' : ''}
      // water is blue, green or brown, never violet: that is the camera's, on the darkest ponds
      { float dark = 1.0 - smoothstep(0.03, 0.09, dot(seen, vec3(0.3, 0.55, 0.15))); seen.g = max(seen.g, seen.r * 1.04 * dark); seen.b = min(seen.b, seen.g * mix(4.0, 1.5, dark)); seen.g = max(seen.g, min(seen.r, seen.b) * 1.03); }
      // what comes back out of the water itself is little: most of what an eye sees on it is mirrored
      { float l = dot(seen, vec3(0.3, 0.55, 0.15)); seen = mix(vec3(l), seen, 1.15) * mix(0.62, 0.30, smoothstep(0.05, 0.30, l)); }
      diffuseColor.rgb = mix(seen, mix(seen, diffuseColor.rgb * 0.35, 0.15), deep);
      // Wind draws lanes on open water, long the way it blows and some tens of metres across: a little lighter, a little darker. From the air they are what tells water from paint.
      { vec2 w2 = mat2(0.62, 0.78, -0.78, 0.62) * (mt + (vec2(soft(mt / 310.0), soft(mt / 310.0 + 7.0)) - 0.5) * 130.0); w2 += drift * 60.0; float lanes = (soft(w2 / vec2(620.0, 74.0)) - 0.5) + (soft(w2 / vec2(230.0, 31.0) + 9.0) - 0.5) * 0.6 + (soft(mt / 190.0 + 3.0) - 0.5) * 0.8;
        diffuseColor.rgb *= 1.0 + lanes * 0.26 * smoothstep(0.15, 1.2, dotS) * deep; }
      ${sea && !R ? `// water full of air is paler; before a breaker falls its face stands up, dark and green
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, diffuseColor.rgb + vec3(0.050, 0.062, 0.056), smoothstep(0.0, 0.6, surf)), diffuseColor.rgb * vec3(0.55, 0.66, 0.60), face * 0.8);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.68, 0.675) * (0.76 + 0.24 * soft(mt * 1.3) + 0.16 * soft(mt * 5.1) + 0.08 * soft(mt * 23.0)), froth);` : ''}
      ${falls.length ? `// under an open gate the water is white and full of air, in threads that run the way it runs
      { float fall = 0.0; vec2 q = vec2(0.0); ${falls.map(([x, y, a, b, w, l]) => `{ vec2 d = mt - vec2(${x.toFixed(1)}, ${y.toFixed(1)}); float down = dot(d, vec2(${a.toFixed(4)}, ${b.toFixed(4)})), off = dot(d, vec2(${(-b).toFixed(4)}, ${a.toFixed(4)})), wide = ${(w / 2).toFixed(1)} * (0.86 + 0.34 * down / ${l.toFixed(1)}) + (soft(mt / 11.0) - 0.5) * 7.0, f = (1.0 - smoothstep(0.45, 1.0, abs(off) / wide)) * smoothstep(-7.0, 0.0, down) * (1.0 - smoothstep(0.25, 1.0, down / ${l.toFixed(1)})); if (f > fall) { fall = f; q = vec2(off, down * 0.42); } }`).join(' ')}
        if (fall > 0.0) {
          float aa = 0.03 + dotS * 0.12, v = net((q + (soft(mt / 5.0) - 0.5) * 3.0) / 4.6) * 0.55 + net(q / 1.7 + 7.0) * 0.45; if (dotS < 0.6) v += (net(q / 0.45) - 0.38) * 0.35 * (1.0 - smoothstep(0.1, 0.6, dotS));
          float thick = fall * 1.5, n = thick * 0.80 - v; froth = mix(smoothstep(-aa, aa, n) * (0.45 + 0.55 * smoothstep(0.0, 0.45, n)), clamp(thick * 0.80, 0.0, 1.0), smoothstep(1.2, 4.0, dotS)) * smoothstep(0.0, 0.12, fall);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + vec3(0.135, 0.205, 0.175), smoothstep(0.0, 0.7, fall));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.71, 0.70) * (0.74 + 0.26 * soft(mt * 1.1) + 0.14 * soft(mt * 4.3)), froth);
        } }` : ''}
      // deep water shows nothing of its bed
      diffuseColor.a = inside * mix(0.70, 1.0, deep)${R ? '' : ' * mix(1.0 - exp(-max(under, 0.0) * 1.3), 1.0, max(smoothstep(2.0, 8.0, px), smoothstep(0.0, 0.55, deep)))'};`)
      // real ripples of three sizes; those too fine for a dot of the screen still scatter what is mirrored, each look a little differently
      .replace('#include <normal_fragment_maps>', `
        { float d2 = max(length(dFdx(mt)), length(dFdy(mt))), swell = ${sea && !R ? 'smoothstep(0.35, 0.95, textureLod(shoreMap, vP, 0.0).b)' : sea ? '1.0' : '0.3'}, rough = ${sea && !R ? 'mix(0.9, 2.2, swell)' : sea ? '2.2' : '1.0'}; swell = mix(0.14, 1.0, swell);   // behind walls and on a lake there are ripples, but no long waves
          // no wind blows evenly: it lies in patches some hundred metres wide, and bends the rows of waves, so no eye finds one picture of them laid beside the next
          vec2 t = drift, gust = texture2D(normalMap, mt / 1730.0 + t * 0.13).xy - 0.5, w = mt + (texture2D(normalMap, mt / 1130.0 - t * 0.2).yx - 0.5) * 26.0; float wind = clamp(1.0 + (gust.x + gust.y) * 2.2, 0.5, 1.6);
          vec3 r = ((texture2D(normalMap, w / 190.0 + t).xyz - 0.5) * 0.7 * (1.0 - smoothstep(9.0, 40.0, d2)) + (texture2D(normalMap, mat2(0.6, 0.8, -0.8, 0.6) * w / 47.0 - t * 2.1).xyz - 0.5) * (1.0 - smoothstep(2.0, 12.0, d2))) * swell + (texture2D(normalMap, mat2(0.8, -0.6, 0.6, 0.8) * mt / 9.0 + t * 5.0).xyz - 0.5) * (1.0 - smoothstep(0.3, 2.0, d2)) + (texture2D(normalMap, mat2(-0.28, 0.96, -0.96, -0.28) * mt / 2.3 - t * 9.0).xyz - 0.5) * (1.0 - smoothstep(0.06, 0.5, d2)) * 0.8;
          odd1 = dice(gl_FragCoord.xy, 0.7548777); float odd2 = dice(gl_FragCoord.yx + 37.0, 0.5698403), lost = (0.004 + 0.012 * smoothstep(0.1, 3.0, d2) + 0.010 * smoothstep(3.0, 14.0, d2)) * rough * wind;
          // Far out one dot holds hundreds of waves. Their sum is known, and need not be gathered by chance: the sky a little above the one a smooth sea would show.
          evenly = smoothstep(2.5, 9.0, d2); slack = lost * evenly;
          vec2 stray = lost * (1.0 - evenly) * sqrt(-2.0 * log(max(odd1, 0.03))) * vec2(cos(6.2831853 * odd2), sin(6.2831853 * odd2));
          ${(sea && !R) || falls.length ? 'r *= 1.0 + 3.5 * froth; ' : ''}waveN = normalize(vec3(r.x * 0.065 * rough * wind + stray.x, 1.0, r.y * 0.065 * rough * wind + stray.y)); normal = normalize((viewMatrix * vec4(waveN, 0.0)).xyz); }`)
      .replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nuniform vec2 drift; uniform float sunny;')
      // light spreads in water: a hill's shadow on it is faint, where on land it is dark
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directSpecular *= sunny;
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse = mix(directionalLights[0].color * saturate(dot(normal, directionalLights[0].direction)) * BRDF_Lambert(diffuseColor.rgb), reflectedLight.directDiffuse, 0.5);
        #endif`)
      .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `
        vec3 way = normalize(vW - cameraPosition), back = reflect(way, waveN); float down = clamp(sqrt(max(0.0, -dot(way, waveN)) * max(0.0, -dot(way, waveN)) + slack * slack * 1.6), 0.0, 1.0), F = (0.02 + 0.98 * pow(1.0 - down, 5.0)) * (1.0 - 0.85 * froth);
        back.y = max(back.y, 0.004) + slack * 1.7; back = normalize(back);
        vec3 outgoingLight = totalDiffuse * (1.0 - F) + (evenly < 1.0 ? mix(mirrored(vW, back, length(vW - cameraPosition) * uDot * 5.0 + ${(1.2 * S.K).toFixed(8)}, odd1), skySoft(back), evenly) : skySoft(back)) * F + reflectedLight.directSpecular;
        diffuseColor.a = mix(diffuseColor.a, inside, F);`)
  }
  return named(m, `water ${S.WM} ${sea} ${R ? R.A : ''} ${all} ${falls.join(';')} ${bare.join(';')}`)
}

// A house as houses here are built: painted plaster over a darker plinth, windows set into the wall with a slab of concrete over
// each against sun and rain, a door, now and then a deep porch with a railing, a parapet round a flat roof. The roof takes the
// colour the satellite saw. Which wall has a window where cannot be seen from above: that is drawn, each house by its own dice,
// so no two are the same.
// Windows, porches and slabs are not painted on. For each dot the line of sight is followed into the wall and past the slab, and
// the way to the sun is followed back out, so they have depth, sides and sharp shadows from any side and at any distance.
// `vM` is where on the wall we are, in metres along and up; `rimM` how far in from the roof's edge; `vId` the house's dice: a whole number
// of 1024ths, rounded again on arrival, because the graphics chip hands it to each dot with a trace of error, and one trace
// is enough to give neighbouring dots different windows. `vAl` and `vOut` point along the wall and out of it.
const PAINT = `
  vec3 paintOf(float pick) { return pick < 0.17 ? vec3(0.66, 0.64, 0.60) : pick < 0.30 ? vec3(0.64, 0.555, 0.40) : pick < 0.39 ? vec3(0.62, 0.51, 0.27) : pick < 0.46 ? vec3(0.60, 0.40, 0.34) : pick < 0.54 ? vec3(0.34, 0.48, 0.56) : pick < 0.62 ? vec3(0.40, 0.53, 0.41) : pick < 0.68 ? vec3(0.24, 0.45, 0.43) : pick < 0.73 ? vec3(0.47, 0.42, 0.53) : pick < 0.80 ? vec3(0.50, 0.28, 0.18) : pick < 0.93 ? vec3(0.335, 0.32, 0.29) : vec3(0.30, 0.165, 0.11); }`
const HOUSE = `
  vec3 seen = vTint; float lum = dot(seen, vec3(0.3, 0.55, 0.15)), id = floor(vId * 1024.0 + 0.5) / 1024.0;
  vec3 c; float rough = 0.9; vec2 fm = fwidth(vM) * fine; float dotM = max(fm.x, fm.y);
  if (vRoof > 0.5) {
    float aa = fwidth(rimM) * fine + 0.02, rim = 1.0 - smoothstep(0.32 - aa, 0.32 + aa, rimM), near = 1.0 - smoothstep(0.35, 1.6, aa);
    float shade = (1.0 - smoothstep(0.32, 1.1 + aa, rimM)) * (1.0 - rim), old = hash(vec2(id * 91.0, 3.0));
    vec3 slab = mix(vec3(0.33, 0.31, 0.275), film(seen) * 1.25 + 0.01, 0.62);
    // rain leaves dark tongues of algae where it stands and runs, and every slab has been mended somewhere
    float wet = soft(vRp * 0.38 + id * 91.0) * 0.6 + soft(vRp * 1.7 + id * 31.0) * 0.4;
    slab *= mix(vec3(1.0), ground1(vRp + id * 40.0, 11.0, 6.0) * ground1(vRp * 1.0 + id * 9.0, 8.0, 3.1), grainOn) * mix(1.12, 0.62, smoothstep(0.45, 0.85, wet) * (0.35 + 0.65 * old));
    float crack = abs(soft(vRp * 0.9 + id * 17.0) - 0.5); slab *= 1.0 - 0.35 * (1.0 - smoothstep(0.004, 0.012 + aa * 0.06, crack)) * near * step(0.35, old);
    c = slab * mix(1.0, mix(1.0 - 0.30 * shade, 1.18, rim), near);
  } else {
    float pick = fract(id * 17.31), pick2 = fract(id * 53.7), raw = step(0.80, pick);
    vec3 paint = paintOf(pick);
    if (vTall > 7.5) {
      // flats, hostels and offices are painted more soberly than a family's house: white, cream, grey, sometimes brick, with a darker upright band here and there
      raw = 0.0; float calm = fract(id * 7.93); paint = calm < 0.36 ? vec3(0.62, 0.605, 0.57) : calm < 0.62 ? vec3(0.585, 0.54, 0.455) : calm < 0.80 ? vec3(0.49, 0.485, 0.465) : calm < 0.92 ? vec3(0.53, 0.475, 0.385) : vec3(0.40, 0.235, 0.165);
      paint *= mix(1.0, 0.66, step(0.76, hash(vec2(floor(vM.x / 3.3), 9.0) + id * 57.0))) * (1.0 + 0.07 * step(fract(vM.y / 3.2), 0.07));
    }
    vec3 trim = raw > 0.5 ? paint * 0.8 : pick2 < 0.35 ? vec3(0.62, 0.60, 0.56) : pick2 < 0.6 ? paint * 0.55 : pick2 < 0.8 ? vec3(0.40, 0.20, 0.12) : paint * 1.15;
    // sun and rain take the colour out of a wall from the top, damp from the foot
    float g0 = dot(paint, vec3(0.3, 0.55, 0.15)); paint = mix(paint, vec3(g0) * vec3(1.03, 1.0, 0.94), 0.22 + 0.25 * pick2);
    if (pick >= 0.93) { vec2 q = vM / vec2(0.24, 0.085); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 j = abs(fract(q) - 0.5), w0 = vec2(0.045, 0.10) + fm / vec2(0.24, 0.085); float m = max(smoothstep(0.5 - w0.x, 0.5, j.x), smoothstep(0.5 - w0.y, 0.5, j.y)) * (1.0 - smoothstep(0.02, 0.07, dotM)); paint = mix(paint * (0.78 + 0.44 * hash(floor(q))), vec3(0.34, 0.32, 0.29), m); }
    paint *= mix(vec3(1.0), ground1(vM + id * 60.0, 11.0, 4.4) * ground1(vM + id * 23.0, 11.0, 1.3), 0.9 * grainOn);
    float stain = soft(vec2(vM.x * 1.1 + id * 50.0, vM.y * 0.10)) * 0.6 + soft(vec2(vM.x * 4.3 + id * 20.0, vM.y * 0.25)) * 0.4;
    paint *= 1.0 - 0.38 * smoothstep(0.45, 0.9, stain) * (0.35 + 0.65 * smoothstep(vTall * 0.35, vTall, vM.y));
    paint = mix(paint, vec3(0.20, 0.185, 0.15), 0.55 * smoothstep(0.62, 0.30, vM.y + 0.5 * soft(vec2(vM.x * 1.3 + id * 9.0, 1.0))) * (1.0 - smoothstep(0.4, 1.4, dotM)));
    const vec2 cell = vec2(3.3, 3.2); vec2 e = fm * 0.6 + 0.004;
    float show = (1.0 - smoothstep(0.35, 1.5, dotM)) * step(2.5, vTall), high = step(12.9, vTall);                  // flats repeat floor by floor; a house does as it likes
    vec3 toEye = normalize(vViewPosition), sunV = SUNV; vec3 al = normalize(vAl), ou = normalize(vOut), up = normalize(vUpV);
    // the line of sight, and the way to the sun, in metres along and up the wall for each metre out of it
    vec3 V = vec3(dot(toEye, al), dot(toEye, up), max(0.06, dot(toEye, ou))), L = vec3(dot(sunV, al), dot(sunV, up), dot(sunV, ou)); vec2 r = clamp(V.xy / V.z, vec2(-7.0), vec2(7.0));
    #define DICE(k) float d = mix(hash(k + id * 313.0), 0.34 + 0.64 * hash(vec2(k.x, 3.0) + id * 313.0), high), d2 = mix(hash(k * 1.7 + id * 131.0), hash(vec2(k.x, 5.0) + id * 131.0), high), top = step(vTall - 0.55, (k.y + 1.0) * cell.y - 0.9), open = step(0.30, d) * (1.0 - top), wide = 0.45 + 0.35 * d2, door = step(k.y, 0.5) * step(0.80, d), deep = step(0.5, k.y) * step(0.84, d);
    vec3 w = paint; float inner = 0.0;
    if (show > 0.0) {
      vec2 g = vM / cell, k = floor(g), f = (g - k) * cell; { DICE(k)
        // the opening in this piece of wall, and how deep it goes
        vec4 hole = deep > 0.5 ? vec4(0.35, 2.95, 0.12, 2.55) : door > 0.5 ? vec4(1.10, 2.20, 0.0, 2.1) : vec4(1.65 - wide, 1.65 + wide, 0.95, 2.15); float D = deep > 0.5 ? 1.35 : 0.15;
        if (open > 0.5) {
          vec4 fr = hole + vec4(-0.09, 0.09, deep > 0.5 || door > 0.5 ? 0.0 : -0.09, 0.09);
          float in1 = smoothstep(hole.x - e.x, hole.x + e.x, f.x) * (1.0 - smoothstep(hole.y - e.x, hole.y + e.x, f.x)) * smoothstep(hole.z - e.y, hole.z + e.y, f.y) * (1.0 - smoothstep(hole.w - e.y, hole.w + e.y, f.y));
          float band = smoothstep(fr.x - e.x, fr.x + e.x, f.x) * (1.0 - smoothstep(fr.y - e.x, fr.y + e.x, f.x)) * smoothstep(fr.z - e.y, fr.z + e.y, f.y) * (1.0 - smoothstep(fr.w - e.y, fr.w + e.y, f.y));
          w = mix(w, trim, band * (1.0 - in1));
          if (in1 > 0.0) {
            // where the line of sight ends: on the back of the opening, or before it on one of its sides
            vec2 to = vec2(r.x > 0.0 ? f.x - hole.x : hole.y - f.x, r.y > 0.0 ? f.y - hole.z : hole.w - f.y) / max(abs(r), vec2(1e-3)); float s = min(D, min(to.x, to.y)); vec2 at = f - r * s; vec3 q; float lit = 1.0;
            if (s < D - 1e-4) { q = paint * 0.95; wallN = to.x < to.y ? vec3(sign(r.x), 0.0, 0.0) : vec3(0.0, sign(r.y), 0.0); inner = 0.30 + 0.35 * s / D; }
            else if (deep > 0.5) { q = paint * 0.9; inner = 0.55; vec4 dr = vec4(1.2, 2.1, 0.12, 2.15); float dd = smoothstep(dr.x - e.x, dr.x + e.x, at.x) * (1.0 - smoothstep(dr.y - e.x, dr.y + e.x, at.x)) * (1.0 - smoothstep(dr.w - e.y, dr.w + e.y, at.y)); q = mix(q, vec3(0.13, 0.075, 0.045), dd); }
            else if (door > 0.5) { q = mix(vec3(0.15, 0.085, 0.05), d2 < 0.35 ? vec3(0.10, 0.20, 0.24) : vec3(0.22, 0.13, 0.07), 0.6); vec2 pq = abs(fract((at - vec2(1.10, 0.10)) / vec2(0.55, 0.98)) - 0.5) * vec2(0.55, 0.98); q *= 1.0 - 0.45 * (smoothstep(0.17, 0.19, pq.x) + smoothstep(0.38, 0.40, pq.y)) * 0.5 * (1.0 - smoothstep(0.02, 0.08, dotM)); inner = 0.2; }
            else {
              // panes behind iron bars; some stand open on a dark room, some have a curtain
              vec2 pane = vec2((at.x - 1.65) / max(0.45, wide), (at.y - 0.95) / 1.2); float bar = max(1.0 - smoothstep(0.018, 0.018 + e.x, abs(abs(at.x - 1.65) - wide * 0.0)), 1.0 - smoothstep(0.02, 0.02 + e.y, abs(at.y - 1.72)));
              vec3 room = mix(vec3(0.018, 0.02, 0.022), d2 > 0.6 ? vec3(0.34, 0.27, 0.17) * (0.7 + 0.3 * sin(at.x * 42.0)) : vec3(0.05, 0.055, 0.06), smoothstep(0.35, 0.9, pane.y) * 0.7);
              q = room; glass = (1.0 - bar) * step(0.25, d2); float iron = max(1.0 - smoothstep(0.007, 0.007 + e.x, abs(fract((at.x - 1.65) / 0.115) - 0.5) * 0.115), 1.0 - smoothstep(0.008, 0.008 + e.y, abs(fract((at.y - 0.95) / 0.40) - 0.5) * 0.40)) * (1.0 - smoothstep(0.012, 0.045, dotM));
              q = mix(q, vec3(0.16, 0.095, 0.055), bar); q = mix(q, vec3(0.10, 0.10, 0.105), iron); glass *= 1.0 - iron; rough = 0.25; inner = 0.25;
            }
            if (deep > 0.5) { float rail = step(f.y, 1.12) * max(smoothstep(1.04, 1.06, f.y), mix(0.34, step(0.62, fract(f.x / 0.13)), 1.0 - smoothstep(0.02, 0.07, fm.x))); if (rail > 0.0) { q = mix(q, trim * 0.9, rail); inner *= 1.0 - rail; lit = rail; s = mix(s, 0.0, rail); } }
            // the sun reaches this spot only through the opening
            if (L.z > 0.0) { vec2 out1 = at + L.xy / max(L.z, 0.05) * s; vec2 es = e + 0.01; lit = max(lit * step(0.99, 1.0 - s / D * 0.999 + 0.0) , smoothstep(hole.x - es.x, hole.x + es.x, out1.x) * (1.0 - smoothstep(hole.y - es.x, hole.y + es.x, out1.x)) * smoothstep(hole.z - es.y, hole.z + es.y, out1.y) * (1.0 - smoothstep(hole.w - es.y, hole.w + es.y, out1.y))); wallSun = mix(1.0, lit, in1); }
            w = mix(w, q, in1); glass *= in1; inner *= in1; if (in1 < 0.5) wallN = vec3(0.0, 0.0, 1.0);
          }
        }
      }
      // the slab over a window or a door, 55 centimetres out from the wall: its shadow, and the slab itself where it stands before the wall
      const float OUT = 0.55, TH = 0.09;
      if (L.z > 0.02) { float away = (2.34 - f.y) * L.z / max(L.y, 0.05); if (away > 0.0 && away < 3.0) { vec2 pq = vM + vec2(L.x / L.z * away, 0.0); vec2 k2 = vec2(floor(pq.x / cell.x), k.y); DICE(k2) float x = pq.x - k2.x * cell.x; float in2 = open * (1.0 - deep) * smoothstep(1.65 - wide - 0.27, 1.65 - wide - 0.23, x) * (1.0 - smoothstep(1.65 + wide + 0.23, 1.65 + wide + 0.27, x)) * (1.0 - smoothstep(OUT - 0.02 - e.y, OUT + 0.02 + e.y, away)); wallSun *= 1.0 - in2; } }
      { float s = r.y > 0.0 ? (2.34 + TH - f.y) / r.y : r.y < 0.0 ? (2.34 - f.y) / r.y : -1.0; vec2 front = f + r * OUT; vec2 k2 = vec2(floor((vM.x + r.x * (s > 0.0 && s < OUT ? s : OUT)) / cell.x), k.y);
        // from above its top is seen, from below its underside; and its narrow front edge from anywhere
        DICE(k2) if (open * (1.0 - deep) > 0.5) {
          float has = step(0.0, s) * step(s, OUT), x = vM.x + r.x * s - k2.x * cell.x, x2 = vM.x + r.x * OUT - k2.x * cell.x; vec2 lim = vec2(1.65 - wide - 0.25, 1.65 + wide + 0.25);
          has *= smoothstep(lim.x - e.x, lim.x + e.x, x) * (1.0 - smoothstep(lim.y - e.x, lim.y + e.x, x));
          float edge = smoothstep(2.34 - e.y, 2.34 + e.y, front.y) * (1.0 - smoothstep(2.34 + TH - e.y, 2.34 + TH + e.y, front.y)) * smoothstep(lim.x - e.x, lim.x + e.x, x2) * (1.0 - smoothstep(lim.y - e.x, lim.y + e.x, x2));
          if (has > 0.0) { w = mix(w, mix(trim, vec3(0.30, 0.285, 0.25), 0.5), has); inner = mix(inner, r.y > 0.0 ? 0.0 : 0.35, has); glass *= 1.0 - has; if (has > 0.5) { wallN = vec3(0.0, r.y > 0.0 ? 1.0 : -1.0, 0.0); wallSun = 1.0; } }
          if (edge > 0.0) { w = mix(w, trim, edge); inner *= 1.0 - edge; glass *= 1.0 - edge; if (edge > 0.5) { wallN = vec3(0.0, 0.0, 1.0); wallSun = 1.0; } }
        }
      }
    }
    vec3 flatOne = mix(paint, paint * 0.62, 0.30 * step(2.5, vTall));                      // the same wall, too far off to show a window
    c = mix(flatOne, w * (1.0 - inner), show); wallSun = mix(1.0, wallSun, show); glass *= show;
    c *= mix(0.78, 1.0, smoothstep(0.0, 0.45, vM.y)) * mix(0.92, 1.0, smoothstep(0.5, 2.6, vM.y));
    rough = mix(0.92, rough, show);
    if (vBig > 0.5) {
      // a hall in a factory yard or a port: ribbed sheet from the ground to the eaves, a rolling door here and there
      glass = 0.0; wallSun = 1.0; wallN = vec3(0.0, 0.0, 1.0);
      float rib = abs(fract(vM.x / 0.9) - 0.5) * 2.0, near = 1.0 - smoothstep(0.10, 0.34, fm.x), bay = floor(vM.x / 24.0), bx = vM.x - bay * 24.0, bd = hash(vec2(bay, id * 57.0));
      c = mix(vec3(0.47, 0.485, 0.48), vec3(0.36, 0.43, 0.49), step(0.62, id)) * (0.82 + 0.3 * fract(id * 5.7)) * (1.0 + (rib - 0.5) * 0.24 * near) * mix(vec3(1.0), ground1(vM, 11.0, 26.0) * ground1(vM + 9.0, 11.0, 7.0), 0.8 * grainOn);
      float gateIn = step(0.45, bd) * step(6.5, vTall) * smoothstep(8.0 - e.x, 8.0 + e.x, bx) * (1.0 - smoothstep(13.0 - e.x, 13.0 + e.x, bx)) * (1.0 - smoothstep(4.8 - e.y, 4.8 + e.y, vM.y));
      c = mix(c, vec3(0.20, 0.215, 0.225) * (0.9 + 0.2 * step(0.5, fract(vM.y / 0.35)) * (1.0 - smoothstep(0.08, 0.3, fm.y))), gateIn); c *= mix(0.66, 1.0, smoothstep(0.0, 0.7, vM.y)); rough = 0.75;
    }
  }
  diffuseColor.rgb = c;`
/** What the wall's own depth changes in the light: which way the piece of it faces that is seen, whether the sun reaches it, and what its panes mirror. */
const facade = (sh: { vertexShader: string; fragmentShader: string }) => {
  const C = THREE.ShaderChunk
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vAl, vOut, vUpV; vec3 wallN = vec3(0.0, 0.0, 1.0); float wallSun = 1.0, glass = 0.0;\n${PAINT}`)
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (vRoof < 0.5 && wallN.z < 0.5) normal = normalize(normalize(vAl) * wallN.x + normalize(vUpV) * wallN.y + normalize(vOut) * wallN.z);')
    .replace('#include <lights_fragment_begin>', C.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= wallSun;'))
    .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', `vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;
      if (glass > 0.0) { vec3 bk = reflect(-normalize(vViewPosition), normalize(vOut)); float u = dot(bk, normalize(vUpV)), F = 0.05 + 0.95 * pow(1.0 - clamp(dot(normalize(vViewPosition), normalize(vOut)), 0.0, 1.0), 5.0); outgoingLight += glass * F * 2.2 * mix(vec3(0.20, 0.19, 0.16), mix(vec3(0.60, 0.68, 0.76), vec3(0.20, 0.34, 0.58), clamp(u * 1.4, 0.0, 1.0)), smoothstep(-0.08, 0.06, u)); }`)
}
const SUNV = '#define SUNV directionalLights[0].direction'
const HOUSE_VARY = 'varying vec2 vM; varying float vRoof; varying float vTall; varying float vId; varying vec3 vTint; varying vec2 vRp; varying float vBig;'

/** How large this copy of the box is, in metres; and how a roof lies behind its rim: a little in from the wall and a little down. */
const DIM = (S: Shared) => `vec3 dim = vec3(length(instanceMatrix[0].xyz) / ${S.K.toFixed(8)}, length(instanceMatrix[1].xyz) / ${S.V.toFixed(8)}, length(instanceMatrix[2].xyz) / ${S.K.toFixed(8)});`
const RIM = 'float lip = min(0.85, (dim.y - 0.6) * 0.167); transformed.xz -= sign(boxAt.xz) * inset.x * 0.24 / dim.xz; transformed.y -= inset.y * lip / dim.y;'

/** Buildings drawn as many copies of one box, each at its real place, size and turn. */
export function homesLook(S: Shared, industry = false) {
  // the box has no underside, so its shadow is cast by the faces the sun sees
  const m = new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, envMapIntensity: 0.6, shadowSide: THREE.FrontSide })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { pic: { value: S.pic }, grain: S.grain, grainOn: S.grainOn, fine: S.fine })
    facade(sh); head(sh, `${HOUSE_VARY} varying vec2 vRh; varying vec3 vAl, vOut, vUpV; uniform sampler2D pic; attribute vec2 aIn;`, `${HOUSE_VARY} varying vec2 vRh; ${GRAIN}`)
    // A wall marked with a number below nought turns to the reader (`seenBox` in place.ts). -1: one of two, which goes half way
    // round the house when he stands on its other side. -2: the only one, which goes where the most of a wall is to be seen.
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', `vec3 boxAt = position, objectNormal = normal;
      if (aIn.x < 0.0) {
        vec3 eye = cameraPosition - instanceMatrix[3].xyz; vec2 side = vec2(dot(eye, instanceMatrix[0].xyz), dot(eye, instanceMatrix[2].xyz));      // which way he stands, times how wide and deep the house is
        vec2 wide = vec2(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz));
        if (aIn.x < -1.5 && abs(side.y) * wide.x > abs(side.x) * wide.y) { boxAt.xz = vec2(-boxAt.z, boxAt.x); objectNormal.xz = vec2(-objectNormal.z, objectNormal.x); }
        if ((abs(objectNormal.x) > 0.5 ? side.x : side.y) < 0.0) { boxAt.xz = -boxAt.xz; objectNormal.xz = -objectNormal.xz; }
      }
      vec3 boxUp = objectNormal; vec2 inset = max(aIn, vec2(0.0));`)
      .replace('#include <begin_vertex>', `vec3 transformed = boxAt; ${DIM(S)}
      vRoof = step(0.5, boxUp.y); vTall = dim.y; vId = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(1271.3, 3117.7))) * 4375.5) * 1024.0) / 1024.0;
      vM = vec2((abs(boxUp.x) > 0.5 ? boxAt.z * dim.z + 400.0 : boxAt.x * dim.x) + 200.0 + boxUp.x * 50.0 + boxUp.z * 90.0, boxAt.y * dim.y - 0.6);
      vTint = textureLod(pic, vec2(instanceMatrix[3].x / 16.0 + 0.5, instanceMatrix[3].z / 12.0 + 0.5), 1.0).rgb;
      vRh = dim.xz * 0.5; vBig = ${industry ? 'step(420.0, dim.x * dim.z)' : '0.0'};
      ${RIM} vRp = transformed.xz * dim.xz; vM.y -= inset.y * lip;
      { mat3 im = mat3(instanceMatrix); vAl = normalize(normalMatrix * (im * (abs(boxUp.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)))); vOut = normalize(normalMatrix * (im * vec3(boxUp.x / dim.x / dim.x, 0.0, boxUp.z / dim.z / dim.z))); vUpV = normalize(normalMatrix * vec3(0.0, 1.0, 0.0)); }`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `vec2 rq = vRh - abs(vRp); float rimM = min(rq.x, rq.y);\n${SUNV}\n${HOUSE}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
  }
  return named(m, `homes ${S.WM} ${industry}`)
}
/** What houses with a rim throw their shadow with. Their roofs lie behind the rim here as well: thrown with the plain box, each
 *  roof stood in the shade of a lid that is not there, and showed it as a pattern of dots. */
export function homesShade(S: Shared) {
  const m = new THREE.MeshDepthMaterial()
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aIn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{ vec3 boxAt = position; vec2 inset = aIn; ${DIM(S)} ${RIM} }`)
  }
  return named(m, `homes shade ${S.WM}`)
}

/** A roof with a ridge: burnt tiles, cement sheet or painted steel, as small houses and long sheds have here. One shape, many copies:
 *  x runs along the ridge, z down to the eaves on both sides. Which of the three a house has is drawn, like its windows. */
export function ridgeLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.6, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { pic: { value: S.pic }, grain: S.grain, grainOn: S.grainOn, fine: S.fine })
    head(sh, 'varying vec2 vS; varying float vId, vGable, vLong; varying vec3 vTint, vRun; uniform sampler2D pic; attribute float aGable;', `varying vec2 vS; varying float vId, vGable, vLong; varying vec3 vTint, vRun; ${GRAIN}\n${PAINT}\nfloat wave = 0.0;`)
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      ${DIM(S)} float slope = length(vec2(dim.y, dim.z * 0.5)); vS = vec2(position.x * dim.x, aGable > 0.5 ? position.y * dim.y : abs(position.z) * 2.0 * slope); vGable = aGable; vLong = dim.x;
      vId = floor(fract(sin(dot(instanceMatrix[3].xz, vec2(1271.3, 3117.7))) * 4375.5) * 1024.0) / 1024.0; vRun = normalize(normalMatrix * (mat3(instanceMatrix) * vec3(1.0, 0.0, 0.0)));
      vTint = textureLod(pic, vec2(instanceMatrix[3].x / 16.0 + 0.5, instanceMatrix[3].z / 12.0 + 0.5), 1.0).rgb;`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      float id = floor(vId * 1024.0 + 0.5) / 1024.0, sort = fract(id * 29.3), hue = fract(id * 71.9); vec2 fm = fwidth(vS) * fine; float dotM = max(fm.x, fm.y), near = 1.0 - smoothstep(0.05, 0.16, fm.x); vec3 c; float rough = 0.85, shed = step(24.0, vLong);
      vec3 wear = mix(vec3(1.0), ground1(vS + id * 37.0, 11.0, 5.0) * ground1(vS + id * 11.0, 8.0, 2.2), grainOn); float old = soft(vec2(vS.x * 0.9 + id * 40.0, vS.y * 0.22)) * 0.6 + soft(vS * vec2(3.1, 0.7) + id * 13.0) * 0.4;
      if (vGable > 0.5) { c = paintOf(fract(id * 17.31)) * 0.9; float g0 = dot(c, vec3(0.3, 0.55, 0.15)); c = mix(c, vec3(g0), 0.3) * wear * (1.0 - 0.25 * smoothstep(0.5, 0.9, old)); }
      else if (shed < 0.5 && sort < 0.42) {
        // country tiles, course over course, each burnt a little differently and blackened by years of rain
        vec2 q = vS / vec2(0.24, 0.29); q.x += 0.5 * mod(floor(q.y), 2.0); vec2 k = floor(q), f = fract(q); float n1 = 1.0 - smoothstep(0.06, 0.22, dotM);
        c = mix(vec3(0.33, 0.135, 0.075), vec3(0.25, 0.125, 0.085), hue) * mix(1.0, 0.72 + 0.56 * hash(k + id * 9.0), n1); c = mix(c, vec3(0.055, 0.05, 0.045), 0.62 * smoothstep(0.42, 0.82, old)); c *= wear;
        c *= 1.0 - 0.45 * n1 * (1.0 - smoothstep(0.0, 0.16, f.y)); wave = cos((f.x - 0.5) * 6.2831853) * 0.42 * near;
      } else {
        float steel = max(shed, step(0.80, sort)), pitch = steel > 0.5 ? 0.20 : 0.146;
        c = steel > 0.5 ? (hue < 0.34 ? vec3(0.13, 0.245, 0.38) : hue < 0.80 ? vec3(0.47, 0.48, 0.47) : hue < 0.90 ? vec3(0.15, 0.29, 0.21) : vec3(0.36, 0.17, 0.12)) : vec3(0.36, 0.35, 0.325);
        c = mix(c, film(vTint) * 1.2, steel > 0.5 ? 0.45 : 0.25); c *= wear * mix(1.0, 0.55, smoothstep(0.45, 0.9, old) * (steel > 0.5 ? 0.35 : 0.85)); if (steel > 0.5) c = mix(c, vec3(0.20, 0.095, 0.05), 0.5 * smoothstep(0.72, 0.95, old));
        wave = sin(vS.x / pitch * 6.2831853) * (steel > 0.5 ? 0.30 : 0.45) * near; rough = steel > 0.5 ? 0.45 : 0.9;
        float lap = abs(fract(vS.x / 0.95) - 0.5) * 0.95; c *= 1.0 - 0.18 * smoothstep(0.455, 0.475, lap) * near; c *= 1.0 - 0.25 * (1.0 - smoothstep(0.02, 0.05 + fm.y, abs(fract(vS.y / 1.75) - 0.5) * 1.75)) * near;
      }
      diffuseColor.rgb = c;`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (wave != 0.0) normal = normalize(normal + normalize(vRun) * wave);')
  }
  return named(m, `ridge ${S.WM}`)
}

/** Buildings with a shape of their own, joined into one mesh. */
export function shapesLook(S: Shared, industry = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.65 })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { pic: { value: S.pic }, grain: S.grain, grainOn: S.grainOn, fine: S.fine })
    facade(sh); head(sh, `${HOUSE_VARY} varying float vRim; varying vec3 vAl, vOut, vUpV; uniform sampler2D pic; attribute vec4 aWall; attribute vec2 aSpot;`, `${HOUSE_VARY} varying float vRim; ${GRAIN}`)
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vM = aWall.xy; vTall = aWall.z; vRoof = step(0.5, normal.y); vRim = aWall.w; vRp = position.xz / ${S.K.toFixed(8)}; vId = floor(fract(sin(dot(aSpot, vec2(1271.3, 3117.7))) * 4375.5) * 1024.0) / 1024.0;
      vTint = textureLod(pic, aSpot, 1.0).rgb; vBig = ${industry ? '1.0' : '0.0'}; vOut = normalize(normalMatrix * normal); vAl = normalize(normalMatrix * vec3(-normal.z, 0.0, normal.x)); vUpV = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `float rimM = vRim;\n${SUNV}\n${HOUSE}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
  }
  return named(m, `shapes ${S.WM} ${industry}`)
}

/** How far a road's sandy shoulder reaches past its tar, in metres, by its kind. */
export const VERGE = [1.8, 1.8, 1.6, 1.5, 1.3, 1.1, 1.0, 0.9, 0.7, 0.9, 1.2]
/** Roads at their real width. Seen from far a road is thinner than a screen dot: it is then drawn one dot wide and
 *  as faint as its true width, so it never breaks into dashes. Close by, tar has broken edges, patches where it was mended, two paths
 *  worn by wheels, and a shoulder of sand and gravel that runs out into the land. */
export function roadsLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, envMapIntensity: 0.45, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.pic = { value: S.pic }; sh.uniforms.uDot = S.dot; sh.uniforms.uK = { value: S.K }; sh.uniforms.grain = S.grain; sh.uniforms.grainOn = S.grainOn; sh.uniforms.fine = S.fine
    head(sh, 'attribute vec4 aRoad; attribute vec4 aSide; attribute float aEnd; varying vec3 vR; varying float vThin, vEnd; varying float vHw; varying vec2 vAt; uniform float uDot; uniform float uK;',
      `varying vec3 vR; varying float vThin, vEnd; varying float vHw; varying vec2 vAt; uniform sampler2D pic; vec2 rise = vec2(0.0), onRoad; ${GRAIN}\n${BUMP}`)
    // aRoad: metres along, side of the line (-1 or 1), half width in metres, kind. aSide: which way is across, how much higher the land lies at this edge, and the shoulder's width
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float away = length((modelViewMatrix * vec4(position, 1.0)).xyz);
      float hw = aRoad.z * uK, least = away * uDot * 0.62, use = max(hw + aSide.w * uK, least);
      transformed.xz += aSide.xy * aRoad.y * use; transformed.y += aSide.z;
      vThin = clamp(hw / max(hw, least), 0.0, 1.0); vHw = aRoad.z; vEnd = aEnd; vR = vec3(aRoad.x, aRoad.y * use / uK, aRoad.w); vAt = vec2(position.x / 16.0 + 0.5, position.z / 12.0 + 0.5);`)
      // the land's own bumps, coarser than a road's, are not to hide it: it is drawn as if a little nearer than it lies
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 fore = projectionMatrix * viewMatrix * vec4(transformed + normalize(cameraPosition - transformed) * (0.45 * uK + away * 0.004), 1.0); if (fore.w > 0.0) gl_Position.z = fore.z / fore.w * gl_Position.w; }`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 seen = textureLod(pic, vAt, 1.0).rgb;
      float k = vR.z, across = vR.y, along = vR.x, side = abs(across);
      float major = 1.0 - step(4.5, k), rail = step(8.5, k) * step(k, 9.5), track = step(7.5, k) * (1.0 - rail);       // track: bare earth, also a highway still being built
      float fa = fwidth(across) * fine, fl = fwidth(along) * fine, near = (1.0 - smoothstep(0.30, 1.1, fa)) * vThin, dotM = max(min(fa, fl), max(fa, fl) / 12.0); onRoad = vec2(along, across);
      vec3 land = film(seen) * vec3(1.10, 1.06, 1.0) + 0.012, tar = mix(vec3(0.150, 0.146, 0.140), vec3(0.098, 0.098, 0.100), major * (1.0 - step(3.5, k)));
      vec3 c = mix(mix(tar, land, 0.22), land * 1.08, track); c = mix(c, vec3(0.13, 0.115, 0.10), rail);
      float cover = 1.0 - smoothstep(vHw - fa, vHw + fa, side);
      if (near > 0.01) {
        vec3 grit = mix(vec3(1.0), ground1(onRoad, 4.0, 4.0) * ground1(onRoad + 5.0, 0.0, 17.0), grainOn);
        if (track < 0.5 && rail < 0.5) {
          vec3 stone = mix(vec3(1.0), ground1(onRoad, 10.0, 2.6), grainOn), c1 = c;
          // no two stretches were laid in the same year, and holes were filled one by one
          float yr = hash(vec2(floor(along / 137.0), k)); vec2 cell = vec2(floor(along / 11.0), step(0.0, across)); float h = hash(cell + k), px = fract(along / 11.0) * 11.0, py = side / vHw; vec4 pt = vec4(1.0 + 4.0 * hash(cell + 3.0), 0.0, 0.12 + 0.4 * hash(cell + 5.0), 0.0); pt.y = pt.x + 0.7 + 3.4 * hash(cell + 7.0); pt.w = pt.z + 0.22 + 0.3 * hash(cell + 9.0);
          vec2 wob = vec2(soft(onRoad * 1.9), soft(onRoad.yx * 1.9 + 7.0)) * 0.16; float pat = step(0.62, h) * smoothstep(pt.x - fl, pt.x + fl, px + wob.x) * (1.0 - smoothstep(pt.y - fl, pt.y + fl, px + wob.x)) * smoothstep(pt.z - fa / vHw, pt.z + fa / vHw, py + wob.y / vHw) * (1.0 - smoothstep(pt.w - fa / vHw, pt.w + fa / vHw, py + wob.y / vHw));
          c1 *= mix(0.86, 1.18, yr) * mix(1.0, mix(0.62, 0.80, hash(cell + 11.0)), pat);
          float wheel = 1.0 - smoothstep(0.25, 0.75, abs(side - vHw * (vHw > 3.2 ? 0.52 : 0.42))); c1 *= 1.0 - 0.13 * wheel;
          float crack = abs(soft(onRoad * vec2(0.55, 1.1) + 40.0 * yr) - 0.5); c1 *= 1.0 - 0.5 * (1.0 - smoothstep(0.004, 0.012 + dotM * 0.5, crack)) * step(0.45, yr) * (1.0 - smoothstep(0.03, 0.14, dotM));
          c1 *= stone * mix(vec3(1.0), ground1(onRoad, 11.0, 23.0), 0.7 * grainOn);
          // dust: blown in from the sides, least where wheels run
          float blown = smoothstep(vHw - 1.5, vHw + 0.1, side + 0.9 * soft(onRoad * vec2(0.30, 0.9)) - 0.35) * 0.75 + 0.16 * soft(onRoad * vec2(0.12, 0.5)) * (1.0 - wheel); c1 = mix(c1, land * grit * 0.95, clamp(blown, 0.0, 0.9));
          float edge = vHw - 0.10 - 0.42 * soft(onRoad * vec2(0.6, 0.2)) * (0.4 + 0.6 * soft(vec2(along * 3.1, k))), on = 1.0 - smoothstep(edge - fa, edge + fa, side);
          float verge = max(0.3, abs(vR.y) > 0.0 ? 1.0 : 0.3); vec3 shoulder = land * grit * mix(1.12, 0.98, soft(onRoad * 0.7));
          shoulder *= 1.0 - 0.35 * (1.0 - smoothstep(edge, edge + 0.16, side)) * (1.0 - smoothstep(0.05, 0.2, dotM));                       // the small step down from the tar
          c = mix(c, mix(shoulder, c1, on), near); cover = mix(cover, max(on, (1.0 - smoothstep(0.15, 1.0, (side - edge) / max(0.4, vHw * 0.12 + 0.9) + 0.7 * (soft(onRoad * vec2(0.5, 1.3)) - 0.5))) * 0.95), near);
          if (dotM < 0.3) rise = climb(onRoad, on > 0.5 ? 10.0 : 4.0, on > 0.5 ? 2.6 : 4.0, dotM) * mix(0.02, 0.006, on);
          if (k < 3.5) {
            float worn = 0.55 + 0.45 * smoothstep(0.35, 0.6, soft(onRoad * vec2(1.3, 6.0))), f2 = 1.0 - smoothstep(1.2, 4.0, fl), dash = mix(0.34, smoothstep(0.0, 0.01 + fl / 9.0, fract(along / 9.0)) * (1.0 - smoothstep(0.34, 0.35 + fl / 9.0, fract(along / 9.0))), f2);
            float mark = (1.0 - smoothstep(0.05, 0.05 + fa, side)) * dash; if (k < 1.5) mark = max(mark, 1.0 - smoothstep(0.05, 0.05 + fa, abs(side - vHw + 0.65)));
            c = mix(c, vec3(0.60, 0.59, 0.55), mark * worn * near * on * 0.85);
          }
        } else if (track > 0.5) {
          // two ruts, and the grass and stones left standing between them
          float rut = 1.0 - smoothstep(0.18, 0.55, abs(side - 0.78 + 0.18 * (soft(onRoad * vec2(0.21, 0.0)) - 0.5)));
          c = land * grit * mix(0.92, 1.16, rut); cover = mix(cover, (0.25 + 0.7 * rut) * (1.0 - smoothstep(vHw - 0.5, vHw + 0.3, side + 0.5 * soft(onRoad * 1.7))), near); if (dotM < 0.3) rise = climb(onRoad, 4.0, 4.0, dotM) * 0.03;
        } else {
          float s = step(0.45, fract(along / 1.3)) * (1.0 - smoothstep(1.35, 1.35 + fa, side)), r = 1.0 - smoothstep(0.05, 0.05 + fa, abs(side - 0.84));
          c = mix(mix(c * grit * 1.2, vec3(0.30, 0.28, 0.255), s * 0.6 * (1.0 - smoothstep(0.3, 0.9, fl))), vec3(0.34, 0.31, 0.29), r * near);
        }
      }
      diffuseColor.rgb = c; diffuseColor.a = mix(0.34, 0.96, smoothstep(0.0, 0.9, vThin)) * mix(cover, 1.0, step(vThin, 0.98) * (1.0 - near));
      // where the map stops a road, it does not stop as if cut with a knife: it is lost in the sand
      if (vEnd < 14.0) diffuseColor.a *= smoothstep(0.0, 1.0, vEnd / 9.0 + 0.8 * (soft(onRoad * vec2(0.35, 0.8)) - 0.5) - 0.1);
      if (diffuseColor.a < 0.004) discard;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (rise != vec2(0.0)) normal = leaned(normal, -vViewPosition, onRoad, rise);')
  }
  return named(m, 'roads')
}
