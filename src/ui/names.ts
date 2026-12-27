// Area a: the names on the figure with their leader lines. main.ts says what is named (NameSet), this file draws and places it.
// The names of all muscles in view ("Names" in the key) are placed by render/muscle-labels.ts, the columns by render/line-map.ts.
import * as THREE from 'three';
import { placeNames, type Dot, type MapChip } from '../render/line-map';
import type { LineId, Part, Viewer } from '../types';
import type { Covers, Rect } from './layout';

/** What a name stands for: a station of the line in front, a line, or a muscle. */
export type Hit = { station: number } | { line: LineId } | { part: Part };
export interface NameSpec {
  mark: string; text: string; color: string; // mark: number, letter or short name, readable without the text
  dots: readonly Dot[];                       // where it may point; more than one: the one that is seen best (column only)
  faint?: boolean;                            // a station the movement only passes through
  hit: Hit;
}
export interface NameSet {
  key: string;                                // the same key: the same names, nothing is drawn anew
  place: 'near' | 'column';                   // beside its dot, or in a column left and right of the figure
  names: NameSpec[];
}
export interface NamesHooks {
  V: Viewer; canvas: HTMLCanvasElement;
  set(): NameSet;                             // what is named now
  step(): number;                             // the station that is gone to, -1 = none
  morph(): number;                            // 0 male .. 1 female
  covers(): Covers;                           // src/ui/layout.ts
  pressed(hit: Hit): void;                    // the pointer went down on a name; the canvas gets the event too, so that a drag turns the figure
}
export interface Names {
  refresh(): void;                            // what is named may have changed
  update(): void;                             // after every drawn frame: moves the names along
  stale(resized?: boolean): void;             // place them again although the camera has not moved; resized: measure them too
}
interface Label { spec: NameSpec; el: HTMLElement; ln: SVGLineElement; w: number; h: number; at: number; side: -1 | 1 } // at, side: see MapChip

const SVG = 'http://www.w3.org/2000/svg', OFFSTAGE = 'translate(-999px,0)'; // until the first update()

