// Navigation (src/nav) with the real body data: the pivot never moves the picture, zoom keeps the point under the pointer, the view cannot
// lose the figure and always comes to rest, every muscle lies in a sensible map region, region views show their region, and the buttons
// keep clear of the other things in the viewport. Then the same through the real viewer and three.js controls, on the fake page.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, need, read, report, root } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';

export const name = 'nav';
const sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
let seed = 7; const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; }; // the same numbers on every run

/** Distance along a ray to the first triangle: the exact answer that surface() estimates from vertices. */
function firstTriangle(packs, m, eye, dir) {
  let best = Infinity;
  for (const { parts, position: a, positionF: f, index } of packs) for (const p of parts) {
    const c = p.b.map((v, k) => v + (p.bf[k] - v) * m), mid = [0, 1, 2].map((k) => (c[k] + c[k + 3]) / 2 - eye[k]), t0 = dot(mid, dir); if (dot(mid, mid) - t0 * t0 > ((c[3] - c[0]) ** 2 + (c[4] - c[1]) ** 2 + (c[5] - c[2]) ** 2) / 4) continue; // the ray misses its bounding sphere
    const P = (i) => [0, 1, 2].map((k) => a[i * 3 + k] + (f[i * 3 + k] - a[i * 3 + k]) * m);
    for (let i = p.io; i < p.io + p.nf * 3; i += 3) {
      const A = P(index[i]), e1 = sub(P(index[i + 1]), A), e2 = sub(P(index[i + 2]), A), h = [dir[1] * e2[2] - dir[2] * e2[1], dir[2] * e2[0] - dir[0] * e2[2], dir[0] * e2[1] - dir[1] * e2[0]], d = dot(e1, h); if (Math.abs(d) < 1e-14) continue;
      const s = sub(eye, A), u = dot(s, h) / d; if (u < 0 || u > 1) continue; const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = dot(dir, q) / d; if (v < 0 || u + v > 1) continue;
      const t = dot(e2, q) / d; if (t > 0.02 && t < best) best = t;
    }
  }
  return best;
}

