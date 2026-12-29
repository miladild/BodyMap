/* Schematic courses of the nerves of the head, neck, shoulder, arm and hand -> src/nerve/courses-upper.json
     node pipeline/nerves_upper.mjs            (about a minute; no dependencies)
   The model has no nerves. Every waypoint below is computed from the bones and muscles in dist/*.json: a slot between
   named structures at a height given by a bone, a place inside a muscle, or a way around bones. The order of the
   waypoints follows the textbook course. After that the curve is pushed off bones, out of muscles it does not pierce
   (`through` lists the ones it does) and kept under the cover (nerve-cover.mjs), a surface over the muscles and bones, as
   the model has no skin. Right side of the body: x < 0, +y up, +z front. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Model, add, dist, dot, len, lerp, mean, mul, nearestOnPath, pathLength, resample, spline, sub, unit } from './nerves_geo.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), M = new Model(root), P = (n) => M.part(n), mm = 0.001;
const DIR = { lat: [-1, 0, 0], med: [1, 0, 0], ant: [0, 0, 1], post: [0, 0, -1], up: [0, 1, 0], down: [0, -1, 0] };
const dir = (s) => unit(s.split(' ').reduce((v, k) => add(v, DIR[k]), [0, 0, 0]));
const off = (p, d, by) => add(p, dir(d), by * mm);           // by: millimetres
const fix = (p) => Object.assign([...p], { fix: true });     // a waypoint that must not move

/* ---- landmarks ---- */
const part = (n) => (typeof n === 'string' ? P(n) : n);
/** The point of a part's outline at height y that lies furthest in a direction, `out` mm further out. */
function edge(name, y, d, out = 0) {
  const v = dir(d); let best = null, far = -1e9;
  for (const s of part(name).segments(y)) for (const [x, z] of s) { const k = x * v[0] + z * v[2]; if (k > far) { far = k; best = [x, y, z]; } }
  if (!best) throw new Error(`${name} is not at height ${y.toFixed(3)}`); return add(best, v, out * mm);
}
/** Deepest place inside a part at height y, drawn towards a side by `pull`. */
function core(name, y, d = 'ant', pull = 0) {
  const p = part(name), s = p.section(y), v = dir(d); let best = null, top = -1e9; if (!s) throw new Error(`${name} is not at height ${y.toFixed(3)}`);
  const step = Math.max(0.0004, Math.min(0.0015, Math.min(s.x1 - s.x0, s.z1 - s.z0) / 8));
  for (let x = s.x0 + step / 2; x < s.x1; x += step) for (let z = s.z0 + step / 2; z < s.z1; z += step) { const q = [x, y, z], k = -p.signed(q, 0.03); if (k > 0 && k + pull * dot(q, v) > top) { top = k + pull * dot(q, v); best = q; } }
  return best ?? s.c;
}
/** The slot between several parts at height y: outside all of them and as near to each as possible, `d`/`pull` choose the place along the slot. */
function slot(y, names, d = 'ant', pull = 0, { reach = 14, clear = 1.6, bone = 1.4, from } = {}) {
  const ps = names.map(part), v = dir(d), mid = from ? [from[0], y, from[2]] : mean(ps.map((p) => { const s = p.section(y); if (!s) throw new Error(`${p.name} is not at height ${y.toFixed(3)}`); return s.c; }));
  const others = [...M.bones, ...M.muscles].filter((p) => y > p.lo[1] - 0.003 && y < p.hi[1] + 0.003 && p.boxDistance(mid) < 0.03);
  let best = null, top = 1e9;
  const look = (c, r, step) => {
    for (let x = -r; x <= r; x += step) for (let z = -r; z <= r; z += step) {
      const q = [c[0] + x, y, c[2] + z]; let k = -pull * dot(q, v) * 1000 + (from ? dist(q, mid) * 100 : 0);
      for (const p of ps) { const e = p.quick(q, 0.04).d * 1000; k += e > 0 ? e * e * 0.15 + e * 0.1 : 0; }
      for (const p of others) { if (p.boxDistance(q) > 0.002) continue; const e = p.quick(q, 0.02).d * 1000, need = p.bone ? bone : clear * 0.4; if (e < need) k += (need - e) * (p.bone ? 12 : 3); if (k > top) break; }
      if (k < top) { top = k; best = q; }
    }
  };
  look(mid, reach * mm, 1 * mm); look(best, 1.2 * mm, 0.3 * mm); return best;
}
/** Outermost surface of bones and muscles seen from the side (at y, z), from the front or the back (at x, y); `gap` mm outside it, but inside the cover. */
function shell(view, a, b, gap = 1.2, deep = 1.5) {
  const y = view === 'side' ? a : b, at = view === 'side' ? b : a, ax = view === 'side' ? 1 : 0, get = 1 - ax, sign = view === 'front' ? 1 : -1; let far = -1e9, cover = -1e9;
  const scan = (p) => { let m = -1e9; for (const s of p.segments(y)) { const [u, w] = s; if ((u[ax] < at) === (w[ax] < at)) continue; const t = (at - u[ax]) / (w[ax] - u[ax]); m = Math.max(m, sign * (u[get] + (w[get] - u[get]) * t)); } return m; };
  for (const p of [...M.bones, ...M.muscles]) if (y >= p.lo[1] && y <= p.hi[1]) far = Math.max(far, scan(p)); cover = scan(M.cover);
  if (cover < -1e8) throw new Error(`no body there: ${view} ${a} ${b}`); if (far < -1e8) far = cover - 4 * mm;
  const v = sign * Math.min(far + gap * mm, cover - deep * mm); return view === 'side' ? [v, y, at] : [at, y, v];
}
/** Points on a line between two places, each lifted to the surface seen from the side. */
const drape = (a, b, n, gap) => Array.from({ length: n }, (_, i) => { const q = lerp(a, b, (i + 1) / (n + 1)); return shell('side', q[1], q[2], gap); });

/** A place inside a muscle for the end of a branch: deep in it, and near `ref`. y: allowed heights as fractions of the muscle, 0 top .. 1 bottom. */
function motor(name, ref, { y = [0, 1], where = () => true, near = 0.12, off: far } = {}) {
  const p0 = part(name), left = p0.side === 'R' ? M.left.get(p0.name) : p0, twin = (q) => left.inside([-q[0], q[1], q[2]]); // the courses are drawn mirrored on the left, where the muscle is not quite the same
  for (const both of [twin, undefined]) for (const k of far ? [1, 0.75, 0.5, 0.25, 0] : [0]) { // clear of the nerve it leaves, or as clear as the muscle allows
    const p = tryMotor(name, ref, { y, where, near, clear: k ? (q) => nearestOnPath(far.path, q).d > far.by * k : undefined, both }); if (p) return p;
  }
  throw new Error(`no place inside ${p0.name}`);
}
function tryMotor(name, ref, { y, where, near, clear = () => true, both = () => true }) {
  const p = part(name), n = p.idx.length / 3, step = Math.max(1, Math.floor(n / 500)), hi = p.hi[1] - (p.hi[1] - p.lo[1]) * y[0], lo = p.hi[1] - (p.hi[1] - p.lo[1]) * y[1]; let best = null, top = -1e9;
  for (let t = 0; t < n; t += step) {
    const c = mean([0, 1, 2].map((k) => p.v(p.idx[t * 3 + k]))), nr = p.normal(t); if (c[1] < lo || c[1] > hi || !where(c)) continue;
    const reach = -near * dist(c, ref); if (reach + 0.006 < top) continue;
    for (const k of [0.4, 0.8, 1.5, 3, 5]) { const q = round(add(c, nr, -k * mm)), e = Math.min(p.nearest(q).d, 0.004); if (e < (k - 0.05) * mm * 0.5) break; const s = e - near * dist(q, ref); if (s > top && clear(q) && p.inside(q) && both(q)) { top = s; best = q; } }
  }
  return best;
}

/** Shortest way between two points that keeps off the bones (A* on a 1 mm grid). It finds the foramina and notches by itself. */
function route(a, b, { keep = 1.0, like = 4, box = 14, not = () => false } = {}) {
  const g = 1 * mm, lo = [0, 1, 2].map((k) => Math.min(a[k], b[k]) - box * mm), size = [0, 1, 2].map((k) => Math.ceil((Math.max(a[k], b[k]) + box * mm - lo[k]) / g) + 1);
  const near = M.bones.filter((p) => [0, 1, 2].every((k) => p.lo[k] < lo[k] + size[k] * g + 0.004 && p.hi[k] > lo[k] - 0.004)), id = (c) => (c[0] * size[1] + c[1]) * size[2] + c[2];
  const pos = (c) => [lo[0] + c[0] * g, lo[1] + c[1] * g, lo[2] + c[2] * g], cell = (p) => [0, 1, 2].map((k) => Math.round((p[k] - lo[k]) / g)), free = new Map();
  const clear = (c) => { const i = id(c); let v = free.get(i); if (v === undefined) { const p = pos(c); v = like; for (const q of near) if (q.boxDistance(p) < like * mm) v = Math.min(v, q.signed(p, like * mm) * 1000); free.set(i, v); } return v; };
  const S = cell(a), T = cell(b), cost = new Map([[id(S), 0]]), prev = new Map(), heap = [[0, S]], done = new Set();
  const push = (e) => { let i = heap.push(e) - 1; while (i) { const j = (i - 1) >> 1; if (heap[j][0] <= e[0]) break; heap[i] = heap[j]; i = j; } heap[i] = e; };
  const pop = () => { const r = heap[0], e = heap.pop(); if (heap.length) { let i = 0; for (;;) { let j = i * 2 + 1; if (j >= heap.length) break; if (j + 1 < heap.length && heap[j + 1][0] < heap[j][0]) j++; if (heap[j][0] >= e[0]) break; heap[i] = heap[j]; i = j; } heap[i] = e; } return r; };
  while (heap.length) {
    const [, c] = pop(), i = id(c); if (done.has(i)) continue; done.add(i); if (i === id(T)) break;
    for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) {
      if (!x && !y && !z) continue; const n = [c[0] + x, c[1] + y, c[2] + z]; if (n.some((v, k) => v < 0 || v >= size[k])) continue;
      const j = id(n); if (done.has(j)) continue; const r = clear(n); if ((r < keep && dist(pos(n), b) > 2 * mm && dist(pos(n), a) > 2 * mm) || not(pos(n))) continue;
      const w = cost.get(i) + Math.hypot(x, y, z) * (1 + 2 * Math.max(0, like - r) / like); if (w < (cost.get(j) ?? 1e9)) { cost.set(j, w); prev.set(j, c); push([w + dist(pos(n), pos(T)) / g, n]); }
    }
  }
  if (!prev.has(id(T))) throw new Error(`no way around the bones from ${a.map((v) => v.toFixed(3))} to ${b.map((v) => v.toFixed(3))}`);
  const way = []; for (let c = T; c; c = prev.get(id(c))) way.push(pos(c)); way.reverse();
  let s = way; for (let k = 0; k < 6; k++) s = s.map((p, i) => (i && i < s.length - 1 ? lerp(p, lerp(s[i - 1], s[i + 1], 0.5), 0.6) : p)); // take the steps of the grid out
  s = s.map((p, i) => (i > 1 && i < s.length - 2 ? clearOf(p, Math.min(keep, 1) * 0.9) : p));
  const out = resample(s, 5 * mm); out[0] = a; out[out.length - 1] = b; return out;
}

/** Moves a waypoint out of the bones until it is `need` mm clear of them. */
function clearOf(p, need = 1.5) { let q = p; for (let k = 0; k < 12; k++) for (const b of M.bones) q = offBone(b, q, need * mm); return q; }
/** One step away from one bone, at most `most` metres. */
function offBone(b, q, need, most = 1) {
  if (b.boxDistance(q) > need) return q; const e = b.nearest(q, 0.03), inside = b.inside(q); if (!e.q || (!inside && e.d >= need)) return q;
  const v = e.d < 1e-6 ? b.normal(e.t) : mul(sub(q, e.q), (inside ? -1 : 1) / e.d); return add(q, v, Math.min(most, need + (inside ? e.d : -e.d) + 0.00002));
}

