import * as THREE from 'three'

// The surfaces of a real place: ground, water, buildings, trees and roads. Each is a standard lit material with a few
// lines added, so light, shadow and reflections stay the engine's own. Three rules run through all of them:
//  - colour comes from the satellite picture at that very spot; nothing is painted a colour the picture does not have;
//  - an edge is worked out for each dot on the screen, never stored as a picture, so it stays sharp at any zoom;
//  - a detail finer than a screen dot fades to its average instead of flickering.

export type Shared = {
  /** The satellite picture; `UV = (x / 16 + .5, z / 12 + .5)`, north at the top. */
  pic: THREE.Texture
  /** How far each spot is from the shore: under one half is land, over one half is water. */
  shore: THREE.Texture
  /** Photographs of real ground, twelve kinds, each turned into lighter and darker than its surroundings. */
  grain: { value: THREE.DataArrayTexture }
  /** 0 until those photographs have arrived. */
  grainOn: { value: number }
  /** See Stage.sunny. */
  sunny: { value: number }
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
/** Which photograph is which, and how many metres it is across. The order is that of scripts/make_shared.py. */
export const GRAIN = `
  uniform highp sampler2DArray grain; uniform float grainOn, fine;
  ${PATCHES}
  // the shoulder of a photograph: bright sand and concrete in full sun keep their grain instead of burning out
  vec3 film(vec3 c){ return c / (1.0 + 1.45 * max(0.0, dot(c, vec3(0.3, 0.55, 0.15)) - 0.09)); }
  // One kind of ground at a spot given in metres. The photograph is laid down shifted by a different amount in every
  // patch, and neighbouring patches melt into each other where their light and dark agree, so the eye finds no repeat.
  vec3 ground1(vec2 m, float layer, float size) {
    vec2 a = m / size, ax = dFdx(a) * fine, ay = dFdy(a) * fine; float n = soft(a * 0.55 + layer * 7.3) * 9.0, i = floor(n), f = n - i;
    vec3 p = textureGrad(grain, vec3(a + sin(vec2(3.1, 7.7) * i), layer), ax, ay).rgb, q = textureGrad(grain, vec3(a + sin(vec2(3.1, 7.7) * (i + 1.0)), layer), ax, ay).rgb;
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
     vec3 met(vec3 c, vec2 m) {
       const vec2 h = vec2(${(S.WM / 2).toFixed(1)}, ${(S.WM * 0.375).toFixed(1)}); vec2 e = clamp(m, -h, h); float d = length(m - e); if (d > 2400.0) return c;
       float dotFar = ${(R.k * 2).toFixed(4)} * sqrt(${(R.A * R.A).toFixed(1)} + 0.5 * dot(e, e)) / float(textureSize(pic, 0).x), dotOwn = ${S.WM.toFixed(1)} / float(textureSize(ownPic, 0).x);
       vec3 own = textureLod(ownPic, e / (2.0 * h) + 0.5, log2(170.0 / dotOwn)).rgb, there = textureLod(pic, spot(e), log2(170.0 / dotFar)).rgb;
       return c * mix(vec3(1.0), clamp(own / max(there, vec3(0.002)), 0.5, 2.0), 1.0 - smoothstep(0.0, 2400.0, d));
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

/** The ground. Its colour is the satellite's at every spot. Closer than the satellite can see, real photographs of soil,
 *  scrub, grass, rock and sand lend it their grain, chosen by that same colour and by how steep the land is. */
export function groundLook(S: Shared, R?: Round) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.97, metalness: 0, envMapIntensity: 0.55 })
  m.onBeforeCompile = (sh) => {
    wire(sh, S, R); (sh.uniforms as Record<string, unknown>).uDot = S.dot
    head(sh, 'varying vec3 vW; varying float vUpN;', `varying vec3 vW; varying float vUpN; uniform float uDot; vec2 rise = vec2(0.0);\n${FIND(S, R)}\n${GRAIN}\n${BUMP}
      // The picture, read smoothly: enlarged with a round brush, so its own dots never show as squares or diamonds.
      vec3 smoothPic(vec2 uv) {
        vec2 n = vec2(textureSize(pic, 0)), st = uv * n - 0.5, f = fract(st), i = floor(st), f2 = f * f, f3 = f2 * f;
        vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
        vec2 g0 = w0 + w1, g1 = w2 + w3, h0 = (i + w1 / g0 - 0.5) / n, h1 = (i + w3 / g1 + 1.5) / n;
        return g0.y * (g0.x * textureLod(pic, h0, 0.0).rgb + g1.x * textureLod(pic, vec2(h1.x, h0.y), 0.0).rgb) + g1.y * (g0.x * textureLod(pic, vec2(h0.x, h1.y), 0.0).rgb + g1.x * textureLod(pic, h1, 0.0).rgb);
      }`)
    sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz; vUpN = normal.y;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 mt = vW.xz / ${S.K.toFixed(8)}, uv = spot(mt);
      float dotM = max(length(dFdx(mt)), length(dFdy(mt))) * fine;                              // metres to a dot of the picture
      vec2 texels = fwidth(uv) * fine * vec2(textureSize(pic, 0)); float big = max(texels.x, texels.y);  // picture dots to a screen dot
      vec3 seen = textureGrad(pic, uv, dFdx(uv) * fine, dFdy(uv) * fine).rgb;
      if (big < 0.9) seen = mix(smoothPic(uv), seen, smoothstep(0.6, 0.9, big));
      ${R ? 'seen = met(seen, mt);' : ''}
      // From above a wood is one dark roof; come down under it and there is dry grass and leaf litter in a lighter shade. How far
      // down is a matter of distance, not of how many dots are drawn: a wood must not change its light when the model comes to rest.
      { float dk = dot(seen, vec3(0.3, 0.55, 0.15)), close0 = dotM * ${((2 * Math.tan(Math.PI / 12)) / 900).toFixed(8)} / (uDot * fine), shade = (1.0 - smoothstep(0.035, 0.095, dk)) * (1.0 - smoothstep(0.25, 2.2, close0)); seen = mix(seen, mix(seen * 2.1, vec3(0.098, 0.090, 0.054), 0.55), shade * 0.85); }
      if (grainOn > 0.0 && dotM < 14.0) {
        vec3 k = textureLod(pic, uv, ${R ? '0.0' : '1.6'}).rgb; float lum = dot(k, vec3(0.3, 0.55, 0.15));
        float green = smoothstep(-0.006, 0.030, k.g - k.r), pale = smoothstep(0.26, 0.46, lum) * (1.0 - green), steep = smoothstep(0.86, 0.68, vUpN) * (1.0 - 0.7 * green);
        float bush = (1.0 - green) * (1.0 - pale) * smoothstep(0.20, 0.09, lum), soil = max(0.0, 1.0 - green - pale - bush);
        vec4 w = vec4(soil + pale * 0.7, bush + pale * 0.3, green, 0.0) * (1.0 - steep); w.w = steep;
        vec3 far = vec3(0.0);
        #define KIND(share, layer, size) if (share > 0.04) far += share * ground1(mt, layer, size * 3.6) * (dotM < 1.6 ? mix(ground1(mt + 71.0, layer, size), vec3(1.0), smoothstep(0.8, 1.6, dotM)) : vec3(1.0)); else far += share;
        KIND(w.x, 0.0, 22.0) KIND(w.y, 1.0, 20.0) KIND(w.z, 2.0, 16.0) KIND(w.w, 3.0, 40.0)
        vec3 close = vec3(1.0);
        // thick growth keeps the soil under it damp and dark and strews it with dry stalks; between, the earth is bare and light
        float level = (1.0 - steep) * (1.0 - 0.8 * pale), grown = dotM < 4.0 ? growth(mt, smoothstep(0.5, 1.4, dotM)) : 0.5;
        if (dotM < 4.0) seen *= mix(vec3(1.0), mix(vec3(1.12, 1.07, 1.00), vec3(0.78, 0.81, 0.68), grown), (1.0 - smoothstep(1.5, 4.0, dotM)) * level);
        if (dotM < 0.5) {
          float gs = 1.0 - smoothstep(0.25, 0.5, dotM), litter = grown * level * 0.75 * soil; vec4 n = vec4(soil - litter + bush * 0.55, green + litter + bush * 0.45, steep, pale); n /= max(0.001, n.x + n.y + n.z + n.w);
          vec3 c = vec3(0.0);
          if (n.x > 0.05) c += n.x * ground1(mt, 4.0, 4.0); else c += n.x;
          if (n.y > 0.05) c += n.y * ground1(mt, 5.0, 2.4); else c += n.y;
          if (n.z > 0.05) c += n.z * ground1(mt, 6.0, 4.0); else c += n.z;
          if (n.w > 0.05) c += n.w * ground1(mt, 7.0, 2.5); else c += n.w;
          close = mix(vec3(1.0), pow(max(c, vec3(0.02)), vec3(1.25)), gs);
        }
        vec3 lift = mix(vec3(1.0), pow(max(far, vec3(0.02)), vec3(1.45)), grainOn) * mix(vec3(1.0), close, grainOn);
        seen *= lift;
        // the light catches clods and stones on the side it comes from
        if (dotM < 0.5) { bool lawn = green + bush * 0.45 > soil + bush * 0.55; rise += climb(mt, steep > 0.5 ? 6.0 : pale > 0.5 ? 7.0 : lawn ? 5.0 : 4.0, lawn && steep < 0.5 ? 2.4 : 4.0, dotM) * 0.030 * (1.0 - smoothstep(0.2, 0.5, dotM)); }
        if (dotM < 6.0) rise += climb(mt, steep > 0.5 ? 3.0 : bush > soil ? 1.0 : 0.0, steep > 0.5 ? 144.0 : 76.0, max(dotM, 0.4)) * mix(0.45, 1.15, steep) * (1.0 - smoothstep(3.0, 6.0, dotM));
      }
      // the look of a photograph taken here: sunlit sand is not a lamp, earth is brown and not pink, and no soil is bluer than it is green
      { seen = film(seen); float l0 = dot(seen, vec3(0.3, 0.55, 0.15)); seen = max(vec3(0.0), mix(vec3(l0), seen, 1.12));
        // the satellite's red is purer than an eye or a camera sees it: red earth is a brown, not a paint, and sand is not mustard
        float q = seen.r / (seen.g + 0.001); if (q > 1.0) seen.r = seen.g * (1.0 + 0.85 * (1.0 - exp((1.0 - q) / 0.85)));
        float warm = smoothstep(1.06, 1.38, q), leafy = smoothstep(1.0, 1.25, seen.g / (seen.r + 0.001)); seen.b = clamp(seen.b, seen.g * mix(0.40, 0.68, smoothstep(0.10, 0.24, l0) * (1.0 - leafy)), seen.g * (0.86 - 0.24 * max(warm, leafy)) + 0.002);
        // nor is a pond of duckweed or a young field a lamp of pure green
        float lamp = leafy * smoothstep(0.045, 0.12, l0); seen.r = max(seen.r, seen.g * 0.58 * lamp); seen.b = max(seen.b, seen.g * 0.44 * lamp); seen *= 1.0 - 0.38 * leafy * smoothstep(0.11, 0.24, l0); }
      diffuseColor.rgb = seen;
      // the wet margin: ground a few metres from the water is darker
      diffuseColor.rgb *= 1.0 - 0.14 * smoothstep(0.42, 0.5, texture2D(shoreMap, uv).r);`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (rise != vec2(0.0)) normal = leaned(normal, -vViewPosition, mt, rise);')
  }
  return named(m, `ground ${S.WM} ${R ? R.A : ''}`)
}

