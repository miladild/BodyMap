// The course of the fibres over the surface of a muscle, worked out from the model and from where the muscle is attached (attachments.json).
//
// 1. The vertices next to the bones of the origin get 0, those next to the bones of the insertion 1, and a harmonic field fills the rest
//    (Laplace's equation, the usual way to estimate fibres from a shape). Its gradient runs from one attachment to the other: along a
//    spindle, spreading in a fan.
// 2. Every vertex is followed along that field to the thickest level of the belly. The place where it arrives, `q`, is the same all along a
//    fibre, so a pattern drawn over q follows the fibres and draws together where they do.
// 3. Where the muscle is drawn out to a cord much narrower than its belly, the fibres have become a tendon.
//
// This gives the general course. It is an estimate from surfaces, not a measurement: no pennation inside the muscle, no single fascicles.
import type { PartMeta, Vec3 } from '../../types';
import type { Cloud } from './cloud';
import { smooth, type Topology } from './topology';

export interface Fibres { q: Float32Array; s: Float32Array; tendon: Float32Array } // q: 3 per vertex, metres; s: metres along the fibre; tendon: 0 muscle .. 1 tendon
export interface Ends { bones: Cloud; start: Uint8Array | null; end: Uint8Array | null } // which bones hold each end; null: none known

const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------------- muscles whose fibres no field between two bones can give: sheets around the trunk, the scalp and rings ---------------- */
// Slope of the fibres on the unrolled trunk, degrees; positive: down towards the front ("hands in the pockets")
const WALL: Record<string, number> = { 'External oblique': 48, 'Internal oblique': -38, 'Transversus abdominis': 0, 'External intercostal': 52, 'Internal intercostal': -52, 'Innermost intercostal': -52, 'Thoracolumbar fascia': -24, 'Serratus anterior': 22 };
const RING = /^Orbicularis/, UPRIGHT = /^(Frontalis|Occipitalis|Frontal belly|Occipital belly)/; // up and down over the skull, between skin and scalp
function wall(p: Float32Array, deg: number): Fibres {
  const n = p.length / 3, q = new Float32Array(n * 3), s = new Float32Array(n), sin = Math.sin(deg * Math.PI / 180), cos = Math.cos(deg * Math.PI / 180);
  for (let v = 0; v < n; v++) {
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2] - 0.03, r = Math.sqrt(x * x + z * z), round = 0.13 * Math.atan2(Math.abs(x), z);
    q[v * 3] = y * cos - round * sin; q[v * 3 + 1] = r * 0.06; q[v * 3 + 2] = x < 0 ? 0.5 : 0; s[v] = y * sin + round * cos;
  }
  return { q, s, tendon: new Float32Array(n) };
}
function upright(p: Float32Array): Fibres {
  const n = p.length / 3, q = new Float32Array(n * 3), s = new Float32Array(n);
  for (let v = 0; v < n; v++) { const x = p[v * 3], z = p[v * 3 + 2] - 0.09; q[v * 3] = 0.08 * Math.atan2(x, Math.abs(z)); q[v * 3 + 1] = Math.sqrt(x * x + z * z) * 0.06; s[v] = p[v * 3 + 1]; }
  return { q, s, tendon: new Float32Array(n) };
}
function ring(p: Float32Array, { b }: PartMeta): Fibres {
  const n = p.length / 3, q = new Float32Array(n * 3), s = new Float32Array(n), cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, w = (b[3] - b[0]) / 2, h = (b[4] - b[1]) / 2, m = Math.min(w, h);
  for (let v = 0; v < n; v++) { const x = (p[v * 3] - cx) / w, y = (p[v * 3 + 1] - cy) / h; q[v * 3] = Math.sqrt(x * x + y * y) * m; q[v * 3 + 1] = p[v * 3 + 2]; s[v] = Math.atan2(y, x) * m; }
  return { q, s, tendon: new Float32Array(n) };
}