/* ---- from waypoints to a curve ---- */
function relax(points, { through = [], clear, r, fine = 2.5, under = 1.2 } = {}) {
  const s = spline(points, fine * mm), hold = new Set([0, s.length - 1, ...points.flatMap((p, i) => (p.fix ? [s.at[i]] : []))]), first = s.map((p) => p); let c = s.map((p) => p); delete c.at;
  const want = (clear ?? Math.min(1.2, r * 1000 * 0.6 + 0.3)) * mm, pierced = (n) => through.some((t) => n.startsWith(t));
  for (let k = 0; k < 44; k++) {
    const muscles = k < 26 && k % 2 === 0, last = k >= 38;
    c = c.map((p, i) => { if (hold.has(i)) return p; let q = lerp(p, lerp(c[i - 1], c[i + 1], 0.5), last ? 0.1 : 0.35); return lerp(q, first[i], last ? 0 : 0.04); });
    c = c.map((p, i) => {
      if (hold.has(i)) return p; let q = p;
      for (const b of M.bones) q = offBone(b, q, want, 1.5 * mm);
      if (muscles) for (const b of M.muscles) { if (pierced(b.name) || b.boxDistance(q) > 0.0003) continue; const e = b.quick(q, 0.02); if (e.d < 0.0003 && e.out) q = add(q, e.out, Math.min((0.0003 - e.d) * 0.7, 0.8 * mm)); }
      if (k % 4 === 3) { const e = M.cover.quick(q, 0.01), need = (under + r * 1000) * mm; if (e.d > -need && e.out) q = add(q, e.out, -(need + e.d)); }
      return q;
    });
  }
  return c;
}

const courses = {}, done = {};
const round = (p) => p.map((v) => Math.round(v * 1e4) / 1e4 + 0);
/** Adds a path to a nerve and returns its final points, so that a branch can start exactly on them. */
function path(id, points, r0, r1, to = '', opt = {}) {
  const c = relax(points, { ...opt, through: [...(opt.through ?? []), ...(to ? [to] : [])], r: (r0 + r1) / 2 * mm });
  let pts = []; for (let step = opt.step ?? 5; step > 1.6; step -= 0.8) { // closer points where a straight piece would cut through a bone
    pts = resample(c, step * mm).map(round); pts[0] = round(points[0]); pts[pts.length - 1] = round(points.at(-1));
    if (!pts.some((p, i) => i && [0, 0.25, 0.5, 0.75].some((t) => { const q = lerp(pts[i - 1], p, t); return M.bones.some((b) => b.boxDistance(q) === 0 && b.quick(q, 1 * mm).d < 0.0001 && b.inside(q)); }))) break;
  }
  (courses[id] ??= { paths: [] }).paths.push({ points: pts, r0: r0 * mm, r1: r1 * mm, to }); (done[id] ??= []).push(pts); if (process.argv.includes('--log')) console.log(id, courses[id].paths.length, to, Math.round(pathLength(pts) * 1000) + ' mm'); return pts;
}
const at = (pts, y) => pts.reduce((b, p) => (Math.abs(p[1] - y) < Math.abs(b[1] - y) ? p : b)); // point of a path at a height
const frac = (pts, t) => pts[Math.round((pts.length - 1) * t)];
const nearest = (pts, p) => pts.reduce((b, q) => (dist(q, p) < dist(b, p) ? q : b));
/** How far a branch has to come out of its trunk so that it can be seen: 2.5 mm past the surface of the trunk. */
const visible = (trunk, start) => { let r = 1.2; for (const [id, paths] of Object.entries(done)) paths.forEach((ps, k) => { if (ps.includes(start)) r = Math.max(r, courses[id].paths[k].r0 * 1000); }); return { path: trunk, by: (r + 2.5) * mm }; };
/** A branch from a trunk into a muscle: it leaves along the trunk and ends deep in the muscle.
    from: where it leaves (a point of the trunk); otherwise a little before the trunk is nearest to the muscle. */
function branch(id, trunk, name, { from, via = [], r = 0.8, y, where, near, to, lead = 12, through = [], round: around, clear } = {}) {
  const p = P(name); let start = from;
  if (!start) { const c = motor(name, trunk[Math.floor(trunk.length / 2)], { y, where, near: 0.02 }), i = Math.floor(nearestOnPath(trunk, c).i); let k = Math.min(i, trunk.length - 2), gone = 0; while (k > 0 && gone < lead * mm) { gone += dist(trunk[k], trunk[k - 1]); k--; } start = trunk[k]; }
  const last = via.at(-1) ?? start, end = motor(name, last, { y, where, near, off: visible(trunk, start) }), k = trunk.indexOf(start), L = dist(start, via[0] ?? end);
  const along = k >= 0 && k < trunk.length - 1 ? unit(sub(trunk[k + 1], start)) : unit(sub(via[0] ?? end, start)), turn = add(lerp(start, via[0] ?? end, 0.3), along, Math.min(0.2 * L, 6 * mm));
  const pts = around ? route(start, end, around === true ? {} : around) : [start, ...(L > 12 * mm ? [turn] : []), ...via, end];
  return path(id, pts, r, r * 0.7, to ?? p.base, { through, clear, step: 4 });
}

/* ================= spine: cord and roots ================= */
const C = ['', 'Atlas', 'Axis', 'Third cervical vertebra', 'Fourth cervical vertebra', 'Fifth cervical vertebra', 'Sixth cervical vertebra', 'Seventh cervical vertebra', 'First thoracic vertebra', 'Second thoracic vertebra'];
const cy = (i) => (P(C[i]).lo[1] + P(C[i]).hi[1]) / 2, SPINE = M.bones.filter((b) => /vertebra|Atlas|Axis|disk|Occipital/.test(b.name));
/** Middle of the vertebral canal at height y: the free place in the midline, closed in all round, with the most room. */
function canal(y) {
  const segs = SPINE.flatMap((b) => b.segments(y)); let best = null, top = 0;
  const hit = (z, dx, dz) => segs.some(([a, b]) => { const ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-12) return false; const t = (a[0] * ez - (a[1] - z) * ex) / den, u = (a[0] * dz - (a[1] - z) * dx) / den; return t > 0 && t < 0.025 && u >= 0 && u <= 1; });
  for (let z = 0.02; z < 0.1; z += 0.0005) { let n = 0; for (let k = 0; k < 8; k++) n += hit(z, Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)); if (n < 5) continue; let c = 1; for (const b of SPINE) c = Math.min(c, b.signed([0, y, z], c + 1e-6)); if (c > top) { top = c; best = [0, y, z]; } }
  if (!best) throw new Error(`no canal at ${y}`); return best;
}
const T1low = P(C[8]).lo[1], cordTop = P('Atlas').hi[1] + 0.006;
const cordPts = [cordTop, cy(1), cy(2), cy(3), cy(4), cy(5), cy(6), cy(7), (cy(7) + cy(8)) / 2 - 2 * mm].map(canal); // 2 mm over the start of spinal-cord-thoracolumbar, so that no gap shows
const cord = path('spinal-cord-cervical', cordPts.map((p, i) => (i === 0 || i === cordPts.length - 1 ? fix(p) : p)), 4.6, 4.4, '', { clear: 5 });

// Foramina: root n leaves above vertebra n (C8 below C7, T1 below T1). `exit`: where it lies just outside, between the scalenes.
const SA = 'Scalenus anterior', SM = 'Scalenus medius', SP = 'Scalenus posterior', LC = 'Longus capitis', LS = 'Levator scapulae', SCM = 'Sternocleidomastoid';
const discY = (n) => (cy(n - 1) + cy(n)) / 2, tip = (n) => Math.min(...P(C[n]).verts().map((p) => p[0]));
const cordAt = (y) => at(cord, y);
function rootWay(n, exit) { return route(cordAt(discY(n) + (n > 5 ? 5 : 3) * mm), exit, { keep: n === 3 ? 1.2 : 0.9, like: 3, box: 8 }); }
const rootEnd = {}; // where each ventral ramus is clear of the vertebrae
const lateral = (n, y, out) => { const p = edge(C[n], y, 'lat', out); return p; };

/* ================= brachial plexus ================= */
const BP = 'brachial-plexus', rib1 = P('First rib'), scal = (y) => slot(y, [SA, SM], 'lat', 0.05, { reach: 9 });
const y5 = discY(5) - 5 * mm, y6 = discY(6) - 6 * mm, y7 = discY(7) - 7 * mm, y8 = discY(8) - 5 * mm;
const plexIn = { 5: scal(y5), 6: scal(y6), 7: scal(y7) };
const ribTop = (() => { const a = mean(P(SA).verts((p) => p[1] < P(SA).lo[1] + 0.004)), v = rib1.verts((p) => p[2] < a[2] - 3 * mm && p[2] > a[2] - 13 * mm).sort((p, q) => q[1] - p[1]); return mean(v.slice(0, Math.ceil(v.length / 2))); })(); // the groove behind the insertion of scalenus anterior
const coracoid = mean(P('Scapula').verts().sort((a, b) => b[2] - a[2]).slice(0, 25));
const PMi = 'Pectoralis minor', SUB = 'Subscapularis', SER = 'Serratus anterior', CB = 'Coracobrachialis', SCV = 'Subclavius', CL = 'Clavicle';
const armTop = P('Humerus').hi[1], armLow = P('Humerus').lo[1], arm = (t) => armTop + (armLow - armTop) * t;
// The line of the axillary artery, which the cords surround: over the first rib, behind the clavicle, behind pectoralis minor, along coracobrachialis
const overRib = off(ribTop, 'up lat', 5), scv = P(SCV), clavY = scv.hi[1] - 8 * mm;
const underClav = slot(P(SER).hi[1] - 7 * mm, [CL, SER], 'ant', 0.1, { from: add(edge(SER, P(SER).hi[1] - 7 * mm, 'ant'), [-6 * mm, 0, -2 * mm]) }), behindClav = slot(clavY, [SCV, 'Second rib'], 'lat', 0.3, { bone: 2.5 }), axIn = slot(coracoid[1] - 8 * mm, [PMi, SER, SUB], 'ant', 0.1), axMid = edge(CB, coracoid[1] - 24 * mm, 'med post', 5), axLow = edge(CB, arm(0.2), 'med post', 4);
const axis = [overRib, behindClav, axIn, axMid, axLow], around = (p, d, by) => off(p, d, by);
// roots -> trunks (stacked between the scalenes) -> divisions behind the clavicle -> cords
const R0 = 1.7, R1 = 1.9, trunkUp = clearOf(off(overRib, 'up ant', 4.5), 2), trunkMid = clearOf(overRib, 2), trunkLow = clearOf(off(overRib, 'post', 3.4), 1.8);
const cordAtPoint = (k, i) => around(axis[i], { L: 'lat ant', P: 'post', M: 'med' }[k], { 1: 2.2, 2: 3, 3: 3, 4: 3 }[i]);
const squeeze = (k) => clearOf(off(underClav, { L: 'up', P: 'post', M: 'med down' }[k], 2.2), 1.5); // through the narrow gap between clavicle and chest wall
const mainRoot = rootWay(7, plexIn[7]);
const midTrunk = path(BP, [...mainRoot.map((p, i) => (i ? p : fix(p))), fix(trunkMid), squeeze('P'), clearOf(cordAtPoint('P', 1)), cordAtPoint('P', 2), fix(cordAtPoint('P', 3)), cordAtPoint('P', 4)], R0 + 0.2, 2.1, '', { through: [SM], clear: 0.9 });
const c5 = path(BP, [...rootWay(5, plexIn[5]), slot(y6 + 3 * mm, [SA, SM], 'lat ant', 0.3), fix(trunkUp)], R0, R1, '', { clear: 0.9 });
const c6 = path(BP, [...rootWay(6, plexIn[6]), fix(near2(c5, 0.75))], R0, R1, '', { clear: 0.9 });
const latCord = path(BP, [fix(trunkUp), squeeze('L'), clearOf(cordAtPoint('L', 1)), cordAtPoint('L', 2), fix(cordAtPoint('L', 3)), cordAtPoint('L', 4)], R1, 2, '', {});
const c8 = path(BP, [...rootWay(8, slot(y8, [SM, rib1], 'ant', 0.2, { reach: 10 })), fix(trunkLow)], R0, R1, '', { through: [SM], clear: 0.9 });
const t1 = path(BP, route(cord.at(-1), trunkLow, { keep: 0.9, like: 4, box: 14 }), R0 - 0.2, R1, '', { through: [SM], clear: 0.9 });
const medCord = path(BP, [fix(trunkLow), squeeze('M'), clearOf(cordAtPoint('M', 1)), cordAtPoint('M', 2), fix(cordAtPoint('M', 3)), cordAtPoint('M', 4)], R1, 2, '', {});
path(BP, [near2(latCord, 0.12), fix(at2(midTrunk, axis[1]))], 1.3, 1.3); // posterior division of the upper trunk
path(BP, [near2(medCord, 0.12), fix(at2(midTrunk, lerp(axis[1], axis[2], 0.3)))], 1.3, 1.3); // of the lower trunk
path(BP, [at2(midTrunk, lerp(axis[0], axis[1], 0.3)), fix(at2(latCord, lerp(axis[1], axis[2], 0.3)))], 1.3, 1.3); // anterior division of the middle trunk
branch(BP, c6, SA, { r: 0.7 }); branch(BP, midTrunk.slice(0, 12), SM, { r: 0.7 }); branch(BP, c8, SP, { r: 0.7 }); branch(BP, c6, 'Longus colli (inferior oblique part)', { r: 0.7, clear: 1, round: { keep: 0.8, like: 3, box: 6 } });
function near2(pts, t) { return frac(pts, t); } function at2(pts, p) { return nearest(pts, p); }

