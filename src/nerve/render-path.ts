// Nerve courses (src/nerve/courses-*.json) as tubes. Pure typed-array code, so node can check it. The courses are schematic: this file only
// rounds them off, gives them a taper, lets every branch leave its trunk smoothly and ends a branch in its muscle with a small knob, which is a
// mark and not anatomy. It never moves a point of a course, apart from the first and the last one, which are drawn onto the middle of the nerve
// they touch. It also keeps which path leaves which (NervePath), so that the way from a muscle to the spinal cord can be lit.
import type { Bounds, Side } from '../types';

export type Point = readonly number[];
export interface CoursePath { points: readonly Point[]; r0: number; r1: number; to?: string }
export interface CourseFile { courses: Record<string, { paths: readonly CoursePath[] }> }
/** Shift of a place of the male figure to the same place of the female one. */
export type Warp = (x: number, y: number, z: number) => Point;

/** One nerve on one side. The fields are those of PartRef (render/part-mesh.ts). */
export interface NervePart {
  id: string; side: Side; mid: boolean;     // mid: holds the pieces in the midline too, which are drawn once
  gid: number; b: Bounds; bf: Bounds;
  io: number; nf: number; fineIo: number; fineNf: number; edge: number;
}
/** A place on a path: `s` metres from its beginning. */
export interface Link { path: number; s: number }
/** One path of a course. A muscular branch is a path of its own, so it can be lit without the rest of its nerve. */
export interface NervePath {
  id: string; to: string;                   // its nerve; the muscle it runs to, '' = none named
  sides: number; rings: number;             // corners of a ring, number of rings
  at: [number, number];                     // first vertex as drawn on the right and in the mirror; -1: not drawn there
  knob: boolean; whole: number;             // ends in its muscle, with the mark; length in metres
  up: Link[]; fed: Link[];                  // where it leaves the nerve it comes from; paths of its own nerve that run into it, and where
}
export interface NerveTubes {
  position: Float32Array; positionF: Float32Array; normal: Int16Array; normalF: Int16Array; // normals: 4 per vertex, the last one unused
  aPart: Float32Array; aTis: Uint16Array;   // aTis: radius / RADIUS (of the knob: that of its ball), angle around the nerve, distance along it / RUN, 0 (render/contact.ts reads the last one)
  aPath: Uint16Array;                       // 2 per vertex: number of the path * 2, + 1 in the mirror; 1 on the knob
  index: Uint32Array; parts: NervePart[]; paths: NervePath[];
}

export const SIDES = 10, FEW = 6, THIN = 0.0011; // corners of a ring, and of a path that is nowhere thicker than THIN; the coarse triangles use every second one, and every second ring
export const RADIUS = 0.016, RUN = 2;       // metres that 1 stands for in aTis
const MIDLINE = 0.0035;                     // a path that stays this close to the middle is not mirrored
const STEP = 0.010, TURN = Math.cos(11 * Math.PI / 180); // from ring to ring: at most this far, at most this much of a turn

interface Ring { c: number[]; f: number[]; r: number; s: number; lean: number }  // centre male and female, radius, distance along, lean of the normals towards the end (sine)
interface Built { rings: Ring[]; first: number; last: number; whole: number; start: Join | null; end: Join | null; path: CoursePath; goesOn: boolean } // first..last: without the rounded ends; goesOn: another path leaves at its end
interface Join { on: Built; c: number[]; t: number[]; r: number; s: number; tip: boolean; far: number }  // place, direction and radius of the trunk there; tip: at its end; far: how far the path was from it

