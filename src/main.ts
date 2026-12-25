import * as THREE from 'three';
import { loadBody, type Body, type PackName } from './mesh';
import { bodyGeometry } from './body';
import { createViewer, reduceMotion, setSmoothMotion } from './viewer';
import { bodyMaterial, skinMaterial, makeShared, idMaterial, ghostDepthMaterial, lineMaterial } from './materials';
import { createHover } from './render/hover';
import { moreOf, type Keep } from './render/pacing';
import { PartMesh, partPack, trackParts, type PartPack } from './render/part-mesh';
import { PASS, type Pass } from './render/ranges';
import CONTENT from './content.json';
import L3D from './lines3d.json';
import { DEPTH, DEPTH_BY_NAME, REGION, REGIONS, NOT_IN_MODEL, rowName } from './dissect-data';
import { createNav } from './nav';
import { createViews, type Views } from './history';
import { initTrain, type TrainUI } from './train';
import { initMovement, type MoveUI } from './movement/panel';
import { initSession, type SessionUI } from './session/panel';
import { initLearn, type LearnUI } from './learn';
import { labelParts, labelVertex, peelFor, viewFor } from './train/view';
import { partOf, rests, withParts } from './info/parts';
import { attachments } from './muscle/anatomy';
import { bestView, layering, neighbours, type Near } from './muscle/geometry';
import { connections, layerStack, lineList, TOUCHING, type CardData, type LineRow, type PanelHooks, type Station } from './muscle/panel';
import type { AppApi, Chain } from './app-api';
import type { AnchorRef, Content, Evidence, Line, Line3D, LineId, Part, PartState, Row, SideChoice, Viewer } from './types';

type DepthKey = 's' | 'd'; type Sex = 'm' | 'f'; type CamName = 'front' | 'back' | 'left' | 'right' | 'q';
type Rect = [x0: number, y0: number, x1: number, y1: number];
interface AppState {
  peel: number; ghostRemoved: boolean; labels: boolean; hidden: Set<number>; solo: Set<number>; autoPeeled: boolean; sex: Sex; m: number; depth: DepthKey;
  sel: LineId[]; primary: LineId | null; step: number; playing: boolean; layers: Record<'skin' | 'sup' | 'deep' | 'fas' | 'bone', boolean>;
  skinOp: number; hover: number; found: Set<number>; hot: Set<number>; // hot: muscles lit while an entry of a list is hovered or focused
  spin: boolean;
  train: TrainState | null; // exercise shown on the figure; it goes before the selected lines, which come back when it ends
  mus: Explore | null;      // muscle (or bone) being explored; it goes before the exercise and the lines
}
interface Pose { target: THREE.Vector3; pos: THREE.Vector3 }
interface Explore {
  sel: Set<number>; lit: Set<number>; solid: Set<number>; preview: Set<number>; // gids: chosen, connected, its bones, hovered entry
  data: CardData | null; main: Part[];
  fade: boolean;  // the rest is faded; off after peeling by hand: the muscle is shown in its surroundings
  quiet: boolean; // found by typing in the search field: no card
  view: Pose;     // where the camera was before
  dest: Pose | null; // where it was sent since; still there on closing: it goes back
}
interface TrainState { primary: Set<string>; secondary: Set<string>; parts: ReadonlySet<string>; both?: Set<string>; partsOf?: { a: readonly string[]; b: readonly string[] }; chain?: Chain; note?: (p: Part) => string; peel: number; back: { peel: number; auto: boolean } } // peel: level it chose, back: what to restore
type NodeMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
interface LineNode { si: number; ref: AnchorRef; pm: THREE.Vector3; pf: THREE.Vector3; nm: THREE.Vector3; nf: THREE.Vector3; u: number; mesh: NodeMesh; halo: NodeMesh; pulseT?: number }
interface Tube { len: number; curveM: THREE.CatmullRomCurve3; curveF: THREE.CatmullRomCurve3; primary: boolean; mats: THREE.ShaderMaterial[] }
interface LineObj { tubes: Tube[]; nodes: LineNode[]; group: THREE.Group; stations: unknown[]; primaryTube: Tube }
interface Label { el: HTMLElement; n: LineNode; w: number; h: number; ln: SVGLineElement }
interface PeelOptions { silent?: boolean }
// Debug and test hooks (used by tools/ and pipeline/shots.py)
declare global {
  interface Window {
    __S: AppState; READY?: boolean; FAIL?: boolean; __loadMs?: number; __stats?: { tris: number; parts: number }; __still?: boolean;
    __fly: (x: number, y: number, z: number, cx: number, cy: number, cz: number) => void;
    __app: {
      S: AppState; applyAll: () => void; camPreset: (k: CamName, instant?: boolean) => void; setDepth: (d: DepthKey, silent?: boolean) => void; setMorph: (m: number) => void; V: Viewer;
      setPeel: (n: number, o?: PeelOptions) => void; rows: () => Map<string, Row>; isolateRow: (id: string, side?: SideChoice) => void; findRows: (q: string) => string[]; state: Uint8Array; // state: the bytes the shaders read, for the checks
    };
  }
}

const MUS = (CONTENT as unknown as Content).MUS, LINES = (CONTENT as unknown as Content).LINES; const LBY = {} as Record<LineId, Line>; LINES.forEach(l => LBY[l.id] = l);
const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;
const EVC: Record<Evidence, string> = { strong: 'strong', partial: 'partial', moderate: 'partial', none: 'none', na: 'na' };
const EVL: Record<Evidence, string> = { strong: 'Strong', partial: 'Partial', moderate: 'Moderate', none: 'Not supported', na: 'Not assessed' };
const DEEP_LINES: Partial<Record<LineId, number>> = { DFL: 1 };
const S: AppState = { peel: 0, ghostRemoved: true, labels: false, hidden: new Set(), solo: new Set(), autoPeeled: false, sex: 'm', m: 0, depth: 's', sel: ['SPL'], primary: 'SPL', step: -1, playing: false, layers: { skin: true, sup: true, deep: true, fas: true, bone: true }, skinOp: 0.35, hover: -1, found: new Set(), hot: new Set(), spin: false, train: null, mus: null };
window.__S = S;
let trainUI: TrainUI | null = null, moveUI: MoveUI | null = null, learnUI: LearnUI | null = null, sessionUI: SessionUI | null = null;
let views: Views | null = null; // Back and Forward, favourites, the URL (src/history)
const chainOn = () => !S.mus && S.train?.chain || null; // the lines of a movement, unless a muscle card is in front
const live = $('#live');
let toSay: string[] = [], sayTimer = 0, typing = false;
function announce(t: string, wait = 30) { // messages of one action are read together; a newer one within `wait` ms while typing replaces them
  if (wait > 30 || typing) toSay = []; typing = wait > 30; toSay.push(t); live.textContent = ''; clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { live.textContent = [...new Set(toSay)].join('. ').replace(/([.…!])\. /g, '$1 '); toSay = []; typing = false; }, wait);
}
const focusIn = (e: Element) => e.contains(document.activeElement);
const toFigure = () => canvas.focus({ preventScroll: true });

/* ---------------- viewer ---------------- */
const canvas = $<HTMLCanvasElement>('#gl');
function tryViewer() { try { return createViewer(canvas); } catch (e) { console.error(e); return null; } }
const V = tryViewer() as Viewer; // null without WebGL: code that can run then checks `V` first, or ready()
if (!V) {
  const d = document.createElement('div'); d.className = 'nogl';
  d.innerHTML = '<div><h2 style="font-size:28px">3D view unavailable</h2><p>This atlas needs WebGL 2, which this browser or device does not provide (or it is switched off). Please open the page in a current version of Chrome, Edge, Firefox or Safari with hardware acceleration enabled; in the desktop app, update the graphics driver. The line descriptions in the panel still work.</p></div>';
  $('#stage').appendChild(d); $('#loading').classList.add('done');
}

const ready = () => { if (ALLP.length) return true; announce(V ? 'The figure is still loading' : 'The 3D view is not available'); return false; }; // for actions that need the model
const STW = 1024; const sd = new Uint8Array(STW * 2 * 4), td = new Uint8Array(STW * 2 * 4);
const stateTex = new THREE.DataTexture(sd, STW, 2); const tintTex = new THREE.DataTexture(td, STW, 2);
const shared = makeShared(stateTex, tintTex);
const labelScene = new THREE.Scene(); trackParts(labelScene);
let MUSP: Part[] = [], BONEP: Part[] = [], SKINP: Part[] = [], meshes: THREE.Mesh[] = [], skinMesh = null as unknown as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>; const ALLP: Part[] = [];
const lineObjs = {} as Record<LineId, LineObj>;   // id -> {tubes:[{mesh,dim,len}], nodes:[...], bbox}
const labelsEl = $('#labels');
labelsEl.addEventListener('wheel', e => { e.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });
const leadSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); leadSvg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none');

const partByGid = new Map<number, Part>();

/* ---------------- loading ---------------- */
const prog: Record<PackName, number> = { skin: 0, muscles: 0, bones: 0 }; const W8: Record<PackName, number> = { skin: 2.1, muscles: 7.9, bones: 2.7 };
function setProg(stage?: string) {
  const tot = (Object.keys(W8) as PackName[]).reduce((s, k) => s + W8[k] * prog[k], 0) / Object.values(W8).reduce((a, b) => a + b, 0);
  $('#ld-bar').style.width = (tot * 90).toFixed(1) + '%'; $('#ld-p').setAttribute('aria-valuenow', String(Math.round(tot * 90)));
  $('#ld-s').textContent = (stage || 'Loading anatomical meshes') + ' · ' + Math.round(tot * 90) + '%';
}
const pause = (ms = 0) => new Promise(r => setTimeout(r, ms));
async function boot() {
  const t0 = performance.now();
  try {
    const url = (k: PackName) => $('#stage').dataset[k] ?? k + '.json';
    const loading = loadBody({ skin: url('skin'), muscles: url('muscles'), bones: url('bones') }, (k, f) => { prog[k] = f; if (!window.FAIL) setProg(); });
    loading.catch(() => {}); // reported below
    await pause(); V.prepare(); // holds up the page, so the downloads start first
    const body = await loading;
    $('#ld-s').textContent = 'Building the figure · 92%'; $('#ld-bar').style.width = '92%';
    await pause(30);
    V.paused = true; // the first frame would compile every shader at once and freeze the page
    try { await build(body); await compileShaders(); await V.upload(); } finally { V.paused = false; }
    V.request();
    window.__loadMs = Math.round(performance.now() - t0);
    $('#ld-bar').style.width = '100%';
    if (!V.lost) requestAnimationFrame(() => { $('#loading').classList.add('done'); }); // lost: onRestored does it
    window.READY = true; announce('The 3D figure is ready');
  } catch (e) {
    console.error(e); const er = $('#ld-err'); er.hidden = false;
    er.textContent = 'The 3D model could not be loaded (' + (e && (e as Error).message || e) + '). Try reloading the page, or use a current desktop browser.';
    window.FAIL = true; $('#ld-s').textContent = 'Not loaded';
  }
}

// Compile all shaders in the background while the loading overlay stays up. three's compile() also visits hidden objects (ghosts, lines).
async function compileShaders() {
  try { await Promise.race([V.compile(labelScene), new Promise(r => setTimeout(r, 15000))]); }
  catch (e) { console.warn('Shaders could not be prepared, compiling them on first use:', e); }
}

async function build(body: Body) { // ALLP is filled at the end: until then the rest of the app takes the model as not loaded
  let since = performance.now(); const breathe = async () => { if (performance.now() - since > 12) { await pause(); since = performance.now(); } };
  MUSP = body.muscles.parts as Part[]; BONEP = body.bones.parts as Part[]; SKINP = body.skin.parts as Part[];
  const gm = bodyGeometry(body.muscles), gb = bodyGeometry(body.bones), gs = bodyGeometry(body.skin);
  MUSP.forEach(p => { p.grp = 'm'; partByGid.set(p.gid, p); });
  BONEP.forEach(p => { p.grp = 'b'; partByGid.set(p.gid, p); });
  // static per-part tint alpha = kind (tendon/fascia)
  const all = [...MUSP, ...BONEP]; all.forEach(p => { td[p.gid * 4 + 3] = p.d === 1 ? 128 : 0; });
  const packs = [partPack(gm, MUSP, sd, STW), partPack(gb, BONEP, sd, STW)];
  const mk = (scene: THREE.Scene, pass: Pass, order: number, mat: (kind: 'muscle' | 'bone') => THREE.Material, ps: PartPack[] = packs) => ps.forEach(pk => { const m = new PartMesh(pk, mat(pk === packs[0] ? 'muscle' : 'bone'), pass); m.renderOrder = order; scene.add(m); });
  mk(V.scene, PASS.solid, 0, k => bodyMaterial(k, 0, shared));
  mk(V.scene, PASS.ghostDepth, 1, k => ghostDepthMaterial(shared, k === 'muscle' ? 1.0 : 0.5)); mk(V.scene, PASS.ghost, 3, k => bodyMaterial(k, 1, shared));
  skinMesh = new THREE.Mesh(gs, skinMaterial(shared)); skinMesh.renderOrder = 9; skinMesh.frustumCulled = false; V.scene.add(skinMesh); skinMesh.material.userData.op.value = S.skinOp;
  const idm = idMaterial(shared), ids = idMaterial(shared, true);
  mk(V.pickScene, PASS.pick, 0, () => idm); mk(labelScene, PASS.label, 0, () => ids, [packs[0]]);
  initDissect(body.lift);
  for (const line of LINES) { await breathe(); buildLine(line); }
  await breathe(); ALLP.push(...all);
  V.frameHooks.push(tick);
  V.onAfter = updLabels; watchCovers();
  // stats
  let tris = 0; [gm, gb, gs].forEach(g => tris += g.index!.count / 3);
  window.__stats = { tris, parts: ALLP.length + 1 };
  applyAll(true);
  camPreset('q', true);
  renderList(); renderDetail();
  if (S.train) setTrain(S.train); // picked while the model was loading
  else if (findEl.value) findEl.dispatchEvent(new Event('input'));
  moveUI?.loaded();
  views?.loaded();
  if (!S.train && !card.classList.contains('on')) showHint();
}

