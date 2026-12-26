import * as THREE from 'three';
import { CONTACT_GLSL } from './render/contact';
import marks from './render/skin-marks.json';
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
    uContact: { value: null }, uContactAt: { value: new THREE.Vector3() },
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
// - soft shadows from the open directions stored per vertex (mesh/detail/occlusion.ts), for the lamps and for the surroundings, and the finer shade
//   where parts meet (render/contact.ts);
// - light that enters and leaves a little farther on: the edge of a shadow is wide and red, and small bumps shade less in red than in blue.
const LIGHT_PARS = /* glsl */`
varying vec4 vSky;
vec3 gFlat; vec3 gScatter; vec3 gBody; float gSky; vec2 gNear;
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
    .replace('#include <common>', '#include <common>' + CONTACT_GLSL + LIGHT_PARS)
    .replace('#include <lights_physical_pars_fragment>', PARS
      .replace('vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution );', `vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution );
      vec3 soft = clamp((mix(vec3(dot(geometryNormal, directLight.direction)), vec3(dot(gFlat, directLight.direction)), gScatter * 1.6) + gScatter) / ((1.0 + gScatter) * (1.0 + gScatter)), 0.0, 1.0);
      irradiance = soft * directLight.color;`))
    .replace('#include <lights_fragment_begin>', BEGIN
      .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= skyShadow( directLight.direction ) * mix( 1.0, gNear.x, 0.6 ) * ( UNROLLED_LOOP_INDEX == 0 ? gNear.y : 1.0 );'))
    .replace('#include <aomap_fragment>', `
  { float see = gSky * gNear.x; vec3 tint = bounce(see, gBody);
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
varying vec3 vObj; varying vec3 vFib; varying vec4 vTis; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;`)
      .replace('#include <project_vertex>', `vec4 pe0 = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0); vPe = pe0;
  transformed += (texelFetch(uTint, ivec2(int(aPart) % 1024, 1), 0).rgb * 2.0 - 1.0) * pe0.r * 0.018;
#include <project_vertex>
  ivec2 tc = ivec2(int(aPart) % 1024, int(aPart) / 1024);
  vec4 st = texelFetch(uState, tc, 0); vSt = st; vTn = texelFetch(uTint, tc, 0);
  vObj = position; vFib = aFib.xyz; vTis = aTis; vPid = aPart;
  bool show = st.b > 0.5 && (uPass < 0.5 ? st.g < 0.5 : st.g > 0.5);
  if (!show) gl_Position = vec4(4.0, 4.0, 4.0, 1.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPass; uniform float uGhostA; uniform float uHL; uniform float uFocus; uniform highp sampler3D uTissue; uniform mat3 normalMatrix;
varying vec3 vObj; varying vec3 vFib; varying vec4 vTis; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;
${GLSL_NOISE}${isBone ? '' : RELIEF + STRANDS}
float gRough; float gTend; float gGrain; ${isBone ? 'vec2' : 'vec3'} gBump;`)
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
  gNear = uPass > 0.5 ? vec2(1.0) : contact(vViewPosition.z);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = gRough;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
gFlat = normal; normal = ${isBone ? 'bumpD(-vViewPosition, normal, gBump)' : 'relief(normal, gBump)'};`)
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