/* ---------------- attachments ---------------- */
const REACH = 0.016, TOUCH = 0.004; // a bone holds the muscle when it is this near; its patch are the vertices hardly farther than the nearest one
function patch(p: Float32Array, bones: Cloud, wanted: Uint8Array | null): Uint8Array | null {
  if (!wanted) return null;
  const n = p.length / 3, d = new Float32Array(n), who = new Int16Array(n), least = new Float32Array(wanted.length).fill(REACH), out = new Uint8Array(n); let any = false;
  for (let v = 0; v < n; v++) { d[v] = bones.near(p[v * 3], p[v * 3 + 1], p[v * 3 + 2], REACH, wanted); who[v] = bones.who; if (who[v] >= 0 && d[v] < least[who[v]]) least[who[v]] = d[v]; }
  for (let v = 0; v < n; v++) if (who[v] >= 0 && d[v] <= least[who[v]] + TOUCH) { out[v] = 1; any = true; }
  return any ? out : null;
}
/** The outermost 3 % along the long axis; high: at the far end. */
function tip(p: Float32Array, ax: Vec3, high: boolean): Uint8Array {
  const n = p.length / 3, along = new Float32Array(n), out = new Uint8Array(n); let lo = Infinity, hi = -Infinity;
  for (let v = 0; v < n; v++) { const a = along[v] = p[v * 3] * ax[0] + p[v * 3 + 1] * ax[1] + p[v * 3 + 2] * ax[2]; if (a < lo) lo = a; if (a > hi) hi = a; }
  const cut = (hi - lo) * 0.03; for (let v = 0; v < n; v++) if (high ? along[v] >= hi - cut : along[v] <= lo + cut) out[v] = 1;
  return out;
}
const count = (a: Uint8Array) => { let n = 0; for (const x of a) n += x; return n; };
function middle(p: Float32Array, a: Uint8Array): Vec3 { let x = 0, y = 0, z = 0, n = 0; for (let v = 0; v < a.length; v++) if (a[v]) { x += p[v * 3]; y += p[v * 3 + 1]; z += p[v * 3 + 2]; n++; } return [x / n, y / n, z / n]; }
/** A muscle that lies along the bone it starts from touches it nearly everywhere: keep what is far from the other end. */
function trim(p: Float32Array, a: Uint8Array, from: Vec3, share: number) {
  let far = 0; const d = new Float32Array(a.length);
  for (let v = 0; v < a.length; v++) if (a[v]) { d[v] = Math.hypot(p[v * 3] - from[0], p[v * 3 + 1] - from[1], p[v * 3 + 2] - from[2]); if (d[v] > far) far = d[v]; }
  for (let v = 0; v < a.length; v++) if (a[v] && d[v] < far * share) a[v] = 0;
}

/** Distance over the edges to the nearest marked vertex. */
function distances(t: Topology, p: Float32Array, from: Uint8Array): Float32Array {
  const { nv, start, next } = t, d = new Float32Array(nv).fill(1e3), ring = new Uint32Array(nv + 1), queued = new Uint8Array(nv); let head = 0, tail = 0; // queue instead of a heap: quicker for parts this small
  for (let v = 0; v < nv; v++) if (from[v]) { d[v] = 0; ring[tail++] = v; queued[v] = 1; }
  while (head !== tail) {
    const v = ring[head]; head = head === nv ? 0 : head + 1; queued[v] = 0; const dv = d[v], x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    for (let i = start[v]; i < start[v + 1]; i++) {
      const w = next[i], dx = p[w * 3] - x, dy = p[w * 3 + 1] - y, dz = p[w * 3 + 2] - z, e = dv + Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (e < d[w] - 1e-6) { d[w] = e; if (!queued[w]) { queued[w] = 1; ring[tail] = w; tail = tail === nv ? 0 : tail + 1; } }
    }
  }
  return d;
}

