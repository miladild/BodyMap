import * as THREE from 'three';
import type { MergedArrays } from './mesh/merge';

// One BufferGeometry per merged pack, with morph target (female) + per-vertex attributes. The arrays come from src/mesh.
export function bodyGeometry(d: MergedArrays) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.normal, 3));
  g.morphAttributes.position = [new THREE.BufferAttribute(d.positionF, 3)];
  g.morphAttributes.normal = [new THREE.BufferAttribute(d.normalF, 3)];
  g.setAttribute('aPart', new THREE.BufferAttribute(d.aPart, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(d.aT, 1, true));
  g.setAttribute('aAO', new THREE.BufferAttribute(d.aAO, 1, true));
  g.setAttribute('aAxis', new THREE.BufferAttribute(d.aAxis, 3, true)); g.setAttribute('aSh', new THREE.BufferAttribute(d.aSh, 3, true));
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(...d.center), d.radius * 1.2);
  return g;
}