const sub = (a: Point, b: Point) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: Point, b: Point, k: number) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const add = (a: Point, b: Point, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: Point) => Math.sqrt(dot(a, a));
const unit = (a: Point) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Point, b: Point) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const smooth = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Nearest place on the middle line of a drawn path. */
function nearest(p: Point, on: Built, shape: 'c' | 'f' = 'c') {
  const best = { d: Infinity, i: on.first, k: 0 }; // written out, as every corner near a join asks
  for (let i = on.first; i < on.last; i++) {
    const a = on.rings[i][shape], b = on.rings[i + 1][shape], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], px = p[0] - a[0], py = p[1] - a[1], pz = p[2] - a[2];
    const k = Math.max(0, Math.min(1, (px * x + py * y + pz * z) / (x * x + y * y + z * z || 1))), d = (px - x * k) ** 2 + (py - y * k) ** 2 + (pz - z * k) ** 2;
    if (d < best.d) { best.d = d; best.i = i; best.k = k; }
  }
  best.d = Math.sqrt(best.d);
  const a = on.rings[best.i], b = on.rings[best.i + 1];
  return { d: best.d, c: mix(a[shape], b[shape], best.k), t: unit(sub(b[shape], a[shape])), r: a.r + (b.r - a.r) * best.k, s: a.s + (b.s - a.s) * best.k };
}
/** The nerve that a path starts from or runs into, if one is close enough. root: the path runs into another nerve, as the lumbosacral trunk does;
    where several roots end at one place it goes on from one of them, while a nerve goes on from all of them. */
function joinAt(p: Point, trunks: readonly Built[], reach: number, root = false): Join | null {
  let best: Join | null = null, least = Infinity;
  for (const on of trunks) {
    const n = nearest(p, on), ends = !!on.end && n.s > on.whole - 1.5 * on.end.r, rank = n.d + (on.path.to || ends !== root ? 0.001 : 0); if (n.d > Math.max(reach, n.r * 1.5) || rank >= least) continue; // where a muscular branch leaves at the same place, or a root ends, the trunk counts
    const end = on.rings[on.last].s; least = rank; best = { on, c: n.c, t: n.t, r: n.r, s: n.s, tip: end - n.s < 1.5 * n.r, far: n.d };
  }
  return best;
}

/** Centripetal Catmull-Rom curve through the points, as a dense polyline: no loops and no overshoot where the points lie unevenly. */
export function smoothCourse(p: readonly Point[]): number[][] {
  const out: number[][] = [[...p[0]]], n = p.length, at = (i: number) => i < 0 ? add(p[0], sub(p[0], p[1])) : i >= n ? add(p[n - 1], sub(p[n - 1], p[n - 2])) : p[i];
  for (let i = 0; i < n - 1; i++) {
    const a = at(i - 1), b = p[i], c = p[i + 1], d = at(i + 2), gap = (x: Point, y: Point) => Math.max(1e-4, Math.sqrt(len(sub(x, y))));
    const t1 = gap(a, b), t2 = t1 + gap(b, c), t3 = t2 + gap(c, d), steps = Math.max(4, Math.min(24, Math.ceil(len(sub(c, b)) / 0.0025)));
    for (let k = 1; k <= steps; k++) {
      if (k === steps) { out.push([...c]); break; }
      const t = t1 + (t2 - t1) * k / steps, a1 = mix(a, b, t / t1), a2 = mix(b, c, (t - t1) / (t2 - t1)), a3 = mix(c, d, (t - t2) / (t3 - t2));
      out.push(mix(mix(a1, a2, t / t2), mix(a2, a3, (t - t1) / (t3 - t1)), (t - t1) / (t2 - t1)));
    }
  }
  return out;
}

