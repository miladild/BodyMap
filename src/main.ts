import * as THREE from 'three';
import { loadBody, type Body, type PackName } from './mesh';
import { bodyGeometry } from './body';
import { createContact } from './render/contact';
import { createViewer, reduceMotion, setSmoothMotion } from './viewer';
import { bodyMaterial, facingMaterial, makeShared, idMaterial, ghostDepthMaterial, lineMaterial, lineScale, TUBE } from './materials';
import { createHover } from './render/hover';
import { moreOf, type Keep } from './render/pacing';
import { PartMesh, partPack, trackParts, type PartPack } from './render/part-mesh';
import { PASS, type Pass } from './render/ranges';
import CONTENT from './content.json';
import L3D from './lines3d.json';
import { depthOf, REGION, rowName } from './dissect-data';
import { createPartState } from './render/part-state';
import { createMuscleLabels } from './render/muscle-labels';
import { createSight } from './render/sight';
import { partDots, stationDots, vertexDot, type Dot } from './render/line-map';
import { createMuscleList } from './muscle/list';
import { findRows as searchRows, leftPart, rowParts, sideTxt } from './muscle/rows';
import { createNav } from './nav';
import { nearestPreset } from './nav/pivot';
import { createViews, type Views } from './history';
import { HOME, NETWORK } from './history/model';
import { initTrain, type TrainUI } from './train';
import { initMovement, type MoveUI } from './movement/panel';
import { initSearch, type SearchHooks, type SearchUI } from './search';
import { initSession, type SessionUI } from './session/panel';
import { initLearn, type LearnUI } from './learn';
import NERVES_UPPER from './nerve/nerves-upper.json';
import NERVES_LOWER from './nerve/nerves-lower.json';
import COURSES_UPPER from './nerve/courses-upper.json';
import COURSES_LOWER from './nerve/courses-lower.json';
import { isCord, nerveOf, pathToCord, rootsText, supplyOf, useNerves, type NerveFile } from './nerve/model';
import { createNerveLayer, type CourseFile, type NerveLayer } from './nerve/render';
import { ALL_NERVES, initNerves, type NerveUI, type NerveView } from './nerve/panel';
import { labelParts, labelVertex, peelFor, viewFor } from './train/view';
import { partOf, rests, withParts } from './info/parts';
import { attachments } from './muscle/anatomy';
import { bestView, layering, neighbours, type Near } from './muscle/geometry';
import { TOUCHING, type CardData } from './muscle/panel';
import { initAbout } from './ui/about';
import { createCaption } from './ui/caption';
import { createFacts, partName, rowPart, sideOf, sideWord, type FigureHooks } from './ui/facts';
import { initHelp } from './ui/help';
import { createCovers, freeArea, initLayout, isNarrow, isTight, onBack, setCovered, showFacts, toHeading } from './ui/layout';
import { createLinesPlace, EVIDENCE } from './ui/lines';
import { createNames, type Hit, type NameSet, type NameSpec } from './ui/names';
import { createPlaces, scroller } from './ui/places';
import { createRail } from './ui/rail';
import { createSheet, type Sheet } from './ui/sheet';
import { createViewControls } from './ui/view-controls';
import { createWelcome } from './ui/welcome';
import { h } from './dom';
import type { AppApi, Chain } from './app-api';
import type { AnchorRef, Content, Line, Line3D, LineId, Part, Row, Side, SideChoice, Viewer } from './types';
import type { AppState, CamName, DepthKey, Explore, Layer, PeelOptions, Pose } from './state';
import type { Where } from './history/model';

// This file holds the state (S) and what the figure does with it. The page around the figure is made in src/ui: each part of it gets hooks
// to what stands here and returns the few things that are called from here.
type NodeMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
interface LineNode { si: number; ref: AnchorRef; pm: THREE.Vector3; pf: THREE.Vector3; nm: THREE.Vector3; nf: THREE.Vector3; u: number; mesh: NodeMesh; halo: NodeMesh; pulseT?: number }
interface Tube { len: number; curveM: THREE.CatmullRomCurve3; curveF: THREE.CatmullRomCurve3; primary: boolean; mats: THREE.ShaderMaterial[] }
interface LineObj { tubes: Tube[]; nodes: LineNode[]; group: THREE.Group; primaryTube: Tube; dots: Dot[]; along: Dot[]; map: ReturnType<typeof stationDots> } // dots: the stations of every copy, along: the places between them; map: the stations as drawn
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
const about = initAbout(), help = initHelp(); // first: while one of them is open it keeps the keys
const DEEP_LINES: Partial<Record<LineId, number>> = { DFL: 1 };
/** The layers when the app opens. Nothing of what is switched is kept for the next visit. */
const AS_AT_START: Record<Layer, boolean> = { lines: true, nerve: false, fas: true, bone: true, mus: true };
const S: AppState = { peel: 0, ghostRemoved: true, labels: false, hidden: new Set(), solo: new Set(), autoPeeled: false, sex: 'm', m: 0, depth: 's', sel: LINES.map(l => l.id), primary: null, step: -1, playing: false, layers: { ...AS_AT_START }, hover: -1, found: new Set(), hot: new Set(), spin: false, train: null, nerve: null, mus: null };
useNerves(NERVES_UPPER as unknown as NerveFile, NERVES_LOWER as unknown as NerveFile);
window.__S = S;
let trainUI: TrainUI | null = null, moveUI: MoveUI | null = null, learnUI: LearnUI | null = null, sessionUI: SessionUI | null = null, nerveUI: NerveUI | null = null, searchUI: SearchUI | null = null;
let sheet: Sheet | null = null; // on a phone it holds the menu, the places and the facts (src/ui/sheet.ts)
let views: Views | null = null; // Back and Forward, favourites, the URL (src/history)
/** The connection map: lines without one in the foreground, drawn over the figure as it is. It opens like that, with all of them. */
const mapOn = () => S.sel.length > 0 && !S.primary;
/** The selected lines are what the figure shows now: no muscle, exercise or nerve in front. */
const linesOn = () => S.sel.length > 0 && !S.mus && !S.train && !nerveAlone() && !(mapOn() && S.solo.size);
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
  d.innerHTML = '<div><h2>3D view unavailable</h2><p>This atlas needs WebGL 2, which this browser or device does not provide (or it is switched off). In a browser, use a current version of Chrome, Edge, Firefox or Safari with hardware acceleration switched on. In the app, install the updates of your device: on a computer the graphics driver, on a phone or tablet the system and its web view. The descriptions of lines, nerves and movements still work.</p></div>';
  $('#stage').appendChild(d); $('#loading').classList.add('done'); S.sel = []; // no line is drawn
}

const ready = () => { if (ALLP.length) return true; announce(V ? 'The figure is still loading' : 'The 3D view is not available'); return false; }; // for actions that need the model
const STW = 1024; const sd = new Uint8Array(STW * 2 * 4), td = new Uint8Array(STW * 2 * 4);
const stateTex = new THREE.DataTexture(sd, STW, 2); const tintTex = new THREE.DataTexture(td, STW, 2);
const shared = makeShared(stateTex, tintTex);
const labelScene = new THREE.Scene(); trackParts(labelScene);
const contact = V && fineMesh() ? createContact(V.renderer, shared) : null; // shade in narrow places, left out while the GPU does not keep up
if (contact) V.onBefore = () => contact.draw(V.camera, V.rig.children[0] as THREE.DirectionalLight, !V.slow);
let MUSP: Part[] = [], BONEP: Part[] = [], meshes: THREE.Mesh[] = []; const ALLP: Part[] = [];
const lineObjs = {} as Record<LineId, LineObj>;   // id -> {tubes:[{mesh,dim,len}], nodes:[...], bbox}

const partByGid = new Map<number, Part>();

/* ---------------- loading ---------------- */
const prog: Record<PackName, number> = { muscles: 0, bones: 0 }; const W8: Record<PackName, number> = { muscles: 7.9, bones: 2.7 };
function setProg(stage?: string) {
  const tot = (Object.keys(W8) as PackName[]).reduce((s, k) => s + W8[k] * prog[k], 0) / Object.values(W8).reduce((a, b) => a + b, 0);
  $('#ld-bar').style.width = (tot * 90).toFixed(1) + '%'; $('#ld-p').setAttribute('aria-valuenow', String(Math.round(tot * 90)));
  $('#ld-s').textContent = (stage || 'Loading anatomical meshes') + ' · ' + Math.round(tot * 90) + '%';
}
/** Extra vertices for round outlines close up, and the shade in narrow places: not on phones and small computers. */
function fineMesh() { return !matchMedia('(pointer: coarse)').matches && (navigator.hardwareConcurrency || 8) > 3; }
const pause = (ms = 0) => new Promise(r => setTimeout(r, ms));
async function boot() {
  const t0 = performance.now(); if (V) V.paused = true; // no frames behind the loading screen: the first one would compile the floor's shader and hold everything up
  try {
    const url = (k: PackName) => $('#stage').dataset[k] ?? k + '.json';
    const loading = loadBody({ muscles: url('muscles'), bones: url('bones') }, (k, f) => { prog[k] = f; if (!window.FAIL) setProg(); }, fineMesh());
    loading.catch(() => {}); // reported below
    await pause(); V.prepare(); // holds up the page, so the downloads start first
    const body = await loading;
    $('#ld-s').textContent = 'Building the figure · 92%'; $('#ld-bar').style.width = '92%';
    await pause(30);
    try { await build(body); await compileShaders(); await V.upload(); } finally { V.paused = false; }
    V.request();
    window.__loadMs = Math.round(performance.now() - t0);
    $('#ld-bar').style.width = '100%';
    if (!V.lost) requestAnimationFrame(() => { $('#loading').classList.add('done'); }); // lost: onRestored does it
    window.READY = true; announce('The 3D figure is ready');
  } catch (e) {
    console.error(e); window.FAIL = true;
    noFigure('The figure could not be loaded', h('p', '', 'Check the connection and try again. The texts work without it.'), reloads('Try again'), h('p', 's', h('small', '', String(e && (e as Error).message || e))));
    if (!S.primary) { S.sel = []; afterSel(); }
  }
}
/** What the page says in the place of the figure, instead of how far the loading is. */
function noFigure(title: string, ...body: HTMLElement[]) { $('#loading .t').textContent = title; $('#ld-s').hidden = $('#ld-p').hidden = true; const er = $('#ld-err'); er.replaceChildren(...body); er.hidden = false; }
function reloads(text: string) { const b = h('button', 'frame', text); b.type = 'button'; b.addEventListener('click', () => location.reload()); return b; }

// Compile all shaders in the background while the loading overlay stays up. three's compile() also visits hidden objects (ghosts, lines).
async function compileShaders() {
  try { await Promise.race([V.compile(labelScene, ...(contact?.scenes ?? [])), new Promise(r => setTimeout(r, 15000))]); }
  catch (e) { console.warn('Shaders could not be prepared, compiling them on first use:', e); }
}

