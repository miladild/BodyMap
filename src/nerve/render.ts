// The nerves on the figure. The model has none: the courses are schematic (src/nerve/courses-*.json), and whatever shows them has to say so.
// A nerve is a part like a muscle: it has a part id and its bytes in the state texture, so picking, culling and the coarse and fine triangles
// are those of render/part-mesh.ts. All nerves share one set of buffers; the layer costs nothing while it is off and nothing at rest.
import * as THREE from 'three';
import { facingMaterial } from '../materials';
import { PartMesh, partPack, type PartPack } from '../render/part-mesh';
import { PASS, type Pass } from '../render/ranges';
import { reduceMotion } from '../viewer';
import type { SharedUniforms, Side } from '../types';
import { CHOSEN, idNerveMaterial, nerveMaterial, ROW, WAY } from './render-material';
import { buildNerves, litPaths, RUN, warpFrom, type CourseFile, type Lit, type NervePart } from './render-path';

export type { CourseFile } from './render-path';
/** Part ids of the nerves: after the bones (from 512), see ID_BASE in mesh/index.ts. */
export const NERVE_GID = 768, NERVE_IDS = 232;
const FADE = 0.22; // seconds in which the layer comes or goes
const DEEP = 0.016; // metres: how far a nerve can be picked beside its bounds

