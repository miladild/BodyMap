/* Geometry helpers for the nerve courses (pipeline/nerves_upper.mjs and tools/verify/nerve-course-upper.check.mjs).
   Reads the mesh packs in dist/ (male figure) and answers: is a point inside a part, how far is its surface, and
   what does a horizontal section of a part look like. Plain node, no dependencies. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { coverOf } from './nerve-cover.mjs';

/* ---- vectors ---- */
export const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a) => Math.sqrt(dot(a, a));
export const dist = (a, b) => len(sub(a, b));
export const unit = (a) => mul(a, 1 / (len(a) || 1));
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mean = (ps) => mul(ps.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / ps.length);

/* ---- parts ---- */
const LEAF = 8;
export class Part {
  constructor(meta, pos, idx, posF) {
    Object.assign(this, { name: meta.n, base: meta.n.replace(/ \([^)]*\)$/, ''), side: meta.s, bone: meta.d === 'bone' || meta.k === 'bone', key: meta.k, pos, posF, idx });
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < pos.length; i++) { const a = i % 3; if (pos[i] < lo[a]) lo[a] = pos[i]; if (pos[i] > hi[a]) hi[a] = pos[i]; }
    this.lo = lo; this.hi = hi;
  }
  v(i) { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }
  get nv() { return this.pos.length / 3; }
  /** All vertices that pass a test. */
  verts(test = () => true) { const out = []; for (let i = 0; i < this.nv; i++) { const p = this.v(i); if (test(p)) out.push(p); } return out; }
  get centre() { return this._c ??= mean(this.verts()); }
  boxDistance(p) { let s = 0; for (let a = 0; a < 3; a++) { const d = Math.max(this.lo[a] - p[a], 0, p[a] - this.hi[a]); s += d * d; } return Math.sqrt(s); }

  /** Generalised winding number: about 1 inside, 0 outside, also when the mesh has small holes. */
  winding(p) {
    if (this.boxDistance(p) > 0) return 0;
    const P = this.pos, I = this.idx, [x, y, z] = p; let s = 0;
    for (let i = 0; i < I.length; i += 3) {
      const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
      const ax = P[a] - x, ay = P[a + 1] - y, az = P[a + 2] - z, bx = P[b] - x, by = P[b + 1] - y, bz = P[b + 2] - z, cx = P[c] - x, cy = P[c + 1] - y, cz = P[c + 2] - z;
      const la = Math.sqrt(ax * ax + ay * ay + az * az), lb = Math.sqrt(bx * bx + by * by + bz * bz), lc = Math.sqrt(cx * cx + cy * cy + cz * cz);
      const det = ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
      s += Math.atan2(det, la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb);
    }
    return s / (2 * Math.PI);
  }
  inside(p) { return Math.abs(this.winding(p)) > 0.5; }

  /** Nearest point of the surface: { d, q }. `limit`: give up beyond this distance (d = Infinity). */
  nearest(p, limit = Infinity) {
    const t = this.tree ??= buildTree(this), best = { d2: limit * limit, q: null, t: -1 }; walkTree(this, t, p, best);
    return { d: best.q ? Math.sqrt(best.d2) : Infinity, q: best.q, t: best.t };
  }
  /** Signed distance to the surface, negative inside; at most `limit`. */
  signed(p, limit = 1) {
    if (this.boxDistance(p) > limit) return limit;
    const { d } = this.nearest(p, limit), out = Math.min(d, limit); return this.inside(p) ? -out : out;
  }
  /** Outward normal of triangle t. */
  normal(t) {
    const a = this.v(this.idx[t * 3]), u = sub(this.v(this.idx[t * 3 + 1]), a), v = sub(this.v(this.idx[t * 3 + 2]), a);
    return unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
  }
  /** Like signed(), but the side comes from the nearest triangle: much faster, wrong now and then next to a sharp edge.
      Returns { d, out } with the direction that leads out of the part (or away from it). */
  quick(p, limit) {
    if (this.boxDistance(p) > limit) return { d: limit, out: null };
    const { d, q, t } = this.nearest(p, limit); if (!q) return { d: limit, out: null };
    const n = this.normal(t), e = sub(p, q), inside = dot(e, n) < 0; return { d: inside ? -d : d, out: d < 1e-7 ? n : mul(e, (inside ? -1 : 1) / d) };
  }
  /** The outline at height y: a list of segments [[x, z], [x, z]]. */
  segments(y) {
    const P = this.pos, I = this.idx, out = []; if (y < this.lo[1] || y > this.hi[1]) return out;
    for (let i = 0; i < I.length; i += 3) {
      const hit = [];
      for (let k = 0; k < 3; k++) {
        const a = I[i + k] * 3, b = I[i + (k + 1) % 3] * 3, ya = P[a + 1] - y, yb = P[b + 1] - y; if ((ya < 0) === (yb < 0)) continue;
        const t = ya / (ya - yb); hit.push([P[a] + (P[b] - P[a]) * t, P[a + 2] + (P[b + 2] - P[a + 2]) * t]);
      }
      if (hit.length === 2) out.push(hit);
    }
    return out;
  }
  /** The separate pieces of a part, such as the slips of the interossei: { n, lo, hi, tris }, highest first. Specks of fewer than `least` triangles are left out. */
  slips(least = 8) {
    const seen = new Map(), up = Array.from({ length: this.nv }, (_, i) => { const k = this.v(i).map((v) => Math.round(v * 1e5)).join(); if (!seen.has(k)) seen.set(k, i); return seen.get(k); }); // corners at the same place are one
    const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, I = this.idx, out = new Map();
    for (let i = 0; i < I.length; i += 3) for (const k of [1, 2]) up[top(I[i + k])] = top(I[i]);
    for (let t = 0; t < I.length / 3; t++) {
      const r = top(I[t * 3]), s = out.get(r) ?? { n: 0, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], tris: new Set() }; out.set(r, s); s.n++; s.tris.add(t);
      for (let k = 0; k < 3; k++) this.v(I[t * 3 + k]).forEach((v, a) => { s.lo[a] = Math.min(s.lo[a], v); s.hi[a] = Math.max(s.hi[a], v); });
    }
    return [...out.values()].filter((s) => s.n >= least).sort((a, b) => b.hi[1] - a.hi[1]);
  }
  /** Section at height y: bounds and middle of the outline ({ x0, x1, z0, z1, c: [x, y, z] }), or null. */
  section(y) {
    const s = this.segments(y); if (!s.length) return null;
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, L = 0, cx = 0, cz = 0;
    for (const [a, b] of s) { const l = Math.hypot(a[0] - b[0], a[1] - b[1]) + 1e-9; L += l; cx += (a[0] + b[0]) / 2 * l; cz += (a[1] + b[1]) / 2 * l;
      for (const q of [a, b]) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } }
    return { x0, x1, z0, z1, c: [cx / L, y, cz / L] };
  }
}

