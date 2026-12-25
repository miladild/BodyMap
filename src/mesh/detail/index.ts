// What is drawn: made from the merged pack at load, off the main thread. The pack itself stays as it is, because lines, layers and
// measurements refer to its vertices. All of this is computed from the model; README says what that means for the anatomy.
import { boneNames, attachmentCodes } from '../../muscle/anatomy';
import { depthOf, rowName } from '../../dissect-data';
import type { PartMeta, Vec3 } from '../../types';
import type { PackData, PartInfo } from '../merge';
import { Cloud } from './cloud';
import { fibres, type Fibres } from './fibres';
import { Occupancy } from './occlusion';
import { refine, type Refined } from './refine';
import { smooth, topology, type Topology } from './topology';

export type PackKind = 'skin' | 'muscles' | 'bones';
export interface DrawnPart { gid: number; b: PartMeta['b']; bf: PartMeta['bf']; io: number; nf: number; fineIo: number; fineNf: number; edge: number } // edge: metres, about the length of its longer coarse edges
/** Vertex data of a pack, or of some of its parts, for the GPU: first the vertices of the pack, then the ones added by refine(). */
export interface Drawn {
  position: Float32Array; positionF: Float32Array;
  normal: Int16Array; normalF: Int16Array;     // 4 per vertex, w unused
  aPart: Float32Array;
  aFib: Int16Array;                            // xyz: where the fibre crosses the belly (from the mean of the part), w: way along the fibre, both / FIB metres
  aSky: Int8Array;                             // xyz: middle of the open directions, w: open share
  aTis: Uint8Array;                            // x: contact shade of the pack, y: tendon, z: cartilage or disc, w: unused
  aSh: Int8Array;                              // inward shift for the ghosts' depth, w unused
  index: Uint32Array;                          // coarse triangles of all parts, then the fine ones
  parts: DrawnPart[]; center: Vec3; radius: number;
}
export const FIB = 0.6;
/** Vertices and part number of the bones, for the muscles worker. */
export interface BoneCloud { position: Float32Array; index: Uint32Array; of: Uint16Array; names: [name: string, side: string][] }
export const boneCloud = (d: PackData): BoneCloud => ({
  position: d.position.slice(), index: Uint32Array.from(d.index), of: Uint16Array.from(d.aPart, v => v - d.parts[0].gid), names: d.parts.map(p => [p.n, p.s]),
});

// Muscles that run into a separate tendon or sheet of the model: they turn pale towards it.
const RUNS_INTO: Record<string, RegExp> = {
  achilles: /^(gastrocnemius|soleus)$/, itb: /^(tfl|gluteMax)$/, tlf: /^(lat|intOblique|transAbd|gluteMax)$/, lineaAlba: /^(extOblique|intOblique|transAbd)$/,
  galea: /^(frontalis|occipitalis|temporoparietalis)$/, patellarTendon: /^(rectusFem|vastLat|vastMed|vastInt)$/,
};
const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const rooms = new WeakMap<Shared, Occupancy>(); // the same for every piece of a pack
function surroundings({ position, index, parts }: Shared, bones: BoneCloud | undefined, layer: (p: PartInfo) => number): Occupancy {
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity], grow = (a: Float32Array) => { for (let i = 0; i < a.length; i++) { const k = i % 3; if (a[i] < lo[k]) lo[k] = a[i]; if (a[i] > hi[k]) hi[k] = a[i]; } };
  grow(position); if (bones) grow(bones.position);
  const room = new Occupancy(lo, hi);
  for (const p of parts) { const l = layer(p); for (let i = p.io; i < p.io + p.nf * 3; i += 3) room.stamp(position, index[i] * 3, index[i + 1] * 3, index[i + 2] * 3, l); }
  if (bones) for (let i = 0; i < bones.index.length; i += 3) room.stamp(bones.position, bones.index[i] * 3, bones.index[i + 1] * 3, bones.index[i + 2] * 3, 5);
  room.close(); return room;
}

