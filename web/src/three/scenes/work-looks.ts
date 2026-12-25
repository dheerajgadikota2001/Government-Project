import * as THREE from 'three'
import { SKY } from './air'
import { BUMP, GRAIN, LOOKS, named, type Shared } from './place-looks'
import { FOLDED, type Rock } from './trees'

// The surfaces of what was built: concrete, stone, earth banks, glass halls, metal sheds, bridge decks, runways.
//
// Every surface carries its own place in metres (`uv` = along, up or across), so a joint or a lane mark has its true size
// and is worked out for each dot on the screen: it stays sharp however close the reader comes. The grain of concrete,
// rubble, soil and tar is that of real photographs, the same twelve the ground uses.

const NOISE = `
  #define h11 hash
  #define vnoise soft
  float line(float x, float w, float aa){ return 1.0 - smoothstep(w - aa, w + aa, abs(x)); }
  // the light and dark of a photograph: 1 on average, and exactly 1 until the photographs have arrived
  vec3 photo(vec2 m, float layer, float size, float much) { return mix(vec3(1.0), ground1(m, layer, size), much * grainOn); }`

type Shader = { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }
const wire = (sh: Shader, S: Shared, body: string, bump = '', shine = '', more = '') => {
  if (more) { sh.uniforms.land = S.land; sh.uniforms.nearLand = S.near; sh.uniforms.landOn = S.landOn }
  sh.uniforms.pic = { value: S.pic }; sh.uniforms.shoreMap = { value: S.shore }; sh.uniforms.uK = { value: S.K }; sh.uniforms.sunny = S.sunny; sh.uniforms.grain = S.grain; sh.uniforms.grainOn = S.grainOn; sh.uniforms.fine = S.fine
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vM; varying vec3 vWp; varying vec3 vWn;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = uv;')
    .replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 wAt = vec4(transformed, 1.0); vec3 wNo = objectNormal;
      #ifdef USE_INSTANCING
        wAt = instanceMatrix * wAt; wNo = mat3(instanceMatrix) * wNo;
      #endif
      vWp = (modelMatrix * wAt).xyz; vWn = normalize(mat3(modelMatrix) * wNo);`)
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vM; varying vec3 vWp; varying vec3 vWn; uniform sampler2D pic, shoreMap; uniform float uK; uniform float sunny; float paneShare = 0.0;\n${GRAIN}\n${NOISE}\n${BUMP}\n${more}`)
    .replace('#include <map_fragment>', `
      vec2 mt = vM; vec2 fw = fwidth(mt) * fine; float dotM = max(fw.x, fw.y);      // metres to a screen dot
      vec3 seen = textureLod(pic, vec2(vWp.x / 16.0 + 0.5, vWp.z / 12.0 + 0.5), 0.8).rgb;
      // where a work stands over what the satellite saw as water, the picture has the colour of the lake and not of the work
      seen = mix(seen, vec3(0.225, 0.190, 0.150), smoothstep(0.34, 0.47, textureLod(shoreMap, vec2(vWp.x / 16.0 + 0.5, vWp.z / 12.0 + 0.5), 0.0).r));
      vec2 rise = vec2(0.0);
      ${body}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bump}`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${shine}`)
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= sunny;')
}
/** The photograph's light and dark, taken as high and low, so a low sun picks out the stones. */
const RELIEF = 'if (rise != vec2(0.0)) normal = leaned(normal, -vViewPosition, mt, rise);'

/** Weathered concrete: cast in blocks with joints between them, laid in lifts, streaked by rain on its steep faces. */
export function concreteLook(S: Shared, o: { block?: number; lift?: number; tint?: string } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: o.tint ?? '#CFC9BC', roughness: 0.9, envMapIntensity: 0.5, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float steep = 1.0 - smoothstep(0.55, 0.9, abs(vWn.y));
      float stain = vnoise(vec2(mt.x * 0.45, mt.y * 0.035)) * 0.6 + vnoise(vec2(mt.x * 1.7, mt.y * 0.09)) * 0.4;
      vec3 grey = photo(mt, 8.0, 3.4, 0.85) * photo(mt * vec2(1.0, 0.7) + 31.0, 8.0, 21.0, 0.8) * photo(mt, 11.0, 34.0, 0.7);
      diffuseColor.rgb = film(diffuseColor.rgb) * 1.12 * grey * (1.0 - steep * 0.30 * smoothstep(0.45, 0.95, stain));
      if (dotM < 0.4) rise = climb(mt, 8.0, 3.4, dotM) * 0.010;
      float fj = 1.0 - smoothstep(0.8, 4.0, dotM), fl = 1.0 - smoothstep(0.35, 1.4, dotM);
      float j = line(fract(mt.x / ${(o.block ?? 18).toFixed(1)} + 0.5) * ${(o.block ?? 18).toFixed(1)} - ${((o.block ?? 18) / 2).toFixed(2)}, 0.10, fw.x);
      float l = line(fract(mt.y / ${(o.lift ?? 3).toFixed(1)} + 0.5) * ${(o.lift ?? 3).toFixed(1)} - ${((o.lift ?? 3) / 2).toFixed(2)}, 0.04, fw.y) * steep;
      diffuseColor.rgb *= 1.0 - 0.38 * j * fj - 0.16 * l * fl;`, RELIEF)
  return named(m, `concrete ${o.block} ${o.lift}`)
}

