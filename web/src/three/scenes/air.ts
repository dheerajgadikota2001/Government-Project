import * as THREE from 'three'

// The air of a real place: a photographed sky, and the haze that turns far hills pale and blue.
//
// Haze is what tells an eye how far things are. Without it a model looks like a toy on a table however good its parts
// are. It is worked out the way air does it: a little of every metre's own light is lost, blue sooner than red, and the
// sky's light is added in its place. It lies near the ground, so from high up the land below stays clear. The air is that of
// a very clear winter day after rain: in thicker air the hills behind a work were grey from edge to edge on a tall phone screen, and
// the land in front of them had lost its darks.

/** The light of the sky just above the horizon, the colour everything far away turns into. Linear. */
const HAZE = [0.60, 0.68, 0.76] as const

const glsl = (n: number) => n.toFixed(6)
let ready = false

/** Puts the haze into three.js's own shader pieces. Only a scene that has `fog` uses them. `K`: model units in a metre. */
export function breatheIn(scene: THREE.Scene, K: number, sightKm = 210) {
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(...HAZE), 3.912 / (sightKm * 1000 * K))
  scene.userData.hazeTop = 1900 * K
  if (ready) return
  ready = true
  const C = THREE.ShaderChunk
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vHaze;\n#endif'
  C.fog_vertex = `#ifdef USE_FOG
    { vec4 hz = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      hz = instanceMatrix * hz;
    #endif
    vHaze = (modelMatrix * hz).xyz; }
  #endif`
  C.fog_pars_fragment = `#ifdef USE_FOG
    varying vec3 vHaze; uniform vec3 fogColor; uniform float fogDensity;
    #define hazeFrom (0.5 / fogDensity)
    vec3 throughAir(vec3 c) {
      vec3 way = vHaze - cameraPosition; float far = length(way), top = 0.1616 / fogDensity;      // haze thins out with height
      float a = max(vHaze.y, 0.0) / top, b = max(cameraPosition.y, 0.0) / top, d = b - a;
      float thick = abs(d) < 0.002 ? exp(-a) : (exp(-a) - exp(-b)) / d;
      far = far * far / (far + hazeFrom);                                              // the first few kilometres stay clear
      vec3 left = exp(-far * thick * fogDensity * vec3(0.76, 1.0, 1.36));
      return c * left + vec3(${HAZE.map(glsl).join(', ')}) * (1.0 - left);
    }
  #endif`
  C.fog_fragment = ''
  C.opaque_fragment += '\n#ifdef USE_FOG\n gl_FragColor.rgb = throughAir(gl_FragColor.rgb);\n#endif'
}

/** What the sky looks like in a direction. The dome is painted with it, and water mirrors it. */
export const SKY = `uniform sampler2D sky; uniform float turn, on;
      vec3 skyAt(vec3 d) {
        float up = max(d.y, 0.0);
        vec3 haze = vec3(${HAZE.map(glsl).join(', ')}), plain = mix(haze, vec3(0.115, 0.235, 0.50), pow(clamp(up * 1.25, 0.0, 1.0), 0.62));
        vec2 at = vec2(fract(atan(d.x, -d.z) / 6.2831853 + turn), asin(clamp(d.y, -1.0, 1.0)) / 1.5707963);
        // A packed photograph leaves faint squares in plain blue. There a softened copy of it is read; clouds keep the sharp one.
        vec2 there = vec2(at.x, 1.0 - clamp(at.y, 0.004, 0.996)); vec3 seen = textureLod(sky, there, 0.0).rgb, plainly = textureLod(sky, there, 4.0).rgb;
        seen = mix(plainly, seen, smoothstep(0.007, 0.015, length(seen - plainly))) * 1.18;
        vec3 c = mix(plain, seen, on * smoothstep(0.0, 0.05, up));
        return mix(haze, c, smoothstep(0.004, 0.17, up));
      }
      // the same sky as a rough sea shows it: every cloud drawn out into its surroundings
      vec3 skySoft(vec3 d) {
        float up = max(d.y, 0.0); vec3 haze = vec3(${HAZE.map(glsl).join(', ')}), plain = mix(haze, vec3(0.115, 0.235, 0.50), pow(clamp(up * 1.25, 0.0, 1.0), 0.62));
        vec2 there = vec2(fract(atan(d.x, -d.z) / 6.2831853 + turn), 1.0 - clamp(asin(clamp(d.y, -1.0, 1.0)) / 1.5707963, 0.004, 0.996));
        return mix(haze, mix(plain, textureLod(sky, there, 5.5).rgb * 1.18, on * smoothstep(0.0, 0.05, up)), smoothstep(0.004, 0.17, up));
      }`
export type Sky = { sky: { value: THREE.Texture | null }; turn: { value: number }; on: { value: number } }

/** The sky: one real photograph wrapped round the place, turned so its sun stands where the model's sun does. */
export function makeSky(photo: THREE.Texture | null, sunAz: number, dark: boolean) {
  const m = new THREE.ShaderMaterial({
    uniforms: { sky: { value: photo }, turn: { value: 0 }, on: { value: photo ? 1 : 0 } },
    vertexShader: 'varying vec3 vD; void main() { vD = (modelMatrix * vec4(position, 0.0)).xyz; vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + vD, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; ${SKY}
      void main() {
        gl_FragColor = vec4(skyAt(normalize(vD)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // a trace of grain, under one step of colour, so a clear sky shows no bands
        gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 160.0;
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false,
  })
  // the photograph's own sun stands at 213.4 of 360 degrees along it
  m.uniforms.turn.value = 213.4 / 360 - sunAz / 360
  void dark
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m)
  dome.frustumCulled = false; dome.renderOrder = 5; dome.userData.noFit = true; dome.castShadow = dome.receiveShadow = false
  return { dome, look: m.uniforms as unknown as Sky, set: (t: THREE.Texture) => { m.uniforms.sky.value?.dispose(); m.uniforms.sky.value = t; m.uniforms.on.value = 1 } }
}
