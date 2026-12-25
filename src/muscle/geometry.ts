import { REGION } from '../dissect-data';
import { COVER, NOT_OVER, ON_BONE, OVER } from './anatomy';
import type { Part, Vec3 } from '../types';

// Which muscle lies over which, what touches and from where it shows: plain numbers, no three.js and no DOM, so node can
// check it (tools/verify/layers.check.mjs). The parts carry no triangles and nothing says which way is "out", so:
// - surfaces are their vertices, thinned to about one per 4.5 mm, in a grid of 1 cm cells;
// - "outward" points away from a core line through trunk, shoulder girdle, pelvis, arms and legs, roughly where the bones are.
export interface Near { part: Part; share: number }        // share 0..1 of the selection's surface that meets it
// Muscles only. over: between the selection and the skin, outermost first. under: between it and the bone, nearest first. floor: the bone under it all
// next: the muscle met first over (0) and under (1) most of the selection
export interface Layering { over: Near[]; under: Near[]; next: [Part?, Part?]; floor?: Part }

/* ---------------- the core ---------------- */
type Chain = 'trunk' | 'girdle' | 'pelvis' | 'arm' | 'leg';
// Joints of the left side (x > 0), male then female; the right side mirrors them
const CORE: Record<Chain, [male: Vec3[], female: Vec3[]]> = {
  trunk: [[[0, 0.82, 0.05], [0, 0.95, 0.065], [0, 1.02, 0.07], [0, 1.12, 0.06], [0, 1.23, 0.05], [0, 1.34, 0.045], [0, 1.45, 0.075], [0, 1.57, 0.08]],
    [[0, 0.79, 0.045], [0, 0.91, 0.062], [0, 0.97, 0.07], [0, 1.065, 0.06], [0, 1.17, 0.05], [0, 1.275, 0.045], [0, 1.385, 0.072], [0, 1.5, 0.076]]],
  girdle: [[[0, 1.33, 0.05], [0.175, 1.33, 0.07]], [[0, 1.27, 0.048], [0.152, 1.27, 0.067]]],
  pelvis: [[[0, 0.9, 0.06], [0.088, 0.848, 0.09]], [[0, 0.86, 0.057], [0.093, 0.81, 0.085]]],
  arm: [[[0.174, 1.32, 0.072], [0.196, 1.2, 0.065], [0.211, 1.09, 0.06], [0.229, 1, 0.07], [0.241, 0.92, 0.088], [0.256, 0.84, 0.11], [0.265, 0.76, 0.125]],
    [[0.151, 1.26, 0.07], [0.172, 1.145, 0.064], [0.186, 1.04, 0.06], [0.203, 0.955, 0.069], [0.215, 0.877, 0.086], [0.229, 0.805, 0.106], [0.238, 0.725, 0.12]]],
  leg: [[[0.088, 0.85, 0.09], [0.105, 0.76, 0.083], [0.099, 0.65, 0.095], [0.088, 0.55, 0.092], [0.077, 0.43, 0.069], [0.08, 0.25, 0.083], [0.075, 0.1, 0.066], [0.09, 0.03, 0.15]],
    [[0.093, 0.81, 0.085], [0.112, 0.725, 0.079], [0.099, 0.62, 0.091], [0.086, 0.524, 0.087], [0.073, 0.41, 0.067], [0.077, 0.238, 0.08], [0.072, 0.095, 0.063], [0.087, 0.028, 0.143]]],
};
const REACH: Record<Chain, number> = { trunk: 0.24, girdle: 0.17, pelvis: 0.17, arm: 0.075, leg: 0.125 }; // how far from the core the body goes
const BONE: Record<Chain, number> = { trunk: 0.022, girdle: 0, pelvis: 0, arm: 0.014, leg: 0.018 };       // about the radius of the bone on the core
const coreAt = (c: Chain, m: number): Vec3[] => CORE[c][0].map((a, i) => a.map((v, k) => v + (CORE[c][1][i][k] - v) * m) as Vec3);

