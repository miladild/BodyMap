// Navigation (src/nav) with the real body data: the pivot never moves the picture, zoom keeps the point under the pointer, the view cannot
// lose the figure and always comes to rest, every muscle lies in a sensible map region, region views show their region, and the buttons
// keep clear of the other things in the viewport. Then the same through the real viewer and three.js controls, on the fake page: turning close up
// keeps clear of the neighbouring limbs, trackpad gestures have a sane speed, interrupted flights leave a good pivot and history, and nothing polls.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, need, report, root, styles } from './lib.mjs';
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
  const slow = new N.ViewHistory(); for (let i = 0; i <= 12; i++) slow.note(at(i * 0.25)); if (!slow.canBack) bad.push('many small movements never make a history entry');
  for (let i = 0; i < 9; i++) h.note(at(i)); let n = 0; while (h.back()) n++; if (n !== 2) bad.push(`history keeps ${n + 1} views instead of 3`);
  return `${count} muscle positions, pivot ${each.toFixed(2)} ms and within 30 mm of the surface for ${good} of ${hits} rays, at rest after at most ${most} frames`;
}

/** The camera keeps its distance from the neighbouring limbs in every direction, without jumps; ghosts and hidden parts do not count. */
function clearance(N, parts, bad) {
  const places = { 'inner thigh': [0.045, 0.62, 0.09], 'inner calf': [0.05, 0.28, 0.06], hand: [0.26, 0.74, 0.12], 'inner arm': [0.19, 1.15, 0.06], belly: [0, 1, 0.15], neck: [0.04, 1.42, 0.06] };
  const at = (m) => (e) => { let b = 9; for (const { pm: a, pf: f } of parts) for (let i = 0; i < a.length; i += 3) { const d = (a[i] + (f[i] - a[i]) * m - e[0]) ** 2 + (a[i + 1] + (f[i + 1] - a[i + 1]) * m - e[1]) ** 2 + (a[i + 2] + (f[i + 2] - a[i + 2]) * m - e[2]) ** 2; if (d < b) b = d; } return Math.sqrt(b); };
  const dir = (az, el) => N.orbit([0, 0, 0], az, el, 1).eye; let least = 9, before = 9, steep = 0, slow = 0; new N.Swing(parts, 0.5, places.hand, 0.3, [0, 0, 1]);
  for (const [what, t] of Object.entries(places)) for (const d of [0.2, 0.35]) {
    const m = d === 0.2 ? 0 : 0.5, gap = at(m), t0 = process.hrtime.bigint(), s = new N.Swing(parts, m, t, d, [0, 0, 1]); slow = Math.max(slow, Number(process.hrtime.bigint() - t0) / 1e6);
    if (Math.abs(s.at([0, 0, 1]) / d - 1) > 1e-6) bad.push(`${what}: the turn does not begin at the distance the user chose`);
    let last = 0; for (let i = 0; i <= 360; i++) { const r = s.at(dir(i * Math.PI / 180, 0)); if (!(r >= d && r < 1)) bad.push(`${what}: distance ${r}`); if (last) steep = Math.max(steep, Math.abs(Math.log(r / last)) * 180 / Math.PI); last = r; }
    for (let i = 0; i < 12; i++) { const u = dir(i * Math.PI / 6, 0); least = Math.min(least, gap(t.map((v, k) => v + u[k] * s.at(u)))); before = Math.min(before, gap(t.map((v, k) => v + u[k] * d))); }
  }
  if (least < 0.045) bad.push(`the camera comes within ${(least * 1000).toFixed(0)} mm of a neighbour while turning`); if (steep > 1.7) bad.push(`the distance changes by a factor of e in ${(57.3 / steep).toFixed(0)} degrees of turning`);
  if (slow > 40) bad.push(`preparing a turn takes ${slow.toFixed(0)} ms`); // about 4 ms when the PC is idle
  const ghosts = parts.map((p) => ({ ...p, _st: 'ghost' })), g = new N.Swing(ghosts, 0, places.hand, 0.2, [0, 0, 1]); if (g.at([-1, 0, 0]) !== 0.2) bad.push('ghosted parts push the camera away');
  // an isolated muscle inside ghosts is what the user looks at
  const psoas = parts.find((p) => /psoas major/i.test(p.n) && p.s === 'L'), solo = parts.map((p) => ({ ...p, _st: p === psoas ? 'solid' : 'ghost' })), eye = [psoas.c[0], psoas.c[1], 1.2], to = [0, 0, -1];
  const seen = N.pivotDepth(solo, 0, { eye, target: psoas.c }), wall = N.pivotDepth(parts, 0, { eye, target: psoas.c }); if (Math.abs(1.2 - seen - psoas.c[2]) > 0.05 || wall > seen - 0.03) bad.push('the pivot is on the ghosted belly, not on the isolated psoas'); if (N.lookedUpon(solo, 0, [0.25, 0.3, 1.2], to) === null) bad.push('ghosts count as nothing where no solid part is near');
  return `turning keeps ${(least * 1000).toFixed(0)} mm clear (${(before * 1000).toFixed(0)} without), prepared in ${slow.toFixed(0)} ms`;
}

