import * as THREE from 'three';
import { CONTACT_GLSL } from './render/contact';
import { tissueTexture } from './render/tissue-texture';
import type { NodeShape, SharedUniforms } from './types';

export const GLSL_NOISE = /* glsl */`
float h13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
`;

/** A number from 0 to 1 for every pixel, evenly spread among neighbours: what comes or goes dissolves by it. */
export const GRAIN = /* glsl */`
float grain(vec2 at) { return fract(52.9829189*fract(dot(at, vec2(0.06711056, 0.00583715)))); }
`;

// Shared uniforms for body materials. The conditions that hide a part in a vertex shader below are repeated in render/ranges.ts.
export function makeShared(stateTex: THREE.DataTexture, tintTex: THREE.DataTexture): SharedUniforms {
  return {
    uState: { value: stateTex }, uTint: { value: tintTex },
    uTime: { value: 0 }, uGhostA: { value: 1 }, uHL: { value: 1 }, uMorph: { value: 0 }, uFocus: { value: 0 }, uCalm: { value: new THREE.Vector2() }, uTissue: { value: tissueTexture() },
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
// Changes to three's physical material, shared by muscle and bone:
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
      .replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= pow( vec3( skyShadow( directLight.direction ) * mix( 1.0, gNear.x, 0.6 ) * ( UNROLLED_LOOP_INDEX == 0 ? gNear.y : 1.0 ) ), 1.0 - gScatter );'))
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
varying vec3 vObj; varying vec4 vFib; varying vec4 vTis; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;`)
      .replace('#include <project_vertex>', `vec4 pe0 = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0); vPe = pe0;
  transformed += (texelFetch(uTint, ivec2(int(aPart) % 1024, 1), 0).rgb * 2.0 - 1.0) * pe0.r * 0.018;
#include <project_vertex>
  ivec2 tc = ivec2(int(aPart) % 1024, int(aPart) / 1024);
  vec4 st = texelFetch(uState, tc, 0); vSt = st; vTn = texelFetch(uTint, tc, 0);
  vObj = position; vFib = aFib; vTis = aTis; vPid = aPart;
  bool show = st.b > 0.5 && (uPass < 0.5 ? st.g < 0.5 : st.g > 0.5);
  if (!show) gl_Position = vec4(4.0, 4.0, 4.0, 1.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uPass; uniform float uGhostA; uniform float uHL; uniform float uFocus; uniform vec2 uCalm; uniform highp sampler3D uTissue; uniform mat3 normalMatrix;
varying vec3 vObj; varying vec4 vFib; varying vec4 vTis; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;
${GLSL_NOISE}${GRAIN}${RELIEF}${isBone ? '' : STRANDS}
float gRough; float gTend; float gGrain; vec3 gBump;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if (uPass < 0.5 && vPe.g > 0.02 && grain(gl_FragCoord.xy) < vPe.g) discard; // a layer that is switched on or off
gNear = uPass > 0.5 ? vec2(1.0) : contact(vViewPosition.z); if (gHidden) discard;`)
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
gFlat = normal; normal = relief(normal, gBump);`)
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
if (uPass < 0.5 && vSt.r < 0.5) { // while lines or all nerves are drawn over it, the body itself steps back: darker and duller, its highlights too
  float calm = uCalm.${isBone ? 'y' : 'x'}, l = dot(gl_FragColor.rgb, vec3(0.35, 0.50, 0.15)); gl_FragColor.rgb = mix(gl_FragColor.rgb, l * ${isBone ? 'vec3(0.40, 0.44, 0.52)' : 'vec3(0.78, 0.48, 0.46)'}, calm) * (1.0 - 0.25*calm);
}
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
  float px = max(length(dFdx(p)), length(dFdy(p))); vec3 d = normalize(vFib.xyz + 1e-5); float size = clamp(log(px*3.2/0.00045)/1.163, 0.0, 3.0), kindT = vTn.a; // kindT: 0 muscle, 0.5 tendon or fascia
  float film = vnoise(vec3(dot(p, vec3(9.0,3.0,7.0)), p.yz*11.0) + 20.0); vec3 share = clamp(vec3(1.0 - size, size < 1.0 ? 1.0 : 2.0 - size, size < 1.0 ? 0.6 + 0.4*size : 3.0 - size), 0.0, 1.0); // fine, middle, coarse
  vec4 c3 = share.x > 0.02 ? strands(p, d, 0.00045, px) : vec4(0.0,0.0,0.0,0.45), c2 = share.y > 0.02 ? strands(p + 0.31, d, 0.00145, px) : vec4(0.0,0.0,0.0,0.45), c1 = share.z > 0.02 ? strands(p + 0.57, d, 0.0046, px) : vec4(0.0,0.0,0.0,0.45);
  if (vFib.w > 0.5) { vec3 e = vec3(d.x, -d.y, d.z); c1 = mix(c1, strands(p + 1.7, e, 0.0046, px), 0.5); if (share.y > 0.02) c2 = mix(c2, strands(p + 2.3, e, 0.00145, px), 0.5); } // the lower-back fascia: two layers whose fibres cross
  share *= 1.0 - smoothstep(0.02, 0.15, vTis.y)*smoothstep(0.25, 0.7, length(vec2(length(dFdx(d)), length(dFdy(d))))/max(px, 1e-7)*vec3(0.0043,0.0139,0.0442)); // where the direction turns within one cell of a pattern, its strands break up into flecks, which show where flesh turns into tendon
  float lie = smoothstep(0.35, 0.9, length(vFib.xyz)); vec3 tall = mix(vec3(0.45), vec3(c3.a, c2.a, c1.a), share*lie); // lie: 0 where the fibres run into the surface and no strands show
  if (vTis.w > 0.0 && vTis.w + 0.30*(vnoise(p*70.0) - 0.5) + 0.8*(0.45 - 0.45*tall.x - 0.55*tall.y) > 0.80) discard; // the edge of a sheet is not cut straight
  float low = vnoise(p*16.0 + hv*10.0), mid = vnoise(p*46.0 + 5.0);
  float cords = dot(tall, vec3(0.26, 0.42, 0.32)); gGrain = clamp(0.5 + 1.5*(cords - 0.45), 0.0, 1.0);
  gTend = smoothstep(0.12, 0.88, vTis.y + ((tall.y*0.5 + tall.z*0.5) - 0.45)*0.95*smoothstep(0.05, 0.35, vTis.y)*smoothstep(1.0, 0.7, vTis.y) + (low - 0.5)*0.25*vTis.y*(1.0 - vTis.y)*4.0);
  // muscle: dark red with paler, slightly brown bundles; thin pale tissue lies in the grooves between them
  vec3 m = mix(vec3(0.070,0.0065,0.007), vec3(0.330,0.042,0.031), clamp(-0.05 + 1.30*cords + 0.46*(low-0.5) + 0.20*(hv-0.5), 0.0, 1.0));
  m = mix(m, m*vec3(0.86,1.25,1.30) + vec3(0.012,0.006,0.005), clamp(0.9*(vnoise(vec3(abs(p.x), p.yz)*7.0 + 4.0) - 0.35), 0.0, 1.0)); // browner in places
  m = mix(m, vec3(0.44,0.20,0.15), 0.24*smoothstep(0.32, 0.06, tall.y)*(0.3 + 0.7*mid) + 0.14*smoothstep(0.34, 0.08, tall.x)*mid + 0.20*smoothstep(0.55, 0.95, low + 0.25*(tall.z - 0.45)));
  m = mix(m, vec3(0.42,0.26,0.225), 0.20*smoothstep(0.42, 0.85, film) + 0.16*smoothstep(0.0, 0.5, vTis.y)); // the thin sheath around the muscle, whitish where it is thicker
  // tendon and fascia: pearly, with fine parallel strands
  bool sheet = kindT > 0.25; vec3 t = mix(sheet ? vec3(0.375,0.335,0.305) : vec3(0.36,0.285,0.225), sheet ? vec3(0.710,0.692,0.655) : vec3(0.665,0.625,0.560), clamp(0.10 + (0.55*tall.x + 0.75*tall.y)*(1.0 - 0.35*vFib.w) - 0.25*(mid-0.5) + 0.30*(low - 0.5), 0.0, 1.0));
  t = mix(t, t*vec3(1.0,0.80,0.72), 0.5*smoothstep(0.45, 0.8, low)*(1.0 - kindT));
  if (kindT > 0.25) t = mix(t*mix(vec3(0.88,0.80,0.77), vec3(1.0), smoothstep(0.1, 0.8, vTis.w)), t*0.98, smoothstep(0.15, 0.75, 0.55*low + 0.45*mid + 0.5*(tall.z - 0.45))); // thin places let the muscle below shine through
  if (vFib.w > 0.5) t = mix(t, vec3(0.300,0.120,0.100), (0.04 + 0.16*smoothstep(0.35, 0.75, vnoise(p*vec3(26.0,7.0,26.0))))*(1.0 - 0.8*smoothstep(0.0, 0.7, vTis.w)));
  diffuseColor.rgb = mix(m, t, gTend);
  // where two parts meet: loose tissue with some fat
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40,0.235,0.145), 0.35*smoothstep(0.62, 0.30, vTis.x)*(0.5 + 0.5*mid));
  gBump = lie*(c3.rgb*0.34*share.x + c2.rgb*0.36*share.y + c1.rgb*0.17*share.z)*mix(1.0, 0.5 - 0.2*vFib.w, gTend);
  gRough = mix(0.50 - 0.12*cords, 0.42 - 0.10*tall.x, gTend) + 0.10*(mid - 0.5);
  gScatter = mix(vec3(0.34,0.09,0.07), vec3(0.22,0.14,0.10), gTend);`;
const BONE = /* glsl */`
  float m1 = vnoise(p*34.0), m3 = vnoise(p*9.0 + 2.0), m5 = vnoise(p*3.7 + 5.0), px = max(length(dFdx(p)), length(dFdy(p))), near = clamp(1.6 - px*1500.0, 0.0, 1.0), soft = vTis.z;
  vec4 grain = texture(uTissue, vec3(p.x*0.80 + p.y*0.48 - p.z*0.36, p.y*0.60 + p.z*0.80, p.x*0.60 - p.y*0.64 + p.z*0.48)*41.0), dots = texture(uTissue, p*78.0 + 0.37); // grain: a slightly uneven surface, turned so that its raster does not show; dots: small openings for vessels, more of them near the joints
  float hollow = smoothstep(0.66, 0.30, vTis.x), pit = smoothstep(0.80, 0.93, dots.a)*smoothstep(0.62, 0.84, m1 + 0.25*hollow)*near;
  vec3 ivory = mix(vec3(0.47,0.385,0.275), vec3(0.735,0.665,0.545), clamp(0.12 + m3*0.55 + m5*0.35 + hv*0.20 + 0.16*(m1 - 0.5), 0.0, 1.0));
  ivory = mix(ivory, vec3(0.44,0.245,0.150), 0.30*smoothstep(0.52, 0.85, m1)*smoothstep(0.35, 0.75, m3) + 0.22*smoothstep(0.55, 0.95, m5)*m1);   // traces of blood and fat in the surface
  ivory *= 0.94 + 0.10*grain.a*near; ivory = mix(ivory, ivory*vec3(0.42,0.30,0.22), 0.45*pit);
  vec3 gristle = mix(vec3(0.52,0.585,0.585), vec3(0.72,0.75,0.69), m1);                                     // cartilage and discs
  diffuseColor.rgb = mix(ivory, gristle, soft); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36,0.205,0.125), 0.42*hollow*(0.6 + 0.4*m1));
  gTend = 0.0; gGrain = 0.45 + 0.3*m1;
  gRough = mix(0.50 + 0.16*m1 - 0.06*m3, 0.28, soft); gBump = ((grain.rgb*2.0 - 1.004)*0.030 - (dots.rgb*2.0 - 1.004)*0.5*pit)*near*(1.0 - 0.8*soft);
  gScatter = mix(vec3(0.20,0.13,0.08), vec3(0.22,0.20,0.18), soft);`;

// Direction of the surface as a colour, for the shade in narrow places (render/contact.ts), of the solid parts.
export function facingMaterial(shared: SharedUniforms) {
  const mat = new THREE.MeshNormalMaterial();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float aPart; attribute vec4 aTis; varying float vRim; varying float vGone; uniform sampler2D uState; uniform sampler2D uTint;`)
      .replace('#include <project_vertex>', `vec4 pe = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0), st = texelFetch(uState, ivec2(int(aPart) % 1024, 0), 0);
  transformed += (texelFetch(uTint, ivec2(int(aPart) % 1024, 1), 0).rgb * 2.0 - 1.0) * pe.r * 0.018;
#include <project_vertex>
  vRim = aTis.w; vGone = pe.g; if (st.b < 0.5 || st.g > 0.5) gl_Position = vec4(4.0,4.0,4.0,1.0);`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying float vRim; varying float vGone;${GRAIN}void main() {\n\tif (vRim > 0.55) discard; // the frayed edge of a sheet, as in MUSCLE\n\tif (vGone > 0.02 && grain(gl_FragCoord.xy) < vGone) discard; // as the body itself`);
    addMorph(sh, shared);
  };
  mat.customProgramCacheKey = () => 'facing';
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

/** Depth as if the point were 8 mm nearer: a line lies on the surface, and where it cuts through the swell of a muscle it still shows. */
const NEARER = /* glsl */`{ vec4 near = projectionMatrix * vec4(mv.xy, mv.z + 0.008, 1.0); gl_Position.z = near.z / near.w * gl_Position.w; }`;
/** Radius of the tube that a line is made as, in metres. The shader draws it thicker or finer from there. */
export const TUBE = 0.0042;
/** Pixels: half the width of a line at least, its dark edge, and the length of one repeat of its dashes. */
const THIN = 1.15, EDGE = 1.2, REPEAT = 17;
/** Metres that one CSS pixel covers, a metre away from the camera, and how often the dashes are doubled so that they can be told apart from there. In steps, or they would crawl along the line while the view zooms. */
export function lineScale(uniforms: Record<string, THREE.IUniform>, pixel: number, distance: number) {
  const d = uniforms.uDash.value as THREE.Vector4, repeat = (d.x + d.y + d.z + d.w) * 0.0016; uniforms.uPixel.value = pixel;
  uniforms.uScale.value = repeat ? 2 ** Math.max(0, Math.ceil(Math.log2(REPEAT * pixel * distance / repeat))) : 1;
}
/** A fascial line: a flat band in its own colour with a dark edge, which sets it off from muscle, pale fascia and other lines. Its dashes tell it apart without the colour.
    pass 0 = where it lies open, 1 = where the body covers it, 2 = the dark edge. radius: in metres */
export function lineMaterial(color: THREE.ColorRepresentation, dash: string, pass: number, radius: number = TUBE) {
  const d = (dash || '').split(/\s+/).filter(Boolean).map(Number);
  const pat: [number, number, number, number] = [d[0] || 0, d[1] || 0, d[2] || 0, d[3] || 0];
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uLen: { value: 1 }, uI: { value: 1 }, uUnder: { value: 0.3 }, // uI: how strongly it is drawn, uUnder: where it is covered
      uDash: { value: new THREE.Vector4(...pat) }, uPulse: { value: -1 }, uFlow: { value: 1 }, uPass: { value: pass }, uRadius: { value: radius }, uPixel: { value: 0.0006 }, uScale: { value: 1 },
    },
    transparent: true, depthWrite: false,
    depthFunc: pass === 1 ? THREE.GreaterDepth : THREE.LessEqualDepth,
    vertexShader: /* glsl */`
      #include <common>
      #include <morphtarget_pars_vertex>
      uniform float uPass; uniform float uRadius; uniform float uPixel; varying float vU; varying vec3 vN; varying vec3 vV;
      void main(){
        #include <morphinstance_vertex>
        #include <beginnormal_vertex>
        #include <morphnormal_vertex>
        #include <begin_vertex>
        #include <morphtarget_vertex>
        vec3 out1 = normalize(objectNormal); float far = uPixel * -(modelViewMatrix * vec4(transformed, 1.0)).z;
        transformed += out1 * (max(uRadius, far * ${THIN}) + (uPass > 1.5 ? max(0.0012, far * ${EDGE}) : 0.0) - ${TUBE});
        vU = uv.x; vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        vN = normalize(normalMatrix * objectNormal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; ${NEARER} }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uTime; uniform float uLen; uniform float uI; uniform float uUnder; uniform vec4 uDash; uniform float uPulse; uniform float uFlow; uniform float uPass; uniform float uScale;
      varying float vU; varying vec3 vN; varying vec3 vV;
      void main(){
        float nv = abs(dot(normalize(vN), normalize(vV)));
        if (uPass > 1.5) { gl_FragColor = vec4(0.012, 0.018, 0.032, 0.85 * smoothstep(0.0, 0.35, nv) * uI); return; }
        float s = (vU * uLen * 1000.0 / 1.6 - uTime * 14.0 * uFlow) / uScale;   // dash units ~1.6 mm
        float per = uDash.x + uDash.y + uDash.z + uDash.w, on = 1.0;
        if (per > 0.0) {
          float m = mod(s, per), soft = min(fwidth(s), 1.5); // both ends of a dash fade over a pixel
          float a = smoothstep(-soft, soft, m) * (1.0 - smoothstep(uDash.x - soft, uDash.x + soft, m)) + smoothstep(per - soft, per + soft, m), b = uDash.z > 0.0 ? smoothstep(uDash.x + uDash.y - soft, uDash.x + uDash.y + soft, m) * (1.0 - smoothstep(per - uDash.w - soft, per - uDash.w + soft, m)) : 0.0;
          on = clamp(a + b, 0.0, 1.0);
        }
        float pulse = 0.0;
        if (uPulse >= 0.0) { float dp = (vU - uPulse) * uLen; pulse = min(1.0, exp(-dp*dp/0.0016) * 1.4); }
        vec3 own = mix(uColor * mix(0.16, 1.0, on) * (0.62 + 0.38 * nv), vec3(1.0), 0.75 * pulse);
        gl_FragColor = vec4(pow(own, vec3(1.0 / 2.2)), (uPass < 0.5 ? 1.0 : uUnder) * uI);
      }`,
  });
}

