// Geometry for the nerve courses of the lower half: reads the mesh packs and answers "how far", "inside or not" and "what does a
// cut through this part look like". Used by nerves_lower.mjs (makes the courses) and tools/verify/nerve-course-lower.check.mjs. No dependencies.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { coverOf } from './nerve-cover.mjs';

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The name a muscle has in src/muscle/attachments.json: no head or part in brackets. */
export const baseName = (n) => n.replace(/ \(.*\)$/, '').replace(/transversariuss$/, 'transversarii');

/** Nearest point of triangle abc (Ericson, Real-Time Collision Detection). */
function onTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, ab, d1 / (d1 - d3 || 1));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, ac, d2 / (d2 - d6 || 1));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6 || 1));
  const k = 1 / (va + vb + vc || 1); return add(add(a, ab, vb * k), ac, vc * k);
}

export class Mesh {
  constructor(meta, P, I) {
    Object.assign(this, { n: meta.n, base: baseName(meta.n), side: meta.s, kind: meta.l === 'bone' ? 'bone' : meta.l === 'cover' ? 'cover' : 'muscle', d: meta.d, P, I });
    this.lo = [Infinity, Infinity, Infinity]; this.hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < this.lo[k]) this.lo[k] = P[i]; if (P[i] > this.hi[k]) this.hi[k] = P[i]; }
  }
  v(i) { const P = this.P; i *= 3; return [P[i], P[i + 1], P[i + 2]]; }
  get nv() { return this.P.length / 3; }
  tri(t) { const I = this.I; t *= 3; return [this.v(I[t]), this.v(I[t + 1]), this.v(I[t + 2])]; }
  // boxes in boxes over the triangles: node = { box, kids } or { box, tris }
  get tree() {
    if (this._tree) return this._tree;
    const n = this.I.length / 3, boxes = new Float64Array(n * 6);
    for (let t = 0; t < n; t++) { const T = this.tri(t); for (let k = 0; k < 3; k++) { boxes[t * 6 + k] = Math.min(T[0][k], T[1][k], T[2][k]); boxes[t * 6 + k + 3] = Math.max(T[0][k], T[1][k], T[2][k]); } }
    const make = (ids) => {
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const t of ids) for (let k = 0; k < 3; k++) { box[k] = Math.min(box[k], boxes[t * 6 + k]); box[k + 3] = Math.max(box[k + 3], boxes[t * 6 + k + 3]); }
      if (ids.length <= 8) return { box, tris: ids };
      let ax = 0; for (let k = 1; k < 3; k++) if (box[k + 3] - box[k] > box[ax + 3] - box[ax]) ax = k;
      ids.sort((a, b) => boxes[a * 6 + ax] + boxes[a * 6 + ax + 3] - boxes[b * 6 + ax] - boxes[b * 6 + ax + 3]);
      const h = ids.length >> 1; return { box, kids: [make(ids.slice(0, h)), make(ids.slice(h))] };
    };
    return (this._tree = make(Array.from({ length: n }, (_, i) => i)));
  }
  /** Nearest point of the surface, or null when it is further than `max`. */
  closest(p, max = Infinity) {
    let best = max * max, q = null, tri = -1;
    const far = ({ box: b }) => { let s = 0; for (let k = 0; k < 3; k++) { const d = p[k] < b[k] ? b[k] - p[k] : p[k] > b[k + 3] ? p[k] - b[k + 3] : 0; s += d * d; } return s; };
    const go = (node) => {
      if (node.tris) { for (const t of node.tris) { const c = onTriangle(p, ...this.tri(t)), d = sub(c, p), s = dot(d, d); if (s < best) { best = s; q = c; tri = t; } } return; }
      const [a, b] = node.kids, da = far(a), db = far(b), near = da < db ? a : b, other = da < db ? b : a;
      if (Math.min(da, db) < best) go(near); if (Math.max(da, db) < best) go(other);
    };
    if (far(this.tree) < best) go(this.tree);
    return q && { q, d: Math.sqrt(best), tri };
  }
  /** All crossings of the ray p + s*dir, s > 0, sorted. */
  hits(p, dir) {
    const out = [], inv = dir.map((x) => 1 / x);
    const go = (node) => {
      let a = 0, b = Infinity; for (let k = 0; k < 3; k++) { const u = (node.box[k] - p[k]) * inv[k], v = (node.box[k + 3] - p[k]) * inv[k]; a = Math.max(a, Math.min(u, v)); b = Math.min(b, Math.max(u, v)); }
      if (!(a <= b)) return; if (node.kids) { node.kids.forEach(go); return; }
      for (const t of node.tris) {
        const [A, B, C] = this.tri(t), e = sub(B, A), f = sub(C, A), h = [dir[1] * f[2] - dir[2] * f[1], dir[2] * f[0] - dir[0] * f[2], dir[0] * f[1] - dir[1] * f[0]], det = dot(e, h); if (Math.abs(det) < 1e-18) continue;
        const s = sub(p, A), u = dot(s, h) / det; if (u < 0 || u > 1) continue;
        const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = dot(dir, q) / det; if (v < 0 || u + v > 1) continue;
        const r = dot(f, q) / det; if (r > 0) out.push(r);
      }
    };
    go(this.tree); return out.sort((x, y) => x - y);
  }
  /** Most of five rays in unrelated directions cross the surface an odd number of times. */
  inside(p) {
    for (let k = 0; k < 3; k++) if (p[k] < this.lo[k] || p[k] > this.hi[k]) return false;
    let odd = 0; for (const d of RAYS) odd += this.hits(p, d).length & 1; return odd > RAYS.length / 2;
  }
  /** Distance to the surface: negative inside, `max` when further away than that. */
  signed(p, max = Infinity) { const c = this.closest(p, max), d = c ? c.d : max; return this.inside(p) ? -d : d; }
  /** Cut at height y (axis 1), or across another axis: the points where edges cross the plane. */
  cut(y, axis = 1) {
    const out = [], I = this.I, P = this.P;
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + (e + 1) % 3]; if (a > b) continue; const u = P[a * 3 + axis] - y, w = P[b * 3 + axis] - y; if (u * w >= 0) continue;
      out.push(mix(this.v(a), this.v(b), u / (u - w)));
    }
    return out;
  }
  /** Middle of the box round the cut. */
  middle(y, axis = 1) { const c = this.cut(y, axis); if (!c.length) return null; return [0, 1, 2].map((k) => (Math.min(...c.map((p) => p[k])) + Math.max(...c.map((p) => p[k]))) / 2); }
  /** Vertex that is furthest in direction dir, among those passing the test. */
  extreme(dir, test = () => true) { let best = -Infinity, q = null; for (let i = 0; i < this.nv; i++) { const p = this.v(i); if (!test(p)) continue; const s = dot(p, dir); if (s > best) { best = s; q = p; } } return q; }
}
const RAYS = [[0.031, 0.012, 1], [1, 0.043, 0.027], [-0.71, 0.13, -0.69], [0.37, 0.84, 0.39], [-0.29, -0.91, 0.31]].map(unit);

