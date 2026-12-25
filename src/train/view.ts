// Where to look when an exercise is lit up on the figure: peel level, framing and label spots. Pure functions on the mesh parts.
import { partOf } from '../info/parts';
import type { Part, Vec3 } from '../types';

export interface TrainView { min: Vec3; max: Vec3; az: number } // az: camera direction, 0 = front, PI/2 = the figure's left

// Peel level at which the deepest worked muscle is uncovered. Per muscle key the shallowest head counts.
export function peelFor(parts: Part[]): number {
  const d = new Map<string, number>(); parts.forEach(p => d.set(p.k, Math.min(d.get(p.k) ?? 9, p.depth)));
  return d.size ? Math.max(...d.values()) - 1 : 0;
}

// Side of the body a muscle is best seen from; everything not listed shows itself from the front.
const SIDE: Record<string, Vec3> = {}; const put = (v: Vec3, ks: string) => ks.split(' ').forEach(k => SIDE[k] = v);
put([0.25, 0, -0.97], 'occipitalis splenius suboccipitals semispinalis trapezius lat rhomboids serratusPost quadLumb erector multifidus levator tlf supraspinatus infraspinatus teresMajor teresMinor triceps anconeus wristExtensors extDigitorum thumbExt supinator gluteMax piriformis deepRotators quadFemoris sacrotuberous semitend semimem bicepsFem gastrocnemius soleus plantaris popliteus achilles tibPost fhl fdl');
put([0.98, 0, 0.2], 'temporalis temporoparietalis masseter pterygoids scalenes deltoid brachioradialis serratus extOblique gluteMed gluteMin tfl itb vastLat fibularis');
put([0.3, -0.9, 0.3], 'plantarFascia footIntrinsic shortToeFlexors abductorHallucis abductorDigMin longPlantar');
export const SIDE_KEYS = Object.keys(SIDE);
const FRONT: Vec3 = [0.25, 0, 0.97];
const PART_SIDE: Record<string, Vec3> = { 'deltoid.front': FRONT, 'deltoid.rear': [0.5, 0, -0.87] }; // a part may show itself from elsewhere than its muscle
const seenFrom = (p: Part) => PART_SIDE[partOf(p) || ''] || SIDE[p.k] || FRONT;
function facing(p: Part): Vec3 { const v = seenFrom(p); return [p.s === 'C' ? 0 : p.s === 'R' ? -v[0] : v[0], v[1], v[2]]; }

// Vertex that carries the label: near the middle of the part, on its open side.
export function labelVertex(p: Part): number {
  const f = facing(p), h = p.r * 0.35, P = p.pm, N = p.nm, step = Math.max(1, p.nv / 3000 | 0); let best = 0, bd = 1e9;
  for (let i = 0; i < p.nv; i += step) {
    const o = i * 3, away = N[o] * f[0] + N[o + 1] * f[1] + N[o + 2] * f[2];
    const d = Math.hypot(P[o] - p.c[0] - f[0] * h, P[o + 1] - p.c[1] - f[1] * h, P[o + 2] - p.c[2] - f[2] * h) + (away < 0.2 ? 1 : 0);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

// One part per muscle key for the labels: the largest one, on the left or the midline.
export function labelParts(parts: Part[]): Part[] {
  const m = new Map<string, Part>(); parts.forEach(p => { const q = m.get(p.k); if (p.s !== 'R' && (!q || p.r > q.r)) m.set(p.k, p); });
  return [...m.values()];
}

// Frames the worked area; `parts` in order of importance. Far from the midline (arms) one side is enough, otherwise both are shown.
export function viewFor(parts: Part[], m: number): TrainView | null {
  if (!parts.length) return null;
  const one = parts.filter(p => p.s !== 'R'), outer = Math.max(...one.map(p => p.c[0])) > 0.2, ps = outer && one.length ? one : parts;
  const min: Vec3 = [9, 9, 9], max: Vec3 = [-9, -9, -9];
  ps.forEach(p => { for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p.b[k] + (p.bf[k] - p.b[k]) * m); max[k] = Math.max(max[k], p.b[k + 3] + (p.bf[k + 3] - p.b[k + 3]) * m); } });
  // every muscle has a vote, the first ones count most; front and back muscles together give a view from the side
  let x = 0, z = 0, sum = 0; ps.filter((p, i) => ps.findIndex(q => q.k === p.k) === i).forEach((p, i) => { const v = seenFrom(p), w = 1 / (i + 1); x += v[0] * w; z += v[2] * w; sum += w; });
  return { min, max, az: Math.atan2(Math.max(x, sum * 0.35), z) };
}