/* ---------------- fascial lines: tubes + nodes ---------------- */
const NODE_GEO = {
  circle: new THREE.SphereGeometry(1, 20, 14), square: new THREE.BoxGeometry(1.5, 1.5, 1.5), diamond: new THREE.OctahedronGeometry(1.35), hex: new THREE.CylinderGeometry(1.15, 1.15, 1.1, 6),
};
const PACKS = () => [SKINP, MUSP, BONEP];
const OFF = 0.0045;
function anchorPos(ref: AnchorRef, female: boolean) {
  const p = PACKS()[ref[0]][ref[1]]; const i = ref[2] * 3;
  const P = female ? p.pf : p.pm, N = female ? p.nfm : p.nm;
  return new THREE.Vector3(P[i] + N[i] * OFF, P[i + 1] + N[i + 1] * OFF, P[i + 2] + N[i + 2] * OFF);
}
function anchorNormal(ref: AnchorRef, female: boolean) { const p = PACKS()[ref[0]][ref[1]]; const i = ref[2] * 3; const N = female ? p.nfm : p.nm; return new THREE.Vector3(N[i], N[i + 1], N[i + 2]); }
function smoothPts(a: THREE.Vector3[]) { // light smoothing of anchor polyline to remove zig-zags
  const o = a.map(v => v.clone());
  for (let it = 0; it < 2; it++) for (let i = 1; i < o.length - 1; i++) o[i] = a[i].clone().multiplyScalar(0.5).add(o[i - 1].clone().add(o[i + 1]).multiplyScalar(0.25));
  return o;
}
function tubeGeo(pts: THREE.Vector3[], segs: number) {
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  return { g: new THREE.TubeGeometry(c, segs, R0, 8, false), len: c.getLength(), curve: c };
}
const R0 = 0.0042, R1 = 0.010; // radius of a line and of its glow
function wider(g: THREE.BufferGeometry) { // positions of the same tube with radius R1: every vertex moves along its normal
  const p = g.attributes.position.array, n = g.attributes.normal.array; return new THREE.BufferAttribute(Float32Array.from(p, (v, i) => v + n[i] * (R1 - R0)), 3);
}
function buildLine(line: Line) {
  const spec = L3D[line.id] as unknown as Line3D; const obj = { tubes: [], nodes: [], group: new THREE.Group(), stations: [] } as unknown as LineObj;
  spec.copies.forEach(cp => {
    const pm = smoothPts(cp.pts.map(r => anchorPos(r, false))), pf = smoothPts(cp.pts.map(r => anchorPos(r, true)));
    const segs = Math.max(64, cp.pts.length * 6);
    const a = tubeGeo(pm, segs), b = tubeGeo(pf, segs);
    a.g.morphAttributes.position = [b.g.attributes.position]; a.g.morphAttributes.normal = [b.g.attributes.normal];
    const tube: Tube = { len: a.len, curveM: a.curve, curveF: b.curve, primary: cp.primary, mats: [] };
    const gg = new THREE.BufferGeometry(); gg.setIndex(a.g.index); gg.setAttribute('position', wider(a.g)); gg.setAttribute('normal', a.g.attributes.normal); gg.setAttribute('uv', a.g.attributes.uv);
    gg.morphAttributes.position = [wider(b.g)]; gg.morphAttributes.normal = [b.g.attributes.normal];
    [1, 0, 2].forEach(pass => {
      const mat = lineMaterial(line.color, line.dash, pass); mat.uniforms.uLen.value = a.len;
      const m = new THREE.Mesh(pass === 2 ? gg : a.g, mat); m.morphTargetInfluences = [0]; m.renderOrder = pass === 0 ? 6 : 5; m.frustumCulled = false;
      obj.group.add(m); meshes.push(m); tube.mats.push(mat);
    });
    obj.tubes.push(tube);
    if (cp.primary) {
      // station nodes on the primary copy; u position along curve for pulses
      const along = Array.from({ length: 201 }, (_, k) => a.curve.getPointAt(k / 200));
      cp.st.forEach((pi, si) => {
        const ref = cp.pts[pi];
        const node = { si, ref, pm: anchorPos(ref, false), pf: anchorPos(ref, true), nm: anchorNormal(ref, false), nf: anchorNormal(ref, true), u: 0 } as LineNode;
        // find u along curve nearest node
        let best = 1e9; for (let k = 0; k <= 200; k++) { const d = along[k].distanceToSquared(pm[pi]); if (d < best) { best = d; node.u = k / 200; } }
        const nm = new THREE.Mesh(NODE_GEO[line.node] || NODE_GEO.circle, new THREE.MeshBasicMaterial({ color: new THREE.Color(line.color).multiplyScalar(1.6), transparent: true, depthWrite: false, depthTest: false, opacity: 1 }));
        nm.scale.setScalar(0.0068); nm.renderOrder = 7; node.mesh = nm; obj.group.add(nm);
        const halo = new THREE.Mesh(NODE_GEO.circle, new THREE.MeshBasicMaterial({ color: line.color, transparent: true, opacity: 0.0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }));
        halo.scale.setScalar(0.012); halo.renderOrder = 7; node.halo = halo; obj.group.add(halo);
        obj.nodes.push(node);
      });
      obj.primaryTube = tube;
    }
  });
  obj.group.visible = false; V.scene.add(obj.group);
  lineObjs[line.id] = obj;
}
function nodePos(n: LineNode, out: THREE.Vector3) { return out.copy(n.pm).lerp(n.pf, S.m); }
function nodeNormal(n: LineNode, out: THREE.Vector3) { return out.copy(n.nm).lerp(n.nf, S.m).normalize(); }
function lineBox(id: LineId) {
  const box = new THREE.Box3(); const o = lineObjs[id];
  o.tubes.forEach(t => { for (let k = 0; k <= 60; k++) { const p = t.curveM.getPointAt(k / 60).lerp(t.curveF.getPointAt(k / 60), S.m); box.expandByPoint(p); } });
  return box;
}

/* ---------------- state texture ---------------- */
// row 0: r highlight, g ghost-pass, b visible, a hover/found   row 1: r lift, g fade, b pulse, a not-pickable
const AN = { lift: new Float32Array(STW), fade: new Float32Array(STW), pulse: new Float32Array(STW), tl: new Float32Array(STW), tf: new Float32Array(STW) };
const animating = new Set<number>();
let HL = new Map<number, THREE.Color>();
/** Muscles over the ones lit from a list (S.hot): faded while they are, so that a deep one can be seen. */
const VEIL = new Set<number>();
const veiled = (p: Part) => S.hot.size > 0 && VEIL.has(p.gid) && !S.hot.has(p.gid);
function baseState(p: Part): PartState { const st = plainState(p); return st === 'solid' && veiled(p) ? 'ghost' : st; }
function plainState(p: Part): PartState {
  const x = S.mus, anySel = !x && S.sel.length > 0, isHl = HL.has(p.gid);
  if (S.hot.has(p.gid)) return 'solid';
  if (x) {
    const shown = x.preview.has(p.gid);
    if (p.grp === 'b') return !S.layers.bone ? 'hidden' : shown || x.sel.has(p.gid) || x.solid.has(p.gid) ? 'solid' : x.fade || S.solo.size ? 'ghost' : 'solid';
    if (S.hidden.has(p.gid) || (p.d === 1 && !S.layers.fas && !x.sel.has(p.gid))) return 'hidden';
    if (S.solo.size) return S.solo.has(p.gid) || shown ? 'solid' : 'ghost';
    if (shown || x.sel.has(p.gid)) return 'solid';
    if (p.depth <= S.peel) return isHl ? 'ghost' : S.ghostRemoved ? 'rghost' : 'rhidden';
    return x.fade ? 'ghost' : 'solid';
  }
  if (p.grp === 'b') return !S.layers.bone ? 'hidden' : (anySel || S.solo.size || S.train) ? 'ghost' : 'solid';
  if (S.hidden.has(p.gid) || (p.d === 1 && !S.layers.fas)) return 'hidden';
  if (S.solo.size) return S.solo.has(p.gid) ? 'solid' : 'ghost';
  if (S.train && isHl && !resting(p) && S.peel <= S.train.peel) return 'solid'; // worked muscles stay until more is peeled by hand
  if (p.depth <= S.peel) return isHl ? 'ghost' : S.ghostRemoved ? 'rghost' : 'rhidden';
  if ((anySel || S.train) && (!isHl || resting(p))) return 'ghost';
  return 'solid';
}
function writePart(p: Part) {
  const o = p.gid * 4, o1 = (STW + p.gid) * 4; const st = p._st || baseState(p);
  const isHl = HL.has(p.gid);
  const removed = st === 'rghost' || st === 'rhidden';
  const moving = AN.fade[p.gid] > 0.01 || AN.lift[p.gid] > 0.01;
  let vis = st !== 'hidden', ghost = st !== 'solid';
  if (st === 'rhidden' && AN.fade[p.gid] > 0.985 && !animating.has(p.gid)) vis = false;
  if (st === 'solid' && moving) ghost = true;
  // 200: the whole muscle takes its colour (hovered, or two exercises compared: a rim alone does not tell A, B and both apart); 90: a faint glow only
  sd[o] = S.hot.has(p.gid) ? 200 : !isHl ? 0 : resting(p) || veiled(p) ? 90 : !S.mus && S.train?.both ? 200 : 255;
  sd[o + 1] = ghost ? 255 : 0; sd[o + 2] = vis ? 255 : 0;
  sd[o + 3] = (p.gid === S.hover) ? 200 : S.found.has(p.gid) ? 150 : 0;
  sd[o1] = AN.lift[p.gid] * 255; sd[o1 + 1] = AN.fade[p.gid] * 255; sd[o1 + 2] = AN.pulse[p.gid] * 255; sd[o1 + 3] = removed ? 255 : 0;
  if (isHl) { const c = HL.get(p.gid)!; td[o] = c.r * 255; td[o + 1] = c.g * 255; td[o + 2] = c.b * 255; } else { td[o] = td[o + 1] = td[o + 2] = 0; }
  if (p.grp === 'm' && p.d !== 1) td[o + 3] = !S.mus && !S.hot.has(p.gid) && trainRole(p.k) === 2 && !S.train!.both && !resting(p) ? 82 : 0; // assisting muscles turn ivory (the tendon tint), so they differ from the main ones by more than the rim
}
function applySkin() {
  skinMesh.visible = !S.mus && S.layers.skin && S.skinOp > 0.001;
  skinMesh.material.userData.op.value = S.skinOp * (S.sel.length || S.train || S.peel || S.solo.size ? 0.7 : 1);
}
function applyAll(instant?: boolean) {
  if (!ALLP.length) return; // build() calls it when the model is there
  HL = new Map();
  const x = S.mus; shared.uFocus.value = x ? 1 : 0; shared.uGhostA.value = x?.fade ? 0.3 : 1;
  if (x) { x.lit.forEach(g => HL.set(g, MUS_LIT)); x.sel.forEach(g => HL.set(g, MUS_SEL)); x.preview.forEach(g => HL.set(g, MUS_PREVIEW)); }
  else if (S.train) MUSP.forEach(p => { const role = trainRole(p.k); if (role) HL.set(p.gid, S.train!.both ? CMP_COLORS[partSide(p) - 1] : role === 1 ? TRAIN_MAIN : TRAIN_ASSIST); });
  else [S.primary, ...S.sel.filter(x => x !== S.primary)].forEach(id => { if (!id) return; const c = new THREE.Color(LBY[id].color); L3D[id].hl.forEach(pi => { if (!HL.has(pi)) HL.set(pi, c); }); });
  S.hot.forEach(g => HL.set(g, MUS_PREVIEW));
  ALLP.forEach(p => {
    const st = baseState(p); p._st = st;
    const tl = (st === 'rghost' || st === 'rhidden') ? 1 : 0, tf = st === 'rhidden' ? 1 : st === 'rghost' ? 0.55 : 0;
    if (p.grp === 'm' && (AN.tl[p.gid] !== tl || AN.tf[p.gid] !== tf)) {
      // restoring a part that was fully hidden: start it from transparent
      if (tf < AN.fade[p.gid] && sd[p.gid * 4 + 2] === 0) AN.fade[p.gid] = 1;
      AN.tl[p.gid] = tl; AN.tf[p.gid] = tf;
      if (reduceMotion || instant) { AN.lift[p.gid] = reduceMotion ? 0 : tl; AN.fade[p.gid] = tf; } else animating.add(p.gid);
    }
    if (reduceMotion) AN.lift[p.gid] = 0;
    writePart(p);
  });
  stateTex.needsUpdate = true; tintTex.needsUpdate = true;
  applySkin();
  const chain = chainOn();
  LINES.forEach(l => {
    const o = lineObjs[l.id]; const on = chain ? chain.draw.includes(l.id) : !S.mus && !S.train && S.sel.includes(l.id); o.group.visible = on;
    const pri = l.id === (chain ? chain.focus : S.primary);
    // over an exercise a line covers what is under it: added light turns white on the pale assisting muscles
    o.tubes.forEach(t => t.mats.forEach(m => { m.uniforms.uI.value = chain ? (pri ? 0.6 : 0.3) : pri ? 1.25 : 0.85; m.uniforms.uCover.value = chain ? 1 : 0; m.blending = chain ? THREE.NormalBlending : THREE.AdditiveBlending; }));
    o.nodes.forEach(n => {
      n.mesh.visible = pri; n.halo.visible = pri;
      const mark = chain && pri ? chain.marks[n.si] : null; // worked stations in the colour of their role, the others faint
      n.mesh.material.color.set(mark === 'main' ? TRAIN_MAIN : mark === 'assist' ? TRAIN_ASSIST : l.color); if (!mark || mark === 'passes') n.mesh.material.color.multiplyScalar(mark ? 0.7 : 1.6);
      n.mesh.material.opacity = mark === 'passes' ? 0.55 : 1;
    });
  });
  buildLabels(); queueMuscleLabels(); fitMap();
  lastInteract = performance.now(); V.request();
}
function stepAnim(dt: number) {
  if (!animating.size && !pulsing.size) return false;
  const k = Math.min(1, dt / 0.4 * 2.2);
  animating.forEach(g => {
    AN.lift[g] += (AN.tl[g] - AN.lift[g]) * k; AN.fade[g] += (AN.tf[g] - AN.fade[g]) * k;
    if (Math.abs(AN.tl[g] - AN.lift[g]) < 0.01 && Math.abs(AN.tf[g] - AN.fade[g]) < 0.01) { AN.lift[g] = AN.tl[g]; AN.fade[g] = AN.tf[g]; animating.delete(g); }
    writePart(partByGid.get(g)!);
  });
  pulsing.forEach(g => { AN.pulse[g] = Math.max(0, AN.pulse[g] - dt / 1.5); if (!AN.pulse[g]) pulsing.delete(g); writePart(partByGid.get(g)!); });
  stateTex.needsUpdate = true;
  if (!animating.size) queueMuscleLabels();
  return true;
}
const pulsing = new Set<number>();
function pulseParts(ps: Part[]) { ps.forEach(p => { AN.pulse[p.gid] = reduceMotion ? 0.6 : 1; pulsing.add(p.gid); writePart(p); }); stateTex.needsUpdate = true; if (reduceMotion) setTimeout(() => { ps.forEach(p => { AN.pulse[p.gid] = 0; pulsing.delete(p.gid); writePart(p); }); stateTex.needsUpdate = true; V.request(); }, 1400); V.request(); }

