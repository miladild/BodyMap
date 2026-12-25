import * as THREE from 'three';
import type { SharedUniforms } from './types';

export const GLSL_NOISE = /* glsl */`
float h13(vec3 p){ p = fract(p*0.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
vec3 bumpN(vec3 surf_pos, vec3 surf_norm, float h){
  vec3 sx = dFdx(surf_pos), sy = dFdy(surf_pos); vec3 r1 = cross(sy, surf_norm), r2 = cross(surf_norm, sx);
  float det = dot(sx, r1); vec2 dh = vec2(dFdx(h), dFdy(h)); vec3 g = sign(det)*(dh.x*r1 + dh.y*r2);
  return normalize(abs(det)*surf_norm - g); }
`;

// Shared uniforms for body materials. The conditions that hide a part in a vertex shader below are repeated in render/ranges.ts.
export function makeShared(stateTex: THREE.DataTexture, tintTex: THREE.DataTexture): SharedUniforms {
  return {
    uState: { value: stateTex }, uTint: { value: tintTex },
    uTime: { value: 0 }, uGhostA: { value: 1 }, uHL: { value: 1 }, uMorph: { value: 0 }, uFocus: { value: 0 },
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

/* kind: 'muscle' | 'bone' ; pass: 0 opaque, 1 ghost */
export function bodyMaterial(kind: 'muscle' | 'bone', pass: 0 | 1, shared: SharedUniforms) {
  const isBone = kind === 'bone';
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: isBone ? 0.62 : 0.46, metalness: 0,
    clearcoat: isBone ? 0.05 : 0.45, clearcoatRoughness: 0.32,
    sheen: isBone ? 0.0 : 0.25, sheenRoughness: 0.55, sheenColor: new THREE.Color(isBone ? 0x000000 : 0xb85a52),
    envMapIntensity: isBone ? 0.75 : 0.95,
    transparent: pass === 1, depthWrite: pass !== 1,
  });
  mat.userData.kind = kind;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uPass: { value: pass }, uBone: { value: isBone ? 1 : 0 } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aPart; attribute float aT; attribute float aAO; attribute vec3 aAxis;
uniform sampler2D uState; uniform sampler2D uTint; uniform float uPass;
varying vec3 vObj; varying vec3 vAx; varying float vT; varying float vAO; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;`)
      .replace('#include <project_vertex>', `vec4 pe0 = texelFetch(uState, ivec2(int(aPart) % 1024, 1), 0); vPe = pe0;
  transformed += (texelFetch(uTint, ivec2(int(aPart) % 1024, 1), 0).rgb * 2.0 - 1.0) * pe0.r * 0.018;
#include <project_vertex>
  ivec2 tc = ivec2(int(aPart) % 1024, int(aPart) / 1024);
  vec4 st = texelFetch(uState, tc, 0); vSt = st; vTn = texelFetch(uTint, tc, 0);
  vObj = transformed; vAx = aAxis; vT = aT; vAO = aAO; vPid = aPart;
  bool show = st.b > 0.5 && (uPass < 0.5 ? st.g < 0.5 : st.g > 0.5);
  if (!show) gl_Position = vec4(4.0, 4.0, 4.0, 1.0);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uPass; uniform float uBone; uniform float uGhostA; uniform float uHL; uniform float uFocus;
varying vec3 vObj; varying vec3 vAx; varying float vT; varying float vAO; varying vec4 vSt; varying vec4 vTn; varying float vPid; varying vec4 vPe;
${GLSL_NOISE}
float gStri; float gTend; float gRough;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  float hv = hash1(vPid + 3.1);
  vec3 p = vObj;
  if (uBone > 0.5) {
    float m1 = vnoise(p*38.0), m2 = vnoise(p*140.0+7.0), m3 = vnoise(p*9.0+2.0);
    vec3 ivory = mix(vec3(0.66,0.57,0.43), vec3(0.82,0.75,0.62), m3*0.7+hv*0.3);
    ivory *= 0.86 + 0.14*m1; ivory = mix(ivory, ivory*vec3(0.92,0.84,0.72), smoothstep(0.55,0.9,m2)*0.5);
    diffuseColor.rgb = ivory; gStri = m2*0.35 + m1*0.25; gTend = 0.0; gRough = 0.5 + 0.22*m1;
  } else {
    vec3 a = normalize(vAx + 1e-5); vec3 ref = abs(a.y) < 0.9 ? vec3(0,1,0) : vec3(1,0,0);
    vec3 b = normalize(cross(a, ref)); vec3 c = cross(a, b);
    float u = dot(p,b), v = dot(p,c), w = dot(p,a);
    float fw = length(fwidth(vec2(u,v)))*900.0;
    float fine = vnoise(vec3(u*900.0, v*900.0, w*14.0));
    float fasc = vnoise(vec3(u*230.0, v*230.0, w*5.0 + 3.0));
    float low = vnoise(p*18.0 + hv*10.0);
    float aa = 1.0 - smoothstep(0.35, 1.1, fw);
    gStri = mix(0.5, fine, aa*0.85)*0.55 + fasc*0.45;
    float kindT = vTn.a;               // 0 muscle, 0.5 tendon/fascia
    float ends = smoothstep(0.055, 0.0, vT) + smoothstep(0.945, 1.0, vT);
    gTend = clamp(max(kindT*2.0, ends*0.85), 0.0, 1.0);
    vec3 deep = vec3(0.15,0.012,0.018), rose = vec3(0.36,0.035,0.042);
    vec3 m = mix(deep, rose, 0.35 + 0.45*hv + 0.25*(low-0.5));
    m *= 0.70 + 0.55*gStri;
    m = mix(m, m*vec3(1.15,0.85,0.9), smoothstep(0.6,0.95,fasc)*0.4);
    vec3 tendon = vec3(0.50,0.46,0.41) * (0.86 + 0.18*fine);
    diffuseColor.rgb = mix(m, tendon, gTend);
    gRough = mix(0.50 - 0.16*gStri, 0.30, gTend);
  }
  // while a muscle is explored, the lit parts take their colour as a whole, not only on the rim; so does a hovered entry (r below 1)
  if (vSt.r > 0.5 && (uFocus > 0.5 || vSt.r < 0.9)) diffuseColor.rgb = mix(diffuseColor.rgb, vTn.rgb * (0.35 + 0.55*gStri), uBone > 0.5 ? 0.45 : 0.85);
  diffuseColor.rgb *= mix(1.0, vAO*vAO, 0.9);
  if (uPass > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3,0.5,0.2)))*1.6, 0.55);
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = gRough;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
normal = bumpN(-vViewPosition, normal, gStri * (uBone > 0.5 ? 0.0012 : mix(0.0016, 0.0006, gTend)));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{
  float nv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float fr = pow(1.0 - nv, 2.6);
  // subsurface-ish warm wrap + thin rim
  totalEmissiveRadiance += diffuseColor.rgb * vec3(0.16,0.03,0.03) * (uBone > 0.5 ? 0.25 : 1.0);
  totalEmissiveRadiance += (uBone > 0.5 ? vec3(0.10,0.09,0.08) : vec3(0.20,0.09,0.09)) * fr * 0.6;
  float hl = vSt.r * uHL;
  totalEmissiveRadiance += vTn.rgb * hl * (0.015 + 0.85*fr*fr) + diffuseColor.rgb * hl * 0.10;
  totalEmissiveRadiance += vec3(1.0,0.82,0.5) * vPe.b * (0.18 + 1.3*fr);
  float hv2 = vSt.a;
  totalEmissiveRadiance += vec3(1.0,0.93,0.8) * hv2 * (0.10 + 0.9*fr);
}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
if (uPass > 0.5) {
  float nv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  float fr = pow(1.0-nv, 1.8);
  gl_FragColor.a = uGhostA * (uBone > 0.5 ? (0.12 + 0.34*fr) : (0.20 + 0.45*fr));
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

export function skinMaterial(shared: SharedUniforms) {
  const mat = new THREE.MeshPhysicalMaterial({ color: 0xc9d6e8, roughness: 0.28, metalness: 0, clearcoat: 0.6, transparent: true, depthWrite: false, envMapIntensity: 1.0, side: THREE.FrontSide });
  mat.userData.op = { value: 0.35 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSkinOp = mat.userData.op;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSkinOp;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
{ float nv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); float fr = pow(1.0-nv, 2.4);
  vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
  float agree = smoothstep(0.25, 0.7, abs(dot(fn, normal)));   // suppress glints on folded slivers
  fr *= agree;
  gl_FragColor.rgb = gl_FragColor.rgb*0.55 + vec3(0.55,0.68,0.85)*fr*0.9;
  gl_FragColor.a = uSkinOp * (0.035 + 0.85*fr); }`);
    addMorph(sh, shared);
  };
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
attribute float aPart; attribute vec3 aSh; uniform sampler2D uState; uniform float uShrink;`)
      .replace('#include <morphtarget_vertex>', `#include <morphtarget_vertex>
  transformed += aSh * 0.025 * uShrink;`)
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