const SHOULDER = /^(deltoid|supraspinatus|infraspinatus|teresMajor|teresMinor|subscapularis|pecMajor|pecMinor|serratus|subclavius|trapezius|rhomboids|levator|lat)$/;
// The stretches of the core that a muscle wraps
function chainsOf(p: Part): Chain[] {
  const k = p.k, r = REGION[k];
  if (SHOULDER.test(k)) return r === 'Shoulder & arm' ? ['girdle', 'arm'] : ['trunk', 'girdle'];
  if (r === 'Shoulder & arm' || r === 'Forearm & hand') return ['arm'];
  if (r === 'Leg & foot') return ['leg'];
  if (r === 'Thigh') return ['leg', 'pelvis'];
  if (k === 'psoas' || k === 'iliacus') return ['trunk', 'pelvis', 'leg'];
  if (k === 'pelvicFloor') return ['pelvis'];
  if (r === 'Hip & glute') return ['pelvis', 'leg'];
  return ['trunk'];
}
const armOnly = (c: Chain[]) => c.length === 1 && c[0] === 'arm';
const atArm = (c: Chain[]) => c.includes('arm') || c.includes('girdle');

// Lower leg (0) and forearm (1): bones, their membrane and strong septa part these groups, so none is a layer of another one
const COMPARTMENT: Record<string, [limb: number, group: number]> = {};
[['tibAnt extDigLong ehl', 'gastrocnemius soleus plantaris popliteus tibPost fdl fhl', 'fibularis'], ['wristExtensors extDigitorum thumbExt', 'fds fdp fpl fcr fcu palmaris pronatorQuad']]
  .forEach((groups, limb) => groups.forEach((keys, group) => keys.split(' ').forEach((k) => COMPARTMENT[k] = [limb, group])));

/* ---------------- points in a grid ---------------- */
const thinned = new WeakMap<Float32Array, Uint32Array>(); // part.pm -> float offsets of the vertices kept, at most one per 4.5 mm cube
function thin(a: Float32Array): Uint32Array {
  let out = thinned.get(a); if (out) return out;
  const seen = new Set<number>(), keep: number[] = [];
  for (let i = 0; i < a.length; i += 3) { const k = (Math.floor(a[i] * 220) + 1024) * 4194304 + (Math.floor(a[i + 1] * 220) + 1024) * 2048 + Math.floor(a[i + 2] * 220) + 1024; if (!seen.has(k)) { seen.add(k); keep.push(i); } }
  thinned.set(a, out = Uint32Array.from(keep)); return out;
}
const CELL = 0.01, X0 = -0.6, Y0 = -0.1, Z0 = -0.35;
// cell of v, counted from X0, Y0 or Z0; lo and n: the cells the points of a grid really use (the whole space would be 1.8 million, the body needs a sixth)
const cellOf = (v: number, o: number, lo: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor((v - o) / CELL) - lo));
interface Grid { parts: Part[]; chains: Chain[][]; lo: Vec3; size: Vec3; start: Int32Array; pos: Float32Array; nor: Float32Array; of: Uint16Array; index: Map<Part, number> }
const grids = new WeakMap<Part[], Map<number, Grid>>();
function gridOf(parts: Part[], m: number): Grid {
  let byM = grids.get(parts); if (!byM) grids.set(parts, byM = new Map());
  const key = Math.round(m * 100); let g = byM.get(key); if (g) return g;
  if (byM.size >= 3) byM.clear(); // the slider can stop anywhere
  const kept = parts.map((p) => thin(p.pm)); let total = 0; for (const k of kept) total += k.length;
  const P = new Float32Array(total * 3), N = new Float32Array(total * 3), owner = new Uint16Array(total), cell = new Int32Array(total);
  let n = 0;
  parts.forEach((p, j) => {
    const { pm: a, pf: f, nm: u, nfm: w } = p;
    for (const i of kept[j]) {
      for (let k = 0; k < 3; k++) { P[n * 3 + k] = a[i + k] + (f[i + k] - a[i + k]) * m; N[n * 3 + k] = u[i + k] + (w[i + k] - u[i + k]) * m; }
      owner[n++] = j;
    }
  });
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity], origin = [X0, Y0, Z0];
  for (let i = 0; i < total * 3; i++) { const k = i % 3, c = Math.floor((P[i] - origin[k]) / CELL); if (c < lo[k]) lo[k] = c; if (c > hi[k]) hi[k] = c; }
  const size: Vec3 = total ? [hi[0] - lo[0] + 1, hi[1] - lo[1] + 1, hi[2] - lo[2] + 1] : [1, 1, 1]; if (!total) lo.fill(0);
  const [NX, NY, NZ] = size, start = new Int32Array(NX * NY * NZ + 1);
  for (let i = 0; i < total; i++) { cell[i] = (cellOf(P[i * 3 + 1], Y0, lo[1], NY) * NZ + cellOf(P[i * 3 + 2], Z0, lo[2], NZ)) * NX + cellOf(P[i * 3], X0, lo[0], NX); start[cell[i] + 1]++; }
  for (let c = 1; c < start.length; c++) start[c] += start[c - 1];
  const at = start.slice(), pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), of = new Uint16Array(total);
  for (let i = 0; i < total; i++) { const t = at[cell[i]]++; of[t] = owner[i]; for (let k = 0; k < 3; k++) { pos[t * 3 + k] = P[i * 3 + k]; nor[t * 3 + k] = N[i * 3 + k]; } }
  g = { parts, chains: parts.map(chainsOf), lo, size, start, pos, nor, of, index: new Map(parts.map((p, i) => [p, i])) };
  byM.set(key, g); return g;
}
// Every grid point within r of (x, y, z)
function near(g: Grid, x: number, y: number, z: number, r: number, each: (i: number, part: number, d2: number) => void) {
  const { start, pos, of, lo, size: [NX, NY, NZ] } = g, r2 = r * r, x1 = cellOf(x + r, X0, lo[0], NX), y1 = cellOf(y + r, Y0, lo[1], NY), z1 = cellOf(z + r, Z0, lo[2], NZ), x0 = cellOf(x - r, X0, lo[0], NX);
  for (let j = cellOf(y - r, Y0, lo[1], NY); j <= y1; j++) for (let k = cellOf(z - r, Z0, lo[2], NZ); k <= z1; k++) {
    const row = (j * NZ + k) * NX;
    for (let i = start[row + x0], end = start[row + x1 + 1]; i < end; i++) { const dx = pos[i * 3] - x, dy = pos[i * 3 + 1] - y, dz = pos[i * 3 + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 <= r2) each(i, of[i], d2); }
  }
}

