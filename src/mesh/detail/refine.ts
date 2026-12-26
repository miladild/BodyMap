import type { Topology } from './topology';

// Splits the edges where the surface visibly bends between two vertices, so that close up a tendon or a finger bone has a round outline.
// The new vertex lies on the curve that both normals ask for; the old vertices stay where they are, so the coarse triangles remain valid
// and are what a part is drawn with from farther away (render/part-mesh.ts).
const BEND = 0.00011; // metres between the edge and the curve over it

export interface Refined { a: Uint32Array; b: Uint32Array; bow: Float32Array; bowF: Float32Array; tri: Uint32Array } // new vertex i: between a[i] and b[i], moved by bow (male) and bowF (female)

export function refine(t: Topology, p: Float32Array, n: Float32Array, f: Float32Array, nf: Float32Array): Refined {
  const { ne, ea, eb, tri, edgeOf, nv } = t, split = new Int32Array(ne).fill(-1); let k = 0;
  const bend = (p: Float32Array, n: Float32Array, a: number, b: number) => { // (n[b] - n[a]) . (p[b] - p[a]) / 8
    const v = ((n[b] - n[a]) * (p[b] - p[a]) + (n[b + 1] - n[a + 1]) * (p[b + 1] - p[a + 1]) + (n[b + 2] - n[a + 2]) * (p[b + 2] - p[a + 2])) / 8; return v;
  };
  for (let e = 0; e < ne; e++) if (Math.abs(bend(p, n, ea[e] * 3, eb[e] * 3)) > BEND) split[e] = k++;
  const a = new Uint32Array(k), b = new Uint32Array(k), bow = new Float32Array(k * 3), bowF = new Float32Array(k * 3);
  const set = (out: Float32Array, i: number, p: Float32Array, n: Float32Array, a: number, b: number) => {
    const x = n[a] + n[b], y = n[a + 1] + n[b + 1], z = n[a + 2] + n[b + 2], l = Math.sqrt(x * x + y * y + z * z); if (l < 0.8) return; // a sharp rim stays as it is
    const len = Math.sqrt((p[b] - p[a]) ** 2 + (p[b + 1] - p[a + 1]) ** 2 + (p[b + 2] - p[a + 2]) ** 2), h = Math.max(-0.14 * len, Math.min(0.14 * len, bend(p, n, a, b))) / l;
    out[i] = x * h; out[i + 1] = y * h; out[i + 2] = z * h;
  };
  for (let e = 0; e < ne; e++) { const i = split[e]; if (i < 0) continue; a[i] = ea[e]; b[i] = eb[e]; set(bow, i * 3, p, n, ea[e] * 3, eb[e] * 3); set(bowF, i * 3, f, nf, ea[e] * 3, eb[e] * 3); }
  let more = 0; for (let i = 0; i < edgeOf.length; i++) if (split[edgeOf[i]] >= 0) more++; // one more triangle for every side that is split; a few edges have more than two triangles
  const out = new Uint32Array(tri.length + more * 3); let o = 0; const put = (x: number, y: number, z: number) => { out[o++] = x; out[o++] = y; out[o++] = z; };
  for (let i = 0; i < tri.length; i += 3) {
    const v = [tri[i], tri[i + 1], tri[i + 2]], m = [split[edgeOf[i]], split[edgeOf[i + 1]], split[edgeOf[i + 2]]].map(x => x < 0 ? -1 : x + nv), c = (m[0] < 0 ? 0 : 1) + (m[1] < 0 ? 0 : 1) + (m[2] < 0 ? 0 : 1);
    if (c === 0) put(v[0], v[1], v[2]);
    else if (c === 3) { put(v[0], m[0], m[2]); put(m[0], v[1], m[1]); put(m[2], m[1], v[2]); put(m[0], m[1], m[2]); }
    else { // turn the triangle until its first edge is the one that is split (one edge) or left alone (two edges)
      const r = m.findIndex(x => c === 1 ? x >= 0 : x < 0), A = v[r], B = v[(r + 1) % 3], C = v[(r + 2) % 3], M = m[r], N = m[(r + 1) % 3], O = m[(r + 2) % 3];
      if (c === 1) { put(A, M, C); put(M, B, C); } else { put(A, B, N); put(A, N, O); put(O, N, C); }
    }
  }
  return { a, b, bow, bowF, tri: out.subarray(0, o) };
}
