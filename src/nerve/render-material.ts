// How the nerves look: a moist, saturated yellow sheath, so that it is taken neither for the pearl of the fascia nor for the ivory of the bone, with the bundles showing faintly through it, in the light of the rest of the figure.
// What is shown of each nerve comes from two textures:
//   uState, at the nerve's own part id as for every part (render/part-state.ts): row 0: b visible, a hovered   row 1: a not pickable
//   uShow: 0 to 1 while the layer comes or goes
//   uLights, one texel for every path and side (render.ts): r emphasis (1 chosen, 0.6 on its way to the spinal cord), g how far along the path that holds, in metres, b 1 = dimmed beyond that
// The thickness tells a trunk from a branch to a muscle, near by and from afar; a violet knob, the colour of the supplied muscles, marks where a branch enters its muscle.
import * as THREE from 'three';
import { GLSL_NOISE, GRAIN } from '../materials';
import { CONTACT_GLSL } from '../render/contact';
import type { SharedUniforms } from '../types';
import { RADIUS, RUN } from './render-path';

/** Emphasis of the chosen nerve and of what it runs through on its way to the spinal cord; texels in a row of uLights. */
export const CHOSEN = 1, WAY = 0.6, ROW = 256;
/** Metres that one CSS pixel covers, a metre away from the camera. The layer sets it before each draw. */
const PIXEL = () => ({ pixel: { value: 0.0006 } });

// Shape: blend of the two figures, thicker when chosen. From afar a nerve would be thinner than a pixel, so it keeps a least half width on
// the screen; only its outline grows, its depth stays, so it does not come out of a muscle that covers it.
const VERTEX_PARS = /* glsl */`
attribute vec3 aPosF; attribute vec3 aNormF; attribute float aPart; attribute vec4 aTis; attribute vec2 aPath;
uniform float uMorph; uniform float uPixel; uniform sampler2D uState; uniform sampler2D uLights;
flat varying vec2 vOwn; varying vec4 vLit; varying vec3 vRound; varying vec3 vSide;`; // vOwn: hovered, a number of its own; vLit: emphasis, dimmed, knob, trunk; vRound: around the nerve and along it
// trunk: 0 for a branch to a muscle, 1 for a trunk.
const shape = (least: string) => /* glsl */`
  ivec2 nerve = ivec2(int(aPart) % 1024, 0); vec4 st = texelFetch(uState, nerve, 0), pe = texelFetch(uState, nerve + ivec2(0, 1), 0);
  int slot = int(aPath.x + 0.5); vec4 light = texelFetch(uLights, ivec2(slot % ${ROW}, slot/${ROW}), 0); float along = aTis.z*${RUN.toFixed(1)}, here = 1.0 - smoothstep(light.g + 0.001, light.g + 0.004, along), lit = light.r*here, dim = light.b*(1.0 - here), knob = aPath.y;
  vec3 across = normalize(mix(normal, aNormF, uMorph)); float thick = aTis.x*${RADIUS.toFixed(4)}, trunk = smoothstep(0.0007, 0.0032, thick), grown = thick*(1.0 + 0.38*lit - 0.22*dim);
  transformed = mix(position, aPosF, uMorph) + across*(grown - thick);
  #include <project_vertex>
  vec3 seen = normalize(normalMatrix*across); float far = max(1e-5, uPixel*-mvPosition.z); mvPosition.xy += seen.xy*max(0.0, far*(${least}) - grown); gl_Position = projectionMatrix*mvPosition;
  vOwn = vec2(st.a, fract(aPart*0.61803)); vLit = vec4(lit, dim, knob, trunk); vSide = seen;
  vRound = vec3(cos(aTis.y*6.2831853), sin(aTis.y*6.2831853), along);
  if (st.b < 0.5) gl_Position = vec4(4.0, 4.0, 4.0, 1.0);`;