/* ---- branches of the plexus to the shoulder ---- */
const RMi = 'Rhomboid minor', RMa = 'Rhomboid major', scap = P('Scapula'), medialEdge = (y) => edge('Scapula', y, 'med post', 0);
{ const id = 'dorsal-scapular', ys = [P(RMi).lo[1] + 0.3 * (P(RMi).hi[1] - P(RMi).lo[1]), scap.lo[1] + 0.62 * (scap.hi[1] - scap.lo[1]), scap.lo[1] + 0.25 * (scap.hi[1] - scap.lo[1])];
  const deep = (n, y) => { const e = medialEdge(y); return slot(y, [n, SER], 'ant', 0.1, { from: off(e, 'med', 6), reach: 9, bone: 2 }); };
  const main = path(id, [near2(c5, 0.62), core(SM, y6, 'lat', 0.2), slot(y7, [LS, SP], 'lat', 0.1), slot(scap.hi[1] + 5 * mm, [LS, 'Serratus posterior superior'], 'lat', 0.1), deep(RMi, scap.lo[1] + 0.8 * (scap.hi[1] - scap.lo[1])), deep(RMa, ys[1]), deep(RMa, (ys[1] + ys[2]) / 2), deep(RMa, ys[2]), motor(RMa, deep(RMa, ys[2]), { y: [0.6, 1], near: 0.3 })], 1.0, 0.6, RMa, { through: [SM, SP] });
  branch(id, main, LS, { y: [0.35, 0.95], r: 0.7 }); branch(id, main, RMi, { r: 0.7, near: 0.3 }); branch(id, main, RMa, { y: [0.2, 0.5], r: 0.7 }); }
{ const id = 'long-thoracic', S = P(SER), y = (t) => S.hi[1] + (S.lo[1] - S.hi[1]) * t, side = (t) => edge(S, y(t), 'lat', 1.4), sm = edge(SM, y7 - 14 * mm, 'lat')[2];
  const outer = (h, z) => { const xs = S.segments(h).flatMap(([a, b]) => ((a[1] < z) !== (b[1] < z) ? [a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])] : [])); return xs.length ? [Math.min(...xs) - 1.4 * mm, h, z] : edge(S, h, 'lat ant', 2); }; // outer surface at a given depth
  const main = path(id, [near2(c6, 0.62), core(SM, y7, 'lat', 0.25), off(edge(SM, y7 - 14 * mm, 'lat', 2), 'post', 1), outer(S.hi[1] - 7 * mm, sm - 6 * mm), outer(S.hi[1] - 18 * mm, sm - 12 * mm), outer(S.hi[1] - 42 * mm, sm - 15 * mm), side(0.2), side(0.32), side(0.45), side(0.6), side(0.75), motor(S, side(0.85), { near: 0.4 })], 1.1, 0.6, SER, { through: [SM] });
  path(id, [near2(c5, 0.7), core(SM, y6 - 5 * mm, 'lat', 0.3), fix(at2(main, core(SM, y7 - 9 * mm)))], 0.8, 0.8, '', { through: [SM] });
  path(id, [near2(midTrunk, 0.16), fix(at2(main, edge(SM, y7 - 14 * mm, 'lat', 2)))], 0.8, 0.8, '', { through: [SM] });
  for (const t of [0.25, 0.4, 0.55, 0.7]) branch(id, main, SER, { from: at(main, y(t)), y: [t, t + 0.12], r: 0.6, near: 0.5 }); }
const SS = 'Supraspinatus', IS = 'Infraspinatus';
{ const id = 'suprascapular', s = P(SS), inSS = motor(SS, scap.centre, { near: 0.05, where: (p) => p[0] > s.lo[0] + 0.5 * (s.hi[0] - s.lo[0]) && p[0] < s.lo[0] + 0.75 * (s.hi[0] - s.lo[0]) }), before = slot(clavY + 6 * mm, ['Omohyoid', SER], 'lat', 0.2);
  const way = route(before, inSS, { box: 25 }), sup = path(id, [near2(latCord, 0), off(lerp(near2(latCord, 0), before, 0.5), 'up', 2), before, ...way.slice(2, -1), inSS], 1.3, 1.0, SS, { through: [SS, 'Trapezius', 'Omohyoid', 'Subclavius'] });
  const inIS = motor(IS, inSS, { y: [0.3, 0.6], where: (p) => p[0] > P(IS).lo[0] + 0.4 * (P(IS).hi[0] - P(IS).lo[0]), near: 0.05 });
  path(id, route(sup.at(-1), inIS, { box: 25 }), 1.0, 0.7, IS, { through: [SS, IS] }); }
{ const id = 'subclavian-nerve'; path(id, [near2(latCord, 0), off(lerp(near2(latCord, 0), scv.centre, 0.5), 'ant', 2), motor(SCV, near2(latCord, 0), { near: 0.3 })], 0.7, 0.5, SCV); }
const PMc = 'Pectoralis major (clavicular part)', PMs = 'Pectoralis major (sternocostal part)', PMa = 'Pectoralis major (abdominal part)';
{ const id = 'lateral-pectoral', a = at2(latCord, lerp(axis[1], axis[2], 0.5)), v = edge(PMi, a[1] - 6 * mm, 'med ant', 3);
  const main = path(id, [a, v, motor(PMc, v, { y: [0.15, 0.7], near: 0.2 })], 1.0, 0.6, 'Pectoralis major'); branch(id, main, PMs, { from: frac(main, 0.5), y: [0.1, 0.5], near: 0.15, r: 0.7 }); }
{ const id = 'medial-pectoral', a = at2(medCord, axis[2]), into = core(PMi, a[1] - 14 * mm); const main = path(id, [a, into, motor(PMs, into, { y: [0.3, 0.75], where: (p) => p[0] < P(PMs).centre[0], near: 0.3 })], 1.0, 0.6, 'Pectoralis major', { through: [PMi] });
  branch(id, main, PMi, { from: frac(main, 0.3), r: 0.6, y: [0.3, 0.8] }); branch(id, main, PMa, { from: frac(main, 0.6), r: 0.7, y: [0.1, 0.5], through: [PMi] }); }
const TM = 'Teres major', LD = 'Latissimus dorsi';
{ const a = at2(midTrunk, lerp(axis[1], axis[2], 0.7)); path('upper-subscapular', [a, off(motor(SUB, a, { y: [0.1, 0.45], near: 0.3 }), 'med ant', 3), motor(SUB, a, { y: [0.1, 0.45], near: 0.3 })], 0.9, 0.6, SUB); }
{ const id = 'lower-subscapular', a = at2(midTrunk, axis[3]), main = path(id, [a, motor(TM, a, { y: [0, 0.45], near: 0.25 })], 1.0, 0.6, TM); branch(id, main, SUB, { from: frac(main, 0.35), y: [0.4, 0.9], r: 0.7, near: 0.3 }); }
{ const id = 'thoracodorsal', a = at2(midTrunk, lerp(axis[2], axis[3], 0.6)), on = (y) => { const e = edge(LD, y, 'ant', 0); return slot(y, [LD, SER], 'ant', 0.05, { from: off(e, 'post med', 9), reach: 10 }); };
  const main = path(id, [a, slot(arm(0.2), [TM, SER], 'ant', 0.03), slot(arm(0.27), [TM, SER], 'ant', 0.03), on(arm(0.4)), on(arm(0.5)), on(arm(0.6)), motor(LD, on(arm(0.65)), { y: [0.35, 0.6], near: 0.4 })], 1.2, 0.7, LD); branch(id, main, LD, { from: at(main, arm(0.42)), y: [0.25, 0.45], r: 0.7, near: 0.4 }); }

/* ================= arm ================= */
const BL = 'Biceps brachii (long head)', BS = 'Biceps brachii (short head)', BR = 'Brachialis', BRD = 'Brachioradialis', TL = 'Triceps brachii (long head)', TT = 'Triceps brachii (lateral head)', TD = 'Triceps brachii (medial head)', HU = 'Humerus', RA = 'Radius', UL = 'Ulna';
const elbow = P(RA).hi[1], wrist = P(RA).lo[1], fore = (t) => elbow + (wrist - elbow) * t;
const surface = (y, name, d, deep = 2.2) => { const c = part(name).section(y).c, v = dir(d); let k = 0.002; while (M.depth(add(c, v, k)) > deep * mm && k < 0.15) k += 0.0005; return add(c, v, k); }; // just under the cover
{ const id = 'musculocutaneous', a = latCord.at(-1);
  const main = path(id, [fix(a), core(CB, arm(0.26)), slot(arm(0.36), [BS, CB, HU], 'ant', 0.1), slot(arm(0.45), [BL, BS, BR]), slot(arm(0.55), [BL, BS, BR]), slot(arm(0.65), [BL, BR], 'lat', 0.1), slot(arm(0.76), [BL, BR], 'lat', 0.25), slot(arm(0.86), [BL, BR], 'lat', 0.5), slot(arm(0.93), [BL, BRD, BR], 'ant', 0.5), surface(elbow + 1 * mm, BL, 'ant lat', 2.5), surface(fore(0.12), BRD, 'ant'), surface(fore(0.35), BRD, 'ant'), surface(fore(0.6), BRD, 'ant lat'), surface(fore(0.85), RA, 'ant lat')], 1.7, 0.7, '', { through: [CB] });
  branch(id, main, CB, { from: at(main, arm(0.22)), y: [0.3, 0.7], r: 0.8, near: 0.2 }); branch(id, main, BL, { from: at(main, arm(0.42)), y: [0.45, 0.7], r: 0.9 }); branch(id, main, BS, { from: at(main, arm(0.4)), y: [0.4, 0.7], r: 0.9 }); branch(id, main, BR, { from: at(main, arm(0.58)), y: [0.35, 0.7], r: 0.9 }); }