/** others: every nerve laid before. One that does not begin at the nerve it is listed under may leave another: a dorsal ramus leaves the spinal nerve together with a rib nerve or a root of a plexus. */
function layPath(path: CoursePath, trunks: readonly Built[], others: readonly Built[], warp: Warp | undefined): Built | null {
  const pts: Point[] = []; for (const p of path.points) if (p.length >= 3 && p.every(Number.isFinite) && (!pts.length || len(sub(p, pts[pts.length - 1])) > 2e-4)) pts.push(p);
  if (pts.length < 2) return null;
  let end = path.to ? null : joinAt(pts[pts.length - 1], trunks, 0.0015); // a branch to a muscle ends there, however close it runs to its nerve
  const start = joinAt(pts[0], trunks, 0.008, !!end) ?? joinAt(pts[0], others, 0.001, !!end); if (end && start && end.on === start.on && len(sub(end.c, start.c)) < 0.01) end = null;
  // a branch leaves along its trunk and turns away from it, as nerves do, instead of standing on it like a peg; at the end of the trunk it goes straight on
  const leave = (j: Join, next: Point, r: number, out: boolean) => {
    const to = sub(next, j.c), far = len(to), dir = unit(to), along = dot(dir, j.t) < 0 ? -1 : 1, k = Math.min(2.5 * j.r + 2 * r, 0.35 * far);
    return j.far > j.r || (!out && Math.abs(dot(dir, j.t)) < 0.05) ? [] : [add(j.c, unit(add(dir, j.t, (j.tip ? 8 : 1.3) * along)), k)];
  };
  const course = pts.slice();
  if (start) course.splice(0, start.far > start.r ? 0 : 1, start.c, ...leave(start, pts[1], path.r0, true));
  if (end) course.splice(course.length - (end.far > end.r ? 0 : 1), 1, ...leave(end, pts[pts.length - 2], path.r1, false), end.c);
  const line = smoothCourse(course), run = [0]; for (let i = 1; i < line.length; i++) run.push(run[i - 1] + len(sub(line[i], line[i - 1])));
  const whole = run[run.length - 1]; if (whole < 1e-3) return null;

  // rings: closer together in bends and where the path joins another one
  const near = (s: number) => Math.min(start ? s / start.r : Infinity, end ? (whole - s) / end.r : Infinity), keep = [0]; let dir = unit(sub(line[1], line[0]));
  for (let i = 1; i < line.length - 1; i++) {
    const s = run[i], from = run[keep[keep.length - 1]], next = unit(sub(line[i + 1], line[i])), most = near(s) < 5 ? Math.max(0.0015, Math.min(start?.r ?? 1, end?.r ?? 1)) : STEP;
    if (run[i + 1] - from > most || (dot(dir, next) < TURN && s - from > 0.0008)) { keep.push(i); dir = next; }
  }
  keep.push(line.length - 1);
  const marks = keep.map(i => ({ c: line[i], s: run[i] }));
  if ((marks.length + (start ? 0 : 2) + (end ? 0 : 2)) % 2 === 0) { // the coarse triangles take every second ring and need the last one
    let at = 1; for (let i = 2; i < marks.length; i++) if (marks[i].s - marks[i - 1].s > marks[at].s - marks[at - 1].s) at = i;
    const i = (keep[at] + keep[at - 1]) >> 1, p = marks[at - 1], q = marks[at]; marks.splice(at, 0, i > keep[at - 1] ? { c: line[i], s: run[i] } : { c: mix(p.c, q.c, 0.5), s: (p.s + q.s) / 2 });
  }
  const thick = (s: number) => {
    let r = path.r0 + (path.r1 - path.r0) * s / whole;
    if (start) r = mix1(start.tip ? start.r : Math.min(0.85 * start.r, 1.7 * r), r, smooth(0, Math.min(5 * start.r, 0.6 * whole), s));
    if (end) r = mix1(Math.min(0.85 * end.r, 1.3 * r), r, smooth(0, Math.min(4 * end.r, 0.3 * whole), whole - s));
    return Math.min(r, RADIUS);
  };
  const rings: Ring[] = marks.map(({ c, s }) => ({ c, f: c, r: thick(s), s, lean: 0 }));
  rings.forEach((q, i) => { const a = rings[Math.max(0, i - 1)], b = rings[Math.min(rings.length - 1, i + 1)]; q.lean = Math.max(-0.6, Math.min(0.6, (a.r - b.r) / (b.s - a.s || 1))); });
  if (warp) {
    // the shift is measured on the muscles and bones around, so it is evened out along the path
    const known = rings.flatMap((q, i) => !i || i === rings.length - 1 || Math.floor(q.s / 0.015) > Math.floor(rings[i - 1].s / 0.015) ? [{ s: q.s, d: warp(q.c[0], q.c[1], q.c[2]) }] : []); let k = 1;
    let shift: Point[] = rings.map(q => { while (k < known.length - 1 && known[k].s < q.s) k++; const a = known[k - 1], b = known[k]; return mix(a.d, b.d, Math.max(0, Math.min(1, (q.s - a.s) / (b.s - a.s || 1)))); }); for (let n = 0; n < 4; n++) shift = shift.map((d, i) => i && i < shift.length - 1 ? mix(d, mix(shift[i - 1], shift[i + 1], 0.5), 0.5) : d);
    rings.forEach((q, i) => { q.f = add(q.c, shift[i]); });
    const onto = (j: Join, i: number, by: number) => { const move = sub(nearest(add(j.c, sub(rings[i].f, rings[i].c)), j.on, 'f').c, rings[i].f), s0 = rings[i].s; for (let n = i; n >= 0 && n < rings.length; n += by) { const w = 1 - smooth(0, 0.03, Math.abs(rings[n].s - s0)); if (!w) break; rings[n].f = add(rings[n].f, move, w); } };
    if (start) onto(start, 0, 1); if (end) onto(end, rings.length - 1, -1);
  }
  // rounded ends
  const round = (at: Ring, before: Ring, sign: number) => [0.7071, 1].map(k => {
    const go = (shape: 'c' | 'f') => add(at[shape], unit(sub(at[shape], before[shape])), k * at.r); return { c: go('c'), f: go('f'), r: at.r * Math.sqrt(Math.max(0, 1 - k * k)) + 1e-5, s: Math.max(0, at.s + sign * k * at.r), lean: sign * k };
  });
  const head = start ? [] : round(rings[0], rings[1], -1).reverse(), tail = end ? [] : round(rings[rings.length - 1], rings[rings.length - 2], 1);
  for (const j of [start, end]) if (j?.tip) j.on.goesOn = true;
  return { rings: [...head, ...rings, ...tail], first: head.length, last: head.length + rings.length - 1, whole, start, end, path, goesOn: false };
}
/** A branch that ends in its muscle gets a ball there instead of the rounded end: the mark for where it enters. Not where the nerve runs on. */
const knobbed = (b: Built) => !!b.path.to && !b.end && !b.goesOn;
export const knobRadius = (r: number) => Math.max(0.0008, Math.min(0.0016, 1.8 * r));
function addKnob(b: Built) {
  const end = b.rings[b.last], before = b.rings[b.last - 1], R = knobRadius(end.r), go = (shape: 'c' | 'f', k: number) => add(end[shape], unit(sub(end[shape], before[shape])), k);
  b.rings.length = b.last + 1; for (const k of [-0.7, 0, 0.7, 1]) { const by = (0.85 + k) * R; b.rings.push({ c: go('c', by), f: go('f', by), r: R * Math.sqrt(1 - k * k) + 1e-5, s: end.s + by, lean: k }); } // an even number, as of the rounded end
}
const mix1 = (a: number, b: number, k: number) => a + (b - a) * k;