/** Tilts a normal by a height that is only known per pixel, as three.js does for bump maps. */
const BUMP = /* glsl */`
vec3 bumpD(vec3 surf_pos, vec3 surf_norm, vec2 dh){ // dh: change of the height (metres) to the next pixel in x and y
  vec3 sx = dFdx(surf_pos), sy = dFdy(surf_pos); vec3 r1 = cross(sy, surf_norm), r2 = cross(surf_norm, sx);
  float det = dot(sx, r1); vec3 g = sign(det)*(dh.x*r1 + dh.y*r2);
  return normalize(abs(det)*surf_norm - g); }
`;
/** Least half width on the screen, in pixels. far: metres that a pixel covers there; where the whole figure is small, as on a phone, what is not lit gets finer, or its branches would run together. */
const LEAST = 'mix(mix(0.42, 1.4, trunk) + mix(0.5, 0.65, trunk)*lit, 0.9 + 1.4*lit, knob)*(1.0 - 0.45*dim)*mix(clamp(0.0024/far, 0.6, 1.0), 1.0, lit)';
// lit colours: the chosen nerve yellow without gaps, its way to the spinal cord gold in dashes (emphasis 1 and 0.6, see render.ts): two shades of one colour, so that no nerve looks like a fascial line. The knob violet as the muscles it supplies (NERVE_MUSCLE in main.ts)
const FRAGMENT_PARS = `uniform float uPixel; flat varying vec2 vOwn; varying vec4 vLit; varying vec3 vRound; varying vec3 vSide;
const vec3 VIOLET = vec3(0.40, 0.26, 1.0);
vec3 hue(){ return mix(mix(vec3(0.80, 0.43, 0.020), vec3(1.0, 0.687, 0.009), smoothstep(0.65, 0.95, vLit.x)), VIOLET, vLit.z); }
float gap(float px){ // 1 in the gaps of the way; the dashes get longer in steps with the size of a pixel (metres)
  float way = smoothstep(0.10, 0.30, vLit.x)*(1.0 - smoothstep(0.65, 0.95, vLit.x)), len = 0.016*exp2(max(0.0, ceil(log2(px*13.0/0.016)))), t = abs(fract(vRound.z/len) - 0.5)*2.0;
  return way*smoothstep(0.30 + px/len, 0.30 - px/len, t); }`;
const uniforms = (sh: THREE.WebGLProgramParametersWithUniforms, shared: SharedUniforms, mat: THREE.Material, lights: THREE.Texture) => Object.assign(sh.uniforms, { uState: shared.uState, uLights: { value: mat.userData.lights = lights }, uMorph: shared.uMorph, uContact: shared.uContact, uContactAt: shared.uContactAt, uPixel: mat.userData.pixel });

/** pass 0: the nerve itself; 1: a faint trace where a bone or a solid muscle covers it, drawn before the nerves and before anything see-through. */
export function nerveMaterial(shared: SharedUniforms, pass: 0 | 1, lights: THREE.Texture, show: THREE.IUniform<number>) { return pass ? traceMaterial(shared, lights, show) : sheathMaterial(shared, lights, show); }

function sheathMaterial(shared: SharedUniforms, lights: THREE.Texture, show: THREE.IUniform<number>) {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0, clearcoat: 0.45, clearcoatRoughness: 0.28 }); mat.userData = PIXEL();
  mat.onBeforeCompile = (sh) => {
    uniforms(sh, shared, mat, lights); sh.uniforms.uShow = show;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERTEX_PARS)
      .replace('#include <morphnormal_vertex>', 'objectNormal = mix(objectNormal, aNormF, uMorph);')
      .replace('#include <project_vertex>', shape(LEAST));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
