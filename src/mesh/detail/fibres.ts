// The direction of the fibres over the surface of a muscle, worked out from the model and from where the muscle is attached (attachments.json).
//
// 1. The vertices next to the bones of the origin get 0, those next to the bones of the insertion 1, and a harmonic field fills the rest
//    (Laplace's equation, the usual way to estimate fibres from a shape). Its gradient runs from one attachment to the other: along a
//    spindle, spreading in a fan. The shader stretches the pattern of the tissue along it (materials.ts, strands()).
// 2. Where the muscle is drawn out to a cord much narrower than its belly, the fibres have become a tendon.
//
// This gives the general course. It is an estimate from surfaces, not a measurement: no pennation inside the muscle, no single fascicles.
import type { PartMeta, Vec3 } from '../../types';
import type { Cloud } from './cloud';
import { smooth, type Topology } from './topology';

export interface Fibres { dir: Float32Array; tendon: Float32Array } // dir: 3 per vertex, along the fibre, length at most 1; tendon: 0 muscle .. 1 tendon
export interface Ends { bones: Cloud; start: Uint8Array | null; end: Uint8Array | null } // which bones hold each end; null: none known

const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------------- muscles whose fibres no field between two bones can give: sheets around the trunk, the scalp and rings ---------------- */
// Slope of the fibres on the unrolled trunk, degrees; positive: down towards the front ("hands in the pockets")
const WALL: Record<string, number> = { 'External oblique': 48, 'Internal oblique': -38, 'Transversus abdominis': 0, 'External intercostal': 52, 'Internal intercostal': -52, 'Innermost intercostal': -52, 'Thoracolumbar fascia': -24, 'Serratus anterior': 22 };
const RING = /^Orbicularis/, SCALP_SHEET = /^(Galea|Epicranial)/, UPRIGHT = /^(Frontalis|Occipitalis|Frontal belly|Occipital belly)/; // up and down over the skull, between skin and scalp
function wall(p: Float32Array, deg: number): Fibres {
  const n = p.length / 3, dir = new Float32Array(n * 3), sin = Math.sin(deg * Math.PI / 180), cos = Math.cos(deg * Math.PI / 180);
  for (let v = 0, V = 0; v < n; v++, V += 3) { const x = p[V], z = p[V + 2] - 0.09, r = Math.sqrt(x * x + z * z) + 1e-9, side = x < 0 ? -1 : 1; dir[V] = cos * z / r * side; dir[V + 1] = sin; dir[V + 2] = -cos * Math.abs(x) / r; }
  return { dir, tendon: new Float32Array(n) };
}
function upright(p: Float32Array): Fibres { const n = p.length / 3, dir = new Float32Array(n * 3); for (let i = 1; i < dir.length; i += 3) dir[i] = 1; return { dir, tendon: new Float32Array(n) }; }
function overTop(p: Float32Array, { b }: PartMeta): Fibres { // from the brow over the top of the head to the back
  const n = p.length / 3, dir = new Float32Array(n * 3), y = b[1], z = (b[2] + b[5]) / 2;
  for (let V = 0; V < p.length; V += 3) { const u = p[V + 1] - y, w = p[V + 2] - z, l = Math.sqrt(u * u + w * w) + 1e-9; dir[V + 1] = -w / l; dir[V + 2] = u / l; }
  return { dir, tendon: new Float32Array(n) };
}
function ring(p: Float32Array, { b }: PartMeta): Fibres {
  const n = p.length / 3, dir = new Float32Array(n * 3), cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, w = (b[3] - b[0]) / 2, h = (b[4] - b[1]) / 2;
  for (let V = 0; V < p.length; V += 3) { const x = -(p[V + 1] - cy) / h * w, y = (p[V] - cx) / w * h, l = Math.sqrt(x * x + y * y) + 1e-9; dir[V] = x / l; dir[V + 1] = y / l; }
  return { dir, tendon: new Float32Array(n) };
}

