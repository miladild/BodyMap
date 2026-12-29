// Makes src/nerve/courses-lower.json: the course of every nerve of the lower half, placed from landmarks of the model.
//   node pipeline/nerves_lower.mjs
// The model has no nerves. Every waypoint below is found on its bones and muscles (a seam between two muscles, the lower edge of a
// rib, the hole of a foramen ...), following the textbook course; heights are fractions of a bone. The line through the waypoints is
// then relaxed: pushed out of bones, kept under the cover (nerve-cover.mjs: a surface over the muscles and bones, as the
// model has no skin) and smoothed. The result is a schematic, not a dissection.
// Right side of the body only (x < 0). Metres, Y up, +Z front.
import { writeFileSync } from 'node:fs';
import { loadBody, pieces, add as plus, sub, mix, unit, len, dist, dot, curve, length } from './nerve-geometry-lower.mjs';

const root = new URL('../', import.meta.url), B = loadBody(root), { get, heads, bones, cover } = B;
const TH = ['', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
const mean = (ps) => [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length);
const lerp = (a, b, t) => a + (b - a) * t;
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], neg = (v) => v.map((x) => -x); // -X = to the side (lateral)

/* ---------------- landmarks ---------------- */
const part = (m) => (typeof m === 'string' ? get(m) : m);
/** Middle of the cut through a part. */
const mid = (m, y, axis = 1) => { const c = part(m).middle(y, axis); if (!c) throw new Error(`${part(m).n} is not cut at ${y}`); return c; };
/** Point of the cut that lies furthest in a direction, moved on by `off`. */
const edge = (m, y, dir, off = 0, axis = 1, test = () => true) => { let best = -Infinity, q; for (const p of part(m).cut(y, axis)) if (test(p) && dot(p, dir) > best) { best = dot(p, dir); q = p; } if (!q) throw new Error(`${part(m).n} is not cut at ${y}`); return plus(q, unit(dir), off); };
/** The place between several parts in one plane: least sum of distances to their surfaces, close to `hint`. */
function among(parts, y, hint, { axis = 1, span = 0.024, pull = 0.12 } = {}) {
  const ms = parts.map(part), at = hint.slice(); at[axis] = y; const u = (axis + 1) % 3, v = (axis + 2) % 3;
  const cost = (p) => ms.reduce((s, m) => s + (m.closest(p)?.d ?? 1), 0) + pull * dist(p, at);
  let best = at, c = cost(at);
  for (let step = span / 6, centre = at; step > 0.0004; step /= 3) { for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const p = centre.slice(); p[u] += i * step; p[v] += j * step; const k = cost(p); if (k < c) { c = k; best = p; } } centre = best; }
  return best;
}
/** Where a ray from p leaves or enters a part: n-th crossing, or null. */
const hit = (m, p, dir, n = 0) => { const h = part(m).hits(p, dir); const t = n < 0 ? h[h.length + n] : h[n]; return t === undefined ? null : plus(p, dir, t); };
/** The cover lies 3.5 mm outside the tissue: a nerve under the skin runs between the two, on the muscle. `r`: its radius. */
const below = (depth, r = 0) => Math.max(r + 0.0009, Math.min(depth, 0.0021));
/** Point `depth` under the cover nearest to p. */
const under = (p, depth) => { const { q } = cover.closest(p), d = sub(p, q), n = unit(cover.inside(p) ? d : neg(d)); return plus(q, n, below(depth)); };
const along = (m) => (f) => lerp(get(m).hi[1], get(m).lo[1], f); // 0 = top of the bone, 1 = bottom
const thigh = along('Femur'), shin = along('Tibia'), hipY = along('Hip bone'), sacY = along('Sacrum');

/** Pushes a point out of bones (clear = wanted gap) and under the cover. */
const around = (p, d, list) => list.filter((m) => [0, 1, 2].every((k) => p[k] > m.lo[k] - d && p[k] < m.hi[k] + d));
function clearOf(p, clear, depth, skip = []) {
  for (const m of around(p, clear, bones)) {
    if (m.side === 'L' || skip.includes(m.n)) continue; const inside = m.inside(p), c = m.closest(p, inside ? Infinity : clear); if (!c) continue;
    const n = unit(sub(p, c.q)); p = inside ? plus(c.q, n, -clear) : plus(c.q, n, clear);
  }
  if (depth > 0) { const inside = cover.inside(p), c = cover.closest(p, inside ? depth : Infinity); if (c) { const n = unit(sub(p, c.q)); p = plus(c.q, n, inside ? depth : -depth); } }
  return p;
}
/** Smooth line through the waypoints that stays clear of bone. The ends stay where they are. */
function relax(way, { r = 0.002, clear = r + 0.0008, depth = r + 0.0015, skip = [], turns = 40, freeEnds = 0 } = {}) {
  if (depth > 0) depth = below(depth, r);
  let line = curve(way, 0.003); if (line.length < 3) return line; const first = line.map((p) => p.slice()), n = line.length;
  for (let t = 0; t < turns; t++) {
    const next = line.slice();
    for (let i = 1; i < n - 1; i++) { let p = mix(line[i], mix(line[i - 1], line[i + 1], 0.5), 0.6); p = mix(p, first[i], t < turns * 0.7 ? 0.08 : 0); next[i] = clearOf(p, clear, i < freeEnds || i > n - 1 - freeEnds ? 0 : depth, skip); }
    line = next;
  }
  for (let t = 0; t < 8; t++) line = line.map((p, i) => (i && i < n - 1 ? clearOf(mix(p, mix(line[i - 1], line[i + 1], 0.5), 0.2), clear * 0.8, i < freeEnds || i > n - 1 - freeEnds ? 0 : depth, skip) : p));
  return line;
}
/** Fewer points: drops those that a straight line or the drawn curve does not need. */
function thin(line, tol = 0.0004, far = 0.012) {
  const keep = [0]; let i = 0;
  while (i < line.length - 1) { let j = i + 1; for (let k = i + 2; k < line.length && dist(line[i], line[k]) <= far; k++) { const d = sub(line[k], line[i]), L = dot(d, d) || 1; let worst = 0; for (let q = i + 1; q < k; q++) { const e = sub(line[q], line[i]), s = dot(e, d) / L; worst = Math.max(worst, len(sub(e, d.map((x) => x * s)))); } if (worst > tol) break; j = k; } keep.push(j); i = j; }
  return keep.map((k) => line[k]);
}

/** The best corner between a and b, within a box off a: the shortest way that stays out of bone. */
function thread(a, b, [x0, x1, y0, y1, z0, z1]) {
  const near = around(a, 0.045, bones).filter((m) => m.side !== 'L'), cost = (p, q) => { let c = dist(p, q); for (let k = 1; k <= 8; k++) { const s = mix(p, q, k / 8.5); for (const m of around(s, 0.0015, near)) { const d = m.closest(s, 0.0015); if (m.inside(s)) c += 0.02; else if (d) c += 0.004; } } return c; };
  let best = null, c = Infinity; for (let x = x1; x >= x0; x -= 0.0026) for (let y = y0; y <= y1; y += 0.0028) for (let z = z0; z <= z1; z += 0.003) { const g = plus(a, [x, y, z]), u = cost(a, g); if (u >= c) continue; const v = u + cost(g, b); if (v < c) { c = v; best = g; } }
  return best;
}

/* ---------------- the list being made ---------------- */
const courses = {}, dense = {}; // dense: the relaxed lines, to start branches from
function lay(id, way, { r0, r1 = r0, to = '', ...opt }) {
  const line = relax(way.filter(Boolean), { r: Math.min(r0, 0.0025), ...opt });
  (courses[id] ??= { paths: [] }).paths.push({ points: thin(line).map((p) => p.map((x) => +x.toFixed(5))), r0, r1, to }); (dense[id] ??= []).push(line); return line;
}
/** How deep the drawn course would run into bone, in metres. */
const intoBone = (way, opt) => { let deep = 0; for (const p of curve(thin(relax(way, { r: opt.r0, ...opt })), 0.002)) for (const m of around(p, 0, bones)) if (m.side !== 'L' && m.inside(p)) deep = Math.max(deep, m.closest(p).d); return deep; };
/** The first way that stays out of bone, or else the one that touches it least. */
const clearest = (ways, opt) => { let best = null, least = Infinity; for (const make of ways) { const way = make(), d = intoBone(way, opt); if (d < least) { least = d; best = way; } if (d === 0) break; } return best; };
/** Point of a laid line: at a height, or at a fraction of its length. */
const nearest = (line, p) => line.reduce((b, q, i) => (dist(q, p) < dist(line[b], p) ? i : b), 0);
const atY = (line, y) => line.reduce((b, q, i) => (Math.abs(q[1] - y) < Math.abs(line[b][1] - y) ? i : b), 0);
const atF = (line, f) => Math.round(f * (line.length - 1));
/** A place well inside a muscle and near p: where its nerve goes in. */
function motor(mesh, p, deep = 0.005) {
  const c = mesh.closest(p), R = c.d + 0.012, tris = []; for (let t = 0; t < mesh.I.length / 3; t++) { const q = mean(mesh.tri(t)), d = dist(q, p); if (d < R) tris.push([d, q, t]); }
  tris.sort((a, b) => a[0] - b[0]); let best = null, score = Infinity;
  for (const [, q, t] of [[0, c.q, c.tri], ...tris.slice(0, 160)]) {
    const [a, b, d] = mesh.tri(t), e = sub(b, a), f = sub(d, a), n = unit([e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]);
    for (const h of [0.0003, 0.0006, 0.001, 0.0016, 0.0025, 0.004, 0.006, 0.008]) for (const s of [h, -h]) { const m = plus(q, n, s); if (Math.abs(s) > 1.5 * deep) continue; const g = mesh.closest(m).d, k = dist(m, p) - 4 * Math.min(g, deep); if (k < score && mesh.inside(m) && !bones.some((x) => x.side !== 'L' && around(m, 0, [x]).length && x.inside(m))) { score = k; best = m; } }
  }
  if (!best) throw new Error('no place inside ' + mesh.n); return best;
}
/** The slips of a muscle that has one per level (rib spaces, vertebrae), from the top down. `n`: how many the model has; the levels below count on it. */
const slips = (muscle, n) => { const l = heads(muscle).flatMap(pieces); if (l.length !== n) throw new Error(`${muscle} has ${l.length} slips instead of ${n}`); return l; };
/** A branch of a laid line into every head of a muscle. at: index on the line that the muscle is reached at; it leaves `lead` metres earlier. */
function branch(id, line, muscle, at, { lead = 0.018, r = 0.0009, deep, which = /./, via = [], into = null, toward = null, ...opt } = {}) { // into: only this slip; toward: the entry is looked for near this place
  for (const m of into ? [into] : heads(muscle).filter((h) => which.test(h.n))) {
    const end = motor(m, toward ?? line[at], deep); let i = at; for (let s = 0; i > 0 && s < lead; i--) s += dist(line[i], line[i - 1]);
    const a = line[i], t = unit(sub(line[Math.min(i + 2, line.length - 1)], line[Math.max(0, i - 2)])), L = dist(a, end), c = plus(a, t, L * 0.45);
    const way = via.length ? [a, ...via, end] : [0, 0.25, 0.5, 0.75, 1].map((s) => mix(mix(a, c, s), mix(c, end, s), s));
    lay(id, way, { r0: r, r1: r * 0.65, to: muscle, depth: 0.0025, freeEnds: 2, ...opt });
  }
}
/** Index of the line where it is nearest to a muscle, between two fractions of its length. */
const closestTo = (line, muscle, from = 0, till = 1) => { let b = atF(line, from), d = Infinity; const ms = heads(muscle); for (let i = b; i <= atF(line, till); i++) for (const m of ms) { const c = m.closest(line[i], d); if (c && c.d < d - 0.0005) { d = c.d; b = i; } } return b; };