function buildTree(part) {
  const { pos: P, idx: I } = part, n = I.length / 3, order = Array.from({ length: n }, (_, i) => i), mid = new Float64Array(n * 3);
  for (let t = 0; t < n; t++) for (let a = 0; a < 3; a++) mid[t * 3 + a] = (P[I[t * 3] * 3 + a] + P[I[t * 3 + 1] * 3 + a] + P[I[t * 3 + 2] * 3 + a]) / 3;
  const make = (tris) => {
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const t of tris) for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = P[I[t * 3 + k] * 3 + a]; if (v < box[a]) box[a] = v; if (v > box[a + 3]) box[a + 3] = v; }
    if (tris.length <= LEAF) return { box, tris };
    let a = 0; for (let k = 1; k < 3; k++) if (box[k + 3] - box[k] > box[a + 3] - box[a]) a = k;
    tris.sort((p, q) => mid[p * 3 + a] - mid[q * 3 + a]); const h = tris.length >> 1;
    return { box, l: make(tris.slice(0, h)), r: make(tris.slice(h)) };
  };
  return make(order);
}
const boxD2 = (b, p) => { let s = 0; for (let a = 0; a < 3; a++) { const d = Math.max(b[a] - p[a], 0, p[a] - b[a + 3]); s += d * d; } return s; };
function walkTree(part, node, p, best) {
  if (node.tris) {
    for (const t of node.tris) { const q = onTriangle(p, part.v(part.idx[t * 3]), part.v(part.idx[t * 3 + 1]), part.v(part.idx[t * 3 + 2])), e = sub(p, q), d2 = dot(e, e); if (d2 < best.d2) { best.d2 = d2; best.q = q; best.t = t; } }
    return;
  }
  const l = boxD2(node.l.box, p), r = boxD2(node.r.box, p), [a, da, b, db] = l < r ? [node.l, l, node.r, r] : [node.r, r, node.l, l];
  if (da < best.d2) walkTree(part, a, p, best); if (db < best.d2) walkTree(part, b, p, best);
}
// Nearest point of a triangle (Ericson, Real-Time Collision Detection)
function onTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap); if (d1 <= 0 && d2 <= 0) return a;
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp); if (d3 >= 0 && d4 <= d3) return b;
  const vc = d1 * d4 - d3 * d2; if (vc <= 0 && d1 >= 0 && d3 <= 0) return add(a, ab, d1 / (d1 - d3 || 1));
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp); if (d6 >= 0 && d5 <= d6) return c;
  const vb = d5 * d2 - d1 * d6; if (vb <= 0 && d2 >= 0 && d6 <= 0) return add(a, ac, d2 / (d2 - d6 || 1));
  const va = d3 * d6 - d5 * d4; if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return add(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6 || 1));
  const m = 1 / (va + vb + vc || 1); return add(add(a, ab, vb * m), ac, vc * m);
}