/** Water, only where the satellite sees it, with a shore that stays a clean line however close the reader comes. */
export function waterLook(S: Shared, ripple: THREE.Texture, tint: THREE.Color, sea: boolean, R?: Round) {
  const m = new THREE.MeshStandardMaterial({
    color: tint, roughness: 0.2, metalness: 0.02, normalMap: ripple, normalScale: new THREE.Vector2(0.12, 0.12), transparent: true, depthWrite: false,
    envMapIntensity: 9.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  m.onBeforeCompile = (sh) => {
    wire(sh, S, R)
    head(sh, 'varying vec3 vW;', `varying vec3 vW; ${FIND(S, R)}`)
    sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 mt = vW.xz / ${S.K.toFixed(8)}, vP = spot(mt);
      float sd = texture2D(shoreMap, vP).r;
      float w = max(fwidth(sd) * 0.75, 0.004);
      float inside = smoothstep(0.5 - w, 0.5 + w, sd);
      if (inside < 0.01) discard;
      float deep = smoothstep(0.5, 0.86, sd);
      vec3 seen = textureLod(pic, vP, ${R ? '1.0' : '3.5'}).rgb;             // the water's own colour that day
      ${R ? 'seen = met(seen, mt);' : ''}
      diffuseColor.rgb = mix(seen * 1.05, mix(seen, diffuseColor.rgb, 0.3), deep);
      ${sea ? `float foam = smoothstep(0.5, 0.52, sd) * (1.0 - smoothstep(0.52, 0.565, sd));
      if (foam > 0.0) {                                                        // the sea breaks on its shore; a pond or a creek does not
        vec4 wide = vec4(texture2D(shoreMap, spot(mt + vec2(620.0, 0.0))).r, texture2D(shoreMap, spot(mt - vec2(620.0, 0.0))).r, texture2D(shoreMap, spot(mt + vec2(0.0, 620.0))).r, texture2D(shoreMap, spot(mt - vec2(0.0, 620.0))).r);
        vec4 wider = vec4(texture2D(shoreMap, spot(mt + vec2(1500.0, 0.0))).r, texture2D(shoreMap, spot(mt - vec2(1500.0, 0.0))).r, texture2D(shoreMap, spot(mt + vec2(0.0, 1500.0))).r, texture2D(shoreMap, spot(mt - vec2(0.0, 1500.0))).r);
        vec4 both = step(vec4(0.9), wide) * step(vec4(0.9), wider); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.89, 0.87), foam * 0.6 * min(1.0, dot(both, vec4(1.0))));
      }` : ''}
      diffuseColor.a = inside * mix(0.72, 0.96, deep);`)
      // real ripples of three sizes; far off they are too fine to see and only soften the light they throw back
      .replace('#include <normal_fragment_maps>', `
        { float d2 = max(length(dFdx(mt)), length(dFdy(mt)));
          vec2 t = drift; vec3 r = (texture2D(normalMap, mt / 190.0 + t).xyz - 0.5) * 0.8 + (texture2D(normalMap, mat2(0.6, 0.8, -0.8, 0.6) * mt / 47.0 - t * 2.1).xyz - 0.5) * (1.0 - smoothstep(2.0, 12.0, d2)) + (texture2D(normalMap, mat2(0.8, -0.6, 0.6, 0.8) * mt / 9.0 + t * 5.0).xyz - 0.5) * (1.0 - smoothstep(0.3, 2.0, d2));
          normal = normalize((viewMatrix * vec4(r.x * 0.17, 1.0, r.y * 0.17, 0.0)).xyz); }`)
      .replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>\nuniform vec2 drift; uniform float sunny;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= sunny;')
    ;(sh.uniforms as Record<string, unknown>).drift = { value: ripple.offset }
  }
  return named(m, `water ${S.WM} ${sea} ${R ? R.A : ''}`)
}

// A house as houses here are built: painted plaster over a darker plinth, windows with a sunshade over each, a door, now
// and then a balcony, a parapet round a flat roof. The roof takes the colour the satellite saw. Which wall has a window
// where cannot be seen from above: that is drawn, each house by its own dice, so no two are the same.
// `vM` is where on the wall we are, in metres along and up; `rimM` how far in from the roof's edge; `vId` the house's dice: a whole number
// of 1024ths, rounded again on arrival, because the graphics chip hands it to each dot with a trace of error, and one trace
// is enough to give neighbouring dots different windows.
const HOUSE = `
  vec3 seen = vTint; float lum = dot(seen, vec3(0.3, 0.55, 0.15)), id = floor(vId * 1024.0 + 0.5) / 1024.0;
  vec3 c; float rough = 0.9; vec2 fm = fwidth(vM) * fine; float dotM = max(fm.x, fm.y);
  if (vRoof > 0.5) {
    float aa = fwidth(rimM) * fine + 0.02, rim = 1.0 - smoothstep(0.32 - aa, 0.32 + aa, rimM), near = 1.0 - smoothstep(0.35, 1.6, aa);
    float shade = (1.0 - smoothstep(0.32, 1.1 + aa, rimM)) * (1.0 - rim);
    vec3 slab = mix(vec3(0.36, 0.34, 0.31), seen * 1.15 + 0.015, 0.72);
    slab *= mix(vec3(1.0), ground1(vRp + id * 40.0, 11.0, 6.0), grainOn) * (0.86 + 0.28 * soft(vRp * 0.45 + id * 91.0));
    c = slab * mix(1.0, mix(1.0 - 0.22 * shade, 1.18, rim), near);
  } else {
    float pick = fract(id * 17.31);
    vec3 paint = pick < 0.28 ? vec3(0.60, 0.575, 0.53) : pick < 0.44 ? vec3(0.55, 0.50, 0.405) : pick < 0.51 ? vec3(0.45, 0.485, 0.495) : pick < 0.57 ? vec3(0.53, 0.455, 0.42) : pick < 0.63 ? vec3(0.46, 0.475, 0.405) : pick < 0.91 ? vec3(0.385, 0.365, 0.335) : vec3(0.335, 0.225, 0.175);
    paint = mix(paint, paint * (0.55 + 1.3 * min(lum, 0.5)), 0.6);
    paint *= mix(vec3(1.0), ground1(vM + id * 60.0, 11.0, 4.4), 0.9 * grainOn);
    float stain = soft(vec2(vM.x * 1.1 + id * 50.0, vM.y * 0.10)); paint *= 1.0 - 0.26 * smoothstep(0.5, 0.95, stain) * smoothstep(0.0, vTall, vM.y);
    vec2 cell = vec2(3.3, 3.2), g = vM / cell, k = floor(g), f = (g - k) * cell, e = fm * 0.6 + 0.012;
    float high = step(12.9, vTall);                                  // flats repeat floor by floor; a house does as it likes
    float d = mix(hash(k + id * 313.0), 0.34 + 0.64 * hash(vec2(k.x, 3.0) + id * 313.0), high), d2 = mix(hash(k * 1.7 + id * 131.0), hash(vec2(k.x, 5.0) + id * 131.0), high), top = step(vTall - 0.55, (k.y + 1.0) * cell.y - 0.9), show = (1.0 - smoothstep(0.35, 1.5, dotM)) * step(2.5, vTall);
    #define BOX(x0, x1, y0, y1) (smoothstep(x0 - e.x, x0 + e.x, f.x) * (1.0 - smoothstep(x1 - e.x, x1 + e.x, f.x)) * smoothstep(y0 - e.y, y0 + e.y, f.y) * (1.0 - smoothstep(y1 - e.y, y1 + e.y, f.y)))
    float open = step(0.30, d) * (1.0 - top), wide = 0.45 + 0.35 * d2, mid = 1.65, door = step(k.y, 0.5) * step(0.80, d), deep = step(0.5, k.y) * step(0.84, d);
    float hole = open * (1.0 - door) * (1.0 - deep) * BOX(mid - wide, mid + wide, 0.95, 2.15);
    float frame = open * (1.0 - door) * (1.0 - deep) * BOX(mid - wide - 0.09, mid + wide + 0.09, 0.86, 2.24) - hole;
    float gate = door * BOX(mid - 0.55, mid + 0.55, 0.0, 2.1), porch = deep * BOX(0.35, 2.95, 0.12, 2.55), rail = porch * BOX(0.35, 2.95, 0.12, 1.05) * mix(0.55, step(0.45, fract(f.x / 0.16)), 1.0 - smoothstep(0.02, 0.08, fm.x));
    float lid = open * (1.0 - deep) * BOX(mid - wide - 0.25, mid + wide + 0.25, 2.30, 2.42), under = open * (1.0 - deep) * BOX(mid - wide - 0.25, mid + wide + 0.25, 1.78, 2.30);
    float bars = hole * max(step(abs(fract((f.x - mid) / 0.45) - 0.5), 0.05), step(abs(f.y - 1.55), 0.03)) * (1.0 - smoothstep(0.03, 0.12, dotM));
    vec3 glass = mix(vec3(0.045, 0.055, 0.065), vec3(0.16, 0.19, 0.22), smoothstep(0.9, 2.2, f.y) * d2);
    vec3 w = paint;
    w = mix(w, paint * 0.52, under * 0.75); w = mix(w, vec3(0.50, 0.48, 0.44) * (0.6 + 0.6 * d2), max(frame, 0.0)); w = mix(w, glass, hole); w = mix(w, vec3(0.34, 0.33, 0.31), bars);
    w = mix(w, vec3(0.17, 0.105, 0.065) * (0.7 + 0.9 * d2), gate); w = mix(w, paint * 0.20, porch); w = mix(w, paint * 1.02, rail); w = mix(w, paint * 1.12, lid);
    vec3 flatOne = mix(paint, paint * 0.62, 0.30 * step(2.5, vTall));                      // the same wall, too far off to show a window
    c = mix(flatOne, w, show);
    c *= mix(0.62, 1.0, smoothstep(0.0, 0.55, vM.y)) * mix(0.90, 1.0, smoothstep(0.5, 2.6, vM.y));
    rough = mix(0.92, 0.35, hole * show);
    if (vBig > 0.5) {
      // a hall in a factory yard or a port: ribbed sheet from the ground to the eaves, a rolling door here and there
      float rib = abs(fract(vM.x / 0.9) - 0.5) * 2.0, near = 1.0 - smoothstep(0.10, 0.34, fm.x), bay = floor(vM.x / 24.0), bx = vM.x - bay * 24.0, bd = hash(vec2(bay, id * 57.0));
      c = mix(vec3(0.47, 0.485, 0.48), vec3(0.36, 0.43, 0.49), step(0.62, id)) * (0.82 + 0.3 * fract(id * 5.7)) * (1.0 + (rib - 0.5) * 0.24 * near) * mix(vec3(1.0), ground1(vM, 11.0, 26.0) * ground1(vM + 9.0, 11.0, 7.0), 0.8 * grainOn);
      float gateIn = step(0.45, bd) * step(6.5, vTall) * smoothstep(8.0 - e.x, 8.0 + e.x, bx) * (1.0 - smoothstep(13.0 - e.x, 13.0 + e.x, bx)) * (1.0 - smoothstep(4.8 - e.y, 4.8 + e.y, vM.y));
      c = mix(c, vec3(0.20, 0.215, 0.225) * (0.9 + 0.2 * step(0.5, fract(vM.y / 0.35)) * (1.0 - smoothstep(0.08, 0.3, fm.y))), gateIn); c *= mix(0.66, 1.0, smoothstep(0.0, 0.7, vM.y)); rough = 0.75;
    }
  }
  diffuseColor.rgb = c;`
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
    head(sh, `${HOUSE_VARY} varying vec2 vRh; uniform sampler2D pic; attribute vec2 aIn;`, `${HOUSE_VARY} varying vec2 vRh; ${GRAIN}`)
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
      ${RIM} vRp = transformed.xz * dim.xz; vM.y -= inset.y * lip;`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `vec2 rq = vRh - abs(vRp); float rimM = min(rq.x, rq.y); ${HOUSE}`)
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

/** Buildings with a shape of their own, joined into one mesh. */
export function shapesLook(S: Shared, industry = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.65 })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { pic: { value: S.pic }, grain: S.grain, grainOn: S.grainOn, fine: S.fine })
    head(sh, `${HOUSE_VARY} varying float vRim; uniform sampler2D pic; attribute vec4 aWall; attribute vec2 aSpot;`, `${HOUSE_VARY} varying float vRim; ${GRAIN}`)
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vM = aWall.xy; vTall = aWall.z; vRoof = step(0.5, normal.y); vRim = aWall.w; vRp = position.xz / ${S.K.toFixed(8)}; vId = floor(fract(sin(dot(aSpot, vec2(1271.3, 3117.7))) * 4375.5) * 1024.0) / 1024.0;
      vTint = textureLod(pic, aSpot, 1.0).rgb; vBig = ${industry ? '1.0' : '0.0'};`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `float rimM = vRim; ${HOUSE}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
  }
  return named(m, `shapes ${S.WM} ${industry}`)
}