/** Realistic wheel events: [ms, deltaY] lists, 60 or 120 a second, a flick with the tail that the system adds. */
const flick = (peak, tau, hz = 60) => { const out = []; for (let t = 0; t < 2000; t += 1000 / hz) { const v = t < 60 ? peak * t / 60 : peak * Math.exp(-(t - 60) / tau), d = Math.round(v * 1000 / hz); if (d) out.push([t, -d]); } return out; };
const notches = (n, every, d = 100) => Array.from({ length: n }, (_, i) => [i * every, -d]);
function gestures(N, bad) {
  const total = (list, more) => { const w = N.createWheel(); return -list.reduce((s, [t, d]) => s + w.step({ deltaY: d, deltaMode: 0, ctrlKey: false, ...more }, 5000 + t), 0); }, times = (ln) => Math.exp(ln);
  const R = { notch: total(notches(1, 0)), ten: total(notches(10, 90)), fine: total(notches(80, 11, 12.5)), slow: total(Array.from({ length: 60 }, (_, i) => [i * 16.7, -5])), flick: total(flick(4, 325)), hard: total(flick(9, 325, 120)), spin: total(notches(150, 8)), pinch: total(Array.from({ length: 30 }, (_, i) => [i * 16.7, -100 * Math.LN2 / 30]), { ctrlKey: true }), ctrl: total(notches(1, 0), { ctrlKey: true }), lines: total([[0, -3]], { deltaMode: 1 }) };
  const want = { notch: [1.15, 1.3], ten: [5, 9], fine: [5, 9], slow: [1.5, 2.2], flick: [2, 5], hard: [2.5, 7], spin: [2, 15], pinch: [2, 4], ctrl: [1.15, 1.3], lines: [1.05, 1.3] };
  for (const [k, [a, b]] of Object.entries(want)) if (!(times(R[k]) > a && times(R[k]) < b)) bad.push(`wheel: ${k} zooms ${times(R[k]).toFixed(2)} times, expected ${a} to ${b}`);
  if (Math.abs(R.ten - R.fine) > 0.12) bad.push('wheel: a high-resolution wheel has another speed than a plain one'); const w = N.createWheel(); if (w.step({ deltaY: 0, deltaMode: 0 }, 1) || w.step({ deltaY: NaN, deltaMode: 0 }, 2)) bad.push('wheel: sideways scrolling zooms');
  return `a notch zooms ${times(R.notch).toFixed(2)}x, a hard flick ${times(R.hard).toFixed(1)}x, a pinch to double ${times(R.pinch).toFixed(1)}x`;
}

