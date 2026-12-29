import * as THREE from 'three';
import { fetchPack } from '../mesh/decode';
import { mergePack } from '../mesh/merge';

// The underlay: one plain mesh of the body, drawn under the figure on phones only. It is a pack like the muscles and bones
// (same format, same decoder), but loadBody does not wait for it, so desktop never downloads it.
// Attributes: position / normal (male) and aPosF / aNormF (female morph target), as the figure's shader reads them.
export async function loadUnderlay(url: string): Promise<THREE.BufferGeometry> {
  const pack = mergePack(await fetchPack(new URL(url, document.baseURI).href, () => {}, url), 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pack.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pack.normal, 3));
  g.setAttribute('aPosF', new THREE.BufferAttribute(pack.positionF, 3));
  g.setAttribute('aNormF', new THREE.BufferAttribute(pack.normalF, 3));
  g.setIndex(new THREE.BufferAttribute(pack.index, 1));
  g.computeBoundingSphere();
  return g;
}

// Where the underlay pack is: set by the host on #stage (data-underlay), else next to the page.
export function underlayUrl(): string {
  return document.querySelector<HTMLElement>('#stage')?.dataset.underlay ?? 'underlay.json';
}