const DA = 'Deltoid (acromial part)', DC = 'Deltoid (clavicular part)', DS = 'Deltoid (spinal part)', Tm = 'Teres minor';
{ const id = 'axillary', a = at2(midTrunk, axis[3]), y0 = P(TM).hi[1] - 1 * mm, q = slot(y0, [HU, TL], 'med', 0.05), back = slot(y0 + 1 * mm, [HU, DS, TT], 'post', 0.1), outer = slot(y0, [HU, DA], 'lat', 0.05), front = slot(y0 - 1 * mm, [HU, DC], 'lat ant', 0.1);
  const main = path(id, [a, edge(SUB, y0 + 4 * mm, 'lat', 2), q, back, outer, front, motor(DC, front, { y: [0.4, 0.8], near: 0.3 })], 1.6, 0.8, 'Deltoid', { clear: 1.5 });
  branch(id, main, Tm, { from: nearest(main, lerp(q, back, 0.5)), r: 0.8, y: [0.1, 0.9], near: 0.3 }); branch(id, main, DS, { from: nearest(main, back), r: 0.9, y: [0.2, 0.7], near: 0.2 }); branch(id, main, DA, { from: nearest(main, outer), r: 0.9, y: [0.35, 0.8], near: 0.2 });
  path(id, [nearest(main, back), slot(y0 - 16 * mm, [DS, TT], 'post lat', 0.3), surface(y0 - 34 * mm, HU, 'post lat')], 0.8, 0.5, '', { through: [DS] }); }
const ED = 'Extensor digitorum', EDM = 'Extensor digiti minimi', EL = 'Extensor carpi radialis longus', EB = 'Extensor carpi radialis brevis', SUP = 'Supinator', APL = 'Abductor pollicis longus', EPB = 'Extensor pollicis brevis', EPL = 'Extensor pollicis longus', EI = 'Extensor indicis', EUh = 'Extensor carpi ulnaris (humeral head)', EUu = 'Extensor carpi ulnaris (ulnar head)';
const groove = [slot(arm(0.29), [CB, LD], 'post', 0.05), slot(arm(0.35), [CB, LD], 'med', 0.05), slot(arm(0.41), [TD, LD], 'post', 0.05), slot(arm(0.445), [TD, TL], 'lat', 0.05), slot(arm(0.485), [HU, TT, TD], 'post', 0.1), slot(arm(0.54), [HU, TT, TD], 'post lat', 0.15), slot(arm(0.635), [HU, TT, BR], 'post lat', 0.15), slot(arm(0.7), [BR, BRD, HU], 'lat', 0.02), slot(arm(0.77), [BR, BRD], 'med', 0.03), slot(arm(0.86), [BR, BRD], 'med', 0.03), slot(arm(0.93), [BR, BRD], 'post', 0.05)];
const split = slot(fore(0.015), [BRD, BR, RA], 'ant', 0.03);
const radial = path('radial', [fix(midTrunk.at(-1)), ...groove, fix(split), slot(fore(0.13), [BRD, SUP, 'Pronator teres (humeral head)'], 'ant', 0.05), slot(fore(0.26), [BRD, 'Pronator teres (humeral head)', EL], 'lat', 0.05), slot(fore(0.43), [BRD, EL], 'med', 0.1), slot(fore(0.6), [BRD, EL], 'med', 0.05), slot(fore(0.72), [BRD, EL], 'lat', 0.3), surface(fore(0.85), RA, 'lat post', 1.8), surface(wrist - 8 * mm, 'Scaphoid', 'lat post', 1.8), surface(P('Second metacarpal bone').hi[1] - 14 * mm, 'Second metacarpal bone', 'post lat', 1.6)], 2.1, 0.7);
{ const id = 'radial', t = radial;
  branch(id, t, TL, { from: at(t, arm(0.3)), y: [0.25, 0.5], r: 1 }); branch(id, t, TT, { from: at(t, arm(0.44)), y: [0.3, 0.6], r: 1 }); branch(id, t, TD, { from: at(t, arm(0.42)), y: [0.4, 0.75], r: 1 });
  path(id, [at(t, arm(0.47)), core(TD, arm(0.62), 'lat', 0.3), core(TD, arm(0.8), 'lat', 0.25), slot(arm(0.96), ['Anconeus', HU], 'post', 0.1), motor('Anconeus', core('Anconeus', fore(0.05)), { near: 0.2 })], 0.8, 0.5, 'Anconeus', { through: ['Triceps'] });
  branch(id, t, BRD, { from: at(t, arm(0.76)), y: [0.2, 0.45], r: 0.9 }); branch(id, t, EL, { from: at(t, arm(0.87)), y: [0.1, 0.35], r: 0.9, through: [BRD] }); branch(id, t, BR, { from: at(t, arm(0.7)), y: [0.5, 0.75], r: 0.7 });
  const h = at(t, P('Scaphoid').centre[1]); for (const [f, s] of [['thumb', 'post med'], ['index finger', 'post'], ['middle finger', 'post']]) { const p = P(`Proximal phalanx of ${f}`), y = p.hi[1] - 0.45 * (p.hi[1] - p.lo[1]); path(id, [h, surface(p.hi[1] + 14 * mm, f === 'thumb' ? 'First metacarpal bone' : f === 'index finger' ? 'Second metacarpal bone' : 'Third metacarpal bone', 'post', 1.6), surface(y, p, s, 1.4)], 0.6, 0.4, '', { under: 0.8 }); } }
{ const id = 'posterior-interosseous', inSup = (t, d) => core(SUP, fore(t), d, 0.45);
  const main = path(id, [fix(split), inSup(0.08, 'lat ant'), inSup(0.15, 'lat'), inSup(0.23, 'lat post'), slot(fore(0.34), [ED, EDM, SUP], 'ant', 0.05), slot(fore(0.46), [APL, ED, EDM], 'med', 0.03), slot(fore(0.6), [APL, ED, EDM], 'med', 0.03), slot(fore(0.77), [EPL, ED, EDM], 'ant', 0.03), slot(fore(0.9), [EI, ED, RA], 'lat', 0.05), slot(fore(0.985), [EI, ED, 'Scaphoid'], 'ant', 0.1)], 1.4, 0.6, '', { through: [SUP] });
  const b = (n, t, y, o = {}) => branch(id, main, n, { from: at(main, fore(t)), y, r: 0.7, ...o });
  branch(id, radial, EB, { from: nearest(radial, split), via: [slot(fore(0.03), [EL, SUP, BRD], 'lat', 0.02, { bone: 2 })], y: [0.15, 0.35], r: 0.8, through: [SUP], near: 0.3 }); b(SUP, 0.06, [0.1, 0.35]); b(SUP, 0.16, [0.4, 0.75]);
  b(ED, 0.3, [0.2, 0.45]); b(EDM, 0.32, [0.25, 0.5]); b(EUh, 0.31, [0.25, 0.5]); b(EUu, 0.42, [0.1, 0.6]); b(APL, 0.45, [0.2, 0.6]); b(EPB, 0.62, [0, 0.5]); b(EPL, 0.55, [0.1, 0.5]); b(EI, 0.75, [0.05, 0.35]); }

/* ---- median ---- */
const PTh = 'Pronator teres (humeral head)', PTu = 'Pronator teres (ulnar head)', FSh = 'Flexor digitorum superficialis (humeroulnar head)', FSr = 'Flexor digitorum superficialis (radial head)', FDP = 'Flexor digitorum profundus', FPL = 'Flexor pollicis longus', FCR = 'Flexor carpi radialis', PL = 'Palmaris longus', PQ = 'Pronator quadratus', IOM = 'Interosseous membrane of forearm', FR = 'Flexor retinaculum of wrist', FUh = 'Flexor carpi ulnaris (humeral head)', FUu = 'Flexor carpi ulnaris (ulnar head)';
const tunnel = P(FR).centre[1], palmY = P('Third metacarpal bone').hi[1] - 0.18 * (P('Third metacarpal bone').hi[1] - P('Third metacarpal bone').lo[1]);
const medianStart = edge(CB, arm(0.3), 'med', 2.5);
const median = path('median', [fix(latCord.at(-1)), medianStart, edge(CB, arm(0.36), 'med ant', 2.2), slot(arm(0.45), [BS, CB], 'med', 0.4), slot(arm(0.55), [BS, BR], 'med', 0.4), slot(arm(0.65), [BS, BR], 'med', 0.5), slot(arm(0.76), [BS, BR], 'med', 0.5), slot(arm(0.86), [BL, BR], 'med', 0.12), slot(arm(0.94), [BR, PTh, BL], 'ant', 0.03), slot(fore(0.03), [PTh, BR, BL], 'med', 0.03), slot(fore(0.13), [PTh, PTu], 'med', 0.02), slot(fore(0.26), [FSr, FSh, FDP], 'ant', 0.02), slot(fore(0.43), [FSr, FSh, FDP]), slot(fore(0.6), [FSr, FSh, FDP]), slot(fore(0.78), [FSr, FSh, FDP], 'lat', 0.03), slot(fore(0.91), [FSr, FPL, FCR], 'med', 0.03), slot(wrist - 2 * mm, [FSh, FPL, PL], 'ant', 0.03), slot(tunnel, [FR, FSh, FPL], 'ant', 0.03), slot(palmY, [PL, FSh], 'lat', 0.05)], 2.0, 1.5, '', { through: [FSh] });
path('median', [fix(medCord.at(-1)), fix(median.find((p) => p[1] < arm(0.3)))], 1.6, 1.8); // the medial root; the lateral root is the start of the main path

/** A digital nerve: along one side of a finger, on the palm side, to the last phalanx. s = -1 lateral, 1 medial. */
function digital(id, start, finger, s, via = []) {
  const bones = (finger === 'thumb' ? ['Proximal', 'Distal'] : ['Proximal', 'Middle', 'Distal']).map((k) => P(`${k} phalanx of ${finger}`)), ax = unit(sub(bones.at(-1).centre, bones[0].centre)), side0 = finger === 'thumb' ? unit([1, 0.9, 0.5]) : [1, 0, 0], side = unit(add(side0, ax, -dot(side0, ax)));
  let palm = [side[1] * ax[2] - side[2] * ax[1], side[2] * ax[0] - side[0] * ax[2], side[0] * ax[1] - side[1] * ax[0]]; if (palm[2] < 0) palm = mul(palm, -1);
  const out = (b, v) => Math.max(...b.verts().map((p) => dot(sub(p, b.centre), v)));
  const pts = bones.map((b, i) => add(add(b.centre, side, s * (out(b, side) * 0.72 + (i < bones.length - 1 ? 0.0008 : 0.0002))), palm, out(b, palm) * 0.45 + 0.0005)); // the last bone is thin: closer to it
  return path(id, [start, ...via, ...pts], 0.7, 0.4, '', { under: 0.4, clear: 0.6, through: ['Flexor digitorum', 'Flexor pollicis', 'Lumbricals', 'Adductor', 'Abductor', 'Palmaris', 'Flexor digiti'] });
}
const web = (a, b) => { const p = P(`Proximal phalanx of ${a}`), q = P(`Proximal phalanx of ${b}`), y = Math.min(p.hi[1], q.hi[1]) + 6 * mm, m = lerp(p.centre, q.centre, 0.5); return shell('front', m[0], y, -1); };
const LU = 'Lumbricals of hand', PI = 'Palmar interossei of hand', DI = 'Dorsal interossei of hand', APB = 'Abductor pollicis brevis', OPP = 'Opponens pollicis', FPs = 'Flexor pollicis brevis (superficial head)', FPd = 'Flexor pollicis brevis (deep head)', ADo = 'Adductor pollicis (oblique head)', ADt = 'Adductor pollicis (transverse head)', ADM = 'Abductor digiti minimi of hand', FDM = 'Flexor digiti minimi brevis of hand', ODM = 'Opponens digiti minimi of hand';
const fx = (f) => P(`Proximal phalanx of ${f}`).centre[0];
{ const id = 'median', b = (n, t, y, o = {}) => branch(id, median, n, { from: at(median, fore(t)), y, r: 0.8, ...o });
  b(PTh, -0.05, [0.15, 0.5]); b(PTu, 0.06, [0.2, 0.7], { r: 0.6 }); b(FCR, 0.08, [0.15, 0.4]); b(PL, 0.1, [0.1, 0.35], { r: 0.7, through: [FCR, FSh] }); b(FSh, 0.18, [0.2, 0.45]); b(FSr, 0.3, [0.2, 0.6]);
  const end = median.at(-1), rec = nearest(median, off(end, 'up', 7));
  for (const n of [APB, OPP, FPs]) branch(id, median, n, { from: rec, r: 0.6, y: [0.3, 0.9], where: (p) => p[0] > fx('thumb'), near: 0.3, through: [APB, OPP, FPs, PL] });
  for (const f of ['index finger', 'middle finger']) branch(id, median, LU, { from: end, r: 0.5, near: 0.15, where: (p) => Math.abs(p[0] - fx(f) - 0.004) < 0.007, through: ['Flexor digitorum', PL] });
  { const m = P('First metacarpal bone'), y = m.lo[1] + 0.3 * (m.hi[1] - m.lo[1]); digital(id, end, 'thumb', -1, [edge(m, y + 6 * mm, 'med ant', 5), edge(m, y, 'ant', 3)]); digital(id, end, 'thumb', 1, [edge(m, y, 'med ant', 3)]); } digital(id, end, 'index finger', -1);
  digital(id, end, 'index finger', 1, [web('index finger', 'middle finger')]); digital(id, end, 'middle finger', -1, [web('index finger', 'middle finger')]); digital(id, end, 'middle finger', 1, [web('middle finger', 'ring finger')]); digital(id, end, 'ring finger', -1, [web('middle finger', 'ring finger')]); }
{ const id = 'anterior-interosseous', main = path(id, [at(median, fore(0.17)), slot(fore(0.29), [FDP, RA, FSr], 'post', 0.05), slot(fore(0.37), [FDP, RA], 'post', 0.05), slot(fore(0.43), [FPL, FDP, IOM], 'post', 0.02), slot(fore(0.6), [FPL, FDP, IOM], 'ant', 0.03), slot(fore(0.7), [FPL, FDP, IOM], 'ant', 0.03), motor(PQ, core(PQ, fore(0.8)), { near: 0.2 })], 1.1, 0.6, PQ);
  branch(id, main, FPL, { from: at(main, fore(0.38)), y: [0.2, 0.55], r: 0.7 }); branch(id, main, FDP, { from: at(main, fore(0.33)), y: [0.2, 0.5], r: 0.7, where: (p) => p[0] < P(FDP).section(p[1])?.c[0] }); }

