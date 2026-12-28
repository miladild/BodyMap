// The plaster look of the phone view: white muscle and bone with one light, no colour but the lit parts in blue. Same light and ramps as
// look/live/stage3d.src.js (plasterLight, plasterColor). The shader reads the same state texture as materials.ts, so a part is hidden,
// lifted and dissolved exactly as on the desktop; only its colour is different. Colours are display values: no tone mapping here.
import * as THREE from 'three';
import { GRAIN } from '../materials';
import type { SharedUniforms } from '../types';

const LOOK_GLSL = /* glsl */`
float plasterWrap(float ndl, float wrap) { return clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0); }
float plasterLight(vec3 N, float ao) { // N in view space: the lights stay with the camera, so the figure is lit the same from every side
  vec3 keyDir = normalize(vec3(-0.62, 0.55, 0.50)), domeDir = vec3(0.0, 1.0, 0.0), rimDir = normalize(vec3(0.90, 0.25, -0.35));
  float key = plasterWrap(dot(N, keyDir), 0.60), dome = plasterWrap(dot(N, domeDir), 0.50), rim = plasterWrap(dot(N, rimDir), 0.40);
  float l = clamp((0.70 * key + 0.18 * dome + 0.12 * rim) * 1.18, 0.0, 1.0);
  return clamp(l * mix(0.37, 1.0, ao), 0.0, 1.0);
}
vec3 ramp4(vec3 c0, vec3 c1, vec3 c2, vec3 c3, float t) {
  float x = clamp(t, 0.0, 1.0) * 3.0;
  if (x < 1.0) return mix(c0, c1, x);
  if (x < 2.0) return mix(c1, c2, x - 1.0);
  return mix(c2, c3, x - 2.0);
}`;