/** Reads the two packs and computes the cover over them (nerve-cover.mjs: the model has no skin). `female`: the same vertices on the female figure. */
export function loadBody(root, female = false) {
  const all = [];
  for (const file of ['muscles', 'bones']) {
    const { meta, gz } = JSON.parse(readFileSync(new URL(`dist/${file}.json`, root), 'utf8')), raw = gunzipSync(Buffer.from(gz, 'base64')), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
    let o = 0; const pad = () => { o = (o + 3) & ~3; };
    for (const m of meta) {
      const n = m.nv * 3, male = new Uint16Array(buf, o, n); o += n * 2; const fem = new Uint16Array(buf, o, n); o += n * 2; pad(); o += m.nv; pad(); o += m.nv; pad();
      const I = m.i32 ? new Uint32Array(buf, o, m.nf * 3) : new Uint16Array(buf, o, m.nf * 3); o += m.nf * (m.i32 ? 12 : 6); pad();
      const q = female ? fem : male, b = female ? m.bf : m.b, P = new Float64Array(n); for (let i = 0; i < n; i++) { const k = i % 3; P[i] = b[k] + q[i] / 65535 * (b[k + 3] - b[k]); }
      all.push(new Mesh(m, P, I));
    }
  }
  const { pos, idx } = coverOf(all), cover = new Mesh({ n: 'cover', l: 'cover', s: 'R' }, pos, idx), bones = all.filter((m) => m.kind === 'bone'), muscles = all.filter((m) => m.kind === 'muscle'), key = new Map(all.map((m) => [m.n + '|' + m.side, m]));
  /** One part by its full name: the right one, or the one in the midline. */
  const get = (n) => { const m = key.get(n + '|R') ?? key.get(n + '|C'); if (!m) throw new Error('no part ' + n); return m; };
  /** All right-hand or midline meshes of a muscle. */
  const heads = (base) => { const m = muscles.filter((x) => x.base === base && x.side !== 'L'); if (!m.length) throw new Error('no muscle ' + base); return m; };
  return { all, cover, bones, muscles, get, heads };
}