/* ---- ulnar ---- */
const epic = (() => { const v = P(HU).verts((p) => p[1] < arm(0.88)).sort((a, b) => b[0] - a[0]).slice(0, 20); return mean(v); })(); // medial epicondyle
const behindEpic = (() => { const y = epic[1], e = P(HU).segments(y).flat().filter(([x]) => x > epic[0] - 0.011 && x < epic[0] - 0.004).sort((a, b) => a[1] - b[1])[0]; return [e[0], y, e[1] - 2.2 * mm]; })();
const pis = P('Pisiform'), guyon = edge('Pisiform', pis.centre[1] - 1 * mm, 'lat ant', 2.2), hook = slot(P('Hamate').lo[1] + 2 * mm, [ADM, FDM], 'lat', 0.05);
const ulnar = path('ulnar', [fix(medCord.at(-1)), off(medianStart, 'med', 3), off(edge(CB, arm(0.355), 'med ant', 2.2), 'med ant', 2.5), slot(arm(0.41), [CB, LD, BS], 'med', 0.02), slot(arm(0.45), [CB, TD], 'med', 0.4), slot(arm(0.55), [TD, BS], 'med', 0.4), slot(arm(0.65), [TD, BR], 'med', 0.5), slot(arm(0.76), [TD, BR], 'med', 0.5), slot(arm(0.85), [TD, BR], 'med', 0.5), off(behindEpic, 'up med', 9), fix(behindEpic), slot(fore(0.02), [FUh, FUu], 'ant', 0.02), slot(fore(0.13), [FUh, FUu, FDP], 'ant', 0.02), slot(fore(0.26), [FUh, FUu, FDP], 'ant', 0.02), slot(fore(0.43), [FUh, FDP, FSh], 'post', 0.02), slot(fore(0.6), [FUh, FDP, FSh], 'post', 0.02), slot(fore(0.78), [FUh, FDP, FSh]), slot(fore(0.91), [FUh, FDP, FSh], 'ant', 0.03), slot(wrist - 3 * mm, [FUh, FDP, FSh], 'ant', 0.03), fix(guyon)], 1.8, 1.4, '', { through: [TD, FUu] });
{ const id = 'ulnar', b = (n, t, y, o = {}) => branch(id, ulnar, n, { from: at(ulnar, fore(t)), y, r: 0.8, ...o });
  b(FUh, 0.1, [0.2, 0.45]); b(FUu, 0.05, [0.15, 0.45]); b(FDP, 0.2, [0.15, 0.4], { where: (p) => p[0] > P(FDP).section(p[1])?.c[0] });
  const pal = [FDM, ADM, ODM], y1 = P('Third metacarpal bone').hi[1] - 0.3 * (P('Third metacarpal bone').hi[1] - P('Third metacarpal bone').lo[1]);
  const inDI = motor(DI, P('Second metacarpal bone').centre, { near: 0.1, where: (p) => p[0] < P('Second metacarpal bone').centre[0] - 0.002 });
  const arch = (n) => { const p = P(n), e = edge(p, y1, 'ant', 2); return e; };
  const deep = path(id, [guyon, hook, arch('Fourth metacarpal bone'), arch('Third metacarpal bone'), off(arch('Second metacarpal bone'), 'lat', 3), inDI], 1.1, 0.5, DI, { through: [ODM, FDM, PI, ADo, ADt, DI, ADM], clear: 0.9 });
  for (const n of pal) branch(id, deep, n, { from: nearest(deep, hook), r: 0.6, y: [0.3, 0.8], near: 0.2, through: pal });
  for (const [f, s] of [['ring finger', 0.003], ['little finger', 0.004]]) branch(id, deep, LU, { from: nearest(deep, arch('Fourth metacarpal bone')), r: 0.5, near: 0.1, where: (p) => Math.abs(p[0] - fx(f) + s) < 0.007 });
  branch(id, deep, PI, { from: nearest(deep, arch('Fourth metacarpal bone')), r: 0.5, near: 0.1, where: (p) => p[0] > fx('ring finger') - 0.003 }); branch(id, deep, PI, { from: nearest(deep, arch('Third metacarpal bone')), r: 0.5, near: 0.1, where: (p) => p[0] < fx('middle finger') });
  branch(id, deep, DI, { from: nearest(deep, arch('Fourth metacarpal bone')), r: 0.5, near: 0.1, where: (p) => p[0] > fx('ring finger') - 0.001 }); branch(id, deep, DI, { from: nearest(deep, arch('Third metacarpal bone')), r: 0.5, near: 0.1, where: (p) => Math.abs(p[0] - fx('middle finger') - 0.009) < 0.006 });
  branch(id, deep, ADo, { from: nearest(deep, arch('Third metacarpal bone')), r: 0.6, near: 0.1 }); branch(id, deep, ADt, { from: nearest(deep, arch('Third metacarpal bone')), r: 0.6, near: 0.1 }); branch(id, deep, FPd, { from: nearest(deep, arch('Second metacarpal bone')), r: 0.5, near: 0.1, through: [ADo, ADt] });
  const sup = shell('front', lerp(guyon, P('Proximal phalanx of little finger').centre, 0.4)[0], hook[1] - 8 * mm, -1.5), w = web('ring finger', 'little finger');
  digital(id, guyon, 'little finger', 1, [sup]); digital(id, guyon, 'little finger', -1, [sup, w]); digital(id, guyon, 'ring finger', 1, [sup, w]);
  path(id, [at(ulnar, fore(0.72)), off(edge(UL, fore(0.88), 'med', 3), 'post', 1), surface(P('Triquetral').centre[1], 'Triquetral', 'post med', 1.8), surface(P('Fifth metacarpal bone').centre[1], 'Fifth metacarpal bone', 'post', 1.6), surface(P('Proximal phalanx of little finger').centre[1] + 4 * mm, 'Proximal phalanx of little finger', 'post', 1.4)], 0.8, 0.4, '', { under: 0.8, through: [FUu, 'Extensor carpi ulnaris'] }); }

/* ================= neck ================= */
const LCs = 'Longus colli (superior oblique part)', LCi = 'Longus colli (inferior oblique part)', RCA = 'Rectus capitis anterior', RCL = 'Rectus capitis lateralis', DGp = 'Digastric (posterior belly)', DGa = 'Digastric (anterior belly)', SH = 'Stylohyoid', OMO = 'Omohyoid', SHY = 'Sternohyoid', STH = 'Sternothyroid', THY = 'Thyrohyoid', TrD = 'Trapezius (descending part)', TrT = 'Trapezius (transverse part)', TrA = 'Trapezius (ascending part)', SEC = 'Semispinalis capitis', TB = 'Temporal bone', OB = 'Occipital bone', MA = 'Mandible';
const CP = 'cervical-plexus', atlas = P('Atlas'), scmAt = (t) => P(SCM).hi[1] + (P(SCM).lo[1] - P(SCM).hi[1]) * t;
const y4 = discY(4) - 5 * mm, y3 = discY(3) - 2.5 * mm, y2 = discY(2) - 5 * mm, y1 = atlas.hi[1] + 1 * mm;
const exit4 = slot(y4, [SM, LC], 'lat', 0.3, { bone: 1.8 }), exit3 = slot(y3, [SM, LC], 'lat', 0.4, { bone: 1.8 }), exit2 = slot(y2, [LS, LC], 'lat', 0.05), exit1 = slot(y1, [RCL, RCA], 'ant', 0.03);
const nervePoint = edge(SCM, scmAt(0.46), 'post', 1.5); // where the skin branches come out behind sternocleidomastoid
{ const cl = P(CL).verts((p) => p[0] < P(CL).centre[0] + 5 * mm && p[0] > P(CL).centre[0] - 5 * mm), top = Math.max(...cl.map((p) => p[1])), cx = P(CL).centre[0];
  const c4 = path(CP, [...rootWay(4, exit4), nervePoint, surface(scmAt(0.62), SM, 'lat', 2.5), clearOf([cx, top + 2.5 * mm, mean(cl.filter((p) => p[1] > top - 3 * mm))[2]], 2), [cx, top - 4 * mm, shell('front', cx, top - 4 * mm, 1.2, 1.2)[2]], shell('front', cx, top - 16 * mm, 1, 2)], 1.6, 0.6, '', { clear: 0.9, under: 0.8 });
  const c3 = path(CP, [...rootWay(3, exit3), nervePoint, off(shell('side', scmAt(0.38), nervePoint[2] + 5 * mm, 1.2), 'up', 0), shell('side', scmAt(0.24), P(SCM).section(scmAt(0.24)).c[2] + 4 * mm, 1.2), shell('side', scmAt(0.11), P(MA).section(scmAt(0.13)).z0 - 6 * mm, 1.2)], 1.6, 0.6, '', { clear: 0.9, under: 0.8 }); // great auricular nerve
  const c2 = path(CP, [...rootWay(2, exit2), slot(scmAt(0.3), [SCM, LS], 'post', 0.1), off(edge(SCM, scmAt(0.24), 'post', 1), 'lat', 1), off(edge(SCM, scmAt(0.1), 'post', 1), 'lat', 1), shell('side', P(SCM).hi[1] + 14 * mm, P(SCM).section(scmAt(0.05)).z0, 1.2)], 1.5, 0.6, '', { clear: 0.9, under: 0.8, through: ['Splenius'] }); // lesser occipital nerve
  const c1 = path(CP, [...route(cordAt(y1), exit1, { keep: 0.6, like: 3, box: 10 }), off(edge('Atlas', cy(1) - 2 * mm, 'lat ant', 2), 'ant', 2), fix(nearest(c2, exit2))], 1.0, 1.0, '', { clear: 0.8 });
  const join = (a, b, y, side) => path(CP, [a, off(edge(C[side], y, 'lat ant', 3), 'ant', 1), fix(b)], 1.0, 1.0, '', { clear: 0.8 });
  join(nearest(c2, exit2), nearest(c3, exit3), cy(2), 2); join(nearest(c3, exit3), nearest(c4, exit4), cy(3), 3);
  path(CP, [nearest(c3, nervePoint), shell('side', scmAt(0.47), P(SCM).section(scmAt(0.47)).c[2], 1.2), off(shell('front', P(SCM).section(scmAt(0.5)).x1, scmAt(0.5), 1.2), 'up', 0), shell('front', P(OMO).section(scmAt(0.45)).c[0], scmAt(0.45), 1.2)], 0.8, 0.5, '', { under: 0.8 }); // transverse cervical nerve
  branch(CP, c3, LS, { from: nearest(c3, exit3), y: [0.1, 0.4], r: 0.7 }); branch(CP, c4, SM, { from: nearest(c4, exit4), y: [0.2, 0.5], r: 0.6 }); branch(CP, c2, LC, { from: nearest(c2, exit2), y: [0.1, 0.6], r: 0.6 }); branch(CP, c3, LCs, { from: nearest(c3, exit3), r: 0.6 });
  branch(CP, c1, RCA, { from: nearest(c1, exit1), r: 0.6 }); branch(CP, c1, RCL, { from: nearest(c1, exit1), r: 0.6 }); branch(CP, c2, SCM, { from: nearest(c2, slot(scmAt(0.3), [SCM, LS], 'post', 0.1)), y: [0.2, 0.4], r: 0.7 });
  path(CP, [nearest(c4, nervePoint), slot(P(TrD).hi[1] - 0.62 * (P(TrD).hi[1] - P(TrD).lo[1]), [TrD, LS], 'ant lat', 0.05), motor(TrD, nervePoint, { y: [0.6, 0.9], near: 0.2 })], 0.8, 0.5, 'Trapezius');
  branch(CP, c4, SA, { r: 0.6 });
  Object.assign(rootEnd, { c1, c2, c3, c4 }); }
