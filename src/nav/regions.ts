import type { Vec3 } from '../types';
import { BACK, boxCentre, classify, FRONT, MIDLINE, mixBounds, type Base, type Spot } from './classify';
import { half, orbit, type Lens, type Pose } from './pivot';
import { BOXES } from './region-data';

const NAMES: Record<Base, string> = {
  head: 'Head and neck', shoulder: 'shoulder', upperArm: 'upper arm', forearm: 'forearm and hand', chest: 'Chest', abdomen: 'Abdomen', upperBack: 'Upper back', lowerBack: 'Lower back',
  hip: 'hip and glutes', thigh: 'thigh', knee: 'knee', lowerLeg: 'lower leg', foot: 'foot',
};
export const regionName = (s: Spot) => s.side === 'C' ? NAMES[s.base] : (s.side === 'L' ? 'Left ' : 'Right ') + NAMES[s.base];
export const regionId = (s: Spot) => s.base + '-' + s.side;
// Regions on the front or back of the map, from head to foot, the figure's right side first (it is on the left of the front view)
const ORDER: Base[] = ['head', 'shoulder', 'chest', 'upperBack', 'upperArm', 'abdomen', 'lowerBack', 'forearm', 'hip', 'thigh', 'knee', 'lowerLeg', 'foot'];
export function regionsOf(back: boolean): Spot[] {
  const has = back ? BACK : FRONT; return ORDER.filter(k => has.includes(k)).flatMap((base): Spot[] => MIDLINE.has(base) ? [{ base, side: 'C' }] : [{ base, side: 'R' }, { base, side: 'L' }]);
}
export function regionBox(base: Base, m: number) { return mixBounds(BOXES.m[base], BOXES.f[base], m); }
export function regionAt(p: Vec3, m: number, back: boolean): Spot { return classify(p[0], p[1], back, m > 0.5 ? BOXES.f : BOXES.m); }

// Camera for a region: seen from the front or from behind, limbs a little from their outer side, feet from above
const TILT: Partial<Record<Base, number>> = { shoulder: 0.16, foot: 0.5, head: 0.03 }, OUT: Partial<Record<Base, number>> = { shoulder: 0.45, upperArm: 0.5, hip: 0.45, foot: 0.55 };
export function regionView(s: Spot, back: boolean, m: number, lens: Lens): Pose {
  const b = regionBox(s.base, m), c = boxCentre(b), sx = s.side === 'R' ? -1 : 1, out = s.side === 'C' ? 0 : OUT[s.base] ?? 0.3, el = back && s.base === 'foot' ? 0.25 : TILT[s.base] ?? 0.06;
  const w = b[3] - b[0], h = b[4] - b[1], dz = b[5] - b[2], high = h * Math.cos(el) + dz * Math.sin(el), wide = w * Math.cos(out) + dz * Math.sin(out);
  const d = Math.max(0.45, 0.65 * Math.max(high, wide / Math.max(0.3, lens.aspect)) / half(lens) + dz / 2); // the region fills about three quarters of the picture
  return orbit([c[0] * sx, c[1], c[2]], back ? Math.PI - sx * out : sx * out, el, d);
}

// Keyboard on the map: the region next to `from` in a direction of the picture (dx to the right, dy down)
export function neighbour(from: Spot, dx: number, dy: number, back: boolean): Spot {
  const at = (s: Spot) => { const c = boxCentre(BOXES.m[s.base]); return [(s.side === 'R' ? -1 : 1) * c[0] * (back ? -1 : 1), -c[1]]; };
  const [x, y] = at(from); let best = from, score = Infinity;
  for (const s of regionsOf(back)) {
    const [u, v] = at(s), ahead = (u - x) * dx + (v - y) * dy, aside = Math.abs((u - x) * dy) + Math.abs((v - y) * dx); if (ahead < 0.02) continue;
    const q = ahead + aside * 2.5; if (q < score) { score = q; best = s; }
  }
  return best;
}
