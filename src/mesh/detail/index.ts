// What is drawn: made from the merged pack at load, off the main thread. The pack itself stays as it is, because lines, layers and
// measurements refer to its vertices. All of this is computed from the model; README says what that means for the anatomy.
import { SCALP } from './drape';
import { boneNames, attachmentCodes } from '../../muscle/anatomy';
import { depthOf, rowName } from '../../dissect-data';
import type { PartMeta, Vec3 } from '../../types';
import { addNormals, type PackData, type PartInfo } from '../merge';
import { Cloud } from './cloud';
import { distances, fibres, toRim, type Fibres } from './fibres';
import { evenRim, flatRim } from './rims';
import { Occupancy, type Room } from './occlusion';
import { refine, type Refined } from './refine';
import { smooth, topology, type Topology } from './topology';

export type { Room } from './occlusion';
export type PackKind = 'muscles' | 'bones';
export interface DrawnPart { gid: number; b: PartMeta['b']; bf: PartMeta['bf']; io: number; nf: number; fineIo: number; fineNf: number; edge: number } // edge: metres, about the length of its longer coarse edges
/** Vertex data of a pack, or of some of its parts, for the GPU: first the vertices of the pack, then the ones added by refine(). */
export interface Drawn {
  position: Float32Array; positionF: Float32Array;
  normal: Int16Array; normalF: Int16Array;     // 4 per vertex, w unused
  aPart: Float32Array;
  aFib: Int8Array;                             // xyz: direction of the fibres, w: a second layer of fibres crosses them
  aSky: Int8Array;                             // xyz: middle of the open directions, w: open share
  aTis: Uint8Array;                            // x: contact shade of the pack, y: tendon, z: cartilage or disc, w: towards the edge of the fascia of the lower back or the sole
  aSh: Int8Array;                              // inward shift for the ghosts' depth, w unused
  index: Uint32Array;                          // coarse triangles of all parts, then the fine ones
  parts: DrawnPart[]; center: Vec3; radius: number;
}
/** Vertices and part number of the bones, for the muscles worker. */
export interface BoneCloud { position: Float32Array; index: Uint32Array; of: Uint16Array; names: [name: string, side: string][] }
export const boneCloud = (d: PackData): BoneCloud => ({
  position: d.position.slice(), index: Uint32Array.from(d.index), of: Uint16Array.from(d.aPart, v => v - d.parts[0].gid), names: d.parts.map(p => [p.n, p.s]),
});

// Muscles that run into a separate tendon or sheet of the model: they turn pale towards it.
const RUNS_INTO: Record<string, RegExp> = {
  achilles: /^(gastrocnemius|soleus)$/, itb: /^(tfl|gluteMax)$/, tlf: /^(lat|extOblique|intOblique|transAbd|gluteMax)$/, lineaAlba: /^(extOblique|intOblique|transAbd)$/,
  galea: /^(frontalis|occipitalis|temporoparietalis)$/, patellarTendon: /^(rectusFem|vastLat|vastMed|vastInt)$/,
};
// Long muscles of the forearm and leg: no flesh below the first height, all flesh above the second (metres, limbs hanging down). The model paints
// no tendons, and where it draws them broad (the sheet in the palm, the extensors over the hand and foot) their width does not give them away.
const CORD: Record<string, [number, number]> = {
  palmaris: [0.93, 0.98], fds: [0.845, 0.885], fdp: [0.845, 0.885], fpl: [0.845, 0.88], fcr: [0.90, 0.95], fcu: [0.845, 0.87], wristExtensors: [0.87, 0.92], extDigitorum: [0.85, 0.89], thumbExt: [0.845, 0.87],
  tibAnt: [0.15, 0.20], ehl: [0.10, 0.14], extDigLong: [0.10, 0.15], fibularis: [0.10, 0.16], fdl: [0.09, 0.13], tibPost: [0.10, 0.14], fhl: [0.075, 0.10], plantaris: [0.385, 0.42],
  // by name, where one key holds muscles whose flesh ends at different heights
  'Extensor carpi radialis longus': [0.93, 0.98], 'Extensor carpi radialis brevis': [0.90, 0.95], 'Extensor indicis': [0.835, 0.86], 'Fibularis longus': [0.16, 0.22], 'Fibularis brevis': [0.08, 0.12], 'Fibularis tertius': [0.07, 0.10],
};
const cordOf = (p: PartInfo) => CORD[p.n] ?? CORD[p.k];
// The thinned-out triangles leave the thin tendons of the hand and foot torn and kinked: there the surface is smoothed (even()), by at most this many metres.
const THIN = new Set(['fds', 'fdp', 'fpl', 'extDigitorum', 'thumbExt', 'palmaris', 'extDigLong', 'ehl', 'fdl', 'fhl']), MOST = 0.0009;
// The broad ones among the sheets: strands of the sheet reach well into the muscle, so that its edge does not look cut out.
const BROAD = new Set(['tlf', 'itb', 'galea']);
const step = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const layerOf = (kind: PackKind) => (p: PartInfo) => kind === 'muscles' ? depthOf(p) : 5;
/** The space around a pack that is filled: the same for every piece of it. */
export function surroundings(kind: PackKind, { position, index, parts }: Shared, bones?: BoneCloud): Room {
  const layer = layerOf(kind);
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity], grow = (a: Float32Array) => { for (let i = 0; i < a.length; i++) { const k = i % 3; if (a[i] < lo[k]) lo[k] = a[i]; if (a[i] > hi[k]) hi[k] = a[i]; } };
  grow(position); if (bones) grow(bones.position);
  const room = new Occupancy(lo, hi);
  for (const p of parts) { const l = layer(p); for (let i = p.io; i < p.io + p.nf * 3; i += 3) room.stamp(position, index[i] * 3, index[i + 1] * 3, index[i + 2] * 3, l); }
  if (bones) for (let i = 0; i < bones.index.length; i += 3) room.stamp(bones.position, bones.index[i] * 3, bones.index[i + 1] * 3, bones.index[i + 2] * 3, 5);
  room.close(); return room.data;
}