/** Laplace's equation on the surface by conjugate gradients, from the guess in u; marked vertices keep their value. */
function harmonic(t: Topology, p: Float32Array, u: Float32Array, fixed: Uint8Array, rounds: number) {
  const { nv, tri, edgeOf, ne, ea, eb } = t, w = new Float32Array(ne), diag = new Float32Array(nv);
  for (let i = 0; i < tri.length; i++) { // cotangent of the corner opposite each edge
    const j = i % 3 === 2 ? i - 2 : i + 1, k = i % 3 === 0 ? i + 2 : i - 1, a = tri[i] * 3, b = tri[j] * 3, c = tri[k] * 3;
    const ux = p[a] - p[c], uy = p[a + 1] - p[c + 1], uz = p[a + 2] - p[c + 2], vx = p[b] - p[c], vy = p[b + 1] - p[c + 1], vz = p[b + 2] - p[c + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; w[edgeOf[i]] += Math.max(-1, Math.min(4, (ux * vx + uy * vy + uz * vz) / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-12)));
  }
  for (let e = 0; e < ne; e++) { if (w[e] < 0.05) w[e] = 0.05; diag[ea[e]] += w[e]; diag[eb[e]] += w[e]; }
  const r = new Float32Array(nv), d = new Float32Array(nv), y = new Float32Array(nv);
  const apply = (x: Float32Array) => { y.fill(0); for (let e = 0; e < ne; e++) { const a = ea[e], b = eb[e], f = w[e] * (x[a] - x[b]); y[a] += f; y[b] -= f; } };
  apply(u); let rz = 0; for (let v = 0; v < nv; v++) if (!fixed[v]) { r[v] = -y[v]; d[v] = r[v] / diag[v]; rz += r[v] * d[v]; }
  const goal = rz * 1e-5;
  for (let k = 0; k < rounds && rz > goal && rz > 0; k++) {
    apply(d); let dy = 0; for (let v = 0; v < nv; v++) if (!fixed[v]) dy += d[v] * y[v]; if (!(dy > 0)) break;
    const a = rz / dy; let z2 = 0; for (let v = 0; v < nv; v++) if (!fixed[v]) { u[v] += a * d[v]; r[v] -= a * y[v]; z2 += r[v] * r[v] / diag[v]; }
    const b = z2 / rz; rz = z2; for (let v = 0; v < nv; v++) if (!fixed[v]) d[v] = r[v] / diag[v] + b * d[v];
  }
}