/* ---------------- spine: canal and foramina ---------------- */
const LEVELS = [...TH.slice(1).map((t, i) => ['T' + (i + 1), `${t} thoracic vertebra`]), ...TH.slice(1, 6).map((t, i) => ['L' + (i + 1), `${t} lumbar vertebra`])];
const spine = LEVELS.map(([, n]) => get(n)), at = Object.fromEntries(LEVELS.map(([k], i) => [k, i]));
/** Middle of the vertebral canal: behind the body, in front of the arch, on the midline. */
const canal = (v) => {
  const ok = []; for (let f = 0.3; f < 0.8; f += 0.04) { const y = lerp(v.lo[1], v.hi[1], f), h = v.hits([0, y, -0.06], unit([1e-5, 1e-5, 1])).map((t) => t - 0.06); for (let k = 1; k + 2 < h.length; k += 2) { const gap = h[k + 1] - h[k]; if (gap > 0.009 && gap < 0.03) ok.push([0, y, (h[k] + h[k + 1]) / 2]); } }
  if (!ok.length) throw new Error('no canal in ' + v.n); return mean(ok);
};
const C7 = canal(get('Seventh cervical vertebra')), CAN = spine.map(canal);
const sacrum = get('Sacrum'), hip = get('Hip bone');
/** Opening between two vertebrae at the side of the canal: the place furthest from bone. */
function foramen(i) {
  const v = spine[i], w = spine[i + 1] ?? sacrum, a = CAN[i], b = CAN[i + 1] ?? [0, sacY(0.1), a[2] - 0.004], near = bones.filter((m) => m.side !== 'L' && m.hi[1] > b[1] - 0.02 && m.lo[1] < a[1] + 0.02 && m.lo[0] < 0.02 && m.hi[0] > -0.04);
  const x = -Math.max(0.0115, 0.0115 + (i - 11) * 0.0014); let best = null, c = -1;
  for (let y = lerp(a[1], b[1], 0.75); y <= lerp(a[1], b[1], 0.1); y += 0.001) for (let dz = -0.009; dz <= 0.013; dz += 0.001) { const p = [x, y, lerp(b[2], a[2], (y - b[1]) / (a[1] - b[1])) + dz]; const d = Math.min(...near.map((m) => m.closest(p, 0.02)?.d ?? 0.02)); if (d > c && !near.some((m) => m.inside(p)) && [v, w].every((m) => m.closest(p, 0.02))) { c = d; best = p; } }
  if (!best) throw new Error('no foramen below ' + v.n); return best;
}
const FOR = spine.map((_, i) => foramen(i));

const cordWay = [mix(C7, CAN[0], 0.5), ...CAN.slice(0, at.L2), mix(CAN[at.L1], CAN[at.L2], 0.55)]; // ends at the disc between L1 and L2
const cord = lay('spinal-cord-thoracolumbar', cordWay, { r0: 0.0045, r1: 0.002, clear: 0.0052 });

/* sacrum: front openings S1-S3. The model has no canal in it, so its roots cross the bone. */
const front = (x, y) => hit(sacrum, [x, y, 0.2], [1e-6, 1e-6, -1]);
function sacralHole(f0, f1) { // the deepest place of the front surface next to the midline; an open hole counts as deepest
  let best = null, s = -Infinity; const g = [];
  for (let y = sacY(f1); y <= sacY(f0); y += 0.001) for (let x = -0.029; x <= -0.011; x += 0.001) g.push([x, y, front(x, y)?.[2] ?? null]);
  for (const [x, y, z] of g) { const ring = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => front(x + 0.007 * Math.cos(k * 0.785), y + 0.007 * Math.sin(k * 0.785))?.[2]).filter((q) => q !== undefined); if (ring.length < 7) continue; const rim = ring.reduce((a, b) => a + b) / ring.length, deep = Math.min(0.012, rim - (z ?? -1)); if (deep > s + 1e-4) { s = deep; best = { sum: [x, y, rim], n: 1 }; } else if (Math.abs(deep - s) <= 1e-4) { best.sum = plus(best.sum, [x, y, rim]); best.n++; } }
  return best.sum.map((v) => v / best.n);
}
const S1 = sacralHole(0.24, 0.40), S2 = sacralHole(0.42, 0.56), S3 = sacralHole(0.56, 0.70), S4 = [S3[0] + 0.002, S3[1] - (S2[1] - S3[1]) * 0.8, 0]; S4[2] = front(S4[0], S4[1])[2];
const SAC = { S1, S2, S3, S4 }, sacCanal = (y) => { const h = sacrum.hits([0, y, -0.06], unit([1e-5, 1e-5, 1])).map((t) => t - 0.06); return [0, y, lerp(h[0], h[h.length - 1], 0.42)]; };

// cauda equina: the roots run down inside the canal before they leave
const rootEnd = {}, down = (from, till, off) => { const a = [], n = 3; for (let i = from; i < till; i++) for (let k = i === from ? 1 : 0; k < n; k++) a.push(plus(mix(CAN[i], CAN[i + 1], k / n), X, -off)); return a; };
for (const [name, start, off] of [['L2', 0.86, 0.0042], ['L3', 0.89, 0.0035], ['L4', 0.92, 0.0028], ['L5', 0.94, 0.0021]]) {
  const i = at[name], s = cord[atF(cord, start)], from = CAN.findIndex((c) => c[1] < s[1]) - 1;
  const l = lay('spinal-cord-thoracolumbar', [s, ...down(from, i, off).filter((p) => p[1] < s[1] - 0.01), plus(CAN[i], X, -off - 0.001), FOR[i]], { r0: 0.001, r1: 0.0013, clear: 0.0014 }); rootEnd[name] = l.at(-1);
}
for (const [name, start, off] of [['S1', 0.96, 0.0014], ['S2', 0.975, 0.0009], ['S3', 0.99, 0.0005], ['S4', 1, 0.0002]]) {
  const s = cord[atF(cord, start)], hole = SAC[name], from = at.L1, top = sacCanal(sacY(0.2)), y = hole[1] + 0.012;
  const l = lay('spinal-cord-thoracolumbar', [s, ...down(from, at.L5, off).filter((p) => p[1] < s[1] - 0.01), plus(CAN[at.L5], X, -off), ...(y < top[1] ? [plus(top, X, -off * 2)] : []), plus(sacCanal(Math.min(y, top[1] - 0.004)), X, -0.003), [hole[0] * 0.7, hole[1] + 0.003, lerp(sacCanal(hole[1])[2], hole[2], 0.5)], plus(hole, Z, 0.001)], { r0: 0.001, r1: 0.0012, clear: 0.0014, skip: ['Sacrum'] }); rootEnd[name] = l.at(-1);
}

// T1 to L1 leave the canal at their own level; the front and the back branch both start where the root ends
for (const [k] of LEVELS.slice(0, at.L2)) { const i = at[k], s = k === 'L1' ? cord[atF(cord, 0.93)] : cord[nearest(cord, CAN[i])]; rootEnd[k] = lay('spinal-cord-thoracolumbar', [s, k === 'L1' ? plus(CAN[i], X, -0.004) : mix(s, FOR[i], 0.5), FOR[i]], { r0: 0.0011, r1: 0.0015, clear: 0.0014 }).at(-1); }

