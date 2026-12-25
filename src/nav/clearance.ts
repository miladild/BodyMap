import type { Vec3 } from '../types';
import { solid, type Solid } from './pivot';

// Turning around a limb close up would take the camera through its neighbour: the other leg, the trunk beside an arm. A Swing knows for every direction
// how far out the camera has to be. The distance is a smooth function of the direction alone: it eases out before the neighbour, comes back the same way,
// and turning back shows the same picture again. Worked out once, when a turn begins (a millisecond or two); after that a frame costs nothing worth mentioning.
export const NEAR_ORBIT = 0.8;                                  // pivots farther away than this never meet a neighbour
const STEP = 0.02, REACH = 0.62, AZ = 36, EL = 18, CELL = Math.PI / 18, EL0 = -Math.PI * 7 / 18; // directions 10 degrees apart, from 70 below to 100 above the horizon
const EASE = 1.5;                                               // the distance changes at most by this power of e per radian of turning
const DIRS = Float64Array.from({ length: AZ * EL * 3 }, (_, i) => { const c = Math.floor(i / 3), az = (c % AZ) * CELL, el = EL0 + Math.floor(c / AZ) * CELL; return i % 3 === 1 ? Math.sin(el) : Math.cos(el) * (i % 3 ? Math.cos(az) : Math.sin(az)); });
const angle = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
export const clearanceFor = (d: number) => Math.max(0.07, Math.min(0.15, 0.4 * d)); // wanted between camera and surface; the near plane is at 0.05

// A few vertices per part, at most one in every 2.5 cm cube
const thinned = new WeakMap<Float32Array, Uint32Array>();
function pointsOf(a: Float32Array) {
  let out = thinned.get(a); if (out) return out;
  const seen = new Set<number>(), keep: number[] = [];
  for (let i = 0; i < a.length; i += 3) { const k = (Math.floor(a[i] * 40) + 512) * 1048576 + (Math.floor(a[i + 1] * 40) + 512) * 1024 + Math.floor(a[i + 2] * 40) + 512; if (!seen.has(k)) { seen.add(k); keep.push(i); } }
  thinned.set(a, out = Uint32Array.from(keep)); return out;
}
const taken = new Uint8Array(64 ** 3), CUBE = 0.035; // one point per cube is enough: the muscles lie on top of each other
// Solid points whose distance from `at` is between `from` and `to`, relative to `at`. Ghosts do not count: the user looks through them on purpose.
function around(parts: Solid[], m: number, at: Vec3, from: number, to: number, each: (x: number, y: number, z: number, r: number) => void) {
  taken.fill(0);
  for (const p of parts) {
    if (!solid(p)) continue; let near = 0, far = 0;
    for (let i = 0; i < 3; i++) { const a = p.b[i] + (p.bf[i] - p.b[i]) * m - at[i], b = p.b[i + 3] + (p.bf[i + 3] - p.b[i + 3]) * m - at[i]; near += Math.max(a, -b, 0) ** 2; far += Math.max(-a, b) ** 2; }
    if (near > to * to || far < from * from) continue;
    const a = p.pm, f = p.pf; for (const i of pointsOf(a)) { const x = a[i] + (f[i] - a[i]) * m - at[0], y = a[i + 1] + (f[i + 1] - a[i + 1]) * m - at[1], z = a[i + 2] + (f[i + 2] - a[i + 2]) * m - at[2], r = Math.sqrt(x * x + y * y + z * z); if (!(r > from && r < to)) continue;
      const k = (((x / CUBE + 32) & 63) << 12) | (((y / CUBE + 32) & 63) << 6) | ((z / CUBE + 32) & 63); if (!taken[k]) { taken[k] = 1; each(x, y, z, r); } }
  }
}
// Bit k is set when the distance d + k steps along the ray is closer than `clear` to the point; t: along the ray, h2: squared distance from it
function bits(t: number, h2: number, d: number, clear: number) {
  const s = Math.sqrt(clear * clear - h2), lo = Math.max(0, Math.ceil((t - s - d) / STEP)), hi = Math.min(30, Math.floor((t + s - d) / STEP)); return hi < lo ? 0 : (2 ** (hi + 1) - 2 ** lo) | 0;
}
const firstFree = (mask: number) => 31 - Math.clz32(~mask & (mask + 1)); // lowest bit that is not set