export interface NerveLayerOptions {
  courses: readonly CourseFile[];                          // courses-upper.json and courses-lower.json
  parentOf(id: string): string | undefined;                // `from` in nerves-*.json; empty or undefined at the spinal cord
  shared: SharedUniforms;                                  // makeShared() of the app
  state: Uint8Array; width: number;                        // the bytes behind shared.uState, texels in a row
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
  setVisible(on: boolean): void;  // it fades; what can be picked changes at once
  step(dt: number): boolean;      // in every frame: the fade. False when nothing moves
  /** Lights nerves and their way to the spinal cord, dims the others. side: only on that side. to: only their branches to these muscles, with what
      leads there. null: all alike; an empty list: no nerve is meant, all step back. */
  highlight(ids: readonly string[] | null, side?: Side | null, to?: readonly string[] | null): void;
  /** The nerve under the pointer glows. Takes any part id, -1 for none. */
  hover(gid: number): void;
  /** What V.pick returned: a nerve, or null for a muscle, a bone or nothing. */
  nerveAt(gid: number): NerveHit | null;
  /** Where a nerve runs, for its name beside the figure: first and last vertex of its longest path on each side, as far as it is lit. */
  course(id: string): [from: number, to: number][];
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

export function createNerveLayer({ courses, parentOf, shared, state, width, shape, touch, request }: NerveLayerOptions): NerveLayer {
  if (NERVE_GID + NERVE_IDS > width) throw new Error('the state texture is too narrow for the nerves');
  const tubes = buildNerves(courses, { parentOf, gid: NERVE_GID, room: NERVE_IDS, warp: shape?.length ? warpFrom(shape) : undefined }), { parts, paths } = tubes;
  const g = new THREE.BufferGeometry(), set = (name: string, a: THREE.TypedArray, size: number, unit = false) => g.setAttribute(name, new THREE.BufferAttribute(a, size, unit));
  set('position', tubes.position, 3); set('normal', tubes.normal, 4, true); set('aPosF', tubes.positionF, 3); set('aNormF', tubes.normalF, 4, true); set('aPart', tubes.aPart, 1); set('aTis', tubes.aTis, 4, true); set('aPath', tubes.aPath, 2);
  g.setIndex(new THREE.BufferAttribute(tubes.index, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.85, 0), 1.2);
  const pack = partPack(g, parts, state, width), wide: PartPack = { ...pack, boxes: pack.boxes.map((v, i) => v + (i % 6 < 3 ? -DEEP : DEEP)) };

  // one texel for every path and side, see render-material.ts
  const lights = new Float32Array(ROW * Math.max(1, Math.ceil(paths.length * 2 / ROW)) * 4), lightTex = new THREE.DataTexture(lights, ROW, lights.length / 4 / ROW, THREE.RGBAFormat, THREE.FloatType); lightTex.needsUpdate = true;

  // order: the solid parts are 0, the depth of the see-through ones 1, their colour 3
  const show01 = { value: 0 }, object = new NerveMesh(pack, nerveMaterial(shared, 0, lightTex, show01), PASS.solid, 0.6), trace = new NerveMesh(pack, nerveMaterial(shared, 1, lightTex, show01), PASS.solid, 0.4), id = idNerveMaterial(shared, lightTex), pickObject = new NerveMesh(wide, id, PASS.pick, 0), contactObject = new NerveMesh(pack, facingMaterial(shared), PASS.solid, 0);
  object.name = 'nerves'; object.trace = trace; object.add(trace); id.userData.reach.value = touch ? 11 : 5; for (const m of [object, trace, pickObject]) sized(m);

  const byGid = new Map<number, NervePart>(parts.map(p => [p.gid, p])), ids = [...new Set(parts.map(p => p.id))], known = new Set(ids);
  let visible = false, fresh = false, hovered = -1, asked = '', gone = false, lit: Lit = { chosen: new Map(), way: new Map() };
  /** The parts of a nerve: as in the courses, then mirrored. */
  const partOf = new Map<string, NervePart[]>(); for (const p of parts) partOf.set(p.id, [...partOf.get(p.id) ?? [], p]);
  function write(p: NervePart) {
    const o = p.gid * 4; state.fill(0, o, o + 4); state.fill(0, o + width * 4, o + width * 4 + 4); if (!visible && !show01.value) return;
    state[o + 2] = 255; state[o + 3] = p.gid === hovered ? 200 : 0; state[o + width * 4 + 1] = (1 - show01.value) * 255; state[o + width * 4 + 3] = visible ? 0 : 255; // the fade is for the shade that they cast (contactObject)
  }
  function show(which: Iterable<NervePart> = parts) { if (gone) return; for (const p of which) write(p); shared.uState.value.needsUpdate = true; request(); }
  for (const p of parts) write(p);

  return {
    object, pickObject, contactObject, ids, get visible() { return visible; },
    setVisible(on) { if (on === visible) return; visible = on; if (!on) hovered = -1; if (reduceMotion) show01.value = +on; fresh = true; show(); },
    step(dt) {
      const to = +visible; if (show01.value === to || gone) return false; if (fresh) { fresh = false; dt = Math.min(dt, 1 / 60); } // the time since the last frame, which may be long ago
      const by = reduceMotion ? 1 : dt / FADE; show01.value += Math.max(-by, Math.min(by, to - show01.value)); show(); return true;
    },
    highlight(list, side = null, to = null) {
      const next = new Set((list ?? []).filter(x => known.has(x))), back = next.size > 0 || list?.length === 0, key = back ? JSON.stringify([[...next].sort(), side, to && [...to].sort()]) : ''; if (key === asked || gone) return; asked = key;
      const { chosen, way } = lit = litPaths(paths, next, to && new Set(to), parentOf);
      paths.forEach((p, i) => p.at.forEach((at, flip) => {
        const o = (i * 2 + flip) * 4, own = partOf.get(p.id)![flip], on = at >= 0 && (!side || side === 'C' || own.side === 'C' || own.side === side || p.at[1] < 0), far = on ? chosen.get(i) ?? way.get(i) : undefined;
        lights[o] = far === undefined ? 0 : chosen.has(i) ? CHOSEN : WAY; lights[o + 1] = far === undefined ? -1 : Math.min(far, 9); lights[o + 2] = back ? 1 : 0;
      }));
      lightTex.needsUpdate = true; if (visible) request();
    },
    hover(gid) {
      const to = visible && byGid.has(gid) ? gid : -1; if (to === hovered) return;
      const both = [byGid.get(hovered), byGid.get(to)].filter(p => p !== undefined); hovered = to; show(both);
    },
    nerveAt(gid) { const p = byGid.get(gid); return p ? { id: p.id, side: p.side } : null; },
    course(id) {
      const any = lit.chosen.size > 0, far = (i: number) => Math.min(paths[i].whole, any ? lit.chosen.get(i) ?? lit.way.get(i) ?? 0 : Infinity); let best = -1;
      paths.forEach((p, i) => { if (p.id === id && (best < 0 || far(i) > far(best))) best = i; }); if (best < 0 || !far(best)) return [];
      const { sides, rings, at } = paths[best], end = far(best);
      return at.filter(v => v >= 0).map(v => { let n = rings - 1; while (n > 1 && tubes.aTis[(v + n * sides) * 4 + 2] / 65535 * RUN > end) n--; return [v, v + (n + 1) * sides - 1]; });
    },
    box(list, morph, side = null) {
      const box = new THREE.Box3(), a = new THREE.Vector3(), b = new THREE.Vector3();
      for (const p of parts) if (list.includes(p.id) && (!side || side === 'C' || p.side === 'C' || p.side === side)) { box.expandByPoint(a.fromArray(p.b).lerp(b.fromArray(p.bf), morph)); box.expandByPoint(a.fromArray(p.b, 3).lerp(b.fromArray(p.bf, 3), morph)); }
      return box;
    },
    dispose() {
      if (gone) return; visible = false; show01.value = 0; show(); gone = true; lightTex.dispose();
      for (const m of [object, trace, pickObject, contactObject]) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } g.dispose();
    },
  };
}