async function build(body: Body) { // ALLP is filled at the end: until then the rest of the app takes the model as not loaded
  let since = performance.now(); const breathe = async () => { if (performance.now() - since > 12) { await pause(); since = performance.now(); } };
  MUSP = body.muscles.parts as Part[]; BONEP = body.bones.parts as Part[];
  MUSP.forEach(p => { p.grp = 'm'; partByGid.set(p.gid, p); });
  BONEP.forEach(p => { p.grp = 'b'; partByGid.set(p.gid, p); });
  // static per-part tint alpha = kind (tendon/fascia)
  const all = [...MUSP, ...BONEP]; all.forEach(p => { td[p.gid * 4 + 3] = p.d === 1 ? 128 : 0; });
  const muscles = body.drawn.muscles.map(d => partPack(bodyGeometry(d), d.parts, sd, STW)), packs = [...muscles, ...body.drawn.bones.map(d => partPack(bodyGeometry(d), d.parts, sd, STW))];
  const mk = (scene: THREE.Scene, pass: Pass, order: number, mat: (kind: 'muscle' | 'bone') => THREE.Material, ps: PartPack[] = packs) => ps.forEach(pk => { const m = new PartMesh(pk, mat(muscles.includes(pk) ? 'muscle' : 'bone'), pass); m.renderOrder = order; scene.add(m); });
  mk(V.scene, PASS.solid, 0, k => bodyMaterial(k, 0, shared));
  mk(V.scene, PASS.ghostDepth, 1, k => ghostDepthMaterial(shared, k === 'muscle' ? 1.0 : 0.5)); mk(V.scene, PASS.ghost, 3, k => bodyMaterial(k, 1, shared));
  const idm = idMaterial(shared), ids = idMaterial(shared, true);
  mk(V.pickScene, PASS.pick, 0, () => idm); mk(labelScene, PASS.label, 0, () => ids);
  if (contact) { const face = facingMaterial(shared); mk(contact.parts, PASS.solid, 0, () => face); }
  initDissect(body.lift);
  for (const line of LINES) { await breathe(); buildLine(line); }
  const places = LINES.map(l => [...lineObjs[l.id].dots, ...lineObjs[l.id].along]); // where two lines run together a name could mean either
  places.forEach((own, i) => own.forEach(d => { d.shared = places.some((other, j) => j !== i && other.some(o => o.pm.distanceToSquared(d.pm) < 0.0012)); }));
  await breathe();
  nerveLayer = createNerveLayer({ courses: [COURSES_UPPER, COURSES_LOWER] as unknown as CourseFile[], parentOf: id => nerveOf(id)?.from, shared, state: sd, width: STW, shape: all, touch: matchMedia('(pointer: coarse)').matches, request: () => V.request() });
  V.scene.add(nerveLayer.object); V.pickScene.add(nerveLayer.pickObject); contact?.parts.add(nerveLayer.contactObject); drawNerves();
  ALLP.push(...all);
  V.frameHooks.push(tick);
  V.onAfter = figNames.update; covers.watch();
  // stats
  let tris = 0; [MUSP, BONEP].forEach(ps => ps.forEach(p => tris += p.nf));
  window.__stats = { tris, parts: ALLP.length };
  applyAll(true);
  camPreset('q', true);
  linesUI.list(); linesUI.page();
  if (S.train) { const n = S.nerve; setTrain(S.train); if (n?.over) showNerves(n); } // picked while the model was loading; nerves drawn over it stay
  else if (S.nerve) showNerves(S.nerve);
  else linesUI.refind();
  moveUI?.loaded(); nerveUI?.loaded(); sessionUI?.loaded();
  views?.loaded(); searchUI?.loaded();
  if (!S.train && !S.nerve && !facts.isOpen()) welcome.show();
}

