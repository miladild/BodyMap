import type { Bounds, Vec3 } from '../types';

// Body regions of the little map. Boxes are stored for the figure's left half (x >= 0, it faces +z); the right half mirrors them.
export type Base = 'head' | 'shoulder' | 'upperArm' | 'forearm' | 'chest' | 'abdomen' | 'upperBack' | 'lowerBack' | 'hip' | 'thigh' | 'knee' | 'lowerLeg' | 'foot';
export type BoxTable = Record<Base, Bounds>;
export interface Spot { base: Base; side: 'L' | 'R' | 'C' }

const LIMBS: Base[] = ['head', 'shoulder', 'upperArm', 'forearm', 'hip', 'thigh', 'knee', 'lowerLeg', 'foot'];
export const FRONT: Base[] = [...LIMBS, 'chest', 'abdomen'], BACK: Base[] = [...LIMBS, 'upperBack', 'lowerBack'];
export const MIDLINE = new Set<Base>(['head', 'chest', 'abdomen', 'upperBack', 'lowerBack']); // one region for both sides

// Region of a point of the body seen from the front or from behind. Depth does not matter: seen from one side, no two regions share an x and y.
// Boxes overlap a little; a point then belongs to the box it is most central in, and outside every box to the nearest one.
export function classify(x: number, y: number, back: boolean, boxes: BoxTable): Spot {
  const ax = Math.abs(x); let best: Base = 'head', bd = Infinity, bn = Infinity;
  for (const k of back ? BACK : FRONT) {
    const b = boxes[k]; const dx = Math.max(b[0] - ax, 0, ax - b[3]), dy = Math.max(b[1] - y, 0, y - b[4]), d = Math.hypot(dx, dy);
    const n = Math.max(Math.abs(ax - (b[0] + b[3]) / 2) / (b[3] - b[0]), Math.abs(y - (b[1] + b[4]) / 2) / (b[4] - b[1]));
    if (d < bd - 1e-9 || (d < bd + 1e-9 && n < bn)) { best = k; bd = d; bn = n; }
  }
  return { base: best, side: MIDLINE.has(best) ? 'C' : x >= 0 ? 'L' : 'R' };
}

export function mixBounds(a: Bounds, b: Bounds, m: number): Bounds { return a.map((v, i) => v + (b[i] - v) * m) as Bounds; }
export function boxCentre(b: Bounds): Vec3 { return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; }