/** What makeDrawn reads of a pack: less to copy to the workers. */
export type Shared = Pick<PackData, 'parts' | 'position' | 'positionF' | 'normal' | 'normalF' | 'aPart' | 'aAO' | 'aSh' | 'index' | 'center' | 'radius'>;
export const shared = ({ parts, position, positionF, normal, normalF, aPart, aAO, aSh, index, center, radius }: PackData): Shared => ({ parts, position, positionF, normal, normalF, aPart, aAO, aSh, index, center, radius });
/** Parts from..to of the pack, so that several workers can share it. fine: with the vertices of refine(), which need twice the memory. */
export function makeDrawn(kind: PackKind, d: Shared, { bones, from = 0, to = d.parts.length, fine = true }: { bones?: BoneCloud; from?: number; to?: number; fine?: boolean } = {}): Drawn {
  const { position, positionF, index } = d, parts = d.parts.slice(from, to), layer = (p: PartInfo) => kind === 'muscles' ? depthOf(p) : 5;
  const v0 = parts[0].vo, v1 = parts[parts.length - 1].vo + parts[parts.length - 1].nv, i0 = parts[0].io, i1 = parts[parts.length - 1].io + parts[parts.length - 1].nf * 3, coarse = v1 - v0;
  const tops = parts.map(p => topology(index, p.io, p.nf, p.vo, p.nv));

  // ---- normals: a little smoother than the thinned-out triangles give them ----
  const soften = (n: Float32Array) => {
    const out = new Float32Array(n.length);
    parts.forEach((p, k) => {
      const a = p.vo * 3, own = n.subarray(a, a + p.nv * 3), m = own.slice(); smooth(tops[k], m, 3, 0.5, kind === 'muscles' ? 3 : 2);
      for (let i = 0; i < m.length; i += 3) { const l = Math.sqrt(m[i] * m[i] + m[i + 1] * m[i + 1] + m[i + 2] * m[i + 2]), from = l > 0.35 ? m : own, s = l > 0.35 ? 1 / l : 1; for (let c = 0; c < 3; c++) out[a + i + c] = from[i + c] * s; if (from === own && Math.abs(own[i]) + Math.abs(own[i + 1]) + Math.abs(own[i + 2]) < 0.1) out[a + i + 1] = 1; } // a corner of nothing but folded triangles has no direction
    });
    return out;
  };
  const normal = soften(d.normal), normalF = soften(d.normalF);

  // ---- surroundings ----
  let room = rooms.get(d); if (!room) rooms.set(d, room = surroundings(d, bones, layer));
  const look = new Float32Array(d.aPart.length * 4);
  parts.forEach((p, k) => {
    const l = layer(p); for (let v = p.vo, i = v * 3; v < p.vo + p.nv; v++, i += 3) room!.look(position[i], position[i + 1], position[i + 2], normal[i], normal[i + 1], normal[i + 2], l, look, v * 4);
    smooth(tops[k], look.subarray(p.vo * 4, (p.vo + p.nv) * 4), 4, 0.5, 2);
  });

  // ---- fibres and tendons ----
  const course: (Fibres | null)[] = parts.map(() => null);
  if (kind === 'muscles' && bones) {
    const cloud = new Cloud(bones.position, bones.of), sheets = d.parts.filter(p => p.k in RUNS_INTO), sheetOf = new Uint16Array(sheets.reduce((s, p) => s + p.nv, 0)), sheetAt = new Float32Array(sheetOf.length * 3); let o = 0;
    sheets.forEach((p, i) => { sheetOf.fill(i, o, o + p.nv); sheetAt.set(position.subarray(p.vo * 3, (p.vo + p.nv) * 3), o * 3); o += p.nv; });
    const sheet = new Cloud(sheetAt, sheetOf);
    const hold = (codes: string, side: string) => { // the bones of one end, on the side of the muscle
      const names = new Set(boneNames(codes).map(b => b.name)), out = new Uint8Array(bones.names.length); let any = false;
      bones.names.forEach(([n, s], i) => { if (names.has(n) && (s === 'C' || side === 'C' || s === side)) { out[i] = 1; any = true; } }); return any ? out : null;
    };
    parts.forEach((p, k) => {
      const name = rowName(p.n), codes = attachmentCodes(name), at = position.subarray(p.vo * 3, (p.vo + p.nv) * 3);
      const f = course[k] = fibres(tops[k], at, p, name, { bones: cloud, start: codes && hold(codes[0], p.s), end: codes && hold(codes[1], p.s) });
      if (p.d === 1) { f.tendon.fill(1); return; }
      const into = Uint8Array.from(sheets, x => +(RUNS_INTO[x.k].test(p.k) && (x.s === 'C' || x.s === p.s)));
      const reach = Math.min(0.02, 0.18 * Math.max(p.b[3] - p.b[0], p.b[4] - p.b[1], p.b[5] - p.b[2]));
      if (into.includes(1)) for (let v = 0, i = 0; v < p.nv; v++, i += 3) f.tendon[v] = Math.max(f.tendon[v], 0.95 * (1 - step(0.002, reach, sheet.near(at[i], at[i + 1], at[i + 2], reach, into))));
      smooth(tops[k], f.tendon, 1, 0.5, 1);
    });
  }

  // ---- write the vertices, then those between them ----
  const cut: Refined[] = parts.map((p, k) => { if (!fine) return { a: NONE, b: NONE, bow: NO, bowF: NO, tri: NONE }; const s = p.vo * 3, e = s + p.nv * 3; return refine(tops[k], position.subarray(s, e), normal.subarray(s, e), positionF.subarray(s, e), normalF.subarray(s, e)); });
  const nv = cut.reduce((s, c) => s + c.a.length, coarse), ni = cut.reduce((s, c) => s + c.tri.length, i1 - i0);
  const out: Drawn = {
    position: new Float32Array(nv * 3), positionF: new Float32Array(nv * 3), normal: new Int16Array(nv * 4), normalF: new Int16Array(nv * 4), aPart: new Float32Array(nv),
    aFib: new Int16Array(nv * 4), aSky: new Int8Array(nv * 4), aTis: new Uint8Array(nv * 4), aSh: new Int8Array(nv * 4), index: new Uint32Array(ni), parts: [], center: d.center, radius: d.radius,
  };
  out.position.set(position.subarray(v0 * 3, v1 * 3)); out.positionF.set(positionF.subarray(v0 * 3, v1 * 3)); out.aPart.set(d.aPart.subarray(v0, v1));
  for (let i = i0; i < i1; i++) out.index[i - i0] = index[i] - v0;
  for (let v = v0, i = v0 * 3, j = 0, l = v0 * 4; v < v1; v++, i += 3, j += 4, l += 4) {
    for (let c = 0; c < 3; c++) { out.normal[j + c] = Math.round(normal[i + c] * 32767); out.normalF[j + c] = Math.round(normalF[i + c] * 32767); out.aSh[j + c] = d.aSh[i + c]; out.aSky[j + c] = Math.round(look[l + c] * 127); }
    out.aSky[j + 3] = Math.round(look[l + 3] * 127); out.aTis[j] = d.aAO[v];
  }
  let w = coarse, io = i1 - i0;
  parts.forEach((p, k) => {
    const f = course[k], mid = (c: number) => { let s = 0; if (f) for (let i = c; i < f.q.length; i += 3) s += f.q[i]; return s / p.nv; }, cx = mid(0), cy = mid(1), cz = mid(2), unit = (x: number) => Math.max(-32767, Math.min(32767, Math.round(x / FIB * 32767)));
    const soft = kind === 'bones' && /cartilage|disk/i.test(p.n) ? 255 : 0;
    const vo = p.vo - v0;
    for (let v = 0, j = vo * 4; v < p.nv; v++, j += 4) {
      if (f) { out.aFib[j] = unit(f.q[v * 3] - cx); out.aFib[j + 1] = unit(f.q[v * 3 + 1] - cy); out.aFib[j + 2] = unit(f.q[v * 3 + 2] - cz); out.aFib[j + 3] = unit(f.s[v]); out.aTis[j + 1] = Math.round(f.tendon[v] * 255); }
      out.aTis[j + 2] = soft;
    }
    const { a, b, bow, bowF, tri } = cut[k], base = w, half = (arr: Int16Array | Int8Array | Uint8Array, A: number, B: number, o: number) => { for (let c = 0; c < 4; c++) arr[o + c] = (arr[A + c] + arr[B + c]) / 2; };
    for (let i = 0; i < a.length; i++, w++) {
      const A = a[i] + p.vo, B = b[i] + p.vo;
      for (let c = 0; c < 3; c++) { out.position[w * 3 + c] = (position[A * 3 + c] + position[B * 3 + c]) / 2 + bow[i * 3 + c]; out.positionF[w * 3 + c] = (positionF[A * 3 + c] + positionF[B * 3 + c]) / 2 + bowF[i * 3 + c]; }
      out.aPart[w] = p.gid; for (const arr of [out.normal, out.normalF, out.aFib, out.aSky, out.aTis, out.aSh]) half(arr, (A - v0) * 4, (B - v0) * 4, w * 4); // the shaders normalise
      for (const n of [out.normal, out.normalF]) { const o = w * 4, from = (A - v0) * 4; if (Math.abs(n[o]) + Math.abs(n[o + 1]) + Math.abs(n[o + 2]) < 6000) for (let c = 0; c < 3; c++) n[o + c] = n[from + c]; } // on a sharp rim the two sides cancel out
    }
    for (let i = 0; i < tri.length; i++) out.index[io + i] = tri[i] < p.nv ? tri[i] + vo : tri[i] - p.nv + base;
    out.parts.push({ gid: p.gid, b: p.b, bf: p.bf, io: p.io - i0, nf: p.nf, fineIo: io, fineNf: tri.length / 3, edge: edgeLength(tops[k], position, p.vo) }); io += tri.length;
  });
  return out;
}

const NONE = new Uint32Array(0), NO = new Float32Array(0);
function edgeLength({ ne, ea, eb }: Topology, p: Float32Array, vo: number): number {
  let s = 0; for (let e = 0; e < ne; e++) { const a = (ea[e] + vo) * 3, b = (eb[e] + vo) * 3; s += (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2; }
  return ne ? Math.sqrt(s / ne) : 0;
}
