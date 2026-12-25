import type { PartMeta } from '../types';
import type { RawPack } from './decode';

// Undoes tools/pack-bin.mjs (format 'BMP2'). The packer imports this file too: it shares the predictors and checks every pack it writes.
//
//   'BMP2' | uint32 length of the whole file | uint32 length of the metadata JSON | uint32 length per stream | JSON | streams
//
// A stream runs through all parts and holds one kind of byte, which is what gzip and brotli need. Per part:
// - Triangles: one byte each, high nibble = which recent edge it shares (15 = none), low nibble = its third corner
//   (0 = a vertex not used before, 1..14 = one of the last corners, 15 = an older vertex: FAR, or REF when it is out of FAR's reach).
// - Vertices, in the order the triangles first use them: number (ID), male (M) and female (F) position and occlusion (AO),
//   each as the difference from a guess made from the neighbouring triangle. T, in vertex order: difference from the
//   projection on the principal axis. 16-bit differences are zigzag coded with their low and high bytes apart.
export const MAGIC = 'BMP2', HEAD = 12;
export const STREAMS = ['TRI', 'FAR', 'ID0', 'ID1', 'REF0', 'REF1', 'MX0', 'MX1', 'MY0', 'MY1', 'MZ0', 'MZ1', 'FX0', 'FX1', 'FY0', 'FY1', 'FZ0', 'FZ1', 'AO', 'T', 'TK'] as const;

// x * x and not x ** 2, which engines may round differently
export function guessWeights({ b }: PartMeta): number[] { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return [x * x, y * y, z * z]; }

// Writes a guess for the female position of vertex v into out at o: male position + shift. The shift is extended linearly from
// triangle a, b, d, using the place of v relative to it on the male. a, b, d, v, o are vertex numbers times 3, w: guessWeights.
// Only + - * / so every engine agrees. 1048576 = 16 * 65536 drops out in the uint16 and keeps the sum positive, so that `| 0` rounds to nearest.
export function guessFemale(m: Uint16Array, f: Uint16Array, a: number, b: number, d: number, v: number, w0: number, w1: number, w2: number, out: Uint16Array, o: number) {
  const ax = m[a], ay = m[a + 1], az = m[a + 2], bx = m[b], by = m[b + 1], bz = m[b + 2], dx = m[d], dy = m[d + 1], dz = m[d + 2], x = m[v], y = m[v + 1], z = m[v + 2];
  const px = (bx - ax) * w0, py = (by - ay) * w1, pz = (bz - az) * w2, qx = (dx - ax) * w0, qy = (dy - ay) * w1, qz = (dz - az) * w2;
  const pp = px * (bx - ax) + py * (by - ay) + pz * (bz - az), pq = px * (dx - ax) + py * (dy - ay) + pz * (dz - az), qq = qx * (dx - ax) + qy * (dy - ay) + qz * (dz - az);
  const vp = px * (x - ax) + py * (y - ay) + pz * (z - az), vq = qx * (x - ax) + qy * (y - ay) + qz * (z - az), det = pp * qq - pq * pq;
  let s = 0, t = 0;
  if (det > 1e-3 * pp * qq) { const k = 1 / det; s = (vp * qq - vq * pq) * k; t = (vq * pp - vp * pq) * k; } else if (pp > 0) s = vp / pp;
  if (!(s < 8 && s > -8 && t < 8 && t > -8)) s = t = 0;
  const gx = f[a] - ax, gy = f[a + 1] - ay, gz = f[a + 2] - az;
  out[o] = x + (gx + s * (f[b] - bx - gx) + t * (f[d] - dx - gx) + 1048576.5 | 0);
  out[o + 1] = y + (gy + s * (f[b + 1] - by - gy) + t * (f[d + 1] - dy - gy) + 1048576.5 | 0);
  out[o + 2] = z + (gz + s * (f[b + 2] - bz - gz) + t * (f[d + 2] - dz - gz) + 1048576.5 | 0);
}

// t is mostly the place along the principal axis. kind: 0 = no guess, 1 = along the axis, 2 = against it
export function guessT(m: Uint16Array, meta: PartMeta, kind: number, out: Uint8Array) {
  if (!kind) { out.fill(0); return; }
  const n = out.length, { b, ax } = meta, sign = kind === 1 ? 1 : -1, x = (b[3] - b[0]) * ax[0] * sign, y = (b[4] - b[1]) * ax[1] * sign, z = (b[5] - b[2]) * ax[2] * sign;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n * 3; i += 3) { const s = m[i] * x + m[i + 1] * y + m[i + 2] * z; if (s < lo) lo = s; if (s > hi) hi = s; }
  const k = hi > lo ? 255 / (hi - lo) : 0;
  for (let i = 0, j = 0; i < n; i++, j += 3) out[i] = (m[j] * x + m[j + 1] * y + m[j + 2] * z - lo) * k + 0.5 | 0;
}