const LEVELS = 26;
export function fibres(t: Topology, p: Float32Array, part: PartMeta, name: string, ends: Ends): Fibres {
  const { nv, tri } = t, nt = tri.length / 3;
  if (name in WALL) return wall(p, WALL[name]);
  if (RING.test(name)) return ring(p, part);
  if (UPRIGHT.test(name)) return upright(p);

  // ---- the two ends ----
  let a = patch(p, ends.bones, ends.start), b = patch(p, ends.bones, ends.end);
  if (!a && !b) { a = tip(p, part.ax, true); b = tip(p, part.ax, false); }
  else if (!a || !b) { // one end is soft tissue: the far side of the muscle
    const known = (a ?? b)!, d = distances(t, p, known), other = new Uint8Array(nv); let far = 0; for (let v = 0; v < nv; v++) if (d[v] < 1e3 && d[v] > far) far = d[v];
    for (let v = 0; v < nv; v++) if (d[v] < 1e3 && d[v] > far * 0.94) other[v] = 1;
    a ??= other; b ??= other;
  } else {
    const long = Math.max(part.b[3] - part.b[0], part.b[4] - part.b[1], part.b[5] - part.b[2]), ma = middle(p, a), mb = middle(p, b), apart = Math.hypot(ma[0] - mb[0], ma[1] - mb[1], ma[2] - mb[2]);
    if (apart > long * 0.3) { trim(p, a, mb, 0.5); trim(p, b, ma, 0.5); }
    for (let v = 0; v < nv; v++) if (a[v] && b[v]) a[v] = b[v] = 0;
    if (count(a) < 2 || count(b) < 2) { a = tip(p, part.ax, true); b = tip(p, part.ax, false); }
  }
  const da = distances(t, p, a!), db = distances(t, p, b), u = new Float32Array(nv), fixed = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) { fixed[v] = a![v] | b![v]; const s = da[v] + db[v]; u[v] = b![v] ? 1 : a![v] ? 0 : s < 1e3 ? da[v] / s : 0.5; }
  harmonic(t, p, u, fixed, 80);

  // ---- gradient per triangle, girth per level (area x slope / height of the level = length of the level line) ----
  const g = new Float32Array(nt * 3), slope = new Float32Array(nt), area = new Float32Array(nt), bin = new Int8Array(nt);
  for (let i = 0, o = 0; i < nt; i++, o += 3) {
    const A = tri[o] * 3, B = tri[o + 1] * 3, C = tri[o + 2] * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const du = u[tri[o + 1]] - u[tri[o]], dv = u[tri[o + 2]] - u[tri[o]], uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, det = uu * vv - uv * uv;
    area[i] = Math.sqrt(Math.max(0, det)) / 2; bin[i] = Math.min(LEVELS - 1, (u[tri[o]] + u[tri[o + 1]] + u[tri[o + 2]]) / 3 * LEVELS);
    if (det <= 1e-20) continue;
    const s = (du * vv - dv * uv) / det, w = (dv * uu - du * uv) / det, gx = ux * s + vx * w, gy = uy * s + vy * w, gz = uz * s + vz * w; g[o] = gx; g[o + 1] = gy; g[o + 2] = gz; slope[i] = Math.sqrt(gx * gx + gy * gy + gz * gz);
  }
  const total = new Float32Array(LEVELS); for (let i = 0; i < nt; i++) total[bin[i]] += area[i] * slope[i] * LEVELS;
  let belly = LEVELS >> 1; for (let l = 3; l < LEVELS - 3; l++) if (total[l] > total[belly] * 1.02) belly = l;
  const level = (belly + 0.5) / LEVELS;

  // ---- follow every vertex along the field to the belly ----
  const q = new Float32Array(nv * 3), s = new Float32Array(nv), done = new Uint8Array(nv), gv = new Float32Array(nv * 3), weight = new Float32Array(nv), faces = new Uint32Array(nv + 1);
  for (let i = 0; i < tri.length; i++) { faces[tri[i] + 1]++; const o = (i / 3 | 0) * 3, w = area[i / 3 | 0], v = tri[i] * 3; weight[tri[i]] += w; gv[v] += g[o] * w; gv[v + 1] += g[o + 1] * w; gv[v + 2] += g[o + 2] * w; }
  for (let v = 0; v < nv; v++) faces[v + 1] += faces[v];
  const at = faces.slice(0, nv), face = new Uint32Array(tri.length); for (let i = 0; i < tri.length; i++) face[at[tri[i]]++] = i / 3 | 0;
  const centre: Vec3 = [0, 0, 0]; let seeds = 0;
  for (let i = 0; i < nt; i++) {
    const A = tri[i * 3], B = tri[i * 3 + 1], C = tri[i * 3 + 2], lo = Math.min(u[A], u[B], u[C]), hi = Math.max(u[A], u[B], u[C]); if (lo > level || hi < level) continue;
    for (const v of [A, B, C]) if (!done[v]) {
      const gx = gv[v * 3] / weight[v], gy = gv[v * 3 + 1] / weight[v], gz = gv[v * 3 + 2] / weight[v], gg = gx * gx + gy * gy + gz * gz, k = gg > 0 ? (level - u[v]) / gg : 0, l = Math.min(1, 0.02 / (Math.abs(k) * Math.sqrt(gg) + 1e-9));
      q[v * 3] = p[v * 3] + gx * k * l; q[v * 3 + 1] = p[v * 3 + 1] + gy * k * l; q[v * 3 + 2] = p[v * 3 + 2] + gz * k * l; s[v] = -k * l * Math.sqrt(gg);
      done[v] = 1; seeds++; for (let c = 0; c < 3; c++) centre[c] += q[v * 3 + c];
    }
  }
  for (let c = 0; c < 3; c++) centre[c] /= seeds || 1;
  const order = Uint32Array.from({ length: nv }, (_, v) => v).sort((x, y) => Math.abs(u[x] - level) - Math.abs(u[y] - level));
  for (const v of order) {
    if (done[v]) continue;
    const back = u[v] > level ? -1 : 1, V = v * 3; let e = -1, f = -1, k = 0, best = 0, len = 0; // the triangle through which the fibre comes from the belly, and where it crosses the far edge
    for (let i = faces[v]; i < faces[v + 1]; i++) {
      const o = face[i] * 3, c = tri[o] === v ? 0 : tri[o + 1] === v ? 1 : 2, m = tri[o + (c + 1) % 3], n = tri[o + (c + 2) % 3]; if (!done[m] && !done[n]) continue;
      const M = m * 3, N = n * 3, dx = g[o] * back, dy = g[o + 1] * back, dz = g[o + 2] * back;
      const mx = p[M] - p[V], my = p[M + 1] - p[V + 1], mz = p[M + 2] - p[V + 2], nx = p[N] - p[V], ny = p[N + 1] - p[V + 1], nz = p[N + 2] - p[V + 2];
      // direction = x * m + y * n in the plane of the triangle
      const mm = mx * mx + my * my + mz * mz, mn = mx * nx + my * ny + mz * nz, nn = nx * nx + ny * ny + nz * nz, dm = dx * mx + dy * my + dz * mz, dn = dx * nx + dy * ny + dz * nz, det = mm * nn - mn * mn; if (det <= 0) continue;
      let x = (dm * nn - dn * mn) / det, y = (dn * mm - dm * mn) / det; const inside = x >= 0 && y >= 0; if (x < 0) x = 0; if (y < 0) y = 0; if (x + y <= 0) continue;
      let h = y / (x + y); if (!done[m]) h = 1; else if (!done[n]) h = 0;
      const wx = mx + (nx - mx) * h, wy = my + (ny - my) * h, wz = mz + (nz - mz) * h, l = Math.sqrt(wx * wx + wy * wy + wz * wz), good = (inside ? 2 : 1) * (dx * wx + dy * wy + dz * wz) / (l * slope[face[i]] + 1e-9);
      if (good > best) { best = good; e = m; f = n; k = h; len = l; }
    }
    if (e < 0) { for (let i = t.start[v]; i < t.start[v + 1]; i++) if (done[t.next[i]]) { e = f = t.next[i]; k = 0; len = Math.hypot(p[e * 3] - p[V], p[e * 3 + 1] - p[V + 1], p[e * 3 + 2] - p[V + 2]); break; } }
    if (e < 0) { q[V] = p[V]; q[V + 1] = p[V + 1]; q[V + 2] = p[V + 2]; done[v] = 1; continue; } // a loose piece of the mesh
    // between two fibres: turn about the middle of the belly rather than cut the corner, or the pattern would shrink from step to step
    const E = e * 3, F = f * 3; let rx = 0, ry = 0, rz = 0; const r1 = Math.hypot(q[E] - centre[0], q[E + 1] - centre[1], q[E + 2] - centre[2]), r2 = Math.hypot(q[F] - centre[0], q[F + 1] - centre[1], q[F + 2] - centre[2]);
    rx = q[E] + (q[F] - q[E]) * k - centre[0]; ry = q[E + 1] + (q[F + 1] - q[E + 1]) * k - centre[1]; rz = q[E + 2] + (q[F + 2] - q[E + 2]) * k - centre[2];
    const r = Math.sqrt(rx * rx + ry * ry + rz * rz), m = r > 1e-6 ? Math.min(1.5, (r1 + (r2 - r1) * k) / r) : 1;
    q[V] = centre[0] + rx * m; q[V + 1] = centre[1] + ry * m; q[V + 2] = centre[2] + rz * m; s[v] = s[e] + (s[f] - s[e]) * k - back * len; done[v] = 1;
  }

  straighten(t, p, gv, q, 14); smooth(t, q, 3, 0.5, 2); smooth(t, s, 1, 0.6, 3);
  { // beyond the last attachment, and in thin ends, many fibres arrive at the same place: straight strands from end to end instead of a smooth patch
    const A = middle(p, a!), B = middle(p, b), l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), x = l > 1e-4 ? (B[0] - A[0]) / l : part.ax[0], y = l > 1e-4 ? (B[1] - A[1]) / l : part.ax[1], z = l > 1e-4 ? (B[2] - A[2]) / l : part.ax[2];
    const mean = [0, 0, 0], flat = new Float32Array(nv), out = new Float32Array(nv * 3);
    for (let v = 0, V = 0; v < nv; v++, V += 3) { const e = p[V] * x + p[V + 1] * y + p[V + 2] * z; out[V] = p[V] - e * x; out[V + 1] = p[V + 1] - e * y; out[V + 2] = p[V + 2] - e * z; for (let c = 0; c < 3; c++) mean[c] += out[V + c] / nv; }
    for (let v = 0, V = 0; v < nv; v++, V += 3) {
      let dq = 0, dp = 1e-12; for (let i = t.start[v]; i < t.start[v + 1]; i++) { const W = t.next[i] * 3; for (let c = 0; c < 3; c++) { dq += (q[W + c] - q[V + c]) ** 2; dp += (out[W + c] - out[V + c]) ** 2; } }
      flat[v] = 1 - step(0.02, 0.12, Math.sqrt(dq / dp));
    }
    smooth(t, flat, 1, 0.6, 6); for (let i = 0; i < q.length; i++) q[i] += (out[i] - mean[i % 3]) * flat[i / 3 | 0];
  }

  // ---- tendon: a cord much narrower than the belly, and the last millimetres before the bone ----
  const tendon = new Float32Array(nv), wide = halfWidth(t, p, gv, weight), sorted = wide.slice().sort(), belt = sorted[nv * 0.8 | 0];
  const at0 = count(a!) < nv * 0.12 ? 0.8 : 0.35, at1 = count(b!) < nv * 0.12 ? 0.8 : 0.35;
  for (let v = 0; v < nv; v++) tendon[v] = Math.max(1 - step(0.44, 0.66, wide[v] / Math.min(belt, 0.0072)), at0 * (1 - step(0, 0.007, da[v])), at1 * (1 - step(0, 0.007, db[v])));
  smooth(t, tendon, 1, 0.5, 2);
  return { q, s, tendon };
}