/** What lies over the figure, from the numbers in the CSS: on a wide page the facts, the key and the words under the feet leave it room; on a narrow one it keeps a third of the page, above the facts or, on a page that is lying, beside them. */
function layout(bad) {
  const css = styles(), num = (re, text = css) => { const m = text.match(re); need(m, `layout CSS: nothing matches ${re}`); return +m[1]; }, out = [];
  const root = (at) => { const m = css.match(at); need(m, `layout CSS: nothing matches ${at}`); return m[0]; };
  const wide = root(/@media \(min-width:1080px\)\{\n[\s\S]*?\n\}/), top = num(/--top:(\d+)px/), views = 400; // views: the five words under the feet, at their widest
  for (const [w, h] of [[1920, 1080], [1440, 900], [1320, 760], [1200, 800], [1080, 700]]) {
    const small = w < 1320 ? root(/@media \(min-width:1080px\) and \(max-width:1319\.98px\)[^\n]*/) : css, side = num(/--side:(\d+)px/, small), col = num(/--col:(\d+)px/, small);
    const key = w >= 1320 && h >= 760 ? num(/\.key\{position:absolute;right:(\d+)px/, wide) + num(/\.key\{[^}]*width:(\d+)px/, wide) : 0, free = w - side - col - key, low = h - top;
    if (free < 480) bad.push(`${w}x${h}: the facts and the key leave ${free} px for the figure`);
    const shift = w < 1320 ? num(/\.camrow\{margin-left:(\d+)px/, small) : 0; // clear of the foot at the left and of "Key and layers" at the right
    if ((w - views) / 2 + shift < side + col || (w + views) / 2 + shift > w - (key || 180 + side)) bad.push(`${w}x${h}: the words under the feet meet the facts or the key`);
    if (low - num(/\.facts\{[^}]*bottom:(\d+)px/, wide) - num(/\.facts\{[^}]*top:(\d+)px/, wide) < 480) bad.push(`${w}x${h}: the facts are too low to read`);
    out.push(`${w}x${h}`);
  }
  for (const [w, h, at] of [[768, 1024, /@media \(max-width:1079\.98px\)\{ :root\{[^\n]*/], [390, 844, /@media \(max-width:699\.98px\)\{ :root\{[^\n]*/], [360, 640, /@media \(max-width:699\.98px\)\{ :root\{[^\n]*/]]) {
    const text = root(at), vh = num(/,(\d+)vh/, text), min = num(/--fig:[a-z]+\((\d+)px/, text), fig = Math.max(min, vh * h / 100), rest = h - num(/--top:(\d+)px/, text) - fig - (w < 700 ? 58 : 0);
    if (fig < h / 3 || rest < 200) bad.push(`${w}x${h}: ${Math.round(fig)} px for the figure and ${Math.round(rest)} px for the facts`); out.push(`${w}x${h}`);
  }
  const beside = root(/@media \(min-width:540px\) and \(max-width:1079\.98px\) and \(max-height:500px\),\(min-width:900px\) and \(max-width:1079\.98px\) and \(orientation:landscape\)\{\n[\s\S]*?\n\}/), low = root(/@media \(min-width:540px\) and \(max-width:1079\.98px\) and \(max-height:500px\)\{\n[\s\S]*?\n\}/);
  need(/\.stage\{position:fixed;left:0;[^}]*width:var\(--half\)/.test(beside) && /\.facts,\.foot\{margin-left:var\(--half\)/.test(beside), 'layout CSS: on a page that is lying the figure and the facts are not beside each other');
  for (const [w, h] of [[1024, 768], [844, 390], [667, 375]]) {
    const text = h <= 500 ? low : beside, half = num(/--half:(\d+)%/, text) / 100 * w, side = h <= 500 ? num(/--side:(\d+)px/, low) : num(/--side:(\d+)px/, root(/@media \(max-width:1079\.98px\)\{ :root\{[^\n]*/)), tall = h - (h <= 500 ? num(/--top:(\d+)px/, low) : num(/--top:(\d+)px/, root(/@media \(max-width:1079\.98px\)\{ :root\{[^\n]*/))), read = w - half - 2 * side;
    if (half < w / 3 || tall < h / 2 || read < 300) bad.push(`${w}x${h}: ${Math.round(half)}x${tall} px for the figure and a column of ${Math.round(read)} px for the facts`); out.push(`${w}x${h}`);
  }
  return out.join(', ');
}

/** createNav on the real viewer: events in, camera out. */
async function stage(bad, parts, size = {}) {
  const page = fakePage({ gl: fakeGL(), ...size }), state = { m: 0, parts, said: '', timers: 0 }, W = size.width ?? 900, H = size.height ?? 700, { canvas, document } = page, view = canvas.parentElement, wholes = [], opened = []; const later = globalThis.setTimeout; globalThis.setTimeout = (...a) => { state.timers++; return later(...a); };
  const make = () => { const kids = new Map(), l = new Map(), e = { style: {}, dataset: {}, hidden: false, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, attributes: {}, setAttribute(k, v) { e.attributes[k] = v; }, removeAttribute() {}, appendChild() {}, focus() {}, contains: () => false, closest: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }),
    querySelector: (s) => kids.get(s) ?? kids.set(s, make()).get(s), addEventListener: (t, f) => l.set(t, f), dispatchEvent: (v) => l.get(v.type)?.(v) }; return e; };
  const made = []; document.createElement = () => { const e = make(); made.push(e); return e; }; document.createElementNS = document.createElement; view.appendChild ??= () => {}; canvas.closest = () => null; globalThis.Element = class { static [Symbol.hasInstance](x) { return !!x?.closest; } }; document.body.closest = () => null; view.contains = () => true;
  const { createViewer, createNav, nearestPreset } = await bundle(`export { createViewer } from './viewer'; export { createNav } from './nav'; export { nearestPreset } from './nav/pivot';`), V = createViewer(canvas);
  const pose = () => [V.camera.position.toArray(), V.controls.target.toArray()], dist = () => len(sub(...pose())), dirOf = () => { const [a, b] = pose(), d = sub(b, a), l = len(d); return d.map((v) => v / l); };
  const api = { V, canvas, parts: () => state.parts, rows: () => new Map(), morph: () => state.m, peel: () => 0, stopPlay() {}, announce(t) { state.said = t; }, camPreset: (k) => { wholes.push(k); V.flyTo(V.camera.position.clone().set(0, 0.83, 0), V.camera.position.clone().set(k === 'back' ? 0 : 0, 0.95, k === 'back' ? -3.9 : 3.9), 800); } };
  const nav = createNav(api), P = V.camera.position.constructor; V.controls.target.set(0, 0.83, 0); V.camera.position.set(0, 0.95, 3.9); V.controls.update(); V.request();
  const run = async (s) => { for (const end = page.now + s * 1000; page.now < end;) await page.frame(); };
  const rest = async (what) => { await run(6); let n = 0; for (let i = 0; i < 60; i++) n += await page.frame(); if (n) bad.push(`${what}: still drawing 6 s later`); };
  const on = (type, more) => { const e = { target: canvas, ...more }; page.fire(view, type, e); page.fire(canvas, type, e); if (/move|up/.test(type)) page.fire(document, type, e); }; // the viewport sees it first, as in the capture phase
  const key = (k, more) => { let used = false; window.dispatchEvent({ type: 'keydown', key: k, target: canvas, preventDefault() { used = true; }, stopPropagation() {}, ...more }); return used; };
  const drag = async (dx, dy, more) => { let x = 450, y = 350; on('pointerdown', { clientX: x, clientY: y, pageX: x, pageY: y, ...more }); for (let i = 0; i < 20; i++) { x += dx / 20; y += dy / 20; on('pointermove', { clientX: x, clientY: y, pageX: x, pageY: y, ...more }); await page.frame(); } on('pointerup', { clientX: x, clientY: y, pageX: x, pageY: y, buttons: 0, ...more }); };
  const same = (a, b, eps = 0.02) => len(sub(a[0], b[0])) < eps && len(sub(a[1], b[1])) < eps;
  return { page, canvas, document, view, turn: () => made.map((e) => e.querySelector('.nav-turn')).forEach((b) => b.dispatchEvent({ type: 'click' })), V, P, nav, state, wholes, opened, nearestPreset, pose, dist, dirOf, run, rest, on, key, drag, same, screen: (p) => { const v = new P(...p).project(V.camera); return [(v.x + 1) * W / 2, (1 - v.y) * H / 2]; } };
}
async function driven(bad, parts) {
  const { page, V, nav, wholes, opened, nearestPreset, pose, dist, dirOf, run, rest, on, key, drag, same, screen } = await stage(bad, parts);
  await rest('at the start'); const home = pose();
  await drag(0, 150); await rest('turning to see it from above'); if (!(dirOf()[1] < -0.5 && dist() < len(sub(home[0], home[1])) * 0.95)) bad.push(`from above the whole figure is ${dist().toFixed(2)} m away, no nearer than from the front`);
  await drag(0, -150); await rest('turning back'); if (Math.abs(dist() - len(sub(home[0], home[1]))) > 0.02) bad.push('turning up and back changes the distance');
  V.camera.position.set(...home[0]); V.controls.target.set(...home[1]); V.controls.update(); await rest('at the start again');

  // wheel on the left hand: closer to it, the picture does not turn, and the hand is the new pivot
  const hand = [0.27, 0.73, 0.15], [hx, hy] = screen(hand), d0 = dist(), f0 = dirOf();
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

  // pinch: towards the middle between the fingers
  const [cx, cy] = screen([0, 1.5, 0.15]), touch = (type, id, x, y) => on(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, pageX: x, pageY: y }); const before = dist();
  touch('pointerdown', 1, cx - 30, cy); touch('pointerdown', 2, cx + 30, cy); for (let i = 1; i <= 20; i++) { touch('pointermove', 1, cx - 30 - i * 4, cy); touch('pointermove', 2, cx + 30 + i * 4, cy); await page.frame(); } touch('pointerup', 2, cx + 110, cy); touch('pointerup', 1, cx - 110, cy); await rest('pinch');
  const [px, py] = screen([0, 1.5, 0.15]); if (!(dist() < before * 0.45)) bad.push(`a pinch went from ${before.toFixed(2)} m to ${dist().toFixed(2)} m`); if (Math.hypot(px - cx, py - cy) > 90) bad.push(`the head moved ${Math.hypot(px - cx, py - cy).toFixed(0)} px while pinching on it`);
  // a cancelled touch leaves nothing behind, and the hand under a pen neither moves the camera nor stops the pen
  key('1'); await rest('key 1'); touch('pointerdown', 1, 400, 300); touch('pointerdown', 2, 500, 300); touch('pointercancel', 1, 0, 0); touch('pointercancel', 2, 0, 0); const aim0 = dirOf();
  touch('pointerdown', 3, 400, 300); for (let i = 1; i <= 10; i++) { touch('pointermove', 3, 400 + i * 10, 300); await page.frame(); } touch('pointerup', 3, 500, 300); await rest('turning after a cancelled pinch'); if (dot(aim0, dirOf()) > 0.97) bad.push('after a cancelled pinch one finger does not turn the figure');
  const pen = (type, x, more) => on(type, { pointerId: 9, pointerType: 'pen', clientX: x, clientY: 300, pageX: x, pageY: 300, ...more }); pen('pointerdown', 400); pen('pointermove', 420); await run(1); const d1 = dist(), f1 = dirOf();
  touch('pointerdown', 4, 600, 500); for (let i = 1; i <= 10; i++) { touch('pointermove', 4, 600 - i * 9, 500); await page.frame(); } if (dot(f1, dirOf()) < 0.9999 || Math.abs(dist() - d1) > 0.02) bad.push('the hand that holds the pen moves the camera');
  for (let i = 1; i <= 10; i++) { pen('pointermove', 420 + i * 8); await page.frame(); } pen('pointerup', 500, { buttons: 0 }); touch('pointerup', 4, 510, 500); await rest('pen'); if (dot(f1, dirOf()) > 0.98) bad.push('the pen does not turn the figure while the hand lies on the screen');

  // the first click opens the card, which moves the camera: the double click still goes by what was clicked, in the view it was clicked in
  const thigh = parts.find((p) => /rectus femoris/i.test(p.n) && p.s === 'L'), ends = [];
  for (const card of [false, true]) {
    key('1'); await rest('key 1'); const [x, y] = screen(thigh.c.map((v, i) => v + (i === 1 ? 0.12 : 0))), open = () => { if (card) V.flyTo(V.camera.position.clone().set(0.1, 0.6, 0), V.camera.position.clone().set(1.5, 0.7, 1.2), 1100); };
    nav.tap(thigh, { clientX: x, clientY: y, pointerType: 'mouse' }, open); await run(0.3); nav.tap(thigh, { clientX: x, clientY: y, pointerType: 'mouse' }, open); await rest('double click'); ends.push(pose());
  }
  if (!same(...ends, 0.005)) bad.push(`a double click lands ${len(sub(ends[0][1], ends[1][1])).toFixed(3)} m elsewhere when the first click moves the camera`);
  // with the card over the picture, a double tap and the body map put the place into the part that is left
  const card = (r) => { const q = document.querySelector; document.querySelector = (s) => (s === '#facts' ? { getBoundingClientRect: () => r } : null); return () => { document.querySelector = q; }; };
  for (const [what, r, free] of [['a card over the bottom', { left: 8, top: 210, right: 892, bottom: 692, width: 884, height: 482 }, (x, y) => y > 0 && y < 210], ['a card over the left', { left: 12, top: 12, right: 520, bottom: 688, width: 508, height: 676 }, (x, y) => x > 520 && x < 900 && y > 0 && y < 700]]) {
    key('1'); await rest('key 1'); const [x, y] = screen(finger.c), undo = card(r); tap(finger, x, y, 'touch'); await run(0.1); tap(finger, x, y, 'touch'); await rest(what); const at = screen(finger.c); undo(); opened.length = 0;
    if (!free(...at)) bad.push(`${what}: the double-tapped part ends behind it, at ${at.map(Math.round)}`);
  }
}

/** What goes wrong in practice: flights cut short, leftovers of a flick, a hidden page, odd sizes, a figure that changes. */
async function rough(bad, parts) {
  const T = await stage(bad, parts), { page, V, P, state, pose, dist, dirOf, run, rest, on, key, drag, same } = T, wheel = (y, more) => on('wheel', { clientX: 450, clientY: 350, deltaY: y, ...more });
  const fly = (t, d, ms = 900) => V.flyTo(new P(...t), new P(t[0], t[1], t[2] + d), ms), go = async (t, d) => { fly(t, d); await rest('a flight'); }, finite = (what, S = T) => { if (![...S.pose()[0], ...S.pose()[1]].every(Number.isFinite)) bad.push(`${what}: the camera is nowhere`); };
  await rest('at the start'); const home = pose();

  // turning around the hand: out before the trunk, back afterwards, the same way in reverse, no jumps; a frame costs next to nothing
  await go([0.26, 0.74, 0.12], 0.3); const start = pose(), ds = []; let most = 0, step = 0, cost = 0, frames = 0; const { hrtime } = process, hook = V.frameHooks.findIndex((f) => /follow/.test(String(f))), real = V.frameHooks[hook];
  V.frameHooks[hook] = (...a) => { const t = hrtime.bigint(), r = real(...a); if (frames++ > 3) cost += Number(hrtime.bigint() - t) / 1e6; return r; }; V.controls.autoRotateSpeed = 20; V.controls.autoRotate = true; V.request();
  for (let i = 0; i < 180; i++) { await page.frame(); ds.push(dist()); most = Math.max(most, dist()); if (i) step = Math.max(step, Math.abs(Math.log(ds[i] / ds[i - 1]))); } V.controls.autoRotate = false; await rest('auto-rotate'); V.frameHooks[hook] = real;
  if (most < 0.45) bad.push(`turning around the hand goes through the trunk: at most ${most.toFixed(2)} m away`); if (step > 0.08) bad.push(`the distance jumps by ${(step * 100).toFixed(0)}% in one frame while turning`); if (Math.abs(dist() - 0.3) > 0.01) bad.push(`after a full turn the camera is ${dist().toFixed(2)} m away instead of 0.30`); if (cost / frames > 1) bad.push(`turning costs ${(cost / frames).toFixed(2)} ms a frame`);
  let flips = 0; for (let i = 2; i < ds.length; i++) flips += (ds[i] - ds[i - 1]) * (ds[i - 1] - ds[i - 2]) < -1e-7; if (flips > 6) bad.push(`the distance changes direction ${flips} times in one turn`);
  await go([0.26, 0.74, 0.12], 0.3); await drag(400, 0); await rest('dragging around the hand'); const out = dist(); wheel(100); await rest('wheel'); const own = dist(); await drag(8, 0); await rest('a small drag'); if (Math.abs(dist() / own - 1) > 0.03) bad.push(`a small drag after zooming changes the distance from ${own.toFixed(2)} to ${dist().toFixed(2)} m`); if (!(out > 0.3)) bad.push('dragging towards the trunk does not ease out');
  // the button that shows the other side goes around the outside of the arm
  await go([0.26, 0.74, 0.12], 0.3); let inner = 9; T.turn(); for (let i = 0; i < 70; i++) { await page.frame(); inner = Math.min(inner, pose()[0][0]); } await rest('turning around'); if (dirOf()[2] < 0.9) bad.push('the turn button does not show the other side'); if (inner < 0.2) bad.push(`the turn button takes the camera through the trunk (x = ${inner.toFixed(2)})`);

  // moving sideways close up: over to a part that sticks out towards the camera, and back again
  const solids = parts.filter((p) => p._st === undefined || p._st === 'solid'), nearest = (e) => { let best = 1; for (const p of solids) { let q = 0; for (let k = 0; k < 3; k++) q += Math.max(p.b[k] - e[k], e[k] - p.b[k + 3], 0) ** 2; if (q > best) continue; for (let i = 0; i < p.pm.length; i += 3) best = Math.min(best, (p.pm[i] - e[0]) ** 2 + (p.pm[i + 1] - e[1]) ** 2 + (p.pm[i + 2] - e[2]) ** 2); } return Math.sqrt(best); };
  let slid = 1, unslid = 1, slowest = 0; const right = { button: 2, buttons: 2 };
  for (const [name, t, dir, dx, dy] of [['belly to forearm', [0.23, 0.8, 0.12], [-0.70710678, 0, 0.70710678], 2100, 0], ['back to elbow', [-0.22, 0.97, 0.06], [0.70710678, 0, -0.70710678], 2100, 0], ['knee to thigh', [-0.11, 0.43, 0.04], [-0.70710678, 0, 0.70710678], 0, 2100], ['jaw to shoulder', [0.03, 1.52, 0.03], [1, 0, 0], 0, -2100]]) {
    V.flyTo(new P(...t), new P(...t.map((v, k) => v + dir[k] * 0.2)), 400); await rest(name); const d0 = nearest(pose()[0]), eye0 = pose()[0]; let least = 9, plain = 9, last = dist(), jump = 0;
    T.on('pointerdown', { clientX: 450, clientY: 350, pageX: 450, pageY: 350, ...right }); const held = dist();
    for (let i = 1; i <= 90; i++) { const k = (i <= 45 ? i : 90 - i) / 45; if (i <= 90) { const e = { clientX: 450 + dx * k, clientY: 350 + dy * k, pageX: 450 + dx * k, pageY: 350 + dy * k, ...right }; T.on('pointermove', e); } const t0 = hrtime.bigint(); await page.frame(); slowest = Math.max(slowest, Number(hrtime.bigint() - t0) / 1e6);
      const [e, o] = pose(), u = dirOf(); if (i % 3 === 0) { least = Math.min(least, nearest(e)); plain = Math.min(plain, nearest(o.map((v, q) => v + (Math.abs(e[q] - v) > 0 ? (e[q] - v) / dist() * held : 0)))); } if (i > 1) jump = Math.max(jump, Math.abs(Math.log(dist() / last))); last = dist(); }
    T.on('pointerup', { clientX: 450, clientY: 350, pageX: 450, pageY: 350, buttons: 0, ...right }); await rest(name); const off = len(sub(pose()[0], eye0));
    slid = Math.min(slid, least); unslid = Math.min(unslid, plain);
    if (least < Math.min(0.05, d0 * 0.8)) bad.push(`${name}: moving sideways brings the camera within ${(least * 1000).toFixed(0)} mm of the body`); if (jump > 0.12) bad.push(`${name}: the distance jumps by ${(jump * 100).toFixed(0)}% in a frame`); if (Math.abs(dist() / held - 1) > 0.01 || off > 0.005) bad.push(`${name}: moving there and back ends ${dist().toFixed(2)} m away instead of ${held.toFixed(2)}, ${off.toFixed(2)} m from where it began`);
  }
  // a long flight close up rises on the way
  await go([0.15, 1.33, 0.06], 0.5); fly([0.1, 0.04, 0.12], 0.5); let high = 0, blur = 0, b = pose()[1]; for (let i = 0; i < 90; i++) { await page.frame(); high = Math.max(high, dist()); const c = pose()[1]; blur = Math.max(blur, len(sub(b, c)) * 60 / (0.4987 * dist())); b = c; } await rest('a long flight'); if (high < 1.2) bad.push(`from the shoulder to the foot the camera stays ${high.toFixed(2)} m close`); if (blur > 4) bad.push(`from the shoulder to the foot ${blur.toFixed(1)} picture heights a second go by`); if (Math.abs(dist() - 0.5) > 0.01) bad.push('a long flight ends at the wrong distance');

  // a flight cut short by a drag: the pivot is on the body; back returns to where the flight began, also while it is still going
  await go([0, 1.5, 0.1], 0.5); const head = pose(); fly([0.6, 1.2, 0.1], 0.5); await run(0.6); await drag(60, 0); await rest('a flight cut short'); finite('a flight cut short'); const [, o] = pose(); if (!parts.some((p) => o.every((v, k) => v > p.b[k] - 0.1 && v < p.b[k + 3] + 0.1))) // the middle of the picture may pass a little beside it
    bad.push('after a flight cut short the pivot is in the air');
  key('Backspace'); await rest('previous view'); if (!same(head, pose())) bad.push('back after a flight cut short does not return to its start');
  fly([0.08, 0.42, 0.08], 0.5); await run(0.3); key('Backspace'); await rest('previous view'); if (!same(head, pose())) bad.push('back during a flight does not return to its start');
  wheel(-100); wheel(-100); wheel(-100); await run(0.05); key('Backspace'); await rest('previous view'); if (!same(head, pose())) bad.push('back right after zooming does not return to the view before');
  // wheel during a flight stops it; the tail of an earlier flick does not
  fly([0.08, 0.42, 0.08], 0.5); await run(0.4); wheel(-100); await run(0.05); if (V.flying()) bad.push('the wheel does not stop a flight'); await rest('wheel during a flight'); finite('wheel during a flight');
  await go([0, 1.5, 0.1], 0.5); const tail = flick(4, 325), t0 = page.now; let n = 0, cut = false; while (n < tail.length) { while (n < tail.length && tail[n][0] <= page.now - t0) wheel(tail[n++][1]); if (!cut && page.now - t0 > 250) { cut = true; fly([0, 0.83, 0], 3.9); } await page.frame(); } await rest('a flick and a flight'); if (Math.abs(dist() - 3.9) > 0.05) bad.push(`the tail of a flick stopped a flight at ${dist().toFixed(2)} m`);
  // a whole flick through the real controls, and quick changes of direction
  const f0 = dist(), s0 = page.now; for (n = 0; n < tail.length;) { while (n < tail.length && tail[n][0] <= page.now - s0) wheel(tail[n++][1]); await page.frame(); } await rest('a flick'); if (f0 / dist() > 6 || f0 / dist() < 1.8) bad.push(`a flick zooms ${(f0 / dist()).toFixed(1)} times`);
  for (let i = 0; i < 60; i++) { wheel(i % 2 ? 100 : -100, { clientX: 100 + i * 12 }); if (i % 7 === 0) await drag(i % 3 ? 90 : -90, i % 2 ? 60 : -60, i % 5 === 0 ? { button: 2, buttons: 2 } : {}); await page.frame(); } await rest('quick changes'); finite('quick changes'); wheel(0, { deltaX: 50 }); finite('scrolling sideways');

  // held arrow keys: a steady turn, no whirl
  await go([0, 0.83, 0], 3.9); let turned = 0, d = dirOf(); key('ArrowLeft'); await run(0.5); d = dirOf(); for (let i = 0; i < 30; i++) { key('ArrowLeft', { repeat: true }); await page.frame(); await page.frame(); const e = dirOf(); turned += Math.acos(Math.min(1, dot(d, e))); d = e; } if (turned < 1 || turned > 2.2) bad.push(`a held arrow key turns ${(turned * 57.3).toFixed(0)} degrees a second`); await rest('arrow keys');

  // the figure changes while it is looked at closely; everything hidden
  const eyeLevel = 1.55; await go([0, eyeLevel, 0.12], 0.4); for (let i = 1; i <= 20; i++) { state.m = i / 20; V.request(); await page.frame(); if (i === 10) await drag(40, 0); } await rest('male to female'); finite('male to female'); if (Math.abs(pose()[1][1] - eyeLevel * 0.955) > 0.02) bad.push('the face slides out of the picture when the figure changes'); state.m = 0; V.request(); await rest('back to male');
  const none = parts.map((p) => ({ ...p, _st: 'hidden' })); state.parts = none; wheel(-100); await drag(100, 40); await drag(100, 40, { button: 2, buttons: 2 }); key('+'); key('0'); await rest('everything hidden'); finite('everything hidden'); state.parts = parts;

  // nothing polls: page hidden during a flight, during a zoom and outside the figure, or a model that never arrives
  const quiet = async (what) => { await run(1); state.timers = 0; await run(20); if (state.timers) bad.push(`${what}: ${state.timers} timers in 20 s`); };
  const hide = (h) => { T.document.hidden = h; T.document.dispatchEvent({ type: 'visibilitychange' }); };
  await go([0, 1.2, 0.1], 0.6); fly([0, 0.83, 0], 3.9); await run(0.2); hide(true); await quiet('hidden during a flight'); hide(false); await rest('shown again'); if (V.flying() || Math.abs(dist() - 3.9) > 0.05) bad.push('a flight does not end after the page was hidden');
  wheel(-100); await page.frame(); hide(true); await quiet('hidden during a zoom'); hide(false); await rest('shown again'); await drag(900, 700, { button: 2, buttons: 2 }); hide(true); await quiet('hidden while the figure comes back'); hide(false); await rest('shown again');
  state.parts = []; await drag(50, 50); wheel(-100); for (const k of ['+', '0', 'Backspace', 'ArrowLeft']) key(k); await quiet('no model'); state.parts = parts; key('0'); await rest('model at last'); finite('no model');

  // odd sizes
  for (const size of [{ width: 1, height: 1 }, { width: 40, height: 700 }, { width: 2400, height: 60 }]) {
    const S = await stage(bad, parts, size), what = `${size.width}x${size.height}`, x = size.width / 2, y = size.height / 2; S.V.resize(); await S.rest(what); for (const k of ['0', '+', '+', 'ArrowUp', '2']) { S.key(k); await S.run(0.3); }
    S.on('wheel', { clientX: x, clientY: y, deltaY: -240 }); await S.run(0.2); await S.drag(60, 60, { button: 2, buttons: 2 }); await S.drag(60, 60); const p = parts[40]; for (let i = 0; i < 2; i++) S.nav.tap(p, { clientX: x, clientY: y, pointerType: 'mouse' }, () => {}); await S.rest(what); finite(what, S);
  }
  return `shoulder to foot at most ${blur.toFixed(1)} picture heights a second, ${(cost / frames).toFixed(2)} ms a frame while turning; moving sideways keeps ${(slid * 1000).toFixed(0)} mm clear (${(unslid * 1000).toFixed(0)} without), at most ${slowest.toFixed(1)} ms a frame`;
}

export async function run() {
  const N = await bundle(`export * from './nav/pivot'; export * from './nav/clearance'; export * from './nav/wheel'; export * from './nav/history'; export * from './nav/regions'; export { MAP } from './nav/region-data'; export { REGION } from './dissect-data'; export { fetchPack } from './mesh/decode'; export { mergePack, attachViews } from './mesh/merge';`);
  globalThis.fetch = async (url) => { const b = readFileSync(join(root, 'dist', String(url).split('/').pop())); return new Response(b, { headers: { 'content-length': String(b.length) } }); };
  const packs = {}; for (const [k, base] of [['muscles', 0], ['bones', 512]]) packs[k] = N.attachViews(N.mergePack(await N.fetchPack(k + '.json', () => {}), base));
  const parts = [...packs.muscles.parts, ...packs.bones.parts], bad = [], note = [pure(N, packs, parts, bad), clearance(N, parts, bad), gestures(N, bad)].join('; '), sizes = layout(bad);
  await driven(bad, parts); const more = await rough(bad, parts); report([...new Set(bad)]);
  return `${note}; room for the figure at ${sizes}; ${more}; mouse, touch and keys drive the real controls`;
}