/* ---------------- fascial lines: tubes + nodes ---------------- */
const NODE_GEO = {
  circle: new THREE.SphereGeometry(1, 20, 14), square: new THREE.BoxGeometry(1.5, 1.5, 1.5), diamond: new THREE.OctahedronGeometry(1.35), hex: new THREE.CylinderGeometry(1.15, 1.15, 1.1, 6),
};
const PACKS = () => [[], MUSP, BONEP]; // numbered as in lines3d.json, where 0 was the skin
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
  return { g: new THREE.TubeGeometry(c, segs, TUBE, 8, false), len: c.getLength(), curve: c };
}
const RADIUS = 0.0046, ARM_RADIUS = 0.0035; // metres. The four arm lines are finer: they run close to each other
/** The size of a pixel, right before a line is drawn: it must neither get thinner than the eye can follow nor lose its dashes. */
function scaleLine(this: THREE.Object3D, r: THREE.WebGLRenderer, _s: THREE.Scene, camera: THREE.Camera) {
  const h = r.getDrawingBufferSize(bufferSize).y || 1; lineScale(((this as THREE.Mesh).material as THREE.ShaderMaterial).uniforms, 2 * r.getPixelRatio() / (camera.projectionMatrix.elements[5] * h), V.camera.position.distanceTo(V.controls.target));
}
const bufferSize = new THREE.Vector2();
function buildLine(line: Line) {
  const spec = L3D[line.id] as unknown as Line3D; const obj = { tubes: [], nodes: [], group: new THREE.Group(), dots: [], along: [] } as unknown as LineObj, nth = LINES.indexOf(line) * 0.02, radius = line.id.endsWith('AL') ? ARM_RADIUS : RADIUS;
  spec.copies.forEach(cp => {
    const pm = smoothPts(cp.pts.map(r => anchorPos(r, false))), pf = smoothPts(cp.pts.map(r => anchorPos(r, true)));
    const segs = Math.max(64, cp.pts.length * 6);
    const a = tubeGeo(pm, segs), b = tubeGeo(pf, segs);
    a.g.morphAttributes.position = [b.g.attributes.position]; a.g.morphAttributes.normal = [b.g.attributes.normal];
    const tube: Tube = { len: a.len, curveM: a.curve, curveF: b.curve, primary: cp.primary, mats: [] };
    [1, 0, 2].forEach(pass => {
      const mat = lineMaterial(line.color, line.dash, pass, radius); mat.uniforms.uLen.value = a.len;
      const m = new THREE.Mesh(a.g, mat); m.morphTargetInfluences = [0]; m.renderOrder = pass === 1 ? 4.9 : 5 + nth + (pass ? 0 : 0.01); m.frustumCulled = false; // one line after the other, each with its edge: where two cross, one passes over the other
      m.onBeforeRender = scaleLine as typeof m.onBeforeRender;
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
  const place = (ref: AnchorRef, end?: boolean): Dot => ({ pm: anchorPos(ref, false), pf: anchorPos(ref, true), nm: anchorNormal(ref, false), nf: anchorNormal(ref, true), gid: PACKS()[ref[0]][ref[1]].gid, end });
  obj.dots.push(...obj.nodes.map(n => place(n.ref))); // the other copy is the mirror image: its stations are where it passes the same places
  spec.copies.filter(cp => !cp.primary).forEach(cp => {
    const pts = cp.pts.map(ref => anchorPos(ref, false)), at = new THREE.Vector3();
    obj.nodes.forEach(n => { at.copy(n.pm); at.x = -at.x; const ref = cp.pts[pts.reduce((best, p, i) => p.distanceToSquared(at) < pts[best].distanceToSquared(at) ? i : best, 0)]; obj.dots.push(place(ref)); });
  });
  obj.along.push(...spec.copies.flatMap(cp => cp.pts.map(ref => place(ref, true))));
  obj.map = stationDots(obj.dots, line.color, line.node, shared); obj.group.add(obj.map);
  obj.group.visible = false; V.scene.add(obj.group);
  lineObjs[line.id] = obj;
}
function nodePos(n: Dot, out: THREE.Vector3) { return out.copy(n.pm).lerp(n.pf, S.m); }
function nodeNormal(n: Dot, out: THREE.Vector3) { return out.copy(n.nm).lerp(n.nf, S.m).normalize(); }
function lineBox(id: LineId) {
  const box = new THREE.Box3(); const o = lineObjs[id];
  o.tubes.forEach(t => { for (let k = 0; k <= 60; k++) { const p = t.curveM.getPointAt(k / 60).lerp(t.curveF.getPointAt(k / 60), S.m); box.expandByPoint(p); } });
  return box;
}

/* ---------------- state texture (render/part-state.ts) ---------------- */
const partState = createPartState({
  S, width: STW, state: sd, tint: td, stateTex, tintTex, part: g => partByGid.get(g)!, trainRole, resting, behind: p => behindParts.has(p.gid),
  settled: () => queueMuscleLabels(), request: () => V.request(),
});
const HL = partState.colors; // highlighted parts and their colours
const pulseParts = partState.pulse, behindParts = new Set<number>(); // of the lines that are compared with the one in front
function applyAll(instant?: boolean) {
  showMapState();
  if (!ALLP.length) return; // build() calls it when the model is there
  lightNerves();
  HL.clear(); behindParts.clear();
  const x = S.mus; shared.uFocus.value = x ? 1 : 0; shared.uGhostA.value = x?.fade ? 0.3 : 1;
  if (x) { x.lit.forEach(g => HL.set(g, MUS_LIT)); x.sel.forEach(g => HL.set(g, MUS_SEL)); x.preview.forEach(g => HL.set(g, MUS_PREVIEW)); }
  else if (S.train) MUSP.forEach(p => { const role = trainRole(p.k); if (role) HL.set(p.gid, S.train!.both ? CMP_COLORS[partSide(p) - 1] : role === 1 ? TRAIN_MAIN : TRAIN_ASSIST); });
  else if (nerveAlone()) MUSP.forEach(p => { if (S.nerve!.muscles.includes(p.row)) HL.set(p.gid, NERVE_MUSCLE); });
  else if (S.primary) [S.primary, ...S.sel.filter(x => x !== S.primary)].forEach(id => { const c = new THREE.Color(LBY[id].color); L3D[id].hl.forEach(pi => { if (HL.has(pi)) return; HL.set(pi, c); if (id !== S.primary && !mapOn()) behindParts.add(pi); }); });
  const net = netOn() && !x && !S.train && !S.primary && !S.solo.size, under = mapOn() && linesOn(); stepBack(under ? 0.62 : 0, net ? 1 : under ? 0.5 : 0, instant); // what is drawn over the body stands out from it
  if (net) { shared.uFocus.value = 1; MUSP.forEach(p => { if (p.d !== 1 && p.depth > S.peel) HL.set(p.gid, FLESH); }); } // the whole map: muscles as a red veil, fascia pearl, bones solid
  S.hot.forEach(g => HL.set(g, MUS_PREVIEW));
  partState.apply(ALLP, instant);
  styleLines();
  figNames.refresh(); queueMuscleLabels();
  lastInteract = performance.now(); V.request();
}
/** The body itself gets darker and duller, muscles and bones, or comes forward again: it glides there, so that a layer that is switched does not make the picture jump. */
const calm = { from: new THREE.Vector2(), to: new THREE.Vector2(), k: 1 }, CALM = 0.22; // seconds
function stepBack(muscles: number, bones: number, instant?: boolean) {
  const now = shared.uCalm.value; if (calm.to.x === muscles && calm.to.y === bones && !instant) return;
  calm.from.copy(now); calm.to.set(muscles, bones); calm.k = 0; if (instant || reduceMotion) { calm.k = 1; now.copy(calm.to); }
}
let pointedLine: LineId | null = null; // on the map: the line whose name is pointed at
/** The line in front in full, the others fainter. On the map all are alike, until the name of one is pointed at. */
function styleLines() {
  const chain = chainOn(), shown = linesOn(), map = mapOn() && !chain;
  LINES.forEach(l => {
    const o = lineObjs[l.id]; const on = chain ? chain.draw.includes(l.id) : shown && S.sel.includes(l.id); o.group.visible = on; o.map.visible = !chain;
    const pri = l.id === (chain ? chain.focus : S.primary), lit = map && l.id === pointedLine, full = map ? !pointedLine || lit : pri, I = map && S.labels && !lit ? 0.4 : full ? 1 : map ? 0.16 : 0.72; // names written over the muscles come before the map
    o.tubes.forEach(t => t.mats.forEach(m => { m.uniforms.uI.value = I; m.uniforms.uUnder.value = pri || lit ? 0.42 : map ? 0.1 : 0.25; }));
    const dots = o.map.material; dots.uniforms.uI.value = I; dots.uniforms.uLeast.value = pri || lit ? 9 : 6.5; dots.depthTest = !pri;
    o.nodes.forEach(n => {
      n.mesh.visible = pri && (!!chain || n.si === S.step); n.halo.visible = pri; // the other stations are in the marks of the line
      const mark = chain && pri ? chain.marks[n.si] : null; // worked stations in the colour of their role, the others faint
      n.mesh.material.color.set(mark === 'main' ? TRAIN_MAIN : mark === 'assist' ? TRAIN_ASSIST : l.color); if (!mark || mark === 'passes') n.mesh.material.color.multiplyScalar(mark ? 0.7 : 1.6);
      n.mesh.material.opacity = mark === 'passes' ? 0.55 : 1;
    });
  });
}
/** The name of a line is pointed at, in the list or on the figure. */
function pointAt(id: LineId | null) { if (id === pointedLine) return; pointedLine = id; if (V && ALLP.length) { styleLines(); V.request(); } }
/* ---------------- what is named on the figure (src/ui/names.ts draws it) ---------------- */
function shortName(n: string) { const s = n.replace(/ \(.*?\)/, ''); return s.startsWith('Wrist & ') ? s : s.split(/ & | \/ |, /)[0]; } // "Wrist" alone would name the joint
const IN_FULL: Record<string, string> = { TFL: MUS.tfl[0], SCM: MUS.scm[0], FDL: MUS.fdl[0], FHL: MUS.fhl[0] }; // what the stations call by letters only
function fullName(n: string) { return n.replace(/ \(.*?\)/, '').replace(/\b[A-Z]{3}\b/g, (w, at: number) => { const s = IN_FULL[w]; return !s ? w : at ? s[0].toLowerCase() + s.slice(1) : s; }).replace(/ \//g, '\u00a0/'); } // no line begins with the stroke
const covers = createCovers(canvas, () => { figNames.stale(true); V.request(); queueMuscleLabels(); });
const sight = createSight(V, labelScene);
let nameDown: Hit | null = null; // the name the pointer went down on
const figNames = createNames({ V, canvas, parts: () => ALLP, set: nameSet, step: () => chainOn()?.step ?? S.step, morph: () => S.m, covers: covers.get, over: hit => pointAt(hit && 'line' in hit ? hit.line : null), look: sight.look, open: (d, x, y) => d.gid === undefined || sight.sees(d.gid, x, y), pressed: hit => { nameDown = hit; } });
function nameSet(): NameSet {
  const chain = chainOn(), id = chain ? chain.focus : S.primary;
  if (!chain && mapOn() && linesOn()) return { key: 'map ' + S.sel.join(), place: 'map', names: S.sel.map(l => ({ mark: l, text: LBY[l].name.replace(/ Line$/, ''), color: LBY[l].color, dots: [...lineObjs[l].dots, ...lineObjs[l].along], hit: { line: l } })) }; // the name of every line that can be seen from here, at one of its stations
  if (S.mus) return beside(exploredNames(S.mus)); if (nerveAlone()) return beside(suppliedNames(S.nerve!));
  if (S.train && !chain) return workedNames();
  if (!id || !chain && !S.sel.includes(id)) return { key: '', place: 'column', names: [] };
  const line = LBY[id];
  return { key: chain ? 'chain ' + id + chain.marks.join() : id, place: 'column', names: lineObjs[id].nodes.map(n => {
    const mark = chain?.marks[n.si], text = line.st[n.si][0], said = chain ? text.replace(/ \(.*?\)/, '') : shortName(text); // of a movement in full: the second muscle may be the one that works
    return { mark: String(n.si + 1), text: fullName(said), full: [fullName(text), fullName(shortName(text))], color: mark === 'main' ? 'var(--main)' : mark === 'assist' ? 'var(--assist)' : line.color, dots: [n], faint: mark === 'passes', hit: { station: n.si } };
  }) };
}
/** The muscles an exercise works, or a comparison, each with its role. */
function workedNames(): NameSet {
  const worked = labelParts(MUSP.filter(p => trainRole(p.k) && !resting(p) && p._st !== 'hidden' && p._st !== 'off')), cmp = !!S.train!.both, asked = !S.train!.secondary.size && !!document.querySelector('#tab-learn:not([hidden])'); // asked: the one muscle of a question has no role
  return beside(worked.sort((a, b) => trainRole(a.k) - trainRole(b.k)).map(p => {
    const r = trainRole(p.k), word = roleWord(p.k);
    return { mark: '', text: withParts(shortName(nameOf(p.k)), p.k, S.train!.parts), note: asked ? '' : word[0].toUpperCase() + word.slice(1), color: cmp ? CMP_CHIPS[r - 1] : r === 1 ? 'var(--main)' : 'var(--assist)', dots: [vertexDot(p, labelVertex(p)), ...partDots(p)], hit: { part: p } };
  }));
}
function beside(names: NameSpec[]): NameSet { return { key: names.length ? 'beside ' + names.map(n => n.text + (n.note ?? '')).join('|') : '', place: 'beside', names }; }
/** The selected part, what it touches and the bones it is fixed to, the nearest first; and its nerve while that is drawn. */
function exploredNames(x: Explore): NameSpec[] {
  const main = x.main[0], out: NameSpec[] = S.hidden.has(main.gid) || main._st === 'hidden' || main._st === 'off' ? [] : [{ mark: '', text: partName(main), color: 'var(--chosen)', dots: x.main.flatMap(partDots), own: true, hit: { part: main } }], d = x.data;
  if (S.nerve) out.push(...nerveSpecs((S.nerve.ids ? nerveCard === x ? S.nerve.ids : [] : cardNerves()?.ids ?? []).slice(0, 2), oneSide(x)));
  if (!d) return out;
  // with the rest faded everything can be pointed at; with it solid only what lies open
  const open = (p: Part) => x.fade ? p._st === 'solid' || p._st === 'ghost' : p._st === 'solid' && (S.solo.size > 0 || (p.grp === 'b' ? S.peel === 4 : p.depth === S.peel + 1));
  const among = (l: Near[], p: Part) => l.some(n => partName(n.part) === partName(p)), near = d.near.slice(0, TOUCHING).map((n): NameSpec => ({ mark: '', text: partName(n.part), note: among(d.layers.over, n.part) ? 'Over it' : among(d.layers.under, n.part) ? 'Under it' : 'Touches it', color: 'var(--touches)', dots: partDots(n.part), hit: { part: n.part } }));
  const ends = [d.attach?.start, d.attach?.end].map(gs => (gs ?? []).flatMap(g => g.bones.map(b => b.part))), words = main.d === 1 ? ['Fixed here', 'Fixed here'] : ['It starts here', 'It ends here'], bones = new Map<Part, string>();
  ends.forEach((ps, i) => (ps.length > 3 ? ps.slice(0, 1) : ps).forEach(p => bones.set(p, bones.has(p) ? main.d === 1 ? 'Fixed here' : 'It starts and ends here' : words[i] + (ps.length > 3 ? ` and on ${ps.length - 1} others` : ''))));
  const held = [...bones].map(([p, note]): NameSpec => ({ mark: '', text: p.n, note, color: 'var(--bone)', dots: partDots(p), hit: { part: p } }));
  return [...out, ...[...near.slice(0, 2), ...held.slice(0, 2), ...near.slice(2), ...held.slice(2)].filter(n => 'part' in n.hit && open(n.hit.part))];
}
/** A nerve, or those of a root level, with the muscles they supply. */
function suppliedNames(v: NerveView): NameSpec[] {
  const ids = v.ids ?? [], one = v.key.startsWith('nerve ');
  return [...nerveSpecs(one ? ids.slice(0, 1) : ids.slice(0, 4)), ...v.muscles.flatMap((m): NameSpec[] => {
    const ps = MUSP.filter(p => p.row === m && p._st === 'solid').sort((a, b) => b.r - a.r), sides = [ps.find(p => p.s !== 'R'), ps.find(p => p.s === 'R')].filter(p => !!p); if (!sides.length) return [];
    return [{ mark: '', text: m, note: rootsText(supplyOf(m)?.roots ?? []) || undefined, color: 'var(--nmus)', dots: sides.flatMap(partDots), hit: { part: sides[0] } }];
  }).slice(0, 24)];
}
function nerveSpecs(ids: readonly string[], side?: Side | null): NameSpec[] { return ids.map((id): NameSpec => ({ mark: '', text: nerveOf(id)?.name ?? id, note: 'Schematic course', color: 'var(--nerve)', dots: nerveDots(id, side), hit: { nerve: id } })).filter(n => n.dots.length); }
/** Places along a drawn nerve, from its middle outwards, on both sides of the body. They are read from what is drawn, so they fit both figures. */
function nerveDots(id: string, side?: Side | null): Dot[] {
  const g = (nerveLayer?.object as THREE.Mesh | undefined)?.geometry; if (!g) return [];
  const { position, aPosF, normal, aNormF } = g.attributes, runs = nerveLayer!.course(id).filter(([a]) => !side || Math.abs(position.getX(a)) < 0.01 || position.getX(a) > 0 === (side === 'L')); // the left of the body is +x
  const at = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, i);
  return [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].flatMap(k => runs.map(([a, b]): Dot => { const i = Math.round(a + (b - a) * k); return { pm: at(position, i), pf: at(aPosF, i), nm: at(normal, i), nf: at(aNormF, i), end: k < 0.3 || k > 0.7 }; }));
}

/* ---------------- animation tick ---------------- */
let morph: { a: number; b: number; t0: number; ms: number } | null = null, lastInteract = performance.now(), pulse: ((t: number) => boolean) | null = null, flowT = 0;
const FLOW_MS = 20000; // the dashes flow this long after the last camera move, press or change; hovering does not count
function tick(dt: number, t: number) {
  let keep: Keep = false;
  const chain = chainOn(), flowOn = !window.__still && !reduceMotion && (chain || linesOn()) && (performance.now() - lastInteract < FLOW_MS) && !document.hidden;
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
    const mark = chain?.marks[n.si]; n.mesh.visible = !!chain || n.si === at;
    n.mesh.scale.setScalar(sc * (n.si === at ? 1.5 : mark ? mark === 'passes' ? 0.65 : 1.25 : 1));
    if (n.pulseT) { const k = (performance.now() - n.pulseT) / 1100; if (k > 2.2) { n.pulseT = 0; n.halo.material.opacity = 0; } else { const f = k % 1; n.halo.scale.setScalar(sc * (1.4 + f * 3.4)); n.halo.material.opacity = 0.9 * (1 - f); keep = moreOf(keep, 'ambient'); } }
  });
  if (V.controls.autoRotate) keep = true;
  if (V.flying() || V.flights !== flightsSeen) { flightsSeen = V.flights; if (S.hover >= 0) unhover(); } // the figure moves away from under the pointer
  if (calm.k < 1) { calm.k = Math.min(1, reduceMotion ? 1 : calm.k + (calm.k ? dt : Math.min(dt, 1 / 60)) / CALM); shared.uCalm.value.lerpVectors(calm.from, calm.to, calm.k); keep = true; } // a first frame may come after a long rest
  if (nerveLayer?.step(dt)) keep = true;
  if (partState.step(reduceMotion ? 0 : dt)) keep = true;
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
function fitDist(h: number) { const fov = V.camera.fov * Math.PI / 180; const a = Math.max(0.3, V.aspect()); const fh = h / 2 / Math.tan(fov / 2); const fw = (h * 0.5) / 2 / Math.tan(fov / 2) / a; return Math.max(fh, fw) * 1.04; }
function bodyFit() {
  const sc = 1 - 0.045 * S.m, H = 1.66 * sc; const t = Math.tan(V.camera.fov * Math.PI / 360); const a = Math.max(0.2, V.aspect());
  const dh = (H / 0.85) / 2 / t, dw = (0.84 * sc / 0.9) / 2 / t / a;
  return { d: Math.max(dh, dw), cy: H * 0.5 };
}
/** Where a view that opened sent it by itself; null once the reader chose a view. Back takes it away again, but not what the reader moved. */
let sent: (Pose & { flight: number; again?: () => void }) | null = null, sentUnder = false; // sentUnder: it stood like that when a card opened over it; again: goes there anew, when the picture has got another shape
function sendTo(target: THREE.Vector3, pos: THREE.Vector3, ms: number, again?: () => void) { V.flyTo(target, pos, ms); sent = { target: target.clone(), pos: pos.clone(), flight: V.flights, again }; }
/** By eye and direction: the pivot may have moved along the line of sight (src/nav does that after the form changed). */
const standsAt = (d: Pose) => V.camera.position.distanceTo(d.pos) < 0.02 && V.controls.target.clone().sub(V.camera.position).angleTo(d.target.clone().sub(d.pos)) < 0.01;
const wasSent = () => !!sent && (V.flying() ? V.flights === sent.flight : standsAt(sent));
function camPreset(k: CamName, instant?: boolean) {
  sent = null;
  if (S.mus) S.mus.dest = null; // chosen by the reader: closing the card leaves it
  const az = CAMS[k] * Math.PI / 180; const { d, cy } = bodyFit();
  const el = k === 'q' ? 0.10 : 0.03; const tgt = new THREE.Vector3(0, cy, 0);
  const pos = new THREE.Vector3(Math.sin(az) * Math.cos(el) * d, cy + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
  viewUI.side(k);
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
  sendTo(c, pos, 1100, () => frameBox(box, az));
  viewUI.side(null);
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

/* ---------------- the selected lines (src/ui/lines.ts lists them) ---------------- */
const linesUI = createLinesPlace({
  S, lines: LINES, drawn: linesOn, instead, opened: id => views?.seen({ kind: 'line', id }), deep: id => !!DEEP_LINES[id], point: pointAt, select: selectOnly, toggle: toggleLine,
  all() { showLines(!!S.primary); if (V) camPreset('q'); announce(bare() ? NO_FIGURE : 'All eleven lines shown'); },
  clear() { stopPlay(); leaveMuscle(); endTrain(); clearLines(); atStart(); announce('All lines cleared'); },
  play, stop: stopPlay, frame(id) { if (!ready()) return; leaveMuscle(); endTrain(); frameLine(id); }, station: focusStation, facing: stationSide,
  sections: line => [trainUI?.lineSection(line.id) ?? null, ...(ROWS.size ? nerveUI?.lineSection(line) ?? [] : [])],
  loaded: () => !!ALLP.length, find: findRows, sayHits: (hits, fuzzy) => sayHits(hits, fuzzy, 'highlighted'), open: (r, from) => openRow(r, 'B', from),
  light(hits, look) {
    S.found.clear(); hits.forEach(r => r.parts.forEach(p => S.found.add(p.gid)));
    if (look) { leaveCard(); explore(hits.flatMap(r => r.parts), rowParts(hits[0], sideOf(leftPart(hits[0].parts))), true); frame(S.mus!.main, S.mus!.sel); } else if (S.mus?.quiet) exitExplore(true);
    if (ALLP.length) applyAll();
  },
});
function autoDepth(line?: Line) { if (line && DEEP_LINES[line.id]) { if (S.peel < 2) { setPeel(2, { silent: true }); S.autoPeeled = true; } } else if (S.autoPeeled) { S.autoPeeled = false; setPeel(0, { silent: true }); } }
function afterSel() { showMapState(); linesUI.list(); linesUI.page(); if (V && ALLP.length) applyAll(); }
function selectOnly(id: LineId) {
  stopPlay(); leaveMuscle(); endTrain(); S.sel = [id]; S.primary = id; S.step = -1; const line = LBY[id];
  linesUI.front(true); autoDepth(line); afterSel(); if (V && ALLP.length) frameLine(id);
  views?.seen({ kind: 'line', id });
  announce(`${line.name} selected. ${line.st.length} stations. Evidence: ${EVIDENCE[line.ev]}.`);
}
function toggleLine(id: LineId) {
  if (!linesOn()) S.sel = []; // none was ticked, because none was drawn
  linesUI.front(false); mapUnder = false; stopPlay(); leaveMuscle(); endTrain();
  if (S.sel.includes(id)) { S.sel = S.sel.filter(x => x !== id); if (S.primary === id) S.primary = S.sel[S.sel.length - 1] || null; autoDepth(LBY[S.primary!]); announce(`${LBY[id].name} removed`); }
  else { S.sel.push(id); S.primary = id; autoDepth(LBY[id]); announce(`${LBY[id].name} added. ${S.sel.length} lines shown.`); }
  S.step = -1; afterSel(); if (!S.sel.length) atStart();
}
let cardPicks = 0; // lines shown from a muscle's card: the reader's own choice, also when a tour shows that line already
/** Remembers the lines and the view. What it returns brings them back: the lines while `toured` is still the one shown, the view unless something else was put in front. */
function keepFigure() {
  const sel = [...S.sel], primary = S.primary, paged = !linesUI.listed(), target = V?.controls.target.clone(), pos = V?.camera.position.clone(), picked = cardPicks;
  return (toured: LineId | null) => {
    if (toured) {
      if (S.sel.length !== 1 || S.primary !== toured || picked !== cardPicks) return; // another line was chosen since, or this one from a card
      stopPlay(); S.sel = [...sel]; S.primary = primary; S.step = -1; caption.hide();
      if (!S.train) autoDepth(LBY[primary!]); else if (S.train.back.auto && !DEEP_LINES[primary!]) S.train.back = { peel: 0, auto: false }; // an exercise chose its own level
      linesUI.front(paged); afterSel();
    }
    if (V && ALLP.length && !S.train && !S.mus) V.flyTo(target!, pos!, 900);
  };
}
/** No line is in front any more: the address must not go on naming one. */
function atStart() { views?.seen(netView() ? NETWORK : HOME); }
function clearLines() { mapUnder = false; S.sel = []; S.primary = null; S.step = -1; autoDepth(); afterSel(); }
/* ---- the fascia connection map: all lines over the figure, on when the app opens and one click away from anywhere (#fmap) ---- */
const ALL_LINES = LINES.map(l => l.id);
/** No figure: without WebGL, or the model could not be loaded. No line is drawn then, and none may look as if it were. */
const bare = () => !V || !!window.FAIL, NO_FIGURE = 'There is no figure to draw the lines on';
let mapUnder = false; // the map of all nerves took its place: it comes back when they go, unless the lines were switched off
function mapBack() { if (!mapUnder) return; mapUnder = false; if (S.layers.lines && !S.sel.length && !bare()) { S.sel = [...ALL_LINES]; afterSel(); } }
const allShown = () => S.sel.length === ALL_LINES.length && linesOn();
let ticked = ''; // the list of the lines ticks those that are drawn, and says why the chosen ones are not
/** What stands beside the figure about it: the words of the layers say what is drawn, whether it was switched on or asked for. */
function showMapState() {
  sheet?.sync(); const some = S.peel < 4; rail.show({ lines: linesOn() || !!chainOn(), nerve: !!S.nerve, fas: S.layers.fas && some, bone: S.layers.bone, mus: S.layers.mus && some }, S.peel);
  const now = linesOn() ? '' : instead(); if (now !== ticked) { ticked = now; linesUI.list(); }
}
/** What stands on the figure in place of the chosen lines. */
function instead() { return S.mus ? S.mus.quiet ? 'the muscles found are lit' : 'a muscle is selected' : S.train ? 'a movement is shown' : nerveAlone() ? 'a nerve is shown' : 'a muscle is isolated'; }
/** All lines, none in the foreground (unless one is kept). Whatever was in front makes room, but the layers stay as they are switched. */
function showLines(keep = false) {
  S.layers.lines = true; stopPlay(); leaveMuscle(); endTrain(); mapUnder = false; if (!keep) nerveLayerOnly();
  S.sel = !bare() ? [...ALL_LINES] : keep && S.primary ? [S.primary] : []; if (!keep) { S.primary = null; S.step = -1; autoDepth(); } caption.hide();
  if (S.solo.size) { S.solo.clear(); renderMuscleListState(); } afterSel();
}
/** "Lines" at the figure. On: all of them, and what was in front makes room. The camera moves only then: with nothing in front one layer changes and nothing else. */
function switchLines(on: boolean) {
  if (bare()) { announce(NO_FIGURE); return; }
  if (!on) {
    S.layers.lines = false; if (chainOn()) { S.train!.chain = undefined; caption.hide(); applyAll(); moveUI?.sync(); } else { stopPlay(); clearLines(); atStart(); }
    announce('Fascia map hidden'); return;
  }
  const front = !!(S.mus || S.train || S.solo.size || nerveAlone()); showLines(); if (front) wholeFigure(true);
  atStart(); announce('Fascia map shown: all eleven lines of the Anatomy Trains model');
}
/** The whole body from the side it is seen from now, if the view is closer than that. */
function wholeFigure(force: boolean) {
  if (!V || !ALLP.length) return; const { d, cy } = bodyFit(), c = V.camera.position, t = V.controls.target;
  if (force || c.distanceTo(t) < 0.85 * d || Math.abs(t.y - cy) > 0.15) camPreset(nearestPreset(Math.atan2(c.x - t.x, c.z - t.z)).name);
}
/** Nothing over the figure: the lines come back when the map of all nerves goes. */
function makeRoom() { stopPlay(); leaveMuscle(); endTrain(); clearLines(); mapUnder = true; }
/** Nothing chosen any more, and the layers as the reader has switched them: lines that were switched off stay off. */
function restFigure() {
  if (S.layers.lines) { showLines(); return; }
  stopPlay(); leaveMuscle(); endTrain(); if (S.solo.size) { S.solo.clear(); renderMuscleListState(); } clearLines(); caption.hide(); nerveLayerOnly();
}
/** The figure with nothing in front. The network that was opened from the list of the nerves stays on until it is taken off. */
function showFigure() { if (netView()) makeRoom(); else restFigure(); }
/** One press on a word at the right edge of the figure: this layer, and nothing else. on: it is drawn now. */
function switchLayer(k: Layer, on: boolean) {
  if (k === 'lines') { switchLines(!on); return; }
  if (k === 'nerve') { switchNerves(!on); return; }
  if (k !== 'bone' && S.peel === 4) { S.layers[k] = true; if (k === 'fas') S.layers.mus = false; S.autoPeeled = false; setPeel(0, { silent: true }); return; } // bones only: neither is drawn
  S.layers[k] = !on; applyAll();
}
/** All layers as they are when the app opens. */
function layersAtStart() { Object.assign(S.layers, AS_AT_START); S.autoPeeled = false; if (S.nerve) showNerves(null); if (S.peel) setPeel(0, { silent: true }); }

function stationSide(id: LineId, i: number) {
  const o = lineObjs[id]; if (!o || !o.nodes[i]) return '';
  const n = nodeNormal(o.nodes[i], new THREE.Vector3()); if (Math.abs(n.z) > Math.abs(n.x) * 0.8) return n.z > 0 ? 'front' : 'back'; return 'side';
}
function markStep() { linesUI.step(); figNames.stale(); figNames.update(); }

/* ---------------- stations, play ---------------- */
const caption = createCaption();
function showStation(line: Line, i: number, sticky?: boolean, tag?: string) { caption.show({ mark: `${line.id} · ${i + 1}`, name: line.st[i][0], more: line.st[i][1], tag }, line.color, sticky); }
function flyToNode(n: LineNode, dist = 0.95, ms?: number) {
  const p = nodePos(n, new THREE.Vector3()); const nn = nodeNormal(n, new THREE.Vector3());
  const dir = nn.clone(); dir.y = dir.y * 0.4 + 0.12; dir.normalize();
  const cur = new THREE.Vector3().subVectors(V.camera.position, V.controls.target).normalize();
  dir.lerp(cur, 0.3).normalize();
  sendTo(p, p.clone().add(dir.multiplyScalar(dist)), ms || 1000);
  viewUI.side(null);
}
function focusStation(i: number) {
  const line: Line | undefined = LBY[S.primary!]; if (!line || !ready()) return;
  stopPlay(); leaveMuscle(); endTrain(); S.step = i; markStep();
  const n = lineObjs[line.id].nodes[i]; flyToNode(n); pulseNode(n);
  showStation(line, i); announce(`Station ${i + 1}: ${line.st[i][0]}. ${line.st[i][1]}`);
}
function pulseNode(n: LineNode) { if (!reduceMotion) n.pulseT = performance.now(); V.request(); }
let playTok = 0;
function stopPlay() {
  if (!S.playing) return; S.playing = false; playTok++; pulse = null;
  const o = S.primary && lineObjs[S.primary]; if (o) o.primaryTube.mats.forEach(m => m.uniforms.uPulse.value = -1);
  linesUI.playing(); caption.hide(); V && V.request();
}
function play() {
  const line: Line | undefined = LBY[S.primary!]; if (!line || !ready()) return;
  leaveMuscle(); endTrain(); S.playing = true; const tok = ++playTok; const o = lineObjs[line.id]; const tube = o.primaryTube; const nodes = o.nodes;
  linesUI.playing();
  let i = 0; const dwell = reduceMotion ? 2600 : 2300;
  const stepTo = () => {
    if (tok !== playTok) return;
    if (i >= nodes.length) { S.playing = false; pulse = null; tube.mats.forEach(m => m.uniforms.uPulse.value = -1); linesUI.playing(); caption.hide(2500); announce('End of the line'); return; }
    S.step = i; markStep(); showStation(line, i, true); announce(`Station ${i + 1}: ${line.st[i][0]}`);
    const n = nodes[i]; pulseNode(n);
    flyToNode(n, 1.25, 1500);
    const u0 = i > 0 ? nodes[i - 1].u : Math.max(0, n.u - 0.05), u1 = n.u; const t0 = performance.now(); const ms = reduceMotion ? 1 : 900;
    pulse = () => { const k = Math.min(1, (performance.now() - t0) / ms); tube.mats.forEach(m => m.uniforms.uPulse.value = u0 + (u1 - u0) * k); return tok === playTok; };
    i++; setTimeout(stepTo, dwell);
  };
  stepTo();
}

/* ---------------- how the figure is seen and drawn (src/ui/view-controls.ts has the controls) ---------------- */
function setDepth(d: DepthKey, silent?: boolean) { setPeel(d === 's' ? 0 : 2, { silent }); }
const viewUI = createViewControls({
  S, hasViewer: !!V,
  depth(d) { S.autoPeeled = false; setDepth(d); }, peel: peelTo, peelBy,
  ghosts(on) { S.ghostRemoved = on; applyAll(); announce(on ? 'Removed layers shown as ghosts' : 'Removed layers hidden'); },
  names(on) { S.labels = on; if (V && ALLP.length) { styleLines(); V.request(); } queueMuscleLabels(0); announce(on ? 'Muscle name labels on' : 'Muscle name labels off'); },
  side(c) { stopPlay(); if (V) camPreset(c); }, key(on) { sheet?.open(on ? 'key' : 'menu'); },
  spin(on) { S.spin = V.controls.autoRotate = on; V.request(); },
  smooth(on) {
    setSmoothMotion(on); still(); V.controls.enableDamping = on; if (!on) S.spin = V.controls.autoRotate = false;
    partState.settle(ALLP); applyAll(); lastInteract = performance.now(); V.request(); announce(on ? 'Smooth motion on' : 'Smooth motion off: the view jumps to where you go');
  },
  sex(s) {
    S.sex = s; const x = S.mus; // src/nav moves the camera with the shorter or taller figure: what closing the card compares with and returns to moves alike
    if (x && V) for (const p of [x.view, V.flying() ? null : x.dest]) if (p) { const y = p.target.y * ((1 - 0.045 * (s === 'f' ? 1 : 0)) / (1 - 0.045 * S.m) - 1); p.target.y += y; p.pos.y += y; }
    if (V) morphTo(s === 'f' ? 1 : 0); announce((s === 'f' ? 'Female figure' : 'Male figure') + '. The myofascial lines are the same in both sexes.');
  },
});

const rail = createRail({
  press: switchLayer, deeper() { if (S.peel < 3) peelBy(1); else peelBy(-S.peel); },
  moved() { sheet?.sync(); covers.renew(); },
});
/** Words and boxes glide only while the figure does (styles/base.css). */
function still() { document.documentElement.classList.toggle('still', reduceMotion); } still();

/* ---------------- keyboard: peel, and Escape, which takes away one thing at a time, the one in front first ---------------- */
initLayout(); onBack(about.shut, help.shut, () => !!searchUI?.shut(), viewUI.shut, rail.shut, () => !!sheet?.step()); // the body map is in the key
document.addEventListener('keydown', e => {
  const typing = e.target && ((e.target as Element).tagName === 'INPUT' || (e.target as Element).tagName === 'TEXTAREA');
  if (!typing && (e.key === '[' || e.key === ']') && !e.metaKey && (!e.ctrlKey || e.altKey)) { e.preventDefault(); peelBy(e.key === ']' ? 1 : -1); return; } // Ctrl + Alt is AltGr
  if (e.key !== 'Escape') return;
  const f = e.target as HTMLInputElement; // a search field with text: only that is cleared
  if (typing && f.type === 'search' && f.value) { e.preventDefault(); f.value = ''; f.dispatchEvent(new Event('input')); return; }
  if (viewUI.shut() || rail.shut() || sheet?.step()) { if (sheet?.on()) e.preventDefault(); return; }
  if (facts.isOpen()) { closeCard(); views?.closed(); return; }
  if (exitExplore(true)) { announce('Muscle highlight cleared'); return; }
  if (S.nerve) { takeNervesOff(); announce('Nerves taken off the figure'); return; }
  if (S.playing) { stopPlay(); return; }
  if (endTrain()) { announce('Exercise highlight cleared'); return; }
  if (S.sel.length) { const map = mapOn(); if (map) S.layers.lines = false; clearLines(); atStart(); announce(map ? 'Fascia map hidden' : 'Selection cleared'); }
});

/* ---------------- picking, tooltip ---------------- */
const tip = $('#tip');
function nameOf(k: string) { return (MUS[k] || [k])[0]; }
let downAt: [x: number, y: number] | null = null;
function doPick(e: PointerEvent) {
  if (!ALLP.length) return -1;
  const id = V.pick(e.clientX, e.clientY); return id;
}
const hover = createHover<PointerEvent>({ busy: () => V.flying(), pick: e => {
  const id = doPick(e), p = partByGid.get(id), n = nerveLayer?.nerveAt(id);
  setHover(p ? id : -1); nerveLayer?.hover(id);
  if (n && !quizzing()) { tip.innerHTML = `${nerveOf(n.id)?.name ?? n.id}<small>${n.side === 'R' ? 'right · ' : n.side === 'L' ? 'left · ' : ''}nerve · schematic course</small>`; moveTip(e); tip.classList.add('on'); return; }
  if (p && !quizzing()) { tip.innerHTML = `${p.grp === 'b' ? p.n : nameOf(p.k)}<small>${[sideWord(p), p.grp === 'm' && roleWord(p.k)].filter(Boolean).join(' · ')}</small>`; moveTip(e); tip.classList.add('on'); }
  else tip.classList.remove('on');
} });
function moveTip(e: PointerEvent) { tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; }
if (V) {
  V.controls.addEventListener('change', () => { lastInteract = performance.now(); });
  canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { downAt = [e.clientX, e.clientY]; pressed(); } }); // fingers and pens: src/nav
  window.addEventListener('pointercancel', () => { downAt = nameDown = null; canvas.classList.remove('dragging'); });
  window.addEventListener('pointerup', () => { canvas.classList.remove('dragging'); });
  canvas.addEventListener('wheel', () => { lastInteract = performance.now(); if (S.playing) stopPlay(); endFlight(); }, { passive: true });
  canvas.addEventListener('pointermove', e => {
    if (e.buttons || e.pointerType === 'touch') { unhover(); return; }
    if (tip.classList.contains('on')) moveTip(e); hover.move(e);
  });
  canvas.addEventListener('pointerleave', unhover);
  canvas.addEventListener('pointerup', e => {
    if (e.pointerType !== 'mouse') return; const moved = !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5; downAt = null;
    if (moved || e.button !== 0) nameDown = null; else choose(e);
  });
}
/** The mouse, a finger or a pen came down on the figure: what moves by itself stops. */
function pressed() { lastInteract = performance.now(); nameDown = null; if (S.playing) stopPlay(); endFlight(); canvas.classList.add('dragging'); }
/** On a phone a sheet that was put away stays low while one part after the other is tapped. */
function choose(e: PointerEvent, second?: boolean) { const f = () => pick(e, second); if (sheet) sheet.quiet(f); else f(); }
/** A click or tap on the figure or on a name. second: it is the second one of a double tap; the clicks of a mouse are counted in src/nav. */
function pick(e: PointerEvent, second?: boolean) {
  const hit = nameDown; nameDown = null; if (sheet?.state().at === 'full' && sheet.beside()) return;
  if (quizzing()) { announce('Answer the question first: names on the figure are hidden until then.'); return; }
  if (hit) { if ('part' in hit) openCard(hit.part); else if ('nerve' in hit) nerveUI?.open(hit.nerve); else if ('line' in hit) { const l = LBY[hit.line]; selectOnly(l.id); openPlace('lines'); toHeading(linesUI.title()); if (isTight()) caption.show({ mark: l.id, name: l.name }, l.color); } else if (chainOn()) walkChain(hit.station); else focusStation(hit.station); return; }
  const gid = doPick(e), n = nerveLayer?.nerveAt(gid); if (n) { nerveUI?.open(n.id); return; }
  if (gid < 0 && !second && !rail.shut()) sheet?.beside();
  nav!.tap(partByGid.get(gid), e, p => { if (sheet) sheet.quiet(() => openCard(p)); else openCard(p); }, second); // a second tap at the same place flies there
}
function endFlight() { if (V.flying()) { V.cancelFlight(); V.request(); } } // the names wait for the end of a flight: one more frame brings them back
let flightsSeen = 0;
/** The quiz asks for a muscle on the figure: neither its name nor its card may show before the answer. */
function quizzing() { return !!document.querySelector('#tab-learn:not([hidden]) .lq-hide'); }
function unhover() { hover.stop(); setHover(-1); nerveLayer?.hover(-1); tip.classList.remove('on'); }
function setHover(gid: number) {
  if (gid === S.hover) return;
  const old = partByGid.get(S.hover); S.hover = gid;
  [old, partByGid.get(gid)].forEach(p => { if (p) partState.glow(p); });
  stateTex.needsUpdate = true; V.request();
}
/* ---------------- the facts of the selected part (src/ui/facts.ts) ---------------- */
function linesThrough(k: string) { return LINES.filter(l => L3D[l.id].hl.some(pi => MUSP[pi].k === k)); }
function stationFor(line: Line, p: Part) {
  const o = lineObjs[line.id]; let best = null as { d: number; st: number } | null; const c = new THREE.Vector3(...(S.m > 0.5 ? p.cf : p.c));
  o.nodes.forEach(n => { const d = nodePos(n, new THREE.Vector3()).distanceTo(c); if (!best || d < best.d) best = { d, st: n.si }; });
  return best && best.d < 0.25 ? best.st : null;
}
const figure: FigureHooks = {
  explore: (sel, main) => explore(sel, main), leave: exitExplore, frame, hide: toggleRowHidden, isolate: isolateRow, beneath: whatsBeneath,
  preview(ps) { const x = S.mus; if (!x || ps.length === x.preview.size && ps.every(q => x.preview.has(q.gid))) return; x.preview = new Set(ps.map(q => q.gid)); applyAll(); },
  fade() { setFade(!S.mus?.fade); announce(S.mus?.fade ? 'Other parts faded' : 'Other parts shown'); },
  focus(p, side) {
    if (p.grp === 'b') { const c = new THREE.Vector3(...p.c).lerp(new THREE.Vector3(...p.cf), S.m); frameBox(new THREE.Box3().setFromCenterAndSize(c, new THREE.Vector3(p.r * 2, p.r * 2, p.r * 2)), null); return; }
    setFade(true); const r = p.rowRef, ps = rowParts(r, side); ps.forEach(q => S.hidden.delete(q.gid)); frame(rowParts(r, sideOf(p)), S.mus?.sel); applyAll(); renderMuscleListState(); pulseParts(ps); announce(`${r.name} is in the middle of the picture`);
  },
  peelTo(p, side) {
    const ps = rowParts(p.rowRef, side); setFade(false); S.solo.clear(); S.autoPeeled = false; S.layers.mus = true; ps.forEach(q => S.hidden.delete(q.gid)); setPeel(p.depth - 1, { silent: true }); applyAll(); pulseParts(ps);
    const m = `Peeled to layer ${p.depth}: ${p.rowRef.name} is now on top`; showPeelCaption(m); announce(m); renderMuscleListState();
  },
};
const facts = createFacts({
  S, canvas, figure, views: () => views, shortName, linesOf: p => linesThrough(p.k), station: stationFor, role: roleNote, announce, showFacts,
  text: p => p.grp === 'b' ? (MUS[boneKey(p.n)] || ['', ''])[1] || 'Part of the skeleton; muscles and fascial lines anchor here.' : (MUS[p.k] || ['', ''])[1], group: p => nameOf(p.k),
  stationPart(l, i) { const ref = lineObjs[l.id].nodes[i]?.ref; return ref?.[0] ? PACKS()[ref[0]][ref[1]] : null; },
  nerves: p => p.grp === 'm' && nerveUI?.cardSection(p.row) || [], guide: (p, acts) => { trainUI?.cardGuide(p, acts); },
  front(on) { places.front(on ? 'mus' : null); },
  selectLine(l) { cardPicks++; selectOnly(l.id); openPlace('lines'); toHeading(linesUI.title()); }, opens() { welcome.dismiss(); caption.hide(); sheet?.reveal(); }, // the caption spoke of a station
  scrollBack: to => to.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' }),
});
const openCard = facts.open, closeCard = facts.close;

/* ---- exploring one muscle: chosen in amber, what it connects to in blue, the rest faded, lines out of the way ---- */
const MUS_SEL = new THREE.Color('#ffab14'), MUS_LIT = new THREE.Color('#2fb8ff'), MUS_PREVIEW = new THREE.Color('#7dff6a');
function explore(sel: Part[], main: Part[], quiet = false): Explore {
  stopPlay(); S.hot.clear();
  if (S.mus && nerveCard === S.mus) endNerves();
  const old = S.mus; if (!old) sentUnder = wasSent();
  const view = old?.view ?? { target: V.controls.target.clone(), pos: V.camera.position.clone() };
  sel.forEach(p => S.hidden.delete(p.gid));
  const x: Explore = { sel: new Set(sel.map(p => p.gid)), lit: new Set(), solid: new Set(), preview: new Set(), data: null, main, fade: true, quiet, view, dest: old?.dest ?? null };
  if (!quiet && main[0].grp === 'm') {
    const { over: o, under, next, floor } = layering(main, MUSP, BONEP, S.m); // one entry per muscle: of several heads the one nearest the chosen muscle
    const data: CardData = x.data = { part: main[0], layers: { over: oneEach([...o].reverse()).reverse(), under: oneEach(under), next, floor }, near: oneEach(neighbours(main, MUSP, S.m).filter(n => n.part.row !== main[0].row)), attach: attachments(main[0], BONEP) };
    data.near.slice(0, TOUCHING).forEach(n => rowParts(n.part.rowRef, sideOf(n.part)).forEach(q => { if (!x.sel.has(q.gid)) x.lit.add(q.gid); }));
    for (const g of data.attach ? [...data.attach.start, ...data.attach.end] : []) g.bones.forEach(b => { x.lit.add(b.part.gid); x.solid.add(b.part.gid); });
  }
  S.mus = x; applyAll(); renderMuscleListState(); return x;
}
function oneEach(xs: Near[]): Near[] {
  const seen = new Set<string>();
  return xs.filter(x => { const key = partName(x.part); if (seen.has(key)) return false; seen.add(key); return true; });
}
function setFade(on: boolean) { if (S.mus && S.mus.fade !== on) { S.mus.fade = on; applyAll(); facts.sync(); } }
/** Back to what was there before; the camera too, unless it has been moved by hand since. */
function exitExplore(restore: boolean) {
  const x = S.mus; if (!x) return false; S.mus = null; if (nerveCard === x) endNerves();
  const untouched = x.dest && (V.flying() || standsAt(x.dest));
  applyAll(); renderMuscleListState();
  if (restore && untouched) { sendTo(x.view.target, x.view.pos, 900); if (!sentUnder) sent = null; }
  return true;
}
/** For actions elsewhere that show something else: the card and the muscle highlight go, the camera is theirs. */
function leaveMuscle() { facts.hide(); exitExplore(false); }
function boneKey(n: string) { const s = n.toLowerCase(); for (const k of ['sacrum', 'scapula', 'clavicle', 'humerus', 'radius', 'ulna', 'femur', 'fibula', 'tibia', 'patella', 'mandible']) if (s.includes(k)) return k; if (s.includes('sternum') || s.includes('manubrium')) return 'sternum'; if (s.includes('hip bone')) return 'pelvis'; return ''; }

function sayHits(hits: Row[], fuzzy: boolean, what: string) { announce(!hits.length ? 'No match' : fuzzy ? 'No exact match. Closest: ' + hits.slice(0, 3).map(r => r.name).join(', ') : `${hits.length} matching muscle${hits.length === 1 ? '' : 's'} ${what}`, 600); }
window.__fly = (x, y, z, cx, cy, cz) => { const t = new THREE.Vector3(x, y, z); V.flyTo(t, t.clone().add(new THREE.Vector3(cx, cy, cz)), 10); };
window.__app = { S, applyAll: () => applyAll(), camPreset, setDepth, setMorph, V, setPeel: (n, o) => setPeel(n, o), rows: () => ROWS, isolateRow: (id, side) => isolateRow(ROWS.get(id)!, side || 'B'), findRows: q => findRows(q).hits.map(r => r.name), state: sd };
/* ---------------- dissection ---------------- */
const ROWS = new Map<string, Row>();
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
  viewUI.peeled();
}

/* ---- peel ---- */
function topNames(depth: number, n: number) {
  const NOTE = ['pectoralis minor', 'serratus anterior', 'rhomboid major', 'internal oblique', 'rectus abdominis', 'gluteus medius', 'soleus', 'transversus abdominis', 'gluteus minimus', 'piriformis', 'adductor magnus', 'iliocostalis lumborum', 'longissimus thoracis', 'tibialis posterior', 'psoas major', 'iliacus', 'diaphragm', 'quadratus lumborum', 'multifidus', 'external intercostal'];
  const rk = (r: Row) => { const i = NOTE.indexOf(r.name.toLowerCase()); return i < 0 ? 99 : i; };
  const rs = [...ROWS.values()].filter(r => r.depth === depth && r.parts.some(p => p.d !== 1)).sort((a, b) => rk(a) - rk(b) || b.size - a.size);
  return rs.slice(0, n).map(r => r.name.toLowerCase());
}
function setPeel(n: number, opt: PeelOptions = {}) {
  n = Math.max(0, Math.min(4, n)); const prev = S.peel; S.peel = n; viewUI.peeled();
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
/** By hand: choosing a line does not undo it, and the muscles that are left are drawn. */
function peelTo(n: number) { setFade(false); S.autoPeeled = false; S.layers.mus = true; setPeel(n); }
function peelBy(d: number) { peelTo(S.peel + d); }
function showPeelCaption(msg: string) { caption.show({ mark: 'Layers', name: msg }, '#ece8df'); }

/* ---- row helpers ---- */
/** Turn the camera to where the parts can be seen best. main: one side of one muscle; all: everything that is lit. */
function frame(main: Part[], all?: Set<number>) {
  const both = all ? MUSP.filter(p => all.has(p.gid)) : main, ps = both.length && both.every(p => Math.abs(p.c[0]) < 0.07) ? both : main;
  const box = new THREE.Box3(); ps.forEach(p => { const at = (k: number) => p.b[k] + (p.bf[k] - p.b[k]) * S.m; box.expandByPoint(new THREE.Vector3(at(0), at(1), at(2))); box.expandByPoint(new THREE.Vector3(at(3), at(4), at(5))); });
  const c = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const cur = new THREE.Vector3().subVectors(V.camera.position, V.controls.target).normalize(), dir = cur.clone();
  if (main[0].grp === 'm') { dir.set(...bestView(main, MUSP, BONEP, S.m, BONEP.filter(p => S.mus?.solid.has(p.gid))).dir); if (dir.lengthSq() < 0.01) dir.copy(cur); dir.normalize(); dir.y = Math.max(-0.6, Math.min(0.75, dir.y)); dir.normalize(); } // the controls do not go far below the figure
  const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right), across = (v: THREE.Vector3) => Math.abs(v.x) * half.x + Math.abs(v.y) * half.y + Math.abs(v.z) * half.z;
  // the facts and the buttons cover the sides, on a narrow page nothing: the muscle goes into the free part
  const { W, H, left, right: end, low } = freeArea(canvas);
  const t = Math.tan(V.camera.fov * Math.PI / 360), d = across(dir) + Math.max(0.4, 1.55 * Math.max(across(up) * H / low, across(right) * H / (end - left)) / t), unit = 2 * d * t / H; // metres per pixel at the muscle
  const target = c.clone().addScaledVector(right, -((left + end - W) / 2) * unit).addScaledVector(up, -((H - low) / 2) * unit), pos = target.clone().addScaledVector(dir, d);
  if (S.mus) S.mus.dest = { target, pos };
  sendTo(target, pos, 1100, () => frame(main, all));
  viewUI.side(null);
}
function focusParts(ps: Part[], pulse = true) {
  if (!ps.length) return;
  ps.forEach(p => S.hidden.delete(p.gid));
  const a = leftPart(ps); frame(ps.filter(p => p.grp === a.grp && partName(p) === partName(a) && p.s === a.s));
  applyAll(); renderMuscleListState(); if (pulse) pulseParts(ps);
}
function openRow(r: Row, side: SideChoice, from: HTMLElement) { openCard(rowPart(r, side), from, { side }); }
function leaveCard() { if (facts.isOpen() || S.mus && !S.mus.quiet) leaveMuscle(); }
function isolateRow(r: Row, side: SideChoice) {
  endTrain(); const ps = rowParts(r, side); const same = ps.length === S.solo.size && ps.every(p => S.solo.has(p.gid));
  if (facts.part()?.row !== r.name) leaveMuscle();
  S.solo.clear(); if (!same) ps.forEach(p => { S.solo.add(p.gid); S.hidden.delete(p.gid); });
  applyAll(); renderMuscleListState();
  if (!same) { focusParts(ps, true); announce(`Isolated ${r.name}, ${sideTxt(side)}; everything else is ghosted`); } else announce('Isolation cleared');
}
function toggleRowHidden(r: Row, side: SideChoice) {
  const ps = rowParts(r, side); const allHidden = ps.every(p => S.hidden.has(p.gid));
  ps.forEach(p => allHidden ? S.hidden.delete(p.gid) : S.hidden.add(p.gid));
  applyAll(); renderMuscleListState(); announce(`${r.name} ${allHidden ? 'shown' : 'hidden'} (${sideTxt(side)})`);
}
function findRows(q: string) { return searchRows(ROWS.values(), q, nameOf); }

/* ---- muscles tab ---- */
const mfind = $<HTMLInputElement>('#mfind');
const muscleList = createMuscleList({
  S, rows: ROWS, hasViewer: () => !!V, find: findRows, open: openRow, toggleHidden: toggleRowHidden, isolate: isolateRow,
  cardState: () => facts.sync(), chipLosesFocus: chip => { if (focusIn(chip)) toFigure(); }, announce,
});
const renderMuscleList = muscleList.render;
function renderMuscleListState() {
  muscleList.sync(); const names = [...new Set(MUSP.filter(p => S.solo.has(p.gid)).map(p => p.row))];
  if (names.length) $('#solo-chip').textContent = `Isolated: ${names.length > 2 ? names.length + ' muscles' : names.join(' and ')}. Show all`;
}
mfind.addEventListener('input', () => { renderMuscleList(); if (!ROWS.size) return; const { hits, fuzzy } = findRows(mfind.value); if (mfind.value.trim()) sayHits(hits, fuzzy, 'listed'); else announce('All muscles listed', 600); });
$('#m-all').addEventListener('click', () => { endTrain(); S.hidden.clear(); S.solo.clear(); S.layers.mus = true; applyAll(); renderMuscleListState(); announce('All muscles shown'); });
$('#m-reset').addEventListener('click', () => { leaveMuscle(); endTrain(); S.hidden.clear(); S.solo.clear(); mfind.value = ''; renderMuscleList(); layersAtStart(); if (!linesOn()) showLines(); setPeel(0, { silent: true }); applyAll(); if (V) camPreset('q'); announce('Dissection reset: all muscles, no isolation'); });
$('#solo-chip').addEventListener('click', () => { S.solo.clear(); applyAll(); renderMuscleListState(); announce('Isolation cleared'); });

/* ---- the places (src/ui/places.ts) ---- */
const places = createPlaces({
  asked() { sheet?.open('place'); if (facts.isOpen()) uncover(); }, // not views.closed(): Back leads to the facts again
  list: toList,
  opened(place, was) {
    if (place !== 'move') light(null); // lit from a list on the page of a movement, which a key can put away under a resting pointer
    if (place === 'mus') muscleList.show(); else if (place === 'session') sessionUI?.tab(); else if (place === 'move') moveUI?.tab(); else if (place === 'nerves') nerveUI?.tab();
    if (place !== was && (place === 'learn' || was === 'learn')) learnUI?.tab(place === 'learn');
    sheet?.sync();
  },
});
/** For the modules. The facts of a part would hide the page: they go. */
function openPlace(id: string) { sheet?.open('place'); if (facts.isOpen()) uncover(); places.open(id); }
/** From the page of one thing to the list of its place. The figure stays as it is. */
function toList(id: string) { if (id === 'lines') linesUI.toList(false); else if (id === 'nerves') nerveUI?.list(); else if (id === 'train') trainUI?.list(); }
const FIELDS: Record<string, string> = { mus: '#mfind', nerves: '#nv-find', train: '#tr-find' }; // the search fields of the lists
/** Where the reader is, for Back (src/history). */
function where(): Where {
  const place = places.now(), card = facts.isOpen(), box = card && !isNarrow() ? $('#card') : scroller(); let look: Where['look'] = null;
  if (V && ALLP.length && !V.flying() && !wasSent()) look = { target: V.controls.target.clone(), pos: V.camera.position.clone(), fit: bodyFit().d };
  const list = place === 'lines' ? linesUI.listed() : place === 'nerves' ? nerveUI?.listed() ?? true : place === 'train' ? trainUI?.listed() ?? true : place === 'mus' || place === 'session';
  return { place, list, card, top: box.scrollTop, box, sheet: sheet?.on() ? sheet.state() : undefined, text: FIELDS[place] ? $<HTMLInputElement>(FIELDS[place]).value : '', net: netView(), look };
}
/** Back at a list, or at the start. */
function toHome(at: Where | null, focus: boolean, under: (() => void) | null) {
  const line = S.primary, ex = trainUI?.lit() ?? null, away = !!V && !!ALLP.length && wasSent();
  if (under) under(); else showFigure();
  if (away && !under) { if (at?.look && Math.abs(at.look.fit - bodyFit().d) < 0.01) { V.flyTo(at.look.target, at.look.pos, 900); sent = null; viewUI.side(null); } else wholeFigure(true); }
  const place = !at || at.place === 'learn' ? 'lines' : at.place === 'move' ? 'train' : at.place, field = FIELDS[place];
  openPlace(place);
  if (place === 'nerves') nerveUI?.list(focus); else if (place === 'train') trainUI?.list(focus ? ex : null); else toList(place);
  if (place === 'lines' && focus && line) linesUI.toRow(line);
  const on = document.activeElement; if (focus && (!on || on === document.body || on.closest('[hidden]'))) { const h = $('[role=tabpanel]:not([hidden]) h2'); h.tabIndex = -1; h.focus({ preventScroll: true }); } // what had the focus went with its page
  if (at && field) refill(field, at.text);
  if (!at) sheet?.away();
}
/** What was typed in the search field of a list: a root level writes itself into it. */
function refill(field: string, text: string) { const f = $<HTMLInputElement>(field); if (f.value !== text) { f.value = text; f.dispatchEvent(new Event('input')); } }

function whatsBeneath(p: Part, side: SideChoice) {
  setFade(false); S.solo.clear(); S.autoPeeled = false; S.layers.mus = true; setPeel(p.depth - 1, { silent: true });
  const r = p.rowRef; const mine = rowParts(r, side);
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
const CMP_COLORS = [TRAIN_MAIN, new THREE.Color('#3fa0ff'), new THREE.Color('#ffd23f')], CMP_WORDS = ['A only', 'B only', 'both A and B'], CMP_CHIPS = ['var(--main)', 'var(--other)', 'var(--both)'];
function trainRole(k: string) { return !S.train ? 0 : S.train.primary.has(k) ? 1 : S.train.secondary.has(k) ? 2 : S.train.both?.has(k) ? 3 : 0; }
/** The side of a comparison this mesh belongs to: a part that only one exercise names is that one's, though the muscle is in both. */
function partSide(p: Part) { const id = partOf(p), o = S.train?.partsOf; return id && o?.a.includes(id) ? 1 : id && o?.b.includes(id) ? 2 : trainRole(p.k); }
/** A part of a worked muscle that the exercise does not name: shown faintly. */
function resting(p: Part) { return !S.mus && !!S.train && trainRole(p.k) > 0 && rests(S.train.parts, p); }
function roleWord(k: string) { const r = trainRole(k); return r ? (S.train!.both ? CMP_WORDS : trainUI?.roles())?.[r - 1] || '' : ''; }
function setTrain(t: { primary: Set<string>; secondary: Set<string>; parts?: ReadonlySet<string>; both?: Set<string>; partsOf?: { a: readonly string[]; b: readonly string[] }; note?: (p: Part) => string } | null) {
  if (!t) { endTrain(); return; }
  stopPlay(); leaveMuscle(); endNerves(); welcome.dismiss(); S.hot.clear(); const old = S.train;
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
  endNerves(); const t = S.train; if (!t) return false; S.train = null; S.hot.clear(); trainUI?.ended(); facts.role('');
  const same = S.peel === t.peel; if (same) S.autoPeeled = t.back.auto;
  if (V && ALLP.length) { if (same) setPeel(t.back.peel, { silent: true }); else applyAll(); }
  caption.hide(); moveUI?.sync();
  return true;
}

/* ---- muscles lit while an entry of a list is hovered or focused ---- */
function light(keys: readonly string[] | null, parts?: ReadonlySet<string>) { lightParts(keys ? MUSP.filter(p => keys.includes(p.k) && !(parts && rests(parts, p))) : []); }
function lightParts(ps: Part[]) {
  const lit = ps.filter(p => !S.hidden.has(p.gid) && (p.d !== 1 || S.layers.fas));
  const next = new Set(lit.map(p => p.gid));
  if (next.size === S.hot.size && [...next].every(g => S.hot.has(g))) return;
  S.hot = next; partState.unveil(lit, MUSP, BONEP, S.m); applyAll();
}
/* ---- nerves (src/nerve): over what is shown, or on their own with the muscles they supply ---- */
const NERVE_MUSCLE = new THREE.Color('#a98bff'), FLESH = new THREE.Color('#a8362e');
let nerveLayer: NerveLayer | null = null; // made in build()
let nerveCard: Explore | null = null; // the muscle card they were drawn from
function nerveAlone() { return !S.mus && !!S.nerve && !S.nerve.over; }
function drawNerves() {
  showMapState();
  nerveLayer?.setVisible(!!S.nerve); lightNerves();
}
/** In the map of all nerves: those of the muscle whose card is open. */
function cardNerves() { const m = S.nerve && !S.nerve.ids && S.mus?.main[0].grp === 'm' ? S.mus.main[0].row : '', ids = supplyOf(m)?.nerves; return ids ? { ids, to: [m] } : null; }
/** Lights the nerves in question, each with its way to the spinal cord; in the map of all nerves none, or those of the muscle in front; a bone or a fascia in front has none, and all step back. */
function lightNerves() { const v = S.nerve?.ids ? S.nerve : cardNerves(); nerveLayer?.highlight(v?.ids ?? (S.mus ? [] : null), S.mus && oneSide(S.mus), v?.to ?? null); }
/** The side of the body the chosen muscle is on; null for both, or the middle. */
function oneSide(x: Explore): Side | null { const s = x.main[0].s; return s !== 'C' && [...x.sel].every(g => partByGid.get(g)!.s === s) ? s : null; }
/** The whole nerve network is drawn. */
function netOn() { return !!S.nerve && !S.nerve.ids; }
/** It is what is looked at, as from the list of the nerves: Back, Forward and the address know it. As a layer it is one more thing on the figure. */
function netView() { return netOn() && !S.nerve!.layer; }
const NERVE_LAYER: NerveView = { ...ALL_NERVES, layer: true };
/** "Nerves" at the figure: over whatever is there. Off: also when it is one nerve, or the network from the list. */
function switchNerves(on: boolean) {
  S.layers.nerve = on; showNerves(on ? NERVE_LAYER : null); announce(on ? `${ALL_NERVES.title} drawn on the figure, as schematic courses` : 'Nerves taken off the figure');
  if (!sheet?.on()) return; // elsewhere their bar says it
  if (on) caption.show({ mark: 'Nerves', name: 'schematic courses' }, 'var(--nerve)'); else caption.hide();
}
/** Taken off by hand, at their bar, on their page or with Escape. One nerve gives way to the layer; the whole network goes, whichever it is. */
function takeNervesOff() { if (netOn()) S.layers.nerve = false; showNerves(S.layers.nerve ? NERVE_LAYER : null); }
/** No nerve in front any more: what stays is the layer, if it is switched on. */
function nerveLayerOnly() { const on = S.layers.nerve; if (on ? !S.nerve?.layer : S.nerve) showNerves(on ? NERVE_LAYER : null); }
function showNerves(v: NerveView | null) {
  const net = netView();
  if (v && !v.over) { stopPlay(); leaveMuscle(); endTrain(); welcome.dismiss(); S.solo.clear(); caption.hide(); }
  if (v && !v.ids && !v.layer && mapOn()) { S.sel = []; mapUnder = true; afterSel(); } else if (!v || v.layer) mapBack();
  S.nerve = v && { ...v, peel: S.peel }; nerveCard = v?.over && v.ids ? S.mus : null; drawNerves();
  if (V && ALLP.length) {
    const ps = v && !v.over ? v.muscles.flatMap(m => MUSP.filter(p => p.row === m)) : []; ps.forEach(p => S.hidden.delete(p.gid));
    applyAll(); renderMuscleListState();
    // the muscles, and with them the nerve and its way up to the spinal cord; a nerve without a muscle in the model (saphenous, vagus) by its own course
    const at = viewFor(ps, S.m), own = v?.ids && !v.over ? nerveLayer?.box([...v.ids, ...pathToCord(v.ids[0]).filter(id => !isCord(id))], S.m, at && at.min[0] > 0.05 ? 'L' : null) : null;
    if (at) own?.union(new THREE.Box3(new THREE.Vector3(...at.min), new THREE.Vector3(...at.max))); if (own && !own.isEmpty()) frameBox(own, at ? at.az : null);
  }
  nerveUI?.sync(); if (net && !v?.ids && !netView()) views?.netGone();
}
/** Something else is shown: the nerves of what was there go. The whole network stays until it is switched off, and as a layer it comes back. */
function endNerves() {
  const v = S.nerve; if (!v?.ids) return;
  S.nerve = S.layers.nerve ? { ...NERVE_LAYER, peel: S.peel } : null; nerveCard = null; mapBack(); drawNerves(); if (!v.over || S.nerve) applyAll(); nerveUI?.sync();
}
/** What the muscle has to do with what is on the figure; on a phone the figure shows only letters, so this is where the name meets them. */
function roleNote(p: Part) {
  const t = S.train; if (!t || p.grp !== 'm') return '';
  if (t.note) return t.note(p);
  const name = trainUI?.lit()?.name; if (!name) return '';
  const r = roleWord(p.k); return r ? `${name}: ${r}${rests(t.parts, p) ? '. Another part is named; this one still helps' : ''}` : `${name}: not one of its listed muscles`;
}

const welcome = createWelcome(toFigure);

/* ---- what the search box found (src/search): its view, and the thing on the figure ---- */
const openFound: SearchHooks['open'] = t => {
  if (!$('#tab-learn').hidden) openPlace('lines'); // the quiz hides names
  if (t.kind === 'nerve' || t.kind === 'level') { if (t.kind === 'nerve') nerveUI?.open(t.id); else nerveUI?.level(t.id); }
  else if (t.kind === 'muscle' || t.kind === 'bone') {
    const r = t.kind === 'muscle' ? ROWS.get(t.id) : null, p = t.kind === 'bone' ? t.part : r && leftPart(r.parts); if (r) openPlace('mus'); if (p) openCard(p, null, { side: r ? 'B' : undefined });
  } else {
    if (t.kind === 'map') { if (!allShown() || !mapOn()) showLines(); wholeFigure(false); atStart(); announce('Fascia map shown: all eleven lines of the Anatomy Trains model'); } else selectOnly(t.id);
    openPlace('lines'); if (t.kind === 'station') focusStation(t.at);
    toHeading(linesUI.title()); return;
  }
  showFacts();
};

/* ---- the lines of a movement over its exercise (src/movement) ---- */
/** A muscle card in front would hide them: it goes, and the camera with it back to the exercise. */
function uncover() { facts.hide(); exitExplore(true); }
function showChain(c: Chain) {
  if (!S.train) return;
  uncover(); S.train.chain = c; caption.hide(); applyAll(); moveUI?.sync();
}
function walkChain(i: number) {
  const c = S.train?.chain; if (!c || !ready()) return;
  const line = LBY[c.focus], n = lineObjs[c.focus].nodes[i]; if (!n) return;
  leaveMuscle(); c.step = i; figNames.stale(); lastInteract = performance.now(); flyToNode(n); pulseNode(n);
  const mark = c.marks[i] === 'passes' ? 'passes through' : trainUI?.roles()[c.marks[i] === 'main' ? 0 : 1] ?? '';
  showStation(line, i, false, mark); announce(`Station ${i + 1} of ${line.st.length}: ${line.st[i][0]}, ${mark}`); moveUI?.sync();
}

/* ---- muscle name labels (render/muscle-labels.ts) ---- */
const queueMuscleLabels = createMuscleLabels({ V, canvas, scene: labelScene, lineLabels: $('#labels'), ids: STW, wanted: () => S.labels, loaded: () => !!ALLP.length, muscles: () => MUSP, covers: covers.get });

/* ---------------- lost GL context ---------------- */
if (V) {
  V.onLost = () => { if (window.FAIL) return; noFigure('The figure is paused', h('p', '', 'The graphics device was reset, which can happen after sleep. The figure comes back by itself. If it does not, load it again.'), reloads('Load again')); $('#loading').classList.remove('done'); };
  V.onRestored = async () => {
    if (window.FAIL) return; $('#ld-err').hidden = true; $('#loading .t').textContent = 'Preparing the figure'; $('#ld-s').hidden = $('#ld-p').hidden = false;
    if (!ALLP.length) return; // still loading: boot() finishes the job
    V.paused = true; try { await compileShaders(); await V.upload(); } finally { V.paused = false; }
    if (V.lost) return; $('#loading').classList.add('done'); V.request(); queueMuscleLabels();
  };
}

/* ---------------- go ---------------- */
$('#home').addEventListener('click', () => { layersAtStart(); showLines(); if (V) camPreset('q'); openPlace('lines'); atStart(); sheet?.away(); announce('The whole figure with the fascia map'); });
const api: AppApi = {
  V, canvas, parts: () => ALLP, rows: () => ROWS, nameOf, pick: (x, y) => ALLP.length ? partByGid.get(V.pick(x, y)) : undefined, morph: () => S.m, peel: () => S.peel, primaryLine: () => S.primary,
  focusParts: ps => focusParts(ps), openCard: (p, from) => openCard(p, from), selectLine: selectOnly, showFigure, camPreset: k => camPreset(k), setTrain, stopPlay, announce, showChain, chain: () => S.train?.chain ?? null, walkChain, light, comparing: () => !!S.train?.both,
  keepFigure, tourStation: (id, i) => { if (S.primary !== id || S.sel.length !== 1) { if (views) views.mute(() => selectOnly(id)); else selectOnly(id); } focusStation(i); },
};
const nav = V ? createNav(api, { touched() { unhover(); pressed(); }, tapped: choose, yields: (e, x, y) => !!sheet?.take(e, x, y) }) : null;
views = api.views = createViews({
  api, lines: LINES, closeCard, selectTab: openPlace, where, home: toHome,
  line(id) { selectOnly(id); openPlace('lines'); linesUI.title().focus({ preventScroll: true }); },
  behind(at) { sheet?.open('place'); places.open(at.place); },
  homeName: at => at?.sheet && (at.sheet.at === 'low' || at.sheet.page !== 'place') || !at ? 'Whole figure' : placeName(at.place), network(on) { if (on !== netView()) { if (on) showNerves(ALL_NERVES); else showNerves(S.layers.nerve ? NERVE_LAYER : null); } },
  scroll(at) { if (at.sheet) sheet?.restore(at.sheet); if (at.net && at.place === 'nerves' && at.list) refill(FIELDS.nerves, at.text); if (at.box === (at.card && !isNarrow() ? $('#card') : scroller())) at.box.scrollTop = at.top; },
  deadLink() { const m = 'This link names nothing in the atlas'; announce(m); caption.show({ mark: 'Link', name: m }, '#ece8df', true); caption.hide(8000); },
  openCard: (p, side) => openCard(p, null, { side, back: true }),
  session: shared => sessionUI?.open(shared), movement: ex => moveUI?.open(ex), compare: (a, b) => moveUI?.compare(a, b), learn: (id, i) => learnUI?.open(id, i), nerve: id => nerveUI?.open(id), level: id => nerveUI?.level(id),
});
/* ---- the sheet of a phone (src/ui/sheet.ts) ---- */
const placeName = (id: string) => $(`[role=tab][data-tab="${id === 'move' ? 'train' : id}"]`).textContent!;
/** The page of one thing is open, or the facts of a part: not a list. */
const paged = () => { const p = places.now(); return facts.isOpen() || p === 'move' || p === 'lines' && !linesUI.listed() || p === 'nerves' && nerveUI?.listed() === false; };
const toPlaceList = () => { const id = places.now() === 'move' ? 'train' : places.now(); if (facts.isOpen()) { closeCard(); views?.closed(); } else { places.open(id); toList(id); } };
sheet = createSheet({
  paged, list: toPlaceList, before: () => views!.before(), back: () => views!.back(), shutKey: () => { viewUI.shut(); },
  title() { const p = facts.part(); if (p) return partName(p); const place = placeName(places.now()); return paged() && (places.now() === 'lines' ? LBY[S.primary!]?.name : [...document.querySelectorAll('[role=tabpanel]:not([hidden]) h2')].find(e => !e.closest('[hidden]') && e.textContent !== place)?.textContent) || place; },
  lit: () => !!(S.mus && !S.mus.quiet || S.train || S.nerve && !S.nerve.layer || S.solo.size || S.primary && linesOn()), over: rail.open,
  clear() { if (facts.isOpen()) { facts.hide(); views!.closed(); } restFigure(); wholeFigure(true); if (paged()) toPlaceList(); atStart(); announce('The whole figure'); },
  cover(right, bottom, ms) { setCovered(right, bottom); if (V) V.leave(right, bottom, ms); }, rested() { covers.renew(); V?.request(); }, moved(from) { if (from === 'low' && sheet?.state().at !== 'low') rail.shut(); if (V && ALLP.length && wasSent()) sent!.again?.(); },
});
linesUI.list(); linesUI.page();
if (V) boot(); // first, so that the downloads run during what follows
setTimeout(() => {
  trainUI = initTrain(api, { lines: LBY, selectTab: openPlace, closeCard, page: ex => moveUI?.open(ex) });
  nerveUI = initNerves(api, {
    body: $('#nv-body'), selectTab: openPlace, showStage: trainUI.showStage, openMovement: ex => moveUI?.open(ex),
    figure: { show(v) { if (v) showNerves(v); else takeNervesOff(); }, shown: () => S.nerve, preview: ms => lightParts(ms ? MUSP.filter(p => ms.includes(p.row)) : []) },
    alone() { makeRoom(); welcome.dismiss(); caption.hide(); if (S.solo.size) S.solo.clear(); wholeFigure(false); },
    linesOf: m => LINES.filter(l => L3D[l.id].hl.some(i => MUSP[i]?.row === m)), musclesOn: l => [...new Set(L3D[l.id].hl.map(i => MUSP[i]?.row).filter(Boolean))],
    seen: id => views?.seen({ kind: 'nerve', id }), seenLevel: id => views?.seen({ kind: 'level', id }), star: id => views!.star({ kind: 'nerve', id }),
  });
  const nerves = nerveUI.atWork;
  sessionUI = initSession(api, { lines: LINES, train: trainUI, selectTab: openPlace, nerves });
  moveUI = initMovement(api, { lines: LINES, lines3d: L3D as unknown as Record<string, Line3D>, train: trainUI, selectTab: openPlace, sessionButton: sessionUI.button, nerves });
  searchUI = initSearch(api, { lines: LINES, movement: moveUI, open: openFound });
  learnUI = initLearn(api, { lines: LINES, train: trainUI, muscleText: k => (MUS[k] || ['', ''])[1] });
  linesUI.page(); sheet!.arrange();
  views?.start();
});