/** The steps above each make a small error, which would break the strands up: averages q with the neighbours up and down the fibre, where it is the same. */
function straighten(t: Topology, p: Float32Array, g: Float32Array, q: Float32Array, rounds: number) {
  const { nv, start, next } = t, w = new Float32Array(next.length), dir = g.slice(), to = new Float32Array(q.length); smooth(t, dir, 3, 0.7, 2);
  for (let v = 0; v < nv; v++) {
    const V = v * 3, dd = dir[V] * dir[V] + dir[V + 1] * dir[V + 1] + dir[V + 2] * dir[V + 2] + 1e-20; let up = 0, down = 0;
    for (let i = start[v]; i < start[v + 1]; i++) {
      const W = next[i] * 3, x = p[W] - p[V], y = p[W + 1] - p[V + 1], z = p[W + 2] - p[V + 2], e = x * dir[V] + y * dir[V + 1] + z * dir[V + 2], c = e * e / (dd * (x * x + y * y + z * z) + 1e-30), k = c * c * c;
      w[i] = e < 0 ? -k : k; if (e < 0) down += k; else up += k;
    }
    const both = up > 0.02 && down > 0.02; // the same weight on both sides, so that neighbours off to one side cancel out; at the ends of a fibre q stays
    for (let i = start[v]; i < start[v + 1]; i++) w[i] = !both ? 0 : w[i] < 0 ? -w[i] / down * 0.38 : w[i] / up * 0.38;
  }
  for (let r = 0; r < rounds; r++) {
    for (let v = 0, V = 0; v < nv; v++, V += 3) {
      let own = 1, x = 0, y = 0, z = 0; for (let i = start[v]; i < start[v + 1]; i++) { const k = w[i], W = next[i] * 3; if (k > 0) { own -= k; x += q[W] * k; y += q[W + 1] * k; z += q[W + 2] * k; } }
      to[V] = q[V] * own + x; to[V + 1] = q[V + 1] * own + y; to[V + 2] = q[V + 2] * own + z;
    }
    q.set(to);
  }
}