/* ---------------- labels (HTML overlay, primary line only) ---------------- */
let LBL: Label[] = [], lblKey = '', lblDirty = true; // dirty: place them again although the camera has not moved
const OFFSTAGE = 'translate(-999px,0)'; // until the first updLabels()
function shortName(n: string) { const s = n.replace(/ \(.*?\)/, ''); return s.startsWith('Wrist & ') ? s : s.split(/ & | \/ |, /)[0]; } // "Wrist" alone would name the joint
function buildLabels() {
  const chain = chainOn(), train = !S.mus && !!S.train && !chain, id = chain ? chain.focus : S.primary, worked = train ? labelParts(MUSP.filter(p => trainRole(p.k) && !resting(p) && p._st !== 'hidden')) : []; lblDirty = true;
  const key = S.mus ? '' : chain ? 'chain ' + chain.focus + chain.marks.join() : train ? 'train ' + worked.map(p => p.gid + roleWord(p.k)).join() : id && S.sel.includes(id) ? id : ''; if (key === lblKey) return; lblKey = key;
  labelsEl.innerHTML = ''; LBL = []; leadSvg.innerHTML = ''; labelsEl.appendChild(leadSvg);
  if (train) { trainLabels(worked); return; }
  if (!key || !id) return;
  const line = LBY[id], o = lineObjs[id];
  o.nodes.forEach(n => {
    const mark = chain?.marks[n.si], col = mark === 'main' ? '#ff6a55' : mark === 'assist' ? '#f0dfc0' : line.color;
    const d = document.createElement('div'); d.className = mark === 'passes' ? 'lb dim' : 'lb'; d.style.transform = OFFSTAGE; d.style.setProperty('--lc', col);
    d.innerHTML = `<span class="k">${n.si + 1}</span><span class="t">${chain ? line.st[n.si][0].replace(/ \(.*?\)/, '') : shortName(line.st[n.si][0])}</span>`; // of a movement in full: the second muscle may be the one that works
    d.addEventListener('pointerdown', e => { canvas.dispatchEvent(new PointerEvent('pointerdown', e)); chipDown = { si: n.si }; });
    labelsEl.appendChild(d);
    const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line'); ln.setAttribute('stroke', line.color); ln.setAttribute('stroke-opacity', '0.55'); ln.setAttribute('stroke-width', '1'); leadSvg.appendChild(ln);
    LBL.push({ el: d, n, w: 0, h: 0, ln });
  });
}
function trainLabels(parts: Part[]) { // one per muscle of the exercise, with the first letter of its role (main, assists ...)
  parts.forEach(p => {
    const r = trainRole(p.k), cmp = !!S.train!.both, col = cmp ? CMP_CHIPS[r - 1] : r === 1 ? '#ff6a55' : '#f0dfc0', ref: AnchorRef = [1, p.gid, labelVertex(p)];
    const d = document.createElement('div'); d.className = 'lb'; d.style.transform = OFFSTAGE; d.style.setProperty('--lc', col);
    d.innerHTML = `<span class="k">${cmp ? CMP_LETTERS[r - 1] : roleWord(p.k)[0].toUpperCase()}</span><span class="t">${withParts(shortName(nameOf(p.k)), p.k, S.train!.parts)}</span>`;
    d.addEventListener('pointerdown', e => { canvas.dispatchEvent(new PointerEvent('pointerdown', e)); chipDown = { si: -2, part: p }; });
    labelsEl.appendChild(d);
    const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line'); ln.setAttribute('stroke', col); ln.setAttribute('stroke-opacity', '0.55'); ln.setAttribute('stroke-width', '1'); leadSvg.appendChild(ln);
    LBL.push({ el: d, n: { si: -2, ref, pm: anchorPos(ref, false), pf: anchorPos(ref, true), nm: anchorNormal(ref, false), nf: anchorNormal(ref, true) } as LineNode, w: 0, h: 0, ln });
  });
}
// Size of the figure's viewport and what lies over it. Read once and again when one of these changes its size: reading in every frame makes the browser lay out the page.
let over: { W: number; H: number; rects: Rect[] } | null = null;
const COVERS = '.card, .trainbar, .nav-seg, .nav-map, .welcome';
function covers() {
  if (over) return over; const r = canvas.getBoundingClientRect(), rects: Rect[] = [];
  document.querySelectorAll<HTMLElement>(COVERS).forEach(e => { const b = e.getBoundingClientRect(); if (b.width) rects.push([b.left - r.left - 4, b.top - r.top - 4, b.right - r.left + 4, b.bottom - r.top + 4]); });
  return over = { W: r.width, H: r.height, rects };
}
function watchCovers() {
  const ro = new ResizeObserver(() => { over = null; lblDirty = true; LBL.forEach(L => { L.w = 0; }); V.request(); queueMuscleLabels(); });
  [canvas, ...document.querySelectorAll(COVERS)].forEach(e => ro.observe(e));
}
const _m = new THREE.Matrix4(), lblCam = new THREE.Matrix4(); let lblMorph = -1;
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3();
function updLabels() {
  if (!LBL.length) return; const cam = V.camera; _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  if (!lblDirty && lblMorph === S.m && _m.equals(lblCam)) return; lblCam.copy(_m); lblMorph = S.m; lblDirty = false; // the flowing dashes redraw the figure without moving it
  const { W, H, rects } = covers();
  const items = LBL.map(L => {
    nodePos(L.n, _v); nodeNormal(L.n, _n); _c.copy(cam.position).sub(_v).normalize();
    const facing = _n.dot(_c);
    const p = _v.clone().project(cam); const x = (p.x * 0.5 + 0.5) * W, y = (-p.y * 0.5 + 0.5) * H;
    const dist = cam.position.distanceTo(_v);
    if (!L.w) { const b = L.el.getBoundingClientRect(); L.w = b.width || 90; L.h = b.height || 22; }
    return { L, x, y, facing, dist, off: p.z > 1 || x < -40 || x > W + 40 || y < -20 || y > H + 20 };
  });
  // front-facing first get priority
  const step = chainOn()?.step ?? S.step, marks = chainOn()?.marks, rank = (si: number) => si === step ? 2 : marks && marks[si] !== 'passes' ? 1 : 0; // the station walked to and the worked ones are placed first
  items.sort((a, b) => rank(b.L.n.si) - rank(a.L.n.si) || +(b.facing > 0) - +(a.facing > 0) || a.dist - b.dist);
  const placed = [...rects];
  const fc = V.controls.target.clone().project(cam); const figCx = (fc.x * 0.5 + 0.5) * W;
  items.forEach(it => {
    const { L } = it; const el = L.el;
    L.ln.setAttribute('visibility', 'hidden');
    if (it.off) { el.classList.add('hide'); return; }
    const w = L.w, h = L.h;
    const sd = it.x < figCx ? -1 : 1; const cands: [dx: number, dy: number][] = [];
    if (sd > 0) cands.push([w / 2 - 11, 0]);
    for (const gap of [10, 28, 56, 90]) for (const dy of [0, -1.15, 1.15, -2.3, 2.3]) for (const side of [sd, -sd]) cands.push([side * (w / 2 + gap), dy * h]);
    let ok: [x: number, y: number, rect: Rect] | null = null;
    for (const [dx, dy] of cands) {
      const bx = it.x + dx, by = it.y + dy;
      const rect: Rect = [bx - w / 2, by - h / 2, bx + w / 2, by + h / 2];
      if (rect[1] < 4 || rect[3] > H - 4) continue;
      if (!placed.some(q => !(rect[2] < q[0] || rect[0] > q[2] || rect[3] < q[1] || rect[1] > q[3]))) { ok = [bx, by, rect]; break; }
    }
    if (!ok) { el.classList.add('hide'); return; }
    placed.push(ok[2]);
    el.classList.remove('hide'); el.classList.toggle('back', it.facing < -0.05); const on = L.n.si === step; if (el.classList.contains('on') !== on) { el.classList.toggle('on', on); if (marks) { L.w = 0; if (on) { lblDirty = true; V.request(); } } } // a faint one gets its name while it is on: measure again
    el.style.transform = `translate(${(ok[0] - (w / 2)).toFixed(1)}px,${(ok[1] - h / 2).toFixed(1)}px)`;
    // leader line from the node to the chip's number bubble when displaced
    const rc = ok[2]; const bx = Math.max(rc[0], Math.min(it.x, rc[2])), by = Math.max(rc[1], Math.min(it.y, rc[3]));
    const inside = it.x > rc[0] && it.x < rc[0] + 22 && it.y > rc[1] && it.y < rc[3];
    if (!inside && Math.hypot(bx - it.x, by - it.y) > 5) { L.ln.setAttribute('x1', String(it.x)); L.ln.setAttribute('y1', String(it.y)); L.ln.setAttribute('x2', String(bx)); L.ln.setAttribute('y2', String(by)); L.ln.setAttribute('visibility', 'visible'); L.ln.setAttribute('stroke-opacity', it.facing < -0.05 ? '0.25' : '0.6'); }
    // number bubble should sit at the node when label goes right; keep simple: anchor whole chip
  });
}

/* ---------------- animation tick ---------------- */
let morph: { a: number; b: number; t0: number; ms: number } | null = null, lastInteract = performance.now(), pulse: ((t: number) => boolean) | null = null, flowT = 0;
const FLOW_MS = 20000; // the dashes flow this long after the last camera move, press or change; hovering does not count
function tick(dt: number, t: number) {
  let keep: Keep = false;
  const chain = chainOn(), flowOn = !window.__still && !reduceMotion && (chain || S.sel.length && !S.train && !S.mus) && (performance.now() - lastInteract < FLOW_MS) && !document.hidden;
  if (flowOn) { flowT += dt; keep = 'ambient'; } // own clock: a single redraw while it rests must not make the dashes jump
  LINES.forEach(l => { if (!S.sel.includes(l.id) && !chain?.draw.includes(l.id)) return; lineObjs[l.id].tubes.forEach(tb => tb.mats.forEach(m => { m.uniforms.uTime.value = flowT; m.uniforms.uFlow.value = reduceMotion ? 0 : 1; })); });
  if (morph) {
    const k = Math.min(1, (performance.now() - morph.t0) / morph.ms); const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    setMorph(morph.a + (morph.b - morph.a) * e); if (k >= 1) morph = null; queueMuscleLabels(); keep = true;
  }
  if (pulse && pulse(t)) keep = moreOf(keep, 'ambient');
  // node halo pulse
  const traced = chain ? chain.focus : S.primary, o = traced && lineObjs[traced], at = chain ? chain.step : S.step;
  if (o) o.nodes.forEach(n => {
    nodePos(n, n.mesh.position); n.halo.position.copy(n.mesh.position);
    const dist = V.camera.position.distanceTo(n.mesh.position); const sc = Math.max(0.0055, Math.min(0.016, dist * 0.0042));
    const mark = chain?.marks[n.si];
    n.mesh.scale.setScalar(sc * (n.si === at ? 1.5 : mark ? mark === 'passes' ? 0.65 : 1.25 : 1));
    if (n.pulseT) { const k = (performance.now() - n.pulseT) / 1100; if (k > 2.2) { n.pulseT = 0; n.halo.material.opacity = 0; } else { const f = k % 1; n.halo.scale.setScalar(sc * (1.4 + f * 3.4)); n.halo.material.opacity = 0.9 * (1 - f); keep = moreOf(keep, 'ambient'); } }
  });
  if (V.controls.autoRotate) keep = true;
  if (V.flying() || V.flights !== flightsSeen) { flightsSeen = V.flights; if (S.hover >= 0) unhover(); } // the figure moves away from under the pointer
  if (stepAnim(reduceMotion ? 0 : dt)) keep = true;
  return keep;
}
function setMorph(m: number) {
  S.m = m; shared.uMorph.value = m; meshes.forEach(x => { if (x.morphTargetInfluences) x.morphTargetInfluences[0] = m; });
  V.floor.material.uniforms.uShadowW.value = 0.32 * (1 + 0.04 * m);
  V.request();
}
function morphTo(b: number) {
  if (reduceMotion) { morph = null; setMorph(b); queueMuscleLabels(); return; }
  morph = { a: S.m, b, t0: performance.now(), ms: 700 }; V.request();
}

