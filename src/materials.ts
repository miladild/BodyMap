import * as THREE from 'three';
import { tissueTexture } from './render/tissue-texture';
import type { SharedUniforms } from './types';

export const GLSL_NOISE = /* glsl */`
float h13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
vec3 bumpD(vec3 surf_pos, vec3 surf_norm, vec2 dh){ // dh: change of the height (metres) to the next pixel in x and y
  vec3 sx = dFdx(surf_pos), sy = dFdy(surf_pos); vec3 r1 = cross(sy, surf_norm), r2 = cross(surf_norm, sx);
  float det = dot(sx, r1); vec3 g = sign(det)*(dh.x*r1 + dh.y*r2);
  return normalize(abs(det)*surf_norm - g); }
`;

// Shared uniforms for body materials. The conditions that hide a part in a vertex shader below are repeated in render/ranges.ts.
export function makeShared(stateTex: THREE.DataTexture, tintTex: THREE.DataTexture): SharedUniforms {
  return {
    uState: { value: stateTex }, uTint: { value: tintTex },
    uTime: { value: 0 }, uGhostA: { value: 1 }, uHL: { value: 1 }, uMorph: { value: 0 }, uFocus: { value: 0 }, uTissue: { value: tissueTexture() },
  };
}

// Blend in the female shape (attributes of bodyGeometry). Same formula as three's morph targets, exact at 0 and 1.
function addMorph(sh: THREE.WebGLProgramParametersWithUniforms, shared: SharedUniforms) {
  sh.uniforms.uMorph = shared.uMorph;
  sh.vertexShader = sh.vertexShader
    .replace('#include <morphtarget_pars_vertex>', 'attribute vec3 aPosF; attribute vec3 aNormF; uniform float uMorph;')
    .replace('#include <morphnormal_vertex>', 'objectNormal = objectNormal * (1.0 - uMorph) + aNormF * uMorph;')
    .replace('#include <morphtarget_vertex>', 'transformed = transformed * (1.0 - uMorph) + aPosF * uMorph;');
}

/* ---------------- light on wet, slightly translucent tissue ---------------- */
// Changes to three's physical material, shared by muscle, bone and skin:
// - soft shadows from the open directions stored per vertex (mesh/detail/occlusion.ts), for the lamps and for the surroundings;
// - light that enters and leaves a little farther on: the edge of a shadow is wide and red, and small bumps shade less in red than in blue.
const LIGHT_PARS = /* glsl */`
varying vec4 vSky;
vec3 gFlat; vec3 gScatter; vec3 gBody; float gSky;
float skyShadow(vec3 l) { // share of a large soft lamp that is not hidden
  float rim = sqrt(max(0.0, 1.0 - gSky)), d = dot(normalize(vSky.xyz), l);
  return mix(1.0, smoothstep(rim - 0.75, rim + 0.12, d), 0.92);
}
vec3 bounce(float ao, vec3 c) { // light thrown back and forth in a crevice takes the colour of its walls
  vec3 a = 2.0404*c - 0.3324, b = -4.7951*c + 0.6417, d = 2.7552*c + 0.6903; return max(vec3(ao), ((ao*a + b)*ao + d)*ao);
}`;
const PARS = THREE.ShaderChunk.lights_physical_pars_fragment, BEGIN = THREE.ShaderChunk.lights_fragment_begin;
function tissueLight(sh: THREE.WebGLProgramParametersWithUniforms) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aSky; varying vec4 vSky;')
    .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvSky = vec4(normalMatrix * aSky.xyz, aSky.w);');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>' + LIGHT_PARS)
    .replace('#include <lights_physical_pars_fragment>', PARS
      .replace('vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution );', `vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution );
      vec3 soft = clamp((mix(vec3(dot(geometryNormal, directLight.direction)), vec3(dot(gFlat, directLight.direction)), gScatter * 1.6) + gScatter) / ((1.0 + gScatter) * (1.0 + gScatter)), 0.0, 1.0);
      irradiance = soft * directLight.color;`))
    .replace('#include <lights_fragment_begin>', BEGIN
      .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= skyShadow( directLight.direction );'))
    .replace('#include <aomap_fragment>', `
  { float see = gSky; vec3 tint = bounce(see, gBody);
    reflectedLight.indirectDiffuse *= tint; float so = clamp(pow(clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0) + see, exp2(-16.0*material.roughness - 1.0)) - 1.0 + see, 0.0, 1.0);
    so *= smoothstep(-0.55, 0.35, dot(normalize(vSky.xyz), reflect(-geometryViewDir, geometryNormal)) + see - 0.45);
    reflectedLight.indirectSpecular *= so;
    #ifdef USE_CLEARCOAT
      clearcoatSpecularIndirect *= so;
    #endif
  }`);
}