/* ---------------- samples of the selection ---------------- */
interface Sample { x: number; y: number; z: number; nx: number; ny: number; nz: number; chains: Chain[] }
// Evenly spread over the surface: one vertex per cube, the cube grown until at most `max` are left
function samples(sel: Part[], m: number, max: number): Sample[] {
  grow: for (let size = 0.008; ; size *= 1.25) {
    const out: Sample[] = [], seen = new Set<number>(); // a number per cube and face: strings were most of the time of a selection
    for (const p of sel) {
      const { pm: a, pf: f, nm: u, nfm: w } = p, chains = chainsOf(p);
      for (const i of thin(a)) {
        const x = a[i] + (f[i] - a[i]) * m, y = a[i + 1] + (f[i + 1] - a[i + 1]) * m, z = a[i + 2] + (f[i + 2] - a[i + 2]) * m;
        const nx = u[i] + (w[i] - u[i]) * m, ny = u[i + 1] + (w[i + 1] - u[i + 1]) * m, nz = u[i + 2] + (w[i + 2] - u[i + 2]) * m;
        const key = (((Math.floor(x / size) + 1024) * 2048 + Math.floor(y / size) + 1024) * 2048 + Math.floor(z / size) + 1024) * 2 + (nx * x + nz * (z - 0.06) > 0 ? 1 : 0); // both faces of a thin sheet keep their samples
        if (seen.has(key)) continue;
        if (out.length === max) continue grow; // too many already: the rest of this pass cannot change that
        seen.add(key); out.push({ x, y, z, nx, ny, nz, chains });
      }
    }
    return out;
  }
}
// The point of the core nearest to a sample, on the stretches its muscle wraps
function coreOf(s: Sample, cores: Map<Chain, Vec3[]>): { c: Vec3; chain: Chain } {
  const side = s.x < 0 ? -1 : 1; let best = Infinity, c: Vec3 = [0, 0, 0], chain: Chain = s.chains[0];
  for (const k of s.chains) {
    const line = cores.get(k)!;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], ax = a[0] * side, dx = b[0] * side - ax, dy = b[1] - a[1], dz = b[2] - a[2];
      const t = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.y - a[1]) * dy + (s.z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz)));
      const p: Vec3 = [ax + dx * t, a[1] + dy * t, a[2] + dz * t], d = Math.hypot(s.x - p[0], s.y - p[1], s.z - p[2]);
      if (d < best) { best = d; c = p; chain = k; }
    }
  }
  return { c, chain };
}
const coresAt = (m: number) => new Map((Object.keys(CORE) as Chain[]).map((c) => [c, coreAt(c, m)]));
// A muscle of the other side counts only where the sample itself is at the midline
const wrongSide = (p: Part, x: number) => (p.s === 'L' && x < -0.004) || (p.s === 'R' && x > 0.004);