${FRAGMENT_PARS}${CONTACT_GLSL}${GLSL_NOISE}${GRAIN}${BUMP}
uniform float uShow; float gRough; float gRise;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
if (grain(gl_FragCoord.xy) < 1.0 - uShow) discard;
{
  vec2 round = normalize(vRound.xy + 1e-5); float run = vRound.z, own = vOwn.y*37.0, near = 1.0 - smoothstep(0.0002, 0.0007, uPixel*vViewPosition.z);
  float bundles = vnoise(vec3(round*2.4 + own, run*24.0)), threads = vnoise(vec3(round*6.5 + own, run*55.0)), patches = vnoise(vec3(round*0.8 + own, run*75.0));
  float bands = 0.5 + 0.5*sin(run*2600.0 + 1.4*round.x + 6.0*vnoise(vec3(round*1.2 + own, run*110.0))); // fine cross bands, as on a nerve that is not stretched
  float pale = clamp(0.18 + 0.52*bundles + 0.30*mix(0.5, threads, near), 0.0, 1.0);
  vec3 tone = mix(vec3(0.66,0.32,0.006), vec3(0.98,0.66,0.03), pale);
  tone = mix(tone, vec3(1.0,0.80,0.22), 0.20*bands*near + 0.20*smoothstep(0.55, 0.85, patches));
  tone *= mix(0.70, 1.0, vLit.w); // the finer, the quieter
  tone = mix(tone, hue()*(0.45 + 0.55*pale), max(0.72*vLit.x, vLit.z));
  tone = mix(tone, dot(tone, vec3(0.3,0.5,0.2))*vec3(0.075,0.070,0.062), 0.96*vLit.y); // dimmed: nearly grey and dark, so that yellow is only what was chosen
  float hole = gap(uPixel*vViewPosition.z); tone *= 1.0 - 0.80*hole;
  tone *= mix(vec3(0.52,0.40,0.33), vec3(1.0), contact(vViewPosition.z).x); // where it lies on a muscle or a bone
  diffuseColor.rgb = tone; gRough = 0.46 - 0.12*pale + 0.25*vLit.y; gRise = (0.55*bundles + 0.45*threads)*0.00022*near;
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec3 even = normal; normal = bumpD(-vViewPosition, normal, vec2(dFdx(gRise), dFdy(gRise)));')
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nclearcoatNormal = even;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float fr = pow(1.0 - clamp(dot(even, normalize(vViewPosition)), 0.0, 1.0), 2.2);
  totalEmissiveRadiance += diffuseColor.rgb*(0.20 + 0.25*vLit.z)*(1.0 - vLit.y) + hue()*vLit.x*(0.14 + 0.55*fr)*(1.0 - gap(uPixel*vViewPosition.z)) + vec3(1.0,0.93,0.8)*vOwn.x*(0.12 + 0.9*fr); }`);
  };
  mat.customProgramCacheKey = () => 'nerve';
  return mat;
}

function traceMaterial(shared: SharedUniforms, lights: THREE.Texture, show: THREE.IUniform<number>) {
  // blended, but among the opaque things (transparent: false): the see-through muscles write their depth right after those
  const mat = new THREE.MeshBasicMaterial({ transparent: false, depthWrite: false, depthFunc: THREE.GreaterDepth, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor }); mat.userData = PIXEL();
  mat.onBeforeCompile = (sh) => {
    uniforms(sh, shared, mat, lights); sh.uniforms.uShow = show;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERTEX_PARS).replace('#include <project_vertex>', shape(LEAST));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uShow; ' + FRAGMENT_PARS)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ float body = 0.45 + 0.55*abs(normalize(vSide).z);
  diffuseColor = vec4(mix(vec3(0.80,0.50,0.03), hue()*0.8, max(vLit.x, vLit.z))*body, clamp(mix(0.17, 0.62, max(vLit.x, 0.25*vLit.z))*(1.0 - 0.72*vLit.y) + 0.25*vOwn.x, 0.0, 1.0)*uShow); }`);
  };
  mat.customProgramCacheKey = () => 'nervetrace';
  return mat;
}

/** Picking, as idMaterial in materials.ts: part id + 1 as a colour, solid parts in the near half of the depth range. Wider than drawn, because a nerve is a small target; a branch to a
    muscle less so than a trunk, and a dimmed nerve least, or the whole network would leave no room to choose a muscle. */
export function idNerveMaterial(shared: SharedUniforms, lights: THREE.Texture) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff }); mat.userData = { ...PIXEL(), reach: { value: 5 } };
  mat.onBeforeCompile = (sh) => {
    uniforms(sh, shared, mat, lights); sh.uniforms.uReach = mat.userData.reach;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>' + VERTEX_PARS + '\nuniform float uReach; flat varying float vId;')
      .replace('#include <project_vertex>', shape('uReach*mix(0.5, 1.0, max(trunk, lit))*(1.0 - 0.5*dim)') + `
  vId = aPart + 1.0; gl_Position.z = (gl_Position.z - gl_Position.w)*0.5; if (st.b < 0.5 || pe.a > 0.5) gl_Position = vec4(4.0, 4.0, 4.0, 1.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vId;')
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(mod(vId, 256.0)/255.0, floor(vId/256.0)/255.0, 0.0, 1.0);')
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
  };
  mat.customProgramCacheKey = () => 'nerveid';
  return mat;
}