const { c1: r1, c2: r2, c3: r3, c4: r4 } = rootEnd;

/* ---- the opening of the skull behind the styloid process (jugular foramen), found between temporal and occipital bone ---- */
const yJ = P(RCL).hi[1] - 1.5 * mm, jug = slot(yJ, [TB, OB], 'ant', 0.02, { from: lerp(core(SH, P(SH).hi[1] - 2 * mm), core(RCA, yJ), 0.3), reach: 6, bone: 1.8 });
const fossa = slot(yJ + 20 * mm, [TB, OB], 'med', 0.05, { from: off(jug, 'med post', 12), reach: 8, bone: 2.5 });
/** The carotid sheath: internal jugular vein, carotid artery and vagus run here. */
const sheath = { a: slot(cy(1) - 1 * mm, [SH, LC], 'ant', 0.03), b: slot(y3, [SCM, LC], 'ant', 0.03), c: slot(cy(4) - 6 * mm, [SCM, THY, LC], 'post', 0.03), d: slot(cy(6) - 6 * mm, [SCM, OMO, LCi], 'post', 0.03), e: slot(cy(7) - 18 * mm, [STH, LCi, SA], 'ant', 0.02), f: slot(P('Manubrium').hi[1] + 2 * mm, [STH, LCi], 'post', 0.05) };
{ const id = 'accessory', cs = [discY(5), discY(4), cy(3), cy(2), cy(1), cordTop].map((y, i) => (i ? off(canal(y), 'lat', 5.8) : cordAt(y)));
  const up = route(cs.at(-1), fossa, { box: 20, keep: 1.5 }), down = route(fossa, jug, { box: 16 }), over = slot(cy(6), [TrD, LS], 'ant lat', 0.03), t = (n, k) => P(n).hi[1] + (P(n).lo[1] - P(n).hi[1]) * k, mb = (y) => off(medialEdge(y), 'med', 6);
  const main = path(id, [...cs.slice(0, -1), ...up, ...down.slice(1), slot(cy(1) + 2 * mm, [DGp, RCL], 'ant', 0.02), slot(scmAt(0.2), [SCM, DGp], 'med', 0.03), core(SCM, scmAt(0.32), 'med', 0.3), off(edge(SCM, scmAt(0.42), 'post', 1.5), 'lat', 1), slot(cy(5) - 4 * mm, [SCM, LS], 'post', 0.05), over, slot(t(TrD, 0.93), [TrD, LS], 'ant', 0.03), slot(scap.hi[1] - 12 * mm, [TrT, LS], 'ant', 0.03, { from: off(core(LS, scap.hi[1] - 12 * mm), 'post lat', 7) }), slot(t(TrA, 0.2), [TrA, IS], 'ant', 0.02, { from: mb(t(TrA, 0.2)) }), slot(t(TrA, 0.35), [TrA, RMa], 'ant', 0.02, { from: mb(t(TrA, 0.35)) }), motor(TrA, mb(t(TrA, 0.45)), { y: [0.35, 0.6], near: 0.3 })], 1.1, 0.7, 'Trapezius', { clear: 0.9 });
  branch(id, main, SCM, { from: nearest(main, slot(scmAt(0.2), [SCM, DGp], 'med', 0.03)), y: [0.3, 0.5], r: 0.8 }); branch(id, main, TrD, { from: nearest(main, over), r: 0.8, y: [0.7, 0.95], near: 0.2 }); branch(id, main, TrT, { r: 0.8, near: 0.3 }); }

/* ---- vagus, glossopharyngeal, hypoglossal ---- */
const T = (n) => P(`${n} thoracic vertebra`), HY = P('Hyoid bone'), TC = P('Thyroid cartilage');
const before = (v, dx, dz) => { const q = P(v.name), y = q.centre[1], e = edge(q, y, 'ant', 0), s = q.section(y), half = 0.5 * Math.min(0.03, s.x1 - s.x0); return [-half * dx, y, e[2] + dz * mm]; }; // in front of a vertebral body; dx: 1 = its right edge
const vagus = path('vagus', [jug, sheath.a, sheath.b, sheath.c, sheath.d, sheath.e, sheath.f, before(T('Third'), 1.2, 16), before(T('Fourth'), 1.2, 13), before(T('Sixth'), 0.9, 8), before(T('Eighth'), 0.4, 7), [-0.003, P('Diaphragm').lo[1] + 0.68 * (P('Diaphragm').hi[1] - P('Diaphragm').lo[1]), before(T('Tenth'), 0, 9)[2]]], 1.6, 1.0);
{ const y = (HY.lo[1] + TC.hi[1]) / 2; path('vagus', [nearest(vagus, sheath.a), slot(cy(2), [LC, SCM, DGp], 'ant', 0.1), off(slot(HY.hi[1] - 2 * mm, [LC, HY], 'lat', 0.05), 'lat', 1), [TC.section(TC.hi[1] - 3 * mm).x0 * 0.9, y - 1 * mm, lerp(TC.centre, HY.centre, 0.5)[2]]], 0.8, 0.5, '', { through: [THY] }); } // superior laryngeal nerve
{ const y = HY.hi[1] + 14 * mm, tongue = [HY.lo[0] * 0.5, y, HY.lo[2] + 0.8 * (HY.hi[2] - HY.lo[2])]; path('glossopharyngeal', [off(jug, 'ant', 0.8), off(sheath.a, 'ant lat', 2.5), slot(cy(2), [SH, LC], 'lat', 0.04), off(tongue, 'post lat', 13), tongue], 1.0, 0.6); }
const hyoidHorn = [HY.lo[0] - 3 * mm, HY.hi[1] + 5 * mm, HY.centre[2]];
{ const id = 'hypoglossal', a = slot(yJ - 1 * mm, [OB, RCA, RCL], 'lat', 0.02, { reach: 9, bone: 1.6 }), my = P('Mylohyoid'), under = [HY.lo[0] * 0.75, my.hi[1] - 6 * mm, my.lo[2] + 0.35 * (my.hi[2] - my.lo[2])];
  const main = path(id, [a, off(sheath.a, 'post lat', 1.5), off(sheath.b, 'lat', 2.5), hyoidHorn, under, [HY.lo[0] * 0.3, my.hi[1] + 1 * mm, my.lo[2] + 0.6 * (my.hi[2] - my.lo[2])]], 1.3, 0.7, '', { through: ['Mylohyoid'] });
  branch(id, main, 'Geniohyoid', { from: nearest(main, under), r: 0.6 }); branch(id, main, THY, { from: nearest(main, hyoidHorn), r: 0.6, y: [0.1, 0.7], near: 0.3 });
  const an = 'ansa-cervicalis', turn = nearest(main, lerp(sheath.b, hyoidHorn, 0.4)), low = slot(cy(6) - 3 * mm, [SCM, OMO, SA], 'ant', 0.03);
  const loop = path(an, [turn, off(sheath.c, 'ant', 3), off(low, 'med up', 3), off(low, 'down', 2), off(low, 'lat post up', 5), off(slot(cy(5) - 1 * mm, [SCM, SA], 'post', 0.03), 'lat', 1), off(slot(cy(4), [SCM, SM], 'med', 0.02), 'ant', 1), fix(nearest(r3, exit3))], 0.9, 0.9, '', { clear: 0.9, step: 2.5 }); // superior root, loop, inferior root
  for (const [n, y] of [[OMO, [0.05, 0.5]], [SHY, [0.2, 0.6]], [STH, [0.2, 0.6]]]) branch(an, loop, n, { from: nearest(loop, low), r: 0.7, y, near: 0.2 });
}

/* ---- phrenic ---- */
{ const id = 'phrenic', y = (t) => P(SA).hi[1] + (P(SA).lo[1] - P(SA).hi[1]) * t, D = P('Diaphragm'), chest = (n, bone, tz, dx) => { const v = T(n), yy = v.centre[1], st = P(bone).section(yy), vz = edge(v, yy, 'ant')[2]; return [st.x0 - dx * mm, yy, vz + (st.z0 - vz) * tz]; };
  const over = (q, by = 3) => { let y = D.hi[1] + 0.01; while (y > D.lo[1] && D.nearest([q[0], y, q[2]]).d > by * mm) y -= 0.0005; return [q[0], y, q[2]]; }; // just above the dome
  const hub = over(chest('Eighth', 'Body of sternum', 0.45, 12)); // where it divides. The left dome lies lower, so its branches end where the two sides of the model meet: towards the middle, the back, the side and the front
  const main = path(id, [nearest(r4, exit4), edge(SA, y(0.42), 'ant lat', 1.4), edge(SA, y(0.65), 'ant', 1.4), edge(SA, y(0.88), 'ant med', 1.6), chest('Third', 'Manubrium', 0.55, 8), chest('Fifth', 'Body of sternum', 0.55, 12), chest('Seventh', 'Body of sternum', 0.5, 14), hub], 1.3, 0.9);
  path(id, [nearest(r3, exit3), off(slot(cy(4), [LC, SM], 'lat', 0.05), 'lat', 1), fix(nearest(main, edge(SA, y(0.42), 'ant lat', 1.4)))], 0.8, 0.8); path(id, [nearest(c5, plexIn[5]), fix(nearest(main, edge(SA, y(0.65), 'ant', 1.4)))], 0.8, 0.8, '', { through: [SA] });
  for (const [r, w] of [[0.9, (p) => p[0] > -0.03 && p[0] < -0.01 && p[2] > 0.085 && p[2] < 0.15], [0.8, (p) => p[0] < -0.03 && p[2] < 0.075], [0.8, (p) => p[0] < -0.09 && p[2] > 0.1], [0.8, (p) => p[0] < -0.02 && p[2] > 0.165]]) {
    const t = motor(D, hub, { y: [0, 0.45], where: w, near: 0.12 }), n = Math.max(1, Math.round(dist(hub, t) / 0.012) - 1); path(id, [hub, ...Array.from({ length: n }, (_, k) => over(lerp(hub, t, (k + 1) / (n + 1)), 2.5)), t], r, 0.5, 'Diaphragm'); } }