/** The separate slips of a muscle that is one part in the model (one per rib space, per vertebra ...), right-hand and midline, from the top down.
 *  Chips are left out: pieces under 20 triangles, or under a twentieth of the largest piece. */
export function pieces(m) {
  if (m._pieces) return m._pieces;
  const up = Array.from({ length: m.nv }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, same = new Map(), I = m.I, sets = new Map();
  for (let i = 0; i < m.nv; i++) { const k = m.v(i).map((x) => Math.round(x * 2e4)).join(); if (same.has(k)) up[top(i)] = top(same.get(k)); else same.set(k, i); }
  for (let t = 0; t < I.length; t += 3) { up[top(I[t])] = top(I[t + 1]); up[top(I[t + 2])] = top(I[t + 1]); }
  for (let t = 0; t < I.length; t += 3) { const k = top(I[t]); (sets.get(k) ?? sets.set(k, []).get(k)).push(I[t], I[t + 1], I[t + 2]); }
  const most = Math.max(...[...sets.values()].map((l) => l.length)), out = [];
  for (const l of sets.values()) { if (l.length < Math.max(60, most / 20)) continue; const at = new Map(), P = [], J = l.map((i) => { if (!at.has(i)) { at.set(i, at.size); P.push(...m.v(i)); } return at.get(i); }), p = new Mesh({ n: m.n, l: 'muscle', s: m.side }, P, J); if (p.lo[0] + p.hi[0] < 0.001) out.push(p); }
  return (m._pieces = out.sort((a, b) => b.hi[1] - a.hi[1]));
}

/** Points along a centripetal Catmull-Rom curve through `pts` (the curve of three.js), about `step` apart. */
export function curve(pts, step) {
  const out = [pts[0]]; const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p1 = pts[i], p2 = pts[i + 1], p0 = i ? pts[i - 1] : sub([2 * p1[0], 2 * p1[1], 2 * p1[2]], p2), p3 = i + 2 < n ? pts[i + 2] : sub([2 * p2[0], 2 * p2[1], 2 * p2[2]], p1);
    let d0 = Math.sqrt(dist(p0, p1)), d1 = Math.sqrt(dist(p1, p2)), d2 = Math.sqrt(dist(p2, p3)); if (d1 < 1e-4) d1 = 1; if (d0 < 1e-4) d0 = d1; if (d2 < 1e-4) d2 = d1;
    const m = Math.max(1, Math.ceil(dist(p1, p2) / step));
    const co = [0, 1, 2].map((k) => { const a = p1[k], b = p2[k], t1 = ((a - p0[k]) / d0 - (b - p0[k]) / (d0 + d1) + (b - a) / d1) * d1, t2 = ((b - a) / d1 - (p3[k] - a) / (d1 + d2) + (p3[k] - b) / d2) * d1; return [a, t1, -3 * a + 3 * b - 2 * t1 - t2, 2 * a - 2 * b + t1 + t2]; });
    for (let j = 1; j <= m; j++) { const t = j / m; out.push(co.map(([a, b, c, d]) => a + t * (b + t * (c + t * d)))); }
  }
  return out;
}
export const length = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; };

/** Moves points of the male figure to another figure with the same vertices, along with the bones and muscles around them. */
export function warp(from, to, k = 12) {
  const cell = 0.02, grid = new Map(), key = (p) => p.map((v) => Math.floor(v / cell)).join();
  from.all.forEach((m, i) => { for (let v = 0; v < m.nv; v++) { const p = m.v(v), g = key(p); (grid.get(g) ?? grid.set(g, []).get(g)).push([p, sub(to.all[i].v(v), p)]); } });
  return (p) => {
    let near = []; for (let r = 1; near.length < k && r < 6; r++) { near = []; for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) near.push(...(grid.get(key([p[0] + x * cell, p[1] + y * cell, p[2] + z * cell])) ?? [])); }
    const best = near.map(([q, d]) => [dist(p, q), d]).sort((a, b) => a[0] - b[0]).slice(0, k); let w = 0, s = [0, 0, 0]; for (const [d, move] of best) { const f = 1 / (d * d + 1e-6); w += f; s = add(s, move, f); } return add(p, s, 1 / w);
  };
}
