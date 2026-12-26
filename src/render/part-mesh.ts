import * as THREE from 'three';
import { drawsPart, frustumPlanes, outside, partBoxes, RangeList, type Pass, type PartBox } from './ranges';

// A mesh that submits only the parts its pass shows and that can be on screen. Meshes of one pack share the vertex and index
// buffers; each has its own geometry object because the draw range lives there. The first range is drawn by three itself, the
// others right after it with the same GL state, so the order is that of the index buffer.
const PAD = 0.045;                     // metres a vertex shader may move a vertex out of its part's box: lift 0.018 + shrink 0.024
const vp = new THREE.Matrix4(), planes = new Float32Array(24), eye = new THREE.Vector3();
/** Distance from the eye to the box of part i, 0 inside it. */
function gap(b: Float32Array, i: number, e: THREE.Vector3) {
  const o = i * 6, x = Math.max(b[o] - e.x, 0, e.x - b[o + 3]), y = Math.max(b[o + 1] - e.y, 0, e.y - b[o + 4]), z = Math.max(b[o + 2] - e.z, 0, e.z - b[o + 5]); return Math.sqrt(x * x + y * y + z * z);
}

// Every part has a coarse and a fine list of triangles over the same vertices. The coarse one is enough while its edges are shorter than
// this many pixels: the whole figure costs no more than without the fine one, and close up most parts are outside the view.
const FINE_PX = 7;
let lens = 1; // pixels per unit of size / distance
/** Tell the size of the picture in real pixels: `height` for a camera with this vertical angle. */
export function setLens(height: number, fov: number) { lens = height / 2 / Math.tan(fov * Math.PI / 360); }

export interface PartRef extends PartBox { gid: number; io: number; nf: number; fineIo: number; fineNf: number; edge: number } // edge: length of the coarse edges in metres
export interface PartPack { geometry: THREE.BufferGeometry; parts: readonly PartRef[]; boxes: Float32Array; state: Uint8Array; width: number }
/** `state`: the bytes of the state texture, `width` texels wide. */
export const partPack = (geometry: THREE.BufferGeometry, parts: readonly PartRef[], state: Uint8Array, width: number): PartPack => ({ geometry, parts, boxes: partBoxes(parts), state, width });

export class PartMesh<M extends THREE.Material = THREE.Material> extends THREE.Mesh<THREE.BufferGeometry, M> {
  covered = false;                     // hidden by the closed skin: nothing is drawn
  readonly ranges: RangeList; private offsets: Int32Array; private bytes: number;
  constructor(readonly pack: PartPack, material: M, readonly pass: Pass) {
    const g = new THREE.BufferGeometry(), from = pack.geometry;
    for (const k in from.attributes) g.setAttribute(k, from.attributes[k]);
    g.setIndex(from.index); g.boundingSphere = from.boundingSphere;   // three sorts passes by the sphere's centre
    super(g, material);
    this.frustumCulled = false; this.visible = false;
    this.ranges = new RangeList(pack.parts.length); this.offsets = new Int32Array(pack.parts.length);
    this.bytes = from.index!.array.BYTES_PER_ELEMENT;
    this.onAfterRender = r => this.drawRest(r as THREE.WebGLRenderer);
  }
  /** Rebuild the ranges from the part states. Returns the number of triangles. */
  update(view: Float32Array, pad: number, eye: THREE.Vector3): number {
    const { parts, boxes, state, width } = this.pack, r = this.ranges; r.clear(); if (this.covered) { this.visible = false; return 0; }
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]; if (!drawsPart(state, width, p.gid, this.pass) || outside(view, boxes, i, pad)) continue;
      if (p.fineNf && p.edge * lens > FINE_PX * gap(boxes, i, eye)) r.add(p.fineIo, p.fineNf * 3); else r.add(p.io, p.nf * 3);
    }
    this.visible = r.n > 0; this.geometry.setDrawRange(r.starts[0], r.n ? r.counts[0] : 0);
    return r.total / 3;
  }
  private drawRest(renderer: THREE.WebGLRenderer) {
    const { starts, counts, n, total } = this.ranges; if (n < 2) return;
    const gl = renderer.getContext() as WebGL2RenderingContext, type = this.bytes === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    if (renderer.extensions.has('WEBGL_multi_draw')) {
      for (let i = 1; i < n; i++) this.offsets[i] = starts[i] * this.bytes;
      (renderer.extensions.get('WEBGL_multi_draw') as WEBGL_multi_draw).multiDrawElementsWEBGL(gl.TRIANGLES, counts, 1, type, this.offsets, 1, n - 1);
    } else for (let i = 1; i < n; i++) gl.drawElements(gl.TRIANGLES, counts[i], type, starts[i] * this.bytes);
    renderer.info.update(total - counts[0], gl.TRIANGLES, 1);
  }
}

/** Refresh every PartMesh directly in `scene` for this camera (its matrices must be current). Returns the number of triangles. */
export function updateParts(scene: THREE.Scene, camera: THREE.Camera, pad = PAD): number {
  frustumPlanes(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements, planes);
  eye.setFromMatrixPosition(camera.matrixWorld);
  let tris = 0; for (const o of scene.children) if (o instanceof PartMesh) tris += o.update(planes, pad, eye);
  return tris;
}
/** Keep the parts of `scene` up to date: three calls this at the start of each render, after updating the camera. */
export function trackParts(scene: THREE.Scene) { scene.onBeforeRender = (_r, _s, camera) => { updateParts(scene, camera); }; }