export function createNames(hooks: NamesHooks): Names {
  const { V, canvas } = hooks, layer = document.querySelector<HTMLElement>('#labels')!;
  layer.addEventListener('wheel', e => { e.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });
  const leads = document.createElementNS(SVG, 'svg'); leads.setAttribute('class', 'leads');
  let labels: Label[] = [], key = '', place: NameSet['place'] = 'near', dirty = true;
  const seenFrom = new THREE.Matrix4(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3(); let seenMorph = -1;

  function refresh() {
    dirty = true; const set = hooks.set(); if (set.key === key) return; key = set.key; place = set.place;
    layer.innerHTML = ''; leads.innerHTML = ''; layer.appendChild(leads);
    labels = set.names.map(spec => {
      const el = document.createElement('div'); el.className = 'lb' + (place === 'column' ? ' map' : '') + (spec.faint ? ' dim' : ''); el.style.transform = OFFSTAGE; el.style.setProperty('--lc', spec.color);
      el.innerHTML = `<span class="k">${spec.mark}</span><span class="t">${spec.text}</span>`;
      el.addEventListener('pointerdown', e => { canvas.dispatchEvent(new PointerEvent('pointerdown', e)); hooks.pressed(spec.hit); });
      layer.appendChild(el);
      const ln = document.createElementNS(SVG, 'line'); ln.setAttribute('stroke', spec.color); ln.setAttribute('stroke-width', '1.2'); leads.appendChild(ln);
      return { spec, el, ln, w: 0, h: 0, at: -1, side: 1 };
    });
  }

  /** Where a dot is on the screen, and how much it faces the reader. */
  function look(d: Dot, W: number, H: number) {
    const m = hooks.morph(), cam = V.camera;
    _v.copy(d.pm).lerp(d.pf, m); const facing = _n.copy(d.nm).lerp(d.nf, m).normalize().dot(_c.copy(cam.position).sub(_v).normalize()), dist = cam.position.distanceTo(_v);
    _v.project(cam); return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, z: _v.z, facing, dist };
  }
  function measure(L: Label, w: number) { if (!L.w) { const b = L.el.getBoundingClientRect(); L.w = b.width || w; L.h = b.height || 22; } }
  function lead(L: Label, on: boolean, x1 = 0, y1 = 0, x2 = 0, y2 = 0, opacity = 0.7) {
    L.ln.setAttribute('visibility', on ? 'inherit' : 'hidden'); if (!on) return;
    for (const [k, v] of Object.entries({ x1, y1, x2, y2 })) L.ln.setAttribute(k, v.toFixed(1)); L.ln.setAttribute('stroke-opacity', String(opacity));
  }

  function update() {
    if (!labels.length) return; const cam = V.camera; _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (!dirty && seenMorph === hooks.morph() && _m.equals(seenFrom)) return; seenFrom.copy(_m); seenMorph = hooks.morph(); dirty = false; // the flowing dashes redraw the figure without moving it
    const { W, H, rects } = hooks.covers(); if (place === 'column') inColumns(W, H, rects); else nearDots(W, H, rects);
  }

  function nearDots(W: number, H: number, rects: Rect[]) {
    const items = labels.map(L => { measure(L, 90); const p = look(L.spec.dots[0], W, H); return { L, ...p, off: p.z > 1 || p.x < -40 || p.x > W + 40 || p.y < -20 || p.y > H + 20 }; });
    const step = hooks.step(), marked = labels.some(L => L.spec.faint), at = (L: Label) => 'station' in L.spec.hit ? L.spec.hit.station : -2;
    const rank = (L: Label) => at(L) === step ? 2 : marked && !L.spec.faint ? 1 : 0; // the station walked to and the worked ones are placed first, then what faces the reader
    items.sort((a, b) => rank(b.L) - rank(a.L) || +(b.facing > 0) - +(a.facing > 0) || a.dist - b.dist);
    const placed = [...rects], middle = V.controls.target.clone().project(V.camera), midX = (middle.x * 0.5 + 0.5) * W;
    items.forEach(it => {
      const { L } = it, { el, w, h } = L; lead(L, false);
      if (it.off) { el.classList.add('hide'); return; }
      const sd = it.x < midX ? -1 : 1, cands: [dx: number, dy: number][] = [];
      if (sd > 0) cands.push([w / 2 - 11, 0]);
      for (const gap of [10, 28, 56, 90]) for (const dy of [0, -1.15, 1.15, -2.3, 2.3]) for (const side of [sd, -sd]) cands.push([side * (w / 2 + gap), dy * h]);
      let ok: [x: number, y: number, rect: Rect] | null = null;
      for (const [dx, dy] of cands) {
        const bx = it.x + dx, by = it.y + dy, r: Rect = [bx - w / 2, by - h / 2, bx + w / 2, by + h / 2];
        if (r[1] < 4 || r[3] > H - 4) continue;
        if (!placed.some(q => !(r[2] < q[0] || r[0] > q[2] || r[3] < q[1] || r[1] > q[3]))) { ok = [bx, by, r]; break; }
      }
      if (!ok) { el.classList.add('hide'); return; }
      placed.push(ok[2]);
      el.classList.remove('hide'); el.classList.toggle('back', it.facing < -0.05);
      const on = at(L) === step; if (el.classList.contains('on') !== on) { el.classList.toggle('on', on); if (marked) { L.w = 0; if (on) { dirty = true; V.request(); } } } // a faint one gets its text while it is on: measure again
      el.style.transform = `translate(${(ok[0] - w / 2).toFixed(1)}px,${(ok[1] - h / 2).toFixed(1)}px)`;
      const r = ok[2], bx = Math.max(r[0], Math.min(it.x, r[2])), by = Math.max(r[1], Math.min(it.y, r[3]));
      const inside = it.x > r[0] && it.x < r[0] + 22 && it.y > r[1] && it.y < r[3];
      if (!inside && Math.hypot(bx - it.x, by - it.y) > 5) lead(L, true, it.x, it.y, bx, by, it.facing < -0.05 ? 0.3 : 0.7);
    });
  }

  function inColumns(W: number, H: number, rects: Rect[]) {
    const chips = labels.map((L): MapChip => { measure(L, 40); return { w: L.w, h: L.h, at: L.at, side: L.side, dots: L.spec.dots.map(d => { const p = look(d, W, H); return { x: p.x, y: p.y, facing: p.facing, off: p.z > 1 || p.x < 0 || p.x > W || p.y < 0 || p.y > H }; }) }; });
    placeNames(chips, W, H, rects).forEach((at, i) => {
      const L = labels[i], c = chips[i], dot = c.dots[c.at]; L.at = c.at; L.side = c.side;
      L.el.classList.toggle('hide', !at); if (!at) { lead(L, false); return; }
      L.el.style.transform = `translate(${(at.x - c.w / 2).toFixed(1)}px,${(at.y - c.h / 2).toFixed(1)}px)`;
      lead(L, true, dot.x, dot.y, at.x - c.side * (c.w / 2 + 2), at.y);
    });
  }

  return { refresh, update, stale(resized) { dirty = true; if (resized) labels.forEach(L => { L.w = 0; }); } };
}
