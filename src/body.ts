import * as THREE from 'three';
import type { MergedArrays } from './mesh/merge';

// One BufferGeometry per merged pack. The arrays come from src/mesh. The female shape is a plain vertex attribute that the shaders
// blend in with uMorph (see addMorph in materials.ts): three's own morph targets fetch it from a texture for every vertex in every pass.
export function bodyGeometry(d: MergedArrays) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.normal, 3));
  g.setAttribute('aPosF', new THREE.BufferAttribute(d.positionF, 3));
  g.setAttribute('aNormF', new THREE.BufferAttribute(packNormals(d.normalF), 4, true));
  g.setAttribute('aPart', new THREE.BufferAttribute(d.aPart, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(d.aT, 1, true));
  g.setAttribute('aAO', new THREE.BufferAttribute(d.aAO, 1, true));
  g.setAttribute('aAxis', new THREE.BufferAttribute(d.aAxis, 3, true)); g.setAttribute('aSh', new THREE.BufferAttribute(d.aSh, 3, true));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...d.center), d.radius * 1.2);
  return g;
}

// Unit vectors as normalised int16. The fourth value is padding: graphics cards want attributes on 4-byte boundaries.
export function packNormals(n: Float32Array): Int16Array {
  const o = new Int16Array(n.length / 3 * 4);
  for (let i = 0, j = 0; i < n.length; i += 3, j += 4) { o[j] = Math.round(n[i] * 32767); o[j + 1] = Math.round(n[i + 1] * 32767); o[j + 2] = Math.round(n[i + 2] * 32767); }
  return o;
}
