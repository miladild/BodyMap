// The drawn layers of the phone view over the body (DESIGN.md section 4 "Layers", look/README.md "Order of drawing"): the picked line or nerve in
// blue, the added lines and nerves in black or grey, and the lit muscle drawn once more over them, so that nothing added runs over it.
// Order: the body (opaque, renderOrder 0), added lines and nerves (2, no depth write), the lit muscle again (3), the blue dots (5), the blue
// ribbon (6) or the blue nerve (7), the white beads (8). Ribbons come from ribbon.ts; nothing here changes the body's own meshes.
// Everything is built on demand and kept in a cache, so a change of layer shows or hides ribbons that already exist.
import * as THREE from 'three';
import { GRAIN } from '../materials';
import { PartMesh } from '../render/part-mesh';
import { PASS } from '../render/ranges';
import type { SharedUniforms, Viewer } from '../types';
import { anyLit } from './index';
import { beads, createRibbon, type Ribbon, type RibbonOpts } from './ribbon';

/** A station of a line: the app's station index and the place of its anchor in both forms, metres, body space. */
export interface LineStation { si: number; male: THREE.Vector3; female: THREE.Vector3 }
/** One copy of a line, as buildLine() in main.ts draws it: the anchors of the copy in both forms (before its smoothing), and its stations if it is the primary copy. */
export interface LineCopy { male: THREE.Vector3[]; female: THREE.Vector3[]; primary: boolean; stations: LineStation[] }
/** One path of a nerve: its points in both forms, metres. trunk: a trunk, not a branch to a muscle (drawn thicker). */
export interface NervePath { male: THREE.Vector3[]; female: THREE.Vector3[]; trunk: boolean }
export interface PhoneSceneDeps {
  V: Viewer;
  shared: SharedUniforms;                        // the app's shared uniforms: the state texture and the morph
  lineIds: readonly string[];                    // the eleven lines, for 'all'
  nerveIds: readonly string[];                   // the nerves, for 'all'
  lineCopies(lineId: string): LineCopy[];        // the copies of a line (main.ts: LINES, buildLine)
  nervePaths(nerveId: string): NervePath[];      // the paths of a nerve (the app's own nerve courses, warped to the female form)
  added(picked: { line: string | null; nerve: string | null }): { lines?: SceneSpec['lines']; nerves?: SceneSpec['nerves'] }; // the added layers now (added.ts), for the thing drawn in blue
}
/** What to show. Everything not named is hidden. */
export interface SceneSpec {
  blueLine?: { id: string; station: number | null } | null; // the picked line: a blue ribbon with dots behind the body; white beads on `station` (its si)
  blueNerve?: string | readonly string[] | null;            // the picked nerve (and its branches, when a list): blue, tapered, drawn on top
  lines?: { ids: readonly string[] | 'all'; style: 'black' | 'grey' } | null; // added lines: black 2.5 px with dots behind, or grey #8A9099 1.5 px
  nerves?: { ids: readonly string[] | 'all'; style: 'black' | 'grey' } | null; // added nerves: grey 1 px, or black (trunk 1.75 px, branches 1.1 px)
  glass?: boolean;                                          // the glass body: its muscles are glass, so the lit muscle is not drawn again
}
export interface ScenePick { kind: 'line' | 'nerve'; id: string }

const BLUE = '#2348ff', BLACK = '#000000', GREY = '#8A9099';
const PICK_PX = 10;                                         // a black or blue ribbon is picked within this many CSS px