/* ================= face ================= */
const MD = 'Masseter (deep part)', MS = 'Masseter (superficial part)', TMP = 'Temporalis', LPu = 'Lateral pterygoid (upper head)', LPl = 'Lateral pterygoid (lower head)', MP = 'Medial pterygoid', BUC = 'Buccinator', OO = 'Orbicularis oculi (palpebral part)';
{ const id = 'facial', yS = P(DGp).hi[1] - 7 * mm, out = slot(yS, [SH, DGp], 'lat', 0.03, { bone: 1.6 }), ramY = P(MA).lo[1] + 0.62 * (P(MA).hi[1] - P(MA).lo[1]), par = off(edge(MA, ramY, 'post lat', 3), 'lat', 2); // stylomastoid foramen, then the parotid region behind the jaw
  const parotid = [Math.max(par[0], shell('side', par[1], par[2], 0.5)[0]), par[1], par[2]];
  const face = (name, o = {}) => { const t = motor(name, o.ref ?? parotid, { near: o.near ?? 0.08, y: o.y, where: o.where ?? ((p) => p[0] < 0), off: o.along && { path: o.along, by: 2.6 * mm } }), a = o.along ? (o.start = part0(o.along, t)) : parotid, n = Math.max(2, Math.round(dist(a, t) / 0.008)); return [...drape(a, t, n, o.gap ?? 1), t]; };
  const part0 = (div, t) => { const i = Math.floor(nearestOnPath(div, t).i), from = div.findIndex((p) => dist(p, parotid) < 0.002); return div[Math.max(from, from + Math.round((i - from) * 0.55))]; }; // where a twig leaves its division
  const start = [out, lerp(out, parotid, 0.5)], trunk = path(id, [...start, fix(parotid), ...face('Orbicularis oris', { where: (p) => p[0] < -0.012 })], 1.4, 0.6, 'Orbicularis oris', { under: 0.8, clear: 0.9 }), root = nearest(trunk, parotid);
  const go = (name, o = {}) => { const pts = o.pts ?? face(name, o); return path(id, [o.start ?? root, ...pts], o.r ?? 0.7, 0.45, P(name).base, { under: 0.7, clear: 1, step: 4, through: ['Masseter', 'Orbicularis', 'Zygomaticus', 'Temporoparietalis', ...(o.through ?? [])] }); };
  // the divisions on the face: temporal, zygomatic, buccal (the trunk itself) and marginal mandibular; the other muscles get twigs from the nearest one
  const temporal = go('Frontalis', { y: [0.3, 0.8], near: 0.1, r: 0.9 }), zygomatic = go('Levator labii superioris alaeque nasi', { r: 0.9 }), jawBranch = go('Mentalis', { r: 0.9 });
  go(OO, { along: temporal, y: [0, 0.4], where: (p) => p[0] < P(OO).centre[0] - 0.006 }); go('Temporoparietalis', { along: temporal, y: [0.3, 0.7], near: 0.1, gap: 2 });
  { const brow = nearest(temporal, shell('side', P(OO).hi[1] - 2 * mm, P(OO).lo[2] + 4 * mm, 1)), over = (n) => { const t = motor(n, brow, { near: 0.1, where: (p) => p[0] < 0 }), y = Math.max(t[1], P(OO).hi[1] - 1 * mm); return [...[0.35, 0.65, 0.88].map((k) => { const q = lerp(brow, t, k); return shell('front', q[0], brow[1] + (y - brow[1]) * Math.min(1, k * 1.5), 1); }), t]; }; for (const n of ['Corrugator supercilii', 'Procerus']) go(n, { start: brow, pts: over(n) }); }
  go(OO, { along: zygomatic, y: [0.6, 1], where: (p) => p[0] < P(OO).centre[0] }); for (const n of ['Zygomaticus major', 'Zygomaticus minor', 'Levator labii superioris', 'Nasalis']) go(n, { along: zygomatic });
  for (const n of ['Levator anguli oris', 'Depressor septi nasi', 'Risorius']) go(n, { along: trunk }); go(BUC, { along: trunk, where: (p) => p[2] > P(BUC).centre[2] + 0.002, y: [0.25, 0.8] });
  for (const n of ['Depressor anguli oris', 'Depressor labii inferioris']) go(n, { along: jawBranch }); go('Orbicularis oris', { along: jawBranch, y: [0.6, 0.95], where: (p) => p[0] < -0.008 }); // the lower lip
  const oc = P('Occipitalis'), t = motor('Occipitalis', parotid, { near: 0.1 }), behindEar = [0, 0.33, 0.66].map((k) => lerp([0, oc.lo[1] - 14 * mm, P(DGp).lo[2] + 8 * mm], [0, t[1], t[2]], k)).map((p) => shell('side', p[1], p[2], 1)); // posterior auricular nerve
  path(id, [nearest(trunk, start[1]), ...behindEar, t], 0.7, 0.45, 'Occipitalis', { under: 0.7, through: [SCM, 'Splenius', 'Trapezius'] });
  branch(id, trunk, DGp, { from: nearest(trunk, start[1]), r: 0.6, y: [0.2, 0.6], near: 0.3, to: 'Digastric' }); branch(id, trunk, SH, { from: nearest(trunk, start[1]), r: 0.6, y: [0.2, 0.7], near: 0.3 }); }
{ const id = 'mandibular', y0 = P(MP).hi[1] - 2 * mm, oval = slot(y0, [LPu, LPl], 'med post', 0.12, { bone: 2 }), mid = slot(P(LPl).lo[1] + 4 * mm, [LPl, MP], 'lat', 0.03), ram = P(MA).lo[1] + 0.6 * (P(MA).hi[1] - P(MA).lo[1]), inner = slot(ram, [MP, MA], 'lat', 0.1, { bone: 1.2, from: off(core(MP, ram), 'lat', 4) });
  const main = path(id, [oval, mid, off(slot(ram + 6 * mm, [MP, MA], 'lat', 0.1, { bone: 1.2, from: off(core(MP, ram + 6 * mm), 'lat', 4) }), 'up', 0), inner], 1.5, 0.9, '', { clear: 0.9 }); // to the opening of the canal in the lower jaw
  const high = frac(main, 0.2), condY = P(MA).hi[1], notch = (() => { const v = P(MA).verts((p) => p[0] < -0.03 && p[1] > ram + 8 * mm), zs = v.map((p) => p[2]), a = Math.min(...zs), b = Math.max(...zs); let best = null; for (let z = a + 0.004; z < b - 0.004; z += 0.001) { const c = v.filter((p) => Math.abs(p[2] - z) < 0.003); if (!c.length) continue; const m = c.sort((p, q) => q[1] - p[1])[0]; if (!best || m[1] < best[1]) best = m; } return best; })();
  const overNotch = off(notch, 'up', 4);
  path(id, [...route(high, overNotch, { keep: 1.2, box: 10 }), motor(MD, overNotch, { near: 0.3 })], 0.8, 0.5, 'Masseter', { clear: 1.2, step: 3, through: [LPu, LPl, 'Masseter', TMP] });
  for (const [w, t] of [[(p) => p[2] > P(TMP).centre[2] + 0.012, 0], [(p) => p[2] < P(TMP).centre[2], 1]]) { const e = motor(TMP, high, { y: [0.35, 0.7], where: w, near: 0.05 }); path(id, route(high, e, { box: 22, keep: 0.8 }), 0.8, 0.5, 'Temporalis', { through: [LPu, LPl, TMP], clear: 0.9 }); }
  for (const [n, f0] of [[LPu, high], [LPl, frac(main, 0.4)]]) branch(id, main, n, { from: f0, r: 0.6, near: 0.2, clear: 1.2, round: { keep: 1.6, box: 8 } }); branch(id, main, MP, { from: frac(main, 0.4), r: 0.6, near: 0.2 });
  const my = P('Mylohyoid'), ed = main.at(-1), body = (z, y) => { const segs = P(MA).segments(y).flatMap(([a, b]) => ((a[1] < z) !== (b[1] < z) ? [a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])] : [])).filter((x) => x < 0); return [Math.max(...segs) + 2 * mm, y, z]; }; // inner side of the lower jaw
  const zz = (k) => ed[2] + (my.hi[2] - ed[2]) * k, jaw = (k) => P(MA).lo[1] + k * (P(MA).hi[1] - P(MA).lo[1]), underJaw = off(slot(my.lo[1] + 3 * mm, ['Mylohyoid', MA], 'lat', 0.03, { from: [my.lo[0], 0, zz(0.6)] }), 'down', 1), mylo = path(id, [frac(main, 0.8), body(zz(0.2), jaw(0.42)), body(zz(0.38), jaw(0.27)), body(zz(0.52), jaw(0.17)), underJaw, motor(DGa, underJaw, { near: 0.5 })], 0.7, 0.45, 'Digastric', { through: ['Mylohyoid', DGa], clear: 1.1, step: 4 });
  branch(id, mylo, 'Mylohyoid', { from: frac(mylo, 0.65), r: 0.5, near: 0.3, where: (p) => p[0] < 0 });
  path(id, [frac(main, 0.4), body(zz(0.25), ram - 6 * mm), body(zz(0.55), my.hi[1] + 5 * mm), [my.lo[0] * 0.5, my.hi[1] + 5 * mm, zz(0.8)]], 1.0, 0.6, '', { through: [MP], clear: 1.2 }); // lingual nerve
  path(id, [...route(high, slot((P(LPl).hi[1] + P(LPl).lo[1]) / 2 + 2 * mm, [LPl, TMP], 'ant', 0.05), { keep: 1.2, box: 10 }), shell('side', P(BUC).hi[1] - 8 * mm, P(BUC).lo[2] + 12 * mm, 1), shell('side', P(BUC).centre[1], P(BUC).centre[2] + 3 * mm, 1)], 0.7, 0.45, '', { clear: 1, through: [LPu, LPl, BUC, TMP] }); // buccal nerve
  const ear = shell('side', condY - 1 * mm, P(MA).section(condY - 6 * mm).z0 - 3 * mm, 2.5); // in front of the ear
  path(id, [...route(high, off(edge(MA, condY - 14 * mm, 'post lat', 3), 'med', 1), { box: 14, keep: 0.8 }), ear, shell('side', condY + 22 * mm, ear[2] - 2 * mm, 1), shell('side', condY + 45 * mm, ear[2] - 4 * mm, 1)], 0.8, 0.5, '', { under: 0.7, clear: 0.8, through: ['Temporoparietalis', 'Masseter', LPu, LPl] }); } // auriculotemporal nerve