// Muscle ramp, bone and tendon ramp, lit blue ramp (mixed 35% with flat signal blue), pale blue ramp for the muscles of the lit thing.
const VERT = /* glsl */`
uniform sampler2D uState; uniform sampler2D uTint; uniform float uMorph;
attribute float aPart; attribute vec3 aPosF; attribute vec4 aNormF; attribute vec4 aTis; attribute vec4 aSky;
varying vec3 vN; varying float vAo; varying float vTen; varying float vRim; varying float vGone; varying float vCls; varying float vFas;
void main() {
  ivec2 tc = ivec2(int(aPart) % 1024, int(aPart) / 1024), t1 = ivec2(int(aPart) % 1024, 1);
  vec4 st = texelFetch(uState, tc, 0), pe = texelFetch(uState, t1, 0);
  vec3 pos = mix(position, aPosF, uMorph);
  vN = normalize(normalMatrix * mix(normal, aNormF.xyz, uMorph));
  pos += (texelFetch(uTint, t1, 0).rgb * 2.0 - 1.0) * pe.r * 0.018; // the lift: a layer that is peeled moves aside
  // aTis.x: the contact shade baked into the pack (the grooves between muscles); aSky.w: the open share (how much of the sky a point sees).
  // Both are curved so that the grooves go dark, as in look/renders: a crevice that sees little of the sky is nearly black.
  vAo = pow(clamp(aTis.x, 0.0, 1.0), 1.6) * mix(0.6, 1.0, pow(clamp(aSky.w, 0.0, 1.0), 1.5)); vTen = aTis.y; vRim = aTis.w; vGone = pe.g;
  vCls = st.r >= 0.6 ? 2.0 : st.r >= 0.2 ? 3.0 : 0.0;                 // 2 lit, 3 pale, 0 normal
  vFas = texelFetch(uTint, tc, 0).a > 0.25 ? 1.0 : 0.0;               // tendon and fascia take the bone ramp
  // the same test as materials.ts: shown when visible and not a ghost
  bool show = st.b > 0.5 && st.g < 0.5;
  if (!show) { gl_Position = vec4(4.0, 4.0, 4.0, 1.0); return; }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;

const FRAG = /* glsl */`
uniform float uBone;
varying vec3 vN; varying float vAo; varying float vTen; varying float vRim; varying float vGone; varying float vCls; varying float vFas;
void main() {
  if (vRim > 0.8) discard;                                              // the frayed edge of a sheet
  if (vGone > 0.02 && grain(gl_FragCoord.xy) < vGone) discard;          // a layer that is switched on or off dissolves
  vec3 N = gl_FrontFacing ? normalize(vN) : -normalize(vN);
  float light = plasterLight(N, vAo) * (1.0 - 0.10 * (1.0 - smoothstep(0.0, 0.35, abs(N.z)))); // a light darkening where the view grazes
  vec3 muscle = ramp4(vec3(123.0, 132.0, 144.0) / 255.0, vec3(170.0, 176.0, 186.0) / 255.0, vec3(216.0, 217.0, 220.0) / 255.0, vec3(252.0, 251.0, 248.0) / 255.0, light);
  vec3 bone = ramp4(vec3(133.0, 138.0, 146.0) / 255.0, vec3(180.0, 183.0, 188.0) / 255.0, vec3(228.0, 227.0, 223.0) / 255.0, vec3(254.0, 252.0, 248.0) / 255.0, light);
  float tb = max(uBone, max(vFas, smoothstep(0.5, 0.9, vTen)));
  vec3 col = mix(muscle, bone, tb);
  vec3 lit = mix(ramp4(vec3(10.0, 28.0, 150.0) / 255.0, vec3(20.0, 52.0, 220.0) / 255.0, vec3(43.0, 80.0, 255.0) / 255.0, vec3(100.0, 130.0, 255.0) / 255.0, light), vec3(35.0, 72.0, 255.0) / 255.0, 0.35);
  vec3 pale = ramp4(vec3(116.0, 132.0, 196.0) / 255.0, vec3(157.0, 173.0, 234.0) / 255.0, vec3(198.0, 209.0, 252.0) / 255.0, vec3(234.0, 239.0, 255.0) / 255.0, light);
  if (vCls > 2.5) col = pale; else if (vCls > 1.5) col = lit;
  gl_FragColor = vec4(col, 1.0);
}`;

/** One material for the muscles and one for the bones; both read the same shared textures and morph value as the desktop. */
export function plasterMaterial(shared: SharedUniforms, bone: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { uState: shared.uState, uTint: shared.uTint, uMorph: shared.uMorph, uBone: { value: bone ? 1 : 0 } },
    vertexShader: VERT,
    fragmentShader: `${LOOK_GLSL}\n${GRAIN}\n${FRAG}`,
  });
}

// The underlay: the plain closing mesh under the figure. No part state (it has no part id, so it is never picked or lit), only the
// female morph; it takes 12 % of the ground colour (look/live: "the underlay mixes 12% ground"), so it reads a shade darker than the muscles.
const UNDER_VERT = /* glsl */`
uniform float uMorph; attribute vec3 aPosF; attribute vec4 aNormF; varying vec3 vN;
void main() {
  vec3 pos = mix(position, aPosF, uMorph);
  vN = normalize(normalMatrix * mix(normal, aNormF.xyz, uMorph));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;
const UNDER_FRAG = /* glsl */`
varying vec3 vN;
void main() {
  vec3 N = gl_FrontFacing ? normalize(vN) : -normalize(vN);
  float light = plasterLight(N, 1.0);
  vec3 col = ramp4(vec3(123.0, 132.0, 144.0) / 255.0, vec3(170.0, 176.0, 186.0) / 255.0, vec3(216.0, 217.0, 220.0) / 255.0, vec3(252.0, 251.0, 248.0) / 255.0, light);
  gl_FragColor = vec4(mix(col, vec3(220.0, 223.0, 227.0) / 255.0, 0.12), 1.0);
}`;

/** The material of the underlay: the plaster of the muscles, 12 % ground, no part state. */
export function underlayMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uMorph: shared.uMorph },
    vertexShader: UNDER_VERT,
    fragmentShader: `${LOOK_GLSL}\n${UNDER_FRAG}`,
  });
}