// The lit muscle, drawn again: the same light and the lit ramp as look.ts (copied, as look.ts does not export them). Only lit parts are drawn.
const LIGHT_GLSL = /* glsl */`
float plasterWrap(float ndl, float wrap) { return clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0); }
float plasterLight(vec3 N, float ao) {
  vec3 keyDir = normalize(vec3(-0.62, 0.55, 0.50)), domeDir = vec3(0.0, 1.0, 0.0), rimDir = normalize(vec3(0.90, 0.25, -0.35));
  float key = plasterWrap(dot(N, keyDir), 0.60), dome = plasterWrap(dot(N, domeDir), 0.50), rim = plasterWrap(dot(N, rimDir), 0.40);
  float l = clamp((0.70 * key + 0.18 * dome + 0.12 * rim) * 1.18, 0.0, 1.0);
  return clamp(l * mix(0.37, 1.0, ao), 0.0, 1.0);
}
vec3 ramp4(vec3 c0, vec3 c1, vec3 c2, vec3 c3, float t) {
  float x = clamp(t, 0.0, 1.0) * 3.0;
  if (x < 1.0) return mix(c0, c1, x);
  if (x < 2.0) return mix(c1, c2, x - 1.0);
  return mix(c2, c3, x - 2.0);
}`;
const LIT_VERT = /* glsl */`
uniform sampler2D uState; uniform sampler2D uTint; uniform float uMorph;
attribute float aPart; attribute vec3 aPosF; attribute vec4 aNormF; attribute vec4 aTis; attribute vec4 aSky;
varying vec3 vN; varying float vAo; varying float vRim; varying float vGone;
void main() {
  ivec2 tc = ivec2(int(aPart) % 1024, int(aPart) / 1024), t1 = ivec2(int(aPart) % 1024, 1);
  vec4 st = texelFetch(uState, tc, 0), pe = texelFetch(uState, t1, 0);
  vec3 pos = mix(position, aPosF, uMorph);
  pos += (texelFetch(uTint, t1, 0).rgb * 2.0 - 1.0) * pe.r * 0.018;
  vN = normalize(normalMatrix * mix(normal, aNormF.xyz, uMorph));
  vAo = clamp(aSky.w, 0.0, 1.0); vRim = aTis.w; vGone = pe.g;
  // shown, not a ghost, and lit (r 255 in the state texture)
  if (!(st.b > 0.5 && st.g < 0.5) || st.r < 0.6) { gl_Position = vec4(4.0, 4.0, 4.0, 1.0); return; }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}`;
const LIT_FRAG = /* glsl */`
varying vec3 vN; varying float vAo; varying float vRim; varying float vGone;
void main() {
  if (vRim > 0.8) discard;
  if (vGone > 0.02 && grain(gl_FragCoord.xy) < vGone) discard;
  vec3 N = gl_FrontFacing ? normalize(vN) : -normalize(vN);
  float light = plasterLight(N, vAo);
  // lit blue ramp, mixed 35% with flat signal blue (look/README.md, DESIGN.md section 5)
  vec3 lit = mix(ramp4(vec3(10.0, 28.0, 150.0) / 255.0, vec3(20.0, 52.0, 220.0) / 255.0, vec3(43.0, 80.0, 255.0) / 255.0, vec3(100.0, 130.0, 255.0) / 255.0, light), vec3(35.0, 72.0, 255.0) / 255.0, 0.35);
  gl_FragColor = vec4(lit, 1.0);
}`;

/** The lit muscle, drawn once more over the added layers. Transparent in name only: alpha 1, no depth write. */
export function litRedrawMaterial(shared: SharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uState: shared.uState, uTint: shared.uTint, uMorph: shared.uMorph },
    vertexShader: LIT_VERT, fragmentShader: `${LIGHT_GLSL}\n${GRAIN}\n${LIT_FRAG}`,
    transparent: true, depthWrite: false,
  });
}

/** Same rule as ribbon.ts for a bead: is this a bone? Desktop bones carry a kind; the phone's plaster bones a uBone uniform. */
const isBone = (m: THREE.Material) => m.userData.kind === 'bone' || (m as THREE.ShaderMaterial).uniforms?.uBone?.value === 1;

interface Piece { kind: 'line' | 'nerve'; id: string; ribbon: Ribbon; male: THREE.Vector3[]; female: THREE.Vector3[]; pickable: boolean }

