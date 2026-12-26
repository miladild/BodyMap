// The nerves on the figure. The model has none: the courses are schematic (src/nerve/courses-*.json), and whatever shows them has to say so.
// A nerve is a part like a muscle: it has a part id and its bytes in the state texture, so picking, culling and the coarse and fine triangles
// are those of render/part-mesh.ts. All nerves share one set of buffers; the layer costs nothing while it is off and nothing at rest.
import * as THREE from 'three';
import { facingMaterial } from '../materials';
import { PartMesh, partPack, type PartPack } from '../render/part-mesh';
import { PASS, type Pass } from '../render/ranges';
import type { SharedUniforms, Side } from '../types';
import { idNerveMaterial, nerveMaterial } from './render-material';
import { above, buildNerves, warpFrom, type CourseFile, type NervePart } from './render-path';

export type { CourseFile } from './render-path';
/** Part ids of the nerves: after the bones (from 512), see ID_BASE in mesh/index.ts. */
export const NERVE_GID = 768, NERVE_IDS = 232;
/** The chosen nerve, and the nerves it runs through on its way to the spinal cord. */
const CHOSEN = new THREE.Color('#ffd817'), WAY = new THREE.Color('#ff9a2e');
const EMPH_CHOSEN = 255, EMPH_WAY = 150;
const DEEP = 0.016; // metres: how far a nerve can be picked beside its bounds

export interface NerveLayerOptions {
  courses: readonly CourseFile[];                          // courses-upper.json and courses-lower.json
  parentOf(id: string): string | undefined;                // `from` in nerves-*.json; empty or undefined at the spinal cord
  shared: SharedUniforms;                                  // makeShared() of the app
  state: Uint8Array; tint: Uint8Array; width: number;      // the bytes behind shared.uState and shared.uTint, texels in a row
  shape?: readonly { pm: Float32Array; pf: Float32Array }[]; // muscles and bones: they tell how the female figure differs
  touch?: boolean;                                         // fingers: a wider target
  request(): void;                                         // V.request
}
export interface NerveHit { id: string; side: Side }
export interface NerveLayer {
  object: THREE.Object3D;         // add to V.scene itself, not to a group: part-mesh.ts looks at the children of the scene
  pickObject: THREE.Object3D;     // add to V.pickScene
  contactObject: THREE.Object3D;  // add to contact.parts, if there is one: the shade between a nerve and what it lies on
  readonly ids: readonly string[];
  readonly visible: boolean;
  setVisible(on: boolean): void;
  /** Lights nerves and their way to the spinal cord, dims the others. side: only on that side. null or none: all alike. */
  highlight(ids: readonly string[] | null, side?: Side | null): void;
  /** The nerve under the pointer glows. Takes any part id, -1 for none. */
  hover(gid: number): void;
  /** What V.pick returned: a nerve, or null for a muscle, a bone or nothing. */
  nerveAt(gid: number): NerveHit | null;
  /** Where the nerves are, for the camera; empty when there is no course. */
  box(ids: readonly string[], morph: number, side?: Side | null): THREE.Box3;
  dispose(): void;
}

/** Pixel size for the shaders, right before the draw: the pick pass has another view than the picture. */
const at = new THREE.Vector4();
function sized(m: THREE.Mesh<THREE.BufferGeometry, THREE.Material>) {
  m.onBeforeRender = (r, _s, camera) => { const w = r as THREE.WebGLRenderer; w.getCurrentViewport(at); m.material.userData.pixel.value = 2 * w.getPixelRatio() / (camera.projectionMatrix.elements[5] * Math.max(1, at.w)); };
}
class NerveMesh extends PartMesh {
  trace: PartMesh | null = null;
  constructor(pack: PartPack, material: THREE.Material, pass: Pass, order: number) { super(pack, material, pass); this.renderOrder = order; }
  /** The trace draws the same parts. It is a child, so it is hidden together with this mesh. */
  override update(view: Float32Array, pad: number, eye: THREE.Vector3) { return super.update(view, pad, eye) + (this.trace && this.visible ? this.trace.update(view, pad, eye) : 0); }
}