/* kind: 'muscle' | 'bone' ; pass: 0 opaque, 1 ghost */
export function bodyMaterial(kind: 'muscle' | 'bone', pass: 0 | 1, shared: SharedUniforms) {
  const isBone = kind === 'bone';
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.5, metalness: 0, clearcoat: isBone ? 0.12 : 0.55, clearcoatRoughness: isBone ? 0.42 : 0.26, // the clear coat is the film of moisture
    transparent: pass === 1, depthWrite: pass !== 1,
  });
  mat.userData.kind = kind;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uPass: { value: pass } });
    tissueLight(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPart; attribute vec4 aFib; attribute vec4 aTis;
uniform sampler2D uState; uniform sampler2D uTint; uniform float uPass;
varying vec3 vObj; varying vec4 vFib; varying vec3 vTis; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;`)
      .replace('#include <project_vertex>', `vec4 pe0 = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0); vPe = pe0;
  transformed += (texelFetch(uTint, ivec2(int(aPart) % 1024, 1), 0).rgb * 2.0 - 1.0) * pe0.r * 0.018;
#include <project_vertex>
  ivec2 tc = ivec2(int(aPart) % 1024, int(aPart) / 1024);
  vec4 st = texelFetch(uState, tc, 0); vSt = st; vTn = texelFetch(uTint, tc, 0);
  vObj = position; vFib = aFib * 0.6; vTis = aTis.xyz; vPid = aPart;
  bool show = st.b > 0.5 && (uPass < 0.5 ? st.g < 0.5 : st.g > 0.5);
  if (!show) gl_Position = vec4(4.0, 4.0, 4.0, 1.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPass; uniform float uGhostA; uniform float uHL; uniform float uFocus; uniform highp sampler3D uTissue;
varying vec3 vObj; varying vec4 vFib; varying vec3 vTis; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;
${GLSL_NOISE}
float gRough; float gTend; float gGrain; vec2 gBump;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float hv = hash1(floor(vPid + 0.5) + 3.1); vec3 p = vObj; ${isBone ? BONE : MUSCLE}
  gBody = diffuseColor.rgb;
  // while a muscle is explored, the lit parts take their colour as a whole, not only on the rim; so does a hovered entry (r below 1)
  float whole = vSt.r > 0.5 && (uFocus > 0.5 || vSt.r < 0.9) ? ${isBone ? '0.45' : '0.85'} : 0.0;
  // a lit muscle whose colour is itself a red (main muscle of a movement) takes some of it, so that it stands out from resting ones
  float kin = smoothstep(0.90, 0.985, dot(normalize(vTn.rgb + 1e-4), vec3(0.985, 0.155, 0.075)));
  whole = max(whole, vSt.r * uHL * 0.42 * kin);
  diffuseColor.rgb = mix(diffuseColor.rgb, vTn.rgb * (0.32 + 0.6*gGrain), whole);
  gSky = clamp(vSky.w, 0.0, 1.0) * mix(1.0, vTis.x, 0.45);
  if (uPass > 0.5) { diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3,0.5,0.2)))*1.6, 0.55); gSky = 1.0; }
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = gRough;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
gFlat = normal; normal = bumpD(-vViewPosition, normal, gBump);`)
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
clearcoatNormal = normalize(mix(gFlat, normal, 0.55)); // the film evens out the finest relief`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float nv = clamp(dot(gFlat, normalize(vViewPosition)), 0.0, 1.0), fr = pow(1.0 - nv, 2.6), hl = vSt.r * uHL;
  totalEmissiveRadiance += vTn.rgb * hl * (0.015 + 0.85*fr*fr) + diffuseColor.rgb * hl * 0.10;
  totalEmissiveRadiance += vec3(1.0,0.82,0.5) * vPe.b * (0.18 + 1.3*fr);
  totalEmissiveRadiance += vec3(1.0,0.93,0.8) * vSt.a * (0.10 + 0.9*fr);
}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
if (uPass > 0.5) {
  float nv = clamp(dot(gFlat, normalize(vViewPosition)), 0.0, 1.0);
  float fr = pow(1.0-nv, 1.8);
  gl_FragColor.a = uGhostA * ${isBone ? '(0.12 + 0.34*fr)' : '(0.20 + 0.45*fr)'};
  gl_FragColor.rgb = gl_FragColor.rgb*1.35 + vec3(0.05,0.06,0.08) + vec3(0.16,0.20,0.26)*fr;
  if (uFocus > 0.5 && vSt.r > 0.5) { gl_FragColor.rgb = vTn.rgb * (0.30 + 0.85*fr); gl_FragColor.a = 0.16 + 0.55*fr; } // a connected muscle: a veil of its own colour, the chosen one is seen through it
  gl_FragColor.a *= (1.0 - vPe.g);
  if (gl_FragColor.a < 0.004) discard;
}`);
    addMorph(sh, shared);
  };
  mat.customProgramCacheKey = () => kind + pass;
  return mat;
}

// Cords along the fibres in three sizes (bundles of about 3.7 mm, 1 mm and 0.3 mm), read where the fibre crosses the belly. The sizes and the
// colours are made up; the direction comes from mesh/detail/fibres.ts.
const MUSCLE = /* glsl */`
  float along = vFib.w; vec3 q = vFib.xyz + along*vec3(0.010,-0.008,0.009) + (vnoise(p*22.0 + hv*9.0) - 0.5)*0.0006, dqx = dFdx(q), dqy = dFdy(q);
  float fw = max(length(dqx), length(dqy)); vec3 fade = clamp(1.25 - fw*vec3(540.0, 1900.0, 5800.0), 0.0, 1.0); // cords thinner than two pixels only flicker
  vec4 c1 = texture(uTissue, q*34.0 + hv, 0.5), c2 = texture(uTissue, q*120.0 + hv*3.0, 0.5), c3 = texture(uTissue, q*370.0, 0.5);
  vec3 s1 = c1.rgb*2.0 - 1.004, s2 = c2.rgb*2.0 - 1.004, s3 = c3.rgb*2.0 - 1.004;
  float low = vnoise(p*16.0 + hv*10.0), mid = vnoise(p*46.0 + 5.0), kindT = vTn.a; // kindT: 0 muscle, 0.5 tendon or fascia
  float cords = c1.a*0.22 + c2.a*0.44 + c3.a*0.34; gGrain = cords;
  gTend = clamp(max(kindT*2.0, smoothstep(0.22, 0.78, vTis.y + (c2.a*0.6 + c1.a*0.4 - 0.5)*0.55)), 0.0, 1.0);
  // muscle: dark red with paler, slightly brown bundles; thin pale tissue lies in the grooves between them
  vec3 m = mix(vec3(0.090,0.004,0.006), vec3(0.400,0.036,0.030), clamp(-0.15 + 1.5*cords + 0.35*(low-0.5) + 0.22*(hv-0.5), 0.0, 1.0));
  m = mix(m, vec3(0.42,0.17,0.13), (0.16*smoothstep(0.50, 0.12, c1.a) + 0.22*smoothstep(0.45, 0.10, c2.a))*(0.4 + 0.6*mid) + 0.16*smoothstep(0.62, 0.9, low));
  // tendon and fascia: pearly, with fine parallel strands
  vec3 t = mix(vec3(0.46,0.38,0.29), vec3(0.72,0.67,0.58), clamp(0.25 + 0.55*c3.a + 0.45*c2.a - 0.25*(mid-0.5), 0.0, 1.0));
  t = mix(t, t*vec3(1.0,0.80,0.72), 0.5*smoothstep(0.45, 0.8, low)*(1.0 - kindT));
  diffuseColor.rgb = mix(m, t, gTend);
  // where two parts meet: loose tissue with some fat
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40,0.235,0.145), 0.35*smoothstep(0.62, 0.30, vTis.x)*(0.5 + 0.5*mid));
  vec3 slope = s1*0.20*fade.x + s2*0.38*fade.y + s3*0.42*fade.z; slope *= mix(1.0, 0.45, gTend); gBump = vec2(dot(slope, dqx), dot(slope, dqy));
  gRough = mix(0.50 - 0.12*cords, 0.40 - 0.08*c3.a, gTend) + 0.08*(mid - 0.5);
  gScatter = mix(vec3(0.34,0.09,0.07), vec3(0.22,0.14,0.10), gTend);`;
const BONE = /* glsl */`
  float m1 = vnoise(p*38.0), m2 = vnoise(p*150.0 + 7.0), m3 = vnoise(p*9.0 + 2.0), m4 = vnoise(p*620.0), soft = vTis.z;
  vec3 ivory = mix(vec3(0.60,0.49,0.34), vec3(0.80,0.71,0.56), clamp(m3*0.6 + hv*0.25 + 0.2*m1, 0.0, 1.0));
  ivory = mix(ivory, vec3(0.50,0.30,0.20), 0.22*smoothstep(0.55, 0.85, m1)*smoothstep(0.3, 0.7, m3));   // traces of blood in the surface
  ivory *= 0.93 + 0.14*(m2 - 0.5); ivory = mix(ivory, ivory*vec3(0.74,0.62,0.50), 0.55*smoothstep(0.72, 0.95, m4));  // fine pores
  vec3 gristle = mix(vec3(0.60,0.66,0.66), vec3(0.74,0.76,0.70), m1);                                     // cartilage and discs
  diffuseColor.rgb = mix(ivory, gristle, soft); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42,0.26,0.17), 0.30*smoothstep(0.60, 0.30, vTis.x));
  gTend = 0.0; gGrain = 0.45 + 0.3*m1;
  gRough = mix(0.56 + 0.14*m2, 0.30, soft); float h = m1*0.0007 + m2*0.00022 + smoothstep(0.75, 0.55, m4)*0.00008; gBump = vec2(dFdx(h), dFdy(h))*(1.0 - 0.8*soft);
  gScatter = mix(vec3(0.13,0.08,0.05), vec3(0.20,0.18,0.16), soft);`;

/* ---------------- skin ---------------- */
// Depth of the skin alone, drawn after the picture's depth has been cleared: the skin then shows its front side once, and covers the muscles
// that stick out of it here and there in the model.
export function skinDepthMaterial(shared: SharedUniforms) {
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  mat.onBeforeCompile = (sh) => addMorph(sh, shared);
  mat.customProgramCacheKey = () => 'skindepth';
  return mat;
}
// Below half strength a thin veil that lets the muscles show, from there on it closes and becomes skin. The tone, the mottling, the pores and
// the redder places (mouth, nose, cheeks, elbows, knees, knuckles, finger tips, toes, heels) are painted by position; the model has only the shape.
export function skinMaterial(shared: SharedUniforms) {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.45, transparent: true, depthWrite: false, side: THREE.FrontSide });
  mat.userData.op = { value: 0.35 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSkinOp = mat.userData.op; sh.uniforms.uTissue = shared.uTissue;
    tissueLight(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTis; varying vec3 vObj; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vRest = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uSkinOp; uniform highp sampler3D uTissue; varying vec3 vObj; varying vec3 vRest; float gRough; vec2 gBump; float gBlood;
${GLSL_NOISE}
float spot(vec3 p, vec3 c, vec3 r) { vec3 d = (vec3(abs(p.x), p.yz) - c)/r; return exp(-dot(d,d)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 p = vObj; ${SKIN} }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngFlat = normal; normal = bumpD(-vViewPosition, normal, gBump);')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
{ float nv = clamp(dot(gFlat, normalize(vViewPosition)), 0.0, 1.0), fr = pow(1.0-nv, 2.4), solid = smoothstep(0.40, 0.90, uSkinOp);
  vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  fr *= smoothstep(0.25, 0.7, abs(dot(fn, gFlat)));   // suppress glints on folded slivers
  vec3 veil = gl_FragColor.rgb*0.7 + vec3(0.62,0.50,0.44)*fr*0.55;
  gl_FragColor.rgb = mix(veil, gl_FragColor.rgb, solid);
  gl_FragColor.a = mix(uSkinOp * (0.06 + 0.80*fr), 1.0, solid); }`);
    addMorph(sh, shared);
  };
  return mat;
}
const SKIN = /* glsl */`
  float low = vnoise(p*11.0), mid = vnoise(p*48.0 + 3.0), fine = vnoise(p*190.0);
  vec4 pores = texture(uTissue, p*95.0), creases = texture(uTissue, p*31.0 + 0.3);
  gBlood = 0.55*spot(p, vec3(0.040,1.500,0.165), vec3(0.024,0.022,0.03)) + 0.6*spot(p, vec3(0.0,1.520,0.200), vec3(0.016,0.016,0.03)) + 1.1*spot(p, vec3(0.0,1.483,0.195), vec3(0.021,0.0075,0.03))
    + 0.55*spot(p, vec3(0.083,0.430,0.125), vec3(0.032,0.036,0.05)) + 0.6*spot(p, vec3(0.225,1.060,0.030), vec3(0.03,0.035,0.035)) + 0.45*spot(p, vec3(0.262,0.745,0.115), vec3(0.035,0.016,0.03))
    + 0.6*spot(p, vec3(0.270,0.680,0.170), vec3(0.06,0.025,0.05)) + 0.6*spot(p, vec3(0.095,0.0,0.220), vec3(0.06,0.03,0.035)) + 0.6*spot(p, vec3(0.080,0.010,0.010), vec3(0.04,0.03,0.03));
  vec3 tone = mix(vec3(0.50,0.285,0.195), vec3(0.61,0.375,0.270), 0.65*low + 0.35*mid);
  tone = mix(tone, vec3(0.52,0.21,0.15), clamp(0.55*gBlood + 0.10*(fine - 0.5) + 0.07*(mid - 0.4), 0.0, 1.0));
  tone *= 0.94 + 0.10*pores.a;
  diffuseColor.rgb = tone; gBody = tone;
  vec3 s = (pores.rgb*2.0 - 1.004)*0.16 + (creases.rgb*2.0 - 1.004)*0.07; gBump = vec2(dot(s, dFdx(p)), dot(s, dFdy(p)));
  gRough = 0.50 - 0.05*pores.a + 0.06*(mid - 0.5); gScatter = vec3(0.30,0.11,0.07); gSky = clamp(vSky.w, 0.0, 1.0);`;