function pure(N, packs, parts, bad) {
  const lens = { fov: 28, aspect: 1.6 }, MIN = 0.16, MAX = 7.5, poses = Array.from({ length: 300 }, () => N.orbit([rnd(-0.3, 0.3), rnd(0, 1.6), rnd(-0.02, 0.2)], rnd(-Math.PI, Math.PI), rnd(-0.5, 1), Math.exp(rnd(Math.log(0.2), Math.log(5)))));
  const onScreen = (p, at, l = lens) => { const [r, u, f] = N.axes(p), v = sub(at, p.eye), z = dot(v, f), t = N.half(l); return [dot(v, r) / z / t / l.aspect, dot(v, u) / z / t, z]; };
  const same = (a, b, eps) => len(sub(a, b)) < eps;

  // pivot
  let hits = 0, good = 0, deep = 0; const t0 = process.hrtime.bigint();
  const depths = poses.map((p) => N.pivotDepth(parts, 0, p)); const each = Number(process.hrtime.bigint() - t0) / 1e6 / poses.length;
  poses.forEach((p, i) => {
    const q = N.retarget(p, depths[i], MIN, MAX);
    if (!same(p.eye, q.eye, 1e-12) || !same(N.forward(p), N.forward(q), 1e-9)) bad.push(`retarget moved the picture (pose ${i})`);
    if (N.distance(q) < MIN - 1e-9 || N.distance(q) > MAX + 1e-9) bad.push(`retarget left the distance limits: ${N.distance(q)}`);
  });
  for (const m of [0, 1]) for (const p of poses.slice(0, 20)) { // against real triangles
    const s = N.surface(parts, m, p.eye, N.forward(p)), t = firstTriangle([packs.muscles, packs.bones], m, p.eye, N.forward(p));
    if (t < Infinity) { hits++; if (!s) bad.push('surface() misses the body where a triangle is hit'); else { good += Math.abs(s.front - t) < 0.03; deep = Math.max(deep, s.front - t); } }
  }
  need(hits > 12, `only ${hits} of 40 test rays hit the body`); if (deep > 0.02 || good < hits * 0.8) bad.push(`surface() is up to ${(deep * 1000).toFixed(0)} mm too deep and within 30 mm for only ${good} of ${hits} rays`); // it may stop at an edge the ray just misses
  // zoom
  poses.forEach((p, i) => {
    const dir = N.rayThrough(p, lens, rnd(-0.8, 0.8), rnd(-0.8, 0.8)), at = p.eye.map((v, k) => v + dir[k] * N.distance(p) * rnd(0.6, 1.4)), k = rnd(0.5, 1.6), q = N.zoomAbout(p, at, k, MIN, MAX);
    const a = onScreen(p, at), b = onScreen(q, at); if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6) bad.push(`zoom moved the point under the pointer (pose ${i})`);
    if (!same(N.forward(p), N.forward(q), 1e-9)) bad.push(`zoom turned the camera (pose ${i})`);
    if (N.distance(q) < MIN - 1e-9 || N.distance(q) > MAX + 1e-9 || len(sub(at, q.eye)) < Math.min(0.1, len(sub(at, p.eye))) - 1e-9) bad.push(`zoom left its limits (pose ${i})`);
  });
  // soft edge: from far off, step by step as in the frame hook
  let most = 0;
  for (const aspect of [0.6, 1.6]) for (let i = 0; i < 60; i++) {
    const l = { fov: 28, aspect }, m = i % 2; const [r, u, f] = N.axes(poses[i]), x = rnd(-1, 1), y = rnd(-1, 1); let p = N.move(poses[i], r.map((v, k) => v * x + u[k] * y)), n = 0; // moving is always in the picture plane
    for (; n < 300; n++) { const by = N.strayed(p, parts, m, l), s = len(by); if (s < 1e-4) break; p = N.move(p, by.map((v) => v * (s < 0.001 ? 1 : 0.14))); }
    most = Math.max(most, n); if (n === 300) { bad.push(`the view never comes to rest after straying (${i}, aspect ${aspect})`); continue; }
    if (!same(f, N.forward(p), 1e-9)) bad.push('coming back turned the camera');
    const [ex, ey, ez] = p.eye; if (Math.abs(ex) < 0.33 && ey < 1.66 && ez > -0.04 && ez < 0.24) continue; // a camera inside the figure
    if (!parts.some((q) => { const b = q.b.map((v, k) => v + (q.bf[k] - v) * m), [x, y, z] = onScreen(p, [0, 1, 2].map((k) => Math.max(b[k], Math.min(b[k + 3], p.target[k]))), l); return z > 0 && Math.abs(x) < 1 && Math.abs(y) < 1; })) bad.push(`the figure is out of the picture (${i}, aspect ${aspect})`);
  }
  // a view that is fine is left alone
  for (const m of [0, 1]) { const w = N.wholeBody(lens, m); for (const k of Object.values(N.PRESETS)) if (len(N.strayed(N.orbit([0, w.y, 0], k * Math.PI / 180, 0.03, w.d), parts, m, lens)) > 1e-6) bad.push(`the whole-body view at ${k} degrees counts as astray`); }
  if (!(N.turnSpeed(0.2) < N.turnSpeed(1) && N.turnSpeed(1) < N.turnSpeed(4))) bad.push('turning is not slower close up');

  // regions: where may a muscle of each REGION of the Muscles tab be
  const OK = { 'Head & neck': ['head', 'upperBack', 'shoulder', 'chest'], 'Shoulder & arm': ['shoulder', 'upperArm', 'forearm', 'chest', 'upperBack'], 'Forearm & hand': ['forearm', 'upperArm'], 'Chest & abdomen': ['chest', 'abdomen', 'upperBack', 'lowerBack', 'shoulder', 'hip'],
    Back: ['upperBack', 'lowerBack', 'shoulder', 'head', 'chest', 'abdomen', 'hip'], 'Hip & glute': ['hip', 'thigh', 'abdomen', 'lowerBack'], Thigh: ['thigh', 'hip', 'knee'], 'Leg & foot': ['lowerLeg', 'foot', 'knee'] };
  const used = new Set(); let count = 0;
  for (const p of packs.muscles.parts) for (const m of [0, 1]) for (const back of [false, true]) {
    const s = N.regionAt(m ? p.cf : p.c, m, back); used.add((back ? 'b' : 'f') + s.base); count++;
    if (!OK[N.REGION[p.k]]?.includes(s.base)) bad.push(`${p.n} (${N.REGION[p.k]}) is in the map region ${s.base}`);
    if (s.side !== 'C' && p.s !== 'C' && s.side !== p.s) bad.push(`${p.n} ${p.s} is in ${N.regionName(s)}`);
  }
  for (const back of [false, true]) for (const s of N.regionsOf(back)) {
    if (!used.has((back ? 'b' : 'f') + s.base)) bad.push(`no muscle is in the region ${s.base}`);
    for (const x of ['m', 'f']) if (!/^M-?\d+ \d+l[-\d ]+z$/.test(N.MAP[x][back ? 'back' : 'front'][s.base] ?? '')) bad.push(`no outline for ${s.base} (${x}, ${back ? 'back' : 'front'})`);
    for (const m of [0, 1]) for (const aspect of [0.7, 1.35, 1.65]) { // its view: in the picture, from the right side, and the map then marks the same region
      const l = { fov: 28, aspect }, v = N.regionView(s, back, m, l), b = N.regionBox(s.base, m), sx = s.side === 'R' ? -1 : 1, t = N.regionName(s) + (back ? ' from behind' : '');
      for (let i = 0; i < 8; i++) { const [x, y] = onScreen(v, [b[i & 1 ? 0 : 3] * sx, b[i & 2 ? 1 : 4], b[i & 4 ? 2 : 5]], l); if (Math.abs(x) > 1 || Math.abs(y) > 1) { bad.push(`${t}: a corner of the region is outside the picture at aspect ${aspect}`); break; } }
      if ((Math.cos(N.azimuth(v)) < 0) !== back) bad.push(`${t}: seen from the wrong side`);
      if (N.regionId(N.regionAt(v.target, m, back)) !== N.regionId(s)) bad.push(`${t}: the map would mark ${N.regionName(N.regionAt(v.target, m, back))}`);
      if (len(N.strayed(v, parts, m, l)) > 0.02 && N.distance(v) < 1.7) bad.push(`${t}: its view counts as astray by ${len(N.strayed(v, parts, m, l)).toFixed(3)} m`);
    }
  }
  // arrow keys on the map reach every region
  for (const back of [false, true]) { const seen = new Set(['head-C']), todo = [{ base: 'head', side: 'C' }]; while (todo.length) { const s = todo.pop(); for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = N.neighbour(s, ...d, back), id = N.regionId(n); if (!seen.has(id)) { seen.add(id); todo.push(n); } } } if (seen.size !== N.regionsOf(back).length) bad.push(`arrow keys reach ${seen.size} of ${N.regionsOf(back).length} map regions`); }

  // history
  const h = new N.ViewHistory(3), at = (az, d = 2) => N.orbit([0, 1, 0], az, 0, d), A = at(0), B = at(1), C = at(2), D = at(3);
  h.note(A); h.note(at(0.05)); if (h.canBack) bad.push('a small movement made a new history entry');
  h.note(B); h.note(C); if (h.back() !== B || h.back() === null || h.canBack || !h.canForward) bad.push('history: back is wrong'); if (h.forward() !== B) bad.push('history: forward is wrong');
  h.note(D); if (h.canForward || h.back() !== B) bad.push('history: a new view must drop the views ahead'); h.forward(); h.note(A, false); if (h.canForward || h.back() !== B) bad.push('history: an automatic view must replace the current one');
  for (let i = 0; i < 9; i++) h.note(at(i)); let n = 0; while (h.back()) n++; if (n !== 2) bad.push(`history keeps ${n + 1} views instead of 3`);
  return `${count} muscle positions, pivot ${each.toFixed(2)} ms and within 30 mm of the surface for ${good} of ${hits} rays, at rest after at most ${most} frames`;
}