/* ---------------- ribs ---------------- */
/** Rib from head to tip in steps of `step`: middle and lower edge, by the distance along its surface. */
function ribLine(i, step = 0.012) {
  const m = get(TH[i] + ' rib'), n = m.nv, adj = Array.from({ length: n }, () => []); for (let t = 0; t < m.I.length; t += 3) for (let k = 0; k < 3; k++) { const a = m.I[t + k], b = m.I[t + (k + 1) % 3], d = dist(m.v(a), m.v(b)); adj[a].push([b, d]); adj[b].push([a, d]); }
  let s = 0; for (let k = 1; k < n; k++) if (m.v(k)[0] > m.v(s)[0] && m.v(k)[2] < 0.1) s = k; if (m.v(0)[2] >= 0.1 && s === 0) throw new Error('rib head');
  const D = new Float64Array(n).fill(Infinity), todo = new Set([s]); D[s] = 0; while (todo.size) { let u = -1; for (const q of todo) if (u < 0 || D[q] < D[u]) u = q; todo.delete(u); for (const [q, d] of adj[u]) if (D[u] + d < D[q]) { D[q] = D[u] + d; todo.add(q); } }
  const bins = []; for (let k = 0; k < n; k++) (bins[Math.floor(D[k] / step)] ??= []).push(m.v(k));
  const c = []; for (const b of bins) if (b?.length > 1) c.push({ mid: mean(b), b }); return c.map(({ mid: p, b }, k) => {
    const t = unit(sub(c[Math.min(c.length - 1, k + 1)].mid, c[Math.max(0, k - 1)].mid)), d = unit(plus([0, -1, 0], t, t[1])), low = b.reduce((x, q) => (dot(sub(q, p), d) > dot(sub(x, p), d) ? q : x)); // d: downwards, square to the rib
    const h = dot(sub(low, p), d), inner = unit([-p[0] - 0.02, 0, 0.085 - p[2]]); return { mid: p, low: plus(plus(p, d, h + 0.0012), inner, 0.0014) }; // inner: to the middle of the chest
  });
}
/** Between internal oblique and transversus at a height and an angle (0 = front, 90 = side); in front, behind rectus. */
function wall(y, deg) {
  const o = [0, y, 0.09], a = deg * Math.PI / 180, d = unit([-Math.sin(a) + 1e-6, 1e-6, Math.cos(a)]), cross = (n) => (get(n).lo[1] < y && get(n).hi[1] > y ? get(n).hits(o, d) : []);
  const ta = cross('Transversus abdominis'), io = cross('Internal oblique'), ra = cross('Rectus abdominis'), eo = cross('External oblique'), inner = ta.at(-1) ?? null, outer = [ra[0], io[0], eo[0]].filter((x) => x !== undefined), out = outer.length ? Math.min(...outer) : null;
  if (inner === null && out === null) return null; const t = inner === null ? out - 0.001 : out === null || out < inner ? inner : (inner + out) / 2; return plus(o, d, Math.min(t, inner === null ? t : inner + 0.004));
}
const angle = (p) => Math.atan2(-p[0], p[2] - 0.09) * 180 / Math.PI;
/** Along the abdominal wall from p to height y at an angle. */
const wallWay = (p, y, deg, n = 7) => { const a = angle(p), o = []; for (let k = 1; k <= n; k++) { const w = wall(lerp(p[1], y, (k / n) ** 1.2), lerp(a, deg, k / n)); if (w) o.push(w); } return o; };
const rectus = get('Rectus abdominis'), pubis = get('Inguinal ligament').lo[1], xiphoid = get('Xiphoid process').lo[1];
const ENDS = { 7: 0.02, 8: 0.14, 9: 0.29, 10: 0.45, 11: 0.6, 12: 0.75 }; // height of the end, from the tip of the breastbone (0) to the pubis (1); T10 at the navel
const T = {}; // the trunk of every thoracic nerve
for (let i of [5, 1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12]) {
  const rib = ribLine(i), id = i === 12 ? 'subcostal' : 'intercostal', f = rootEnd['T' + i], far = i < 11 ? 0.026 : 0.02;
  const low = rib.filter((q) => dist(q.mid, rib[0].mid) > far).map((q) => q.low);
  let way = [f, plus(f, unit([-1, 0, -0.35]), 0.009), ...low];
  if (i <= 6) { const cart = get(TH[i] + ' costal cartilage'), n = 4, x0 = cart.lo[0], x1 = cart.hi[0]; for (let q = 1; q <= n; q++) { const x = lerp(x0, x1, (q - 0.4) / n); if (x < low.at(-1)[0] + 0.004) continue; way.push(plus(edge(cart, x, neg(Y), 0.0025, 0), Z, -0.001)); } const e = way.at(-1); way.push(under(plus(e, [0.004, -0.004, 0.02]), 0.004)); } // comes forward beside the breastbone
  else { const y = lerp(xiphoid, pubis, ENDS[i]), e = low.at(-1), ang = 24; way.push(...wallWay(e, y, ang, i > 10 ? 9 : 6)); const last = way.at(-1); way.push(motor(rectus, plus(last, [0.006, -0.004, 0.006]), 0.004)); }
  T[i] = lay(id, way, { r0: 0.0015, r1: 0.0009, to: i > 6 ? 'Rectus abdominis' : '', clear: 0.0018, depth: 0.0035 });
}
/** Index of the line where it is nearest to a slip; `f`: the fraction of its length that is wanted when several places are as near. */
const beside = (line, slip, f, from = 0.05, till = 0.8) => { let b = atF(line, f), c = Infinity; for (let i = atF(line, from); i <= atF(line, till); i++) { const d = Math.max(0.003, slip.closest(line[i]).d) + 0.01 * Math.abs(i / (line.length - 1) - f); if (d < c) { c = d; b = i; } } return b; };
// every rib space has its own three muscles and its own nerve. The model has no inner slips in the first space and no innermost one in the last
for (const [muscle, n, first, f] of [['External intercostal', 11, 1, 0.42], ['Internal intercostal', 10, 2, 0.52], ['Innermost intercostal', 9, 2, 0.36]]) slips(muscle, n).forEach((into, j) => { const l = T[first + j]; branch('intercostal', l, muscle, beside(l, into, f), { into, lead: 0.012, r: 0.0008, deep: 0.001 }); });
for (const i of [2, 3, 4, 5, 6]) branch('intercostal', T[i], 'Transversus thoracis', closestTo(T[i], 'Transversus thoracis', 0.6), { deep: 0.001, r: 0.0008 });
for (const i of [2, 3, 4, 5]) branch('intercostal', T[i], 'Serratus posterior superior', closestTo(T[i], 'Serratus posterior superior', 0.08, 0.5), { deep: 0.0012, r: 0.0008 });
for (const i of [9, 10, 11]) branch('intercostal', T[i], 'Serratus posterior inferior', closestTo(T[i], 'Serratus posterior inferior', 0.08, 0.5), { deep: 0.0012, r: 0.0008 });
const shortLevators = slips('Levatores costarum breves', 12), longLevators = slips('Levatores costarum longi', 11); // the first of each hangs from C7, the next from T1, and so on
for (const [m, into, i] of [['Levatores costarum breves', shortLevators[4], 4], ['Levatores costarum longi', longLevators[9], 9]]) branch('intercostal', T[i], m, beside(T[i], into, 0.05, 0.02, 0.4), { into, deep: 0.001, r: 0.0008, lead: 0.006 }); // some sources name the front branches instead of the back ones: two examples
branch('subcostal', T[12], 'Serratus posterior inferior', closestTo(T[12], 'Serratus posterior inferior', 0.08, 0.45), { deep: 0.0012, r: 0.0008 });
for (const i of [7, 8, 9, 10, 11]) for (const m of ['External oblique', 'Internal oblique', 'Transversus abdominis']) branch('intercostal', T[i], m, atF(T[i], m[0] === 'E' ? 0.62 : m[0] === 'I' ? 0.76 : 0.7), { deep: 0.0014, r: 0.0008 });
for (const m of ['External oblique', 'Internal oblique', 'Transversus abdominis']) branch('subcostal', T[12], m, atF(T[12], m[0] === 'E' ? 0.55 : m[0] === 'I' ? 0.68 : 0.62), { deep: 0.0014, r: 0.0008 });
branch('subcostal', T[12], 'Quadratus lumborum', closestTo(T[12], 'Quadratus lumborum', 0.05, 0.4), { r: 0.0008 });
branch('subcostal', T[12], 'Pyramidalis', atF(T[12], 0.97), { lead: 0.01, r: 0.0008, deep: 0.0015 });

/* ---------------- lumbar plexus ---------------- */
const psoas = get('Psoas major'), iliacus = get('Iliacus'), QL = get('Quadratus lumborum'), pm = (y) => mid(psoas, y);
/** Place in the back third of psoas at the height y. */
const inPsoas = (y, side = 0) => { const c = pm(y), b = edge(psoas, y, neg(Z)); return [c[0] + side, y, lerp(b[2], c[2], 0.75)]; };
const lumY = (n, f) => lerp(CAN[at['L' + n]][1], CAN[at['L' + n] + 1]?.[1] ?? sacY(0.1), f);
const L1top = rootEnd.L1;
const join = [inPsoas(lumY(2, 0.95), -0.002), inPsoas(lumY(3, 0.9)), inPsoas(lumY(4, 0.75), 0.004)]; // where L2, L3 and L4 come together
const LP = lay('lumbar-plexus', [L1top, plus(L1top, [-0.008, -0.008, 0.001]), ...join], { r0: 0.0018, r1: 0.0022, clear: 0.0018 });
const LR = {}; for (const [n, j] of [['L2', 0], ['L3', 1], ['L4', 2]]) { const f = rootEnd[n]; LR[n] = lay('lumbar-plexus', [f, thread(f, LP[nearest(LP, join[j])], [-0.016, 0, -0.01, 0.008, -0.004, 0.014]), LP[nearest(LP, join[j])]], { r0: 0.0018, r1: 0.002, clear: 0.0018 }); }
const L1i = nearest(LP, plus(L1top, [-0.008, -0.008, 0.001])), ventral = { L1: LP.slice(0, L1i + 6), ...LR }; // the front branch of every lumbar nerve
for (const n of ['L1', 'L2', 'L3']) branch('lumbar-plexus', ventral[n], 'Psoas major', atF(ventral[n], 0.8), { lead: 0.006, r: 0.001 });
for (const n of ['L1', 'L2', 'L3', 'L4']) branch('lumbar-plexus', ventral[n], 'Quadratus lumborum', closestTo(ventral[n], 'Quadratus lumborum', 0.3), { lead: 0.006, r: 0.0008, deep: 0.003 });
slips('Lateral lumbar intertransversarii', 5).forEach((into, j) => { const l = ventral['L' + Math.max(1, j)]; branch('lumbar-plexus', l, 'Lateral lumbar intertransversarii', beside(l, into, 0.5, 0.15, 1), { into, lead: 0.004, deep: 0.001, r: 0.0008 }); }); // the first one lies above L1, the others below L1 to L4

