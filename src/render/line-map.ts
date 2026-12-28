// Where the names on the figure point, and where the ones that stand in a column beside it go: one name per line on the fascia connection
// map (which draws a dot at every station), one per part around a selected muscle or nerve.
import * as THREE from 'three';
import { stationMaterial } from '../materials';
import type { NodeShape, Part, SharedUniforms } from '../types';

type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
export interface Dot { pm: THREE.Vector3; pf: THREE.Vector3; nm: THREE.Vector3; nf: THREE.Vector3; end?: boolean; shared?: boolean; gid?: number } // place and direction, male and female; end: far from the middle of its part, or between two stations; shared: another line runs there as well; gid: the part it lies on, for the lines

/** The stations of one line as marks, in its colour and shape. */
export function stationDots(dots: readonly Dot[], color: string, shape: NodeShape, shared: SharedUniforms): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(dots.flatMap(d => d.pm.toArray()), 3));
  g.setAttribute('aPosF', new THREE.Float32BufferAttribute(dots.flatMap(d => d.pf.toArray()), 3));
  const mat = stationMaterial(shared, color, shape), p = new THREE.Points(g, mat), size = new THREE.Vector2();
  p.frustumCulled = false; p.renderOrder = 6.5;
  p.onBeforeRender = r => { mat.uniforms.uHalf.value = r.getDrawingBufferSize(size).y / 2; mat.uniforms.uRatio.value = r.getPixelRatio(); };
  return p;
}

const OFF = 0.0045; // metres over the surface
/** A vertex of a part as a place that a name can point at. */
export function vertexDot(p: Part, i: number): Dot {
  const o = i * 3, at = (P: Float32Array, N: Float32Array) => new THREE.Vector3(P[o] + N[o] * OFF, P[o + 1] + N[o + 1] * OFF, P[o + 2] + N[o + 2] * OFF), dir = (N: Float32Array) => new THREE.Vector3(N[o], N[o + 1], N[o + 2]);
  return { pm: at(p.pm, p.nm), pf: at(p.pf, p.nfm), nm: dir(p.nm), nf: dir(p.nfm) };
}
const AROUND = 8, ENDS = 6, dotsOf = new WeakMap<Part, Dot[]>();
/** Places all around the middle of a part, one of which faces the reader from any side, then some spread to its ends for when the middle is out of view. */
export function partDots(p: Part): Dot[] {
  const had = dotsOf.get(p); if (had) return had;
  const { pm: P, nm: N, c } = p, step = Math.max(1, p.nv / 1500 | 0), h = p.r * 0.35, picked: number[] = [];
  const least = (cost: (o: number) => number) => { let best = 0, low = Infinity; for (let i = 0; i < p.nv; i += step) { const v = cost(i * 3); if (v < low) { low = v; best = i; } } return best; };
  for (let k = 0; k < AROUND; k++) {
    const a = k / AROUND * 2 * Math.PI, x = Math.sin(a), z = Math.cos(a);
    picked.push(least(o => Math.hypot(P[o] - c[0] - x * h, P[o + 1] - c[1], P[o + 2] - c[2] - z * h) + (N[o] * x + N[o + 2] * z < 0.2 ? 1 : 0)));
  }
  for (let k = 0; k < ENDS; k++) picked.push(least(o => -Math.min(...picked.map(i => Math.hypot(P[o] - P[i * 3], P[o + 1] - P[i * 3 + 1], P[o + 2] - P[i * 3 + 2])))));
  const dots = picked.map((i, k) => ({ ...vertexDot(p, i), end: k >= AROUND })); dotsOf.set(p, dots); return dots;
}

export interface Seen { x: number; y: number; facing: number; off: boolean; end?: boolean; shared?: boolean } // a place on the screen; facing: 1 to the camera, -1 away from it
export interface MapChip { w: number; h: number; dots: readonly Seen[]; at: number; side: -1 | 1 } // at: the place it names now, -1 = none yet
export interface Placed { x: number; y: number }                                     // middle of the name
export interface PlaceOptions {
  first?: -1 | 1;    // this column is filled before the other one; otherwise a name goes to the side its place is on
  through?: boolean; // the rest is faded: a place on the far side can be pointed at as well
  gap?: number;      // from the figure to a column
  most?: number;     // names in all
  figure?: readonly [x0: number, x1: number]; // the names stand outside of this, but not farther than REACH from the places
}
const hits = (r: Rect, q: Rect) => r[2] > q[0] && r[0] < q[2] && r[3] > q[1] && r[1] < q[3];
const REACH = 300, LINE = 4, EDGE = 6; // px between two names, and to the edge of the picture

/** Puts the names in a column left and right of the figure, each level with a place of its own that faces the reader. Null: no room, or
    not in view; the first ones in the list are the last to go. A name keeps its place and side while it can (`at` and `side` are updated),
    so that names do not jump while the figure turns. */