/* ================= dorsal rami ================= */
const dorsal = {}; // the back branch of each level
{ const id = 'cervical-dorsal-rami', OCI = 'Obliquus capitis inferior', OCS = 'Obliquus capitis superior', RMj = 'Rectus capitis posterior major', RMn = 'Rectus capitis posterior minor', SPL = 'Splenius capitis', SEV = 'Semispinalis cervicis', MU = 'Multifidus';
  const oci = P(OCI), low = [oci.lo[0] + 0.45 * (oci.hi[0] - oci.lo[0]), oci.lo[1] + 0.35 * (oci.hi[1] - oci.lo[1]) - 5 * mm, 0], loop = [low[0], low[1], oci.centre[2] - 1 * mm], leave = (r, n) => r.reduce((b, p) => (Math.abs(p[0] - tip(n) * 0.72) < Math.abs(b[0] - tip(n) * 0.72) && p[1] > cy(n) - 0.02 ? p : b), r[0]);
  const yy = (k) => oci.hi[1] + k * mm, x0 = loop[0], o = P('Occipitalis');
  const go = path(id, [leave(r2, 2), off(edge('Axis', cy(2) - 5 * mm, 'lat post', 3), 'post', 1), loop, slot(yy(-4), [SEC, RMj], 'lat', 0.03, { from: [x0, 0, P(SEC).section(yy(-4)).c[2] + 0.004] }), core(SEC, yy(8), 'lat', 0.05), shell('back', core(SEC, yy(8), 'lat', 0.05)[0], yy(24), 1), shell('back', o.centre[0] + 5 * mm, o.centre[1], 1.2), shell('back', o.centre[0] + 5 * mm, o.hi[1] + 22 * mm, 1.2)], 1.4, 0.7, '', { through: [SEC, 'Trapezius', RMj], clear: 0.9, under: 0.8 }); // greater occipital nerve
  branch(id, go, SEC, { from: nearest(go, loop), y: [0.1, 0.5], r: 0.6, near: 0.3 }); branch(id, go, OCI, { from: nearest(go, loop), r: 0.6, near: 0.3 }); branch(id, go, SPL, { from: nearest(go, loop), y: [0.1, 0.4], r: 0.6, near: 0.3 });
  const tri = slot(atlas.hi[1] - 1 * mm, [OCS, RMj], 'ant', 0.03), sub1 = path(id, route(cordAt(y1), tri, { box: 12, keep: 0.7, like: 3 }), 0.9, 0.8, '', { clear: 0.8 }); // suboccipital nerve
  for (const n of [OCS, OCI, RMj, RMn]) path(id, route(sub1.at(-1), motor(n, tri, { near: 0.3, off: visible(sub1, sub1.at(-1)) }), { box: 10, keep: 0.7 }), 0.6, 0.4, n, { clear: 0.7, step: 3, through: [RMj, RMn, OCI, OCS] });
  const levels = [[3, r3, ['Splenius cervicis', MU, 'Longissimus capitis']], [4, r4, [SEV, 'Cervical rotator']], [5, c5, ['Spinalis cervicis', 'Longissimus cervicis']], [6, c6, [SPL, SEC, MU]], [7, midTrunk, ['Iliocostalis cervicis', 'Longissimus cervicis', SEV]], [8, c8, ['Splenius cervicis', 'Iliocostalis cervicis', 'Spinalis cervicis']]];
  for (const [n, r, names] of levels) { const y = cy(Math.min(n, 7)) - (n === 8 ? 6 : 3) * mm, hub = slot(y, [SEC, SEV, MU].filter((m) => y > P(m).lo[1] + 1 * mm && y < P(m).hi[1] - 1 * mm).slice(0, 2), 'lat', 0.03, { bone: 2, reach: 10 }), s = leave(r.slice(0, 14), Math.min(n, 7));
    const st = path(id, route(s, hub, { box: 14, keep: 0.8, like: 3, not: (p) => p[0] > s[0] + 3 * mm && p[2] > hub[2] + 4 * mm }), // round the outside of the joints, not back through the canal
      0.9, 0.7, '', { clear: 0.8, through: ['Longissimus', 'Splenius', 'Posterior cervical', 'Iliocostalis', 'Levator', 'Cervical rotator', 'Scalenus', 'Semispinalis', MU] }); dorsal[n] = st;
    for (const m of names) { const e = motor(m, hub, { near: 0.35, where: (p) => p[0] < -0.0008, off: visible(st, st.at(-1)) }); path(id, dist(hub, e) > 0.006 ? route(st.at(-1), e, { box: 8, keep: 0.6, like: 2 }) : [st.at(-1), lerp(st.at(-1), e, 0.5), e], 0.55, 0.4, P(m).base, { clear: 0.6, step: 3, through: ['Semispinalis', MU, 'Splenius', 'Longissimus', 'Spinalis', 'Interspinales', 'Cervical rotator', 'Iliocostalis'] }); } } }

/* ================= the rest of the network: every head and every slip has its own branch, large muscles have several ================= */
const inBox = (s) => (p) => p.every((v, a) => v > s.lo[a] - 0.1 * mm && v < s.hi[a] + 0.1 * mm);
const own = (id, k = 0) => done[id][k], slipsOf = (n) => P(n).slips().filter((s) => (s.lo[0] + s.hi[0]) / 2 < 0); // the model gives these muscles as one part with both sides
/** A branch into one slip, from the nearest place of a nerve, around the bones. */
function toSlip(id, trunk, name, slip, { r = 0.5, keep = 0.6, box = 8, clear = 0.6, through = [], skip = 0 } = {}) {
  const c = mean([slip.lo, slip.hi]), near = trunk.slice(skip), start = nearest(near, c), end = motor(name, start, { where: inBox(slip), near: 0.2, off: visible(trunk, start) });
  return path(id, dist(start, end) > 0.006 ? route(start, end, { box, keep, like: 2 }) : [start, lerp(start, end, 0.5), end], r, r * 0.75, P(name).base, { clear, step: 3, through });
}
{ // the small muscles between the vertebrae: each slip from the nerve of its own level
  const AI = 'Anterior cervical intertransversarii', PO = 'Posterior cervical intertransversarii', IC = 'Interspinales cervicis', deepNeck = ['Semispinalis', 'Multifidus', 'Splenius', 'Longissimus', 'Spinalis', 'Interspinales', 'Cervical rotator', 'Posterior cervical', 'Scalenus', 'Levator'];
  const a = slipsOf(AI), p = slipsOf(PO), s = slipsOf(IC); if (a.length !== 5 || p.length !== 6 || s.length !== 6) throw new Error(`slips between the vertebrae: ${a.length}, ${p.length}, ${s.length}`);
  [[CP, r2], [CP, r3], [CP, r4], [BP, c6], [BP, midTrunk.slice(0, 14)]].forEach(([id, r], i) => toSlip(id, r, AI, a[i], { through: ['Anterior cervical', 'Longus', 'Scalenus'] })); // the third slip of the model joins two levels
  [own('cervical-dorsal-rami').slice(0, 4), ...[3, 4, 5, 6, 7].map((n) => dorsal[n])].forEach((r, i) => toSlip('cervical-dorsal-rami', r, PO, p[i], { through: deepNeck }));
  [3, 4, 5, 6, 7, 8].forEach((n, i) => toSlip('cervical-dorsal-rami', dorsal[n].slice(-2), IC, s[i], { r: 0.45, box: 10, through: deepNeck }));
  for (const n of ['Levatores costarum breves', 'Levatores costarum longi']) toSlip('cervical-dorsal-rami', dorsal[8], n, P(n).slips()[0], { through: [...deepNeck, 'Levatores', 'Iliocostalis'] }); } // the slips that start at C7; the others have their nerves in nerves_lower.mjs
{ // longus colli, middle part: twigs of the levels it spans; longus capitis and levator scapulae from a second level
  const LCv = 'Longus colli (vertical intermediate part)', twig = { r: 0.6, clear: 1, round: { keep: 0.8, like: 3, box: 8 } };
  branch(CP, r4, LCv, { from: nearest(r4, exit4), y: [0, 0.3], ...twig }); branch(BP, c5, LCv, { from: nearest(c5, plexIn[5]), y: [0.2, 0.55], ...twig }); branch(BP, c6, LCv, { from: nearest(c6, plexIn[6]), y: [0.4, 0.8], ...twig });
  branch(CP, r3, LC, { from: nearest(r3, exit3), y: [0.45, 0.9], r: 0.6 }); branch(CP, r4, LS, { from: nearest(r4, exit4), y: [0.3, 0.6], r: 0.7 }); }
{ const XII = own('hypoglossal'), a = nearest(r1, exit1), b = nearest(XII, a); // C1 joins the hypoglossal nerve below the skull; its fibres leave again to geniohyoid, thyrohyoid and the ansa
  path(CP, [a, lerp(a, b, 0.5), fix(b)], 1.0, 0.9, '', { clear: 0.8, step: 3 }); }
{ const id = 'ansa-cervicalis', loop = own(id), low = nearest(loop, slot(cy(6) - 3 * mm, [SCM, OMO, SA], 'ant', 0.03)); // lower belly of omohyoid, lower half of sternohyoid
  branch(id, loop, OMO, { from: nearest(loop, core(OMO, P(OMO).lo[1] + 0.3 * (P(OMO).hi[1] - P(OMO).lo[1]))), y: [0.55, 0.95], where: (p) => p[0] < P(OMO).centre[0] - 5 * mm, r: 0.7, near: 0.2 }); branch(id, loop, SHY, { from: low, y: [0.6, 0.9], r: 0.7, near: 0.2 }); }
{ const id = 'mandibular', deep = own(id, 1), from = deep.at(-1); // the masseteric nerve goes on through the deep part into the superficial part
  for (const y of [[0.25, 0.5], [0.55, 0.8]]) { const e = motor(MS, from, { y, near: 0.1 }); path(id, [from, lerp(from, e, 0.5), e], 0.6, 0.4, 'Masseter', { clear: 1, step: 3, through: ['Masseter'] }); } }
{ const id = 'long-thoracic', up = own(id, 1), S = P(SER); branch(id, up, SER, { from: frac(up, 0.8), y: [0.02, 0.14], r: 0.6, near: 0.2, through: [SM, SP, LS] }); } // upper part, mainly C5
{ const id = 'suprascapular', sup = own(id), inf = own(id, 1), s = P(SS), i = P(IS), at = (p, k) => p.lo[0] + k * (p.hi[0] - p.lo[0]);
  branch(id, sup, SS, { from: frac(sup, 0.9), where: (p) => p[0] > at(s, 0.75) && p[0] < at(s, 0.95), r: 0.7, near: 0.1, through: [SS] });
  for (const [y, k] of [[[0.05, 0.35], 0.6], [[0.6, 0.9], 0.5]]) branch(id, inf, IS, { from: frac(inf, 0.85), y, where: (p) => p[0] > at(i, k), r: 0.6, near: 0.08, through: [IS] }); }
{ const id = 'thoracodorsal', t = own(id); branch(id, t, LD, { from: at(t, arm(0.36)), y: [0.12, 0.3], where: (p) => p[0] > -0.115 && p[0] < -0.075, r: 0.8, near: 0.15, through: [LD, TM] }); } // the branch to the upper, transverse fibres
{ const id = 'accessory', t = own(id), z = (n, k) => P(n).hi[1] + (P(n).lo[1] - P(n).hi[1]) * k; branch(id, t, TrT, { from: at(t, z(TrT, 0.35)), where: (p) => p[0] > -0.045, r: 0.7, near: 0.15 }); branch(id, t, TrA, { from: at(t, z(TrA, 0.12)), y: [0.1, 0.3], where: (p) => p[0] > -0.06, r: 0.7, near: 0.15 }); }
branch('radial', radial, BRD, { from: at(radial, arm(0.84)), y: [0.38, 0.52], r: 0.8, near: 0.2 });
{ const id = 'posterior-interosseous', t = own(id); branch(id, t, ED, { from: at(t, fore(0.36)), y: [0.38, 0.5], r: 0.6, near: 0.2 }); }
for (const [t, y] of [[0.36, [0.4, 0.5]], [0.55, [0.55, 0.68]]]) branch('median', median, FSh, { from: at(median, fore(t)), y, r: 0.7, near: 0.2 });
{ const id = 'ulnar', deep = own(id, 4), ends = () => courses[id].paths.map((p) => p.points.at(-1)); // the interossei that no branch has reached yet
  for (const n of [PI, DI]) for (const s of slipsOf(n)) if (!ends().some((e) => P(n).inside(e) && s.tris.has(P(n).nearest(e).t))) toSlip(id, deep, n, s, { through: ['Palmar interossei', 'Dorsal interossei', 'Adductor', 'Lumbricals', 'Flexor digitorum', 'Opponens digiti'] }); }

export { courses };
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const order = ['spinal-cord-cervical', 'cervical-plexus', 'ansa-cervicalis', 'phrenic', 'accessory', 'facial', 'mandibular', 'hypoglossal', 'glossopharyngeal', 'vagus', 'brachial-plexus', 'dorsal-scapular', 'long-thoracic', 'suprascapular', 'subclavian-nerve', 'lateral-pectoral', 'medial-pectoral', 'upper-subscapular', 'lower-subscapular', 'thoracodorsal', 'musculocutaneous', 'axillary', 'radial', 'posterior-interosseous', 'median', 'anterior-interosseous', 'ulnar', 'cervical-dorsal-rami'];
  const file = join(root, 'src/nerve/courses-upper.json'); mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '{ "courses": {\n' + order.map((id) => ` ${JSON.stringify(id)}: { "paths": [\n` + courses[id].paths.map((p) => '  ' + JSON.stringify({ points: p.points, r0: +p.r0.toFixed(5), r1: +p.r1.toFixed(5), to: p.to })).join(',\n') + '\n ] }').join(',\n') + '\n} }\n');
  console.log(`${order.length} nerves, ${order.reduce((n, id) => n + courses[id].paths.length, 0)} paths -> ${file}`);
}