/* ---------------- over and under ---------------- */
// A ray leaves every surface sample along the surface normal: from the outward half towards the skin, from the inward half towards the bone. It ends
// at the first bone, so nothing is found "over" subscapularis through the shoulder blade, or "under" the lats beyond the ribs.
const STEP = 0.006, TUBE = 0.0075, FACING = 0.35, LEAST = 0.15; // LEAST: share of the rays of a side that must meet a muscle
const layered = new WeakMap<Part, { grid: Grid; key: string; out: Layering }>(); // bestView asks for the layers the caller has just asked for
export function layering(sel: Part[], muscles: Part[], bones: Part[], m: number): Layering {
  if (!sel.length) return { over: [], under: [], next: [] };
  const grid = gridOf(muscles, m), key = sel.map((p) => p.gid).join(), had = layered.get(sel[0]);
  if (!had || had.grid !== grid || had.key !== key) layered.set(sel[0], { grid, key, out: layersOf(sel, muscles, bones, m) });
  const out = layered.get(sel[0])!.out; return { ...out, over: [...out.over], under: [...out.under] };
}
function layersOf(sel: Part[], muscles: Part[], bones: Part[], m: number): Layering {
  const g = gridOf(muscles, m), gb = gridOf(bones, m), cores = coresAt(m), own = new Set(sel), list = samples(sel, m, 700), n = g.parts.length;
  const armSel = sel.some((p) => atArm(chainsOf(p))), onlyArm = sel.every((p) => armOnly(chainsOf(p)));
  const skip = new Uint8Array(n), mine = COMPARTMENT[sel[0].k]; // skip: never a layer of this selection
  const across = (p: Part) => { const c = COMPARTMENT[p.k]; return !!c && !!mine && c[0] === mine[0] && c[1] !== mine[1]; };
  const other = sel.every((p) => p.s === 'L') ? 'R' : sel.every((p) => p.s === 'R') ? 'L' : null; // one side asked for: the other side is no layer of it
  g.parts.forEach((p, j) => { if (own.has(p) || p.d === 1 || p.s === other || across(p) || (!armSel && armOnly(g.chains[j])) || (onlyArm && !atArm(g.chains[j]))) skip[j] = 1; });
  const hits = [new Float64Array(n), new Float64Array(n)], far = [new Float64Array(n), new Float64Array(n)], wins = [new Float64Array(n * n), new Float64Array(n * n)], rays = [0, 0];
  const bed = new Map<number, number>(); // bone that ends an inward ray -> how many
  const first = new Float64Array(n).fill(Infinity), found: number[] = [], met: { side: number; order: number[] }[] = []; // met: per ray, the muscles from near to far
  const trunk = g.chains.map((c) => c.includes('trunk')), armpit = 1.22 - 0.06 * m;
  for (const s of list) {
    const { c, chain } = coreOf(s, cores), d = Math.hypot(s.x - c[0], s.y - c[1], s.z - c[2]) || 1, ox = (s.x - c[0]) / d, oy = (s.y - c[1]) / d, oz = (s.z - c[2]) / d;
    const l = Math.hypot(s.nx, s.ny, s.nz) || 1, face = (s.nx * ox + s.ny * oy + s.nz * oz) / l; if (Math.abs(face) < FACING) continue; // an edge: beside, not over or under
    const side = face > 0 ? 0 : 1, sign = side ? -1 : 1; rays[side]++;
    let ux = s.nx / l + 0.4 * ox * sign, uy = s.ny / l + 0.4 * oy * sign, uz = s.nz / l + 0.4 * oz * sign; const q0 = Math.hypot(ux, uy, uz); ux /= q0; uy /= q0; uz /= q0;
    const end = side ? d - BONE[chain] : Math.max(0.03, REACH[chain] - d);
    found.length = 0; let news = 0; // from here on the muscles of this step
    for (let t = STEP / 2; t <= end; t += STEP) {
      const x = s.x + ux * t, y = s.y + uy * t, z = s.z + uz * t;
      near(g, x, y, z, TUBE, (q, j) => {
        if (skip[j] || wrongSide(g.parts[j], s.x) || (onlyArm && trunk[j] && g.pos[q * 3 + 1] < armpit)) return; // below the armpit the arm only hangs beside the trunk
        if (first[j] === Infinity) found.push(j); else if (found.indexOf(j) < news) return;
        first[j] = Math.min(first[j], (g.pos[q * 3] - s.x) * ux + (g.pos[q * 3 + 1] - s.y) * uy + (g.pos[q * 3 + 2] - s.z) * uz); // along the ray, finer than the step
      });
      news = found.length;
      let bone = -1, least = Infinity; near(gb, x, y, z, TUBE, (_, j, d2) => { if (d2 < least) { least = d2; bone = j; } });
      if (bone >= 0) { if (side) bed.set(bone, (bed.get(bone) ?? 0) + 1); break; }
    }
    for (const j of found) { hits[side][j]++; far[side][j] += first[j]; for (const k of found) if (first[j] > first[k] + 0.001) wins[side][j * n + k]++; }
    met.push({ side, order: [...found].sort((a, b) => first[a] - first[b]) });
    for (const j of found) first[j] = Infinity;
  }
  const rows = new Set(sel.map((p) => p.row)), shallow = Math.min(...sel.map((p) => p.depth)), deepest = Math.max(...sel.map((p) => p.depth)), size = sel.reduce((a, p) => a + thin(p.pm).length, 0);
  const listed = (pairs: Set<string>, side: number, p: Part) => [...rows].some((r) => pairs.has(side ? `${r}>${p.row}` : `${p.row}>${r}`));
  const share = (side: number, j: number) => Math.min(1, hits[side][j] / Math.max(1, rays[side]));
  const pick = (side: number): Near[] => {
    const h = hits[side], chosen: number[] = [], added: number[] = [];
    if (side && [...rows].some((r) => ON_BONE.has(r))) return [];
    g.parts.forEach((p, j) => {
      if (skip[j] || listed(NOT_OVER, side, p)) return;
      if (side ? p.depth < shallow : p.depth > deepest) { if (listed(OVER, side, p)) added.push(j); return; } // against the dissection order
      const s1 = share(side, j), covered = s1 * size / thin(p.pm).length; // of the selection's side, and of the other muscle's: a small one counts under a big one
      if (h[j] >= 3 && (s1 >= LEAST || (covered >= 0.3 && h[j] >= 5)) && s1 >= 1.4 * share(1 - side, j)) chosen.push(j); // else too little of it, or beside the selection
      else if (listed(OVER, side, p)) added.push(j);
    });
    // farther along the ray = farther from the selection; rays that pass both muscles decide their order
    const rank = new Map(chosen.map((j) => { let w = 0, l = 0; for (const k of chosen) if (k !== j) { const a = wins[side][j * n + k], b = wins[side][k * n + j]; if (a + b >= 3) { if (a > b) w++; else if (b > a) l++; } } return [j, (w - l) / Math.max(1, w + l)]; }));
    chosen.sort((a, b) => rank.get(a)! - rank.get(b)! || far[side][a] / h[a] - far[side][b] / h[b]); // nearest first
    for (const j of added) { const at = chosen.findIndex((k) => side ? g.parts[k].depth > g.parts[j].depth : g.parts[k].depth < g.parts[j].depth); chosen.splice(at < 0 ? chosen.length : at, 0, j); }
    return (side ? chosen : chosen.reverse()).map((j) => ({ part: g.parts[j], share: Math.max(0.01, share(side, j)) }));
  };
  const [last, ends] = [...bed].sort((a, b) => b[1] - a[1])[0] ?? [-1, 0], floor = ends > 2 && ends >= (sel.some((p) => ON_BONE.has(p.row)) ? 0.1 : 0.4) * rays[1] && !sel.some((p) => COVER[p.row] === gb.parts[last].n) ? gb.parts[last] : undefined;
  const over = pick(0), under = pick(1);
  const next = [over, under].map((list, side) => {
    const count = new Map(list.map((o) => [o.part, 0])); for (const r of met) if (r.side === side) { const j = r.order.find((k) => count.has(g.parts[k])); if (j !== undefined) count.set(g.parts[j], count.get(g.parts[j])! + 1); }
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  }) as [Part?, Part?];
  return { over, under, next, floor };
}

