// The phone's geometry for the drawn layers: the anchor points of each fascial line copy (male and female), the stations of its primary copy,
// the courses of the nerves (male, and female through the app's own warp), and the box of a set of parts. Reads the app's parts and the
// line and nerve files; changes nothing. The anchor rule is main.ts's anchorPos (kept in step by hand: the offset along the normal, OFF).
// Lazy: nothing is read until the model is loaded (the parts are filled at the end of build()), and the results are kept per parts array.
import * as THREE from 'three';
import L3D from '../lines3d.json';
import COURSES_UPPER from '../nerve/courses-upper.json';
import COURSES_LOWER from '../nerve/courses-lower.json';
import { warpFrom, type Point } from '../nerve/render-path';
import type { CourseFile } from '../nerve/render';
import type { AnchorRef, Line3D, Part } from '../types';
import type { LineCopy, NervePath } from './scene';
import { GRID } from './content/lines';

const OFF = 0.0045;                                    // metres: an anchor sits this far off its part, along the normal (main.ts OFF)
const L = L3D as unknown as Record<string, Line3D>;
const COURSES: CourseFile[] = [COURSES_UPPER, COURSES_LOWER] as unknown as CourseFile[];

/** The parts by the pack numbers the line files use: 1 muscles, 2 bones (main.ts PACKS). Rebuilt when the parts array changes. */
let packsFor: Part[] | null = null, packs: [Part[], Part[]] = [[], []];
function partsByPack(all: Part[]): [Part[], Part[]] {
  if (packsFor !== all) { packsFor = all; packs = [all.filter(p => p.grp === 'm'), all.filter(p => p.grp === 'b')]; }
  return packs;
}
function anchor(all: Part[], ref: AnchorRef, female: boolean): THREE.Vector3 {
  const pk = partsByPack(all), p = (ref[0] === 1 ? pk[0] : pk[1])[ref[1]];
  const i = ref[2] * 3, P = female ? p.pf : p.pm, N = female ? p.nfm : p.nm;
  return new THREE.Vector3(P[i] + N[i] * OFF, P[i + 1] + N[i + 1] * OFF, P[i + 2] + N[i + 2] * OFF);
}

/** The copies of a line: raw anchors in both forms, and the stations of the primary copy (station: the app's index, si: its index in the copy). */
const copyCache = new Map<string, { parts: Part[]; copies: LineCopy[] }>();
export function lineCopies(all: Part[], id: string): LineCopy[] {
  const hit = copyCache.get(id); if (hit && hit.parts === all) return hit.copies;
  const copies: LineCopy[] = (L[id]?.copies ?? []).map(cp => ({
    male: cp.pts.map(r => anchor(all, r, false)), female: cp.pts.map(r => anchor(all, r, true)), primary: cp.primary,
    stations: cp.primary ? cp.st.map((pi, si) => ({ si, male: anchor(all, cp.pts[pi], false), female: anchor(all, cp.pts[pi], true) })) : [],
  }));
  if (all.length) copyCache.set(id, { parts: all, copies });
  return copies;
}

export const LINE_IDS: readonly string[] = GRID;

/** The paths of a nerve, male and female. Female = the course moved by the app's own warp (the same as the nerve layer's). */
let warpOf: { parts: Part[]; warp: (x: number, y: number, z: number) => Point } | null = null;
const pathCache = new Map<string, { parts: Part[]; paths: NervePath[] }>();
export function nervePaths(all: Part[], id: string): NervePath[] {
  const hit = pathCache.get(id); if (hit && hit.parts === all) return hit.paths;
  if (!warpOf || warpOf.parts !== all) warpOf = { parts: all, warp: warpFrom(all) };
  const warp = warpOf.warp;
  const paths: NervePath[] = [];
  const c = COURSES.map(f => f.courses[id]).filter(Boolean).pop(); // the later file wins, as the nerve layer's map does
  if (c) {
    for (const p of c.paths) {
      const male = p.points.map(q => new THREE.Vector3(q[0], q[1], q[2]));
      const female = p.points.map(q => { const d = warp(q[0], q[1], q[2]); return new THREE.Vector3(q[0] + d[0], q[1] + d[1], q[2] + d[2]); });
      paths.push({ male, female, trunk: !p.to }); // a path with no muscle named runs to the next nerve: a trunk
    }
  }
  if (all.length) pathCache.set(id, { parts: all, paths });
  return paths;
}
export const NERVE_IDS = (): string[] => [...new Set(COURSES.flatMap(f => Object.keys(f.courses)))];

/** The box of the parts at a morph (0 male, 1 female): the vertices of each part, in body metres. */
export function boxOf(parts: readonly Part[], morph: number): THREE.Box3 {
  const b = new THREE.Box3(), v = new THREE.Vector3();
  for (const p of parts) {
    const P = p.pm, F = p.pf;
    for (let i = 0; i < P.length; i += 3) { v.set(P[i] + (F[i] - P[i]) * morph, P[i + 1] + (F[i + 1] - P[i + 1]) * morph, P[i + 2] + (F[i + 2] - P[i + 2]) * morph); b.expandByPoint(v); }
  }
  return b;
}
