// The body cover for the nerve courses: a closed surface over the muscles and bones. The model has no skin, but the nerves under the
// skin need something that says "outside". A ball of radius BALL is rolled around the muscles and bones (all of both packs); where it
// cannot get in, between two muscles, in the armpit or in the hollow of the knee, the cover spans the gap. It lies GAP outside the tissue.
// Computed, never drawn and never written to a file. Used by the generators of the courses and by their checks.
const CELL = 0.004;                 // metres: grid
export const BALL = 0.016, GAP = 0.0035;

/** parts: { P: positions, I: triangle corners } in metres, both sides. Right side and a little over the midline. Returns { pos, idx }, facing outwards. */
export function coverOf(parts, { ball = BALL, gap = GAP } = {}) {
  const pad = ball + 3 * CELL, over = 0.06, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { P } of parts) for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
  hi[0] = Math.min(hi[0], over); for (let k = 0; k < 3; k++) { lo[k] -= pad; hi[k] += pad; }
  const [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / CELL) + 1), n = nx * ny * nz, at = (x, y, z) => (x * ny + y) * nz + z;

  // one point of the tissue per cell: the middle of the surface samples that fall into it
  const sum = new Float32Array(n * 3), count = new Uint16Array(n);
  const put = (x, y, z) => { if (x > over || x < lo[0]) return; const i = at(Math.round((x - lo[0]) / CELL), Math.round((y - lo[1]) / CELL), Math.round((z - lo[2]) / CELL)); if (count[i] === 65535) return; count[i]++; sum[i * 3] += x - lo[0]; sum[i * 3 + 1] += y - lo[1]; sum[i * 3 + 2] += z - lo[2]; };
  for (const { P, I } of parts) for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if (P[a] > over + 0.02 && P[b] > over + 0.02 && P[c] > over + 0.02) continue;
    const e = Math.max(Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])), m = Math.max(1, Math.ceil(e / (CELL * 0.6)));
    for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) { const u = i / m, v = j / m, w = 1 - u - v; put(P[a] * w + P[b] * u + P[c] * v, P[a + 1] * w + P[b + 1] * u + P[c + 1] * v, P[a + 2] * w + P[b + 2] * u + P[c + 2] * v); }
  }
  const step = [ny * nz, nz, 1], size = [nx, ny, nz], where = (i) => [Math.floor(i / step[0]), Math.floor(i / nz) % ny, i % nz];

  // distance to the tissue, then what the ball reaches from outside; the cut beside the midline is no way in
  const near = nearestCell((i) => count[i] > 0, size, step), D = new Float32Array(n);
  for (let x = 0, i = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, i++) { const q = near[i], c = count[q]; D[i] = Math.hypot(x * CELL - sum[q * 3] / c, y * CELL - sum[q * 3 + 1] / c, z * CELL - sum[q * 3 + 2] / c); }
  const out = new Uint8Array(n), todo = [0]; out[0] = 1;
  while (todo.length) { const i = todo.pop(), p = where(i); for (let k = 0; k < 3; k++) for (const d of [-1, 1]) { const c = p[k] + d, j = i + d * step[k]; if (c < 0 || c >= size[k] || (k === 0 && lo[0] + c * CELL > over) || out[j] || D[j] <= ball) continue; out[j] = 1; todo.push(j); } }

  // how far the ball stays away; the cover is where that is ball - gap
  const free = nearestCell((i) => out[i] === 1, size, step), F = new Float32Array(n);
  for (let x = 0, i = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, i++) { const j = free[i], q = where(j); F[i] = Math.min(Math.hypot(x - q[0], y - q[1], z - q[2]) * CELL - (out[i] ? 0 : D[j] - ball) - (ball - gap), over - lo[0] - x * CELL + 1e-4); } // the cut beside the midline is closed by a plane

  // surface nets: one corner in every cell that the surface crosses, one square on every grid edge that it crosses
  const corner = new Int32Array(n).fill(-1), pos = [], idx = [], EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let x = 0; x < nx - 1; x++) for (let y = 0; y < ny - 1; y++) for (let z = 0; z < nz - 1; z++) {
    const i = at(x, y, z), v = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => F[i + (c >> 2) * step[0] + ((c >> 1) & 1) * nz + (c & 1)]); let s = 0; for (const f of v) s += f > 0; if (s === 0 || s === 8) continue;
    const q = [0, 0, 0]; let m = 0; for (const [a, b] of EDGES) { if (v[a] > 0 === v[b] > 0) continue; const t = v[a] / (v[a] - v[b]); q[0] += (a >> 2) + ((b >> 2) - (a >> 2)) * t; q[1] += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; q[2] += (a & 1) + ((b & 1) - (a & 1)) * t; m++; }
    corner[i] = pos.length / 3; pos.push(lo[0] + (x + q[0] / m) * CELL, lo[1] + (y + q[1] / m) * CELL, lo[2] + (z + q[2] / m) * CELL);
  }
  for (let x = 1; x < nx - 1; x++) for (let y = 1; y < ny - 1; y++) for (let z = 1; z < nz - 1; z++) {
    const i = at(x, y, z); for (let k = 0; k < 3; k++) {
      if (F[i] > 0 === F[i + step[k]] > 0) continue; const u = step[(k + 1) % 3], v = step[(k + 2) % 3], a = corner[i - u - v], b = corner[i - v], c = corner[i], d = corner[i - u];
      if (F[i] > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
    }
  }
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx) };
}

/** For every cell the nearest one that is marked (Felzenszwalb and Huttenlocher, one axis after the other). */
function nearestCell(marked, size, step) {
  const n = size[0] * size[1] * size[2], FAR = 1e9; let d = new Float32Array(n), who = new Int32Array(n); for (let i = 0; i < n; i++) { d[i] = marked(i) ? 0 : FAR; who[i] = i; }
  const longest = Math.max(...size), f = new Float64Array(longest), w = new Int32Array(longest), v = new Int32Array(longest), z = new Float64Array(longest + 1);
  for (const k of [2, 1, 0]) {
    const m = size[k], s = step[k], a = (k + 1) % 3, b = (k + 2) % 3;
    for (let p = 0; p < size[a]; p++) for (let q = 0; q < size[b]; q++) {
      const o = p * step[a] + q * step[b]; let e = -1;
      for (let i = 0; i < m; i++) { f[i] = d[o + i * s]; w[i] = who[o + i * s]; if (f[i] >= FAR) continue; let c = -Infinity; while (e >= 0) { c = (f[i] + i * i - f[v[e]] - v[e] * v[e]) / (2 * i - 2 * v[e]); if (c > z[e]) break; e--; c = -Infinity; } e++; v[e] = i; z[e] = c; z[e + 1] = Infinity; }
      if (e < 0) continue;
      for (let i = 0, c = 0; i < m; i++) { while (z[c + 1] < i) c++; d[o + i * s] = (i - v[c]) ** 2 + f[v[c]]; who[o + i * s] = w[v[c]]; }
    }
  }
  return who;
}