/* ---------------- camera ---------------- */
const CAMS: Record<CamName, number> = { front: 0, back: 180, left: 90, right: -90, q: 34 };
function fitDist(h: number) { const fov = V.camera.fov * Math.PI / 180; const a = Math.max(0.3, V.camera.aspect); const fh = h / 2 / Math.tan(fov / 2); const fw = (h * 0.5) / 2 / Math.tan(fov / 2) / a; return Math.max(fh, fw) * 1.04; }
function bodyFit() {
  const sc = 1 - 0.045 * S.m, H = 1.66 * sc; const t = Math.tan(V.camera.fov * Math.PI / 360); const a = Math.max(0.2, V.camera.aspect);
  const dh = (H / 0.85) / 2 / t, dw = (0.84 * sc / 0.9) / 2 / t / a;
  return { d: Math.max(dh, dw), cy: H * 0.5 };
}
function camPreset(k: CamName, instant?: boolean) {
  if (S.mus) S.mus.dest = null; // chosen by the reader: closing the card leaves it
  const az = CAMS[k] * Math.PI / 180; const { d, cy } = bodyFit();
  const el = k === 'q' ? 0.10 : 0.03; const tgt = new THREE.Vector3(0, cy, 0);
  const pos = new THREE.Vector3(Math.sin(az) * Math.cos(el) * d, cy + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
  document.querySelectorAll<HTMLElement>('[data-cam]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cam === k)));
  if (instant) { V.controls.target.copy(tgt); V.camera.position.copy(pos); V.controls.update(); V.request(); }
  else V.flyTo(tgt, pos, 1000);
}
function frameBox(box: THREE.Box3, preferAz: number | null) {
  const c = box.getCenter(new THREE.Vector3()); const sz = box.getSize(new THREE.Vector3());
  const h = Math.max(sz.y, sz.x * 1.2, 0.35) * 1.32;
  const d = fitDist(h) * 1.05;
  const cur = new THREE.Vector3().subVectors(V.camera.position, V.controls.target);
  let az = preferAz != null ? preferAz : Math.atan2(cur.x, cur.z);
  const pos = new THREE.Vector3(Math.sin(az) * d * 0.99, c.y + d * 0.1, Math.cos(az) * d * 0.99).add(new THREE.Vector3(c.x, 0, c.z));
  V.flyTo(c, pos, 1100);
  document.querySelectorAll<HTMLElement>('[data-cam]').forEach(b => b.setAttribute('aria-pressed', 'false'));
}
function frameLine(id: LineId) {
  if (id === 'SPL') { camPreset('q'); return; }
  const box = lineBox(id);
  // choose a view side where the line faces the camera: average node normals
  const o = lineObjs[id]; const n = new THREE.Vector3(); o.nodes.forEach(nd => n.add(nodeNormal(nd, new THREE.Vector3())));
  n.y = 0; let az: number | null = null;
  if (n.lengthSq() > 0.01) { az = Math.atan2(n.x, n.z); const cur = Math.atan2(V.camera.position.x - V.controls.target.x, V.camera.position.z - V.controls.target.z); let d = az - cur; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; if (Math.abs(d) < 0.9) az = cur + d * 0.5; else az = az + Math.sign(-d) * 0.35; }
  frameBox(box, az);
}

/* ---------------- UI: lines list & detail ---------------- */
function swatch(line: Line) {
  const shape = { circle: '<circle cx="24" cy="6" r="4.2"/>', square: '<rect x="20" y="2" width="8" height="8"/>', diamond: '<path d="M24 1L29 6L24 11L19 6Z"/>', hex: '<path d="M21.5 1.5H26.5L29 6L26.5 10.5H21.5L19 6Z"/>' }[line.node];
  return `<svg class="sw" viewBox="0 0 30 12" aria-hidden="true"><line x1="1" y1="6" x2="19" y2="6" stroke="${line.color}" stroke-width="2.4" stroke-dasharray="${(line.dash || '').split(' ').map(n => +n / 2.2).join(' ')}"/><g fill="#0b111b" stroke="${line.color}" stroke-width="1.6">${shape}</g></svg>`;
}
const listEl = $('#lines');
LINES.forEach(line => {
  const li = document.createElement('li'); li.className = 'lrow'; li.style.setProperty('--lc', line.color); li.dataset.id = line.id;
  li.innerHTML = `<button type="button" class="pick" aria-pressed="false">${swatch(line)}<span class="ab">${line.id}</span><span class="nm">${line.name}</span><span class="ev ${EVC[line.ev]}">${EVL[line.ev]}</span></button><button type="button" class="add" aria-pressed="false" aria-label="Compare: add ${line.name}"><span class="bx">✓</span></button>`;
  li.querySelector<HTMLElement>('.pick')!.addEventListener('click', e => { if (e.shiftKey) toggleLine(line.id); else selectOnly(line.id); });
  li.querySelector<HTMLElement>('.add')!.addEventListener('click', () => toggleLine(line.id));
  listEl.appendChild(li);
});
function renderList() {
  listEl.querySelectorAll<HTMLElement>('.lrow').forEach(li => {
    const id = li.dataset.id as LineId, on = S.sel.includes(id);
    li.classList.toggle('sel', on); li.classList.toggle('primary', id === S.primary && on);
    li.querySelector<HTMLElement>('.pick')!.setAttribute('aria-pressed', String(id === S.primary && on));
    li.querySelector<HTMLElement>('.add')!.setAttribute('aria-pressed', String(on));
  });
}
function autoDepth(line?: Line) { if (line && DEEP_LINES[line.id]) { if (S.peel < 2) { setPeel(2, { silent: true }); S.autoPeeled = true; } } else if (S.autoPeeled) { S.autoPeeled = false; setPeel(0, { silent: true }); } }
function afterSel() { renderList(); renderDetail(); if (V && ALLP.length) applyAll(); }
function selectOnly(id: LineId) {
  stopPlay(); leaveMuscle(); endTrain(); S.sel = [id]; S.primary = id; S.step = -1; const line = LBY[id];
  autoDepth(line); afterSel(); if (V && ALLP.length) frameLine(id);
  views?.seen({ kind: 'line', id });
  announce(`${line.name} selected. ${line.st.length} stations. Evidence: ${EVL[line.ev]}.`);
}
function toggleLine(id: LineId) {
  stopPlay(); leaveMuscle(); endTrain();
  if (S.sel.includes(id)) { S.sel = S.sel.filter(x => x !== id); if (S.primary === id) S.primary = S.sel[S.sel.length - 1] || null; autoDepth(LBY[S.primary!]); announce(`${LBY[id].name} removed`); }
  else { S.sel.push(id); S.primary = id; autoDepth(LBY[id]); announce(`${LBY[id].name} added. ${S.sel.length} lines shown.`); }
  S.step = -1; afterSel();
}
let cardPicks = 0; // lines shown from a muscle's card: the reader's own choice, also when a tour shows that line already
/** Remembers the lines and the view. What it returns brings them back: the lines while `toured` is still the one shown, the view unless something else was put in front. */
function keepFigure() {
  const sel = [...S.sel], primary = S.primary, target = V?.controls.target.clone(), pos = V?.camera.position.clone(), picked = cardPicks;
  return (toured: LineId | null) => {
    if (toured) {
      if (S.sel.length !== 1 || S.primary !== toured || picked !== cardPicks) return; // another line was chosen since, or this one from a card
      stopPlay(); S.sel = [...sel]; S.primary = primary; S.step = -1; capEl.classList.remove('on');
      if (!S.train) autoDepth(LBY[primary!]); else if (S.train.back.auto && !DEEP_LINES[primary!]) S.train.back = { peel: 0, auto: false }; // an exercise chose its own level
      afterSel();
    }
    if (V && ALLP.length && !S.train && !S.mus) V.flyTo(target!, pos!, 900);
  };
}
function clearLines() { S.sel = []; S.primary = null; S.step = -1; autoDepth(); afterSel(); }
$('#all').addEventListener('click', () => { stopPlay(); leaveMuscle(); endTrain(); S.sel = LINES.map(l => l.id); if (!S.primary) S.primary = 'SPL'; afterSel(); if (V) camPreset('q'); announce('All eleven lines shown'); });
$('#clear').addEventListener('click', () => { stopPlay(); leaveMuscle(); endTrain(); clearLines(); announce('All lines cleared'); });

const detail = $('#detail');
function stationSide(line: Line, i: number) {
  const o = lineObjs[line.id]; if (!o || !o.nodes[i]) return '';
  const n = nodeNormal(o.nodes[i], new THREE.Vector3()); if (Math.abs(n.z) > Math.abs(n.x) * 0.8) return n.z > 0 ? 'front' : 'back'; return 'side';
}
function renderDetail() { // keeps the keyboard focus, which would be lost with the old buttons
  const old = document.activeElement, i = detail.contains(old) ? [...detail.querySelectorAll('button')].indexOf(old as HTMLButtonElement) : -2; drawDetail();
  if (i > -2) (detail.querySelectorAll('button')[i] || listEl.querySelector('.lrow.primary .pick') || listEl.querySelector<HTMLElement>('.pick')!).focus({ preventScroll: true });
}
function drawDetail() {
  const line: Line | undefined = LBY[S.primary!];
  if (!line) {
    detail.style.removeProperty('--lc');
    detail.innerHTML = `<h2 style="font-size:26px">Choose a line</h2><p class="sum" style="color:var(--muted)">Each line is a chain of muscles joined end to end through connective tissue. Pick one above to trace it through the body, or click any muscle on the figure to see which lines pass through it.</p>`;
    return;
  }
  detail.style.setProperty('--lc', line.color);
  const ev = EVC[line.ev]; const others = S.sel.filter(x => x !== line.id);
  detail.innerHTML = `
  <div class="dh"><h2>${line.name}</h2><span class="abbr">${line.id}</span></div>
  <p class="sum">${line.sum}</p>
  <div class="evbox"><span class="ev ${ev}">${EVL[line.ev]}</span><span>${line.evText}</span></div>
  <div class="playrow"><button type="button" class="play" id="play"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 1L11 6L2 11Z" fill="currentColor"/></svg><span>Play the line</span></button><button type="button" class="frame" id="frameln">Frame line</button><span class="vw">${line.st.length} stations</span></div>
  <ol class="steps">${line.st.map((s, i) => `<li class="${i === S.step ? 'on' : ''}"><button type="button" data-st="${i}"${i === S.step ? ' aria-current="step"' : ''}><span class="n">${i + 1}</span><span class="t">${s[0]}<span class="vw">${stationSide(line, i)}</span><span class="r">${s[1]}</span></span></button></li>`).join('')}</ol>
  <div class="kv"><h3>What it does</h3><p>${line.does}</p><h3>When this line is tight, look along it</h3><p>${line.tight}</p><h3>Movement cue</h3><p>${line.cue}</p></div>
  <p class="multi">${DEEP_LINES[line.id] ? 'This line runs in the deep layer, so the superficial muscles are hidden while it is shown. ' : ''}${line.id === 'SPL' || line.id === 'BFL' || line.id === 'FFL' ? 'This line crosses the midline; both mirror-image chains are drawn, and the numbered one is traced in the stations. ' : 'Drawn on both sides; stations are numbered on the left side of the body. '}${others.length ? `Also shown: ${others.map(o => `<span style="color:${LBY[o].color};font-family:var(--mono)">${o}</span>`).join(', ')}.` : ''}</p>`;
  detail.querySelector<HTMLElement>('#play')!.addEventListener('click', () => S.playing ? stopPlay() : play());
  detail.querySelector<HTMLElement>('#frameln')!.addEventListener('click', () => { if (!ready()) return; leaveMuscle(); endTrain(); frameLine(line.id); });
  detail.querySelectorAll<HTMLElement>('[data-st]').forEach(b => b.addEventListener('click', () => focusStation(+b.dataset.st!)));
  const tr = trainUI?.lineSection(line.id); if (tr) detail.appendChild(tr);
}
function markStep() { detail.querySelectorAll<HTMLElement>('.steps li').forEach((li, i) => { const on = i === S.step, b = li.querySelector('button')!; li.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }); lblDirty = true; updLabels(); }

/* ---------------- stations, caption, play ---------------- */
const capEl = $('#caption'); let capTimer = 0;
function showCaption(line: Line, i: number, sticky?: boolean, extra = '') {
  capEl.style.setProperty('--lc', line.color);
  capEl.innerHTML = `<b>${line.id} · ${i + 1}</b>${line.st[i][0]} — <span style="color:#cfc7b8">${line.st[i][1]}</span>${extra ? ` <em>${extra}</em>` : ''}`;
  capEl.classList.add('on'); clearTimeout(capTimer); if (!sticky) capTimer = setTimeout(() => capEl.classList.remove('on'), 4200);
}
function flyToNode(n: LineNode, dist = 0.95, ms?: number) {
  const p = nodePos(n, new THREE.Vector3()); const nn = nodeNormal(n, new THREE.Vector3());
  const dir = nn.clone(); dir.y = dir.y * 0.4 + 0.12; dir.normalize();
  const cur = new THREE.Vector3().subVectors(V.camera.position, V.controls.target).normalize();
  dir.lerp(cur, 0.3).normalize();
  V.flyTo(p, p.clone().add(dir.multiplyScalar(dist)), ms || 1000);
  document.querySelectorAll<HTMLElement>('[data-cam]').forEach(b => b.setAttribute('aria-pressed', 'false'));
}
function focusStation(i: number) {
  const line: Line | undefined = LBY[S.primary!]; if (!line || !ready()) return;
  stopPlay(); leaveMuscle(); endTrain(); S.step = i; markStep();
  const n = lineObjs[line.id].nodes[i]; flyToNode(n); pulseNode(n);
  showCaption(line, i); announce(`Station ${i + 1}: ${line.st[i][0]}. ${line.st[i][1]}`);
}
function pulseNode(n: LineNode) { if (!reduceMotion) n.pulseT = performance.now(); V.request(); }
let playTok = 0;
function stopPlay() {
  if (!S.playing) return; S.playing = false; playTok++; pulse = null;
  const o = S.primary && lineObjs[S.primary]; if (o) o.primaryTube.mats.forEach(m => m.uniforms.uPulse.value = -1);
  const b = $('#play'); if (b) b.querySelector<HTMLElement>('span')!.textContent = 'Play the line';
  capEl.classList.remove('on'); V && V.request();
}
function play() {
  const line: Line | undefined = LBY[S.primary!]; if (!line || !ready()) return;
  leaveMuscle(); endTrain(); S.playing = true; const tok = ++playTok; const o = lineObjs[line.id]; const tube = o.primaryTube; const nodes = o.nodes;
  $('#play').querySelector('span')!.textContent = 'Stop';
  let i = 0; const dwell = reduceMotion ? 2600 : 2300;
  const stepTo = () => {
    if (tok !== playTok) return;
    if (i >= nodes.length) { S.playing = false; pulse = null; tube.mats.forEach(m => m.uniforms.uPulse.value = -1); $('#play') && ($('#play').querySelector('span')!.textContent = 'Play the line'); clearTimeout(capTimer); capTimer = setTimeout(() => capEl.classList.remove('on'), 2500); announce('End of the line'); return; }
    S.step = i; markStep(); showCaption(line, i, true); announce(`Station ${i + 1}: ${line.st[i][0]}`);
    const n = nodes[i]; pulseNode(n);
    flyToNode(n, 1.25, 1500);
    const u0 = i > 0 ? nodes[i - 1].u : Math.max(0, n.u - 0.05), u1 = n.u; const t0 = performance.now(); const ms = reduceMotion ? 1 : 900;
    pulse = () => { const k = Math.min(1, (performance.now() - t0) / ms); tube.mats.forEach(m => m.uniforms.uPulse.value = u0 + (u1 - u0) * k); return tok === playTok; };
    i++; setTimeout(stepTo, dwell);
  };
  stepTo();
}

/* ---------------- depth, peel & layers ---------------- */
function setDepth(d: DepthKey, silent?: boolean) { setPeel(d === 's' ? 0 : 2, { silent }); }
document.querySelectorAll<HTMLElement>('[data-depth]').forEach(b => b.addEventListener('click', () => { S.autoPeeled = false; setDepth(b.dataset.depth as DepthKey); }));
const lbtn = $('#layers-btn'), lpop = $('#lpop');
lbtn.addEventListener('click', () => { const on = !lpop.classList.contains('on'); lpop.classList.toggle('on', on); lbtn.setAttribute('aria-expanded', String(on)); });
document.addEventListener('click', e => { if (!lpop.contains(e.target as Node) && e.target !== lbtn && lpop.classList.contains('on')) { lpop.classList.remove('on'); lbtn.setAttribute('aria-expanded', 'false'); } });
([['skin', 'ly-skin'], ['fas', 'ly-fas'], ['bone', 'ly-bone']] as const).forEach(([k, id]) => $('#' + id).addEventListener('change', e => {
  S.layers[k] = (e.target as HTMLInputElement).checked;
  V && ALLP.length && applyAll();
}));
$('#ly-skinop').addEventListener('input', e => { S.skinOp = +(e.target as HTMLInputElement).value / 100; if (S.skinOp > 0 && !S.layers.skin) { S.layers.skin = true; $<HTMLInputElement>('#ly-skin').checked = true; } if (ALLP.length) { applySkin(); lastInteract = performance.now(); V.request(); } });

/* ---------------- sex ---------------- */
document.querySelectorAll<HTMLElement>('[data-sex]').forEach(b => b.addEventListener('click', () => {
  const s = b.dataset.sex as Sex; if (s === S.sex) return; S.sex = s;
  const x = S.mus; // src/nav moves the camera with the shorter or taller figure: what closing the card compares with and returns to moves alike
  if (x && V) for (const p of [x.view, V.flying() ? null : x.dest]) if (p) { const y = p.target.y * ((1 - 0.045 * (s === 'f' ? 1 : 0)) / (1 - 0.045 * S.m) - 1); p.target.y += y; p.pos.y += y; }
  document.querySelectorAll<HTMLElement>('[data-sex]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.sex === s)));
  V && morphTo(s === 'f' ? 1 : 0); announce((s === 'f' ? 'Female figure' : 'Male figure') + '. The myofascial lines are the same in both sexes.');
}));

/* ---------------- camera buttons, spin, keyboard ---------------- */
document.querySelectorAll<HTMLElement>('[data-cam]').forEach(b => b.addEventListener('click', () => { stopPlay(); V && camPreset(b.dataset.cam as CamName); }));
const spinB = $<HTMLButtonElement>('#spin');
const smoothB = $<HTMLButtonElement>('#smooth');
function showMotion() { smoothB.setAttribute('aria-pressed', String(!reduceMotion)); smoothB.disabled = !V; spinB.disabled = reduceMotion || !V; }
showMotion();
smoothB.addEventListener('click', () => {
  setSmoothMotion(reduceMotion); showMotion(); V.controls.enableDamping = !reduceMotion; if (reduceMotion && S.spin) { S.spin = V.controls.autoRotate = false; spinB.setAttribute('aria-pressed', 'false'); }
  MUSP.forEach(p => { AN.lift[p.gid] = reduceMotion ? 0 : AN.tl[p.gid]; AN.fade[p.gid] = AN.tf[p.gid]; }); animating.clear(); applyAll(); // peeled layers float aside only with motion
  lastInteract = performance.now(); V.request(); announce(reduceMotion ? 'Smooth motion off: the view jumps to where you go' : 'Smooth motion on');
});
spinB.addEventListener('click', () => { S.spin = !S.spin; V.controls.autoRotate = S.spin; spinB.setAttribute('aria-pressed', String(S.spin)); V.request(); });
document.addEventListener('keydown', e => {
  const typing = e.target && ((e.target as Element).tagName === 'INPUT' || (e.target as Element).tagName === 'TEXTAREA');
  if (!typing && (e.key === '[' || e.key === ']') && !e.metaKey && (!e.ctrlKey || e.altKey)) { e.preventDefault(); peelBy(e.key === ']' ? 1 : -1); return; } // Ctrl + Alt is AltGr
  if (e.key !== 'Escape') return;
  const f = e.target as HTMLInputElement; // a search field with text: only that is cleared
  if (typing && f.type === 'search' && f.value) { e.preventDefault(); f.value = ''; f.dispatchEvent(new Event('input')); return; }
  if (lpop.classList.contains('on')) { if (focusIn(lpop)) lbtn.focus(); lpop.classList.remove('on'); lbtn.setAttribute('aria-expanded', 'false'); return; }
  if (card.classList.contains('on')) { closeCard(); views?.closed(); return; }
  if (exitExplore(true)) { announce('Muscle highlight cleared'); return; }
  if (S.playing) { stopPlay(); return; }
  if (endTrain()) { announce('Exercise highlight cleared'); return; }
  if (S.sel.length) { clearLines(); announce('Selection cleared'); }
});

/* ---------------- picking, tooltip, card ---------------- */
const tip = $('#tip'), card = $('#card');
function nameOf(k: string) { return (MUS[k] || [k])[0]; }
function sideWord(p: Part) { return p.s === 'R' ? 'right' : p.s === 'L' ? 'left' : ''; }
const TAP = 12; // px
let downAt: [x: number, y: number] | null = null, chipDown: { si: number; part?: Part } | null = null;
function doPick(e: PointerEvent) {
  if (!ALLP.length) return -1;
  const id = V.pick(e.clientX, e.clientY); return id;
}
const hover = createHover<PointerEvent>({ busy: () => V.flying(), pick: e => {
  const id = doPick(e), p = partByGid.get(id);
  setHover(p ? id : -1);
  if (p && !quizzing()) { tip.innerHTML = `${p.grp === 'b' ? p.n : nameOf(p.k)}<small>${[sideWord(p), p.grp === 'm' && roleWord(p.k)].filter(Boolean).join(' · ')}</small>`; moveTip(e); tip.classList.add('on'); }
  else tip.classList.remove('on');
} });
function moveTip(e: PointerEvent) { tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; }
if (V) {
  V.controls.addEventListener('change', () => { lastInteract = performance.now(); });
  canvas.addEventListener('pointerdown', e => {
    lastInteract = performance.now(); downAt = e.isPrimary ? [e.clientX, e.clientY] : null; chipDown = null; // a second finger: not a tap
    if (S.playing) stopPlay(); V.cancelFlight(); canvas.classList.add('dragging');
  });
  window.addEventListener('pointercancel', () => { downAt = chipDown = null; canvas.classList.remove('dragging'); });
  window.addEventListener('pointerup', () => { canvas.classList.remove('dragging'); });
  canvas.addEventListener('wheel', () => { lastInteract = performance.now(); if (S.playing) stopPlay(); V.cancelFlight(); }, { passive: true });
  canvas.addEventListener('pointermove', e => {
    if (downAt && e.pointerType === 'touch') { // a finger slips: up to TAP it is still a tap, and OrbitControls (listening on the document) must not turn the figure
      if (Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) <= TAP) { e.stopPropagation(); return; }
      downAt = null; (V.controls as unknown as { _rotateStart: THREE.Vector2 })._rotateStart.set(e.pageX, e.pageY); // a drag from here on, without a jump
    }
    if (e.buttons || e.pointerType === 'touch') { unhover(); return; }
    if (tip.classList.contains('on')) moveTip(e); hover.move(e);
  });
  canvas.addEventListener('pointerleave', unhover);
  canvas.addEventListener('pointerup', e => {
    const moved = !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > (e.pointerType === 'touch' ? TAP : 5); downAt = null;
    const chip = chipDown; chipDown = null;
    if (moved || e.button !== 0) return;
    if (quizzing()) { announce('Answer the question first: names on the figure are hidden until then.'); return; }
    if (chip) { if (chip.part) openCard(chip.part); else if (chainOn()) walkChain(chip.si); else focusStation(chip.si); return; }
    nav!.tap(partByGid.get(doPick(e)), e, openCard); // a second tap at the same place flies there
  });
}
let flightsSeen = 0;
/** The quiz asks for a muscle on the figure: neither its name nor its card may show before the answer. */
function quizzing() { return !!document.querySelector('#tab-learn:not([hidden]) .lq-hide'); }
function unhover() { hover.stop(); setHover(-1); tip.classList.remove('on'); }
function setHover(gid: number) {
  if (gid === S.hover) return;
  const old = partByGid.get(S.hover); S.hover = gid;
  [old, partByGid.get(gid)].forEach(p => { if (p) sd[p.gid * 4 + 3] = p.gid === S.hover ? 200 : S.found.has(p.gid) ? 150 : 0; });
  stateTex.needsUpdate = true; V.request();
}
// on narrow pages the figure is above the list a card is opened from: go up to it, and back to the row on closing
let cardScrolled = false;
function showStage() {
  const st = $('#stage'), r = st.getBoundingClientRect(), seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
  if (seen >= Math.min(r.height, innerHeight) * 0.6) return false;
  st.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); return true;
}
let cardReturn: HTMLElement | null = null, cardPart: Part | null = null, cardSide: SideChoice = 'B';
const cardHistory: { p: Part; side: SideChoice }[] = [];
const cardH = card.querySelector<HTMLElement>('h3')!, cardBack = card.querySelector<HTMLButtonElement>('.cback')!;
function linesThrough(k: string, side?: SideChoice) { return LINES.filter(l => L3D[l.id].hl.some(pi => MUSP[pi].k === k)); }
function stationFor(line: Line, p: Part) {
  const o = lineObjs[line.id]; let best = null as { d: number; st: number } | null; const c = new THREE.Vector3(...(S.m > 0.5 ? p.cf : p.c));
  o.nodes.forEach(n => { const d = nodePos(n, new THREE.Vector3()).distanceTo(c); if (!best || d < best.d) best = { d, st: n.si }; });
  return best && best.d < 0.25 ? best.st : null;
}
interface CardOptions { side?: SideChoice; hop?: boolean; back?: boolean; keep?: string } // hop: from inside the card
function openCard(p: Part, from?: HTMLElement | null, o: CardOptions = {}) {
  const open = card.classList.contains('on'), side = o.side || sideOf(p);
  if (!open) cardHistory.length = 0;
  else if (!o.back && cardPart && (partName(cardPart) !== partName(p) || cardPart.s !== p.s)) { cardHistory.push({ p: cardPart, side: cardSide }); if (cardHistory.length > 30) cardHistory.shift(); }
  if (!o.hop) cardReturn = from || canvas;
  dismissHint();
  capEl.classList.remove('on'); // it spoke of a station
  cardPart = p; cardSide = side;
  const isBone = p.grp === 'b'; const k = p.k;
  explore(isBone ? [p] : rowParts(p.rowRef, side), isBone ? [p] : rowParts(p.rowRef, sideOf(p)));
  const x = S.mus!, data = x.data;
  cardH.textContent = partName(p);
  card.querySelector<HTMLElement>('.side')!.textContent = [side === 'B' && p.s !== 'C' ? 'both sides' : sideWord(p) && sideWord(p) + ' side', isBone ? 'bone' : (p.d === 1 ? 'fascia / tendon' : 'muscle') + ' · layer ' + p.depth + ' of 4', (!isBone && p.n.toLowerCase() !== p.row.toLowerCase() && side !== 'B' && x.main.length === 1 && p.n.includes('(')) ? p.n : '', (!isBone && nameOf(k).toLowerCase() !== p.row.toLowerCase()) ? 'group: ' + nameOf(k) : ''].filter(Boolean).join(' · ');
  card.querySelector<HTMLElement>('.act')!.textContent = isBone ? (MUS[boneKey(p.n)] || ['', ''])[1] || 'Part of the skeleton; muscles and fascial lines anchor here.' : (MUS[k] || ['', ''])[1];
  const prev = cardHistory[cardHistory.length - 1];
  cardBack.hidden = !prev; cardBack.textContent = prev ? `‹ Back to ${partName(prev.p)}` : '';
  const role = roleNote(p); showRole(role);
  renderCardActs(p);
  if (views) {
    const view = isBone ? { kind: 'bone' as const, id: p.n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') } : { kind: 'muscle' as const, id: p.rowRef.id, side };
    if (!isBone) card.querySelector<HTMLElement>('.acts')!.append(views.star(view));
    views.seen(view);
  }
  const near = card.querySelector<HTMLElement>('.near')!, cl = card.querySelector<HTMLElement>('.cl')!;
  near.replaceChildren(...(data ? [...layerStack(data, panelHooks), ...connections(data, panelHooks)] : []));
  const lines = isBone ? [] : linesThrough(k);
  if (lines.length) cl.replaceChildren(...lineList(p, lines.map(l => lineRow(l, p)), panelHooks));
  else { const none = document.createElement('p'); none.className = 'none'; none.textContent = isBone ? 'Bones are the anchor points the lines attach to.' : 'No Anatomy Trains line is drawn through this structure here.'; cl.replaceChildren(none); }
  card.classList.add('on'); fitMap();
  if (!o.keep) card.scrollTop = 0;
  const to = o.keep ? card.querySelector<HTMLElement>(o.keep) : null;
  stepping = true; (to || (o.hop ? cardH : card.querySelector<HTMLElement>('.x')!)).focus({ preventScroll: true }); stepping = false;
  if (to) to.scrollIntoView({ block: 'nearest' });
  if (!o.hop && from) cardScrolled = showStage() || (open && cardScrolled);
  frame(x.main, x.sel);
  const names = (ps: { part: Part }[]) => ps.slice(0, 3).map(n => partName(n.part)).join(', ');
  announce([partName(p), role, data && `Layer ${p.depth} of 4`, data && data.layers.over.length && `Over it: ${names(data.layers.over.slice(-3))}`, data && data.layers.under.length && `Under it: ${names(data.layers.under)}`, lines.length && 'Lines: ' + lines.map(l => l.name).join(', ')].filter(Boolean).join('. '));
}
function lineRow(l: Line, p: Part): LineRow {
  const st = stationFor(l, p), o = lineObjs[l.id];
  const station = (i: number): Station | undefined => { const n = o.nodes[i], ref = n?.ref; return l.st[i] && ref ? { name: shortName(l.st[i][0]), part: ref[0] ? PACKS()[ref[0]][ref[1]] : null } : undefined; };
  return { id: l.id, name: l.name, color: l.color, text: st == null ? 'Part of this chain.' : `Station ${st + 1} of ${l.st.length}: ${shortName(l.st[st][0])}.`, prev: st == null ? undefined : station(st - 1), next: st == null ? undefined : station(st + 1), select: () => { cardPicks++; selectOnly(l.id); } };
}
let stepping = false; // the card gives the focus back after a step: no preview for that
const panelHooks: PanelHooks = {
  go: (p, keep) => openCard(p, null, { hop: true, keep }),
  preview(p) {
    const x = S.mus; if (!x || stepping) return;
    const ps = p ? p.grp === 'b' ? [p] : rowParts(p.rowRef, sideOf(p)) : [];
    if (ps.length === x.preview.size && ps.every(q => x.preview.has(q.gid))) return;
    x.preview = new Set(ps.map(q => q.gid)); applyAll();
  },
};
cardBack.addEventListener('click', () => { const h = cardHistory.pop(); if (h) openCard(h.p, null, { side: h.side, hop: true, back: true, keep: cardHistory.length ? '.cback' : undefined }); });

/* ---- exploring one muscle: chosen in amber, what it connects to in blue, the rest faded, lines and skin out of the way ---- */
const MUS_SEL = new THREE.Color('#ffab14'), MUS_LIT = new THREE.Color('#2fb8ff'), MUS_PREVIEW = new THREE.Color('#7dff6a');
function partName(p: Part) { return p.grp === 'b' ? p.n : p.row; }
function sideOf(p: Part): SideChoice { return p.s === 'C' ? 'B' : p.s; }
function explore(sel: Part[], main: Part[], quiet = false) {
  stopPlay(); S.hot.clear();
  const old = S.mus, view = old?.view ?? { target: V.controls.target.clone(), pos: V.camera.position.clone() };
  sel.forEach(p => S.hidden.delete(p.gid));
  const x: Explore = { sel: new Set(sel.map(p => p.gid)), lit: new Set(), solid: new Set(), preview: new Set(), data: null, main, fade: true, quiet, view, dest: old?.dest ?? null };
  if (!quiet && main[0].grp === 'm') {
    const { over: o, under, next, floor } = layering(main, MUSP, BONEP, S.m); // one entry per muscle: of several heads the one nearest the chosen muscle
    const data: CardData = x.data = { part: main[0], layers: { over: oneEach([...o].reverse()).reverse(), under: oneEach(under), next, floor }, near: oneEach(neighbours(main, MUSP, S.m).filter(n => n.part.row !== main[0].row)), attach: attachments(main[0], BONEP) };
    data.near.slice(0, TOUCHING).forEach(n => rowParts(n.part.rowRef, sideOf(n.part)).forEach(q => { if (!x.sel.has(q.gid)) x.lit.add(q.gid); }));
    for (const g of data.attach ? [...data.attach.start, ...data.attach.end] : []) g.bones.forEach(b => { x.lit.add(b.part.gid); x.solid.add(b.part.gid); });
  }
  S.mus = x; applyAll(); renderMuscleListState();
}
function oneEach(xs: Near[]): Near[] {
  const seen = new Set<string>();
  return xs.filter(x => { const key = partName(x.part); if (seen.has(key)) return false; seen.add(key); return true; });
}
function setFade(on: boolean) { if (S.mus && S.mus.fade !== on) { S.mus.fade = on; applyAll(); cardState(); } }
/** Back to what was there before; the camera too, unless it has been moved by hand since. */
function exitExplore(restore: boolean) {
  const x = S.mus; if (!x) return false; S.mus = null;
  // by eye and direction: the pivot may have moved along the line of sight (src/nav does that after the form changed)
  const d = x.dest, untouched = d && (V.flying() || (V.camera.position.distanceTo(d.pos) < 0.02 && V.controls.target.clone().sub(V.camera.position).angleTo(d.target.clone().sub(d.pos)) < 0.01));
  applyAll(); renderMuscleListState();
  if (restore && untouched) V.flyTo(x.view.target, x.view.pos, 900);
  return true;
}
/** For actions elsewhere that show something else: the card and the muscle highlight go, the camera is theirs. */
function leaveMuscle() {
  if (focusIn(card)) toFigure();
  card.classList.remove('on'); cardPart = null; cardHistory.length = 0; exitExplore(false);
}
function boneKey(n: string) { const s = n.toLowerCase(); for (const k of ['sacrum', 'scapula', 'clavicle', 'humerus', 'radius', 'ulna', 'femur', 'fibula', 'tibia', 'patella', 'mandible']) if (s.includes(k)) return k; if (s.includes('sternum') || s.includes('manubrium')) return 'sternum'; if (s.includes('hip bone')) return 'pelvis'; return ''; }
function closeCard() { card.classList.remove('on'); cardPart = null; cardHistory.length = 0; exitExplore(true);
  const to = cardReturn?.isConnected && !cardReturn.closest('[hidden]') ? cardReturn : canvas; to.focus({ preventScroll: true });
  if (cardScrolled && to !== canvas) to.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' }); cardScrolled = false;
}
card.querySelector<HTMLElement>('.x')!.addEventListener('click', () => { closeCard(); views?.closed(); });

/* ---------------- search ---------------- */
const findEl = $<HTMLInputElement>('#find'), resEl = $('#results');
findEl.addEventListener('input', () => {
  const q = findEl.value.trim().toLowerCase(); S.found.clear();
  if (!q || !ALLP.length) { resEl.innerHTML = ''; if (S.mus?.quiet) exitExplore(true); ALLP.length && applyAll(); return; }
  const { hits, fuzzy } = findRows(q);
  hits.forEach(r => r.parts.forEach(p => S.found.add(p.gid)));
  resEl.innerHTML = hits.length ? hits.slice(0, 14).map(r => `<button type="button" data-r="${r.id}">${r.name}</button>`).join('') + (fuzzy ? '<span class="none" style="width:100%">Closest names</span>' : '') : '<span class="none">No match in this model.</span>';
  resEl.querySelectorAll<HTMLElement>('[data-r]').forEach(b => b.addEventListener('click', () => { openRow(ROWS.get(b.dataset.r!)!, 'B', b); }));
  if (hits.length && !fuzzy && q.length >= 3) { // the hits light up; the camera looks at the first one
    leaveCard(); explore(hits.flatMap(r => r.parts), rowParts(hits[0], sideOf(leftPart(hits[0].parts))), true); frame(S.mus!.main, S.mus!.sel);
  } else if (S.mus?.quiet) exitExplore(true);
  applyAll();
  sayHits(hits, fuzzy, 'highlighted');
});
function sayHits(hits: Row[], fuzzy: boolean, what: string) { announce(!hits.length ? 'No match' : fuzzy ? 'No exact match. Closest: ' + hits.slice(0, 3).map(r => r.name).join(', ') : `${hits.length} matching muscle${hits.length === 1 ? '' : 's'} ${what}`, 600); }
findEl.addEventListener('keydown', e => { if (e.key === 'Enter') { const b = resEl.querySelector<HTMLElement>('[data-r]'); if (b) b.click(); } });
window.__fly = (x, y, z, cx, cy, cz) => { const t = new THREE.Vector3(x, y, z); V.flyTo(t, t.clone().add(new THREE.Vector3(cx, cy, cz)), 10); };
window.__app = { S, applyAll: () => applyAll(), camPreset, setDepth, setMorph, V, setPeel: (n, o) => setPeel(n, o), rows: () => ROWS, isolateRow: (id, side) => isolateRow(ROWS.get(id)!, side || 'B'), findRows: q => findRows(q).hits.map(r => r.name), state: sd };
/* ---------------- dissection ---------------- */
const ROWS = new Map<string, Row>();
function depthOf(p: Part) { const n = p.n.toLowerCase(); for (const [k, d] of DEPTH_BY_NAME) if (n.includes(k)) return d; return DEPTH[p.k] || 2; }
function initDissect(lift: Float32Array) {
  // per-part metadata + rows (left/right merged)
  MUSP.forEach((p, i) => {
    p.depth = depthOf(p); p.region = REGION[p.k] || 'Chest & abdomen'; p.row = rowName(p.n);
    const id = p.row.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (!ROWS.has(id)) ROWS.set(id, { id, name: p.row, region: p.region, depth: p.depth, parts: [], key: p.k, size: 0, side: 'B' });
    const r = ROWS.get(id)!; r.parts.push(p); r.depth = Math.min(r.depth, p.depth); r.size += p.r; p.rowRef = r;
    // lift direction: away from the nearest bone point (outward from the skeleton), see mesh/lift.ts
    const o = (STW + p.gid) * 4; for (let k = 0; k < 3; k++) td[o + k] = (lift[i * 3 + k] * 0.5 + 0.5) * 255;
  });
  BONEP.forEach(p => { p.depth = 5; p.row = p.n; });
  tintTex.needsUpdate = true;
  renderMuscleList();
  updPeelUI();
}

/* ---- peel ---- */
const peelEl = $('#peel');
function topNames(depth: number, n: number) {
  const NOTE = ['pectoralis minor', 'serratus anterior', 'rhomboid major', 'internal oblique', 'rectus abdominis', 'gluteus medius', 'soleus', 'transversus abdominis', 'gluteus minimus', 'piriformis', 'adductor magnus', 'iliocostalis lumborum', 'longissimus thoracis', 'tibialis posterior', 'psoas major', 'iliacus', 'diaphragm', 'quadratus lumborum', 'multifidus', 'external intercostal'];
  const rk = (r: Row) => { const i = NOTE.indexOf(r.name.toLowerCase()); return i < 0 ? 99 : i; };
  const rs = [...ROWS.values()].filter(r => r.depth === depth && r.parts.some(p => p.d !== 1)).sort((a, b) => rk(a) - rk(b) || b.size - a.size);
  return rs.slice(0, n).map(r => r.name.toLowerCase());
}
function updPeelUI() {
  peelEl.querySelectorAll<HTMLElement>('[data-peel]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.peel! === S.peel)));
  $('#peel-prev').setAttribute('aria-disabled', String(S.peel <= 0)); $('#peel-next').setAttribute('aria-disabled', String(S.peel >= 4)); // not `disabled`: that drops the keyboard focus
  document.querySelectorAll<HTMLElement>('[data-depth]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.depth === (S.peel === 0 ? 's' : 'd'))));
}
function setPeel(n: number, opt: PeelOptions = {}) {
  n = Math.max(0, Math.min(4, n)); const prev = S.peel; S.peel = n; updPeelUI();
  if (!V || !ALLP.length) return;
  applyAll(); renderMuscleListState();
  if (n === prev) return;
  let msg: string;
  if (n === 4) msg = 'Bones only: all four muscle layers removed.';
  else {
    const names = topNames(n + 1, 4);
    msg = `Layer ${n + 1} of 4 on top${names.length ? ': ' + names.join(', ') + '…' : ''}`;
    if (n > prev) pulseParts(MUSP.filter(p => p.depth === n + 1 && p._st === 'solid'));
  }
  if (!opt.silent) { showPeelCaption(msg); announce(msg); }
}
function peelBy(d: number) { setFade(false); S.autoPeeled = false; setPeel(S.peel + d); } // by hand: choosing a line does not undo it
function showPeelCaption(msg: string) {
  capEl.style.setProperty('--lc', '#d6b88a'); capEl.innerHTML = `<b>PEEL</b>${msg}`; capEl.classList.add('on');
  clearTimeout(capTimer); capTimer = setTimeout(() => capEl.classList.remove('on'), 4200);
}
peelEl.querySelectorAll<HTMLElement>('[data-peel]').forEach(b => b.addEventListener('click', () => { setFade(false); S.autoPeeled = false; setPeel(+b.dataset.peel!); }));
$('#peel-prev').addEventListener('click', () => peelBy(-1));
$('#peel-next').addEventListener('click', () => peelBy(1));
$('#ghostrm').addEventListener('click', e => { S.ghostRemoved = !S.ghostRemoved; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(S.ghostRemoved)); applyAll(); announce(S.ghostRemoved ? 'Removed layers shown as ghosts' : 'Removed layers hidden'); });
$('#mlabels').addEventListener('click', e => { S.labels = !S.labels; (e.currentTarget as HTMLElement).setAttribute('aria-pressed', String(S.labels)); queueMuscleLabels(0); announce(S.labels ? 'Muscle name labels on' : 'Muscle name labels off'); });

/* ---- row helpers ---- */
function rowParts(r: Row, side: SideChoice) { return r.parts.filter(p => side === 'B' || p.s === side || p.s === 'C'); }
function sideTxt(side: SideChoice) { return side === 'L' ? 'left side' : side === 'R' ? 'right side' : 'both sides'; }
function leftPart(ps: Part[]) { return ps.find(p => p.s === 'L') || ps[0]; }
/** Turn the camera to where the parts can be seen best. main: one side of one muscle; all: everything that is lit. */
function frame(main: Part[], all?: Set<number>) {
  const both = all ? MUSP.filter(p => all.has(p.gid)) : main, ps = both.length && both.every(p => Math.abs(p.c[0]) < 0.07) ? both : main;
  const box = new THREE.Box3(); ps.forEach(p => { const at = (k: number) => p.b[k] + (p.bf[k] - p.b[k]) * S.m; box.expandByPoint(new THREE.Vector3(at(0), at(1), at(2))); box.expandByPoint(new THREE.Vector3(at(3), at(4), at(5))); });
  const c = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const cur = new THREE.Vector3().subVectors(V.camera.position, V.controls.target).normalize(), dir = cur.clone();
  if (main[0].grp === 'm') { dir.set(...bestView(main, MUSP, BONEP, S.m, BONEP.filter(p => S.mus?.solid.has(p.gid))).dir); if (dir.lengthSq() < 0.01) dir.copy(cur); dir.normalize(); dir.y = Math.max(-0.6, Math.min(0.75, dir.y)); dir.normalize(); } // the controls do not go far below the figure
  const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right), across = (v: THREE.Vector3) => Math.abs(v.x) * half.x + Math.abs(v.y) * half.y + Math.abs(v.z) * half.z;
  // the open card and the body map cover the sides, on a narrow page the card the bottom: the muscle goes into the free part
  const view = canvas.getBoundingClientRect(), W = view.width || 1, H = view.height || 1, k = card.classList.contains('on') ? card.getBoundingClientRect() : null, map = $('.nav').getBoundingClientRect();
  let left = 0, end = W, low = H;
  if (map.width && map.width < W * 0.35) end = map.left - view.left;
  if (k) { if (k.width < W * 0.6) left = k.right - view.left; else low = Math.max(H * 0.4, k.top - view.top); }
  if (end - left < W * 0.25) { left = 0; end = W; }
  const t = Math.tan(V.camera.fov * Math.PI / 360), d = across(dir) + Math.max(0.4, 1.55 * Math.max(across(up) * H / low, across(right) * H / (end - left)) / t), unit = 2 * d * t / H; // metres per pixel at the muscle
  const target = c.clone().addScaledVector(right, -((left + end - W) / 2) * unit).addScaledVector(up, -((H - low) / 2) * unit), pos = target.clone().addScaledVector(dir, d);
  if (S.mus) S.mus.dest = { target, pos };
  V.flyTo(target, pos, 1100);
  document.querySelectorAll<HTMLElement>('[data-cam]').forEach(b => b.setAttribute('aria-pressed', 'false'));
}
function focusParts(ps: Part[], pulse = true) {
  if (!ps.length) return;
  ps.forEach(p => S.hidden.delete(p.gid));
  const a = leftPart(ps); frame(ps.filter(p => p.grp === a.grp && partName(p) === partName(a) && p.s === a.s));
  applyAll(); renderMuscleListState(); if (pulse) pulseParts(ps);
}
function openRow(r: Row, side: SideChoice, from: HTMLElement) { openCard(leftPart(rowParts(r, side)) || r.parts[0], from, { side }); }
function leaveCard() { if (card.classList.contains('on') || S.mus && !S.mus.quiet) leaveMuscle(); }
function isolateRow(r: Row, side: SideChoice) {
  endTrain(); const ps = rowParts(r, side); const same = ps.length === S.solo.size && ps.every(p => S.solo.has(p.gid));
  if (!cardPart || cardPart.row !== r.name) leaveMuscle();
  S.solo.clear(); if (!same) ps.forEach(p => { S.solo.add(p.gid); S.hidden.delete(p.gid); });
  applyAll(); renderMuscleListState();
  if (!same) { focusParts(ps, true); announce(`Isolated ${r.name}, ${sideTxt(side)}; everything else is ghosted`); } else announce('Isolation cleared');
}
function toggleRowHidden(r: Row, side: SideChoice) {
  const ps = rowParts(r, side); const allHidden = ps.every(p => S.hidden.has(p.gid));
  ps.forEach(p => allHidden ? S.hidden.delete(p.gid) : S.hidden.add(p.gid));
  applyAll(); renderMuscleListState(); announce(`${r.name} ${allHidden ? 'shown' : 'hidden'} (${sideTxt(side)})`);
}
function lev(a: string, b: string) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
function findRows(q: string): { hits: Row[]; fuzzy: boolean } {
  q = q.toLowerCase().trim(); if (!q) return { hits: [...ROWS.values()], fuzzy: false };
  const hits = [...ROWS.values()].filter(r => r.name.toLowerCase().includes(q) || nameOf(r.key).toLowerCase().includes(q) || r.parts.some(p => p.n.toLowerCase().includes(q)));
  if (hits.length || q.length < 4) return { hits, fuzzy: false };
  const bag = (w: string) => { const m: Record<string, number> = {}; for (const ch of w) m[ch] = (m[ch] || 0) + 1; return m; };
  const sim = (x: string, y: string) => { const A = bag(x), B = bag(y); let c = 0; for (const k in A) c += Math.min(A[k], B[k] || 0); return 2 * c / (x.length + y.length) - 0.25 * lev(x, y) / Math.max(x.length, y.length) + (x[0] === y[0] ? 0.05 : 0); };
  const sc = [...ROWS.values()].map(r => { const words = r.name.toLowerCase().split(/\s+/).filter(w => w.length > 2); return { r, s: Math.max(sim(q, r.name.toLowerCase().replace(/\s+/g, '')), ...words.map(w => sim(q, w))) }; }).sort((a, b) => b.s - a.s);
  return { hits: sc.filter(x => x.s > 0.45).slice(0, 6).map(x => x.r), fuzzy: true };
}

/* ---- muscles tab ---- */
const ICON = {
  eye: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>',
  solo: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>',
  focus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
};
const mlist = $('#mlist'), mfind = $<HTMLInputElement>('#mfind');
const musTab = $('#tab-mus'); let listDue = true; // the rows are drawn when the tab is first shown
function renderMuscleList() {
  listDue = musTab.hidden && !!ROWS.size; if (listDue) { renderMuscleListState(); return; }
  if (!ROWS.size) { mlist.innerHTML = `<p class="mnote">${V ? 'The muscles are listed once the model has loaded.' : 'The muscle list needs the 3D view, which is not available here.'}</p>`; return; }
  const q = mfind.value; const { hits, fuzzy } = findRows(q); const set = new Set(hits);
  let html = fuzzy ? `<p class="mnote">No exact match for “${q.replace(/[<>&]/g, '')}”. Closest names:</p>` : '';
  REGIONS.forEach(reg => {
    const rs = [...ROWS.values()].filter(r => r.region === reg && set.has(r)).sort((a, b) => a.depth - b.depth || b.size - a.size);
    if (!rs.length) return;
    html += `<h3 class="mreg">${reg}<span>${rs.length}</span></h3><ul class="mrows">` + rs.map(r => {
      const hasSides = r.parts.some(p => p.s !== 'C');
      return `<li class="mrow" data-r="${r.id}"><button type="button" class="mname" title="Open ${r.name}">${r.name}</button><span class="lv l${r.depth}" title="Dissection layer ${r.depth} of 4">L${r.depth}</span>` +
        (hasSides ? `<button type="button" class="mside" aria-label="L+R: ${r.name}, both sides">L+R</button>` : '<span class="mside na" aria-hidden="true">mid</span>') +
        `<button type="button" class="mi eye" aria-pressed="true" aria-label="Show ${r.name}">${ICON.eye}</button><button type="button" class="mi solo" aria-pressed="false" aria-label="Isolate ${r.name}">${ICON.solo}</button><button type="button" class="mi foc" aria-label="Focus camera on ${r.name}">${ICON.focus}</button></li>`;
    }).join('') + '</ul>';
  });
  if (!hits.length) html += '<p class="mnote">No muscle matches. Try another name.</p>';
  if (!q) html += `<h3 class="mreg">Not in this model</h3><ul class="nim">${NOT_IN_MODEL.map(t => `<li>${t}</li>`).join('')}</ul>`;
  mlist.innerHTML = html;
  mlist.querySelectorAll<HTMLElement>('.mrow').forEach(li => {
    const r = ROWS.get(li.dataset.r!)!;
    li.querySelector<HTMLElement>('.mname')!.addEventListener('click', e => openRow(r, r.side, e.currentTarget as HTMLElement));
    const sb = li.querySelector<HTMLElement>('button.mside');
    if (sb) sb.addEventListener('click', () => { r.side = r.side === 'B' ? 'L' : r.side === 'L' ? 'R' : 'B'; renderMuscleListState(); announce(`${r.name}: ${sideTxt(r.side)}`); });
    li.querySelector<HTMLElement>('.eye')!.addEventListener('click', () => toggleRowHidden(r, r.side));
    li.querySelector<HTMLElement>('.solo')!.addEventListener('click', () => isolateRow(r, r.side));
    li.querySelector<HTMLElement>('.foc')!.addEventListener('click', e => openRow(r, r.side, e.currentTarget as HTMLElement));
  });
  renderMuscleListState();
}
function renderMuscleListState() {
  cardState(); const chip = $('#solo-chip'); if (!S.solo.size && focusIn(chip)) toFigure(); chip.hidden = !S.solo.size;
  if (musTab.hidden) return;
  mlist.querySelectorAll<HTMLElement>('.mrow').forEach(li => {
    const r = ROWS.get(li.dataset.r!)!; const ps = rowParts(r, r.side);
    const sb = li.querySelector<HTMLElement>('button.mside'); if (sb) { sb.textContent = r.side === 'B' ? 'L+R' : r.side; sb.setAttribute('aria-label', `${sb.textContent}: ${r.name}, ${sideTxt(r.side)}`); }
    li.querySelector<HTMLElement>('.eye')!.setAttribute('aria-pressed', String(!ps.every(p => S.hidden.has(p.gid))));
    li.querySelector<HTMLElement>('.solo')!.setAttribute('aria-pressed', String(ps.length && ps.every(p => S.solo.has(p.gid))));
    li.classList.toggle('peeled', r.depth <= S.peel);
  });
}
mfind.addEventListener('input', () => { renderMuscleList(); if (!ROWS.size) return; const { hits, fuzzy } = findRows(mfind.value); if (mfind.value.trim()) sayHits(hits, fuzzy, 'listed'); else announce('All muscles listed', 600); });
$('#m-all').addEventListener('click', () => { endTrain(); S.hidden.clear(); S.solo.clear(); applyAll(); renderMuscleListState(); announce('All muscles shown'); });
$('#m-reset').addEventListener('click', () => { leaveMuscle(); endTrain(); S.hidden.clear(); S.solo.clear(); S.autoPeeled = false; mfind.value = ''; renderMuscleList(); setPeel(0, { silent: true }); applyAll(); if (V) camPreset('q'); announce('Dissection reset: all muscles, no isolation'); });
$('#solo-chip').addEventListener('click', () => { S.solo.clear(); applyAll(); renderMuscleListState(); announce('Isolation cleared'); });
document.querySelectorAll<HTMLElement>('[role=tab]').forEach(t => t.addEventListener('click', () => selectTab(t.dataset.tab!)));
const tabTop: Record<string, number> = {}; // the tabs share one scroller: each keeps its own place
function selectTab(id: string) {
  const panel = $('aside.panel'), was = document.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.dataset.tab ?? id, top = panel.scrollTop;
  document.querySelectorAll<HTMLElement>('[role=tab]').forEach(t => { const on = t.dataset.tab === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  document.querySelectorAll<HTMLElement>('[role=tabpanel]').forEach(p => p.hidden = p.id !== 'tab-' + id);
  if (id !== 'move') light(null); // lit from a list of the movement result, which a key can put away under a resting pointer
  if (id === 'mus') { if (listDue) renderMuscleList(); else renderMuscleListState(); }
  if (id === 'session') sessionUI?.tab(); else if (id === 'move') moveUI?.tab();
  if (id !== was) { tabTop[was] = top; panel.scrollTop = tabTop[id] ?? 0; if (id === 'learn' || was === 'learn') learnUI?.tab(id === 'learn'); }
}
$('.tablist').addEventListener('keydown', e => {
  const ts = [...document.querySelectorAll<HTMLElement>('[role=tab]:not([hidden])')], i = ts.findIndex(t => t.getAttribute('aria-selected') === 'true');
  const n = { ArrowRight: ts[(i + 1) % ts.length], ArrowLeft: ts[(i + ts.length - 1) % ts.length], Home: ts[0], End: ts[ts.length - 1] }[e.key]; if (!n) return;
  e.preventDefault(); selectTab(n.dataset.tab!); n.focus(); // Home and End would scroll the page
});

/* ---- card actions ---- */
function renderCardActs(p: Part) {
  const el = card.querySelector<HTMLElement>('.acts')!;
  if (p.grp === 'b') { el.innerHTML = `<button type="button" data-a="focus">${ICON.focus}Focus</button>`; el.querySelector<HTMLElement>('button')!.addEventListener('click', () => { const c = new THREE.Vector3(...p.c).lerp(new THREE.Vector3(...p.cf), S.m); frameBox(new THREE.Box3().setFromCenterAndSize(c, new THREE.Vector3(p.r * 2, p.r * 2, p.r * 2)), null); }); trainUI?.cardGuide(p, el); return; }
  const r = p.rowRef, side = cardSide;
  el.innerHTML = `<button type="button" data-a="hide">${ICON.eye}<span></span></button><button type="button" data-a="solo">${ICON.solo}<span></span></button><button type="button" data-a="focus">${ICON.focus}Focus</button><button type="button" data-a="peel">Peel to here</button><button type="button" data-a="beneath">What’s beneath</button><button type="button" data-a="fade" title="Fade everything that is not this muscle or connected to it">Fade others</button>`;
  el.querySelector<HTMLElement>('[data-a=hide]')!.addEventListener('click', () => toggleRowHidden(r, side));
  el.querySelector<HTMLElement>('[data-a=solo]')!.addEventListener('click', () => isolateRow(r, side));
  el.querySelector<HTMLElement>('[data-a=focus]')!.addEventListener('click', () => { setFade(true); const ps = rowParts(r, side); ps.forEach(q => S.hidden.delete(q.gid)); frame(rowParts(r, sideOf(p)), S.mus?.sel); applyAll(); renderMuscleListState(); pulseParts(ps); announce(`Focused on ${r.name}`); });
  el.querySelector<HTMLElement>('[data-a=fade]')!.addEventListener('click', () => { setFade(!S.mus?.fade); announce(S.mus?.fade ? 'Other parts faded' : 'Other parts shown'); });
  el.querySelector<HTMLElement>('[data-a=peel]')!.addEventListener('click', () => { setFade(false); S.solo.clear(); S.autoPeeled = false; rowParts(r, side).forEach(q => S.hidden.delete(q.gid)); setPeel(p.depth - 1, { silent: true }); applyAll(); pulseParts(rowParts(r, side)); const m = `Peeled to layer ${p.depth}: ${r.name} is now on top`; showPeelCaption(m); announce(m); renderMuscleListState(); });
  el.querySelector<HTMLElement>('[data-a=beneath]')!.addEventListener('click', () => { setFade(false); S.solo.clear(); S.autoPeeled = false; setPeel(p.depth - 1, { silent: true }); whatsBeneath(p); });
  cardState(); trainUI?.cardGuide(p, el);
}
function cardState() { // hiding and isolating also happen outside the card while it is open
  const p = cardPart; if (!p || p.grp === 'b') return; const solo = S.solo.has(p.gid), b = card.querySelector<HTMLElement>('[data-a=solo]'); if (!b) return; // not drawn yet
  card.querySelector<HTMLElement>('[data-a=hide] span')!.textContent = S.hidden.has(p.gid) ? 'Show' : 'Hide';
  b.setAttribute('aria-pressed', String(solo)); b.querySelector<HTMLElement>('span')!.textContent = solo ? 'Un-isolate' : 'Isolate';
  card.querySelector<HTMLElement>('[data-a=fade]')!.setAttribute('aria-pressed', String(!!S.mus?.fade));
}
function whatsBeneath(p: Part) {
  const r = p.rowRef, side = cardSide; const mine = rowParts(r, side);
  mine.forEach(q => S.hidden.add(q.gid)); S.solo.clear();
  const cs = mine.map(q => new THREE.Vector3(...q.c));
  const cand = MUSP.filter(q => q.rowRef !== r && q.depth >= p.depth && !S.hidden.has(q.gid) && q.depth > S.peel && q.d !== 1)
    .map(q => { const c = new THREE.Vector3(...q.c); const d = Math.min(...cs.map(x => x.distanceTo(c))); return { q, d, lim: (p.r + q.r) * 0.75 }; })
    .filter(x => x.d < x.lim).sort((a, b) => (a.q.depth - b.q.depth) || a.d - b.d).slice(0, 7).map(x => x.q);
  applyAll(); renderMuscleListState();
  if (cand.length) pulseParts(cand);
  const names = [...new Set(cand.map(q => q.row.toLowerCase()))].slice(0, 5);
  const m = names.length ? `Beneath ${r.name.toLowerCase()}: ${names.join(', ')}` : `Nothing deeper nearby in the model under ${r.name.toLowerCase()}; bone lies beneath.`;
  showPeelCaption(m); announce(m + `. ${r.name} hidden.`);
}

/* ---- exercise shown on the figure (src/train) ---- */
const TRAIN_MAIN = new THREE.Color('#ff4b38'), TRAIN_ASSIST = new THREE.Color('#f3e3c3');
// a comparison of two exercises (both set): primary = only in A, secondary = only in B, both = in the two
const CMP_COLORS = [TRAIN_MAIN, new THREE.Color('#3fa0ff'), new THREE.Color('#ffd23f')], CMP_WORDS = ['A only', 'B only', 'both A and B'], CMP_LETTERS = ['A', 'B', 'AB'], CMP_CHIPS = ['#ff6a55', '#4db0ff', '#ffd23f'];
function trainRole(k: string) { return !S.train ? 0 : S.train.primary.has(k) ? 1 : S.train.secondary.has(k) ? 2 : S.train.both?.has(k) ? 3 : 0; }
/** The side of a comparison this mesh belongs to: a part that only one exercise names is that one's, though the muscle is in both. */
function partSide(p: Part) { const id = partOf(p), o = S.train?.partsOf; return id && o?.a.includes(id) ? 1 : id && o?.b.includes(id) ? 2 : trainRole(p.k); }
/** A part of a worked muscle that the exercise does not name: shown faintly. */
function resting(p: Part) { return !S.mus && !!S.train && trainRole(p.k) > 0 && rests(S.train.parts, p); }
function roleWord(k: string) { const r = trainRole(k); return r ? (S.train!.both ? CMP_WORDS : trainUI?.roles())?.[r - 1] || '' : ''; }
function setTrain(t: { primary: Set<string>; secondary: Set<string>; parts?: ReadonlySet<string>; both?: Set<string>; partsOf?: { a: readonly string[]; b: readonly string[] }; note?: (p: Part) => string } | null) {
  if (!t) { endTrain(); return; }
  stopPlay(); leaveMuscle(); dismissHint(); S.hot.clear(); const old = S.train;
  // the level to return to: the one before the first exercise, unless it was changed by hand since
  const back = old && old.peel === S.peel ? old.back : { peel: S.peel, auto: S.autoPeeled };
  const parts = t.parts ?? new Set<string>(); S.train = { primary: t.primary, secondary: t.secondary, parts, both: t.both, partsOf: t.partsOf, note: t.note, peel: S.peel, back };
  if (!V || !ALLP.length) { moveUI?.sync(); return; }
  const of = (ks: Set<string>) => [...ks].flatMap(k => MUSP.filter(p => p.k === k)); const main = of(t.primary), all = [...main, ...of(t.secondary), ...of(t.both ?? new Set())]; const lead = (main.length && !t.both ? main : all).filter(p => !rests(parts, p)); // framing and peel level follow the working parts
  S.solo.clear(); all.forEach(p => S.hidden.delete(p.gid)); S.autoPeeled = false; S.train.peel = peelFor(lead);
  setPeel(S.train.peel, { silent: true }); renderMuscleListState();
  const v = viewFor(lead, S.m); if (v) frameBox(new THREE.Box3(new THREE.Vector3(...v.min), new THREE.Vector3(...v.max)), v.az);
  moveUI?.sync();
}
function endTrain() {
  const t = S.train; if (!t) return false; S.train = null; S.hot.clear(); trainUI?.ended(); showRole('');
  const same = S.peel === t.peel; if (same) S.autoPeeled = t.back.auto;
  if (V && ALLP.length) { if (same) setPeel(t.back.peel, { silent: true }); else applyAll(); }
  capEl.classList.remove('on'); moveUI?.sync();
  return true;
}

/* ---- muscles lit while an entry of a list is hovered or focused ---- */
function light(keys: readonly string[] | null, parts?: ReadonlySet<string>) {
  const lit = keys ? MUSP.filter(p => keys.includes(p.k) && !(parts && rests(parts, p)) && !S.hidden.has(p.gid) && (p.d !== 1 || S.layers.fas)) : [];
  const next = new Set(lit.map(p => p.gid));
  if (next.size === S.hot.size && [...next].every(g => S.hot.has(g))) return;
  S.hot = next; unveil(lit); applyAll();
}
/** Finds what lies over the lit parts, one muscle and side at a time, as the muscle card does. */
function unveil(lit: Part[]) {
  VEIL.clear(); const deep = new Map<string, Part[]>();
  lit.forEach(p => { if (p.depth > 1) { const k = p.row + p.s; deep.set(k, [...deep.get(k) ?? [], p]); } });
  deep.forEach(ps => layering(ps, MUSP, BONEP, S.m).over.forEach(o => VEIL.add(o.part.gid)));
}
/** On a narrow page the open body map covers the figure: it makes room while a card or an exercise is shown. */
function fitMap() { nav?.cover(card.classList.contains('on') || !!S.train); }
/** What the muscle has to do with what is on the figure; on a phone the figure shows only letters, so this is where the name meets them. */
function roleNote(p: Part) {
  const t = S.train; if (!t || p.grp !== 'm') return '';
  if (t.note) return t.note(p);
  const name = trainUI?.lit()?.name; if (!name) return '';
  const r = roleWord(p.k); return r ? `${name}: ${r}${rests(t.parts, p) ? '. Another part is named; this one still helps' : ''}` : `${name}: not one of its listed muscles`;
}
function showRole(text: string) { const el = card.querySelector<HTMLElement>('.role')!; el.textContent = text; el.hidden = !text; }

/* ---- first visit ---- */
const HINT = 'bodymap.hint', welcome = $('#welcome');
function showHint() { let seen = false; try { seen = !!localStorage.getItem(HINT); } catch { /* no storage here: shown once per visit */ } welcome.hidden = seen; }
function dismissHint() { if (welcome.hidden) return; welcome.hidden = true; try { localStorage.setItem(HINT, '1'); } catch { /* gone for this visit */ } }
welcome.querySelector<HTMLElement>('button')!.addEventListener('click', () => { dismissHint(); toFigure(); });

/* ---- the lines of a movement over its exercise (src/movement) ---- */
/** A muscle card in front would hide them: it goes, and the camera with it back to the exercise. */
function uncover() { if (focusIn(card)) toFigure(); card.classList.remove('on'); cardPart = null; cardHistory.length = 0; exitExplore(true); }
function showChain(c: Chain) {
  if (!S.train) return;
  uncover(); S.train.chain = c; capEl.classList.remove('on'); applyAll(); moveUI?.sync();
}
function walkChain(i: number) {
  const c = S.train?.chain; if (!c || !ready()) return;
  const line = LBY[c.focus], n = lineObjs[c.focus].nodes[i]; if (!n) return;
  leaveMuscle(); c.step = i; lblDirty = true; lastInteract = performance.now(); flyToNode(n); pulseNode(n);
  const mark = c.marks[i] === 'passes' ? 'passes through' : trainUI?.roles()[c.marks[i] === 'main' ? 0 : 1] ?? '';
  showCaption(line, i, false, mark); announce(`Station ${i + 1} of ${line.st.length}: ${line.st[i][0]}, ${mark}`); moveUI?.sync();
}

/* ---- muscle name labels (from an ID render: largest visible areas first) ---- */
const mlab = $('#mlabels-layer'); const MLMAX = 20; let mlTimer = 0;
const labRT = new THREE.WebGLRenderTarget(1, 1); let labBuf: Uint8Array | null = null; const labSum = new Float64Array((STW + 1) * 3);
function queueMuscleLabels(ms = 220) { clearTimeout(mlTimer); if (!S.labels) { if (mlab.firstChild) mlab.innerHTML = ''; return; } mlab.classList.add('moving'); mlTimer = setTimeout(computeMuscleLabels, ms); }
if (V) V.controls.addEventListener('change', () => { if (S.labels) { mlab.classList.add('moving'); queueMuscleLabels(260); } });
function computeMuscleLabels() {
  if (!S.labels || !ALLP.length) return;
  if (V.paused) { queueMuscleLabels(); return; }
  const { W, H, rects } = covers(); const sc = 4;
  const w = Math.max(1, Math.round(W / sc)), h = Math.max(1, Math.round(H / sc));
  if (labRT.width !== w || labRT.height !== h) { labRT.setSize(w, h); labBuf = new Uint8Array(w * h * 4); }
  const rd = V.renderer; rd.setRenderTarget(labRT); rd.setClearColor(0, 0); rd.clear(); rd.render(labelScene, V.camera); rd.readRenderTargetPixels(labRT, 0, 0, w, h, labBuf!); rd.setRenderTarget(null); rd.setClearColor(0, 0);
  const acc = new Map<string, { n: number; sx: number; sy: number; name: string }>();
  labSum.fill(0); // per part: pixels, sum of x, sum of y
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const id = (labBuf![i] | labBuf![i + 1] << 8) * 3; if (id && id < labSum.length) { labSum[id]++; labSum[id + 1] += x; labSum[id + 2] += h - 1 - y; } }
  for (const p of MUSP) {
    const i = (p.gid + 1) * 3; if (!labSum[i] || p.d === 1) continue;
    const key = p.row + '|' + p.s; let a = acc.get(key); if (!a) { a = { n: 0, sx: 0, sy: 0, name: p.row }; acc.set(key, a); }
    a.n += labSum[i]; a.sx += labSum[i + 1]; a.sy += labSum[i + 2];
  }
  const items = [...acc.values()].filter(a => a.n > 6).sort((a, b) => b.n - a.n);
  const placed = [...rects], r = canvas.getBoundingClientRect(); labelsEl.querySelectorAll<HTMLElement>('.lb:not(.hide)').forEach(e => { const b = e.getBoundingClientRect(); if (b.width) placed.push([b.left - r.left, b.top - r.top, b.right - r.left, b.bottom - r.top]); });
  const seen = new Set<string>(); const out: { x: number; y: number; ax: number; ay: number; name: string; lead: boolean }[] = [];
  for (const a of items) {
    if (out.length >= MLMAX) break;
    const x = a.sx / a.n * sc, y = a.sy / a.n * sc; const tw = a.name.length * 6.4 + 14, th = 18;
    if (seen.has(a.name) && out.some(o => o.name === a.name && Math.abs(o.ax - x) < 120)) continue;
    let ok: { cx: number; cy: number; rect: Rect } | null = null;
    for (const [dx, dy] of [[0, 0], [0, -22], [0, 22], [tw / 2 + 14, 0], [-tw / 2 - 14, 0], [0, -44], [0, 44], [tw / 2 + 14, -22], [-tw / 2 - 14, 22]]) {
      const cx = x + dx, cy = y + dy; const rect: Rect = [cx - tw / 2 - 2, cy - th / 2 - 2, cx + tw / 2 + 2, cy + th / 2 + 2];
      if (rect[0] < 2 || rect[2] > W - 2 || rect[1] < 2 || rect[3] > H - 2) continue;
      if (placed.some(q => !(rect[2] < q[0] || rect[0] > q[2] || rect[3] < q[1] || rect[1] > q[3]))) continue;
      ok = { cx, cy, rect }; break;
    }
    if (!ok) continue;
    placed.push(ok.rect); seen.add(a.name); out.push({ x: ok.cx, y: ok.cy, ax: x, ay: y, name: a.name, lead: ok.cx !== x || ok.cy !== y });
  }
  mlab.innerHTML = `<svg style="position:absolute;inset:0;width:100%;height:100%;overflow:visible">${out.filter(o => o.lead).map(o => `<line x1="${o.ax.toFixed(0)}" y1="${o.ay.toFixed(0)}" x2="${o.x.toFixed(0)}" y2="${o.y.toFixed(0)}" stroke="#efe6d6" stroke-opacity=".35"/><circle cx="${o.ax.toFixed(0)}" cy="${o.ay.toFixed(0)}" r="1.8" fill="#efe6d6" fill-opacity=".6"/>`).join('')}</svg>` +
    out.map(o => `<span class="ml" style="transform:translate(${(o.x).toFixed(0)}px,${(o.y).toFixed(0)}px) translate(-50%,-50%)">${o.name}</span>`).join('');
  mlab.classList.remove('moving');
}

/* ---------------- lost GL context ---------------- */
if (V) {
  V.onLost = () => { if (window.FAIL) return; $('#ld-s').textContent = '3D view paused'; const er = $('#ld-err'); er.hidden = false; er.textContent = 'The graphics device was reset, which can happen after sleep or a driver update. The figure comes back by itself; if it does not, reload the page.'; $('#loading').classList.remove('done'); };
  V.onRestored = async () => {
    if (window.FAIL) return; $('#ld-err').hidden = true;
    if (!ALLP.length) return; // still loading: boot() finishes the job
    V.paused = true; try { await compileShaders(); await V.upload(); } finally { V.paused = false; }
    if (V.lost) return; $('#loading').classList.add('done'); V.request(); queueMuscleLabels();
  };
}

/* ---------------- go ---------------- */
const api: AppApi = {
  V, canvas, parts: () => ALLP, rows: () => ROWS, nameOf, pick: (x, y) => ALLP.length ? partByGid.get(V.pick(x, y)) : undefined, morph: () => S.m, peel: () => S.peel, primaryLine: () => S.primary,
  focusParts: ps => focusParts(ps), openCard: (p, from) => openCard(p, from), selectLine: selectOnly, camPreset: k => camPreset(k), setTrain, stopPlay, announce, showChain, chain: () => S.train?.chain ?? null, walkChain, light, comparing: () => !!S.train?.both,
  keepFigure, tourStation: (id, i) => { if (S.primary !== id || S.sel.length !== 1) { if (views) views.mute(() => selectOnly(id)); else selectOnly(id); } focusStation(i); },
};
const nav = V ? createNav(api) : null;
views = api.views = createViews({
  api, lines: LINES, closeCard, selectTab, openCard: (p, side) => openCard(p, null, { side, back: true }),
  session: () => sessionUI?.open(), movement: ex => moveUI?.open(ex), compare: (a, b) => moveUI?.compare(a, b), exercise: ex => trainUI?.open(ex), learn: (id, i) => learnUI?.open(id, i),
});
renderList(); renderDetail();
if (V) boot(); // first, so that the downloads run during what follows
setTimeout(() => {
  trainUI = initTrain(api, { lines: LBY, selectTab, closeCard, connect: ex => moveUI?.open(ex) });
  sessionUI = initSession(api, { lines: LINES, train: trainUI, selectTab });
  moveUI = initMovement(api, { lines: LINES, lines3d: L3D as unknown as Record<string, Line3D>, train: trainUI, selectTab, sessionButton: sessionUI.button });
  learnUI = initLearn(api, { lines: LINES, train: trainUI, muscleText: k => (MUS[k] || ['', ''])[1] });
  renderDetail();
  views?.start();
});