/** Water that comes down the face of a spillway under an open gate: white, in long threads, thin at its sides. `uv`: metres across from the middle, and metres down. */
export function spillLook(S: Shared, half: number) {
  const m = new THREE.MeshStandardMaterial({ color: '#E9EFEE', roughness: 0.6, envMapIntensity: 0.6, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float thread = vnoise(vec2(mt.x * 0.9, mt.y * 0.10)) * 0.5 + vnoise(vec2(mt.x * 2.7, mt.y * 0.22) + 9.0) * 0.3 + vnoise(vec2(mt.x * 7.5, mt.y * 0.6) + 31.0) * 0.2;
      diffuseColor.rgb = vec3(0.68, 0.72, 0.715) * (0.70 + 0.45 * thread);
      diffuseColor.a = (1.0 - smoothstep(0.78, 1.0, abs(mt.x) / ${half.toFixed(2)} + (thread - 0.5) * 0.3)) * smoothstep(0.10, 0.40, thread + 0.18) * smoothstep(0.0, 2.5, mt.y);`)
  return named(m, `spill ${half.toFixed(2)}`)
}

/** A railway's bed: broken grey stone, with concrete sleepers every 65 centimetres laid flush in its top. */
export function ballastLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#8E867B', roughness: 1, envMapIntensity: 0.4, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      vec3 heap = photo(mt, 4.0, 1.3, 1.0) * photo(mt * 1.0 + 3.0, 9.0, 2.6, 0.7) * photo(mt, 0.0, 26.0, 0.6);
      if (dotM < 0.3) rise = climb(mt, 4.0, 1.3, dotM) * 0.03;
      float top = smoothstep(0.93, 0.99, vWn.y), near = 1.0 - smoothstep(0.16, 0.5, dotM), wide = 1.0 - smoothstep(1.30 - fw.y, 1.30 + fw.y, abs(mt.y - 1.75));
      float on = mix(0.38, line(fract(mt.x / 0.65) * 0.65 - 0.325, 0.125, fw.x), near) * wide * top;
      diffuseColor.rgb = film(diffuseColor.rgb) * heap * (1.0 - 0.18 * top * (1.0 - on) * wide);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.33, 0.315, 0.29) * photo(mt, 8.0, 2.2, 0.8), on); rise *= 1.0 - on;`, RELIEF)
  return named(m, 'ballast')
}

/** A station platform: paving stones, and along each edge the white and yellow lines a passenger stands behind. */
export function platformLook(S: Shared, wide: number) {
  const m = new THREE.MeshStandardMaterial({ color: '#C6BFB1', roughness: 0.9, envMapIntensity: 0.5, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float top = smoothstep(0.9, 0.98, vWn.y), edge = min(mt.y, ${wide.toFixed(2)} - mt.y), near = 1.0 - smoothstep(0.05, 0.22, dotM);
      diffuseColor.rgb = film(diffuseColor.rgb) * photo(mt, 8.0, 3.4, 0.8) * photo(mt + 7.0, 11.0, 23.0, 0.8);
      float j = max(line(fract(mt.x / 0.6) * 0.6 - 0.3, 0.006, fw.x), line(fract(mt.y / 0.6) * 0.6 - 0.3, 0.006, fw.y));
      diffuseColor.rgb *= 1.0 - 0.30 * j * near * top;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.60, 0.55), line(edge - 0.15, 0.13, fw.y) * top * 0.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.42, 0.06) * photo(mt, 8.0, 3.4, 0.8), line(edge - 1.15, 0.15, fw.y) * top * 0.9);
      if (dotM < 0.2) rise = climb(mt, 8.0, 3.4, dotM) * 0.006;`, RELIEF)
  return named(m, `platform ${wide}`)
}

/** The directions a surface's own metres run in, the way the eye looks along it, and where the sun stands to it. */
const FRAME = `
  vec3 fT, fB, fN, fGo, fSun;
  void frameAt(vec3 sun) {
    vec3 px = dFdx(vWp), py = dFdy(vWp); vec2 ux = dFdx(vM), uy = dFdy(vM); float s = sign(ux.x * uy.y - uy.x * ux.y + 1e-20);
    fT = (px * uy.y - py * ux.y) * s; fB = (py * ux.x - px * uy.x) * s; fT = length(fT) > 0.0 ? normalize(fT) : vec3(1.0, 0.0, 0.0); fB = length(fB) > 0.0 ? normalize(fB) : vec3(0.0, 0.0, 1.0);
    vec3 way = normalize(vWp - cameraPosition); fN = normalize(vWn); if (dot(fN, way) > 0.0) fN = -fN;
    fGo = vec3(dot(way, fT), dot(way, fB), max(0.18, -dot(way, fN))); fSun = vec3(dot(sun, fT), dot(sun, fB), max(0.10, dot(sun, fN)));
  }`

/** A heap of quarry rock, worked out for each dot. Every block is a body of its own with a tilted top and five broken sides, no two alike; of all that reach over a spot
 *  the one that stands highest there is seen, so blocks lean over one another as tipped rock does, and the deep places between them stay dark. */
const HEAP = `
  float hHigh, hId; vec2 hLean;
  void heapAt(vec2 m, float size) {
    vec2 p = m / size, c = floor(p); hHigh = -0.6; hId = 0.5; hLean = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 q = c + vec2(float(x), float(y)), o = p - q - vec2(h11(q * 1.31 + 3.1), h11(q * 1.17 + 71.7)); float id = h11(q + 40.3), a = id * 97.0, ca = cos(a), sa = sin(a), big = 0.72 + 0.55 * h11(q + 5.5); if (dot(o, o) > 0.95) continue;
      vec2 r = vec2(o.x * ca + o.y * sa, (o.y * ca - o.x * sa) * 1.25) / big; vec4 cut = 0.30 + 0.24 * fract(id * vec4(13.0, 29.0, 53.0, 71.0)), s = 1.0 + 1.9 * fract(id * vec4(17.0, 37.0, 59.0, 83.0));
      vec2 tilt = (fract(id * vec2(101.0, 211.0)) - 0.5) * 0.55; float down = dot(r, tilt); vec2 l = tilt;
      float d = (r.x - cut.x) * s.x; if (d > down) { down = d; l = vec2(s.x, 0.0); }
      d = (dot(r, vec2(0.309, 0.951)) - cut.y) * s.y; if (d > down) { down = d; l = vec2(0.309, 0.951) * s.y; }
      d = (dot(r, vec2(-0.809, 0.588)) - cut.z) * s.z; if (d > down) { down = d; l = vec2(-0.809, 0.588) * s.z; }
      d = (dot(r, vec2(-0.809, -0.588)) - cut.w) * s.w; if (d > down) { down = d; l = vec2(-0.809, -0.588) * s.w; }
      d = (dot(r, vec2(0.309, -0.951)) - cut.x) * s.z; if (d > down) { down = d; l = vec2(0.309, -0.951) * s.z; }
      float high = 0.30 + 0.50 * fract(id * 7.0) - down * big; if (high > hHigh) { hHigh = high; hId = id; l.y *= 1.25; hLean = -vec2(l.x * ca - l.y * sa, l.x * sa + l.y * ca); }
    }
  }`

/** A bank of earth or rock. Its colour is the satellite picture's own at that spot; stones and soil give it its grain. */
export function bankLook(S: Shared, look: 'rock' | 'earth' | 'laid', tide = -1e6) {
  const rock = look === 'rock', laid = look === 'laid'
  // only the side turned from the sun throws a shadow: on the inside of a bend a bank's faces lie over one another, and drew dark strips on themselves
  const m = new THREE.MeshStandardMaterial({ color: rock ? '#A29D95' : '#B7A286', roughness: 1, envMapIntensity: 0.45, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
  m.onBeforeCompile = (sh) => { (sh as Shader).uniforms.uTide = { value: tide }; wire(sh as Shader, S, `
      float slope = 1.0 - smoothstep(0.93, 0.995, vWn.y);
      diffuseColor.rgb = film(mix(diffuseColor.rgb, seen, ${laid ? '0.9' : rock ? '0.22' : '0.8'})) * ${rock ? '0.86' : '1.0'};
      ${rock ? `vec3 heap = photo(mt + 9.0, 9.0, 41.0, 0.6) * photo(mt + 5.0, 1.0, 63.0, 0.6);
      { // block upon block, none like the next: broken faces, dark gaps, and the shadow each throws on its neighbour
        const float BIG = 1.45; float far = smoothstep(0.35, 1.1, dotM), wetL = 1.0 - smoothstep(uTide + 0.35 * uK, uTide + 1.3 * uK, vWp.y);
        if (far < 1.0) {
          frameAt(directionalLights[0].direction * mat3(viewMatrix)); vec2 m = mt, go = fGo.xy / fGo.z; heapAt(m, BIG); m = mt + go * (0.75 - hHigh) * BIG * 0.22; heapAt(m, BIG); m = mt + go * (0.75 - hHigh) * BIG * 0.22; heapAt(m, BIG);
          float high = hHigh, id = hId, lit = 1.0; vec2 lean = hLean, turned = vec2(cos(id * 40.0), sin(id * 40.0));
          if (dotM < 0.5) { vec2 to = fSun.xy / fSun.z; heapAt(m + to * BIG * 0.10, BIG); float over = hHigh - high - 0.26; heapAt(m + to * BIG * 0.26, BIG); over = max(over, hHigh - high - 0.68); lit = 1.0 - 0.72 * smoothstep(0.0, 0.14, over) * (1.0 - smoothstep(0.25, 0.5, dotM)); }
          vec2 mr = vec2(m.x * turned.x - m.y * turned.y, m.x * turned.y + m.y * turned.x) + id * 60.0; vec3 tone = mix(mix(vec3(0.93, 0.98, 1.04), vec3(1.02, 1.0, 0.94), fract(id * 7.0)), vec3(1.0, 0.91, 0.82), step(0.92, fract(id * 3.0))) * (0.70 + 0.52 * fract(id * 23.0));
          vec3 block = tone * photo(mr, 11.0, 2.4, 1.0) * photo(mr + 3.0, 6.0, 5.0, 0.6) * mix(0.12, 1.0, smoothstep(-0.35, 0.12, high)) * mix(0.80, 1.0, smoothstep(0.1, 0.5, high)) * lit; heap *= mix(block * 1.08, vec3(0.78), far);
          rise = lean * 1.05 * (1.0 - far); if (dotM < 0.3) rise += climb(mr, 11.0, 2.4, dotM) * 0.07 * (1.0 - smoothstep(0.1, 0.3, dotM));
        } else heap *= 0.80;
        heap *= mix(vec3(1.0), vec3(0.42, 0.45, 0.40), wetL);
      }` : laid ? `vec3 heap = photo(mt, 4.0, 4.0, 0.8) * photo(mt, 0.0, 30.0, 0.9);
      if (dotM < 0.5) rise = climb(mt, 4.0, 4.0, dotM) * 0.03;` : `// tipped earth and broken stone as it lies on such banks, from drone pictures of works like these; grass where the picture is green
      float green = smoothstep(-0.004, 0.02, seen.g - seen.r), stony = smoothstep(0.42, 0.62, vnoise(mt * vec2(0.03, 0.10))) * (1.0 - green) * slope, kind = green > 0.5 ? 1.0 : 8.0, d1 = max(min(fw.x, fw.y), dotM / 12.0);
      vec3 r1 = tint(look1(mt, kind), 0.4), r2 = d1 < 1.6 ? mix(pow(max(tint(look2(mt * 0.8, kind), 0.6), vec3(0.02)), vec3(1.7)), vec3(1.0), smoothstep(0.6, 1.6, d1)) : vec3(1.0);
      vec3 heap = mix(vec3(1.0), r1 * r2, landOn) * mix(mix(photo(mt, 4.0, 4.0, 1.0), photo(mt, 5.0, 2.4, 1.0), green), photo(mt, 9.0, 5.0, 1.0), stony * 0.9);
      if (dotM < 0.6) rise = climb(mt, green > 0.5 ? 5.0 : 4.0, green > 0.5 ? 2.4 : 4.0, dotM) * 0.03 * (1.0 - stony);
      if (stony > 0.0 && dotM < 4.0) rise += climb(mt, 9.0, 5.0, max(dotM, 0.03)) * 0.12 * stony;
      if (d1 < 0.5) { float d = max(dotM * 1.5, 0.09), l = log2(d / 32.0 * float(textureSize(nearLand, 0).x)); vec2 b = mt * 0.8 / 32.0; b += sin(vec2(3.1, 7.7) * floor(soft(mt * 0.8 / 41.0 + kind * 7.3) * 8.0 + 0.5)); float h0 = textureLod(nearLand, vec3(b, kind), l).g; rise += (vec2(textureLod(nearLand, vec3(b + vec2(d / 32.0, 0.0), kind), l).g, textureLod(nearLand, vec3(b + vec2(0.0, d / 32.0), kind), l).g) - h0) * 3.0 / d * 0.16 * (1.0 - smoothstep(0.25, 0.5, dotM)); }
      // rain has cut small gullies down the slope
      float rill = vnoise(vec2(mt.x * 0.16, mt.y * 0.02)) * 0.55 + vnoise(vec2(mt.x * 0.9, mt.y * 0.06)) * 0.45;
      heap *= 1.0 + (rill - 0.5) * 0.34 * (1.0 - smoothstep(4.0, 16.0, dotM)) * slope;`}
      diffuseColor.rgb *= heap;`, RELIEF, '', rock ? 'uniform float uTide;' + FRAME + HEAP : laid ? '' : LOOKS) }
  return named(m, `bank ${look}`)
}

/** The blocks of quarry rock that take the waves on a sea wall: each its own grey or brown, rough on every broken face. */
export function stoneLook(S: Shared, tide = -1e6) {
  const m = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.97, envMapIntensity: 0.45, flatShading: true })
  m.onBeforeCompile = (sh) => { (sh as Shader).uniforms.uTide = { value: tide }; wire(sh as Shader, S, `
      diffuseColor.rgb = mix(diffuseColor.rgb, seen * 0.8, 0.12) * photo(mt, 11.0, 2.4, 1.0) * photo(mt + 3.0, 6.0, 5.0, 0.55) * photo(mt, 1.0, 9.0, 0.7);
      if (dotM < 0.4) rise = (climb(mt, 11.0, 2.4, dotM) * 0.05 + climb(mt + 3.0, 6.0, 5.0, dotM) * 0.05) * (1.0 - smoothstep(0.15, 0.4, dotM));
      // the lower stones are wet and darker
      diffuseColor.rgb *= (0.82 + 0.18 * smoothstep(-0.2, 0.7, vWn.y)) * mix(vec3(1.0), vec3(0.42, 0.45, 0.40), 1.0 - smoothstep(uTide + 0.35 * uK, uTide + 1.3 * uK, vWp.y));`, RELIEF, '', 'uniform float uTide;') }
  return named(m, 'stone')
}

/** The same blocks seen from near by: scanned stones, each in the place, turn and size of the plain block it takes over from. */
export function scannedLook(S: Shared, rock: Rock, tide: number) {
  const m = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.96, envMapIntensity: 0.45 }), far = { stoneFar: { value: rock.far } }
  const LIE = `uniform highp sampler2DArray stoneFar; varying vec3 vD, vO, vAt; flat varying vec3 vR0, vR1, vR2; flat varying float vLayer;\n${FOLDED}
    vec3 lie() { vLayer = floor(fract(dot(instanceMatrix[3].xz, vec2(917.3, 433.7))) * 8.0); vD = position; vR0 = instanceMatrix[0].xyz / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz); vR1 = instanceMatrix[1].xyz / dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz); vR2 = instanceMatrix[2].xyz / dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz);
      vec3 v = position * textureLod(stoneFar, vec3(folded(position.xzy), vLayer), 0.0).r * vec3(1.25, 1.75, 1.35); vO = v * length(instanceMatrix[0].xyz) / ${S.K.toFixed(8)} + vLayer * 7.0; vAt = (instanceMatrix * vec4(v, 1.0)).xyz; return v; }`
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, far, { stoneMap: { value: rock.light }, stoneWay: { value: rock.way }, grain: S.grain, grainOn: S.grainOn, fine: S.fine, uTide: { value: tide }, uK: { value: S.K } })
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${LIE}`).replace('#include <begin_vertex>', 'vec3 transformed = lie();')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vD, vO, vAt; flat varying vec3 vR0, vR1, vR2; flat varying float vLayer; uniform highp sampler2DArray stoneMap, stoneWay; uniform float uTide, uK;\n${FOLDED}\n${GRAIN}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 dO = normalize(vD), aO = abs(dO); vec2 su = folded(dO.xzy), on = aO.x > aO.y && aO.x > aO.z ? vO.zy : aO.y > aO.z ? vO.xz : vO.xy;
        diffuseColor.rgb *= texture(stoneMap, vec3(su, vLayer)).rgb * 2.6 * mix(vec3(1.0), ground1(on, 11.0, 1.6), 0.7 * grainOn) * mix(vec3(1.0), vec3(0.42, 0.45, 0.40), 1.0 - smoothstep(uTide + 0.35 * uK, uTide + 1.3 * uK, vAt.y));`)
      .replace('#include <normal_fragment_begin>', 'vec3 nO = texture(stoneWay, vec3(su, vLayer)).xzy * 2.0 - 1.0, normal = normalize((viewMatrix * vec4(vR0 * nO.x + vR1 * nO.y + vR2 * nO.z, 0.0)).xyz), nonPerturbedNormal = normal;')
  }
  const d = new THREE.MeshDepthMaterial(); d.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, far); sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${LIE}`).replace('#include <begin_vertex>', 'vec3 transformed = lie();') }
  return { face: named(m, `scanned ${S.K}`), depth: named(d, `scanned shadow ${S.K}`) }
}