// Picking: encodes aPart+1 in RGB, respects visibility. The pick pass prefers solid parts, solidOnly leaves ghosts out.
export function idMaterial(shared: SharedUniforms, solidOnly?: boolean) {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aPart; uniform sampler2D uState; flat varying float vId;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 st = texelFetch(uState, ivec2(int(aPart) % 1024, 0), 0); vId = aPart + 1.0;
  vec4 pe = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0);
  if (SOLID < 0.5) gl_Position.z = (gl_Position.z + (st.g > 0.5 ? 1.0 : -1.0) * gl_Position.w) * 0.5; // solid parts in the near half of the depth range: they win over any ghost in front of them
  if (st.b < 0.5 || pe.a > 0.5 || (SOLID > 0.5 && st.g > 0.5)) gl_Position = vec4(4.0,4.0,4.0,1.0);`)
      .replace('#include <common>', '#include <common>\n#define SOLID ' + (solidOnly ? '1.0' : '0.0'));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vId;')
      .replace('#include <opaque_fragment>', `float id = vId; gl_FragColor = vec4(mod(id,256.0)/255.0, floor(id/256.0)/255.0, 0.0, 1.0);`)
      .replace('#include <tonemapping_fragment>', '').replace('#include <colorspace_fragment>', '');
    addMorph(sh, shared);
  };
  mat.customProgramCacheKey = () => 'id' + (solidOnly ? 's' : '');
  return mat;
}

// Depth-only prepass for ghosted parts: shrunk inward so structures just under a ghost surface stay "in front".
export function ghostDepthMaterial(shared: SharedUniforms, shrink: number) {
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared); sh.uniforms.uShrink = { value: shrink };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aPart; attribute vec4 aSh; uniform sampler2D uState; uniform float uShrink;`)
      .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
  transformed += aSh.xyz * 0.025 * uShrink;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  vec4 st = texelFetch(uState, ivec2(int(aPart) % 1024, 0), 0);
  vec4 pe = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0);
  if (st.b < 0.5 || st.g < 0.5 || pe.g > 0.02 || pe.a > 0.5) gl_Position = vec4(4.0,4.0,4.0,1.0);`);
    addMorph(sh, shared);
  };
  mat.customProgramCacheKey = () => 'gdepth';
  return mat;
}

// Glowing fascial line tube. pass 0 = visible part, 1 = hidden-behind-body part (dim)
export function lineMaterial(color: THREE.ColorRepresentation, dash: string, pass: number) {
  const d = (dash || '').split(/\s+/).filter(Boolean).map(Number);
  const pat: [number, number, number, number] = [d[0] || 0, d[1] || 0, d[2] || 0, d[3] || 0];
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uLen: { value: 1 }, uI: { value: 1 },
      uDash: { value: new THREE.Vector4(...pat) }, uPulse: { value: -1 }, uFlow: { value: 1 }, uPass: { value: pass }, uCover: { value: 0 },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    depthFunc: pass === 1 ? THREE.GreaterDepth : THREE.LessEqualDepth,
    vertexShader: /* glsl */`
      #include <common>
      #include <morphtarget_pars_vertex>
      varying float vU; varying vec3 vN; varying vec3 vV;
      void main(){
        #include <morphinstance_vertex>
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        vU = uv.x; vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        vN = normalize(normalMatrix * objectNormal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime; uniform float uLen; uniform float uI; uniform vec4 uDash; uniform float uPulse; uniform float uFlow; uniform float uPass; uniform float uCover;
      varying float vU; varying vec3 vN; varying vec3 vV;
      void main(){
        float nv = abs(dot(normalize(vN), normalize(vV)));
        float core = pow(nv, 1.6);
        float s = vU * uLen * 1000.0 / 1.6 - uTime * 26.0 * uFlow;   // dash units ~1.6 mm
        float per = uDash.x + uDash.y + uDash.z + uDash.w;
        float on = 1.0;
        if (per > 0.0) { float m = mod(s, per); on = (m < uDash.x || (m > uDash.x + uDash.y && m < uDash.x + uDash.y + uDash.z)) ? 1.0 : 0.18; }
        float pulse = 0.0;
        float w = fract(vU * uLen / 0.42 - uTime * 0.55 * uFlow); pulse += smoothstep(0.86, 1.0, w) * 0.9 * uFlow;
        if (uPulse >= 0.0) { float dp = (vU - uPulse) * uLen; pulse += exp(-dp*dp/0.0016) * 2.2; }
        vec3 col = uColor * (0.30 + 0.95 * on) * (0.35 + 0.9 * core) + mix(uColor, vec3(1.0), 0.55) * pulse * core;
        col += vec3(1.0) * pow(core, 6.0) * 0.35 * on;
        float k = uPass < 0.5 ? 1.0 : 0.20;
        if (uPass > 1.5) { col = uColor * pow(nv, 2.2) * (0.20 + 0.35*on) + uColor*pulse*pow(nv,2.0)*0.5; k = 1.0; }
        if (uCover > 0.5) { // blended over the figure instead of added to it: the line keeps its colour on pale muscles
          float a = uPass < 0.5 ? 0.45 + 0.5 * core : uPass > 1.5 ? 0.3 * pow(nv, 2.2) : 0.3;
          gl_FragColor = vec4(min(col, uColor * 1.05), a * min(1.0, uI * 1.6));
        } else gl_FragColor = vec4(col * uI * k, 1.0);
      }`,
  });
  return mat;
}