/** Roads at their real width. Seen from far a road is thinner than a screen dot: it is then drawn one dot wide and
 *  as faint as its true width, so it never breaks into dashes. */
export function roadsLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, envMapIntensity: 0.45, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.pic = { value: S.pic }; sh.uniforms.uDot = S.dot; sh.uniforms.uK = { value: S.K }; sh.uniforms.grain = S.grain; sh.uniforms.grainOn = S.grainOn; sh.uniforms.fine = S.fine
    head(sh, 'attribute vec4 aRoad; attribute vec2 aSide; varying vec3 vR; varying float vThin; varying float vHw; varying vec2 vAt; uniform float uDot; uniform float uK;',
      `varying vec3 vR; varying float vThin; varying float vHw; varying vec2 vAt; uniform sampler2D pic; ${GRAIN}`)
    // aRoad: metres along, side of the line (-1 or 1), half width in metres, kind
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float away = length((modelViewMatrix * vec4(position, 1.0)).xyz);
      float hw = aRoad.z * uK, least = away * uDot * 0.62, use = max(hw, least);
      transformed.xz += aSide * aRoad.y * use;
      vThin = clamp(hw / use, 0.0, 1.0); vHw = aRoad.z; vR = vec3(aRoad.x, aRoad.y * use / uK, aRoad.w); vAt = vec2(position.x / 16.0 + 0.5, position.z / 12.0 + 0.5);`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 seen = textureLod(pic, vAt, 1.0).rgb;
      float k = vR.z, across = vR.y, along = vR.x;
      float major = 1.0 - step(4.5, k), rail = step(8.5, k) * step(k, 9.5), track = step(7.5, k) * (1.0 - rail);       // track: bare earth, also a highway still being built
      vec3 tar = mix(vec3(0.30, 0.29, 0.28), vec3(0.17, 0.17, 0.18), major * (1.0 - step(3.5, k)));
      vec3 c = mix(mix(tar, seen, 0.34), seen * 1.35 + 0.04, track);
      c = mix(c, vec3(0.30, 0.27, 0.25), rail);
      float fa = fwidth(across) * fine, near = (1.0 - smoothstep(0.35, 1.2, fa)) * vThin;
      vec2 onRoad = vec2(along, across); float dust = 0.0;
      if (near > 0.01) {
        c *= mix(vec3(1.0), ground1(onRoad, track > 0.5 ? 4.0 : 10.0, track > 0.5 ? 4.0 : 2.6), grainOn * near * (1.0 - rail));
        c *= 1.0 - 0.10 * near * (1.0 - rail) * (1.0 - smoothstep(0.3, 0.9, abs(abs(across) - vHw * 0.48)));     // two worn lines where wheels run
        dust = smoothstep(vHw - 0.9 + 0.9 * soft(onRoad * vec2(0.35, 0.8)), vHw + 0.15, abs(across)) * near * (1.0 - rail);
        c = mix(c, seen * 1.12, dust * 0.85);
      }
      if (rail > 0.5) {
        float r = 1.0 - smoothstep(0.10, 0.10 + fa, abs(abs(across) - 0.84));
        float s = step(0.45, fract(along / 1.3)) * (1.0 - smoothstep(1.35, 1.35 + fa, abs(across)));
        c = mix(mix(c, vec3(0.42, 0.39, 0.36), s * 0.5 * (1.0 - smoothstep(0.3, 0.9, fwidth(along)))), vec3(0.52, 0.50, 0.49), r * near);
      } else if (k < 3.5) {
        float dash = step(fract(along / 9.0), 0.36) * (1.0 - smoothstep(1.5, 4.5, fwidth(along)));
        float mid = (1.0 - smoothstep(0.09, 0.09 + fa, abs(across))) * dash;
        float hwm = abs(across) / max(0.01, abs(vR.y));
        c = mix(c, vec3(0.86, 0.85, 0.80), mid * near);
      }
      diffuseColor.rgb = c; diffuseColor.a = mix(0.34, 0.94, smoothstep(0.0, 0.9, vThin)) * mix(1.0, 0.7, track) * (1.0 - 0.75 * dust * smoothstep(0.35, 0.75, soft(onRoad * 2.3)));`)
  }
  return named(m, 'roads')
}