/* ---------------- what touches ---------------- */
const TOUCH = 0.01, FLAT = 0.0055; // a neighbouring vertex this close, with the sample this close to its tangent plane
export function neighbours(sel: Part[], muscles: Part[], m: number): Near[] {
  if (!sel.length) return [];
  const g = gridOf(muscles, m), own = new Set(sel), list = samples(sel, m, 900), count = new Float64Array(g.parts.length), mark = new Int32Array(g.parts.length).fill(-1);
  const left = sel.some((p) => p.s !== 'R'), right = sel.some((p) => p.s !== 'L'), across = g.parts.map((p) => (p.s === 'L' && !left) || (p.s === 'R' && !right));
  list.forEach((s, i) => near(g, s.x, s.y, s.z, TOUCH, (q, j, d2) => {
    if (mark[j] === i || wrongSide(g.parts[j], s.x) || (across[j] && d2 > 0.004 * 0.004)) return; // across the midline only what really touches
    const off = (s.x - g.pos[q * 3]) * g.nor[q * 3] + (s.y - g.pos[q * 3 + 1]) * g.nor[q * 3 + 1] + (s.z - g.pos[q * 3 + 2]) * g.nor[q * 3 + 2];
    if (Math.abs(off) <= FLAT) { mark[j] = i; count[j]++; }
  }));
  const out: Near[] = [];
  const size = sel.reduce((a, p) => a + thin(p.pm).length, 0);
  g.parts.forEach((p, j) => { const s1 = count[j] / list.length; if (!own.has(p) && count[j] >= 4 && (s1 >= 0.02 || s1 * size / thin(p.pm).length >= 0.08)) out.push({ part: p, share: count[j] / list.length }); });
  return out.sort((a, b) => b.share - a.share);
}

