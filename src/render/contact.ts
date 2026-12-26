import * as THREE from 'three';
import { trackParts } from './part-mesh';
import type { SharedUniforms } from '../types';

// Shade in the narrow places: where two muscles meet, under a jaw, between toes. The soft shadows stored per vertex are too coarse for that.
// Before each frame the solid parts are drawn once more at half the resolution, depth and direction only; from that picture every pixel gets the
// share of its near surroundings that is open and whether something close by stands between it and the main lamp. The materials read both
// (CONTACT_GLSL). Nothing is drawn over the finished picture, so edges stay as smooth as the canvas makes them.
const REACH = 0.030, SHADE = 0.040;   // metres that are searched for something in the way: around the point, towards the lamp
const FULL = `varying vec2 vUv; void main(){ vUv = position.xy*0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const PACK = /* glsl */`
vec2 packZ(float z){ float v = clamp(z/12.0, 0.0, 0.99999)*255.0; return vec2(floor(v)/255.0, fract(v)); }
float unpackZ(vec2 v){ return (v.x*255.0 + v.y)*12.0/255.0; }`;

/** For the materials: x: open share of the near surroundings, y: light of the main lamp. The four nearest points count as far as they are on the same surface.
    Sets gHidden when all four show something nearer: the point is covered, so its costly shading can be left out. */
export const CONTACT_GLSL = /* glsl */`
uniform sampler2D uContact; uniform vec3 uContactAt; ${PACK}
bool gHidden = false;
vec2 contact(float z) {
  if (uContactAt.z < 0.5) return vec2(1.0);
  vec2 at = gl_FragCoord.xy*uContactAt.xy - 0.5, f = fract(at); ivec2 i = ivec2(floor(at)), last = textureSize(uContact, 0) - 1; vec2 sum = vec2(0.0); float all = 1e-4, most = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1); vec4 c = texelFetch(uContact, clamp(i + o, ivec2(0), last), 0); vec2 b = mix(1.0 - f, f, vec2(o));
    float d = unpackZ(c.zw), w = (b.x*b.y + 0.02)*max(0.0, 1.0 - abs(d - z)/(0.006 + 0.004*z)); sum += c.xy*w; all += w; most = max(most, d);
  }
  gHidden = z > most + 0.004 + 0.002*z;
  return all > 0.002 ? sum/all : vec2(1.0);
}`;

const LOOK = /* glsl */`
varying vec2 vUv; uniform sampler2D tDepth; uniform sampler2D tNormal; uniform vec4 uProj; uniform vec2 uClip; uniform vec3 uLamp; uniform vec2 uSize; ${PACK}
float viewZ(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).x; return d > 0.99999 ? 1e3 : uClip.x*uClip.y/(uClip.y - d*(uClip.y - uClip.x)); }
vec3 place(vec2 uv, float z){ return vec3((uv*2.0 - 1.0 + uProj.zw)*z/uProj.xy, -z); }
void main() {
  float z = viewZ(vUv); if (z > 100.0) { gl_FragColor = vec4(1.0); return; }
  vec3 p = place(vUv, z), n = normalize(textureLod(tNormal, vUv, 0.0).xyz*2.0 - 1.0);
  float turn = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), reach = min(${REACH.toFixed(3)}*uProj.y*0.5/z, 0.16), sum = 0.0;
  for (int i = 0; i < 14; i++) { // a spiral, denser in the middle
    float t = (float(i) + turn)/14.0, a = float(i)*2.399963 + turn*6.283; vec2 uv = vUv + vec2(cos(a)*uSize.y/uSize.x, sin(a))*reach*t*t + vec2(cos(a), sin(a))/uSize;
    vec3 v = place(uv, viewZ(uv)) - p; float d2 = dot(v, v), k = max(0.0, 1.0 - d2/${(REACH * REACH).toFixed(6)});
    sum += k*k*max(0.0, dot(v, n)/sqrt(d2 + 1e-8) - 0.12 - 0.0004/sqrt(d2 + 1e-8));
  }
  float open = 1.0 - min(1.0, sum/14.0*2.5), lit = 1.0; vec3 from = p + n*(0.0006 + 0.0010*z);
  for (int i = 0; i < 12; i++) { // towards the lamp
    float t = (float(i) + 0.3 + 0.7*turn)/12.0; vec3 q = from + uLamp*${SHADE.toFixed(3)}*t*t; vec2 uv = (q.xy*uProj.xy/-q.z - uProj.zw)*0.5 + 0.5; float over = -q.z - viewZ(uv);
    if (over > 0.0004 && over < 0.030) lit = min(lit, smoothstep(0.55, 1.0, t));
  }
  gl_FragColor = vec4(open, lit, packZ(z));
}`;
// evens out the noise of 4 x 4 pixels, only between points of one surface
const CALM = /* glsl */`
varying vec2 vUv; uniform sampler2D tLook; ${PACK}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), most = textureSize(tLook, 0) - 1; vec4 c = texelFetch(tLook, at, 0); float z = unpackZ(c.zw), all = 0.0; vec2 sum = vec2(0.0);
  for (int y = -2; y < 3; y++) for (int x = -2; x < 3; x++) { vec4 s = texelFetch(tLook, clamp(at + ivec2(x, y), ivec2(0), most), 0); float w = max(0.0, 1.0 - abs(unpackZ(s.zw) - z)/(0.004 + 0.002*z)); if (abs(x) + abs(y) == 4) w *= 0.4; sum += s.xy*w; all += w; }
  gl_FragColor = vec4(sum/max(all, 1e-4), c.zw);
}`;

export interface Contact {
  parts: THREE.Scene;     // what casts and receives this shade: the solid parts
  scenes: THREE.Scene[];  // to compile
  /** Before the frame. on: false = leave it out. */
  draw(camera: THREE.PerspectiveCamera, lamp: THREE.DirectionalLight, on: boolean): void;
}
export function createContact(renderer: THREE.WebGLRenderer, shared: SharedUniforms): Contact {
  const parts = new THREE.Scene(); trackParts(parts, 0.5); // half the resolution
  const near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false } as const;
  const first = new THREE.WebGLRenderTarget(1, 1, { ...near, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const look = new THREE.WebGLRenderTarget(1, 1, { ...near, depthBuffer: false }), calm = new THREE.WebGLRenderTarget(1, 1, { ...near, depthBuffer: false });
  const lookMat = contactMaterial('look'), calmMat = contactMaterial('calm'), u = lookMat.uniforms;
  u.tDepth.value = first.depthTexture; u.tNormal.value = first.texture; calmMat.uniforms.tLook.value = look.texture; shared.uContact.value = calm.texture;
  const plane = new THREE.PlaneGeometry(2, 2), flat = new THREE.OrthographicCamera(), page = (m: THREE.Material) => { const s = new THREE.Scene(), q = new THREE.Mesh(plane, m); q.frustumCulled = false; s.add(q); return s; }, a = page(lookMat), b = page(calmMat);
  const size = new THREE.Vector2(), from = new THREE.Vector3(), to = new THREE.Vector3();
  function draw(camera: THREE.PerspectiveCamera, lamp: THREE.DirectionalLight, on: boolean) {
    const at = shared.uContactAt.value; at.z = on ? 1 : 0; if (!on) return;
    renderer.getDrawingBufferSize(size); const w = Math.max(1, size.x >> 1), h = Math.max(1, size.y >> 1);
    if (first.width !== w || first.height !== h) for (const t of [first, look, calm]) t.setSize(w, h);
    at.x = w / size.x; at.y = h / size.y;
    const e = camera.projectionMatrix.elements; u.uProj.value.set(e[0], e[5], e[8], e[9]); u.uClip.value.set(camera.near, camera.far); u.uSize.value.set(w, h);
    camera.updateMatrixWorld(); lamp.updateWorldMatrix(true, false); lamp.target.updateWorldMatrix(true, false);
    u.uLamp.value.copy(from.setFromMatrixPosition(lamp.matrixWorld).sub(to.setFromMatrixPosition(lamp.target.matrixWorld)).transformDirection(camera.matrixWorldInverse));
    const before = renderer.getRenderTarget(); renderer.setClearColor(0x8080ff, 1);
    renderer.setRenderTarget(first); renderer.clear(); renderer.render(parts, camera);
    renderer.setRenderTarget(look); renderer.render(a, flat); renderer.setRenderTarget(calm); renderer.render(b, flat);
    renderer.setRenderTarget(before); renderer.setClearColor(0, 0);
  }
  return { parts, scenes: [parts, a, b], draw };
}
export function contactMaterial(step: 'look' | 'calm') {
  return new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader: step === 'look' ? LOOK : CALM, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: step === 'look' ? { tDepth: { value: null }, tNormal: { value: null }, uProj: { value: new THREE.Vector4(1, 1, 0, 0) }, uClip: { value: new THREE.Vector2(0.05, 40) }, uLamp: { value: new THREE.Vector3(0, 1, 0) }, uSize: { value: new THREE.Vector2(1, 1) } } : { tLook: { value: null } } });
}