/* ---------------- attachments ---------------- */
const REACH = 0.016, TOUCH = 0.004; // a bone holds the muscle when it is this near; its patch are the vertices hardly farther than the nearest one
function patch(p: Float32Array, bones: Cloud, wanted: Uint8Array | null): Uint8Array | null {
  if (!wanted) return null;
  const n = p.length / 3, d = new Float32Array(n), who = new Int16Array(n), least = new Float32Array(wanted.length).fill(REACH), out = new Uint8Array(n); let any = false;
  for (let v = 0, V = 0; v < n; v++, V += 3) {
    d[v] = bones.near(p[V], p[V + 1], p[V + 2], REACH, wanted); who[v] = bones.who; if (who[v] >= 0 && d[v] < least[who[v]]) least[who[v]] = d[v];
  }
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

/** Distance over the edges to the nearest marked vertex, 1000 beyond `most`. */
export function distances(t: Topology, p: Float32Array, from: Uint8Array, most = 1e3): Float32Array {
  const { nv, start, next } = t, d = new Float32Array(nv).fill(1e3), ring = new Uint32Array(nv + 1), queued = new Uint8Array(nv); let head = 0, tail = 0; // queue instead of a heap: quicker for parts this small
  for (let v = 0; v < nv; v++) if (from[v]) { d[v] = 0; ring[tail++] = v; queued[v] = 1; }
  while (head !== tail) {
    const v = ring[head]; head = head === nv ? 0 : head + 1; queued[v] = 0; const dv = d[v], x = p[v * 3], y = p[v * 3 + 1], z = p[v * 3 + 2];
    for (let i = start[v]; i < start[v + 1]; i++) {
      const w = next[i], dx = p[w * 3] - x, dy = p[w * 3 + 1] - y, dz = p[w * 3 + 2] - z, e = dv + Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (e < d[w] - 1e-6 && e <= most) { d[w] = e; if (!queued[w]) { queued[w] = 1; ring[tail] = w; tail = tail === nv ? 0 : tail + 1; } }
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

export function fibres(t: Topology, p: Float32Array, part: PartMeta, name: string, ends: Ends): Fibres {
  const { nv, tri } = t, nt = tri.length / 3;
  if (name in WALL) return wall(p, WALL[name]);
  if (RING.test(name)) return ring(p, part);
  if (UPRIGHT.test(name)) return upright(p);
  if (SCALP_SHEET.test(name)) return overTop(p, part);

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

  // ---- gradient of the field, mean of the triangles around each vertex ----
  const gv = new Float32Array(nv * 3), weight = new Float32Array(nv), axis: Vec3 = [0, 0, 0];
  for (let o = 0; o < nt * 3; o += 3) {
    const A = tri[o] * 3, B = tri[o + 1] * 3, C = tri[o + 2] * 3, ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const du = u[tri[o + 1]] - u[tri[o]], dv = u[tri[o + 2]] - u[tri[o]], uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, det = uu * vv - uv * uv; if (det <= 1e-20) continue;
    const area = Math.sqrt(det) / 2, s = (du * vv - dv * uv) / det * area, w = (dv * uu - du * uv) / det * area, gx = ux * s + vx * w, gy = uy * s + vy * w, gz = uz * s + vz * w;
    for (let c = 0; c < 3; c++) { const v = tri[o + c], V = v * 3; weight[v] += area; gv[V] += gx; gv[V + 1] += gy; gv[V + 2] += gz; }
  }
  const slope = new Float32Array(nv); for (let v = 0, V = 0; v < nv; v++, V += 3) { const w = weight[v] || 1; gv[V] /= w; gv[V + 1] /= w; gv[V + 2] /= w; slope[v] = Math.sqrt(gv[V] * gv[V] + gv[V + 1] * gv[V + 1] + gv[V + 2] * gv[V + 2]); }
  // beyond the last attachment the field is flat: there the straight line between the ends takes over
  const A = middle(p, a!), B = middle(p, b), l = Math.hypot(B[0] - A[0], B[1] - A[1], B[2] - A[2]), usual = slope.slice().sort()[nv >> 1] || 1; for (let c = 0; c < 3; c++) axis[c] = l > 1e-4 ? (B[c] - A[c]) / l : part.ax[c];
  const dir = new Float32Array(nv * 3), unit = () => { for (let V = 0; V < dir.length; V += 3) { const k = 1 / (Math.sqrt(dir[V] * dir[V] + dir[V + 1] * dir[V + 1] + dir[V + 2] * dir[V + 2]) + 1e-6); dir[V] *= k; dir[V + 1] *= k; dir[V + 2] *= k; } };
  for (let v = 0, V = 0; v < nv; v++, V += 3) { const k = step(0.06, 0.35, slope[v] / usual), f = k / (slope[v] + 1e-9); for (let c = 0; c < 3; c++) dir[V + c] = gv[V + c] * f + axis[c] * (1 - k); }
  smooth(t, dir, 3, 0.7, 5); unit();

  // ---- tendon: a cord much narrower than the belly, and the last millimetres before the bone ----
  const tendon = new Float32Array(nv), wide = halfWidth(t, p, dir, weight), sorted = wide.slice().sort(), belt = sorted[nv * 0.8 | 0];
  const at0 = count(a!) < nv * 0.12 ? 0.8 : 0.35, at1 = count(b!) < nv * 0.12 ? 0.8 : 0.35;
  for (let v = 0; v < nv; v++) tendon[v] = Math.max(1 - step(0.44, 0.66, wide[v] / Math.min(belt, 0.0072)), at0 * (1 - step(0, 0.007, da[v])), at1 * (1 - step(0, 0.007, db[v])));
  smooth(t, tendon, 1, 0.5, 2);
  return { dir, tendon };
}

/** Distance to the edge of a thin sheet: where the surface turns over from its front to its back. */
export function toRim(t: Topology, p: Float32Array, n: Float32Array): Float32Array {
  const rim = new Uint8Array(t.nv);
  for (let e = 0; e < t.ne; e++) { const a = t.ea[e] * 3, b = t.eb[e] * 3; if (n[a] * n[b] + n[a + 1] * n[b + 1] + n[a + 2] * n[b + 2] < 0.35) rim[t.ea[e]] = rim[t.eb[e]] = 1; }
  return distances(t, p, rim);
}

/** How far the surface around each vertex spreads across the fibres: the radius of a cord, at most about half of NEAR on a broad muscle. */
const NEAR = 0.013, MOST = 64;
function halfWidth(t: Topology, p: Float32Array, dir: Float32Array, w: Float32Array): Float32Array {
  const { nv, start, next } = t, out = new Float32Array(nv), seen = new Int32Array(nv).fill(-1), list = new Uint32Array(MOST);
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