// iliohypogastric and ilioinguinal: out at the side of psoas, over quadratus lumborum, round the wall above the hip bone
const crest = hip.hi[1], lig = get('Inguinal ligament'), tubercle = lig.v(lig.P.reduce((b, v, i) => (i % 3 === 1 && v < lig.P[b * 3 + 1] ? (i - 1) / 3 : b), 0)), asis = lig.v(lig.P.reduce((b, v, i) => (i % 3 === 1 && v > lig.P[b * 3 + 1] ? (i - 1) / 3 : b), 0));
/** Point of the inguinal ligament: 0 = front spine of the hip bone, 1 = pubic tubercle. */
const ligAt = (f) => mid(lig, lerp(asis[1], tubercle[1], f) + (f === 0 ? -0.002 : f === 1 ? 0.002 : 0));
function rim(id, l1, dy, end, r) {
  const y0 = lumY(1, 0.95) - dy, side = edge(psoas, y0, neg(X), 0.003), ql = (x, y) => { const h = hit(QL, [x, y, 0.15], [1e-6, 1e-6, -1]); return h && plus(h, Z, 0.0025); }, y1 = y0 - 0.018, e1 = edge(QL, y1, neg(X), 0.004);
  const way = [LP[l1], [side[0], y0, side[2]], ql(lerp(side[0], e1[0], 0.5), y0 - 0.006), plus(e1, Z, 0.004)], top = crest + 0.012 - dy * 0.8; way.push(...wallWay(way.at(-1), top, 98, 5), ...wallWay(wall(top, 98), lerp(asis[1], crest, 0.42) - dy * 0.6, 62, 4), ...end); return lay(id, way, { r0: r, r1: r * 0.6, clear: r + 0.001, depth: 0.0035 });
}
const front2 = (f, deg, y = lerp(asis[1], tubercle[1], f)) => wall(y, deg);
const IH = rim('iliohypogastric', L1i, 0, [front2(-0.05, 46), front2(0.2, 32), front2(0.42, 21), under(plus(tubercle, [0.002, 0.034, 0.02]), 0.004)], 0.0015);
const II = rim('ilioinguinal', L1i, 0.013, [front2(0.14, 45), plus(ligAt(0.55), [0.002, 0.007, 0.001]), plus(ligAt(0.8), [0.001, 0.007, 0.002]), under(plus(tubercle, [0.002, 0.002, 0.02]), 0.0045)], 0.0014);
for (const [id, l] of [['iliohypogastric', IH], ['ilioinguinal', II]]) for (const m of ['Internal oblique', 'Transversus abdominis']) branch(id, l, m, atF(l, m[0] === 'I' ? 0.68 : 0.6), { deep: 0.0012, r: 0.0008 });

// genitofemoral: through psoas and down its front
const onPsoas = (y, f = 0.5) => { const c = psoas.cut(y), x = lerp(Math.min(...c.map((p) => p[0])), Math.max(...c.map((p) => p[0])), f); return plus(hit(psoas, [x, y, 0.3], [1e-6, 1e-6, -1]), Z, 0.0018); };
const gfy = (f) => lerp(lumY(3, 0.3), lerp(asis[1], tubercle[1], 0.12), f), GF = lay('genitofemoral', [LP[nearest(LP, inPsoas(lumY(2, 0.4)))], pm(lumY(2, 0.95)), ...[0, 0.25, 0.5, 0.75].map((f) => onPsoas(gfy(f), 0.55)), onPsoas(gfy(1), 0.5)], { r0: 0.0013, r1: 0.001 });
const ring = plus(ligAt(0.58), [0.004, 0.011, -0.006]); // deep inguinal ring: above the middle of the ligament
lay('genitofemoral', [GF.at(-1), ring, plus(ligAt(0.72), [0.001, 0.0075, 0]), plus(tubercle, [-0.003, 0.004, 0.006]), under(plus(tubercle, [-0.001, -0.012, 0.02]), 0.005)], { r0: 0.001, r1: 0.0008, depth: 0.0035 });
lay('genitofemoral', [GF.at(-1), plus(ligAt(0.66), [0, -0.006, -0.006]), under(plus(ligAt(0.66), [-0.002, -0.028, 0]), 0.005), under(plus(ligAt(0.66), [-0.003, -0.05, 0]), 0.0045)], { r0: 0.001, r1: 0.0007, depth: 0.0035 });

// femoral: the groove between psoas and iliacus, under the ligament
const groove = (y, out = 0.002) => { const c = pm(y), hint = [lerp(c[0], mid(iliacus, y)[0], 0.45), y, Math.max(c[2], mid(iliacus, y)[2]) + 0.012]; return plus(among([psoas, iliacus], y, hint, { span: 0.018, pull: 0.3 }), Z, out); };
const underLig = (() => { const y = lerp(asis[1], tubercle[1], 0.5), l = mid(lig, y), g = groove(y); return [g[0], y, Math.min(g[2] + 0.001, l[2] - 0.005)]; })();
const sart = get('Sartorius'), RF = get('Rectus femoris'), VM = get('Vastus medialis'), VL = get('Vastus lateralis'), VI = get('Vastus intermedius'), AL = get('Adductor longus'), AB = get('Adductor brevis'), AM = get('Adductor magnus'), pect = get('Pectineus'), grac = get('Gracilis'), femur = get('Femur'), tibia = get('Tibia'), fibula = get('Fibula');
const triangle = (y) => { const inner = edge(iliacus, y, X), up = edge(iliacus, y, Z), x = lerp(inner[0], up[0], 0.3); return plus(hit(iliacus, [x, y, 0.3], [1e-6, 1e-6, -1]) ?? inner, [0, 0, 0.0035]); }; // on iliacus, beside its inner edge
const FE = lay('femoral', [LP[nearest(LP, mix(join[1], join[2], 0.55))], mix(pm(lerp(crest, asis[1], 0.42)), edge(psoas, lerp(crest, asis[1], 0.42), neg(X)), 0.45), edge(psoas, lerp(crest, asis[1], 0.68), neg(X), 0.003), groove(lerp(crest, asis[1], 0.86)), groove(asis[1] - 0.004), underLig, triangle(thigh(0.03)), triangle(thigh(0.09)), among([RF, sart, pect], thigh(0.17), triangle(thigh(0.09)), { pull: 0.2 })], { r0: 0.0033, r1: 0.0022 });
for (const f of [0.3, 0.62, 0.95]) branch('femoral', FE, 'Iliacus', atY(FE, lerp(crest, asis[1], f)), { lead: 0.015, r: 0.001 });
branch('femoral', FE, 'Pectineus', atY(FE, thigh(0.07)), { lead: 0.02 });
const onward = (id, l, m, f, opt) => branch(id, l, m, atF(l, f), { r: 0.0009, ...opt }), legFrom = FE; // onward: a second branch, off the first one // the branches of the thigh fan out from the end of the trunk
const fan = (m, f, from, hint, via = []) => { const y = thigh(f), h = typeof hint === 'function' ? hint(y) : hint, mesh = get(m), e = motor(mesh, h), a = legFrom[atF(legFrom, from)]; return lay('femoral', [a, ...via, h, e], { r0: 0.0014, r1: 0.0008, to: m, depth: 0.0035, freeEnds: 1 }); };
const fanSA = fan('Sartorius', 0.2, 0.93, (y) => plus(edge(sart, y, neg(Z)), Z, -0.002));
const fanRF = fan('Rectus femoris', 0.26, 0.96, (y) => among([RF, sart], y, plus(edge(RF, y, X), Z, 0), { pull: 0.3 }));
const fanVL = fan('Vastus lateralis', 0.34, 0.97, (y) => among([RF, VL, VI], y, plus(mid(RF, y), Z, -0.02), { pull: 0.1 }), [among([RF, VI], thigh(0.24), plus(mid(RF, thigh(0.24)), Z, -0.02), { pull: 0.3 })]);
const fanVI = fan('Vastus intermedius', 0.33, 0.98, (y) => among([RF, VI], y, plus(edge(RF, y, X), Z, -0.006), { pull: 0.3 }));
const fanVM = fan('Vastus medialis', 0.45, 1, (y) => among([VM, sart, AL], y, mix(mid(sart, y), mid(VM, y), 0.4), { pull: 0.2 }), [among([VM, AL, sart], thigh(0.33), mid(sart, thigh(0.33)), { pull: 0.2 })]);

// most of these muscles have more than one entry: a lower branch each, and a third one to vastus medialis (nerve-femoral-branches)
const lower = (m, l, f, hint) => { const y = thigh(f), h = hint(y), e = motor(get(m), h); lay('femoral', [l[atF(l, 0.72)], mix(l[atF(l, 0.92)], h, 0.35), h, e], { r0: 0.001, r1: 0.0007, to: m, depth: 0.0035, freeEnds: 1 }); };
lower('Sartorius', fanSA, 0.32, (y) => plus(edge(sart, y, neg(Z)), Z, -0.0015)); lower('Rectus femoris', fanRF, 0.42, (y) => among([RF, VI], y, mid(RF, y), { pull: 0.2 })); lower('Vastus lateralis', fanVL, 0.52, (y) => among([RF, VL, VI], y, plus(mid(RF, y), Z, -0.02), { pull: 0.1 }));
lower('Vastus intermedius', fanVI, 0.5, (y) => among([RF, VI], y, plus(edge(RF, y, X), Z, -0.006), { pull: 0.3 })); lower('Vastus medialis', fanVM, 0.6, (y) => among([VM, sart, AM], y, mix(mid(sart, y), mid(VM, y), 0.35), { pull: 0.2 })); branch('femoral', fanVM, 'Vastus medialis', atF(fanVM, 0.7), { lead: 0.012 });

// saphenous: adductor canal, out behind the tendon of sartorius, down the inner shin in front of the ankle
const canalAt = (f, more = AM) => { const y = thigh(f), s = mid(sart, y); return among([sart, VM, more], y, mix(s, mid(femur, y), 0.18), { pull: 0.2 }); };
const medial = (f, dz = 0, d = 0.0042) => { const y = shin(f), t = tibia.cut(y), zs = t.map((p) => p[2]), z = lerp(Math.min(...zs), Math.max(...zs), 0.5 + dz); return under([Math.max(...t.map((p) => p[0])) + 0.004, y, z], d); };
const malleolus = tibia.lo[1], nav = get('Navicular bone of foot'), mt1 = get('First metatarsal bone');
const SA = lay('saphenous', [FE.at(-1), among([sart, AL, VM], thigh(0.3), mid(sart, thigh(0.3)), { pull: 0.2 }), canalAt(0.42, AL), canalAt(0.55), canalAt(0.68), among([sart, grac], thigh(0.84), mix(mid(sart, thigh(0.84)), mid(grac, thigh(0.84)), 0.5), { pull: 0.3 }), under(mix(mid(sart, thigh(0.95)), mid(grac, thigh(0.95)), 0.5), 0.005), under(mix(mid(sart, shin(0.06)), mid(grac, shin(0.06)), 0.5), 0.0045), ...[0.18, 0.32, 0.48, 0.64, 0.8].map((f) => medial(f, -0.05, f > 0.6 ? 0.003 : 0.004)), medial(0.9, 0.12, 0.003), under(plus(edge(tibia, malleolus + 0.012, X), Z, 0.018), 0.0035), under(plus(edge(nav, (nav.lo[1] + nav.hi[1]) / 2, X), Y, 0.006), 0.004), under(plus(mid(mt1, lerp(mt1.lo[2], mt1.hi[2], 0.35), 2), [0.012, 0.006, 0]), 0.004)], { r0: 0.0017, r1: 0.0009, clear: 0.0016, depth: 0.0026 });
// skin branch below the kneecap
{ const i = atY(SA, thigh(0.96)), p = edge(tibia, shin(0.12), Z); lay('saphenous', [SA[i], under(plus(edge(tibia, shin(0.05), X), Z, 0.022), 0.004), under(plus(p, X, 0.012), 0.004)], { r0: 0.0009, r1: 0.0006, depth: 0.0032 }); }