/** How far the surface around each vertex spreads across the fibres: the radius of a cord, at most about half of NEAR on a broad muscle. */
const NEAR = 0.013, MOST = 64;
function halfWidth(t: Topology, p: Float32Array, g: Float32Array, w: Float32Array): Float32Array {
  const { nv, start, next } = t, out = new Float32Array(nv), seen = new Int32Array(nv).fill(-1), list = new Uint32Array(MOST), dir = g.slice(); smooth(t, dir, 3, 0.7, 3);
  // measured at every few vertices, none next to another one, and averaged from those in between: it hardly changes from one to the next
  for (let v = 0; v < nv; v++) {
    let near = false; for (let j = start[v]; j < start[v + 1]; j++) if (out[next[j]] > 0) { near = true; break; } if (near) continue;
    const x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2]; let n = 1, dx = 0, dy = 0, dz = 0, cx = 0, cy = 0, cz = 0, ww = 0; list[0] = v; seen[v] = v;
    for (let i = 0; i < n; i++) {
      const a = list[i], k = w[a]; dx += dir[a * 3]; dy += dir[a * 3 + 1]; dz += dir[a * 3 + 2]; cx += (p[a * 3] - x) * k; cy += (p[a * 3 + 1] - y) * k; cz += (p[a * 3 + 2] - z) * k; ww += k;
      for (let j = start[a]; j < start[a + 1] && n < MOST; j++) { const b = next[j]; if (seen[b] === v) continue; seen[b] = v; const ex = p[b * 3] - x, ey = p[b * 3 + 1] - y, ez = p[b * 3 + 2] - z; if (ex * ex + ey * ey + ez * ez < NEAR * NEAR) list[n++] = b; }
    }
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; dx /= l; dy /= l; dz /= l; cx = cx / ww + x; cy = cy / ww + y; cz = cz / ww + z; let sum = 0;
    for (let i = 0; i < n; i++) { const a = list[i], ex = p[a * 3] - cx, ey = p[a * 3 + 1] - cy, ez = p[a * 3 + 2] - cz, e = ex * dx + ey * dy + ez * dz; sum += (ex * ex + ey * ey + ez * ez - e * e) * w[a]; }
    out[v] = n > 5 ? Math.sqrt(sum / ww) + 1e-6 : NEAR / 2;
  }
  const at = out.slice(); for (let v = 0; v < nv; v++) if (!at[v]) { let s = 0, m = 0; for (let j = start[v]; j < start[v + 1]; j++) if (at[next[j]] > 0) { s += at[next[j]]; m++; } out[v] = m ? s / m : NEAR / 2; }
  return out;
}