/** Corner positions and normals of one path, in one of the two shapes. */
function sweep(b: Built, shape: 'c' | 'f', SIDES: number) {
  const n = b.rings.length, position = new Float32Array(n * SIDES * 3), normal = new Float32Array(n * SIDES * 3); let o3 = 0;
  const at = (i: number) => b.rings[Math.max(b.first, Math.min(b.last, i))][shape]; let N: number[] | null = null;
  for (let i = 0; i < n; i++) {
    const q = b.rings[i], j = Math.max(b.first, Math.min(b.last, i)), T = unit(sub(at(j + 1), at(j - 1)));
    if (!N) N = Math.abs(T[1]) < 0.9 ? cross(T, [0, 1, 0]) : cross(T, [1, 0, 0]);
    N = unit(add(N, T, -dot(N, T))); const B = cross(T, N), flat = Math.sqrt(1 - Math.min(1, q.lean * q.lean));
    for (let k = 0; k < SIDES; k++) {
      const a = k / SIDES * 2 * Math.PI, out = add([N[0] * Math.cos(a), N[1] * Math.cos(a), N[2] * Math.cos(a)], B, Math.sin(a)), v = add(q[shape], out, q.r); let m = unit(add([out[0] * flat, out[1] * flat, out[2] * flat], T, q.lean));
      for (const [join, s] of [[b.start, q.s], [b.end, b.rings[b.last].s - q.s]] as const) if (join && s < 8 * join.r) { // near the trunk the light falls as on the trunk, so that no edge shows
        const o = nearest(v, join.on, shape), d = sub(v, o.c), side = add(d, o.t, -dot(d, o.t)), off = unit(side), w = (1 - smooth(0, 0.9 * o.r, len(side) - o.r)) * smooth(-0.1, 0.7, dot(m, off)); if (w > 0) m = unit(mix(m, off, w)); // not in the fork, where the two face each other
      }
      for (let c = 0; c < 3; c++) { position[o3] = v[c]; normal[o3++] = m[c]; }
    }
  }
  return { position, normal };
}