/* ---------------- obturator ---------------- */
// the hole of the hip bone seen from the front; the canal is its upper outer corner
const hole = (() => { // free cells of a front view that are not joined to the outside
  const st = 0.0015, x0 = hip.lo[0] - 0.006, y0 = hip.lo[1] - 0.006, w = Math.ceil((hip.hi[0] + 0.006 - x0) / st), h = Math.ceil((hipY(0.5) - y0) / st), free = [], out = new Set(), todo = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { free.push(!hit(hip, [x0 + i * st, y0 + j * st, 0.2], [1e-6, 1e-6, -1])); if (!i || !j || i === w - 1 || j === h - 1) todo.push(j * w + i); }
  while (todo.length) { const k = todo.pop(), i = k % w, j = (k - i) / w; if (!free[k] || out.has(k)) continue; out.add(k); if (i) todo.push(k - 1); if (i < w - 1) todo.push(k + 1); if (j) todo.push(k - w); if (j < h - 1) todo.push(k + w); }
  return free.flatMap((f, k) => (f && !out.has(k) ? [[x0 + (k % w) * st, y0 + Math.floor(k / w) * st]] : []));
})();
if (hole.length < 20) throw new Error('obturator foramen not found');
const corner = hole.reduce((b, p) => (p[1] * 1 - p[0] * 0.5 > b[1] * 1 - b[0] * 0.5 ? p : b)), rimZ = hip.cut(corner[0], 0).filter((p) => p[1] > corner[1] - 0.002 && p[2] > hip.lo[2] + 0.4 * (hip.hi[2] - hip.lo[2])).reduce((b, p) => (p[1] < b[1] ? p : b))[2], ringZ = mean(hip.cut(corner[1]).filter((p) => Math.abs(p[0] - corner[0]) < 0.012))[2]; // under the upper branch of the pubis, and the middle of the rim
const obt = clearOf([corner[0], corner[1] - 0.003, lerp(ringZ, rimZ, 0.45)], 0.003, 0), OE = get('Obturator externus'), OI = get('Obturator internus');
const pelvic = (y, z, off = 0.0035) => { const h = hip.hits([0.004, y, z], unit([-1, 1e-5, 1e-5])), q = h.length ? 0.004 - h[0] : -0.05; let x = q + off; const i = OI.closest([x, y, z], 0.004); if (i && OI.inside([x, y, z])) { const g = hit(OI, [0.004, y, z], unit([-1, 1e-5, 1e-5])); if (g) x = g[0] + 0.0015; } return [x, y, z]; };
const brim = (() => { const y = lerp(sacrum.hi[1], sacY(0.5), 0.45), c = edge(psoas, y, unit([1, 0, -0.6]), 0.003); return c; })();
const OB = lay('obturator', [LP[nearest(LP, join[2])], edge(psoas, lerp(crest, brim[1], 0.55), unit([1, 0, -1]), 0.002), brim, pelvic(lerp(brim[1], obt[1], 0.45), lerp(brim[2], obt[2], 0.35)), pelvic(lerp(brim[1], obt[1], 0.75), lerp(brim[2], obt[2], 0.65)), plus(pelvic(obt[1] + 0.006, obt[2] - 0.009), Y, 0), obt, plus(obt, [-0.001, -0.005, 0.007])], { r0: 0.0024, r1: 0.0018, clear: 0.0026 });
const end = OB.at(-1), obA = (f) => { const y = thigh(f); return among([AB, AL], y, mix(mid(AB, y), mid(AL, y), 0.5), { pull: 0.2 }); }, obP = (f) => { const y = thigh(f); return among([AB, AM], y, mix(mid(AB, y), mid(AM, y), 0.35), { pull: 0.25 }); };
const oA = lay('obturator', [end, among([AB, pect], thigh(0.13), mix(mid(AB, thigh(0.13)), mid(pect, thigh(0.13)), 0.5), { pull: 0.2 }), obA(0.2), obA(0.28), obA(0.36), motor(AL, obA(0.44), 0.003)], { r0: 0.0015, r1: 0.0009, to: 'Adductor longus', freeEnds: 1 });
const oP = lay('obturator', [end, mix(mid(OE, end[1] - 0.012), end, 0.35), obP(0.22), obP(0.31), obP(0.4), motor(AM, obP(0.44), 0.004)], { r0: 0.0015, r1: 0.0009, to: 'Adductor magnus', freeEnds: 1 });
branch('obturator', oP, 'Obturator externus', atF(oP, 0.12), { lead: 0.006 });
branch('obturator', oA, 'Adductor longus', atY(oA, thigh(0.3)), { lead: 0.02 }); branch('obturator', oA, 'Adductor brevis', atY(oA, thigh(0.25)), { lead: 0.02 });
{ const y = thigh(0.34), s = atY(oA, thigh(0.21)); lay('obturator', [oA[s], among([AB, AL, grac], thigh(0.28), mix(oA[atY(oA, thigh(0.28))], mid(grac, thigh(0.28)), 0.6), { pull: 0.2 }), motor(grac, plus(edge(grac, y, neg(X)), X, -0.002))], { r0: 0.001, r1: 0.0007, to: 'Gracilis', freeEnds: 1 }); }
branch('obturator', oP, 'Adductor magnus', atY(oP, thigh(0.3)), { lead: 0.02 }); branch('obturator', oP, 'Adductor minimus', atY(oP, thigh(0.24)), { lead: 0.015 });

/* ---------------- sacral plexus and buttock ---------------- */
const piri = get('Piriformis'), GS = get('Gemellus superior'), GI = get('Gemellus inferior'), QF = get('Quadratus femoris'), Gmax = get('Gluteus maximus'), Gmed = get('Gluteus medius'), Gmin = get('Gluteus minimus'), TFL = get('Tensor fasciae latae');
const spike = hip.extreme(unit([0.6, 0, -1]), (p) => p[1] > hipY(0.72) && p[1] < hipY(0.58)); // ischial spine
/** On the front (pelvic) face of piriformis, x given; f = 0 lower edge, 1 upper edge. */
const onPiri = (x, f, off = 0.003) => { const c = piri.cut(x, 0), lo = Math.min(...c.map((p) => p[1])), hi = Math.max(...c.map((p) => p[1])), y = lerp(lo, hi, f), h = hit(piri, [x, y, 0.2], [1e-6, 1e-6, -1]); return plus(h ?? mid(piri, x, 0), Z, off); };
const lowEdge = (x, off = 0.004) => edge(piri, x, neg(Y), off, 0), topEdge = (x, off = 0.004) => edge(piri, x, Y, off, 0);
const px = (f) => lerp(piri.hi[0], piri.lo[0], f), apex = onPiri(px(0.3), 0.3); // the roots meet in front of piriformis
const SP = lay('sacral-plexus', [rootEnd.S1, plus(rootEnd.S1, [-0.004, -0.004, 0.005]), onPiri(px(0.16), 0.72, 0.005), apex, clearOf(onPiri(px(0.36), 0.08, 0.003), 0.0045, 0)], { r0: 0.0028, r1: 0.0042, clear: 0.0028, skip: [] });
const ala = (() => { const x = lerp(sacrum.lo[0], 0, 0.42), y = lerp(sacrum.hi[1], S1[1], 0.42); return plus(front(x, y), Z, 0.004); })();
const LST = lay('sacral-plexus', [LP.at(-1), mix(LP.at(-1), ala, 0.5), ala, plus(front(ala[0] - 0.002, S1[1] + 0.004), Z, 0.004), SP[nearest(SP, onPiri(px(0.16), 0.72, 0.005))]], { r0: 0.002, r1: 0.0024, clear: 0.0026 }); // lumbosacral trunk
lay('sacral-plexus', [rootEnd.L5, plus(rootEnd.L5, [-0.009, -0.007, 0.004]), LST[nearest(LST, ala)]], { r0: 0.002, r1: 0.0022, clear: 0.0022, freeEnds: 3 });
lay('sacral-plexus', [rootEnd.S2, plus(rootEnd.S2, [-0.005, -0.001, 0.005]), SP[nearest(SP, onPiri(px(0.24), 0.5))]], { r0: 0.002, r1: 0.0022, clear: 0.0022 });
lay('sacral-plexus', [rootEnd.S3, plus(rootEnd.S3, [-0.006, 0, 0.005]), SP[nearest(SP, apex)]], { r0: 0.0016, r1: 0.0018, clear: 0.002 });
const S4p = lay('sacral-plexus', [rootEnd.S4, plus(rootEnd.S4, [-0.004, 0, 0.004]), onPiri(px(0.3), 0.02), SP.at(-2)], { r0: 0.0012, r1: 0.0012, clear: 0.0018 });
for (const [m, i] of [['Coccygeus', 0.25], ['Iliococcygeus', 0.45], ['Pubococcygeus', 0.35], ['Puborectalis', 0.4]]) branch('sacral-plexus', S4p, m, atF(S4p, i), { lead: 0.006, r: 0.0008, deep: 0.0012 });
branch('nerve-to-piriformis', SP, 'Piriformis', nearest(SP, onPiri(px(0.24), 0.5)), { lead: 0.012, r: 0.001 });

