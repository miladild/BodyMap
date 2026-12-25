// Edges and neighbours of one part, in part-local vertex numbers. Typed arrays only: this runs over 1.2 million edges at every start.
export interface Topology {
  nv: number; tri: Uint32Array;            // three corners per triangle
  ne: number; ea: Uint32Array; eb: Uint32Array;            // the two ends of each edge, ea < eb
  edgeOf: Uint32Array;                     // per triangle corner i: the edge from corner i to the next one
  start: Uint32Array; next: Uint32Array;   // neighbours of v: next[start[v] .. start[v + 1]]
}

export function topology(index: Uint16Array | Uint32Array, io: number, nf: number, vo: number, nv: number): Topology {
  const n3 = nf * 3, tri = new Uint32Array(n3), edgeOf = new Uint32Array(n3), ea = new Uint32Array(n3), eb = new Uint32Array(n3);
  const head = new Int32Array(nv).fill(-1), link = new Int32Array(n3), start = new Uint32Array(nv + 1); let ne = 0; // edges chained per lower end
  for (let i = 0; i < n3; i++) tri[i] = index[io + i] - vo;
  for (let i = 0; i < n3; i++) {
    const p = tri[i], q = tri[i % 3 === 2 ? i - 2 : i + 1], a = p < q ? p : q, b = p < q ? q : p;
    let e = head[a]; while (e >= 0 && eb[e] !== b) e = link[e];
    if (e < 0) { e = ne++; ea[e] = a; eb[e] = b; link[e] = head[a]; head[a] = e; start[a + 1]++; start[b + 1]++; }
    edgeOf[i] = e;
  }
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const at = start.slice(0, nv), next = new Uint32Array(ne * 2);
  for (let e = 0; e < ne; e++) { next[at[ea[e]]++] = eb[e]; next[at[eb[e]]++] = ea[e]; }
  return { nv, tri, ne, ea: ea.subarray(0, ne), eb: eb.subarray(0, ne), edgeOf, start, next };
}

/** Averages `w` values per vertex with the neighbours, `rounds` times; k: share of the neighbours. */
export function smooth(t: Topology, a: Float32Array, w: number, k: number, rounds: number) {
  const b = new Float32Array(a.length), { start, next, nv } = t;
  for (let r = 0; r < rounds; r++) {
    for (let v = 0; v < nv; v++) {
      const s = start[v], e = start[v + 1], f = e > s ? k / (e - s) : 0, own = e > s ? 1 - k : 1;
      for (let c = 0; c < w; c++) { let sum = 0; for (let i = s; i < e; i++) sum += a[next[i] * w + c]; b[v * w + c] = a[v * w + c] * own + sum * f; }
    }
    a.set(b);
  }
}