/** The viewport things that can meet, from the numbers in the CSS. The toolbar and the bottom bar are outside the viewport, so they cannot. */
function layout(bad) {
  const css = read('src/index.html').match(/\/\* navigation \*\/([\s\S]*?)<\/style>/)[1], num = (re, text = css) => { const m = text.match(re); need(m, `navigation CSS: nothing matches ${re}`); return +m[1]; };
  const at = css.indexOf('@media (max-width:900px),(pointer:coarse){'); need(at > 0, 'navigation CSS: the block for narrow screens is gone'); const wide = css.slice(0, at), slim = css.slice(at);
  const groups = [2, 3, 2], buttons = 7, out = [];
  // viewport sizes: stage minus toolbar and bottom bar, both at their tallest (every group on its own row where the width forces a wrap)
  for (const [w, h, vw, vh] of [[1440, 900, 1440 - 32 - 16 - 410 - 2, 772 - 2 - 104 - 84], [1024, 768, 1024 - 32 - 16 - 410 - 2, 640 - 2 - 84 - 136], [390, 844, 390 - 20 - 2, 742 - 2 - 126 - 190]]) {
    const row = w <= 900, top = num(/\.nav\{[^}]*top:(\d+)px/, row ? slim : wide), b = row ? Math.max(38, Math.min(44, w * 0.114)) : num(/\.nav-seg button\{width:(\d+)px/), gap = num(/\.nav-btns\{[^}]*?gap:(\d+)px/, row ? slim : wide);
    const long = buttons * b + (groups.length - 1) * gap + groups.length * 2, mapW = num(/\.nav-map\{[^}]*width:(\d+)px/, row ? slim : wide), figure = num(row ? /flex-basis:(\d+)px/ : /\.nav-fig\{[^}]*flex:0 1 (\d+)px/, row ? slim : wide), mapH = figure + (row ? 44 : 32) + 34 + 10;
    const R = {}; // [x0, y0, x1, y1]
    R.buttons = row ? [vw - top - long, top, vw - top, top + 46] : [vw - top - b - 2, top, vw - top, top + long];
    R.map = row ? [vw - top - mapW, top + 46 + 8, vw - top, Math.min(vh - top, top + 54 + mapH)] : [vw - top - b - 2 - 8 - mapW, top, vw - top - b - 2 - 8, Math.min(vh - top, top + mapH)];
    R.card = w <= 560 ? [8, vh - 8 - 0.7 * vh, vw - 8, vh - 8] : [12, row ? 64 : 12, 352, vh - 12];
    const cw = Math.min(680, row ? vw * 0.92 : vw - num(/\.caption\{max-width:min\(680px,calc\(100% - (\d+)px\)\)/)); R.caption = [(vw - cw) / 2, vh - 14 - 62, (vw + cw) / 2, vh - 14];
    const slack = num(/mapped \.trainbar\{[^}]*calc\(100% - (\d+)px\)/), bar = Math.min(440, vw - (row ? 24 : w <= 1300 ? slack : 112)), x = !row && w <= 1300 ? 12 : (vw - bar) / 2; R.training = [x, row ? num(/\.trainbar\{top:(\d+)px/, slim) : 10, x + bar, (row ? num(/\.trainbar\{top:(\d+)px/, slim) : 10) + 46];
    const meet = (a, c) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3], size = `${w}x${h}`;
    for (const [k, r] of Object.entries(R)) if (r[0] < 0 || r[2] > vw || r[1] < 0 || r[3] > vh) bad.push(`${size}: ${k} sticks out of the viewport: ${r.map(Math.round)} in ${vw}x${vh}`);
    // on a narrow screen the open map is a popover above everything, closed again by its own button or by choosing a region
    for (const [p, q] of [['buttons', 'map'], ['buttons', 'card'], ['buttons', 'caption'], ['buttons', 'training'], ...(row ? [] : [['map', 'card'], ['map', 'caption'], ['map', 'training']])]) if (meet(R[p], R[q])) bad.push(`${size}: ${p} ${R[p].map(Math.round)} and ${q} ${R[q].map(Math.round)} overlap`);
    out.push(size);
  }
  return out.join(', ');
}

/** createNav on the real viewer: events in, camera out. */
async function driven(bad, parts) {
  const page = fakePage({ gl: fakeGL() }), { canvas, document } = page, view = canvas.parentElement, wholes = [], opened = [];
  const make = () => { const kids = new Map(), l = new Map(), e = { style: {}, dataset: {}, hidden: false, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, attributes: {}, setAttribute(k, v) { e.attributes[k] = v; }, removeAttribute() {}, appendChild() {}, focus() {}, contains: () => false, closest: () => null, querySelectorAll: () => [],
    querySelector: (s) => kids.get(s) ?? kids.set(s, make()).get(s), addEventListener: (t, f) => l.set(t, f), dispatchEvent: (v) => l.get(v.type)?.(v) }; return e; };
  const made = []; document.createElement = () => { const e = make(); made.push(e); return e; }; document.createElementNS = document.createElement; view.appendChild ??= () => {}; canvas.closest = () => null; globalThis.Element = class { static [Symbol.hasInstance](x) { return !!x?.closest; } }; document.body.closest = () => null; view.contains = () => true;
  const { createViewer, createNav, nearestPreset } = await bundle(`export { createViewer } from './viewer'; export { createNav } from './nav'; export { nearestPreset } from './nav/pivot';`), V = createViewer(canvas);
  const pose = () => [V.camera.position.toArray(), V.controls.target.toArray()], dist = () => len(sub(...pose())), dirOf = () => { const [a, b] = pose(), d = sub(b, a), l = len(d); return d.map((v) => v / l); };
  const api = { V, canvas, parts: () => parts, rows: () => new Map(), morph: () => 0, peel: () => 0, stopPlay() {}, announce() {}, camPreset: (k) => { wholes.push(k); V.flyTo(V.camera.position.clone().set(0, 0.83, 0), V.camera.position.clone().set(k === 'back' ? 0 : 0, 0.95, k === 'back' ? -3.9 : 3.9), 800); } };
  const nav = createNav(api), P = V.camera.position.constructor; V.controls.target.set(0, 0.83, 0); V.camera.position.set(0, 0.95, 3.9); V.controls.update(); V.request();
  const run = async (s) => { for (const end = page.now + s * 1000; page.now < end;) await page.frame(); };
  const rest = async (what) => { await run(6); let n = 0; for (let i = 0; i < 60; i++) n += await page.frame(); if (n) bad.push(`${what}: still drawing 6 s later`); };
  const on = (type, more) => { const e = { target: canvas, ...more }; page.fire(view, type, e); page.fire(canvas, type, e); if (/move|up/.test(type)) page.fire(document, type, e); }; // the viewport sees it first, as in the capture phase
  const key = (k, more) => { let used = false; window.dispatchEvent({ type: 'keydown', key: k, target: canvas, preventDefault() { used = true; }, stopPropagation() {}, ...more }); return used; };
  const drag = async (dx, dy, more) => { let x = 450, y = 350; on('pointerdown', { clientX: x, clientY: y, pageX: x, pageY: y, ...more }); for (let i = 0; i < 20; i++) { x += dx / 20; y += dy / 20; on('pointermove', { clientX: x, clientY: y, pageX: x, pageY: y, ...more }); await page.frame(); } on('pointerup', { clientX: x, clientY: y, pageX: x, pageY: y, buttons: 0, ...more }); };
  const same = (a, b, eps = 0.02) => len(sub(a[0], b[0])) < eps && len(sub(a[1], b[1])) < eps;
  await rest('at the start'); const home = pose();

  // wheel on the left hand: closer to it, the picture does not turn, and the hand is the new pivot
  const hand = [0.27, 0.73, 0.15], screen = (p) => { const v = new P(...p).project(V.camera); return [(v.x + 1) * 450, (1 - v.y) * 350]; }, [hx, hy] = screen(hand), d0 = dist(), f0 = dirOf();
  for (let i = 0; i < 14; i++) { on('wheel', { clientX: hx, clientY: hy, deltaY: -100, deltaMode: 0 }); await run(0.05); }
  await rest('wheel'); const [sx, sy] = screen(hand);
  if (!(dist() < d0 * 0.3)) bad.push(`14 wheel steps only went from ${d0.toFixed(2)} m to ${dist().toFixed(2)} m`);
  if (Math.hypot(sx - hx, sy - hy) > 60) bad.push(`the hand moved ${Math.hypot(sx - hx, sy - hy).toFixed(0)} px while zooming on it`);
  if (dot(f0, dirOf()) < 0.99999) bad.push('zooming turned the camera');
  if (len(sub(pose()[1], hand)) > 0.15) bad.push(`after zooming on the hand the pivot is ${len(sub(pose()[1], hand)).toFixed(2)} m away from it`);
  const close = pose(); await drag(200, 0); await rest('dragging'); if (Math.abs(len(sub(pose()[1], hand)) - len(sub(close[1], hand))) > 0.02 || same(close, pose())) bad.push('dragging does not turn around the hand');
  const near = pose(); if (!key('Backspace')) bad.push('Backspace is not used'); await rest('previous view'); if (same(near, pose())) bad.push('Backspace did not go back');
  for (let i = 0; i < 4 && !same(home, pose()); i++) { key('Backspace'); await rest('previous view'); } if (!same(home, pose())) bad.push('going back does not reach the first view');

  await drag(150, 20); await run(0.05); key('2'); const left = pose(); await rest('key 2'); if (wholes.pop() !== 'back') bad.push('2 does not show the back'); key('Backspace'); await rest('previous view'); if (!same(left, pose(), 0.1)) bad.push('a view left right after moving is not in the history');

  // the figure cannot be pushed out of sight
  for (let i = 0; i < 4; i++) await drag(420, 330, { button: 2, buttons: 2 }); await rest('moving'); if (len(sub(pose()[1], [0, 0.83, 0.1])) > 0.6) bad.push(`the figure was pushed ${len(sub(pose()[1], [0, 0.83, 0.1])).toFixed(2)} m away`);
  // keys
  const [e, o] = pose(), side = nearestPreset(Math.atan2(e[0] - o[0], e[2] - o[2])).name; key('0'); await rest('key 0'); if (wholes.pop() !== side) bad.push('0 does not show the whole body from the side the camera was on'); let a = pose(); key('+'); await run(1); if (!(dist() < len(sub(...a)) * 0.95)) bad.push('+ does not zoom in');
  a = dirOf(); key('ArrowLeft'); await run(0.5); if (dot(a, dirOf()) > 0.9999) bad.push('arrow keys do not rotate'); a = pose(); key('ArrowRight', { shiftKey: true }); await page.frame(); if (Math.abs(pose()[1][0] - a[1][0]) < 0.01 || dot(sub(...a), sub(...pose())) / len(sub(...a)) / dist() < 0.9999) bad.push('Shift and arrows do not move sideways');
  for (const [more, what] of [[{ ctrlKey: true }, 'Ctrl'], [{ target: { closest: (s) => /input/.test(s) || null } }, 'typing']]) if (key('0', more) || key('+', more) || key('Backspace', more)) bad.push(`keys are taken while ${what}`);
  if (key('[') || key(']') || key('Escape')) bad.push('[ ] or Escape are taken away from main.ts'); await rest('keys');

  // click and double click on a finger: one card, no second one, and the finger in the middle; beside the figure: the whole body
  const finger = parts.find((p) => p.n === 'Middle phalanx of index finger' && p.s === 'L'), tap = (p, x, y, type = 'mouse') => nav.tap(p, { clientX: x, clientY: y, pointerType: type }, (q) => opened.push(q));
  key('1'); await rest('key 1'); const [fx, fy] = screen(finger.c); tap(finger, fx, fy); await run(0.1); tap(finger, fx + 1, fy); await rest('double click');
  if (opened.length !== 1) bad.push(`a double click opened the card ${opened.length} times`); if (len(sub(pose()[1], finger.c)) > 0.02 || dist() > 0.6) bad.push('a double click did not fly to the part');
  opened.length = 0; tap(finger, fx, fy, 'touch'); await run(0.1); tap(finger, fx, fy, 'touch'); await rest('double tap'); if (opened.length) bad.push('a double tap opened the card over the figure'); tap(finger, 300, 300, 'touch'); await run(1); if (opened.length !== 1) bad.push('a single tap does not open the card');
  wholes.length = 0; tap(undefined, 20, 20); await run(0.1); tap(undefined, 20, 20); if (!wholes.length) bad.push('a double click beside the figure does not show the whole body'); await rest('whole body');

  // pinch: towards the middle between the fingers, OrbitControls does the work
  const [cx, cy] = screen([0, 1.5, 0.15]), touch = (type, id, x, y) => on(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, pageX: x, pageY: y }); const before = dist();
  touch('pointerdown', 1, cx - 30, cy); touch('pointerdown', 2, cx + 30, cy); for (let i = 1; i <= 20; i++) { touch('pointermove', 1, cx - 30 - i * 4, cy); touch('pointermove', 2, cx + 30 + i * 4, cy); await page.frame(); } touch('pointerup', 2, cx + 110, cy); touch('pointerup', 1, cx - 110, cy); await rest('pinch');
  const [px, py] = screen([0, 1.5, 0.15]); if (!(dist() < before * 0.45)) bad.push(`a pinch went from ${before.toFixed(2)} m to ${dist().toFixed(2)} m`); if (Math.hypot(px - cx, py - cy) > 90) bad.push(`the head moved ${Math.hypot(px - cx, py - cy).toFixed(0)} px while pinching on it`);
}

export async function run() {
  const N = await bundle(`export * from './nav/pivot'; export * from './nav/history'; export * from './nav/regions'; export { MAP } from './nav/region-data'; export { REGION } from './dissect-data'; export { fetchPack } from './mesh/decode'; export { mergePack, attachViews } from './mesh/merge';`);
  globalThis.fetch = async (url) => { const b = readFileSync(join(root, 'dist', String(url).split('/').pop())); return new Response(b, { headers: { 'content-length': String(b.length) } }); };
  const packs = {}; for (const [k, base] of [['muscles', 0], ['bones', 512]]) packs[k] = N.attachViews(N.mergePack(await N.fetchPack(k + '.json', () => {}), base));
  const parts = [...packs.muscles.parts, ...packs.bones.parts], bad = [], note = pure(N, packs, parts, bad), sizes = layout(bad);
  await driven(bad, parts); report([...new Set(bad)]);
  return `${note}; no overlap at ${sizes}; mouse, touch and keys drive the real controls`;
}