// superior gluteal: over piriformis, then between medius and minimus to tensor fasciae latae
const between = (y, f) => { const a = Gmin.cut(y), zs = a.map((p) => p[2]), z = lerp(Math.min(...zs), Math.max(...zs), f), o = hit(Gmin, [-0.3, y, z], unit([1, 1e-5, 1e-5])); return among([Gmed, Gmin], y, o, { span: 0.012, pull: 0.3 }); };
const over = topEdge(px(0.42), 0.004), gy = (f) => lerp(Gmin.lo[1], Gmin.hi[1], f);
const tflIn = motor(TFL, edge(TFL, lerp(TFL.hi[1], TFL.lo[1], 0.36), neg(Z)), 0.006), SG = lay('superior-gluteal', [SP[nearest(SP, onPiri(px(0.2), 0.6))], onPiri(px(0.33), 0.96, 0.004), over, plus(topEdge(px(0.46), 0.006), Z, -0.008), between(gy(0.68), 0.12), between(gy(0.7), 0.38), between(gy(0.66), 0.66), between(gy(0.6), 0.88), tflIn], { r0: 0.0022, r1: 0.001, to: 'Tensor fasciae latae', clear: 0.0024 });
branch('superior-gluteal', SG, 'Piriformis', closestTo(SG, 'Piriformis', 0.1, 0.35), { lead: 0.008, r: 0.0009, deep: 0.003 });
for (const f of [0.42, 0.58, 0.74]) branch('superior-gluteal', SG, 'Gluteus medius', atF(SG, f), { lead: 0.02, r: 0.0012 }); for (const f of [0.5, 0.68]) branch('superior-gluteal', SG, 'Gluteus minimus', atF(SG, f), { lead: 0.02, r: 0.0012 });
{ const y = gy(0.9), a = SG[atF(SG, 0.34)], h = between(y, 0.42), e = motor(Gmed, plus(h, X, -0.004), 0.005); lay('superior-gluteal', [a, mix(a, h, 0.5), h, e], { r0: 0.0012, r1: 0.0008, to: 'Gluteus medius', freeEnds: 1 }); } // the upper branch

// sciatic: under piriformis, over the short rotators, midway between sit bone and greater trochanter
const tuber = (y) => edge(hip, y, neg(X), 0, 1, (p) => p[2] < lerp(hip.lo[2], hip.hi[2], 0.45))[0];
const onBack = (m, x, y, off) => { const h = hit(m, [x, y, -0.1], [1e-6, 1e-6, 1]); return h && plus(h, Z, -off); };
const yG = mid(GS, px(0.45), 0)[1], qf = (f) => lerp(QF.hi[1], QF.lo[1], f), sciX = (y) => lerp(tuber(y), edge(femur, y, neg(X))[0], 0.36);
const BL = get('Biceps femoris (long head)'), SM = get('Semimembranosus');
const deepGmax = (x, y) => { const a = [QF, GI, GS, OI, hip, femur].map((m) => onBack(m, x, y, 0)).filter(Boolean).reduce((p, q) => (q[2] < p[2] ? q : p)), g = Gmax.hits([x, y, -0.1], unit([1e-6, 1e-6, 1])); const zg = g.length > 1 ? g[1] - 0.1 : a[2] - 0.01; return [x, y, Math.min(a[2] - 0.0035, lerp(a[2], zg, 0.4))]; };
const hamY = (f) => { const y = thigh(f); const a = sciX(qf(0.4)), b = popl(split, 0.4), q = mix([a, qf(0.4), 0], [b[0], b[1], 0], (qf(0.4) - y) / (qf(0.4) - b[1])); return among([AM, BL], y, [q[0], y, edge(BL, y, Z)[2]], { pull: 0.8 }); };
const split = 0.72; // the sciatic nerve divides above the hollow of the knee
const popl = (f, side) => { const y = thigh(f), a = edge(BL, y, X)[0], b = edge(SM, y, neg(X))[0], z = edge(femur, y, neg(Z))[2]; return [lerp(a, b, side), y, z - 0.012]; };
const SC = lay('sciatic', [SP.at(-1), lowEdge(px(0.44), 0.004), ...[yG, qf(-0.15), qf(0.25), qf(0.75)].map((y, i) => deepGmax(i ? sciX(Math.min(y, qf(0.05))) : lerp(px(0.46), sciX(qf(0.1)), 0.35), y)), hamY(0.29), hamY(0.4), hamY(0.52), popl(split, 0.4)], { r0: 0.0045, r1: 0.0038, clear: 0.004 });
const ham = (m, f, which) => branch('sciatic', SC, m, atY(SC, thigh(f)), { lead: 0.03, r: 0.0014, which });
ham('Semitendinosus', 0.33); ham('Semitendinosus', 0.5); ham('Semimembranosus', 0.48); ham('Biceps femoris', 0.36, /long/); ham('Biceps femoris', 0.5, /long/); ham('Biceps femoris', 0.62, /short/); ham('Adductor magnus', 0.4);

// inferior gluteal, pudendal and the two small nerves to the rotators
const IG = lay('inferior-gluteal', [SP.at(-3), lowEdge(px(0.4), 0.004), plus(lowEdge(px(0.4), 0.007), Z, -0.012), motor(Gmax, plus(lowEdge(px(0.42), 0.012), Z, -0.03), 0.007)], { r0: 0.002, r1: 0.0013, to: 'Gluteus maximus', clear: 0.0026 });
{ const p = IG[atF(IG, 0.45)], low = plus(deepGmax(sciX(qf(0.1)) + 0.008, qf(0.3)), Z, -0.006), e = motor(Gmax, low, 0.007); lay('inferior-gluteal', [p, mix(p, low, 0.55), e], { r0: 0.0012, r1: 0.0009, to: 'Gluteus maximus', freeEnds: 1 }); }
const behindSpine = (dx, dy, dz) => clearOf(plus(spike, [dx, dy, dz]), 0.003, 0);
const lesser = (() => { const y = spike[1] - 0.013; return clearOf([spike[0] + 0.004, y, edge(hip, y, neg(Z), 0.003, 1, (p) => p[0] < -0.02)[2] + 0.004], 0.003, 0); })();
const NOI = lay('nerve-to-obturator-internus', [SP.at(-2), lowEdge(px(0.39), 0.004), behindSpine(-0.006, 0.001, -0.003), lesser, motor(OI, lesser, 0.003)], { r0: 0.0012, r1: 0.0008, to: 'Obturator internus' });
branch('nerve-to-obturator-internus', NOI, 'Gemellus superior', closestTo(NOI, 'Gemellus superior', 0.2, 0.8), { lead: 0.008, r: 0.0008, deep: 0.003 });
const NQF = lay('nerve-to-quadratus-femoris', [SP.at(-1), lowEdge(px(0.46), 0.0035), ...[GS, GI].map((m) => { const x = lerp(px(0.46), sciX(qf(0.1)), 0.6), h = m.hits([x, mid(m, x, 0)[1], -0.1], unit([1e-6, 1e-6, 1])); return [x, mid(m, x, 0)[1], h.at(-1) - 0.1 + 0.001]; }), motor(QF, plus(edge(QF, qf(0.35), Z), [0, 0, 0.001]), 0.003)], { r0: 0.0012, r1: 0.0008, to: 'Quadratus femoris', clear: 0.0016 });
branch('nerve-to-quadratus-femoris', NQF, 'Gemellus inferior', closestTo(NQF, 'Gemellus inferior', 0.2, 0.95), { lead: 0.008, r: 0.0008, deep: 0.003 });
const ramus = (f) => { const y = lerp(hipY(0.84), hipY(0.93), Math.sin(Math.PI * f)), z = lerp(spike[2] + 0.018, hip.extreme(Z, (p) => p[1] < hipY(0.8))[2] - 0.012, f); return pelvic(y, z, 0.004); };
const PU = lay('pudendal', [S4p.at(-2), lowEdge(px(0.34), 0.004), behindSpine(0.001, 0.003, -0.004), lesser, ramus(0.12), ramus(0.35), ramus(0.6), ramus(0.82)], { r0: 0.0018, r1: 0.001, clear: 0.0022 });
for (const [m, f] of [['Puborectalis', 0.66], ['Pubococcygeus', 0.72], ['Iliococcygeus', 0.5]]) branch('pudendal', PU, m, atF(PU, f), { lead: 0.02, r: 0.0009, deep: 0.0012 });

/* ---------------- leg ---------------- */
const GM = get('Gastrocnemius (medial head)'), GL = get('Gastrocnemius (lateral head)'), sol = get('Soleus'), pop = get('Popliteus'), TP = get('Tibialis posterior'), FDL = get('Flexor digitorum longus'), FHL = get('Flexor hallucis longus'), TA = get('Tibialis anterior'), EDL = get('Extensor digitorum longus'), EHL = get('Extensor hallucis longus'), FL = get('Fibularis longus'), FB = get('Fibularis brevis'), membrane = get('Interosseous membrane of leg'), achilles = get('Calcaneal tendon');
const heel = get('Calcaneus'), talus = get('Talus'), AH = get('Abductor hallucis'), FDB = get('Flexor digitorum brevis'), QP = get('Flexor accessorius'), ADM = get('Abductor digiti minimi of foot');
const knee = (y, d) => { const a = edge(GL, y, X), b = edge(GM, y, neg(X)), z = edge(pop, y, neg(Z))[2]; return [lerp(a[0], b[0], 0.5), y, z - d]; };
const heelAt = (dy) => { const y = heel.hi[1] - dy; return among([FDL, FHL], y, mix(mid(FDL, y), mid(FHL, y), 0.5), { pull: 0.4 }); };
const deepCalf = (f, parts, a, b, t) => { const y = shin(f); return among(parts, y, mix(mid(a, y), mid(b, y), t), { pull: 0.2 }); };
const TI = lay('tibial', [SC.at(-1), popl(0.82, 0.5), (() => { const y = thigh(0.92); return [lerp(edge(GL, y, X)[0], edge(GM, y, neg(X))[0], 0.5), y, lerp(mid(GL, y)[2], mid(GM, y)[2], 0.5)]; })(), knee(shin(0.03), 0.004), knee(shin(0.08), 0.004), knee(shin(0.125), 0.003), deepCalf(0.19, [sol, pop, TP], pop, sol, 0.5), deepCalf(0.27, [sol, TP], TP, sol, 0.55), deepCalf(0.36, [sol, TP], TP, sol, 0.45), deepCalf(0.48, [FHL, FDL, TP], FHL, FDL, 0.5), deepCalf(0.63, [FHL, FDL, sol], FHL, FDL, 0.5), deepCalf(0.78, [FHL, FDL], FHL, FDL, 0.5), deepCalf(0.92, [FHL, FDL], FDL, FHL, 0.5), deepCalf(0.985, [FHL, FDL], FDL, FHL, 0.55), heelAt(0.006)], { r0: 0.0033, r1: 0.0024 });
const calf = (m, y, opt) => branch('tibial', TI, m, atY(TI, y), { lead: 0.025, r: 0.0012, ...opt });
calf('Gastrocnemius', shin(0.03), { deep: 0.007 }); calf('Plantaris', shin(0.03), { r: 0.0009, deep: 0.003 }); calf('Popliteus', shin(0.1), { r: 0.0009 }); calf('Soleus', shin(0.17)); calf('Soleus', shin(0.3)); calf('Tibialis posterior', shin(0.28)); calf('Tibialis posterior', shin(0.42)); calf('Flexor digitorum longus', shin(0.46)); calf('Flexor digitorum longus', shin(0.6)); calf('Flexor hallucis longus', shin(0.44)); calf('Flexor hallucis longus', shin(0.58));

