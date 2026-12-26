import type { Topology } from './topology';

// The model cuts its flat muscles off along the sides of its triangles, which close up looks torn. Here such an edge is evened out along
// itself. Round cords have no edge in this sense and stay as they are.
const SHARP = 0.35, ROUNDS = 10, MOST = 0.005; // cosine between the normals of the front and the back; metres that a point may move

/** The points on the edge of a flat part: where the surface turns over, and next to a side that does not. */
export function flatRim(t: Topology, n: Float32Array): Uint8Array {
  const { nv, ne, ea, eb, start, next } = t, rim = new Uint8Array(nv), out = new Uint8Array(nv);
  for (let e = 0; e < ne; e++) { const a = ea[e] * 3, b = eb[e] * 3; if (n[a] * n[b] + n[a + 1] * n[b + 1] + n[a + 2] * n[b + 2] < SHARP) rim[ea[e]] = rim[eb[e]] = 1; }
  for (let v = 0; v < nv; v++) if (rim[v]) { let flat = 0; for (let i = start[v]; i < start[v + 1]; i++) if (!rim[next[i]]) flat++; if (flat > 1) out[v] = 1; }
  const inner = out.slice(); for (let v = 0; v < nv; v++) if (rim[v] && !inner[v]) for (let i = start[v]; i < start[v + 1]; i++) if (inner[next[i]]) { out[v] = 1; break; } // the outermost points have only others of the edge around them
  return out;
}
/** Evens the edge out in place. n: normals before that. */
export function evenRim(t: Topology, rim: Uint8Array, n: Float32Array, ...shapes: Float32Array[]) {
  const { nv, start, next } = t, along: number[] = [], from: number[] = [], who: number[] = []; // neighbours along the edge, on the same side of the part
  for (let v = 0; v < nv; v++) if (rim[v]) {
    const o = along.length, V = v * 3; for (let i = start[v]; i < start[v + 1]; i++) { const w = next[i], W = w * 3; if (rim[w] && n[V] * n[W] + n[V + 1] * n[W + 1] + n[V + 2] * n[W + 2] >= SHARP) along.push(w); }
    if (along.length - o < 2) along.length = o; else { who.push(v); from.push(o); }
  }
  from.push(along.length); if (!who.length) return;
  const m = who.length, own = Uint32Array.from(who), at = Uint32Array.from(from), near = Uint32Array.from(along), on = new Uint8Array(nv); for (const v of who) on[v] = 1;
  for (const p of shapes) {
    const q = p.slice(), to = new Float32Array(who.length * 3);
    for (let r = 0; r < ROUNDS; r++) {
      for (let k = 0, K = 0; k < m; k++, K += 3) { let x = 0, y = 0, z = 0; const s = at[k], e = at[k + 1], V = own[k] * 3, f = 0.5 / (e - s); for (let i = s; i < e; i++) { const W = near[i] * 3; x += q[W]; y += q[W + 1]; z += q[W + 2]; } to[K] = 0.5 * q[V] + x * f; to[K + 1] = 0.5 * q[V + 1] + y * f; to[K + 2] = 0.5 * q[V + 2] + z * f; }
      for (let k = 0, K = 0; k < m; k++, K += 3) { const V = own[k] * 3; q[V] = to[K]; q[V + 1] = to[K + 1]; q[V + 2] = to[K + 2]; }
    }
    const move = new Float32Array(p.length); // a single corner of the edge goes with its neighbours, the next points follow half the way, so that no triangle turns over
    for (const v of who) { const V = v * 3, x = q[V] - p[V], y = q[V + 1] - p[V + 1], z = q[V + 2] - p[V + 2], l = Math.min(1, MOST / (Math.sqrt(x * x + y * y + z * z) + 1e-9)); move[V] = x * l; move[V + 1] = y * l; move[V + 2] = z * l; }
    for (let v = 0; v < nv; v++) {
      const V = v * 3; if (on[v]) { p[V] += move[V]; p[V + 1] += move[V + 1]; p[V + 2] += move[V + 2]; continue; }
      let m = 0, x = 0, y = 0, z = 0; for (let i = start[v]; i < start[v + 1]; i++) if (on[next[i]]) { const W = next[i] * 3; m++; x += move[W]; y += move[W + 1]; z += move[W + 2]; }
      if (m) { const f = (rim[v] || m === start[v + 1] - start[v] ? 1 : 0.5) / m; p[V] += x * f; p[V + 1] += y * f; p[V + 2] += z * f; }
    }
  }
}
