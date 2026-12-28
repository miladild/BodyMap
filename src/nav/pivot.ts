import type { Bounds, Part, Vec3 } from '../types';
import { mixBounds } from './classify';

// Camera maths for navigation: plain numbers, no three.js and no DOM, so node can check it (tools/verify/nav.check.mjs).
export interface Pose { eye: Vec3; target: Vec3 }               // camera position and the point it orbits
export interface Lens { fov: number; aspect: number }           // vertical field of view in degrees
export type Solid = Pick<Part, 'b' | 'bf' | 'pm' | 'pf' | '_st'>; // what is needed of a Part

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const along = (p: Vec3, d: Vec3, t: number): Vec3 => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const unit = (a: Vec3): Vec3 => { const l = Math.sqrt(dot(a, a)) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const half = (l: Lens) => Math.tan(l.fov * Math.PI / 360); // half the visible height at distance 1
export const distance = (p: Pose) => Math.sqrt(dot(sub(p.target, p.eye), sub(p.target, p.eye)));
export const forward = (p: Pose) => unit(sub(p.target, p.eye));
export const move = (p: Pose, by: Vec3): Pose => ({ eye: along(p.eye, by, 1), target: along(p.target, by, 1) });

// Screen axes of the camera: right, up, forward. The camera never looks straight up or down.
export function axes(p: Pose): [right: Vec3, up: Vec3, fwd: Vec3] {
  const f = forward(p), r = unit([-f[2], 0, f[0]]);
  return [r, [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], f];
}
// Direction through a point of the picture; nx, ny from -1 (left, bottom) to 1 (right, top)
export function rayThrough(p: Pose, lens: Lens, nx: number, ny: number): Vec3 {
  const [r, u, f] = axes(p), t = half(lens); return unit(along(along(f, r, nx * t * lens.aspect), u, ny * t));
}

/* ---------------- where the body is ---------------- */
// Same rule as picking: peeled-off and hidden parts do not count, ghosted ones do
const shown = (p: Solid) => p._st !== 'hidden' && p._st !== 'off' && p._st !== 'rghost' && p._st !== 'rhidden';
export const solid = (p: Solid) => p._st === undefined || p._st === 'solid';
function rayHits(b: Bounds, pad: number, eye: Vec3, dir: Vec3): boolean {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) { const inv = 1 / (dir[i] || 1e-12), a = (b[i] - pad - eye[i]) * inv, c = (b[i + 3] + pad - eye[i]) * inv; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); }
  return t0 <= t1;
}
// About the distance between neighbouring vertices: big flat parts have large triangles, small ones fine detail
function spacing(b: Bounds, vertices: number) { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return clamp(Math.sqrt(2 * (x * y + y * z + z * x) / vertices), 0.004, 0.016); }
export interface Hit<P> { front: number; back: number; part: P | null } // part: the one in front, null when the ray only passes close by
// Nearest and farthest point of the body along a ray (dir of length 1), from the vertices close to it. Costs well under a millisecond: only parts whose box the ray crosses.
export function surface<P extends Solid>(parts: P[], m: number, eye: Vec3, dir: Vec3, counts: (p: Solid) => boolean = shown): Hit<P> | null {
  let front = Infinity, back = -Infinity, near = 0.03 ** 2, nearT = 0, part: P | null = null;
  for (const p of parts) {
    if (!counts(p)) continue; const box = mixBounds(p.b, p.bf, m), a = p.pm, f = p.pf, tol = spacing(box, a.length / 3), t2 = tol * tol; if (!rayHits(box, tol, eye, dir)) continue;
    for (let i = 0; i < a.length; i += 3) {
      const x = a[i] + (f[i] - a[i]) * m - eye[0], y = a[i + 1] + (f[i + 1] - a[i + 1]) * m - eye[1], z = a[i + 2] + (f[i + 2] - a[i + 2]) * m - eye[2];
      const t = x * dir[0] + y * dir[1] + z * dir[2]; if (t < 0.02) continue; const off = x * x + y * y + z * z - t * t;
      if (off < t2 && off < t * t * 0.0025) { if (t < front) { front = t; part = p; } if (t > back) back = t; } else if (off < near) { near = off; nearT = t; }
    }
  }
  return front < Infinity ? { front, back, part } : nearT ? { front: nearT, back: nearT, part: null } : null;
}
// The ray misses the body: distance along it at which it passes closest to a part. `within`: at most this far off, as a share of that distance
export function nearestDepth(parts: Solid[], m: number, eye: Vec3, dir: Vec3, counts: (p: Solid) => boolean = shown, within = Infinity): number | null {
  let best = Infinity, depth: number | null = null;
  for (const p of parts) {
    if (!counts(p)) continue; const b = mixBounds(p.b, p.bf, m), c: Vec3 = [(b[0] + b[3]) / 2 - eye[0], (b[1] + b[4]) / 2 - eye[1], (b[2] + b[5]) / 2 - eye[2]];
    const t = dot(c, dir); if (t < 0.05) continue;
    const off = Math.sqrt(Math.max(0, dot(c, c) - t * t)) - Math.min(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2; if (off < best && off < within * t) { best = off; depth = t; }
  }
  return depth;
}
// What the user is looking at along a ray: solid parts first, also through ghosts, since an isolated muscle or the muscles of a line are seen through the rest.
// A ghost counts only when nothing solid is near the ray.
export function lookedUpon<P extends Solid>(parts: P[], m: number, eye: Vec3, dir: Vec3): Hit<P> | null {
  const s = surface(parts, m, eye, dir, solid); if (s) return s; const g = surface(parts, m, eye, dir), at = g ? nearestDepth(parts, m, eye, dir, solid, 0.1) : nearestDepth(parts, m, eye, dir);
  return at === null ? g : { front: at, back: at, part: null };
}

/* ---------------- the pivot ---------------- */
// Put the orbit centre `depth` metres in front of the camera. The camera and its direction stay, so the picture does not change.
export function retarget(p: Pose, depth: number, min: number, max: number): Pose { return { eye: p.eye, target: along(p.eye, forward(p), clamp(depth, min, max)) }; }
// Depth of what is in the middle of the picture: a little below the surface, so that limbs turn in place and the skin of the trunk does not swing away
export function pivotDepth(parts: Solid[], m: number, p: Pose): number {
  const d = distance(p), dir = forward(p), s = lookedUpon(parts, m, p.eye, dir);
  return s ? s.front + Math.min((s.back - s.front) / 2, 0.04 + 0.08 * clamp((d - 0.6) / 2.4, 0, 1)) : d;
}
// Scale the distance to `at` by `s`. `at` keeps its place in the picture and the view direction does not change.
export function zoomAbout(p: Pose, at: Vec3, s: number, min: number, max: number, clear = 0.1): Pose {
  const d = distance(p), gap = Math.sqrt(dot(sub(at, p.eye), sub(at, p.eye)));
  const lo = Math.max(min / d, clear / (gap || 1)), hi = max / d; s = s < 1 ? Math.max(s, Math.min(1, lo)) : Math.min(s, Math.max(1, hi));
  const f = (v: Vec3): Vec3 => along(at, sub(v, at), s); return { eye: f(p.eye), target: f(p.target) };
}

/* ---------------- keeping the figure in sight ---------------- */
// Distance at which the whole figure fits; same framing as bodyFit() in main.ts
export function wholeBody(lens: Lens, m: number): { d: number; y: number } {
  const k = 1 - 0.045 * m, h = 1.66 * k, t = half(lens); return { d: Math.max(h / 0.85 / 2 / t, 0.84 * k / 0.9 / 2 / t / Math.max(0.2, lens.aspect)), y: h / 2 };
}
// The same from above or below (el: the angle in radians). Seen from the top the body is short and near: it would shrink to a small shape at the distance that fits
// it standing. It is taken as a round block here, so that turning around it at one height never changes the distance.
export function wholeFrom(lens: Lens, m: number, el: number): number {
  const k = 1 - 0.045 * m, h = 0.83 * k, r = 0.36 * k, t = half(lens), need = (a: number) => {
    const s = Math.abs(Math.sin(a)), c = Math.cos(a); return Math.max((h * c + r * s) / 0.85 / t + h * s - r * c, (h * c - r * s) / 0.85 / t + h * s + r * c, r / 0.9 / t / Math.max(0.2, lens.aspect) + 0.7 * h * s);
  };
  return wholeBody(lens, m).d * need(el) / need(0);
}
// How far the view has strayed, as a shift in the picture plane that would bring it back ([0, 0, 0] when all is well). Close up, the middle of the picture
// has to stay near some part of the body; the farther out, the more the whole figure is kept in the middle.
export function strayed(p: Pose, parts: Solid[], m: number, lens: Lens): Vec3 {
  const d = distance(p), [r, u, f] = axes(p), fit = wholeBody(lens, m), free = 1 - 0.9 * clamp((d / fit.d - 0.45) / 0.55, 0, 1);
  const from = sub(p.target, [0, fit.y, 0.05]), x = dot(from, r), y = dot(from, u), wide = 0.34 * free + 0.05, high = fit.y * free;
  const flat = (v: Vec3): Vec3 => along([r[0] * dot(v, r), r[1] * dot(v, r), r[2] * dot(v, r)], u, dot(v, u)); // drop the part along the view: that would be a zoom
  const back = along([0, 0, 0], r, clamp(x, -wide, wide) - x).map((v, i) => v + u[i] * (clamp(y, -high, high) - y)) as Vec3, at = along(p.target, back, 1), margin = 0.4 * d * half(lens) * Math.min(1, lens.aspect);
  let best = Infinity, by: Vec3 | null = null;
  for (const q of parts) {
    if (!shown(q)) continue; const b = mixBounds(q.b, q.bf, m);
    const to: Vec3 = [clamp(at[0], b[0], b[3]) - at[0], clamp(at[1], b[1], b[4]) - at[1], clamp(at[2], b[2], b[5]) - at[2]]; if (d + dot(to, f) < 0.05) continue; // behind the camera
    const off = flat(to), l = dot(off, off); if (l < best) { best = l; by = off; if (!l) break; }
  }
  const l = Math.sqrt(best), pull = by && l > margin ? (l - margin) / l : 0;
  return by && pull ? along(back, by, pull) : back;
}

// Turning speed for OrbitControls: a drag over the height of the picture turns the figure by 290 degrees from afar and by half a turn close up, enough to get from the front of a knee to its back
export function turnSpeed(d: number) { return 0.5 + 0.3 * clamp(Math.log(d / 0.25) / Math.log(12), 0, 1); }

/* ---------------- fixed views ---------------- */
export const PRESETS = { front: 0, back: 180, left: 90, right: -90, q: 34 } as const; // degrees around the figure, as CAMS in main.ts
export type Preset = keyof typeof PRESETS;
export const azimuth = (p: Pose) => Math.atan2(p.eye[0] - p.target[0], p.eye[2] - p.target[2]);
export function nearestPreset(az: number): { name: Preset; off: number } {
  let name: Preset = 'front', off = Infinity;
  for (const k of Object.keys(PRESETS) as Preset[]) { const a = az - PRESETS[k] * Math.PI / 180, d = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); if (d < off) { off = d; name = k; } }
  return { name, off };
}
export function orbit(target: Vec3, az: number, el: number, d: number): Pose {
  return { target, eye: [target[0] + Math.sin(az) * Math.cos(el) * d, target[1] + Math.sin(el) * d, target[2] + Math.cos(az) * Math.cos(el) * d] };
}