// common fibular: along the tendon of biceps, round the neck of the fibula
const fibY = (f) => lerp(fibula.hi[1], fibula.lo[1], f), neckY = fibY(0.085), neck = (deg, y, off = 0.0042) => { const c = mid(fibula, y), a = deg * Math.PI / 180, d = unit([-Math.sin(a), 1e-6, -Math.cos(a)]); return plus(plus(c, d, fibula.hits(c, d).at(-1) ?? 0.008), d, off); }; // 0 = back, 90 = outer side, 180 = front
const byBiceps = (y) => plus(edge(BL, y, unit([1, 0, -0.5]), 0.002), X, 0);
const CF = lay('common-fibular', [SC.at(-1), popl(0.8, 0.16), byBiceps(thigh(0.89)), among([BL, GL], thigh(0.95), mix(mid(BL, thigh(0.95)), mid(GL, thigh(0.95)), 0.5), { pull: 0.2 }), among([BL, GL], shin(0.035), mix(mid(BL, shin(0.035)), mid(GL, shin(0.035)), 0.4), { pull: 0.2 }), neck(18, fibY(0.035)), neck(55, neckY + 0.004, 0.003), neck(95, neckY - 0.002, 0.0024)], { r0: 0.0027, r1: 0.0019, clear: 0.0024, depth: 0.0035 });
const inFront = (f, a, b) => { const y = shin(f); return among([a, b], y, plus(mid(membrane, y), Z, 0.006), { pull: 0.5, span: 0.014 }); };
const ankle = (parts, y, t = 0.5) => among(parts, y, mix(mid(parts[0], y), mid(parts[1], y), t), { pull: 0.3 });
const dorsum = (x, z, d) => { const h = hit(cover, [x, 0, z], unit([1e-5, 1, 1e-5]), 1); return plus(h, Y, -d); }, mt = (n) => get(TH[n] + ' metatarsal bone');
const web = (a, f, d, n = a + 1) => { f = Math.min(f, 0.97); const p = mix(mid(mt(a), lerp(mt(a).lo[2], mt(a).hi[2], f), 2), mid(mt(n), lerp(mt(n).lo[2], mt(n).hi[2], f), 2), 0.5); return dorsum(p[0], p[2], d); };
const EHB = get('Extensor hallucis brevis'), EDB = get('Extensor digitorum brevis');
const tarsus = (z, d) => { const a = mid(EHL, z, 2); let lat; try { lat = mid(EDL, z, 2)[0]; } catch { lat = a[0] - 0.012; } return dorsum(lerp(a[0], lat, 0.4), z, d); };
const DF = lay('deep-fibular', [CF.at(-1), neck(150, neckY - 0.012), inFront(0.2, EDL, TA), inFront(0.34, EDL, TA), inFront(0.48, EHL, TA), inFront(0.62, EHL, TA), inFront(0.76, EHL, TA), ankle([EHL, EDL, tibia], shin(0.9), 0.4), ankle([EHL, EDL, tibia], shin(0.96), 0.4), tarsus(lerp(talus.lo[2], talus.hi[2], 0.95), 0.009), tarsus(lerp(nav.lo[2], nav.hi[2], 0.8), 0.0085), web(1, 0.3, 0.0065), web(1, 0.65, 0.005), web(1, 1, 0.004)], { r0: 0.0019, r1: 0.001, clear: 0.002, depth: 0.0034 });
const shinB = (m, f, opt) => branch('deep-fibular', DF, m, atY(DF, shin(f)), { lead: 0.022, r: 0.0011, ...opt });
for (const f of [0.18, 0.3, 0.44]) shinB('Tibialis anterior', f); for (const f of [0.24, 0.4]) shinB('Extensor digitorum longus', f); shinB('Extensor hallucis longus', 0.52); shinB('Fibularis tertius', 0.82, { r: 0.0009, deep: 0.002 });
for (const m of [...slips('Extensor digitorum brevis', 3), EHB]) { const s = atY(DF, talus.hi[1] - 0.012), z = lerp(m.lo[2], m.hi[2], 0.16), e = motor(m, mid(m, z, 2), 0.003); lay('deep-fibular', [DF[s], mix(DF[s], e, 0.5), e], { r0: 0.0009, r1: 0.0006, to: m.base, clear: 0.0014, depth: 0.0032 }); }
// superficial fibular: between the fibularis muscles and extensor digitorum, through the fascia in the lower third
const outer = (f, a, b, t = 0.5) => { const y = shin(f); return among([a, b], y, mix(mid(a, y), mid(b, y), t), { pull: 0.2 }); };
const latSkin = (f, deg, d) => { const y = shin(f), c = mid(fibula, y), a = deg * Math.PI / 180; const h = hit(cover, c, unit([-Math.sin(a), 1e-6, -Math.cos(a)])); return under(plus(h, unit([-Math.sin(a), 0, -Math.cos(a)]), -d), d); };
const SF = lay('superficial-fibular', [CF.at(-1), neck(105, neckY - 0.014, 0.003), outer(0.24, FL, EDL), outer(0.36, FL, EDL), outer(0.5, FB, EDL), outer(0.62, FB, EDL), latSkin(0.76, 158, 0.004), latSkin(0.89, 166, 0.004), dorsum(lerp(mid(EDL, talus.hi[2], 2)[0], fibula.hi[0], 0.3), talus.hi[2] - 0.004, 0.004), web(2, 0.05, 0.0035, 3), web(2, 0.45, 0.0035, 3), web(2, 0.9, 0.0035, 3)], { r0: 0.0018, r1: 0.0009, clear: 0.0022, depth: 0.0032 });
{ const i = atY(SF, talus.hi[1] + 0.004); lay('superficial-fibular', [SF[i], dorsum(mid(nav, lerp(nav.lo[2], nav.hi[2], 0.5), 2)[0] - 0.004, nav.hi[2], 0.0035), dorsum(mid(mt1, lerp(mt1.lo[2], mt1.hi[2], 0.5), 2)[0] + 0.003, lerp(mt1.lo[2], mt1.hi[2], 0.5), 0.0035), dorsum(mid(mt1, mt1.hi[2] - 0.004, 2)[0] + 0.004, mt1.hi[2], 0.0035)], { r0: 0.001, r1: 0.0007, clear: 0.0016, depth: 0.003 }); }
for (const f of [0.2, 0.28, 0.36, 0.45]) branch('superficial-fibular', SF, 'Fibularis longus', atY(SF, shin(f)), { lead: 0.018, r: 0.0011 }); for (const f of [0.46, 0.58]) branch('superficial-fibular', SF, 'Fibularis brevis', atY(SF, shin(f)), { lead: 0.022, r: 0.0011 });

// sural: down between the heads of gastrocnemius, along the outer edge of the Achilles tendon, below the outer ankle
const cleft = (y, d) => { const s = among([GM, GL], y, plus(mix(edge(GL, y, X), edge(GM, y, neg(X)), 0.5), Z, -0.02), { pull: 0.1 }); return d ? under(plus(s, Z, -0.03), d) : plus(s, Z, -0.006); };
const byAchilles = (f, t, d) => { const y = shin(f), a = edge(achilles, y, neg(X)), b = edge(fibula, y, neg(Z)); return under(plus(mix(a, b, t), unit([-0.6, 0, -1]), 0.012), d); };
const ankleOut = edge(fibula, fibula.lo[1] + 0.004, neg(Z)), mt5 = mt(5);
lay('sural', [TI[atY(TI, thigh(0.94))], cleft(shin(0.05), 0), cleft(shin(0.14), 0), cleft(shin(0.26), 0.0055), (() => { const a = cleft(shin(0.26), 0.0055), b = byAchilles(0.62, 0, 0.0045); return under(plus([lerp(a[0], b[0], 0.5), shin(0.44), Math.min(a[2], b[2])], Z, -0.01), 0.005); })(), byAchilles(0.62, 0, 0.0045), byAchilles(0.75, 0.12, 0.0045), byAchilles(0.88, 0.35, 0.0045), under(plus(ankleOut, [-0.002, 0, -0.012]), 0.0045), under(plus([ankleOut[0], fibula.lo[1] - 0.009, mid(fibula, fibula.lo[1] + 0.002)[2]], X, -0.01), 0.004), under(plus(edge(mt5, mt5.lo[2] + 0.004, neg(X), 0.004, 2), Y, 0.014), 0.0035), under(plus(edge(mt5, lerp(mt5.lo[2], mt5.hi[2], 0.45), neg(X), 0.004, 2), Y, 0.009), 0.0035), under(plus(edge(mt5, lerp(mt5.lo[2], mt5.hi[2], 0.68), neg(X), 0.004, 2), Y, 0.006), 0.003)], { r0: 0.0014, r1: 0.0009, clear: 0.0016, depth: 0.0028 });