/** Parents before their branches; a nerve whose parent has no course of its own follows the next one up. */
function inOrder(ids: string[], parentOf: (id: string) => string | undefined) {
  const out: string[] = [], todo = new Set(ids), visit = (id: string) => { if (!todo.delete(id)) return; const up = above(id, id => ids.includes(id), parentOf); if (up) visit(up); out.push(id); }; ids.forEach(visit); return out;
}
/** The next nerve on the way to the spinal cord for which `has` holds. */
export function above(id: string, has: (id: string) => boolean, parentOf: (id: string) => string | undefined): string | undefined {
  const seen = new Set([id]); for (let up = parentOf(id); up && !seen.has(up); up = parentOf(up)) { if (has(up)) return up; seen.add(up); } return undefined;
}

export interface TubeOptions { parentOf: (id: string) => string | undefined; gid: number; room: number; warp?: Warp } // gid: part id of the first nerve; room: number of ids
export function buildNerves(files: readonly CourseFile[], { parentOf, gid, room, warp }: TubeOptions): NerveTubes {
  const courses = new Map(files.flatMap(f => Object.entries(f.courses))), order = inOrder([...courses.keys()], parentOf), built = new Map<string, Built[]>();
  const nerves: { id: string; paths: Built[]; middle: boolean[]; x: number; wide: number }[] = [], number = new Map<Built, number>(), paths: NervePath[] = [];
  const all: Built[] = [];
  for (const id of order) {
    const up = above(id, x => courses.has(x), parentOf), paths: Built[] = [], trunks = [...(up ? built.get(up) ?? [] : [])]; built.set(id, paths);
    // a cranial nerve comes from the brain, whatever runs beside it; the parts of the cord follow each other
    const free = !parentOf(id) && Math.abs(courses.get(id)!.paths[0]?.points[0]?.[0] ?? 1) > MIDLINE; let x = 0, wide = 0;
    for (const p of courses.get(id)!.paths) { const b = layPath(p, trunks, free ? [] : all, warp); if (!b) continue; paths.push(b); trunks.push(b); wide = Math.max(wide, p.r0, p.r1); for (const q of b.rings) x += q.c[0]; }
    all.push(...paths); if (paths.length) nerves.push({ id, paths, middle: paths.map(b => b.rings.every(q => Math.abs(q.c[0]) < MIDLINE)), x, wide });
  }
  // which path leaves which: a path that runs into one of its own nerve is a root of it, one that runs into another nerve has a second beginning there
  for (const { id, paths: bs } of nerves) for (const b of bs) {
    const knob = knobbed(b), { r0, r1, to } = b.path; if (knob) addKnob(b);
    number.set(b, paths.length); paths.push({ id, to: to ?? '', sides: Math.max(r0, r1) > THIN ? SIDES : FEW, rings: b.rings.length, at: [-1, -1], knob, whole: b.whole, up: [], fed: [] });
  }
  for (const [b, i] of number) {
    if (b.start) paths[i].up.push({ path: number.get(b.start.on)!, s: b.start.s });
    if (b.end) { const on = number.get(b.end.on)!; if (paths[on].id === paths[i].id) paths[on].fed.push({ path: i, s: b.end.s }); else paths[i].up.push({ path: on, s: b.end.s }); }
  }
  // sizes first: the arrays are filled in place
  let nv = 0, quads = 0; for (const { paths: bs, middle } of nerves) bs.forEach((b, i) => { const { sides, rings } = paths[number.get(b)!], times = middle[i] ? 1 : 2; nv += rings * sides * times; quads += (rings - 1) * sides * times; });
  const position = new Float32Array(nv * 3), positionF = new Float32Array(nv * 3), normal = new Int16Array(nv * 4), normalF = new Int16Array(nv * 4), aPart = new Float32Array(nv), aTis = new Uint16Array(nv * 4), aPath = new Uint16Array(nv * 2);
  const index = new Uint32Array(quads * 6 + quads / 4 * 6), parts: NervePart[] = []; let from = 0, few = 0, many = quads / 4 * 6; // all coarse lists first, so that a figure seen from afar is one draw call
  for (const { id, paths: bs, middle, x, wide } of nerves) {
    const only = middle.every(m => m), tubes = bs.map(b => { const n = paths[number.get(b)!].sides; return [sweep(b, 'c', n), sweep(b, 'f', n)]; });
    for (const flip of only ? [1] : [1, -1]) {
      const none = (): Bounds => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      const part: NervePart = { id, side: only ? 'C' : x * flip < 0 ? 'R' : 'L', mid: flip > 0 && middle.includes(true), gid: gid + parts.length, b: none(), bf: none(), io: few, nf: 0, fineIo: many, fineNf: 0, edge: 2.8 * wide };
      bs.forEach((b, i) => {
        if (flip < 0 && middle[i]) return;
        const own = number.get(b)!, { sides, knob } = paths[own], mirror = flip < 0 ? 1 : 0; paths[own].at[mirror] = from;
        for (const [t, pos, nor, box] of [[tubes[i][0], position, normal, part.b], [tubes[i][1], positionF, normalF, part.bf]] as const) for (let k = 0, v = from; k < t.position.length; k += 3, v++) for (let c = 0; c < 3; c++) {
          const sign = c ? 1 : flip, at = t.position[k + c] * sign; pos[v * 3 + c] = at; nor[v * 4 + c] = Math.round(t.normal[k + c] * sign * 32767); if (at < box[c]) box[c] = at; if (at > box[c + 3]) box[c + 3] = at;
        }
        const ball = knob ? knobRadius(b.rings[b.last].r) : 0;
        b.rings.forEach((q, r) => { for (let k = 0; k < sides; k++) { const v = from + r * sides + k, end = knob && r > b.last; aPart[v] = part.gid; aPath[v * 2] = own * 2 + mirror; aPath[v * 2 + 1] = end ? 1 : 0; aTis[v * 4] = Math.round((end ? ball : q.r) / RADIUS * 65535); aTis[v * 4 + 1] = Math.round(k / sides * 65535); aTis[v * 4 + 2] = Math.round(Math.min(1, q.s / RUN) * 65535); } });
        const weave = (o: number, by: number) => {
          for (let r = 0; r + by < b.rings.length; r += by) for (let k = 0; k < sides; k += by) {
            const a = from + r * sides + k, c = from + r * sides + (k + by) % sides, d = a + by * sides, e = c + by * sides; // seen from outside against the clock; the mirrored side the other way round
            index[o] = a; index[o + 1] = flip > 0 ? c : d; index[o + 2] = flip > 0 ? d : c; index[o + 3] = c; index[o + 4] = flip > 0 ? e : d; index[o + 5] = flip > 0 ? d : e; o += 6;
          }
          return o;
        };
        few = weave(few, 2); many = weave(many, 1); from += b.rings.length * sides;
      });
      part.nf = (few - part.io) / 3; part.fineNf = (many - part.fineIo) / 3; parts.push(part);
    }
  }
  if (parts.length > room) throw new Error(`${parts.length} nerve parts, but only ${room} part ids`);
  return { position, positionF, normal, normalF, aPart, aTis, aPath, index, parts, paths };
}

