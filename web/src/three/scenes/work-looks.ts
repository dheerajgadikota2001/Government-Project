import * as THREE from 'three'
import { BUMP, GRAIN, named, type Shared } from './place-looks'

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
const wire = (sh: Shader, S: Shared, body: string, bump = '', shine = '') => {
  sh.uniforms.pic = { value: S.pic }; sh.uniforms.uK = { value: S.K }; sh.uniforms.sunny = S.sunny; sh.uniforms.grain = S.grain; sh.uniforms.grainOn = S.grainOn; sh.uniforms.fine = S.fine
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vM; varying vec3 vWp; varying vec3 vWn;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvM = uv;')
    .replace('#include <fog_vertex>', `#include <fog_vertex>
      vec4 wAt = vec4(transformed, 1.0); vec3 wNo = objectNormal;
      #ifdef USE_INSTANCING
        wAt = instanceMatrix * wAt; wNo = mat3(instanceMatrix) * wNo;
      #endif
      vWp = (modelMatrix * wAt).xyz; vWn = normalize(mat3(modelMatrix) * wNo);`)
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vM; varying vec3 vWp; varying vec3 vWn; uniform sampler2D pic; uniform float uK; uniform float sunny; float paneShare = 0.0;\n${GRAIN}\n${NOISE}\n${BUMP}`)
    .replace('#include <map_fragment>', `
      vec2 mt = vM; vec2 fw = fwidth(mt) * fine; float dotM = max(fw.x, fw.y);      // metres to a screen dot
      vec3 seen = textureLod(pic, vec2(vWp.x / 16.0 + 0.5, vWp.z / 12.0 + 0.5), 0.8).rgb;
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

/** A bank of earth or rock. Its colour is the satellite picture's own at that spot; stones and soil give it its grain. */
export function bankLook(S: Shared, look: 'rock' | 'earth' | 'laid') {
  const rock = look === 'rock', laid = look === 'laid'
  const m = new THREE.MeshStandardMaterial({ color: rock ? '#A89F92' : '#B7A286', roughness: 1, envMapIntensity: 0.45, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float slope = 1.0 - smoothstep(0.93, 0.995, vWn.y);
      diffuseColor.rgb = film(mix(diffuseColor.rgb, seen, ${laid ? '0.9' : rock ? '0.35' : '0.8'})) * ${rock ? '0.86' : '1.0'};
      ${rock ? `vec3 heap = photo(mt, 9.0, 8.0, 0.75) * photo(mt * 1.0 + 9.0, 9.0, 41.0, 0.8) * photo(mt + 5.0, 1.0, 63.0, 0.8);
      if (dotM < 6.0) rise = climb(mt, 9.0, 8.0, max(dotM, 0.03)) * 0.10 * (1.0 - smoothstep(3.0, 6.0, dotM));` : laid ? `vec3 heap = photo(mt, 4.0, 4.0, 0.8) * photo(mt, 0.0, 30.0, 0.9);
      if (dotM < 0.5) rise = climb(mt, 4.0, 4.0, dotM) * 0.03;` : `// earth, with stones thrown over it in places and grass where the picture is green
      float green = smoothstep(-0.004, 0.02, seen.g - seen.r), stony = smoothstep(0.42, 0.62, vnoise(mt * vec2(0.03, 0.10))) * (1.0 - green) * slope;
      vec3 heap = mix(mix(photo(mt, 4.0, 4.0, 1.0), photo(mt, 5.0, 2.4, 1.0), green), photo(mt, 9.0, 9.0, 1.0), stony * 0.8) * photo(mt, 1.0, 24.0, 1.0) * photo(mt + 17.0, 0.0, 90.0, 1.0);
      if (dotM < 0.6) rise = climb(mt, green > 0.5 ? 5.0 : 4.0, green > 0.5 ? 2.4 : 4.0, dotM) * 0.03 * (1.0 - stony);
      if (stony > 0.0 && dotM < 4.0) rise += climb(mt, 9.0, 9.0, max(dotM, 0.03)) * 0.10 * stony;
      // rain has cut small gullies down the slope
      float rill = vnoise(vec2(mt.x * 0.16, mt.y * 0.02)) * 0.55 + vnoise(vec2(mt.x * 0.55, mt.y * 0.05)) * 0.45;
      heap *= 1.0 + (rill - 0.5) * 0.30 * (1.0 - smoothstep(4.0, 16.0, dotM)) * slope;`}
      diffuseColor.rgb *= heap;`, RELIEF)
  return named(m, `bank ${look}`)
}

/** The blocks of quarry rock that take the waves on a sea wall: each its own grey or brown, rough on every broken face. */
export function stoneLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.97, envMapIntensity: 0.45, flatShading: true })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      diffuseColor.rgb = mix(diffuseColor.rgb, seen * 0.8, 0.12) * photo(mt, 11.0, 2.4, 1.0) * photo(mt + 3.0, 6.0, 5.0, 0.55) * photo(mt, 1.0, 9.0, 0.7);
      if (dotM < 0.4) rise = (climb(mt, 11.0, 2.4, dotM) * 0.05 + climb(mt + 3.0, 6.0, 5.0, dotM) * 0.05) * (1.0 - smoothstep(0.15, 0.4, dotM));
      // the lower stones are wet and darker
      diffuseColor.rgb *= 0.82 + 0.18 * smoothstep(-0.2, 0.7, vWn.y);`, RELIEF)
  return named(m, 'stone')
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

/** Glass walls of a hall, with a thin metal frame every three metres. */
export function glassLook(S: Shared) {
  const m = new THREE.MeshStandardMaterial({ color: '#39444A', roughness: 0.2, metalness: 0, envMapIntensity: 1, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide })
  m.onBeforeCompile = (sh) => wire(sh as Shader, S, `
      float fx = 1.0 - smoothstep(0.5, 1.8, fw.x), fy = 1.0 - smoothstep(0.5, 1.8, fw.y);
      float bar = max(line(abs(fract(mt.x / 3.0) - 0.5) * 3.0 - 1.5, 0.10, fw.x) * fx, line(abs(fract(mt.y / 3.6) - 0.5) * 3.6 - 1.8, 0.14, fw.y) * fy);
      diffuseColor.rgb = mix(diffuseColor.rgb * (0.86 + 0.28 * h11(floor(vec2(mt.x / 3.0, mt.y / 3.6))) * fx), vec3(0.80, 0.81, 0.80), bar * 0.85);
      paneShare = 1.0 - bar;`, '', `
      // the sky and the ground in front, thrown back by the panes; each pane hangs a hair differently
      vec3 toWall = normalize(vWp - cameraPosition), wob = vec3(h11(floor(vec2(vM.x / 3.0, vM.y / 3.6))) - 0.5, h11(floor(vec2(vM.y / 3.6, vM.x / 3.0)) + 9.0) - 0.5, 0.0) * 0.012, back = reflect(toWall, normalize(faceforward(vWn, toWall, vWn) + wob));
      vec3 over = mix(vec3(0.62, 0.70, 0.78), vec3(0.16, 0.29, 0.52), pow(clamp(back.y * 1.25, 0.0, 1.0), 0.6)), under = mix(vec3(0.44, 0.44, 0.41), vec3(0.24, 0.225, 0.20), clamp(-back.y * 2.2, 0.0, 1.0));
      float cloud = smoothstep(0.45, 0.75, vnoise(back.xz / max(0.12, back.y + 0.1) * 1.7 + 3.0)) * smoothstep(0.02, 0.25, back.y);
      vec3 air = mix(under, mix(over, vec3(0.78, 0.80, 0.82), cloud * 0.6), smoothstep(-0.05, 0.03, back.y));
      totalEmissiveRadiance += air * (0.20 + 0.75 * pow(1.0 - abs(dot(toWall, vWn)), 4.0)) * paneShare;`)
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
