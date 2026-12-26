// The fascia connection map: all lines at once, with a dot at every station and one name per line beside the figure.
import * as THREE from 'three';
import { stationMaterial } from '../materials';
import type { SharedUniforms } from '../types';

type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
export interface Dot { pm: THREE.Vector3; pf: THREE.Vector3; nm: THREE.Vector3; nf: THREE.Vector3 } // place and direction, male and female

/** The stations of one line as dots. Its material is in the colour of the line. */
export function stationDots(dots: readonly Dot[], color: string, shared: SharedUniforms): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(dots.flatMap(d => d.pm.toArray()), 3));
  g.setAttribute('aPosF', new THREE.Float32BufferAttribute(dots.flatMap(d => d.pf.toArray()), 3));
  const mat = stationMaterial(shared, color), p = new THREE.Points(g, mat), size = new THREE.Vector2();
  p.frustumCulled = false; p.renderOrder = 7;
  p.onBeforeRender = r => { mat.uniforms.uHalf.value = r.getDrawingBufferSize(size).y / 2; mat.uniforms.uRatio.value = r.getPixelRatio(); };
  return p;
}

export interface Seen { x: number; y: number; facing: number; off: boolean }         // a station on the screen; facing: 1 to the camera, -1 away from it
export interface MapChip { w: number; h: number; dots: readonly Seen[]; at: number; side: -1 | 1 } // at: the station it names now, -1 = none yet
export interface Placed { x: number; y: number }                                     // middle of the name

/** Puts the names in a column left and right of the figure, each level with a station of its line that faces the reader. Null: no room, or
    the line is not in view. A name keeps its station and side while it can (`at` and `side` are updated), so that names do not jump while the figure turns. */
export function placeNames(chips: MapChip[], W: number, H: number, covers: readonly Rect[]): (Placed | null)[] {
  const all = chips.flatMap(c => c.dots).filter(d => !d.off), out: (Placed | null)[] = chips.map(() => null); if (!all.length) return out;
  const x0 = Math.min(...all.map(d => d.x)), x1 = Math.max(...all.map(d => d.x)), mid = (x0 + x1) / 2, half = Math.max(20, (x1 - x0) / 2), wide = Math.max(...chips.map(c => c.w));
  const seen = (d?: Seen) => !!d && !d.off && d.facing > 0, picked: MapChip[] = [];
  const keep = chips.filter(c => seen(c.dots[c.at])), fresh = chips.filter(c => !keep.includes(c)); picked.push(...keep);
  for (const c of fresh) {
    let best = -Infinity; c.at = -1;
    c.dots.forEach((d, i) => {
      if (!seen(d)) return;
      const side = d.x < mid ? -1 : 1, near = picked.filter(p => p.side === side), score = 0.5 * d.facing + 0.5 * Math.abs(d.x - mid) / half - 0.25 * near.length - 0.4 * near.filter(p => Math.abs(p.dots[p.at].y - d.y) < c.h + 6).length;
      if (score > best) { best = score; c.at = i; c.side = side; }
    });
    if (c.at >= 0) picked.push(c);
  }
  for (const side of [-1, 1] as const) {
    const col = picked.filter(c => c.side === side).sort((a, b) => a.dots[a.at].y - b.dots[b.at].y), gap = 4, edge = side < 0 ? Math.max(x0 - 26, wide + 8) : Math.min(x1 + 26, W - wide - 8);
    const box = (c: MapChip, y: number): Rect => side < 0 ? [edge - c.w, y - c.h / 2, edge, y + c.h / 2] : [edge, y - c.h / 2, edge + c.w, y + c.h / 2];
    const cover = (r: Rect) => covers.find(q => r[2] > q[0] && r[0] < q[2] && r[3] > q[1] && r[1] < q[3]), ys: number[] = [];
    col.forEach((c, i) => { // from the top down, below what is in the way
      let y = Math.max(c.dots[c.at].y, c.h / 2 + 6, i ? ys[i - 1] + (col[i - 1].h + c.h) / 2 + gap : 0);
      for (let q, n = 0; (q = cover(box(c, y))) && n < 8; n++) y = q[3] + c.h / 2 + 1;
      ys.push(y);
    });
    for (let i = col.length - 1; i >= 0; i--) ys[i] = Math.min(ys[i], i === col.length - 1 ? H - col[i].h / 2 - 6 : ys[i + 1] - (col[i].h + col[i + 1].h) / 2 - gap); // and back up when they run out below
    col.forEach((c, i) => { const r = box(c, ys[i]); if (r[1] >= 2 && !cover(r)) out[chips.indexOf(c)] = { x: (r[0] + r[2]) / 2, y: ys[i] }; });
  }
  return out;
}
