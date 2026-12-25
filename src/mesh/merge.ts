import type { Part, PartMeta, Vec3 } from '../types';
import type { RawPack } from './decode';

// Decoded part after merging. pm..ao are views into the merged arrays; the part-local index list is not kept (only merging needs it).
export interface DecodedPart extends PartMeta, Pick<Part, 'pm' | 'pf' | 'nm' | 'nfm' | 't' | 'ao' | 'gid' | 'vo' | 'io' | 'c' | 'cf' | 'r'> {}
export type PartInfo = Omit<DecodedPart, 'pm' | 'pf' | 'nm' | 'nfm' | 't' | 'ao'>;

export interface MergedArrays {
  position: Float32Array; positionF: Float32Array; normal: Float32Array; normalF: Float32Array;
  normalQ: Int16Array; // normalF for the GPU, see packNormals
  aPart: Float32Array; aT: Uint8Array; aAO: Uint8Array; aAxis: Int8Array; aSh: Int8Array;
  index: Uint16Array | Uint32Array; center: Vec3; radius: number; // radius BEFORE body's * 1.2
}
export interface MergedPack extends MergedArrays { parts: DecodedPart[] }
export interface PackData extends MergedArrays { parts: PartInfo[] } // what the worker sends: parts without their views

// Dequantise the payload straight into merged arrays (male + female morph) + per-vertex attributes.
export function mergePack({ meta, buf, base }: RawPack, idBase: number): PackData {
  let nv = 0, ni = 0; for (const m of meta) { nv += m.nv; ni += m.nf * 3; }
  const position = new Float32Array(nv * 3), positionF = new Float32Array(nv * 3), normal = new Float32Array(nv * 3), normalF = new Float32Array(nv * 3);
  const aSh = new Int8Array(nv * 3), aPart = new Float32Array(nv), aT = new Uint8Array(nv), aAO = new Uint8Array(nv), aAxis = new Int8Array(nv * 3);
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let o = base, vo = 0, io = 0; const pad = () => { o = base + ((o - base + 3) & ~3); };
  const parts = meta.map((m, k): PartInfo => {
    const n = m.nv, n3 = m.nf * 3, v3 = vo * 3, gid = idBase + k;
    const q0 = new Uint16Array(buf, o, n * 3); o += n * 6;
    const q1 = new Uint16Array(buf, o, n * 3); o += n * 6; pad();
    aT.set(new Uint8Array(buf, o, n), vo); o += n; pad();
    aAO.set(new Uint8Array(buf, o, n), vo); o += n; pad();
    const idx = m.i32 ? new Uint32Array(buf, o, n3) : new Uint16Array(buf, o, n3); o += n3 * (m.i32 ? 4 : 2); pad();
    const c = dequantise(q0, m.b, position, v3), cf = dequantise(q1, m.bf, positionF, v3); // centroids, for camera framing
    addNormals(position, idx, normal, v3, n); addNormals(positionF, idx, normalF, v3, n);
    for (let i = 0; i < n3; i++) index[io + i] = idx[i] + vo;
    aPart.fill(gid, vo, vo + n);
    shrink(position, v3, n, m.ax, c, aSh, aAxis);
    const p: PartInfo = { ...m, gid, vo, io, c, cf, r: Math.max(m.b[3] - m.b[0], m.b[4] - m.b[1], m.b[5] - m.b[2]) / 2 };
    vo += n; io += n3;
    return p;
  });
  return { parts, position, positionF, normal, normalF, normalQ: packNormals(normalF), aPart, aT, aAO, aAxis, aSh, index, ...boundingSphere(position, positionF) };
}

// Give each part its views into the merged arrays.
export function attachViews(d: PackData): MergedPack {
  for (const p of d.parts as DecodedPart[]) {
    const a = p.vo, b = a + p.nv;
    p.pm = d.position.subarray(a * 3, b * 3); p.pf = d.positionF.subarray(a * 3, b * 3);
    p.nm = d.normal.subarray(a * 3, b * 3); p.nfm = d.normalF.subarray(a * 3, b * 3);
    p.t = d.aT.subarray(a, b); p.ao = d.aAO.subarray(a, b);
  }
  return d as MergedPack;
}