/* ---- the model ---- */
function readPack(root, name) {
  const { meta, gz } = JSON.parse(readFileSync(join(root, 'dist', name + '.json'), 'utf8')), raw = gunzipSync(Buffer.from(gz, 'base64'));
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length); let o = 0; const pad = () => { o = (o + 3) & ~3; };
  const real = (q, b) => { const r = new Float64Array(q.length); for (let i = 0; i < r.length; i++) { const a = i % 3; r[i] = b[a] + q[i] / 65535 * (b[a + 3] - b[a]); } return r; };
  return meta.map((m) => { // same layout as mergePack in src/mesh/merge.ts
    const pos = real(new Uint16Array(buf, o, m.nv * 3), m.b); o += m.nv * 6; const posF = real(new Uint16Array(buf, o, m.nv * 3), m.bf); o += m.nv * 6; pad();
    o += m.nv; pad(); o += m.nv; pad(); const n = m.nf * 3, idx = m.i32 ? new Uint32Array(buf, o, n) : new Uint16Array(buf, o, n); o += n * (m.i32 ? 4 : 2); pad();
    return new Part(m, pos, idx, posF);
  });
}

export class Model {
  constructor(root) {
    const right = (p) => p.side !== 'L', bones = readPack(root, 'bones'), muscles = readPack(root, 'muscles'), { pos, idx } = coverOf([...bones, ...muscles].map((p) => ({ P: p.pos, I: p.idx })));
    this.bones = bones.filter(right); this.muscles = muscles.filter(right); this.cover = new Part({ n: 'cover', s: 'R', d: 'cover', k: 'cover' }, pos, idx); // nerve-cover.mjs: the model has no skin
    this.bones.forEach((p) => { p.bone = true; }); this.muscles.forEach((p) => { p.bone = false; });
    this.left = new Map(muscles.filter((p) => p.side === 'L').map((p) => [p.name, p])); // to see whether a mirrored branch still ends in its muscle
    this.byName = new Map([...this.bones, ...this.muscles].map((p) => [p.name, p]));
  }
  part(name) { const p = this.byName.get(name); if (!p) throw new Error(`the model has no part "${name}"`); return p; }
  /** All parts (heads, bellies) of a muscle. */
  muscle(base) { const p = this.muscles.filter((m) => m.base === base); if (!p.length) throw new Error(`the model has no muscle "${base}"`); return p; }
  /** The bones near a point with their signed distance, nearest first. */
  bonesNear(p, r) { const out = []; for (const b of this.bones) if (b.boxDistance(p) < r) { const d = b.signed(p, r); if (d < r) out.push({ part: b, d }); } return out.sort((a, b) => a.d - b.d); }
  musclesNear(p, r) { const out = []; for (const b of this.muscles) if (b.boxDistance(p) < r) { const d = b.signed(p, r); if (d < r) out.push({ part: b, d }); } return out.sort((a, b) => a.d - b.d); }
  /** How deep a point lies below the cover; negative outside the body. */
  depth(p) { return -this.cover.signed(p, 1); }
}