export function createNerveLayer({ courses, parentOf, shared, state, tint, width, shape, touch, request }: NerveLayerOptions): NerveLayer {
  if (NERVE_GID + NERVE_IDS > width) throw new Error('the state texture is too narrow for the nerves');
  const tubes = buildNerves(courses, { parentOf, gid: NERVE_GID, room: NERVE_IDS, warp: shape?.length ? warpFrom(shape) : undefined }), { parts } = tubes;
  const g = new THREE.BufferGeometry(), set = (name: string, a: THREE.TypedArray, size: number, unit = false) => g.setAttribute(name, new THREE.BufferAttribute(a, size, unit));
  set('position', tubes.position, 3); set('normal', tubes.normal, 4, true); set('aPosF', tubes.positionF, 3); set('aNormF', tubes.normalF, 4, true); set('aPart', tubes.aPart, 1); set('aTis', tubes.aTis, 4, true);
  g.setIndex(new THREE.BufferAttribute(tubes.index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0), 1.2);
  const pack = partPack(g, parts, state, width), wide: PartPack = { ...pack, boxes: pack.boxes.map((v, i) => v + (i % 6 < 3 ? -DEEP : DEEP)) };

  // order: the solid parts are 0, the depth of the see-through ones 1, their colour 3
  const object = new NerveMesh(pack, nerveMaterial(shared, 0), PASS.solid, 0.6), trace = new NerveMesh(pack, nerveMaterial(shared, 1), PASS.solid, 0.4), id = idNerveMaterial(shared), pickObject = new NerveMesh(wide, id, PASS.pick, 0), contactObject = new NerveMesh(pack, facingMaterial(shared), PASS.solid, 0);
  object.name = 'nerves'; object.trace = trace; object.add(trace); id.userData.reach.value = touch ? 11 : 5; for (const m of [object, trace, pickObject]) sized(m);

  const byGid = new Map<number, NervePart>(parts.map(p => [p.gid, p])), ids = [...new Set(parts.map(p => p.id))], known = new Set(ids);
  let visible = false, hovered = -1, chosen = new Set<string>(), way = new Set<string>(), only: Side | null = null, gone = false;
  const onSide = (p: NervePart) => !only || only === 'C' || p.mid || p.side === 'C' || p.side === only;
  function write(p: NervePart) {
    const o = p.gid * 4, o1 = o + width * 4, lit = !onSide(p) ? 0 : chosen.has(p.id) ? EMPH_CHOSEN : way.has(p.id) ? EMPH_WAY : 0, c = lit === EMPH_CHOSEN ? CHOSEN : WAY;
    state[o] = lit; state[o + 1] = 0; state[o + 2] = visible ? 255 : 0; state[o + 3] = visible && p.gid === hovered ? 200 : 0;
    state[o1] = state[o1 + 1] = 0; state[o1 + 2] = visible && chosen.size && !lit ? 255 : 0; state[o1 + 3] = 0;
    tint[o] = lit ? c.r * 255 : 0; tint[o + 1] = lit ? c.g * 255 : 0; tint[o + 2] = lit ? c.b * 255 : 0; tint[o + 3] = 0;
  }
  function show(which: Iterable<NervePart> = parts) { if (gone) return; for (const p of which) write(p); shared.uState.value.needsUpdate = true; shared.uTint.value.needsUpdate = true; request(); }
  for (const p of parts) write(p);

  return {
    object, pickObject, contactObject, ids, get visible() { return visible; },
    setVisible(on) { if (on === visible) return; visible = on; if (!on) hovered = -1; show(); },
    highlight(list, side = null) {
      const next = new Set((list ?? []).filter(x => known.has(x))), up = new Set<string>();
      for (const x of next) for (let y = above(x, z => known.has(z), parentOf); y && !up.has(y); y = above(y, z => known.has(z), parentOf)) if (!next.has(y)) up.add(y);
      if (side === only && next.size === chosen.size && [...next].every(x => chosen.has(x))) return;
      chosen = next; way = up; only = side; show();
    },
    hover(gid) {
      const to = visible && byGid.has(gid) ? gid : -1; if (to === hovered) return;
      const both = [byGid.get(hovered), byGid.get(to)].filter(p => p !== undefined); hovered = to; show(both);
    },
    nerveAt(gid) { const p = byGid.get(gid); return p ? { id: p.id, side: p.side } : null; },
    box(list, morph, side = null) {
      const box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3();
      for (const p of parts) if (list.includes(p.id) && (!side || side === 'C' || p.side === 'C' || p.side === side)) { box.expandByPoint(a.fromArray(p.b).lerp(b.fromArray(p.bf), morph)); box.expandByPoint(a.fromArray(p.b, 3).lerp(b.fromArray(p.bf, 3), morph)); }
      return box;
    },
    dispose() {
      if (gone) return; visible = false; chosen.clear(); way.clear(); show(); gone = true;
      for (const m of [object, trace, pickObject, contactObject]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } g.dispose();
    },
  };
}
