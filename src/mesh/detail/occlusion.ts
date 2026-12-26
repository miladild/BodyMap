import type { Vec3 } from '../../types';

// How much of the surroundings a surface point sees, and which way the open part lies ("bent normal"). The shaders turn that into soft
// shadows for any direction of light: an arm darkens the flank beside it, the jaw the neck, without a shadow map drawn in every frame.
//
// The figure is stamped into cubes of 4 mm that remember the deepest layer in them. A point is shaded only by its own layer and deeper
// ones, because these are what is left when the layers over it are peeled off: a deep muscle is not black when it comes to light.
const CELL = 0.004, LEVELS = 4, DIRS = 26;
const STEPS = [1.7, 2.8, 4.4, 7, 11, 17, 27, 42]; // in cubes; up to 17 cm
const LEVEL = [0, 0, 1, 1, 2, 2, 3, 3];

export interface Room { lo: Vec3; hi: Vec3; grids: Uint8Array[] }
export class Occupancy {
  private grids: Uint8Array[] = []; private dims: Vec3[] = [];
  /** filled: the grids of another one with the same bounds, when it comes from another worker. */
  constructor(private lo: Vec3, private hi: Vec3, filled?: Uint8Array[]) {
    for (let l = 0; l < LEVELS; l++) { const n = lo.map((v, k) => Math.ceil((hi[k] - v) / (CELL * (1 << l))) + 2) as Vec3; this.dims.push(n); this.grids.push(filled?.[l] ?? new Uint8Array(n[0] * n[1] * n[2])); }
  }
  get data(): Room { return { lo: this.lo, hi: this.hi, grids: this.grids }; }
  /** Marks the cubes a triangle runs through, by points at most one cube apart. layer: 1 superficial .. 5 bone */
  stamp(p: Float32Array, a: number, b: number, c: number, layer: number) {
    const [NX, , NZ] = this.dims[0], g = this.grids[0], [x0, y0, z0] = this.lo, k = 1 / CELL;
    const ax = p[a] - x0, ay = p[a + 1] - y0, az = p[a + 2] - z0, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const wx = vx - ux, wy = vy - uy, wz = vz - uz, n = Math.min(24, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz, wx * wx + wy * wy + wz * wz)) * k));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const s = n ? i / n : 0, t = n ? j / n : 0;
      const q = (((ay + uy * s + vy * t) * k | 0) * NZ + ((az + uz * s + vz * t) * k | 0)) * NX + ((ax + ux * s + vx * t) * k | 0);
      if (g[q] < layer) g[q] = layer;
    }
  }
  /** Fills the coarser grids; call once after the last stamp. */
  close() {
    for (let l = 1; l < LEVELS; l++) {
      const a = this.grids[l - 1], b = this.grids[l], [ax, ay, az] = this.dims[l - 1], [bx, , bz] = this.dims[l];
      for (let y = 0, i = 0; y < ay; y++) for (let z = 0; z < az; z++) { const row = ((y >> 1) * bz + (z >> 1)) * bx; for (let x = 0; x < ax; x++, i++) if (a[i]) { const j = row + (x >> 1); if (b[j] < a[i]) b[j] = a[i]; } }
    }
  }
  /** Open share (0..1) and mean open direction for a point with normal n; the direction goes to out[o..o+2], the share to out[o+3]. */
  look(x: number, y: number, z: number, nx: number, ny: number, nz: number, layer: number, out: Float32Array, o: number) {
    const { grids, dims } = this, [x0, y0, z0] = this.lo; let sx = 0, sy = 0, sz = 0, open = 0, all = 0; x -= x0; y -= y0; z -= z0;
    for (let d = 0; d < DIRS * 3; d += 3) {
      const dx = DIR[d], dy = DIR[d + 1], dz = DIR[d + 2], cos = dx * nx + dy * ny + dz * nz; if (cos < 0.12) continue;
      all += cos; let w = 1;
      for (let s = 0; s < 8; s++) {
        const t = STEPS[s] * CELL, l = LEVEL[s], k = 1 / (CELL * (1 << l)), n = dims[l], cx = (x + dx * t) * k | 0, cy = (y + dy * t) * k | 0, cz = (z + dz * t) * k | 0;
        if (cx < 0 || cy < 0 || cz < 0 || cx >= n[0] || cy >= n[1] || cz >= n[2]) break;
        if (grids[l][(cy * n[2] + cz) * n[0] + cx] >= layer) { w = s * 0.09; break; } // something far away takes less light than a neighbour
      }
      open += w * cos; sx += dx * w; sy += dy * w; sz += dz * w;
    }
    const l = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (l > 1e-4) { out[o] = sx / l; out[o + 1] = sy / l; out[o + 2] = sz / l; } else { out[o] = nx; out[o + 1] = ny; out[o + 2] = nz; }
    out[o + 3] = all ? open / all : 1;
  }
}
// evenly spread directions (golden angle)
const DIR = new Float32Array(DIRS * 3);
for (let i = 0; i < DIRS; i++) { const y = 1 - (i + 0.5) * 2 / DIRS, r = Math.sqrt(1 - y * y), a = i * 2.399963; DIR[i * 3] = Math.cos(a) * r; DIR[i * 3 + 1] = y; DIR[i * 3 + 2] = Math.sin(a) * r; }