export function unpack(all: Uint8Array<ArrayBuffer>): RawPack {
  const view = new DataView(all.buffer, all.byteOffset, all.byteLength), jsonAt = HEAD + STREAMS.length * 4; let o = jsonAt + view.getUint32(8, true);
  const meta: PartMeta[] = JSON.parse(new TextDecoder().decode(all.subarray(jsonAt, o)));
  const [TRI, FAR, ID0, ID1, REF0, REF1, MX0, MX1, MY0, MY1, MZ0, MZ1, FX0, FX1, FY0, FY1, FZ0, FZ1, AO, T, TK] = STREAMS.map((_, i) => all.subarray(o, o += view.getUint32(HEAD + i * 4, true)));
  if (o !== all.length) throw new Error('Mesh pack is damaged.');
  // same layout as the inflated JSON packs
  let size = 0; const pad = (x: number) => (x + 3) & ~3; for (const m of meta) size += m.nv * 12 + pad(m.nv) * 2 + pad(m.nf * 6);
  const buf = new ArrayBuffer(size); let at = 0, tri = 0, far = 0, id = 0, ref = 0, t0 = 0;
  const ea = new Int32Array(16), eb = new Int32Array(16), ed = new Int32Array(16), recent = new Int32Array(16), used = new Int32Array(256); // rings
  const from = new Uint16Array(meta.reduce((s, m) => Math.max(s, m.nv), 0) * 4); // per new vertex: its number and the triangle to guess from
  meta.forEach((part, k) => {
    const n = part.nv, m = new Uint16Array(buf, at, n * 3), f = new Uint16Array(buf, at + n * 6, n * 3), t = new Uint8Array(buf, at + n * 12, n), ao = new Uint8Array(buf, at + n * 12 + pad(n), n);
    const idx = new Uint16Array(buf, at + n * 12 + pad(n) * 2, part.nf * 3); at += n * 12 + pad(n) * 2 + pad(part.nf * 6);

    // triangles. e, r, u: write positions in the rings; last: newest vertex
    let e = 0, r = 0, u = 0, last = -1;
    for (let i = 0; i < idx.length; i += 3) {
      let a = 0, b = 0, c = 0, code = TRI[tri++], j = 2, ga = last, gb = last, gd = last, near = last + 1; const fresh = code >= 240;
      if (fresh) { j = 0; code = (code & 15) << 8 | TRI[tri++]; } else { const g = e - 1 - (code >> 4) & 15; near = ga = a = ea[g]; gb = b = eb[g]; gd = ed[g]; }
      for (; j < 3; j++) { // corners not known from a shared edge
        const q = code >> (8 - j * 4) & 15; let v: number;
        if (q === 0) {
          const z = ID0[id + u] | ID1[id + u] << 8, o = u * 4; v = near + (z >>> 1 ^ -(z & 1)) & 65535;
          if (last < 0) ga = gb = gd = v; // first of the part: guesses from itself, still 0
          from[o] = v; from[o + 1] = ga; from[o + 2] = gb; from[o + 3] = gd; used[u++ & 255] = last = v;
        } else if (q < 15) v = recent[r - q & 15];
        else { const g = FAR[far++]; if (g < 255) v = used[u - 1 - g & 255]; else { const z = REF0[ref] | REF1[ref++] << 8; v = last + (z >>> 1 ^ -(z & 1)) & 65535; } }
        recent[r++ & 15] = v;
        if (j === 2) c = v; else if (j === 1) gb = b = v; else near = ga = gb = gd = a = v;
      }
      idx[i] = a; idx[i + 1] = b; idx[i + 2] = c;
      // remember the edges; the neighbour across an edge runs through it the other way round
      if (fresh) { ea[e & 15] = b; eb[e & 15] = a; ed[e++ & 15] = c; }
      ea[e & 15] = a; eb[e & 15] = c; ed[e++ & 15] = b; ea[e & 15] = c; eb[e & 15] = b; ed[e++ & 15] = a;
    }
    if (u !== n) throw new Error('Mesh pack is damaged.');

    // vertices
    const [w0, w1, w2] = guessWeights(part);
    for (let i = id, o = 0; o < n * 4; i++, o += 4) {
      const v = from[o], a = from[o + 1], b = from[o + 2], d = from[o + 3], V = v * 3, A = a * 3, B = b * 3, D = d * 3;
      let z = MX0[i] | MX1[i] << 8; m[V] = (3 * (m[A] + m[B]) - 2 * m[D] >> 2) + (z >>> 1 ^ -(z & 1));
      z = MY0[i] | MY1[i] << 8; m[V + 1] = (3 * (m[A + 1] + m[B + 1]) - 2 * m[D + 1] >> 2) + (z >>> 1 ^ -(z & 1));
      z = MZ0[i] | MZ1[i] << 8; m[V + 2] = (3 * (m[A + 2] + m[B + 2]) - 2 * m[D + 2] >> 2) + (z >>> 1 ^ -(z & 1));
      guessFemale(m, f, A, B, D, V, w0, w1, w2, f, V);
      z = FX0[i] | FX1[i] << 8; f[V] += z >>> 1 ^ -(z & 1); z = FY0[i] | FY1[i] << 8; f[V + 1] += z >>> 1 ^ -(z & 1); z = FZ0[i] | FZ1[i] << 8; f[V + 2] += z >>> 1 ^ -(z & 1);
      ao[v] = (ao[a] + ao[b] >> 1) + AO[i];
    }
    id += n;
    guessT(m, part, TK[k], t); for (let i = 0; i < n; i++) t[i] += T[t0++];
  });
  return { meta, buf, base: 0 };
}