/** A made track on a bank's top: pale, with two worn wheel lines. */
export function trackLook(S: Shared, half: number) {
  const m = new THREE.MeshStandardMaterial({ color: '#D2C3A8', roughness: 0.96, envMapIntensity: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float across = mt.y - ${half.toFixed(2)};
      diffuseColor.rgb = film(mix(diffuseColor.rgb, seen, 0.45));
      float f = 1.0 - smoothstep(0.4, 1.6, dotM);
      float worn = line(abs(across) - 1.0, 0.32, fw.y + 0.15);
      diffuseColor.rgb *= 1.0 + 0.16 * worn * f + (vnoise(mt * vec2(0.5, 2.2)) - 0.5) * 0.22 * f;
      diffuseColor.rgb *= photo(mt, 7.0, 2.5, 0.9) * photo(mt, 0.0, 25.0, 0.8);`)
  return named(m, `track ${half}`)
}

/** The top of a road bridge: dark tar, white edge lines, dashed lanes, and the joint at each span's end. `half`: half its width. */
export function deckLook(S: Shared, half: number, lanes: number, span: number) {
  const m = new THREE.MeshStandardMaterial({ color: '#4B4B4D', roughness: 0.93, envMapIntensity: 0.45, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  const in0 = half - 0.7, lane = (2 * in0) / lanes
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float across = mt.y - ${half.toFixed(3)}, fa = fw.y * 0.7 + 0.01;
      diffuseColor.rgb = mix(diffuseColor.rgb, seen * 0.8, 0.16) * photo(mt, 10.0, 2.6, 0.9) * photo(mt, 0.0, 28.0, 0.7) * (0.93 + 0.14 * vnoise(vec2(mt.x * 0.05, mt.y * 0.8)));
      float mark = line(abs(across) - ${in0.toFixed(3)}, 0.10, fa);
      float q = (across + ${in0.toFixed(3)}) / ${lane.toFixed(3)}, near = abs(q - floor(q + 0.5)) * ${lane.toFixed(3)};
      float inner = step(0.5, q) * step(q, ${(lanes - 0.5).toFixed(2)});
      float dash = mix(step(fract(mt.x / 9.0), 0.34), 0.34, smoothstep(1.5, 5.0, fw.x));
      mark = max(mark, line(near, 0.08, fa) * inner * dash);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.87, 0.83), mark * (1.0 - smoothstep(0.5, 1.8, fw.y)));
      float gap = line(fract(mt.x / ${span.toFixed(1)} + 0.5) * ${span.toFixed(1)} - ${(span / 2).toFixed(2)}, 0.15, fw.x);
      diffuseColor.rgb *= 1.0 - 0.4 * gap * (1.0 - smoothstep(0.6, 2.4, fw.x));`)
  return named(m, `deck ${half} ${lanes} ${span}`)
}

/** A runway: grooved tar, edge lines, a dashed middle. `ends` and `aims` are metres along it where the picture shows the
 *  white bars at its start and the two broad landing marks. */
export function runwayLook(S: Shared, half: number, ends: number[], aims: number[]) {
  const m = new THREE.MeshStandardMaterial({ color: '#57565A', roughness: 0.94, envMapIntensity: 0.45, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
  const bars = ends.map((e) => `mark = max(mark, step(${(e).toFixed(1)}, mt.x) * step(mt.x, ${(e + 30).toFixed(1)}) * step(1.6, aAcross) * step(aAcross, ${(half - 2).toFixed(1)}) * mix(step(0.45, fract(aAcross / 3.4)), 0.5, smoothstep(0.8, 2.4, fw.y)));`).join('\n')
  const land = aims.map((e) => `mark = max(mark, smoothstep(${(e - 0.5).toFixed(1)} - fw.x, ${(e).toFixed(1)}, mt.x) * (1.0 - smoothstep(${(e + 45).toFixed(1)}, ${(e + 45.5).toFixed(1)} + fw.x, mt.x)) * line(aAcross - ${(half * 0.52).toFixed(2)}, 3.6, fa));`).join('\n')
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float across = mt.y - ${half.toFixed(2)}, aAcross = abs(across), fa = fw.y * 0.7 + 0.02;
      float worn = 1.0 - smoothstep(2.0, 12.0, aAcross);
      seen *= min(1.0, 0.13 / max(dot(seen, vec3(0.3, 0.55, 0.15)), 1e-3));                // the pale spots in the satellite's picture are its painted marks, and those are drawn below
      diffuseColor.rgb = mix(diffuseColor.rgb, seen, 0.25) * (1.0 - 0.16 * worn) * photo(mt, 10.0, 2.6, 0.9) * photo(mt, 0.0, 34.0, 0.8) * (0.92 + 0.16 * vnoise(vec2(mt.x * 0.02, mt.y * 0.6)));
      float mark = line(aAcross - ${(half - 1.2).toFixed(2)}, 0.45, fa);
      mark = max(mark, line(aAcross, 0.45, fa) * mix(step(fract(mt.x / 50.0), 0.6), 0.6, smoothstep(8.0, 25.0, fw.x)));
      ${bars}
      ${land}
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.90, 0.90, 0.88), mark * 0.92 * (1.0 - smoothstep(2.0, 7.0, fw.y)));`)
  return named(m, `runway ${half} ${ends} ${aims}`)
}

/** Paved ground that lies on the land: aprons and taxiways in slabs, playing fields and car parks with a clean edge. */
export function pavedLook(S: Shared, kind: number) {
  const tint = kind === 1 ? '#8D8A86' : kind === 2 ? '#CFCAC1' : kind === 3 ? '#6E8A4C' : kind === 4 ? '#A8573F' : '#9B958C'
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.94, envMapIntensity: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 - (kind === 1 ? 1 : 0), polygonOffsetUnits: -2 - (kind === 1 ? 1 : 0) })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      diffuseColor.rgb = mix(diffuseColor.rgb, seen, ${kind === 3 ? '0.75' : '0.5'}); diffuseColor.rgb = film(diffuseColor.rgb);
      diffuseColor.rgb *= ${kind === 3 ? 'photo(mt, 5.0, 2.4, 1.0) * photo(mt, 2.0, 40.0, 0.8)' : 'photo(mt, 11.0, 4.4, 1.0) * photo(mt, 11.0, 37.0, 1.1) * photo(mt, 0.0, 120.0, 0.9)'};
      ${kind === 2 || kind === 1 ? `
      vec2 q = abs(fract(mt / 7.5) - 0.5) * 7.5; float f = 1.0 - smoothstep(0.35, 1.5, dotM);
      float joint = max(line(q.x - 3.75, 0.05, fw.x), line(q.y - 3.75, 0.05, fw.y));
      diffuseColor.rgb *= 1.0 - 0.26 * joint * f; diffuseColor.rgb *= 1.0 + (h11(floor(mt / 7.5)) - 0.5) * 0.10 * f;` : ''}
      diffuseColor.rgb *= 1.0 + (vnoise(mt * 0.9) - 0.5) * 0.14 * (1.0 - smoothstep(0.5, 2.0, dotM));`)
  return named(m, `paved ${kind}`)
}