/* ---------------- where to look from ---------------- */
const PIXEL = 0.012, BEHIND = 0.012;
// solid: bones drawn solid; what they hide counts as unseen, what only faded muscles cover counts half
export function bestView(sel: Part[], muscles: Part[], bones: Part[], m: number, solid: Part[] = []): { dir: Vec3; seen: number } {
  if (!sel.length) return { dir: [0, 0, 1], seen: 0 };
  const g = gridOf(muscles, m), away = new Set<Part>([...sel, ...layering(sel, muscles, bones, m).over.map((o) => o.part)]), list = samples(sel, m, 220);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const s of list) [s.x, s.y, s.z].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); });
  const mid = lo.map((v, k) => (v + hi[k]) / 2), radius = Math.hypot(...hi.map((v, k) => v - lo[k])) / 2;
  // what can be in the way: the other muscles (one point per cube) and the bones along the core of the arms, legs and spine, all within 30 cm
  // sideways; the camera is nearly level, so nothing far above or below
  const occ: number[] = [], cubes = new Set<number>(), wide = (radius + 0.3) ** 2;
  const within = (x: number, y: number, z: number) => y > lo[1] - 0.12 && y < hi[1] + 0.12 && (x - mid[0]) ** 2 + (z - mid[2]) ** 2 <= wide;
  for (let i = 0; i < g.of.length; i++) {
    const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2];
    if (!within(x, y, z) || away.has(g.parts[g.of[i]])) continue;
    const k = (Math.floor(x * 85) + 128) * 65536 + (Math.floor(y * 85) + 128) * 256 + Math.floor(z * 85) + 128; if (!cubes.has(k)) { cubes.add(k); occ.push(x, y, z); }
  }
  for (const [chain, line] of coresAt(m)) {
    const r = BONE[chain]; if (!r) continue;
    for (const side of chain === 'trunk' ? [1] : [1, -1]) for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i], steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.01);
      for (let q = 0; q < steps; q++) { const t = q / steps, x = (a[0] + (b[0] - a[0]) * t) * side, y = a[1] + (b[1] - a[1]) * t, z = a[2] + (b[2] - a[2]) * t; if (within(x, y, z)) occ.push(x, y, z, x + r, y, z, x - r, y, z, x, y, z + r, x, y, z - r); }
    }
  }
  const split = occ.length; // from here on solid
  for (const p of solid) for (const i of thin(p.pm)) { const x = p.pm[i] + (p.pf[i] - p.pm[i]) * m, y = p.pm[i + 1] + (p.pf[i + 1] - p.pm[i + 1]) * m, z = p.pm[i + 2] + (p.pf[i + 2] - p.pm[i + 2]) * m; if (within(x, y, z)) occ.push(x, y, z); }
  const points = Float32Array.from(occ), W = Math.ceil(2 * radius / PIXEL) + 3, veil = new Float32Array(W * W), wall = new Float32Array(W * W);
  const look = (turn: number, y: number) => { // turn: steps of 15 degrees around the figure
    const az = turn * Math.PI / 12, flat = Math.sqrt(1 - y * y), d: Vec3 = [Math.sin(az) * flat, y, Math.cos(az) * flat];
    const rx = Math.cos(az), rz = -Math.sin(az), ux = d[1] * rz, uy = d[2] * rx - d[0] * rz, uz = -d[1] * rx; // screen right and up
    veil.fill(-Infinity); wall.fill(-Infinity);
    for (let i = 0; i < points.length; i += 3) {
      const x = points[i] - mid[0], h = points[i + 1] - mid[1], z = points[i + 2] - mid[2];
      const c = ((x * rx + z * rz + radius) / PIXEL + 0.5) | 0, r = ((x * ux + h * uy + z * uz + radius) / PIXEL + 0.5) | 0;
      if (c < 0 || r < 0 || c >= W - 1 || r >= W - 1) continue;
      const t = x * d[0] + h * d[1] + z * d[2], q = r * W + c, depth = i < split ? veil : wall;
      if (t > depth[q]) depth[q] = t; if (t > depth[q + 1]) depth[q + 1] = t; if (t > depth[q + W]) depth[q + W] = t; if (t > depth[q + W + 1]) depth[q + W + 1] = t;
    }
    let facing = 0, open = 0, weight = 0;
    for (const s of list) {
      const toward = s.nx * d[0] + s.ny * d[1] + s.nz * d[2]; if (toward < 0.2) continue; facing++;
      const x = s.x - mid[0], h = s.y - mid[1], z = s.z - mid[2], c = ((x * rx + z * rz + radius) / PIXEL + 1) | 0, r = ((x * ux + h * uy + z * uz + radius) / PIXEL + 1) | 0;
      const t = x * d[0] + h * d[1] + z * d[2] + BEHIND, q = r * W + c; if (wall[q] > t) continue;
      if (veil[q] <= t) { open++; weight += toward; } else weight += toward * 0.25;
    }
    return { dir: d, seen: facing ? open / facing : 0, turn, y, score: weight * (1 + 0.04 * Math.abs(Math.cos(az)) - 0.1 * Math.abs(y)) }; // of two equal views, the plainer one
  };
  let best = look(0, 0);
  const tried = (turn: number, y: number) => { const v = look(turn, y); if (v.score > best.score) best = v; };
  for (const y of [0, 0.25, -0.25]) for (let turn = y ? 0 : 2; turn < 24; turn += 2) tried(turn, y); // every 30 degrees,
  const { turn, y } = best; tried(turn - 1, y); tried(turn + 1, y); tried(turn, y ? Math.sign(y) * 0.34 : 0.12); // then closer around the best
  return { dir: best.dir, seen: best.seen };
}
