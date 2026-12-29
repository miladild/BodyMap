// The nerve layer (src/nerve/render.ts) on a small made-up set of courses: tubes that follow the course, taper, face outwards, join their trunk and
// are mirrored once, end in their muscle with a knob; what is lit from a muscle or a nerve up to the spinal cord, what is dimmed and hovered; what is drawn and when; and picking by part id. The shaders themselves are compiled by
// shaders.check.mjs. The real courses are held against the model by the checks of their own agents; when they are there, they are built here too.
import { existsSync, readFileSync } from 'node:fs';
import { bundle, need, report, src } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';

export const name = 'nerve-render';

// right side of the body: x below 0. Shapes like the real ones, places only roughly.
// One branch starts 2 mm beside its trunk: it has to be drawn onto it.
const FIXTURE = { courses: {
  'spinal-cord-thoracolumbar': { paths: [{ points: [[0, 1.42, 0.02], [0, 1.3, 0], [0, 1.15, 0.01], [0, 1.02, 0.03]], r0: 0.005, r1: 0.003, to: '' }] },
  tibial: { paths: [{ points: [[-0.085, 0.55, 0], [-0.082, 0.45, -0.005], [-0.08, 0.3, 0], [-0.07, 0.1, 0.01]], r0: 0.003, r1: 0.002, to: '' }, { points: [[-0.082, 0.45, -0.005], [-0.07, 0.42, -0.02], [-0.065, 0.38, -0.03]], r0: 0.0014, r1: 0.0008, to: 'Gastrocnemius' }] },
  'common-fibular': { paths: [{ points: [[-0.085, 0.55, 0], [-0.1, 0.5, 0], [-0.118, 0.45, 0.005]], r0: 0.0025, r1: 0.0018, to: '' }] },
  sciatic: { paths: [{ points: [[-0.05, 0.94, -0.02], [-0.08, 0.86, -0.04], [-0.085, 0.7, -0.02], [-0.085, 0.55, 0]], r0: 0.0045, r1: 0.0035, to: '' }, { points: [[-0.0832, 0.7, -0.0205], [-0.07, 0.66, -0.03], [-0.065, 0.6, -0.03]], r0: 0.0015, r1: 0.0008, to: 'Semitendinosus' }] },
  'sacral-plexus': { paths: [{ points: [[0, 1.03, 0.03], [-0.02, 1.0, 0.01], [-0.05, 0.94, -0.02]], r0: 0.003, r1: 0.004, to: '' }, { points: [[0, 1.05, 0.026], [-0.03, 1.0, 0.0], [-0.05, 0.945, -0.018]], r0: 0.002, r1: 0.002, to: '' }] },
  femoral: { paths: [{ points: [[-0.05, 1.05, 0.05], [-0.08, 0.92, 0.08], [-0.09, 0.8, 0.07]], r0: 0.003, r1: 0.0015, to: '' }] },
} };
const FROM = { tibial: 'sciatic', 'common-fibular': 'sciatic', sciatic: 'sacral-plexus', 'sacral-plexus': 'spinal-cord-thoracolumbar', femoral: 'lumbar-plexus', 'lumbar-plexus': 'spinal-cord-thoracolumbar' };
const parentOf = (id) => FROM[id] || undefined;
const sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The rings of one path as in the courses: centre, radius, distance along; knob: they belong to the mark at its end. */
function ringsOf(t, p, RADIUS, RUN, female) {
  const pos = female ? t.positionF : t.position;
  return Array.from({ length: p.rings }, (_, i) => {
    const v = p.at[0] + i * p.sides, c = [0, 1, 2].map((k) => { let s = 0; for (let j = 0; j < p.sides; j++) s += pos[(v + j) * 3 + k]; return s / p.sides; });
    return { c, s: t.aTis[v * 4 + 2] / 65535 * RUN, r: t.aTis[v * 4] / 65535 * RADIUS, knob: t.aPath[v * 2 + 1] === 1, v };
  });
}
const rings = (t, id, RADIUS, RUN, female) => t.paths.filter((p) => p.id === id).map((p) => ringsOf(t, p, RADIUS, RUN, female));