/** What makeDrawn reads of a pack: less to copy to the workers. */
export type Shared = Pick<PackData, 'parts' | 'position' | 'positionF' | 'normal' | 'normalF' | 'aPart' | 'aAO' | 'aSh' | 'index' | 'center' | 'radius'>;
export const shared = ({ parts, position, positionF, normal, normalF, aPart, aAO, aSh, index, center, radius }: PackData): Shared => ({ parts, position, positionF, normal, normalF, aPart, aAO, aSh, index, center, radius });
export interface DrawnOptions { bones?: BoneCloud; from?: number; to?: number; fine?: boolean }
export const makeDrawn = (kind: PackKind, d: Shared, o: DrawnOptions = {}): Drawn => startDrawn(kind, d, o)(surroundings(kind, d, o.bones));
/** Parts from..to of the pack, so that several workers can share it. fine: with the vertices of refine(), which need twice the memory.
    The surroundings are only needed for the second half of the work, so that another worker can fill them in the meantime. */
export function startDrawn(kind: PackKind, d: Shared, { bones, from = 0, to = d.parts.length, fine = true }: DrawnOptions = {}): (room: Room) => Drawn {
  const muscles = kind === 'muscles', { index } = d, parts = d.parts.slice(from, to), layer = layerOf(kind);
  const v0 = parts[0].vo, v1 = parts[parts.length - 1].vo + parts[parts.length - 1].nv, i0 = parts[0].io, i1 = parts[parts.length - 1].io + parts[parts.length - 1].nf * 3, coarse = v1 - v0;
  const mine = (a: Float32Array) => { if (!muscles) return a; const out = new Float32Array(a.length); out.set(a.subarray(v0 * 3, v1 * 3), v0 * 3); return out; }; // a copy to change, filled only where these parts are
  const position = mine(d.position), positionF = mine(d.positionF), tops = parts.map(p => topology(index, p.io, p.nf, p.vo, p.nv));

  // ---- edges of flat muscles ----
  const rims = parts.map((p, k) => {
    const s = p.vo * 3, e = s + p.nv * 3; if (!muscles) return null; const n = d.normal.subarray(s, e), rim = flatRim(tops[k], n); if (!rim.includes(1)) return null; if (p.d === 1 || SCALP.test(p.k)) return rim;
    evenRim(tops[k], rim, n, position.subarray(s, e), positionF.subarray(s, e)); return rim;
  });
  // ---- thin tendons of the hand and foot: evened out below the flesh, with normals of their own ----
  const thin = parts.map((p, k) => {
    const cord = muscles && THIN.has(p.k) ? cordOf(p) : null; if (!cord) return null; const s = p.vo * 3, e = s + p.nv * 3, y = d.position.subarray(s, e), own = Uint32Array.from(tops[k].tri);
    return [position, positionF].map(q => {
      const at = q.subarray(s, e), to = at.slice(), n = new Float32Array(at.length); for (let r = 0; r < 4; r++) { smooth(tops[k], to, 3, 0.5, 1); smooth(tops[k], to, 3, -0.53, 1); } // there and back, so that a cord does not get thinner
      for (let v = 0; v < at.length; v += 3) { const w = 1 - step(cord[0], cord[1], y[v + 1]); if (!w) continue; const a = to[v] - at[v], b = to[v + 1] - at[v + 1], c = to[v + 2] - at[v + 2], l = w * Math.min(1, MOST / (Math.sqrt(a * a + b * b + c * c) + 1e-9)); at[v] += a * l; at[v + 1] += b * l; at[v + 2] += c * l; }
      addNormals(at, own, n, 0, p.nv); return n;
    });
  });
  const scalp = d.parts.find(p => p.k === 'galea');
  if (scalp) parts.forEach((p, k) => { // the thin muscles of the scalp sink into its sheet at their edge, so that they do not end in a step
    const rim = rims[k]; if (!rim || !SCALP.test(p.k) || p.k === 'occipitalis') return; const far = distances(tops[k], position.subarray(p.vo * 3, (p.vo + p.nv) * 3), rim, 0.007);
    for (const [q, b] of [[position, scalp.b], [positionF, scalp.bf]] as const) for (let v = 0, i = p.vo * 3; v < p.nv; v++, i += 3) {
      const s = SINK * (1 - step(0, 0.007, far[v])); if (!s) continue; const x = (b[0] + b[3]) / 2 - q[i], y = b[1] - q[i + 1], z = (b[2] + b[5]) / 2 - q[i + 2], l = s / Math.sqrt(x * x + y * y + z * z); q[i] += x * l; q[i + 1] += y * l; q[i + 2] += z * l;
    }
  });

  parts.forEach((p, k) => { // the boxes decide what is off screen
    if (!muscles || !(rims[k] || thin[k])) return; const box = (q: Float32Array): PartMeta['b'] => { const b: PartMeta['b'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = p.vo * 3, e = i + p.nv * 3; i < e; i++) { const c = i % 3; if (q[i] < b[c]) b[c] = q[i]; if (q[i] > b[c + 3]) b[c + 3] = q[i]; } return b; };
    parts[k] = { ...p, b: box(position), bf: box(positionF) };
  });

  // ---- normals: a little smoother than the thinned-out triangles give them ----
  const soften = (n: Float32Array, form: 0 | 1) => {
    const out = new Float32Array(n.length);
    parts.forEach((p, k) => {
      const a = p.vo * 3, own = thin[k]?.[form] ?? n.subarray(a, a + p.nv * 3), m = own.slice(); smooth(tops[k], m, 3, 0.5, kind === 'muscles' ? 3 : 2);
      for (let i = 0; i < m.length; i += 3) { const l = Math.sqrt(m[i] * m[i] + m[i + 1] * m[i + 1] + m[i + 2] * m[i + 2]), from = l > 0.35 ? m : own, s = l > 0.35 ? 1 / l : 1; for (let c = 0; c < 3; c++) out[a + i + c] = from[i + c] * s; if (from === own && Math.abs(own[i]) + Math.abs(own[i + 1]) + Math.abs(own[i + 2]) < 0.1) out[a + i + 1] = 1; } // a corner of nothing but folded triangles has no direction
    });
    return out;
  };
  const normal = soften(d.normal, 0), normalF = soften(d.normalF, 1);

  // ---- fibres and tendons ----
  const course: (Fibres | null)[] = parts.map(() => null);
  if (kind === 'muscles' && bones) {
    const cloud = new Cloud(bones.position, bones.of), sheets = d.parts.filter(p => p.k in RUNS_INTO), sheetOf = new Uint16Array(sheets.reduce((s, p) => s + p.nv, 0)), sheetAt = new Float32Array(sheetOf.length * 3); let o = 0;
    sheets.forEach((p, i) => { sheetOf.fill(i, o, o + p.nv); sheetAt.set(d.position.subarray(p.vo * 3, (p.vo + p.nv) * 3), o * 3); o += p.nv; });
    const sheet = new Cloud(sheetAt, sheetOf);
    const hold = (codes: string, side: string) => { // the bones of one end, on the side of the muscle
      const names = new Set(boneNames(codes).map(b => b.name)), out = new Uint8Array(bones.names.length); let any = false;
      bones.names.forEach(([n, s], i) => { if (names.has(n) && (s === 'C' || side === 'C' || s === side)) { out[i] = 1; any = true; } }); return any ? out : null;
    };
    parts.forEach((p, k) => {
      const name = rowName(p.n), codes = attachmentCodes(name), at = position.subarray(p.vo * 3, (p.vo + p.nv) * 3);
      const f = course[k] = fibres(tops[k], at, p, name, { bones: cloud, start: codes && hold(codes[0], p.s), end: codes && hold(codes[1], p.s) }), g = f.dir;
      for (let i = 0, j = p.vo * 3; i < g.length; i += 3, j += 3) { const s = g[i] * normal[j] + g[i + 1] * normal[j + 1] + g[i + 2] * normal[j + 2], x = g[i] - s * normal[j], y = g[i + 1] - s * normal[j + 1], z = g[i + 2] - s * normal[j + 2], h = Math.sqrt(x * x + y * y + z * z), l = Math.min(1, h * 2.2) / (h + 1e-6); g[i] = x * l; g[i + 1] = y * l; g[i + 2] = z * l; } // flat on the surface; short where the fibres run into it, there the shader shows no strands
      if (p.d === 1) { f.tendon.fill(1); return; }
      const cord = cordOf(p); if (cord) for (let v = 0; v < p.nv; v++) f.tendon[v] = Math.max(f.tendon[v], 1 - step(cord[0], cord[1], at[v * 3 + 1]));
      const edge = rims[k], wide = Math.min(0.007, 0.05 * Math.max(p.b[3] - p.b[0], p.b[4] - p.b[1], p.b[5] - p.b[2])), held = edge && codes && !SCALP.test(p.k) && [hold(codes[0], p.s), hold(codes[1], p.s)];
      if (edge && held && (held[0] || held[1])) { // the fleshy edge of a flat muscle takes hold of its bone with short tendon fibres
        const far = distances(tops[k], at, edge, wide), both = Uint8Array.from(bones.names, (_, i) => (held[0]?.[i] ?? 0) | (held[1]?.[i] ?? 0));
        for (let v = 0, i = 0; v < p.nv; v++, i += 3) if (far[v] < wide) f.tendon[v] = Math.max(f.tendon[v], 0.85 * (1 - step(0.0005, wide, far[v])) * (1 - step(0.004, 0.010, cloud.near(at[i], at[i + 1], at[i + 2], 0.010, both))));
      }
      if (SCALP.test(p.k) && p.k !== 'occipitalis') { const rim = toRim(tops[k], at, d.normal.subarray(p.vo * 3, (p.vo + p.nv) * 3)); for (let v = 0; v < p.nv; v++) f.tendon[v] = Math.max(f.tendon[v], 0.8 * (1 - step(0.001, 0.008, rim[v]))); } // thin all around, so that it does not look cut out of the scalp sheet
      for (const broad of [false, true]) {
        const into = Uint8Array.from(sheets, x => +(RUNS_INTO[x.k].test(p.k) && (x.s === 'C' || x.s === p.s) && BROAD.has(x.k) === broad)); if (!into.includes(1)) continue;
        const reach = Math.min(broad ? 0.032 : 0.022, 0.22 * Math.max(p.b[3] - p.b[0], p.b[4] - p.b[1], p.b[5] - p.b[2])), full = broad ? 0.004 : 0.001; // full: about half the distance between the points of a sheet
        for (let v = 0, i = 0; v < p.nv; v++, i += 3) f.tendon[v] = Math.max(f.tendon[v], 1 - step(full, reach, sheet.near(at[i], at[i + 1], at[i + 2], reach, into)));
      }
      smooth(tops[k], f.tendon, 1, 0.5, 1);
    });
  }

  // ---- the vertices between the vertices ----
  const cut: Refined[] = parts.map((p, k) => { if (!fine) return { a: NONE, b: NONE, bow: NO, bowF: NO, tri: NONE }; const s = p.vo * 3, e = s + p.nv * 3; return refine(tops[k], position.subarray(s, e), normal.subarray(s, e), positionF.subarray(s, e), normalF.subarray(s, e)); });
  return room => {
    // ---- surroundings ----
    const space = new Occupancy(room.lo, room.hi, room.grids), look = new Float32Array(d.aPart.length * 4);
    parts.forEach((p, k) => {
      const l = layer(p); for (let v = p.vo, i = v * 3; v < p.vo + p.nv; v++, i += 3) space.look(position[i], position[i + 1], position[i + 2], normal[i], normal[i + 1], normal[i + 2], l, look, v * 4);
      smooth(tops[k], look.subarray(p.vo * 4, (p.vo + p.nv) * 4), 4, 0.5, 2);
      if (muscles && (p.k === 'galea' || SCALP.test(p.k)) && scalp) for (const [n, q, b] of [[normalF, positionF, scalp.bf], [normal, position, scalp.b]] as const) for (let v = p.vo, i = v * 3; v < p.vo + p.nv; v++, i += 3) { // nothing lies over the scalp: the insides that show in the tears of its sheets are lit like the outside, not black
        const x = q[i] - (b[0] + b[3]) / 2, y = q[i + 1] - b[1], z = q[i + 2] - (b[2] + b[5]) / 2, l = 1 / Math.sqrt(x * x + y * y + z * z), s = (n[i] * x + n[i + 1] * y + n[i + 2] * z) * l;
        if (s < 0) { n[i] -= 2 * s * x * l; n[i + 1] -= 2 * s * y * l; n[i + 2] -= 2 * s * z * l; } if (n === normal) { look[v * 4] = x * l; look[v * 4 + 1] = y * l; look[v * 4 + 2] = z * l; look[v * 4 + 3] = Math.max(look[v * 4 + 3], 0.8); }
      }
    });

    const nv = cut.reduce((s, c) => s + c.a.length, coarse), ni = cut.reduce((s, c) => s + c.tri.length, i1 - i0);
    const out: Drawn = {
      position: new Float32Array(nv * 3), positionF: new Float32Array(nv * 3), normal: new Int16Array(nv * 4), normalF: new Int16Array(nv * 4), aPart: new Float32Array(nv),
      aFib: new Int8Array(nv * 4), aSky: new Int8Array(nv * 4), aTis: new Uint8Array(nv * 4), aSh: new Int8Array(nv * 4), index: new Uint32Array(ni), parts: [], center: d.center, radius: d.radius,
    };
    out.position.set(position.subarray(v0 * 3, v1 * 3)); out.positionF.set(positionF.subarray(v0 * 3, v1 * 3)); out.aPart.set(d.aPart.subarray(v0, v1));
    for (let i = i0; i < i1; i++) out.index[i - i0] = index[i] - v0;
    for (let v = v0, i = v0 * 3, j = 0, l = v0 * 4; v < v1; v++, i += 3, j += 4, l += 4) {
      for (let c = 0; c < 3; c++) { out.normal[j + c] = Math.round(normal[i + c] * 32767); out.normalF[j + c] = Math.round(normalF[i + c] * 32767); out.aSh[j + c] = d.aSh[i + c]; out.aSky[j + c] = Math.round(look[l + c] * 127); }
      out.aSky[j + 3] = Math.round(look[l + 3] * 127); out.aTis[j] = d.aAO[v];
    }
    let w = coarse, io = i1 - i0;
    parts.forEach((p, k) => {
      const f = course[k];
      const soft = kind === 'bones' && /cartilage|disk/i.test(p.n) ? 255 : 0;
      const vo = p.vo - v0;
      for (let v = 0, j = vo * 4; v < p.nv; v++, j += 4) {
        if (f) { for (let c = 0; c < 3; c++) out.aFib[j + c] = Math.round(f.dir[v * 3 + c] * 127); out.aFib[j + 3] = p.k === 'tlf' ? 127 : 0; out.aTis[j + 1] = Math.round(f.tendon[v] * 255); }
        out.aTis[j + 2] = soft;
      }
      if (p.k === 'tlf' || p.k === 'plantarFascia') { const a = p.vo * 3, b = a + p.nv * 3, rim = toRim(tops[k], position.subarray(a, b), d.normal.subarray(a, b)); for (let v = 0; v < p.nv; v++) out.aTis[(vo + v) * 4 + 3] = Math.round(255 * Math.max(0, 1 - rim[v] / FRAY)); }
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
  };
}

const FRAY = 0.010; // metres over which the edge of the thoracolumbar and the plantar fascia thins out into what is next to it (materials.ts)
const SINK = 0.0007; // metres that the edge of a scalp muscle lies below its middle
const NONE = new Uint32Array(0), NO = new Float32Array(0);
function edgeLength({ ne, ea, eb }: Topology, p: Float32Array, vo: number): number {
  let s = 0; for (let e = 0; e < ne; e++) { const a = (ea[e] + vo) * 3, b = (eb[e] + vo) * 3; s += (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2; }
  return ne ? Math.sqrt(s / ne) : 0;
}