/** The stations of a line: marks of its own shape in its colour, with a dark rim. They are never tiny; where the body covers them they are hidden, unless the line is the one in front. */
export function stationMaterial(shared: SharedUniforms, color: THREE.ColorRepresentation, shape: NodeShape = 'circle') {
  const edge = { circle: 'length(p)', square: 'max(abs(p.x), abs(p.y)) * 1.18', diamond: 'abs(p.x) + abs(p.y)', hex: 'max(abs(p.x) * 0.866 + abs(p.y) * 0.5, abs(p.y)) * 1.04' }[shape];
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uMorph: shared.uMorph, uHalf: { value: 400 }, uRatio: { value: 1 }, uLeast: { value: 7 }, uI: { value: 1 } }, // half the height of the picture and the pixel ratio, in pixels of the canvas; uLeast: least width in CSS pixels
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec3 aPosF; uniform float uMorph; uniform float uHalf; uniform float uRatio; uniform float uLeast;
      void main(){
        vec4 mv = modelViewMatrix * vec4(mix(position, aPosF, uMorph), 1.0); gl_Position = projectionMatrix * mv; ${NEARER}
        gl_PointSize = clamp(0.015 * projectionMatrix[1][1] * uHalf / -mv.z, uLeast * uRatio, 20.0 * uRatio); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uI;
      void main(){
        vec2 p = (gl_PointCoord - 0.5) * 2.0; float r = ${edge}, soft = fwidth(length(p));
        vec3 col = mix(uColor, vec3(0.004, 0.006, 0.012), smoothstep(0.70 - soft, 0.70 + soft, r)); // the colour of the line, a dark rim
        gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), (1.0 - smoothstep(1.0 - 1.5 * soft, 1.0, r)) * uI); }`,
  });
}