/** What is lit: number of a path -> how far from its beginning, in metres; Infinity: all of it. */
export interface Lit { chosen: Map<number, number>; way: Map<number, number> }
/** The nerves `ids` with their way to the spinal cord. to: only their branches to these muscles, with the part of the nerve that leads there; where one
    of them has no branch at all, a nerve without a branch to any of the others is taken as a whole. */
export function litPaths(paths: readonly NervePath[], ids: ReadonlySet<string>, to: ReadonlySet<string> | null, parentOf: (id: string) => string | undefined): Lit {
  const chosen = new Map<number, number>(), way = new Map<number, number>(), seen = new Set<string>(), of = new Map<string, number[]>();
  paths.forEach((p, i) => { const l = of.get(p.id); if (l) l.push(i); else of.set(p.id, [i]); });
  const walk = (i: number, s: number) => {
    const p = paths[i], lit = ids.has(p.id) ? chosen : way; if ((lit.get(i) ?? -1) >= s) return;
    if (s < 0.001 && p.up.length) { for (const l of p.up) walk(l.path, l.s); return; } // left at its very beginning: it leads nowhere, only what it leaves does
    lit.set(i, s); seen.add(p.id); p.up.forEach((l, n) => { if (!n || s >= p.whole) walk(l.path, l.s); }); for (const l of p.fed) if (l.s <= s + 0.002) walk(l.path, Infinity);
  };
  const drawn = new Set([...ids].flatMap(id => (of.get(id) ?? []).map(i => paths[i].to))), whole = !to || [...to].some(m => !drawn.has(m));
  for (const id of ids) { const own = of.get(id) ?? [], ends = to ? own.filter(i => to.has(paths[i].to)) : own; for (const i of ends.length || !whole ? ends : own) walk(i, Infinity); }
  // where a course does not touch the nerve it comes from, that one is lit as a whole, so that the way has no hole in it
  for (const id of ids) if (seen.has(id)) for (let up = above(id, x => of.has(x), parentOf), n = 0; up && n < 99; up = above(up, x => of.has(x), parentOf), n++) if (!seen.has(up)) for (const i of of.get(up)!) walk(i, Infinity);
  return { chosen, way };
}