// Unit vectors as normalised int16. The fourth value is padding: graphics cards want attributes on 4-byte boundaries.
export function packNormals(n: Float32Array): Int16Array {
  const o = new Int16Array(n.length / 3 * 4);
  for (let i = 0, j = 0; i < n.length; i += 3, j += 4) { o[j] = Math.round(n[i] * 32767); o[j + 1] = Math.round(n[i + 1] * 32767); o[j + 2] = Math.round(n[i + 2] * 32767); }
  return o;
}

// uint16 -> metres within bounds b; returns the mean of the stored (float32) positions
function dequantise(q: Uint16Array, b: PartMeta['b'], out: Float32Array, o: number): Vec3 {
  const x0 = b[0], y0 = b[1], z0 = b[2], dx = b[3] - x0, dy = b[4] - y0, dz = b[5] - z0, n = q.length;
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0, j = o; i < n; i += 3, j += 3) {
    out[j] = x0 + q[i] / 65535 * dx; out[j + 1] = y0 + q[i + 1] / 65535 * dy; out[j + 2] = z0 + q[i + 2] / 65535 * dz;
    cx += out[j]; cy += out[j + 1]; cz += out[j + 2];
  }
  return [cx / (n / 3), cy / (n / 3), cz / (n / 3)];
}

// Area-weighted vertex normals of one part (idx is part-local, o = its first float in p and n).
// Math.sqrt rather than the much slower Math.hypot: same float32 result on all packs, and exactly defined across browsers.
function addNormals(p: Float32Array, idx: Uint16Array | Uint32Array, n: Float32Array, o: number, nv: number) {
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3 + o, b = idx[i + 1] * 3 + o, c = idx[i + 2] * 3 + o;
    const ax = p[a], ay = p[a + 1], az = p[a + 2];
    const ux = p[b] - ax, uy = p[b + 1] - ay, uz = p[b + 2] - az;
    const vx = p[c] - ax, vy = p[c + 1] - ay, vz = p[c + 2] - az;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz; n[b] += nx; n[b + 1] += ny; n[b + 2] += nz; n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  for (let i = o, e = o + nv * 3; i < e; i += 3) { const x = n[i], y = n[i + 1], z = n[i + 2], l = Math.sqrt(x * x + y * y + z * z) || 1; n[i] = x / l; n[i + 1] = y / l; n[i + 2] = z / l; }
}

// Principal axis per vertex + inward displacement toward that axis (for ghost depth hull), never inverting
function shrink(p: Float32Array, o: number, nv: number, [ax, ay, az]: Vec3, [cx, cy, cz]: Vec3, aSh: Int8Array, aAxis: Int8Array) {
  const ix = Math.round(ax * 127), iy = Math.round(ay * 127), iz = Math.round(az * 127);
  for (let i = o, e = o + nv * 3; i < e; i += 3) {
    aAxis[i] = ix; aAxis[i + 1] = iy; aAxis[i + 2] = iz;
    const rx = p[i] - cx, ry = p[i + 1] - cy, rz = p[i + 2] - cz; const al = rx * ax + ry * ay + rz * az;
    const px = rx - al * ax, py = ry - al * ay, pz = rz - al * az; const L = Math.sqrt(px * px + py * py + pz * pz) || 1; const m = Math.min(0.024, 0.65 * L) / L / 0.025 * 127;
    aSh[i] = -px * m; aSh[i + 1] = -py * m; aSh[i + 2] = -pz * m;
  }
}

// Same result as three's computeBoundingSphere with one absolute morph target
function boundingSphere(p: Float32Array, pf: Float32Array): { center: Vec3; radius: number } {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const a of [p, pf]) for (let i = 0; i < a.length; i += 3) {
    const x = a[i], y = a[i + 1], z = a[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const cx = (x0 + x1) * 0.5, cy = (y0 + y1) * 0.5, cz = (z0 + z1) * 0.5; let r2 = 0;
  for (const a of [p, pf]) for (let i = 0; i < a.length; i += 3) { const x = cx - a[i], y = cy - a[i + 1], z = cz - a[i + 2], d = x * x + y * y + z * z; if (d > r2) r2 = d; }
  return { center: [cx, cy, cz], radius: Math.sqrt(r2) };
}