/** Glass walls of a hall. The eye sees two things in them at once: the sky and the ground outside, thrown back by each pane at its own slight slant, and dimly the
 *  hall behind: its floors, columns and rows of lamps, found by following the line of sight in. */
export function glassLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#101314', roughness: 0.16, metalness: 0, envMapIntensity: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => { Object.assign((sh as Shader).uniforms, S.sky); wire(sh as Shader, S, `
      const vec2 PANE = vec2(1.5, 3.0); float fx = 1.0 - smoothstep(0.25, 0.9, fw.x), fy = 1.0 - smoothstep(0.4, 1.5, fw.y);
      float thin = max(line(abs(fract(mt.x / PANE.x) - 0.5) * PANE.x - PANE.x * 0.5, 0.035, fw.x) * fx, line(abs(fract(mt.y / PANE.y) - 0.5) * PANE.y - PANE.y * 0.5, 0.045, fw.y) * fy), thick = line(abs(fract(mt.x / 9.0) - 0.5) * 9.0 - 4.5, 0.13, fw.x) * (1.0 - smoothstep(1.0, 3.5, fw.x)), slabs = line(abs(fract(mt.y / 6.0) - 0.5) * 6.0 - 3.0, 0.42, fw.y) * (1.0 - smoothstep(1.5, 4.0, fw.y));
      float bar = max(thin, thick);
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.055, 0.065, 0.07), slabs), vec3(0.44, 0.45, 0.445) * photo(mt, 11.0, 6.0, 0.4), bar * 0.95);
      paneShare = 1.0 - bar;`, '', `
      { vec3 toWall = normalize(vWp - cameraPosition), nO = normalize(vWn); if (dot(nO, toWall) > 0.0) nO = -nO;
        vec3 px = dFdx(vWp), py = dFdy(vWp); vec2 ux = dFdx(vM), uy = dFdy(vM); vec3 T = (px * uy.y - py * ux.y) * sign(ux.x * uy.y - uy.x * ux.y + 1e-20); T = length(T) > 0.0 ? normalize(T) : vec3(1.0, 0.0, 0.0);
        // the hall behind: how far the line of sight runs before it meets a floor, a ceiling or the far wall
        vec2 go = vec2(dot(toWall, T), toWall.y) / max(0.05, -dot(toWall, nO)); float level = floor(vM.y / 6.0) * 6.0, up = level + 5.4; float tf = go.y > 0.0 ? max(0.0, up - vM.y) / max(go.y, 1e-3) : (vM.y - level) / max(-go.y, 1e-3), t = min(tf, 17.0); vec2 at = vM + go * t;
        vec3 hall = tf > 17.0 ? mix(vec3(0.30, 0.27, 0.22), vec3(0.20, 0.21, 0.22), h11(vec2(floor(at.x / 5.0), level))) : go.y > 0.0 ? vec3(0.42, 0.42, 0.40) + 1.6 * line(fract(t / 3.4) - 0.5, 0.09, 0.03) * step(0.35, fract(at.x / 2.4)) : vec3(0.36, 0.35, 0.33);
        hall *= 0.10 + 0.55 * exp(-t / 5.5); float post = line(abs(fract((vM.x + go.x * 1.6) / 9.0) - 0.5) * 9.0 - 0.0, 0.32, 0.03) * step(1.6, t); hall = mix(hall, vec3(0.34, 0.34, 0.33) * 0.42, post); hall *= vec3(0.62, 0.72, 0.70);
        // what is thrown back
        vec2 cell = floor(vM / PANE); vec3 wob = (T * (h11(cell) - 0.5) + vec3(0.0, h11(cell + 9.0) - 0.5, 0.0)) * 0.014, back = reflect(toWall, normalize(nO + wob)); vec3 air;
        if (back.y > 0.0) air = skyAt(back); else { vec3 g = vWp + back * (max(vM.y, 0.3) * uK / max(-back.y, 0.02)); vec2 q = vec2(g.x / 16.0 + 0.5, g.z / 12.0 + 0.5); air = q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ? film(textureLod(pic, q, 2.0).rgb) * 1.5 : vec3(0.30, 0.28, 0.24); air = mix(air, vec3(0.60, 0.66, 0.70), smoothstep(-0.10, 0.0, back.y)); }
        float F = 0.10 + 0.90 * pow(1.0 - clamp(-dot(toWall, nO), 0.0, 1.0), 5.0), solid = line(abs(fract(vM.y / 6.0) - 0.5) * 6.0 - 3.0, 0.42, 0.03);
        totalEmissiveRadiance += mix(hall * (1.0 - solid), air, F) * paneShare; }`, SKY) }
  return named(m, 'glass')
}

/** Sheet metal in long ribs, for workshop roofs and walls. The roof takes the colour the picture shows. */
export function sheetLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#C3C5C2', roughness: 0.66, metalness: 0.02, envMapIntensity: 0.3, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float up = smoothstep(0.4, 0.8, vWn.y);
      diffuseColor.rgb = mix(diffuseColor.rgb * 0.80, seen * mix(1.05, 0.62, smoothstep(0.3, 0.8, dot(seen, vec3(0.3, 0.55, 0.15)))) + 0.015, 0.78 * up);
      float f = 1.0 - smoothstep(0.10, 0.34, fw.x);
      float rib = abs(fract(mt.x / 0.9) - 0.5) * 2.0;
      diffuseColor.rgb *= 1.0 + (rib - 0.5) * 0.24 * f;
      float bay = line(abs(fract(mt.x / 7.5) - 0.5) * 7.5 - 3.75, 0.09, fw.x) * (1.0 - smoothstep(0.8, 3.0, fw.x));
      diffuseColor.rgb *= 1.0 - 0.22 * bay;
      diffuseColor.rgb *= photo(mt, 11.0, 26.0, 0.8);`)
  return named(m, `sheet`)
}