/* ---------------- sole ---------------- */
const sole = (z, parts, a, b, t) => among(parts, z, mix(mid(a, z, 2), mid(b, z, 2), t), { axis: 2, pull: 0.25, span: 0.012 });
const footZ = (f) => lerp(AH.lo[2], AH.hi[2], f), L1 = get('First lumbrical of foot'), FHBm = get('Flexor hallucis brevis (medial head)');
const MP = lay('medial-plantar', [TI.at(-1), mix(TI.at(-1), sole(footZ(0.24), [AH, FDB, QP], AH, QP, 0.35), 0.55), sole(footZ(0.24), [AH, FDB, QP], AH, QP, 0.35), sole(footZ(0.4), [AH, FDB], AH, FDB, 0.4), sole(footZ(0.55), [AH, FDB], AH, FDB, 0.4), sole(footZ(0.7), [L1, FHBm], L1, FHBm, 0.1), (() => { const z = mt1.hi[2] - 0.006, p = mix(mid(mt1, z - 0.004, 2), mid(mt(2), z - 0.006, 2), 0.5), h = hit(cover, [p[0], p[1], z], unit([1e-5, -1, 1e-5]), 0); return clearOf(plus([p[0], h[1], z], Y, 0.006), 0.0025, 0.004); })()], { r0: 0.0019, r1: 0.001, clear: 0.002, depth: 0.004 });
const foot = (id, l, m, f, opt) => branch(id, l, m, atF(l, f), { lead: 0.012, r: 0.0008, deep: 0.0018, clear: 0.0012, ...opt });
foot('medial-plantar', MP, 'Abductor hallucis', 0.35); foot('medial-plantar', MP, 'Flexor digitorum brevis', 0.46); foot('medial-plantar', MP, 'Flexor hallucis brevis', 0.68); foot('medial-plantar', MP, 'First lumbrical of foot', 0.8);
const FDMB = get('Flexor digiti minimi brevis of foot'), base5 = lerp(mt5.lo[2], mt5.hi[2], 0.3);
const LPl = lay('lateral-plantar', [TI.at(-1), mix(TI.at(-1), sole(footZ(0.17), [AH, QP], AH, QP, 0.4), 0.5), sole(footZ(0.17), [AH, QP], AH, QP, 0.4), sole(footZ(0.3), [FDB, QP], FDB, QP, 0.5), sole(footZ(0.42), [FDB, QP], FDB, ADM, 0.4), sole(base5, [FDB, ADM], FDB, ADM, 0.65)], { r0: 0.0019, r1: 0.0014, clear: 0.002, depth: 0.004 });
const lum4 = get('Fourth lumbrical of foot');
const superf = lay('lateral-plantar', [LPl.at(-1), sole(lerp(base5, mt5.hi[2], 0.45), [FDMB, lum4], FDMB, lum4, 0.5), (() => { const z = mt5.hi[2], p = mix(mid(mt5, z - 0.004, 2), mid(mt(4), z - 0.004, 2), 0.5), h = hit(cover, [p[0], p[1], z], unit([1e-5, -1, 1e-5]), 0); return [p[0], h[1] + 0.006, z]; })()], { r0: 0.0011, r1: 0.0008, clear: 0.0016, depth: 0.004 });
const arch = (m, f, d) => { const b = mt(m), z = lerp(b.lo[2], b.hi[2], f); return plus(edge(b, z, neg(Y), d, 2), Z, 0); };
const dorsal = slips('Dorsal interossei of foot', 4), deepP = lay('lateral-plantar', [LPl.at(-1), arch(4, 0.42, 0.004), arch(3, 0.36, 0.0035), arch(2, 0.34, 0.0035), motor(dorsal[0], arch(2, 0.4, 0.0035), 0.0012)], { r0: 0.0012, r1: 0.0008, to: 'Dorsal interossei of foot', clear: 0.0014, depth: 0.004, freeEnds: 1 });
foot('lateral-plantar', LPl, 'Flexor accessorius', 0.52); foot('lateral-plantar', LPl, 'Abductor digiti minimi of foot', 0.8);
foot('lateral-plantar', superf, 'Flexor digiti minimi brevis of foot', 0.4); foot('lateral-plantar', superf, 'Opponens digiti minimi of foot', 0.25, { lead: 0.006 }); foot('lateral-plantar', superf, 'Fourth lumbrical of foot', 0.6);
for (const m of ['Third plantar interosseous of foot', 'Second plantar interosseous of foot', 'First plantar interosseous of foot', 'Adductor hallucis', 'Third lumbrical of foot', 'Second lumbrical of foot']) foot('lateral-plantar', deepP, m, closestTo(deepP, m, 0.1, 0.97) / (deepP.length - 1), { lead: 0.006, deep: 0.0012 });

for (const into of dorsal.slice(1)) foot('lateral-plantar', deepP, 'Dorsal interossei of foot', beside(deepP, into, 0.5, 0.05, 0.97) / (deepP.length - 1), { into, lead: 0.006, deep: 0.0012 });

/* ---------------- dorsal rami ---------------- */
// every level: from the foramen back round the joint; then a middle branch to longissimus, an outer one to iliocostalis and the levators of the
// ribs, and an inner one to the muscles by the spines. L5 has no outer branch (nerve-lumbar-dorsal-rami)
const DR = 'thoracolumbar-dorsal-rami', upto = (k, a, b) => at[k] >= at[a] && at[k] <= at[b];
const spinesT = slips('Interspinales thoracis', 2), spinesL = slips('Interspinales lumborum', 5), crossT = slips('Medial lumbar intertransversarii', 4), turnL = slips('Lumbar rotator', 3), turnT = slips('Thoracic rotator', 4);
// the muscles of the inner branch at a level, by the vertebrae their slips join: [name, slip or whole part]
const INNER = (k) => [
  ...(upto(k, 'T1', 'T10') ? [['Semispinalis thoracis', get('Semispinalis thoracis')]] : []), ...(upto(k, 'T1', 'L2') ? [['Spinalis thoracis', get('Spinalis thoracis')]] : []),
  ...(upto(k, 'T1', 'T11') ? [['Thoracic rotator', turnT[upto(k, 'T1', 'T2') ? 0 : upto(k, 'T3', 'T7') ? 1 : k === 'T8' ? 2 : 3]]] : [['Lumbar rotator', turnL[k === 'T12' ? 0 : upto(k, 'L1', 'L3') ? 1 : 2]]]),
  ...(k === 'T1' || k === 'T2' ? [['Interspinales thoracis', spinesT[at[k]]]] : []), ...(upto(k, 'T11', 'L3') ? [['Interspinales lumborum', spinesL[at[k] - at.T11]]] : []),
].filter(([n]) => !(n === 'Lumbar rotator' && k === 'L5'));
const OUTER = (k) => [...(upto(k, 'T1', 'T12') ? [['Iliocostalis thoracis', get('Iliocostalis thoracis')]] : []), ...(upto(k, 'T7', 'L4') ? [['Iliocostalis lumborum', get('Iliocostalis lumborum')]] : [])];
const SHIFTS = [0, 0.004, -0.004, 0.008, 0.012]; // other places to enter, further out or in, when a bone is in the way
for (const [k] of [...LEVELS].sort((a, b) => (a[0] === 'L3' ? -1 : b[0] === 'L3' ? 1 : 0))) {
  const i = at[k], v = spine[i], own = rootEnd[k], y = own[1] - 0.004, back = v.closest([own[0] - 0.011, y, own[2] - 0.016]).q; // back: beside the joint
  const target = (m, off, deep) => { const right = motor(m, [Math.max(own[0] - off, back[0] - off), y - 0.008, own[2] - 0.028], deep); return right[0] > -0.0005 ? [-0.0012, right[1], right[2]] : right; };
  const twig = (line, from, name, m, off, deep, box) => { const s = line[from], opt = { r0: 0.0009, r1: 0.0006, clear: 0.0013, depth: 0.004 }; return lay(DR, clearest(SHIFTS.map((d) => () => { const e = target(m, off + d, deep); return [s, thread(s, e, box), e]; }), opt), { ...opt, to: name }); };
  const main = { r0: 0.0011, r1: 0.0007, clear: 0.0015, depth: 0.004 }, way = clearest(SHIFTS.map((d) => () => { const a = target(get('Longissimus thoracis'), 0.012 + d, 0.004); return [own, thread(own, a, [-0.018, -0.002, -0.013, 0.009, -0.026, 0.001]), a]; }), main), gate = way[1], l = lay(DR, way, { ...main, to: 'Longissimus thoracis' }), g = Math.min(l.length - 2, nearest(l, gate) + 1);
  for (const [name, m] of OUTER(k)) twig(l, g, name, m, 0.024, 0.003, [-0.014, 0.002, -0.011, 0.006, -0.014, 0.003]);
  const inner = twig(l, g, 'Multifidus', get('Multifidus'), -0.002, 0.0015, [-0.006, 0.008, -0.009, 0.007, -0.013, 0.003]), h = atF(inner, 0.45);
  for (const [name, m] of INNER(k)) twig(inner, h, name, m, -0.004, 0.001, [-0.006, 0.01, -0.01, 0.007, -0.013, 0.003]);
  if (upto(k, 'L1', 'L4')) { const slip = crossT[i - at.L1], b = beside(l, slip, 0.3, 0.05, 1), opt = { r0: 0.0008, r1: 0.0006, clear: 0.0012, depth: 0.0025 }; lay(DR, clearest([0, -3, 3, -6, 6, 9, 12].map((d) => () => { const s = l[Math.max(1, Math.min(l.length - 2, b + d))], e = motor(slip, s, 0.001); return [s, thread(s, e, [-0.012, 0.004, -0.012, 0.004, -0.008, 0.012]), e]; }), opt), { ...opt, to: 'Medial lumbar intertransversarii' }); }
  if (k[0] === 'T' && i < 11) for (const [name, into] of [['Levatores costarum breves', shortLevators[i + 1]], ['Levatores costarum longi', i < 10 ? longLevators[i + 1] : null]]) if (into) branch(DR, l, name, beside(l, into, 0.5, 0.1, 1), { into, lead: 0.004, r: 0.0008, deep: 0.001, clear: 0.0012 });
}

/* ---------------- write ---------------- */
const ORDER = ['spinal-cord-thoracolumbar', 'intercostal', 'subcostal', 'iliohypogastric', 'ilioinguinal', DR, 'lumbar-plexus', 'genitofemoral', 'femoral', 'saphenous', 'obturator', 'sacral-plexus', 'superior-gluteal', 'inferior-gluteal', 'nerve-to-piriformis', 'nerve-to-obturator-internus', 'nerve-to-quadratus-femoris', 'pudendal', 'sciatic', 'tibial', 'common-fibular', 'deep-fibular', 'superficial-fibular', 'medial-plantar', 'lateral-plantar', 'sural'];
const lines = ORDER.map((id) => { const c = courses[id]; if (!c) throw new Error('no course for ' + id); return `${JSON.stringify(id)}: { "paths": [\n${c.paths.map((p) => '  ' + JSON.stringify(p)).join(',\n')}\n] }`; });
writeFileSync(new URL('src/nerve/courses-lower.json', root), `{ "courses": {\n${lines.join(',\n')}\n} }\n`);
let pts = 0, n = 0; for (const id of ORDER) { const p = courses[id].paths; n += p.length; pts += p.reduce((s, q) => s + q.points.length, 0); console.log(id.padEnd(30), String(p.length).padStart(3), 'paths', (length(p[0].points) * 100).toFixed(1).padStart(6), 'cm'); }
console.log(`${ORDER.length} nerves, ${n} paths, ${pts} points`);