/* ---- curves ---- */
export const pathLength = (ps) => ps.slice(1).reduce((s, p, i) => s + dist(p, ps[i]), 0);
/** Centripetal Catmull-Rom through all points, sampled about every `step` metres. `at` of the result: where the given points are in it. */
export function spline(ps, step) {
  if (ps.length < 3) { const n = Math.max(1, Math.round(dist(ps[0], ps.at(-1)) / step)); return Object.assign(Array.from({ length: n + 1 }, (_, i) => lerp(ps[0], ps.at(-1), i / n)), { at: [0, n] }); }
  const P = [add(ps[0], sub(ps[0], ps[1])), ...ps, add(ps.at(-1), sub(ps.at(-1), ps.at(-2)))], out = Object.assign([ps[0]], { at: [0] });
  for (let i = 1; i < P.length - 2; i++) {
    const [a, b, c, d] = P.slice(i - 1, i + 3), t0 = 0, t1 = t0 + Math.sqrt(dist(a, b)) + 1e-9, t2 = t1 + Math.sqrt(dist(b, c)) + 1e-9, t3 = t2 + Math.sqrt(dist(c, d)) + 1e-9;
    const n = Math.max(1, Math.round(dist(b, c) / step)), mix = (p, q, u, v, t) => lerp(p, q, (t - u) / (v - u));
    for (let k = 1; k <= n; k++) { const t = t1 + (t2 - t1) * k / n, A1 = mix(a, b, t0, t1, t), A2 = mix(b, c, t1, t2, t), A3 = mix(c, d, t2, t3, t); out.push(mix(mix(A1, A2, t0, t2, t), mix(A2, A3, t1, t3, t), t1, t2, t)); }
    out.at.push(out.length - 1);
  }
  return out;
}
/** The curve again with points at equal distances of about `step`. */
export function resample(ps, step, least = 3) {
  const L = pathLength(ps), n = Math.max(least - 1, Math.round(L / step)), out = [ps[0]]; let i = 1, gone = 0;
  for (let k = 1; k < n; k++) { const want = L * k / n; while (gone + dist(ps[i - 1], ps[i]) < want) { gone += dist(ps[i - 1], ps[i]); i++; } out.push(lerp(ps[i - 1], ps[i], (want - gone) / (dist(ps[i - 1], ps[i]) || 1))); }
  out.push(ps.at(-1)); return out;
}
/** Nearest point of a polyline: { d, i, q }. */
export function nearestOnPath(ps, p) {
  let best = { d: Infinity, i: 0, q: ps[0] };
  for (let i = 1; i < ps.length; i++) { const a = ps[i - 1], u = sub(ps[i], a), t = Math.max(0, Math.min(1, dot(sub(p, a), u) / (dot(u, u) || 1))), q = add(a, u, t), d = dist(p, q); if (d < best.d) best = { d, i: i - 1 + t, q }; }
  return best;
}