/** A workshop of ribbed sheet on a low wall of brickwork: rolling doors, a strip of clear sheet for light, a pipe for the rain at every frame, and on the roof
 *  more clear sheets, laps and the streaks of many rains. Which bay has a door is drawn, as a picture from above cannot show it. */
export function shedLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#C3C5C2', roughness: 0.6, metalness: 0.02, envMapIntensity: 0.35, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float roof = smoothstep(0.4, 0.8, vWn.y), f = 1.0 - smoothstep(0.03, 0.085, fw.x), id = h11(floor(vWp.xz / (uK * 400.0)) + 3.0), run = fract(mt.x / 0.27);
      vec3 paintS = id < 0.4 ? vec3(0.50, 0.52, 0.515) : id < 0.7 ? vec3(0.42, 0.49, 0.53) : vec3(0.55, 0.53, 0.475), sheet = mix(paintS, film(seen) * 1.35 + 0.02, 0.75 * roof) * photo(mt, 11.0, 26.0, 0.8) * photo(mt + 9.0, 11.0, 7.0, 0.5);
      float wave = smoothstep(0.0, 0.16, run) * (1.0 - smoothstep(0.34, 0.50, run)); sheet *= 1.0 + (wave - 0.42) * 0.10 * f; rise.x = (smoothstep(0.0, 0.08, run) * (1.0 - smoothstep(0.08, 0.16, run)) - smoothstep(0.34, 0.42, run) * (1.0 - smoothstep(0.42, 0.50, run))) * 0.65 * f;
      float bay = floor(mt.x / 8.0), bx = mt.x - bay * 8.0, dice1 = h11(vec2(bay, 7.0 + id * 50.0)), aa = fw.x * 0.7 + 0.01, ab = fw.y * 0.7 + 0.01, near = 1.0 - smoothstep(0.3, 1.2, dotM);
      float wetRun = vnoise(vec2(mt.x * 1.4, mt.y * 0.10)) * 0.6 + vnoise(vec2(mt.x * 5.1, mt.y * 0.3)) * 0.4; sheet *= 1.0 - 0.26 * smoothstep(0.45, 0.95, wetRun);
      if (roof > 0.5) {
        float clear = step(0.70, h11(vec2(floor(mt.x / 4.0), 2.0 + id * 9.0))) * line(fract(mt.x / 4.0) * 4.0 - 2.0, 0.5, aa); sheet = mix(sheet, vec3(0.40, 0.44, 0.45), clear * 0.55);
        sheet *= 1.0 - 0.22 * line(fract(mt.y / 6.0) * 6.0 - 3.0, 0.03, ab) * near; diffuseColor.rgb = sheet;
      } else {
        float lit = line(mt.y - 4.6, 0.55, ab) * step(0.28, dice1); vec3 pane = mix(vec3(0.33, 0.37, 0.385), vec3(0.20, 0.24, 0.26), vnoise(mt * vec2(0.9, 0.4))) * (1.0 - 0.35 * line(abs(fract(mt.x) - 0.5) - 0.5, 0.035, aa) * near); sheet = mix(sheet, pane, lit * 0.9);
        sheet = mix(sheet, paintS * 0.42, line(bx - 0.1, 0.07, aa) * near);
        float door = step(dice1, 0.28), inD = line(bx - 4.2, 2.3, aa) * (1.0 - smoothstep(4.9 - ab, 4.9 + ab, mt.y)) * door, frame = line(bx - 4.2, 2.5, aa) * (1.0 - smoothstep(5.1 - ab, 5.1 + ab, mt.y)) * door;
        sheet = mix(sheet, vec3(0.16, 0.17, 0.175), frame); float slat = abs(fract(mt.y / 0.11) - 0.5) * 2.0; sheet = mix(sheet, mix(vec3(0.23, 0.30, 0.36), vec3(0.34, 0.345, 0.33), step(0.5, fract(dice1 * 31.0))) * (1.0 + (slat - 0.5) * 0.35 * (1.0 - smoothstep(0.02, 0.07, fw.y))) * photo(mt, 11.0, 5.0, 0.8), inD); if (inD > 0.5) rise = vec2(0.0);
        float low = (1.0 - smoothstep(1.2 - ab, 1.2 + ab, mt.y)) * (1.0 - frame); vec3 wallB = vec3(0.36, 0.335, 0.295) * photo(mt, 8.0, 3.4, 1.0) * photo(mt, 11.0, 9.0, 0.9) * mix(0.62, 1.0, smoothstep(0.0, 0.7, mt.y)); sheet = mix(sheet, wallB, low); rise *= 1.0 - low;
        sheet *= 1.0 - 0.45 * line(mt.y - 1.22, 0.04, ab) * near * (1.0 - frame); diffuseColor.rgb = sheet;
      }`, RELIEF)
  return named(m, 'shed')
}

/** Painted steel plate: gates, tanks, ship sides. */
export function plateLook(S: Shared, tint: string, plate: [number, number], metal = 0.3) {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.55, metalness: metal, envMapIntensity: 1.2, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float fx = 1.0 - smoothstep(0.3, 1.2, fw.x), fy = 1.0 - smoothstep(0.3, 1.2, fw.y);
      float seam = max(line(abs(fract(mt.x / ${plate[0].toFixed(2)}) - 0.5) * ${plate[0].toFixed(2)} - ${(plate[0] / 2).toFixed(3)}, 0.05, fw.x) * fx, line(abs(fract(mt.y / ${plate[1].toFixed(2)}) - 0.5) * ${plate[1].toFixed(2)} - ${(plate[1] / 2).toFixed(3)}, 0.06, fw.y) * fy);
      diffuseColor.rgb *= 1.0 - 0.34 * seam;
      diffuseColor.rgb *= 0.92 + 0.16 * vnoise(vec2(mt.x * 0.7, mt.y * 0.12)); diffuseColor.rgb *= photo(mt, 11.0, 9.0, 0.6);`)
  return named(m, `plate ${plate}`)
}