export function createPhoneScene(deps: PhoneSceneDeps) {
  const { V, shared } = deps;
  const group = new THREE.Group(); group.name = 'phone-layers'; V.scene.add(group);
  const pieces = new Map<string, Piece>();                 // every ribbon made so far, by key; shown or hidden
  let morph = 0, size: [number, number, number] = [1, 1, 1];
  let station: { key: string; obj: THREE.Object3D; set(m: number): void; size(w: number, h: number, r: number): void; dispose(): void } | null = null;
  const redraw = litRedrawMaterial(shared);
  let redrawMeshes: PartMesh[] = [], redrawOn = false;

  /** A ribbon in the given style, with its children at the given render order. */
  function make(kind: 'line' | 'nerve', id: string, male: THREE.Vector3[], female: THREE.Vector3[], o: RibbonOpts, order: number | null, pickable: boolean, noDepth: boolean): Piece {
    const ribbon = createRibbon(male, female, o);
    ribbon.setMorph(morph); ribbon.setSize(size[0], size[1], size[2]);
    if (order !== null) ribbon.object.children.forEach((c) => { c.renderOrder = order; }); // null: the ribbon's own order (blue: dots 5, ribbon 6; blue nerve 7)
    if (noDepth) ribbon.object.traverse((c) => { if (c instanceof THREE.Mesh) (c.material as THREE.Material).depthTest = false; }); // nerves lie inside the body: drawn on top of white muscle
    group.add(ribbon.object);
    return { kind, id, ribbon, male, female: female.length >= 2 ? female : male, pickable };
  }
  function style(kind: 'line' | 'nerve', s: 'blue' | 'black' | 'grey', trunk = false): [RibbonOpts, number | null, boolean] { // [options, order, pickable]
    if (kind === 'line') {
      if (s === 'blue') return [{ color: BLUE, widthPx: 9 }, null, true];
      if (s === 'black') return [{ color: BLACK, widthPx: 2.5 }, 2, true];
      return [{ color: GREY, widthPx: 1.5, dotsBehind: false }, 2, false]; // grey lines are not drawn behind the body
    }
    if (s === 'blue') return [{ color: BLUE, widthPx: 2.6, taper: true, smooth: 0.05 }, null, true];
    if (s === 'black') return [{ color: BLACK, widthPx: trunk ? 1.75 : 1.1, smooth: 0.05 }, 2, true];
    return [{ color: GREY, widthPx: 1, smooth: 0.05 }, 2, false];
  }
  const ids = (sel: readonly string[] | 'all', all: readonly string[]) => sel === 'all' ? all : sel;

  /** The mode's spec (what the mode lights) and the added layers, drawn together: a mode's own lines and nerves win over the added ones. */
  let modeSpec: SceneSpec = {};
  function apply() {
    const add = deps.added({ line: modeSpec.blueLine?.id ?? null, nerve: firstNerve(modeSpec.blueNerve) });
    draw({ ...modeSpec, lines: modeSpec.lines ?? add.lines, nerves: modeSpec.nerves ?? add.nerves });
  }
  const firstNerve = (n: SceneSpec['blueNerve']) => (n == null ? null : typeof n === 'string' ? n : n[0] ?? null);

  /** Shows what a mode names, hides the rest. The added layers follow the picked thing: refresh() after they change. */
  function setSpec(next: SceneSpec) { modeSpec = next; apply(); }

  /** Shows what the spec names, hides the rest. Cheap when nothing changed: every piece is cached. */
  function draw(next: SceneSpec) {
    const want = new Set<string>();
    const show = (key: string, mk: () => Piece) => { want.add(key); let p = pieces.get(key); if (!p) { p = mk(); pieces.set(key, p); } p.ribbon.object.visible = true; };
    const blueNerves: readonly string[] = next.blueNerve == null ? [] : typeof next.blueNerve === 'string' ? [next.blueNerve] : next.blueNerve;
    const picked = (kind: 'line' | 'nerve', id: string) => (kind === 'line' ? next.blueLine?.id === id : blueNerves.includes(id)); // the picked thing is never drawn twice
    if (next.lines) for (const id of ids(next.lines.ids, deps.lineIds)) if (!picked('line', id)) deps.lineCopies(id).forEach((c, k) => {
      const [o, order, pk] = style('line', next.lines!.style); show(`${next.lines!.style}|line|${id}|${k}`, () => make('line', id, c.male, c.female, o, order, pk, false));
    });
    if (next.nerves) for (const id of ids(next.nerves.ids, deps.nerveIds)) if (!picked('nerve', id)) deps.nervePaths(id).forEach((p, k) => {
      const [o, order, pk] = style('nerve', next.nerves!.style, p.trunk); show(`${next.nerves!.style}|nerve|${id}|${k}`, () => make('nerve', id, p.male, p.female, o, order, pk, true));
    });
    if (next.blueLine) { const { id } = next.blueLine; deps.lineCopies(id).forEach((c, k) => {
      const [o, order, pk] = style('line', 'blue'); show(`blue|line|${id}|${k}`, () => make('line', id, c.male, c.female, o, order, pk, false));
    }); }
    for (const id of blueNerves) { deps.nervePaths(id).forEach((p, k) => {
      const [o, order, pk] = style('nerve', 'blue', p.trunk); show(`blue|nerve|${id}|${k}`, () => make('nerve', id, p.male, p.female, o, order, pk, true)); // lies inside the body: drawn on top, as the grey ones
    }); }
    for (const [key, p] of pieces) if (!want.has(key)) p.ribbon.object.visible = false;
    setStation(next.blueLine && next.blueLine.station != null ? { id: next.blueLine.id, si: next.blueLine.station } : null);
    const drawn = !!(next.blueLine || blueNerves.length || next.lines || next.nerves);
    setRedraw(drawn && !next.glass && anyLit());   // the lit muscle again only when a part is lit: otherwise it is all drawn twice for nothing
    V.request();
  }

  /** White beads on one station of the picked line: one bead, on the primary copy. */
  function setStation(at: { id: string; si: number } | null) {
    const key = at ? `${at.id}|${at.si}` : '';
    if (station?.key === key) { station.obj.visible = !!at; return; }
    station?.dispose(); station = null;
    if (!at) return;
    const copy = deps.lineCopies(at.id).find((c) => c.primary); const s = copy?.stations.find((x) => x.si === at.si);
    if (!s) return;
    const bead = beads([s.male], [s.female], 5); bead.setMorph(morph); bead.setSize(size[0], size[1], size[2]); group.add(bead.object);
    station = { key, obj: bead.object, set: (m) => bead.setMorph(m), size: (w, h, r) => bead.setSize(w, h, r), dispose: () => bead.dispose() };
  }

  /** The lit muscle, drawn once more over the added layers. Clones of the body's solid muscle meshes; they are in the scene itself, where updateParts looks. */
  function setRedraw(on: boolean) {
    if (on === redrawOn) return;
    redrawOn = on;
    if (!on) { redrawMeshes.forEach((m) => m.removeFromParent()); return; }
    if (!redrawMeshes.length) {
      for (const o of V.scene.children) if (o instanceof PartMesh && o.pass === PASS.solid && !isBone(o.material)) {
        const m = new PartMesh(o.pack, redraw, PASS.solid); m.renderOrder = 3; redrawMeshes.push(m);
      }
    }
    redrawMeshes.forEach((m) => V.scene.add(m));
  }

  return {
    group,
    setSpec,
    /** The picked line or nerve under a client position within 10 px, or null. Only the black and blue ribbons that are shown can be picked. */
    pickRibbon(clientX: number, clientY: number, camera: THREE.Camera): ScenePick | null {
      const box = V.renderer.domElement.getBoundingClientRect(), x = clientX - box.left, y = clientY - box.top;
      group.updateMatrixWorld(); camera.updateMatrixWorld();
      const v = new THREE.Vector3(), w = new THREE.Vector3();
      const to2d = (p: THREE.Vector3) => { v.copy(p).applyMatrix4(group.matrixWorld).project(camera); return [(v.x + 1) / 2 * box.width, (1 - v.y) / 2 * box.height]; };
      let best: ScenePick | null = null, bestD = PICK_PX * PICK_PX;
      for (const p of pieces.values()) {
        if (!p.pickable || !p.ribbon.object.visible) continue;
        const pts = p.male.map((m, i) => { w.lerpVectors(m, p.female[i] ?? m, morph); return to2d(w); });
        for (let i = 0; i + 1 < pts.length; i++) {
          const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
          const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
          const ex = ax + dx * t - x, ey = ay + dy * t - y, d = ex * ex + ey * ey;
          if (d < bestD) { bestD = d; best = { kind: p.kind, id: p.id }; }
        }
      }
      return best;
    },
    setMorph(m: number) {
      morph = m;
      for (const p of pieces.values()) p.ribbon.setMorph(m);
      station?.set(m);
      V.request();
    },
    setSize(widthCssPx: number, heightCssPx: number, pixelRatio: number) {
      size = [widthCssPx, heightCssPx, pixelRatio];
      for (const p of pieces.values()) p.ribbon.setSize(widthCssPx, heightCssPx, pixelRatio);
      station?.size(widthCssPx, heightCssPx, pixelRatio);
      V.request();
    },
    /** The added layers changed (a layer, the tab, the pick): draw them again. */
    refresh() { apply(); },
    /** The thing drawn in blue now (the mode's), or null. */
    picked(): { line: string | null; nerve: string | null } { return { line: modeSpec.blueLine?.id ?? null, nerve: firstNerve(modeSpec.blueNerve) }; },
    /** Hides every layer of the phone view: the body alone. */
    clear() { setSpec({}); },
    dispose() {
      setSpec({});
      for (const p of pieces.values()) p.ribbon.dispose();
      pieces.clear(); station?.dispose(); station = null;
      redrawMeshes.forEach((m) => { m.removeFromParent(); }); redrawMeshes = []; redrawOn = false;
      redraw.dispose(); group.removeFromParent();
    },
  };
}
export type PhoneScene = ReturnType<typeof createPhoneScene>;
