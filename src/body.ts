import * as THREE from 'three';
import type { Drawn } from './mesh';

// One BufferGeometry per drawn pack (src/mesh/detail). The female shape is a plain vertex attribute that the shaders blend in with
// uMorph (see addMorph in materials.ts): three's own morph targets fetch it from a texture for every vertex in every pass.
export function bodyGeometry(d: Drawn) {
  const g = new THREE.BufferGeometry(), set = (name: string, a: THREE.TypedArray, size: number, unit = false) => g.setAttribute(name, new THREE.BufferAttribute(a, size, unit));
  set('position', d.position, 3); set('normal', d.normal, 4, true);
  set('aPosF', d.positionF, 3); set('aNormF', d.normalF, 4, true);
  set('aPart', d.aPart, 1); set('aFib', d.aFib, 4, true); set('aSky', d.aSky, 4, true); set('aTis', d.aTis, 4, true); set('aSh', d.aSh, 4, true);
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...d.center), d.radius * 1.2);
  return g;
}