/** The female shape around a place, from the muscles and bones there: their vertices know both positions. */
export function warpFrom(parts: readonly { pm: Float32Array; pf: Float32Array }[]): Warp {
  const CELL = 0.03, cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
  for (const { pm, pf } of parts) for (let i = 0; i < pm.length; i += 15) { const k = key(pm[i], pm[i + 1], pm[i + 2]); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(pm[i], pm[i + 1], pm[i + 2], pf[i] - pm[i], pf[i + 1] - pm[i + 1], pf[i + 2] - pm[i + 2]); }
  return (x, y, z) => {
    for (let reach = 1; reach < 6; reach++) {
      let all = 0, a = 0, b = 0, c = 0; const soft = (reach * CELL) ** 2;
      for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
        const l = cells.get(key(x + i * CELL, y + j * CELL, z + k * CELL)); if (!l) continue;
        for (let n = 0; n < l.length; n += 6) { const d = (l[n] - x) ** 2 + (l[n + 1] - y) ** 2 + (l[n + 2] - z) ** 2, w = Math.max(0, 1 - d / soft) ** 3; all += w; a += w * l[n + 3]; b += w * l[n + 4]; c += w * l[n + 5]; }
      }
      if (all > 1e-3) return [a / all, b / all, c / all];
    }
    return [0, 0, 0];
  };
}