/** Shortest distance from `d` on, along one direction, at which the camera is clear of the body. */
export function clearDistance(parts: Solid[], m: number, target: Vec3, dir: Vec3, d: number): number {
  const c = clearanceFor(d); let mask = 0;
  around(parts, m, target, d - c, d + REACH + c, (x, y, z, r) => { const t = x * dir[0] + y * dir[1] + z * dir[2], h2 = r * r - t * t; if (t > 0 && h2 < c * c) mask |= bits(t, h2, d, c); });
  return d + STEP * firstFree(mask);
}

export class Swing {
  private readonly log = new Float32Array(AZ * EL); private slack = 0; // log: natural log of the wanted distance over d
  /** start: direction from the pivot to the camera when the turn began. There the user chose the distance, so there it stays. */
  constructor(parts: Solid[], m: number, readonly target: Vec3, readonly d: number, readonly start: Vec3) {
    const c = clearanceFor(d), mask = new Int32Array(AZ * EL); let any = false;
    around(parts, m, target, d - c, d + REACH + c, (x, y, z, r) => {
      const el = Math.asin(y / r), wide = Math.asin(Math.min(1, c / r)), k = Math.sin(wide) / Math.cos(el), side = Math.abs(el) + wide >= Math.PI / 2 || k >= 1 ? Math.PI : Math.asin(k), az = Math.atan2(x, z);
      const j1 = Math.min(EL - 1, Math.floor((el + wide - EL0) / CELL)), i0 = Math.ceil((az - side) / CELL), i1 = Math.min(i0 + AZ - 1, Math.floor((az + side) / CELL));
      for (let j = Math.max(0, Math.ceil((el - wide - EL0) / CELL)); j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = j * AZ + (i + AZ * 2) % AZ, t = x * DIRS[q * 3] + y * DIRS[q * 3 + 1] + z * DIRS[q * 3 + 2], h2 = r * r - t * t; if (t > 0 && h2 < c * c) { mask[q] |= bits(t, h2, d, c); any = true; }
      }
    });
    if (!any) return;
    const g = this.log, loss = Array.from({ length: EL }, (_, j) => { const flat = Math.cos(EL0 + j * CELL); return [EASE * CELL, EASE * CELL * Math.abs(flat), EASE * CELL * Math.hypot(1, flat)]; }); // up or down, sideways, both
    for (let q = 0; q < g.length; q++) g[q] = Math.log(1 + STEP * firstFree(mask[q]) / d);
    for (let n = 0; n < 6; n++) { // spread to the neighbours, less with every degree: this is what makes the camera ease out early
      let moved = false; const up = n % 2 === 0;
      for (let s = 0; s < g.length; s++) {
        const q = up ? s : g.length - 1 - s, j = Math.floor(q / AZ), i = q % AZ, l = loss[j]; let v = g[q];
        for (let b = -1; b <= 1; b++) { const row = (j + b) * AZ; if (row < 0 || row >= g.length) continue; for (let a = -1; a <= 1; a++) if (a || b) v = Math.max(v, g[row + (i + a + AZ) % AZ] - l[a && b ? 2 : a ? 1 : 0]); }
        if (v > g[q] + 1e-6) { g[q] = v; moved = true; }
      }
      if (!moved) break;
    }
    this.slack = this.raw(start);
  }
  private raw(u: Vec3) { // cubic B-spline: no corners anywhere
    const y = (Math.asin(Math.max(-1, Math.min(1, u[1]))) - EL0) / CELL, x = Math.atan2(u[0], u[2]) / CELL + AZ, j = Math.floor(y), i = Math.floor(x), w = (t: number) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], wx = w(x - i), wy = w(y - j); let v = 0;
    for (let b = 0; b < 4; b++) { const row = Math.max(0, Math.min(EL - 1, j + b - 1)) * AZ; for (let a = 0; a < 4; a++) v += wx[a] * wy[b] * this.log[row + (i + a - 1 + AZ) % AZ]; }
    return v;
  }
  /** Distance for a direction from the pivot to the camera (length 1), never less than d. */
  at(u: Vec3): number { return this.d * Math.exp(Math.max(0, this.raw(u) - this.slack * Math.exp(-((angle(u, this.start) / 0.7) ** 2)))); }
}
