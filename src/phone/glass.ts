// The glass body of the nerve view (DESIGN.md section 5, look/README.md "Order of drawing"): the muscles are a see-through shell, the bones stay
// pale and opaque behind it, and the muscles of the picked nerve are faint blue glass. The shaders read the same state texture as look.ts, so a
// part is hidden, peeled and dissolved exactly as in the plaster view. Phone view only: applyGlass(…, false) puts every muscle back.
// Two passes per muscle, as in the reference: a depth-only shell (LessEqual), then the colour where the depth is equal, so that the shells of
// one muscle do not pile up.
import * as THREE from 'three';
import { GRAIN } from '../materials';
import { PartMesh } from '../render/part-mesh';
import { PASS } from '../render/ranges';
import type { SharedUniforms } from '../types';

const VERT = /* glsl */`
uniform sampler2D uState; uniform sampler2D uTint; uniform float uMorph;
attribute float aPart; attribute vec3 aPosF; attribute vec4 aNormF; attribute vec4 aTis;
varying vec3 vN; varying vec3 vV; varying float vCls; varying float vRim; varying float vGone;
void main() {
  ivec2 tc = ivec2(int(aPart) % 1024, int(aPart) / 1024), t1 = ivec2(int(aPart) % 1024, 1);
  vec4 st = texelFetch(uState, tc, 0), pe = texelFetch(uState, t1, 0);
  vec3 pos = mix(position, aPosF, uMorph);
  pos += (texelFetch(uTint, t1, 0).rgb * 2.0 - 1.0) * pe.r * 0.018; // the lift of a peeled layer, as in look.ts
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  vN = normalize(normalMatrix * mix(normal, aNormF.xyz, uMorph));
  vV = normalize(-mv.xyz);
  vCls = st.r >= 0.6 ? 2.0 : st.r >= 0.2 ? 3.0 : 0.0; // 2 lit (blue glass), 3 pale, 0 normal
  vRim = aTis.w; vGone = pe.g;
  // the same test as look.ts and materials.ts: shown when visible and not a ghost
  if (!(st.b > 0.5 && st.g < 0.5)) { gl_Position = vec4(4.0, 4.0, 4.0, 1.0); return; }
  gl_Position = projectionMatrix * mv;
}`;

const DEPTH_FRAG = /* glsl */`
varying float vRim; varying float vGone;
void main() {
  if (vRim > 0.8) discard;
  if (vGone > 0.02 && grain(gl_FragCoord.xy) < vGone) discard;
  gl_FragColor = vec4(0.0);
}`;

const GLASS_FRAG = /* glsl */`
varying vec3 vN; varying vec3 vV; varying float vCls; varying float vRim; varying float vGone;
void main() {
  if (vRim > 0.8) discard;
  if (vGone > 0.02 && grain(gl_FragCoord.xy) < vGone) discard;
  vec3 N = gl_FrontFacing ? normalize(vN) : -normalize(vN);
  float fres = pow(1.0 - abs(dot(N, normalize(vV))), 2.6);   // |N.V|: the rim of a shell is the most opaque
  if (vCls > 1.5 && vCls < 2.5) gl_FragColor = vec4(vec3(35.0, 72.0, 255.0) / 255.0, 0.12 + 0.30 * fres); // lit: faint blue
  else gl_FragColor = vec4(vec3(126.0, 136.0, 150.0) / 255.0, 0.05 + 0.38 * fres);                       // #7E8896
}`;

export interface GlassMaterials { depth: THREE.ShaderMaterial; colour: THREE.ShaderMaterial }

/** Depth only: writes the nearest surface of each muscle, so that the colour pass can keep just that one. */
export function glassDepthMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uState: shared.uState, uTint: shared.uTint, uMorph: shared.uMorph },
    vertexShader: VERT, fragmentShader: `${GRAIN}\n${DEPTH_FRAG}`,
    colorWrite: false, depthWrite: true, depthFunc: THREE.LessEqualDepth, side: THREE.DoubleSide,
  });
}

/** The colour of the same surfaces, where their depth is the nearest one; blended over the bones behind. */
export function glassMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uState: shared.uState, uTint: shared.uTint, uMorph: shared.uMorph },
    vertexShader: VERT, fragmentShader: `${GRAIN}\n${GLASS_FRAG}`,
    transparent: true, depthWrite: false, depthFunc: THREE.EqualDepth, side: THREE.DoubleSide,
  });
}

// One pair of materials for the app's one shared state. Made on first use, disposed with disposeGlass().
let made: { shared: SharedUniforms; mats: GlassMaterials } | null = null;
function materialsFor(shared: SharedUniforms): GlassMaterials {
  if (!made || made.shared !== shared) { made?.mats.depth.dispose(); made?.mats.colour.dispose(); made = { shared, mats: { depth: glassDepthMaterial(shared), colour: glassMaterial(shared) } }; }
  return made.mats;
}

const isBone = (m: THREE.Material) => m.userData.kind === 'bone' || (m as THREE.ShaderMaterial).uniforms?.uBone?.value === 1; // desktop bones, or look.ts plaster bones
interface Swap { material: THREE.Material; order: number; shell: PartMesh }
const swapped = new Map<PartMesh, Swap>();

/** On: every solid muscle of `scene` becomes glass (a depth shell and a colour pass). Off: each one gets back its material and order. Bones are not touched:
    they stay as they are, opaque and pale. Call it after the phone view has set its materials, and again after any change of them. */
export function applyGlass(scene: THREE.Scene, on: boolean, shared: SharedUniforms): void {
  if (on) {
    const { depth, colour } = materialsFor(shared);
    for (const o of [...scene.children]) { // a snapshot: the shells added below are solid muscles too, and must not be given shells of their own
      if (!(o instanceof PartMesh) || o.pass !== PASS.solid || isBone(o.material) || swapped.has(o)) continue;
      const shell = new PartMesh(o.pack, depth, PASS.solid);
      shell.renderOrder = 1; scene.add(shell);
      swapped.set(o, { material: o.material, order: o.renderOrder, shell });
      o.material = colour; o.renderOrder = 3;
    }
  } else {
    for (const [o, s] of swapped) { o.material = s.material; o.renderOrder = s.order; s.shell.removeFromParent(); }
    swapped.clear();
  }
}

/** Frees the glass materials. The muscles must have been restored first. */
export function disposeGlass(): void {
  if (swapped.size) throw new Error('disposeGlass: applyGlass(…, false) first');
  made?.mats.depth.dispose(); made?.mats.colour.dispose(); made = null;
}
