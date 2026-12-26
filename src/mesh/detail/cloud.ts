import type { Vec3 } from '../../types';

/** Points in a grid of cubes, for "how far is the nearest one of these parts". */
export class Cloud {
  who = -1;                                // the part that owned the nearest point of the last `near`
  private start: Int32Array; private pos: Float32Array; private own: Uint16Array; private lo: Vec3; private n: Vec3; private box: Float32Array; private last?: Uint8Array; private boxes = new Float32Array(0);
  constructor(p: Float32Array, of: Uint16Array, private cell = 0.012) {
    const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity], m = of.length;
    for (let i = 0; i < m * 3; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
    if (!m) { lo.fill(0); hi.fill(0); }
    const n = lo.map((v, k) => Math.floor((hi[k] - v) / cell) + 1) as Vec3, at = new Int32Array(m), start = new Int32Array(n[0] * n[1] * n[2] + 1);
    for (let i = 0; i < m; i++) { at[i] = (Math.floor((p[i * 3 + 1] - lo[1]) / cell) * n[2] + Math.floor((p[i * 3 + 2] - lo[2]) / cell)) * n[0] + Math.floor((p[i * 3] - lo[0]) / cell); start[at[i] + 1]++; }
    for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
    const w = start.slice(), pos = new Float32Array(m * 3), own = new Uint16Array(m);
    for (let i = 0; i < m; i++) { const t = w[at[i]]++; own[t] = of[i]; pos[t * 3] = p[i * 3]; pos[t * 3 + 1] = p[i * 3 + 1]; pos[t * 3 + 2] = p[i * 3 + 2]; }
    const parts = of.reduce((a, b) => Math.max(a, b + 1), 0), box = this.box = new Float32Array(parts * 6); for (let i = 0; i < box.length; i++) box[i] = i % 6 < 3 ? Infinity : -Infinity;
    for (let i = 0; i < m; i++) for (let k = 0, o = of[i] * 6; k < 3; k++, o++) { const x = p[i * 3 + k]; if (x < box[o]) box[o] = x; if (x > box[o + 3]) box[o + 3] = x; }
    this.start = start; this.pos = pos; this.own = own; this.lo = lo; this.n = n;
  }
  /** Distance from x, y, z to the nearest point of a part that `wanted` marks; r when there is none within r. */
  near(x: number, y: number, z: number, r: number, wanted: Uint8Array): number {
    if (this.last !== wanted) { const b = this.box, on: number[] = []; for (let i = 0; i * 6 < b.length; i++) if (wanted[i]) for (let k = 0; k < 6; k++) on.push(b[i * 6 + k]); this.boxes = Float32Array.from(on); this.last = wanted; }
    const b = this.boxes; let any = false; for (let i = 0; i < b.length && !any; i += 6) any = x > b[i] - r && x < b[i + 3] + r && y > b[i + 1] - r && y < b[i + 4] + r && z > b[i + 2] - r && z < b[i + 5] + r;
    if (!any) { this.who = -1; return r; } // most points of a muscle are far from the bones it is attached to
    const { start, pos, own, lo, n, cell } = this, c = (v: number, k: number) => Math.max(0, Math.min(n[k] - 1, Math.floor((v - lo[k]) / cell)));
    const x0 = c(x - r, 0), x1 = c(x + r, 0), y1 = c(y + r, 1), z0 = c(z - r, 2), z1 = c(z + r, 2); let best = r * r; this.who = -1;
    // from the row of the point outwards, so that most rows are farther away than what has been found already
    const y0 = c(y - r, 1), jm = c(y, 1), km = c(z, 2), far = Math.max(jm - y0, y1 - jm, km - z0, z1 - km);
    for (let ring = 0; ring <= far; ring++) for (let j = Math.max(y0, jm - ring); j <= Math.min(y1, jm + ring); j++) for (let k = Math.max(z0, km - ring), hop = j === jm - ring || j === jm + ring ? 1 : Math.max(1, 2 * ring); k <= Math.min(z1, km + ring); k += hop) {
      if (hop > 1 && k !== km - ring && k !== km + ring) { k = km + ring - hop; continue; } // only the rim of the square
      const ly = lo[1] + j * cell - y, lz = lo[2] + k * cell - z, gy = Math.max(ly, -ly - cell, 0), gz = Math.max(lz, -lz - cell, 0); if (gy * gy + gz * gz >= best) continue;
      const row = (j * n[2] + k) * n[0];
      for (let i = start[row + x0], e = start[row + x1 + 1]; i < e; i++) {
        if (!wanted[own[i]]) continue;
        const dx = pos[i * 3] - x, dy = pos[i * 3 + 1] - y, dz = pos[i * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
        if (d < best) { best = d; this.who = own[i]; }
      }
    }
    return Math.sqrt(best);
  }
}