export function placeNames(chips: MapChip[], W: number, H: number, covers: readonly Rect[], { first, through = false, gap = 26, most = Infinity, figure }: PlaceOptions = {}): (Placed | null)[] {
  const out: (Placed | null)[] = chips.map(() => null), shown = chips.flatMap(c => c.dots).filter(d => !d.off); if (!shown.length) return out;
  const middles = shown.filter(d => !d.end), all = middles.length ? middles : shown, widest = Math.max(...chips.map(c => c.w)), wide = { [-1]: widest, 1: widest } as Record<-1 | 1, number>, row = Math.max(...chips.map(c => c.h));
  let x0 = Math.min(...all.map(d => d.x)), x1 = Math.max(...all.map(d => d.x)); if (figure) { x0 = Math.min(x0, Math.max(figure[0], x0 - REACH)); x1 = Math.max(x1, Math.min(figure[1], x1 + REACH)); }
  const mid = (x0 + x1) / 2, half = Math.max(20, (x1 - x0) / 2);
  const nearer = { [-1]: 0, 1: 0 } as Record<-1 | 1, number>; // a column that would stand under the facts or the key moves towards the figure
  const edge = (side: -1 | 1) => side < 0 ? Math.max(x0 - gap + nearer[side], wide[side] + 8) : Math.min(x1 + gap - nearer[side], W - wide[side] - 8);
  const box = (side: -1 | 1, w: number, h: number, y: number): Rect => side < 0 ? [edge(side) - w, y - h / 2, edge(side), y + h / 2] : [edge(side), y - h / 2, edge(side) + w, y + h / 2];
  const cover = (r: Rect) => covers.find(q => hits(r, q));
  const rows = (side: -1 | 1) => { let n = 0; for (let y = EDGE + row / 2; y + row / 2 <= H - EDGE;) { const q = cover(box(side, widest, row, y)); if (q) y = q[3] + row / 2 + 1; else { n++; y += row + LINE; } } return n; };
  for (const side of [-1, 1] as const) { while (!rows(side) && nearer[side] < gap + 36) nearer[side] += 12; if (!rows(side)) nearer[side] = 0; }
  const room = { [-1]: rows(-1), 1: rows(1) } as Record<-1 | 1, number>, picked: MapChip[] = [];
  const seen = (d?: Seen) => !!d && !d.off && (through || d.facing > 0), take = (c: MapChip) => { room[c.side]--; picked.push(c); };

  const keep = chips.filter(c => { const ok = seen(c.dots[c.at]) && room[c.side] > 0 && picked.length < most; if (ok) take(c); return ok; });
  for (const c of chips) {
    if (keep.includes(c)) continue;
    let best = -Infinity; c.at = -1; if (picked.length >= most) continue;
    c.dots.forEach((d, i) => {
      if (!seen(d)) return;
      for (const side of [-1, 1] as const) {
        if (!room[side]) continue;
        const near = picked.filter(p => p.side === side), score = 0.5 * d.facing + 0.5 * side * (d.x - mid) / half - 0.25 * near.length - 0.4 * near.filter(p => Math.abs(p.dots[p.at].y - d.y) < c.h + 6).length - (d.end ? 0.5 : 0) - (d.shared ? 0.8 : 0) - (side * (d.x - edge(side)) > -6 ? 0.6 : 0) // not under the names themselves
          + (side === first ? 100 : !first && side === (d.x < mid ? -1 : 1) ? 10 : 0); // the other side only when this one is full
        if (score > best) { best = score; c.at = i; c.side = side; }
      }
    });
    if (c.at >= 0) take(c);
  }

  for (const side of [-1, 1] as const) {
    const col = picked.filter(c => c.side === side).sort((a, b) => a.dots[a.at].y - b.dots[b.at].y), n = col.length; if (!n) continue; wide[side] = Math.max(...col.map(c => c.w)); // short ones stand farther out
    const y = (c: MapChip) => c.dots[c.at].y, need = col.reduce((s, c) => s + c.h + LINE, 0) - LINE - col[0].h, up = Math.max(0, need - (y(col[n - 1]) - y(col[0]))) / 2; // names that are pushed apart: half of it upwards
    const lay = () => {
      const ys: number[] = [];
      col.forEach((c, i) => { // from the top down, below what is in the way
        let at = Math.max(y(c) - up, c.h / 2 + EDGE, i ? ys[i - 1] + (col[i - 1].h + c.h) / 2 + LINE : 0);
        for (let q, k = 0; (q = cover(box(side, c.w, c.h, at))) && k < 40; k++) at = q[3] + c.h / 2 + 1;
        ys.push(at);
      });
      for (let i = n - 1; i >= 0; i--) { // and back up when they run out below
        const c = col[i]; let at = Math.min(ys[i], i === n - 1 ? H - c.h / 2 - EDGE : ys[i + 1] - (c.h + col[i + 1].h) / 2 - LINE);
        for (let q, k = 0; at < ys[i] && (q = cover(box(side, c.w, c.h, at))) && k < 40; k++) at = q[1] - c.h / 2 - 1;
        ys[i] = at;
      }
      return ys;
    };
    let ys = lay();
    const from = edge(side), turn = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const cross = (i: number) => { const a = col[i].dots[col[i].at], b = col[i + 1].dots[col[i + 1].at]; return turn(from, ys[i], a.x, a.y, from, ys[i + 1]) * turn(from, ys[i], a.x, a.y, b.x, b.y) < 0 && turn(from, ys[i + 1], b.x, b.y, from, ys[i]) * turn(from, ys[i + 1], b.x, b.y, a.x, a.y) < 0; };
    for (let k = 0; k < 40; k++) { const i = col.findIndex((_, j) => j < n - 1 && cross(j)); if (i < 0) break; [col[i], col[i + 1]] = [col[i + 1], col[i]]; ys = lay(); } // no two lines cross
    col.forEach((c, i) => { const r = box(side, c.w, c.h, ys[i]); if (r[1] >= 2 && r[3] <= H - 2 && !cover(r)) out[chips.indexOf(c)] = { x: (r[0] + r[2]) / 2, y: ys[i] }; });
  }
  return out;
}