function tubes(lib, files, up, bad, own) {
  const { RADIUS, RUN } = lib, t0 = process.hrtime.bigint(), t = lib.buildNerves(files, { parentOf: up, gid: lib.NERVE_GID, room: lib.NERVE_IDS, warp: (x, y) => [x * 0.05, y * -0.045, 0] }), ms = Number(process.hrtime.bigint() - t0) / 1e6;
  const nv = t.position.length / 3; for (const [k, n] of Object.entries({ position: 3, positionF: 3, normal: 4, normalF: 4, aPart: 1, aTis: 4, aPath: 2 })) need(t[k].length === nv * n, `${k} has ${t[k].length} values for ${nv} vertices`);
  for (const k of ['position', 'positionF']) need(t[k].every((v) => Number.isFinite(v) && Math.abs(v) < 2.2), `${k}: a vertex is not a place`);
  need(t.index.every((i) => i < nv), 'an index has no vertex');
  const at = (a, i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]], nor = (a, i) => [a[i * 4] / 32767, a[i * 4 + 1] / 32767, a[i * 4 + 2] / 32767]; let next = 0, inward = 0, faces = 0;
  t.parts.forEach((p, i) => { need(p.gid === lib.NERVE_GID + i, 'part ids have a gap'); need(p.io === next && p.nf > 0, 'the coarse lists do not follow each other'); next += p.nf * 3; });
  t.parts.forEach((p) => { need(p.fineIo === next && p.fineNf > p.nf, 'the fine lists do not follow each other'); next += p.fineNf * 3; }); need(next === t.index.length, 'indices are left over');
  for (let i = 0; i < nv; i++) for (const n of [t.normal, t.normalF]) { const l = len(nor(n, i)); if (!(Math.abs(l - 1) < 0.001)) bad.push(`a normal is ${l} long`); }
  for (const p of t.parts) for (const [io, nf] of [[p.io, p.nf], [p.fineIo, p.fineNf]]) for (let i = io; i < io + nf * 3; i += 3) {
    const [a, b, c] = t.index.slice(i, i + 3); if (t.aPart[a] !== p.gid) bad.push(`${p.id}: a triangle belongs to another part`);
    for (const [pos, n, box] of [[t.position, t.normal, p.b], [t.positionF, t.normalF, p.bf]]) { const x = at(pos, a), f = cross(sub(at(pos, b), x), sub(at(pos, c), x)), l = len(f); for (let k = 0; k < 3; k++) if (x[k] < box[k] - 1e-6 || x[k] > box[k + 3] + 1e-6) bad.push(`${p.id}: a vertex is outside the bounds`); if (l > 1e-10) { faces++; if (dot(f, [0, 1, 2].map((k) => nor(n, a)[k] + nor(n, b)[k] + nor(n, c)[k])) <= 0) inward++; } }
  }
  if (inward > faces * 0.004) bad.push(`${inward} of ${faces} triangles face inwards`);
  // every vertex names its path and side, in whole rings
  t.paths.forEach((p, i) => p.at.forEach((at, flip) => { if (at < 0) return; const n = p.rings * p.sides; for (const v of [at, at + n - 1]) if (t.aPath[v * 2] !== i * 2 + flip) bad.push(`${p.id}: a vertex names another path`); if (p.rings % 2 === 0 || p.sides % 2) bad.push(`${p.id}: the coarse triangles do not reach its end`); }));
  need(t.paths.reduce((s, p) => s + p.rings * p.sides * p.at.filter((v) => v >= 0).length, 0) === nv, 'vertices without a path');
  // both sides alike, midline once
  for (const id of new Set(t.parts.map((p) => p.id))) {
    const ps = t.parts.filter((p) => p.id === id), [a, b] = ps; if (ps.length === 1) { if (a.side !== 'C') bad.push(`${id}: only one side`); continue; }
    if (ps.length !== 2 || [a, b].map((p) => p.side).sort().join('') !== 'LR') { bad.push(`${id}: ${ps.length} parts`); continue; }
    for (const p of ps) { const x = (p.b[0] + p.b[3]) / 2; if (p.side === 'R' ? x > 0.001 : x < -0.001) bad.push(`${id}: the ${p.side} part lies on the other side`); }
    if (!a.mid && a.b.some((v, k) => Math.abs((k === 0 ? -b.b[3] : k === 3 ? -b.b[0] : b.b[k]) - v) > 1e-6)) bad.push(`${id}: the sides differ`);
  }
  // the tube goes through the course, thins from r0 to r1, and starts inside the nerve it leaves
  let furthest = 0;
  for (const f of files) for (const [id, { paths }] of Object.entries(f.courses)) {
    const p = t.parts.find((x) => x.id === id); if (!p) { bad.push(`${id}: not drawn`); continue; } const all = rings(t, id, RADIUS, RUN), lines = all.flat();
    for (const path of paths) path.points.slice(1, -1).forEach((q) => { let d = Infinity; for (const line of all) for (let i = 1; i < line.length; i++) { const a = line[i - 1].c, ab = sub(line[i].c, a), k = Math.max(0, Math.min(1, dot(sub(q, a), ab) / (dot(ab, ab) || 1))); d = Math.min(d, len(sub(q, a.map((v, j) => v + ab[j] * k)))); } furthest = Math.max(furthest, d); if (d > 0.0015) bad.push(`${id}: runs ${(d * 1000).toFixed(1)} mm beside a point of its course`); });
    if (own) { need(all.length === paths.length, `${id}: ${all.length} tubes for ${paths.length} paths`); all.forEach((line, i) => { const tube = line.filter((q) => !q.knob), r = tube[Math.floor(tube.length * 0.7)].r, { r0, r1 } = paths[i]; if (r < Math.min(r0, r1) - 1e-5 || r > Math.max(r0, r1) + 1e-5) bad.push(`${id}: ${r} thick between ${r0} and ${r1}`); }); }
    if (lines.some((q) => q.r > RADIUS)) bad.push(`${id}: too thick`);
    // a branch to a muscle ends with the knob, and nothing else does; the knob is thicker than the branch, but stays small
    t.paths.filter((x) => x.id === id).forEach((x, i) => { const k = all[i].filter((q) => q.knob); if (x.knob !== k.length > 0 || (x.knob && !x.to)) bad.push(`${id}: a knob where no branch ends in a muscle, or none where one does`); if (x.knob) { const end = all[i].findLast((q) => !q.knob); if (k.length !== 4 || !(k[0].r > end.r && k[0].r <= 0.0016 + 1e-6) || len(sub(k[3].c, end.c)) > 0.0032) bad.push(`${id}: the knob at ${x.to} is ${k[0].r} thick on a branch of ${end.r}`); } });
  }
  return { t, ms, furthest, at };
}

