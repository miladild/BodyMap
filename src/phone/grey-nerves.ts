// All the nerves of the phone's Nerves view as one thin grey layer: one LineSegments object, one draw call, instead of one ribbon per path
// (261 paths would be 261 draw calls). 1 px, #8A9099, drawn over the glass (DESIGN.md section 4, Nerve), morphs between male and female
// with the body. The picked nerve is drawn on top of its own grey line by the scene's blue ribbon. Phone view only.
import * as THREE from 'three';
import type { NervePath } from './scene';

const GREY = new THREE.Vector3(0x8a / 255, 0x90 / 255, 0x99 / 255); // #8A9099 as the shader writes it: no colour conversion on a ShaderMaterial

const VERT = /* glsl */`
uniform float uMorph;
attribute vec3 aFem;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(mix(position, aFem, uMorph), 1.0);
}`;
const FRAG = /* glsl */`
uniform vec3 uColour;
void main() { gl_FragColor = vec4(uColour, 1.0); }`;

export interface GreyNerves {
  object: THREE.LineSegments;
  setMorph(m: number): void;   // 0 male, 1 female
  dispose(): void;
}

/** One segment per pair of neighbouring points of every path. Both forms are stored per vertex; the shader mixes them. */
export function createGreyNerves(paths: readonly NervePath[]): GreyNerves {
  const male: number[] = [], female: number[] = [];
  for (const p of paths) {
    for (let i = 0; i + 1 < p.male.length; i++) {
      const a = p.male[i], b = p.male[i + 1], fa = p.female[i] ?? a, fb = p.female[i + 1] ?? b;
      male.push(a.x, a.y, a.z, b.x, b.y, b.z);
      female.push(fa.x, fa.y, fa.z, fb.x, fb.y, fb.z);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(male, 3));
  geo.setAttribute('aFem', new THREE.Float32BufferAttribute(female, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uMorph: { value: 0 }, uColour: { value: GREY } },
    vertexShader: VERT, fragmentShader: FRAG,
    depthTest: false, depthWrite: false,   // nerves lie inside the body: drawn on top of the glass
  });
  const object = new THREE.LineSegments(geo, mat);
  object.renderOrder = 2; object.frustumCulled = false;
  return {
    object,
    setMorph(m) { mat.uniforms.uMorph.value = m; },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}