// Strands along the fibres: the pattern of the tissue stretched along the direction from mesh/detail/fibres.ts. That direction turns from place to
// place, so the pattern is laid out in small overlapping cells (a grid of tetrahedra), each stretched the same way throughout and faded into the next.
// Three sizes of strands, about 4.6, 1.45 and 0.45 mm; only those a few pixels wide are drawn. The sizes and the colours are made up.
const RELIEF = /* glsl */`
vec3 relief(vec3 n, vec3 slope) { vec3 g = normalMatrix * slope; return normalize(n - g + n*dot(n, g)); }`; // slope: of the height, along x, y and z of the model
const STRANDS = /* glsl */`
vec3 h33(vec3 p){ p = fract(p*vec3(0.1031,0.1030,0.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec4 strands(vec3 p, vec3 d, float wide, float px) { // rgb: slope of the height; a: height, 0 in the grooves
  float f = 0.125/wide, cell = wide*24.0, lod = clamp(log2(px*f*48.0) - 0.4, 0.0, 5.0); vec3 x = p/cell, i = floor(x + dot(x, vec3(1.0/3.0))), x0 = x - i + dot(i, vec3(1.0/6.0));
  vec3 g = step(x0.yzx, x0.xyz), l = 1.0 - g, i1 = min(g.xyz, l.zxy), i2 = max(g.xyz, l.zxy); vec4 sum = vec4(0.0); float all = 0.0;
  for (int k = 0; k < 4; k++) {
    vec3 o = k == 0 ? vec3(0.0) : k == 1 ? i1 : k == 2 ? i2 : vec3(1.0), e = x0 - o + float(k)/6.0; float w = max(0.0, 0.56 - dot(e, e)); w *= w; w *= w; if (w < 0.0004) continue;
    e *= cell; e -= d*dot(e, d)*0.965; sum += textureLod(uTissue, e*f + h33(i + o), lod)*w; all += w;
  }
  sum /= max(all, 1e-6); vec3 s = sum.rgb*2.0 - 1.004; return vec4(s - d*dot(s, d)*0.965, sum.a);
}`;
const MUSCLE = /* glsl */`
  float px = max(length(dFdx(p)), length(dFdy(p))); vec3 d = normalize(vFib + 1e-5); float size = clamp(log(px*3.2/0.00045)/1.163, 0.0, 3.0), kindT = vTn.a; // kindT: 0 muscle, 0.5 tendon or fascia
  vec3 share = clamp(vec3(1.0 - size, size < 1.0 ? 1.0 : 2.0 - size, size < 1.0 ? 0.6 + 0.4*size : 3.0 - size), 0.0, 1.0); // fine, middle, coarse
  vec4 c3 = share.x > 0.02 ? strands(p, d, 0.00045, px) : vec4(0.0,0.0,0.0,0.45), c2 = share.y > 0.02 ? strands(p + 0.31, d, 0.00145, px) : vec4(0.0,0.0,0.0,0.45), c1 = share.z > 0.02 ? strands(p + 0.57, d, 0.0046, px) : vec4(0.0,0.0,0.0,0.45);
  vec3 tall = mix(vec3(0.45), vec3(c3.a, c2.a, c1.a), share);
  if (vTis.w > 0.0 && vTis.w + 0.50*(vnoise(p*45.0) - 0.5) + 1.3*(0.45 - 0.35*tall.x - 0.40*tall.y - 0.25*tall.z) > 0.55) discard; // the edge of a sheet frays into its strands
  float low = vnoise(p*16.0 + hv*10.0), mid = vnoise(p*46.0 + 5.0);
  float cords = dot(tall, vec3(0.26, 0.42, 0.32)); gGrain = clamp(0.5 + 1.5*(cords - 0.45), 0.0, 1.0);
  gTend = smoothstep(0.12, 0.88, vTis.y + ((tall.y*0.5 + tall.z*0.5) - 0.45)*0.95*smoothstep(0.05, 0.35, vTis.y)*smoothstep(1.0, 0.7, vTis.y) + (low - 0.5)*0.25*vTis.y*(1.0 - vTis.y)*4.0);
  // muscle: dark red with paler, slightly brown bundles; thin pale tissue lies in the grooves between them
  vec3 m = mix(vec3(0.075,0.004,0.006), vec3(0.350,0.034,0.027), clamp(-0.05 + 1.35*cords + 0.34*(low-0.5) + 0.20*(hv-0.5), 0.0, 1.0));
  m = mix(m, vec3(0.44,0.20,0.15), 0.24*smoothstep(0.32, 0.06, tall.y)*(0.3 + 0.7*mid) + 0.14*smoothstep(0.34, 0.08, tall.x)*mid + 0.20*smoothstep(0.55, 0.95, low + 0.25*(tall.z - 0.45)));
  // tendon and fascia: pearly, with fine parallel strands
  vec3 t = mix(vec3(0.43,0.35,0.26), vec3(0.72,0.67,0.58), clamp(0.10 + 0.55*tall.x + 0.75*tall.y - 0.25*(mid-0.5), 0.0, 1.0));
  t = mix(t, t*vec3(1.0,0.80,0.72), 0.5*smoothstep(0.45, 0.8, low)*(1.0 - kindT));
  if (kindT > 0.25) t = mix(t*vec3(0.88,0.78,0.71), t*0.98, smoothstep(0.15, 0.75, 0.55*low + 0.45*mid + 0.5*(tall.z - 0.45))); // thin places let the muscle below shine through
  diffuseColor.rgb = mix(m, t, gTend);
  // where two parts meet: loose tissue with some fat
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40,0.235,0.145), 0.35*smoothstep(0.62, 0.30, vTis.x)*(0.5 + 0.5*mid));
  gBump = (c3.rgb*0.34*share.x + c2.rgb*0.36*share.y + c1.rgb*0.17*share.z)*mix(1.0, 0.5, gTend);
  gRough = mix(0.50 - 0.12*cords, 0.42 - 0.10*tall.x, gTend) + 0.10*(mid - 0.5);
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
    sh.uniforms.uSkinOp = mat.userData.op; for (const k of ['uTissue', 'uContact', 'uContactAt'] as const) sh.uniforms[k] = shared[k];
    tissueLight(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uSkinOp; uniform highp sampler3D uTissue; uniform mat3 normalMatrix; varying vec3 vObj; float gRough; vec3 gBump; float gBlood; float gWet = 0.0; float gEye = 0.0; vec3 gBall;
${GLSL_NOISE}${RELIEF}${MARKS}
float spot(vec3 p, vec3 c, vec3 r) { vec3 d = (vec3(abs(p.x), p.yz) - c)/r; return exp(-dot(d,d)); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 p = vObj; ${SKIN} }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\ngFlat = normal; normal = relief(normal, gBump); if (gEye > 0.0) gFlat = normal = normalize(mix(normal, normalMatrix * gBall, gEye));')
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nclearcoatNormal = gFlat;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = mix(material.clearcoat, 1.0, gWet); material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.05, gWet);')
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
// Eyes, brows, lips and nails: painted onto the shapes that pipeline/skinface.py and skinlimbs.py give the skin, at the places they wrote to
// skin-marks.json. Lengths in millimetres, from the point 1.5 m up in the middle; both sides alike.
const f1 = (x: number) => x.toFixed(5), v3 = (a: number[], k = 1) => `vec3(${a.map(x => f1(x * k)).join(', ')})`, { nails, eye, ball, corners } = marks;
const MARKS = /* glsl */`
const vec3 NAIL[${nails.length * 3}] = vec3[](${nails.flatMap(n => [v3(n.at), v3(n.along.map(x => x / n.half[0])), v3(n.up)]).join(', ')});
const float WIDE[${nails.length}] = float[](${nails.map(n => f1(1 / n.half[1])).join(', ')});
vec2 lids(float x) { float t = clamp((x - ${f1(corners[0] * 1000)})/${f1((corners[1] - corners[0]) * 1000)}, 0.0, 1.0), arc = clamp(4.0*t*(1.0 - t), 0.0, 1.0), mid = 39.6 + 2.2*t; return vec2(mid + 3.9*pow(arc, 0.72)*(1.06 - 0.12*t), mid - 3.6*pow(arc, 0.85)*(0.9 + 0.2*t)); }
float band(float a, float b, float x) { return smoothstep(a, b, x); }
void face(vec3 p, float mid, inout vec3 tone, inout float rough, inout vec3 slope) {
  vec3 m = vec3(abs(p.x), p.y - 1.5, p.z)*1000.0; if (m.y < -70.0 || m.y > 165.0) return;
  // short hair on the scalp: only a shadow with fine dots
  float line = mix(mix(-8.0, 34.0, band(0.0, 52.0, m.z)), mix(70.0, 126.0, band(100.0, 172.0, m.z)), band(52.0, 100.0, m.z)), ear = length((m - vec3(78.0, 32.0, 80.0))/vec3(13.0, 36.0, 24.0));
  float hair = band(-7.0, 9.0, m.y - line + 9.0*(mid - 0.5))*band(0.95, 1.2, ear)*band(0.0, 30.0, 175.0 - m.z);
  tone = mix(tone, vec3(0.085,0.060,0.047), hair*(0.42 + 0.30*(vnoise(p*1900.0) - 0.4)));
  if (m.z < 110.0) return;
  // lips
  float t = clamp(m.x/24.5, 0.0, 1.0), up = -16.8 + 8.3*(1.0 - pow(t, 1.7)) - 1.3*exp(-m.x*m.x/9.0), low = -16.8 - 9.4*pow(1.0 - t*t, 0.8), lip = band(-1.0, 0.8, up - m.y)*band(-1.4, 1.0, m.y - low)*band(25.5, 22.5, m.x)*band(160.0, 170.0, m.z);
  tone = mix(tone, vec3(0.40,0.155,0.120)*(0.86 + 0.28*vnoise(vec3(m.x*1.9, m.y*0.25, 3.0))), 0.62*lip); rough = mix(rough, 0.36, lip); gWet = 0.35*lip; slope = mix(slope, vec3(0.10*(vnoise(vec3(m.x*2.2, m.y*0.22, 1.0)) - 0.5), 0.0, 0.0), lip);
  tone = mix(tone, vec3(0.13,0.035,0.028), 0.75*exp(-pow((m.y + 16.9)/0.55, 2.0))*band(24.5, 20.0, m.x)*band(160.0, 170.0, m.z));
  // brows
  float b = (m.x - 13.0)/38.0, arch = 56.0 + 9.0*b - 11.0*b*b*b, thick = 3.3*band(0.0, 0.10, b)*band(1.02, 0.45, b) + 0.2, off = (m.y - arch)/thick;
  if (b > -0.05 && b < 1.05 && abs(off) < 2.0) { float turn = mix(0.95, 0.10, clamp(b*1.4, 0.0, 1.0)); vec2 h = vec2(m.x*cos(turn) + m.y*sin(turn), m.y*cos(turn) - m.x*sin(turn)); float strands = vnoise(vec3(h.x*0.28, h.y*2.6, 1.0))*0.65 + vnoise(vec3(h.x*0.45, h.y*4.6, 7.0))*0.35;
    tone = mix(tone, vec3(0.085,0.052,0.037), 0.62*band(1.5, 0.1, abs(off))*band(-0.04, 0.06, b)*band(0.22, 0.60, strands + 0.24)); }
  // eyes
  vec3 e = m - ${v3([eye[0], eye[1] - 1.5, eye[2]], 1000)}; if (dot(e, e) > 900.0) return;
  vec2 lid = lids(m.x); vec3 r = e/${v3(ball, 1000)}; float open = min(lid.x - m.y, m.y - lid.y), wide = band(${f1(corners[0] * 1000 - 0.6)}, ${f1(corners[0] * 1000 + 1.5)}, m.x)*band(${f1(corners[1] * 1000 + 0.6)}, ${f1(corners[1] * 1000 - 1.5)}, m.x)*band(158.0, 162.0, m.z);
  gEye = band(-0.35, 0.35, open)*wide;
  tone = mix(tone, vec3(0.035,0.020,0.016), (0.62*band(1.4, 0.2, abs(m.y - lid.x - 0.4)) + 0.20*band(1.0, 0.2, abs(m.y - lid.y + 0.4)))*wide*(1.0 - gEye)); // the lashes, as a line
  tone = mix(tone, tone*vec3(0.80,0.62,0.60), 0.5*band(14.0, 4.0, abs(e.y + 1.0))*band(20.0, 12.0, abs(e.x))*(1.0 - gEye));
  if (gEye > 0.0) {
    vec2 q = e.xy + vec2(0.6, 0.0); float d = length(q), a = atan(q.y, q.x), ray = vnoise(vec3(a*9.0, d*0.8, 2.0)), corner = band(20.5, 17.0, m.x);
    vec3 white = mix(vec3(0.50,0.455,0.415), vec3(0.58,0.30,0.25), 0.30*band(6.0, 13.0, abs(q.x)) + 0.85*corner), iris = mix(vec3(0.085,0.040,0.018), vec3(0.25,0.135,0.055), ray*band(5.6, 2.2, d) + 0.25*ray);
    iris = mix(iris, vec3(0.02,0.012,0.008), band(5.0, 6.0, d)); iris = mix(iris, vec3(0.004), band(2.3, 1.9, d));
    vec3 look = mix(iris, white, band(5.7, 6.3, d))*(0.32 + 0.68*band(-0.2, 4.2, lid.x - m.y));
    tone = mix(tone, look, gEye); rough = mix(rough, 0.28, gEye); gWet = max(gWet, gEye); slope *= 1.0 - gEye; gBall = normalize(r/${v3(ball, 1000)})*vec3(p.x < 0.0 ? -1.0 : 1.0, 1.0, 1.0);
  }
}
void nails(vec3 p, inout vec3 tone, inout float rough, inout vec3 slope) {
  vec3 m = vec3(abs(p.x), p.yz); int from = m.y < 0.05 && m.z > 0.16 ? 5 : m.x > 0.2 && m.y < 0.78 ? 0 : 10;
  for (int i = from; i < min(from + 5, ${nails.length}); i++) {
    vec3 q = m - NAIL[i*3], along = NAIL[i*3 + 1], up = NAIL[i*3 + 2]; if (dot(q, q) > 0.0003) continue; if (dot(q, up) < -0.0045) continue;
    float u = dot(q, along), v = dot(q, normalize(cross(along, up)))*WIDE[i], s = max(pow(abs(u), 3.0), 0.0) + pow(abs(v), 3.0) + max(0.0, -u)*v*v*0.5, on = band(1.10, 0.92, s), rim = band(0.55, 1.0, s)*band(1.75, 1.05, s);
    vec3 plate = mix(vec3(0.60,0.36,0.29), vec3(0.68,0.52,0.45), band(-0.55, -0.85, u + 0.35*v*v)); plate = mix(plate, vec3(0.74,0.68,0.60), band(0.74, 0.86, u));
    tone = mix(tone*(1.0 - 0.35*rim), plate, on); rough = mix(rough, 0.30, on); gWet = max(gWet, 0.45*on); slope *= 1.0 - on;
  }
}`;
const SKIN = /* glsl */`
  float px = max(length(dFdx(p)), length(dFdy(p))), low = vnoise(p*11.0), mid = vnoise(p*48.0 + 3.0), fine = vnoise(p*190.0), wide = vnoise(p*4.0 + 9.0);
  float near = clamp(1.6 - px*2600.0, 0.0, 1.0); // pores only where they are wider than a pixel or so
  vec4 pores = texture(uTissue, p*230.0), creases = texture(uTissue, p*62.0 + 0.3);
  gBlood = 0.45*spot(p, vec3(0.040,1.512,0.165), vec3(0.020,0.018,0.03)) + 0.6*spot(p, vec3(0.0,1.518,0.206), vec3(0.013,0.013,0.02)) + 0.7*spot(p, vec3(0.080,1.535,0.075), vec3(0.012,0.034,0.03))
    + 0.55*spot(p, vec3(0.083,0.430,0.125), vec3(0.032,0.036,0.05)) + 0.6*spot(p, vec3(0.225,1.060,0.030), vec3(0.03,0.035,0.035)) + 0.45*spot(p, vec3(0.262,0.745,0.115), vec3(0.035,0.016,0.03))
    + 0.6*spot(p, vec3(0.270,0.680,0.180), vec3(0.06,0.020,0.03)) + 0.35*spot(p, vec3(0.262,0.780,0.150), vec3(0.04,0.05,0.03)) + 0.6*spot(p, vec3(0.105,0.0,0.215), vec3(0.06,0.03,0.035)) + 0.6*spot(p, vec3(0.080,0.010,0.010), vec3(0.04,0.03,0.03));
  vec3 tone = mix(vec3(0.44,0.245,0.165), vec3(0.60,0.375,0.275), clamp(0.45*low + 0.30*mid + 0.45*wide - 0.10, 0.0, 1.0));
  tone = mix(tone, vec3(0.50,0.185,0.130), clamp(0.55*gBlood + 0.16*(fine - 0.5) + 0.12*(mid - 0.45) + 0.10*(low - 0.5), 0.0, 1.0));
  tone *= 0.93 + 0.14*pores.a*near;
  { vec3 c = p/0.021, i = floor(c); float pick = h13(i + 31.7); if (pick > 0.86) { vec3 at = 0.2 + 0.6*vec3(h13(i + 1.3), h13(i + 5.1), h13(i + 9.7)); float d = length(c - i - at)*21.0; tone = mix(tone, vec3(0.17,0.075,0.045), 0.7*smoothstep(0.5 + 5.0*(pick - 0.86), 0.2, d)); } } // a mole here and there
  gBump = ((pores.rgb*2.0 - 1.004)*0.30 + (creases.rgb*2.0 - 1.004)*0.12)*near; gRough = 0.49 - 0.06*pores.a*near + 0.10*(mid - 0.5) - 0.03*spot(p, vec3(0.0,1.53,0.20), vec3(0.03,0.03,0.04)) + 0.09*spot(p, vec3(0.0,1.60,0.15), vec3(0.07,0.035,0.06));
  face(p, mid, tone, gRough, gBump); nails(p, tone, gRough, gBump);
  diffuseColor.rgb = tone; gBody = tone;
  gScatter = mix(vec3(0.30,0.11,0.07), vec3(0.10), gEye); gSky = 1.0 - 0.62*(1.0 - clamp(vSky.w, 0.0, 1.0)); // the cubes of 4 mm behind it take a shallow hollow for a deep one, which looked like a bruise
  gNear = uSkinOp > 0.42 ? contact(vViewPosition.z) : vec2(1.0);`;

// Direction of the surface as a colour, for the shade in narrow places (render/contact.ts): the solid parts, or the closed skin.
export function facingMaterial(shared: SharedUniforms, skin?: boolean) {
  const mat = new THREE.MeshNormalMaterial();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    if (!skin) sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aPart; attribute vec4 aTis; varying float vRim; uniform sampler2D uState; uniform sampler2D uTint;`)
      .replace('#include <project_vertex>', `vec4 pe = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0), st = texelFetch(uState, ivec2(int(aPart) % 1024, 0), 0);
  transformed += (texelFetch(uTint, ivec2(int(aPart) % 1024, 1), 0).rgb * 2.0 - 1.0) * pe.r * 0.018;
#include <project_vertex>
  vRim = aTis.w; if (st.b < 0.5 || st.g > 0.5) gl_Position = vec4(4.0,4.0,4.0,1.0);`);
    if (!skin) sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vRim;\nvoid main() {\n\tif (vRim > 0.55) discard; // the frayed edge of a sheet, as in MUSCLE');
    addMorph(sh, shared);
  };
  mat.customProgramCacheKey = () => 'facing' + (skin ? 's' : '');
  return mat;
}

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