export async function run() {
  const gl = fakeGL(), page = fakePage({ gl }); // before the app's modules, which look at the window
  const lib = await bundle(`export * as THREE from 'three'; export * from './nerve/render'; export { buildNerves, litPaths, smoothCourse, warpFrom, above, RADIUS, RUN } from './nerve/render-path'; export { createViewer } from './viewer'; export { makeShared } from './materials'; export { PartMesh } from './render/part-mesh'; export { drawsPart, PASS } from './render/ranges';`), { THREE } = lib, bad = [];
  const { t, furthest } = tubes(lib, [FIXTURE], parentOf, bad, true), partOf = (id, side) => t.parts.find((p) => p.id === id && (!side || p.side === side)), lines = (id, f) => rings(t, id, lib.RADIUS, lib.RUN, f);
  need(t.parts.length === 11, `${t.parts.length} parts instead of 11`);
  // joins: on the middle of the trunk (both figures), no thicker than it, and turning away gently
  for (const [what, line, trunk, f] of [false, true].flatMap((f) => [['branch of the sciatic nerve', lines('sciatic', f)[1], lines('sciatic', f)[0], f], ['branch of the tibial nerve', lines('tibial', f)[1], lines('tibial', f)[0], f], ['tibial nerve', lines('tibial', f)[0], lines('sciatic', f)[0], f], ['common fibular nerve', lines('common-fibular', f)[0], lines('sciatic', f)[0], f]])) {
    let best = { d: Infinity }; for (let i = 1; i < trunk.length; i++) { const a = trunk[i - 1].c, ab = sub(trunk[i].c, a), k = Math.max(0, Math.min(1, dot(sub(line[0].c, a), ab) / (dot(ab, ab) || 1))), d = len(sub(line[0].c, a.map((v, j) => v + ab[j] * k))); if (d < best.d && len(ab) > 1e-4) best = { d, r: Math.max(trunk[i - 1].r, trunk[i].r), dir: ab.map((v) => v / len(ab)) }; }
    const go = sub(line[2].c, line[0].c), turn = Math.acos(Math.min(1, Math.abs(dot(go, best.dir)) / len(go))) * 180 / Math.PI, who = `${what}, ${f ? 'female' : 'male'}`;
    if (best.d > 0.0004) bad.push(`${who}: starts ${(best.d * 1000).toFixed(2)} mm off the middle of its trunk`); if (line[0].r > best.r * 1.02) bad.push(`${who}: thicker than its trunk`); if (turn > 30) bad.push(`${who}: leaves at ${turn.toFixed(0)} degrees`);
  }
  // the way from a muscle to the spinal cord: its branch, the nerve as far as the branch leaves it, and so on
  const lit = (ids, to) => { const l = lib.litPaths(t.paths, new Set(ids), to && new Set(to), parentOf), show = (m) => Object.fromEntries([...m].map(([i, s]) => { const p = t.paths[i], n = t.paths.filter((x, k) => x.id === p.id && k < i).length; return [`${p.id} ${n}`, s === Infinity ? 'all' : Math.round(s / p.whole * 10) / 10]; }).sort()); return JSON.stringify([show(l.chosen), show(l.way)]); }, way = (what, got, want) => { const sorted = JSON.stringify(want.map((o) => Object.fromEntries(Object.entries(o).sort()))); if (got !== sorted) bad.push(`${what}: ${got} instead of ${sorted}`); };
  const roots = { 'sacral-plexus 0': 1, 'sacral-plexus 1': 'all', 'spinal-cord-thoracolumbar 0': 1 };
  way('gastrocnemius', lit(['tibial'], ['Gastrocnemius']), [{ 'tibial 0': 0.2, 'tibial 1': 'all' }, { 'sciatic 0': 1, ...roots }]);
  way('semitendinosus', lit(['sciatic'], ['Semitendinosus']), [{ 'sciatic 0': 0.6, 'sciatic 1': 'all' }, roots]);
  way('a nerve as a whole', lit(['tibial']), [{ 'tibial 0': 'all', 'tibial 1': 'all' }, { 'sciatic 0': 1, ...roots }]);
  way('a muscle without a branch', lit(['sciatic'], ['Nothing']), [{ 'sciatic 0': 'all', 'sciatic 1': 'all' }, roots]);
  way('a second nerve that has no branch to the muscle', lit(['tibial', 'common-fibular'], ['Gastrocnemius']), [{ 'tibial 0': 0.2, 'tibial 1': 'all' }, { 'sciatic 0': 1, ...roots }]);
  way('a nerve that does not touch the one it comes from', lit(['femoral']), [{ 'femoral 0': 'all' }, { 'spinal-cord-thoracolumbar 0': 'all' }]);
  // odd courses must not break the layer
  const odd = lib.buildNerves([{ courses: { a: { paths: [{ points: [[-0.1, 1, 0]], r0: 0.002, r1: 0.001 }, { points: [[-0.1, 1, 0], [-0.1, 1, 0], [-0.1, 0.9, 0]], r0: 0.002, r1: 0.001 }] }, b: { paths: [] }, c: { paths: [{ points: [[-0.1, 1, 0], [-0.1, 1.002, 0]], r0: 0.002, r1: 0.002 }] } } }], { parentOf: (id) => ({ a: 'c', c: 'a' })[id], gid: 768, room: 232 });
  need(odd.parts.length === 4 && odd.position.every(Number.isFinite), 'courses with one point, a point twice or parents in a circle are not handled'); need(!lib.buildNerves([], { parentOf, gid: 768, room: 232 }).parts.length, 'no courses');
  report(bad);

  // part ids that nothing else uses
  const packs = ['muscles', 'bones'].map((k) => JSON.parse(readFileSync(src('..', 'dist', k + '.json'), 'utf8')).meta.length); need(packs[0] <= 512 && 512 + packs[1] <= lib.NERVE_GID && lib.NERVE_GID + lib.NERVE_IDS <= 1000, `the part ids of the nerves overlap others: ${packs}`);

  // ---- the layer on the app's viewer, with a context that draws nothing ----
  const W = 1024, sd = new Uint8Array(W * 8), tex = (a) => new THREE.DataTexture(a, W, 2), shared = lib.makeShared(tex(sd), tex(new Uint8Array(W * 8))); let object = null; const draws = [];
  gl.drawElements = (_m, count, type, offset) => { draws.push({ object, count, offset }); };
  const V = lib.createViewer(page.canvas), direct = V.renderer.renderBufferDirect; V.renderer.renderBufferDirect = (c, s, g, m, o, x) => { object = o; direct.call(V.renderer, c, s, g, m, o, x); };
  let asked = 0; const layer = lib.createNerveLayer({ courses: [FIXTURE], parentOf, shared, state: sd, width: W, request: () => { asked++; V.request(); } });
  V.scene.add(layer.object); V.pickScene.add(layer.pickObject); const near = new THREE.Scene(); near.add(layer.contactObject);
  V.camera.position.set(0, 0.9, 4); V.controls.target.set(0, 0.9, 0); V.controls.update();
  const rest = async () => { let n = 0; while (page.waiting && n < 400) { await page.frame(); n++; } need(n < 400, 'the page never comes to rest'); draws.length = 0; };
  const shoot = () => { draws.length = 0; V.renderer.render(V.scene, V.camera); return draws.filter((d) => d.object.isMesh && d.object !== V.floor); }, byte = (id, side, k, row = 0) => sd[(partOf(id, side).gid + row * W) * 4 + k];
  await rest(); need(!layer.visible && !asked && !shoot().length && V.pick(450, 350) === -1, 'the layer is not off at the start');
  layer.setVisible(true); need(asked === 1 && page.waiting === 1, 'switching on does not ask for one frame'); await rest(); layer.setVisible(true); layer.highlight(null); layer.hover(-1); layer.hover(3); need(asked === 1 && !page.waiting, 'a call that changes nothing asks for a frame');
  let d = shoot(); need(d.length === 2, `the whole figure takes ${d.length} draw calls instead of 2`); need(d[0].object.material.depthFunc === THREE.GreaterDepth && d[1].object === layer.object, 'the trace is not drawn before the nerves'); need(d[0].count === d[1].count && d[1].count === t.parts.reduce((s, p) => s + p.nf * 3, 0), 'not all nerves are drawn, or not from the coarse triangles');
  for (const p of gl.programs.filter((x) => /uLights/.test(x.vs))) for (const [, a] of p.vs.matchAll(/^\s*(?:attribute|in) \w+ (a[A-Z]\w+)/gm)) need(layer.object.geometry.attributes[a], `the shader reads ${a}, which the nerves do not have`);
  need(gl.programs.some((x) => /uLights/.test(x.vs)), 'no shader reads what is lit');
  const px = layer.object.material.userData.pixel.value, real = 2 * Math.tan(V.camera.fov * Math.PI / 360) / 700; need(Math.abs(px / real - 1) < 1e-6, `a pixel is taken for ${px}, not ${real}`);
  // close up: the fine triangles
  V.camera.position.set(-0.085, 0.7, -0.35); V.controls.target.set(-0.085, 0.7, 0); V.controls.update(); d = shoot(); need(d.some((x) => x.object === layer.object && x.offset / 4 >= partOf('sciatic', 'R').fineIo), 'close up the fine triangles are not used');
  need(layer.object.material.transparent === false && layer.object.renderOrder < 1 && layer.object.renderOrder > 0, 'the nerves have to be drawn after the solid parts and before the see-through ones');

  // emphasis: chosen, its way to the cord (over a parent without a course), the rest dimmed
  const { image } = layer.object.material.userData.lights, texel = (i, flip) => [0, 1, 2].map((k) => image.data[(i * 2 + flip) * 4 + k]); need(image.width === 256, 'the shader reads another width');
  const kind = ([on, , dim]) => on === 1 ? 'chosen' : on ? 'way' : dim ? 'dim' : 'plain', first = (id) => t.paths.findIndex((p) => p.id === id), on = (id, flip = 0) => kind(texel(first(id), flip));
  const look = () => Object.fromEntries(layer.ids.map((id) => [id, on(id)])), same = (a, b, what) => need(JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort()), `${what}: ${JSON.stringify(a)}`);
  layer.highlight(['tibial']); same(look(), { tibial: 'chosen', sciatic: 'way', 'sacral-plexus': 'way', 'spinal-cord-thoracolumbar': 'way', 'common-fibular': 'dim', femoral: 'dim' }, 'tibial nerve');
  layer.highlight(['femoral']); need(look()['spinal-cord-thoracolumbar'] === 'way' && look().sciatic === 'dim', 'the way of the femoral nerve is wrong');
  layer.highlight(['tibial'], 'L'); need(on('tibial', 1) === 'chosen' && on('tibial', 0) === 'dim' && on('spinal-cord-thoracolumbar') === 'way', 'one side alone is not lit');
  layer.highlight(['tibial'], null, ['Gastrocnemius']); { const [, far] = texel(first('tibial'), 0), all = t.paths[first('tibial')].whole; need(on('tibial') === 'chosen' && far > 0.08 && far < 0.13 && all > 0.4, `the nerve is lit for ${far} m of ${all}, further than to the branch`); const [a, b] = layer.course('tibial')[0], s = t.aTis[b * 4 + 2] / 65535 * lib.RUN; need(a === t.paths[first('tibial')].at[0] && s > 0.05 && s <= far + 1e-4, 'the name of the nerve points at a part that is not lit'); }
  { const n = asked; layer.highlight(['tibial'], null, ['Gastrocnemius']); need(asked === n, 'the same light again asks for a frame'); }
  const g0 = partOf('tibial', 'L').gid; layer.highlight(['not-a-nerve']); need(Object.values(look()).every((x) => x === 'plain'), 'an unknown nerve dims the others'); layer.highlight(null);
  layer.highlight([]); need(Object.values(look()).every((x) => x !== 'plain' && x !== 'chosen' && x !== 'way'), 'an empty list, a bone in front, does not dim every nerve'); layer.highlight(null); need(Object.values(look()).every((x) => x === 'plain'), 'null does not light them all again');
  // hover and picking
  layer.hover(g0); need(sd[g0 * 4 + 3] === 200, 'hover does not glow'); layer.hover(-1); need(sd[g0 * 4 + 3] === 0, 'the glow stays'); need(JSON.stringify(layer.nerveAt(g0)) === '{"id":"tibial","side":"L"}' && layer.nerveAt(5) === null && layer.nerveAt(-1) === null, 'nerveAt is wrong');
  const fs = gl.programs.find((p) => /uReach/.test(p.vs)); await rest(); V.camera.position.set(0, 0.9, 4); V.controls.target.set(0, 0.9, 0); V.controls.update(); V.camera.updateMatrixWorld();
  const spot = new THREE.Vector3(0.081, 0.38, 0).project(V.camera); gl.readPixels = (_x, _y, _w, _h, _f, _t, out) => { const id = g0 + 1; out[0] = id % 256; out[1] = Math.floor(id / 256); };
  draws.length = 0; const got = V.pick((spot.x * 0.5 + 0.5) * 900 + 4, (-spot.y * 0.5 + 0.5) * 700); need(layer.nerveAt(got)?.id === 'tibial', `V.pick gives ${got}`); need(draws.length && draws.every((x) => x.object === layer.pickObject), 'the pick pass does not draw the nerve, although it is less than 5 pixels away');
  need(Math.abs(layer.pickObject.material.userData.pixel.value / real - 1) < 1e-6, 'the pick pass takes pixels for another size'); need(V.pick(20, 20) === -1, 'a nerve is picked in the empty corner');
  // bounds, off again, gone
  const box = layer.box(['tibial'], 0, 'R'); need(box.max.x < 0 && box.min.y < 0.11 && box.max.y > 0.54, 'the box of a nerve is wrong'); need(layer.box(['nothing'], 0).isEmpty(), 'the box of no nerve is not empty');
  for (const p of t.parts) for (const pass of Object.values(lib.PASS)) need(lib.drawsPart(sd, W, p.gid, pass) === [0, 3, 4].includes(pass), 'a visible nerve is in the wrong passes');
  layer.setVisible(false); need(!shoot().length && V.pick((spot.x * 0.5 + 0.5) * 900, (-spot.y * 0.5 + 0.5) * 700) === -1, 'something is left when it is off');
  layer.setVisible(true); layer.dispose(); await rest(); need(!shoot().length && !layer.object.parent && !layer.pickObject.parent && !near.children.length, 'something is left after dispose'); need(!fs || fs.vs.includes('aPart + 1.0'), 'the pick shader does not write the part id');

  need(layer.course('nothing').length === 0, 'the course of no nerve is not empty');

  // the real courses, once they are there
  const files = ['upper', 'lower'].filter((k) => existsSync(src('nerve', `courses-${k}.json`))).map((k) => JSON.parse(readFileSync(src('nerve', `courses-${k}.json`), 'utf8'))); if (!files.length) return `${t.parts.length} parts of 6 made-up nerves, at most ${(furthest * 1000).toFixed(1)} mm beside the course, 2 draw calls; the real courses are not there yet`;
  const from = Object.assign({}, ...['upper', 'lower'].filter((k) => existsSync(src('nerve', `nerves-${k}.json`))).map((k) => Object.fromEntries(Object.entries(JSON.parse(readFileSync(src('nerve', `nerves-${k}.json`), 'utf8')).nerves).map(([id, n]) => [id, n.from]))));
  const up = (id) => from[id] || undefined, all = tubes(lib, files, up, bad, false), { paths, position } = all.t;
  // no loose ends: from every muscular branch the drawn nerves lead to the spinal cord without a hole, or to where a cranial nerve begins
  const has = new Set(paths.map((p) => p.id)), end = (id) => { let at = id; for (let y = id; y; y = up(y)) at = y; return at; }, cord = (i) => paths[i].id.startsWith('spinal-cord');
  const reach = (i, seen = new Set()) => { if (seen.has(i)) return seen; seen.add(i); for (const l of [...paths[i].up, ...paths[i].fed]) reach(l.path, seen); return seen; };
  paths.forEach((p, i) => { if (!cord(i) && has.has(end(p.id)) && end(p.id).startsWith('spinal-cord') && ![...reach(i)].some(cord)) bad.push(`${p.id}${p.to && ' to ' + p.to}: does not touch what it comes from`); if (p.to && p.id !== p.to && !p.up.length && paths.findIndex((x) => x.id === p.id) !== i) bad.push(`${p.id} to ${p.to}: begins beside its nerve`); });
  // modest: one draw for the whole figure, and no more triangles than a phone draws with ease
  const coarse = all.t.parts.reduce((s, p) => s + p.nf, 0); if (coarse > 120000) bad.push(`${coarse} triangles for the nerves of the whole figure`); if (paths.length * 2 > 65535) bad.push('too many paths for their numbers');
  report(bad); return `${all.t.parts.length} parts, ${paths.length} paths, ${paths.filter((p) => p.knob).length} end in a muscle, all joined; ${position.length / 3} vertices, ${coarse} triangles from afar, built in ${all.ms.toFixed(0)} ms, at most ${(all.furthest * 1000).toFixed(1)} mm beside the course`;
}
