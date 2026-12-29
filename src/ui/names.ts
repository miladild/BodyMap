// Area a: the names on the figure with their leader lines. main.ts says what is named (NameSet), this file draws and places it.
// The names of all muscles in view ("Names" in the key) are placed by render/muscle-labels.ts, the columns by render/line-map.ts.
import * as THREE from 'three';
import { placeNames, spread, type Dot, type MapChip, type PlaceOptions, type Seen } from '../render/line-map';
import { rowParts } from '../muscle/rows';
import type { LineId, Part, Viewer } from '../types';
import { isTight, mode, type Covers, type Rect } from './layout';

/** What a name stands for: a station of the line in front, a line, a muscle or bone, or a nerve. */
export type Hit = { station: number } | { line: LineId } | { part: Part } | { nerve: string };
export interface NameSpec {
  mark: string; text: string; color: string; // mark: number, letter or short name, readable without the text; '' = the text is always written. color: of the mark and the line, a token of src/styles/tokens.css or a colour of content.json
  full?: readonly string[];                   // for the corner of a phone: the whole name, then a shorter one for when that is too long
  note?: string;                              // a few words under the name; not on a phone
  dots: readonly Dot[];                       // where it may point; more than one: the one that is seen best
  faint?: boolean;                            // a station the movement only passes through: named while it is gone to
  own?: boolean;                              // the selected part itself: left out while a line leads to it from the title of its facts
  hit: Hit;
}
export interface NameSet {
  key: string;                                // the same key: the same names, nothing is drawn anew
  place: 'column' | 'map' | 'beside';         // left and right of the figure (map: only what can be seen from here), or of the parts in front; the first names are the last to go
  names: NameSpec[];
}
export interface NamesHooks {
  V: Viewer; canvas: HTMLCanvasElement;
  parts(): readonly Part[];
  set(): NameSet;                             // what is named now
  step(): number;                             // the station that is gone to, -1 = none
  morph(): number;                            // 0 male .. 1 female
  covers(): Covers;                           // src/ui/layout.ts
  over(hit: Hit | null): void;                // a name is pointed at, or no longer
  look(W: number, H: number): boolean;        // render/sight.ts: takes a picture of what lies open from here
  open(d: Dot, x: number, y: number): boolean; // and tells whether a place does
  pressed(hit: Hit): void;                    // the pointer went down on a name. A drag from there turns the figure: the canvas gets the event of a mouse, fingers and pens are read by src/nav
}
export interface Names {
  refresh(): void;                            // what is named may have changed
  update(): void;                             // after every drawn frame: moves the names along
  stale(resized?: boolean): void;             // place them again although the camera has not moved; resized: measure them too
}
interface Label { spec: NameSpec; el: HTMLElement; ln: SVGElement; ways: SVGElement[]; dot: SVGElement | null; w: number; h: number; at: number; side: -1 | 1 } // ln: the leader line, drawn along `ways`; at, side: see MapChip

const SVG = 'http://www.w3.org/2000/svg', OFFSTAGE = 'translate(-999px,0)'; // until the first update()
const FIRST = 12; // px from the top of a name to the middle of its first line, where its leader line ends
const BESIDE: Record<ReturnType<typeof mode>, PlaceOptions> = { // on both sides, so that few leader lines cross the parts; the names keep clear of the line from the title
  wide: { gap: 44, most: 12 }, mid: { gap: 30, most: 9 }, phone: { gap: 14, most: 6 },
};
const COLUMN: Record<ReturnType<typeof mode>, PlaceOptions> = { wide: { first: 1, gap: 34 }, mid: {}, phone: { gap: 14 } }; // the stations of a line
const MAP: Record<ReturnType<typeof mode>, PlaceOptions> = { wide: { gap: 24 }, mid: { gap: 34 }, phone: { gap: 20 } }; // the lines, on the side of the figure they are seen on
const STAY = 24; // px that another station must be nearer before the name changes
const CORNER = 0.22; // of the height of the picture: more a name may not take in its corner. Three lines on a phone
const TALL = 400; // px: on a phone, where the figure has the whole screen, a higher picture has no larger corner
const LOOK = 320; // ms between two looks while the view moves
const room = () => isTight() ? 'phone' : mode();
const AWAY: Seen = { x: 0, y: 0, facing: -1, off: true };
const inside = (x: number, y: number, r: Rect) => x > r[0] && x < r[2] && y > r[1] && y < r[3];
/** A straight line runs through the rectangle, or ends in it. */
function crosses(x1: number, y1: number, x2: number, y2: number, r: Rect) {
  let from = 0, to = 1; for (const [at, by, low, high] of [[x1, x2 - x1, r[0], r[2]], [y1, y2 - y1, r[1], r[3]]]) {
    if (!by) { if (at < low || at > high) return false; continue; }
    const a = (low - at) / by, b = (high - at) / by; from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
  }
  return from <= to;
}
function svg(tag: string, cls: string, ...kids: SVGElement[]) { const e = document.createElementNS(SVG, tag); e.setAttribute('class', cls); kids.forEach(k => e.appendChild(k)); return e; }

export function createNames(hooks: NamesHooks): Names {
  const { V, canvas } = hooks, layer = document.querySelector<HTMLElement>('#labels')!;
  const leads = svg('svg', 'leads');
  let labels: Label[] = [], tissue: readonly Part[] = [], key = '', place: NameSet['place'] = 'column', dirty = true, away = false; // away: names beside a part are out of sight while the camera flies to it
  const seenFrom = new THREE.Matrix4(), _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3(); let seenMorph = -1, looking = 0, fresh = false, mid = [0, 0]; // fresh: the last look was from here

  const corner = document.createElement('div'); corner.className = 'lb stname'; let nearKey = '', nearBox: Rect | null = null, nearHit: Hit | null = null; // see nameNear()
  corner.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') canvas.dispatchEvent(new PointerEvent('pointerdown', e)); if (nearHit) hooks.pressed(nearHit); });

  function refresh() {
    titleAt = undefined; const set = hooks.set(), same = set.key === key; if (set.place === 'map') { lookSoon(); if (same) return; } // each name stays where it is until the look has found what can be seen now
    dirty = true; if (same) return; hooks.over(null); key = set.key; place = set.place; ownAt = -1;
    layer.innerHTML = ''; leads.innerHTML = ''; layer.append(leads); nameNear(null); if (place !== 'beside' || !set.names.length) { hide(false); drawTitle(null); }
    tissue = place === 'beside' ? inFront(set.names) : [];
    labels = set.names.map(spec => {
      const el = document.createElement('div'), text = `<span class="t"><span class="n">${spec.text}</span>${spec.note ? `<small>${spec.note}</small>` : ''}</span>`; el.className = 'lb' + (place === 'beside' ? ' by' : place === 'map' ? ' map' : ''); el.style.transform = OFFSTAGE; el.style.setProperty('--lc', spec.color);
      el.dataset.name = spec.text; el.innerHTML = spec.mark ? `<span class="k">${spec.mark}</span>${text}` : text;
      el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') canvas.dispatchEvent(new PointerEvent('pointerdown', e)); hooks.pressed(spec.hit); });
      layer.appendChild(el);
      const ways = [svg('path', 'hl'), svg('path', 'ld')], dot = 'part' in spec.hit || 'nerve' in spec.hit ? svg('circle', 'dt') : null, ln = svg('g', '', ...ways, ...(dot ? [dot] : [])); ln.style.setProperty('--lc', spec.color); leads.appendChild(ln); // stations have a dot of their own on the figure
      for (const on of ['pointerenter', 'pointerleave']) el.addEventListener(on, e => { const over = on === 'pointerenter'; ln.classList.toggle('lit', over); if ((e as PointerEvent).pointerType === 'mouse') hooks.over(over ? spec.hit : null); });
      return { spec, el, ln, ways, dot, w: 0, h: 0, at: -1, side: 1 };
    });
  }

  /** The parts in front: those that are named with all their heads. Around a selected part it is one side of the body, otherwise both. */
  function inFront(names: readonly NameSpec[]): Part[] {
    const one = names.some(n => n.own); return [...new Set(names.flatMap(({ hit }) => !('part' in hit) ? [] : hit.part.grp === 'b' ? [hit.part] : one ? rowParts(hit.part.rowRef, hit.part.s === 'C' ? 'B' : hit.part.s) : hit.part.rowRef.parts))];
  }
  /** Where a dot is on the screen, and how much it faces the reader. */
  function look(d: Dot, W: number, H: number) {
    const m = hooks.morph(), cam = V.camera;
    _v.copy(d.pm).lerp(d.pf, m); const facing = _n.copy(d.nm).lerp(d.nf, m).normalize().dot(_c.copy(cam.position).sub(_v).normalize()), dist = cam.position.distanceTo(_v);
    _v.project(cam); return { x: (_v.x * 0.5 + 0.5) * W, y: (-_v.y * 0.5 + 0.5) * H, z: _v.z, facing, dist };
  }
  /** The same for a name in a column: what is out of the picture or under the facts cannot be pointed at. */
  function seen(d: Dot, W: number, H: number, rects: Rect[]): Seen {
    const p = look(d, W, H); return { x: p.x, y: p.y, facing: p.facing, end: d.end, shared: d.shared, off: place === 'map' && fresh && !hooks.open(d, p.x, p.y) || p.z > 1 || p.x < 0 || p.x > W || p.y < 0 || p.y > H || rects.some(r => inside(p.x, p.y, r)) };
  }
  /** What can be seen has changed: look again, now and then while the view moves. Names keep their place until then. */
  function lookSoon() {
    fresh = false; if (looking) return;
    looking = window.setTimeout(() => { looking = 0; if (place !== 'map' || !labels.length) return; const { W, H } = hooks.covers(); fresh = hooks.look(W, H); dirty = true; if (fresh) update(true); }, labels.every(L => L.at < 0) ? 60 : V?.slow ? 3 * LOOK : LOOK);
  }
  function measure(L: Label, w: number) { if (!L.w) { const b = L.el.getBoundingClientRect(); L.w = b.width || w; L.h = b.height || 22; } }
  function lead(L: Label, on: boolean, x1 = 0, y1 = 0, x2 = 0, y2 = 0, opacity = 0.9) {
    L.ln.setAttribute('visibility', on ? 'inherit' : 'hidden'); if (!on) return;
    const d = `M${x2.toFixed(1)} ${y2.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`; L.ways.forEach(p => p.setAttribute('d', d)); L.ln.setAttribute('opacity', String(opacity));
    if (L.dot) { L.dot.setAttribute('cx', x1.toFixed(1)); L.dot.setAttribute('cy', y1.toFixed(1)); L.dot.setAttribute('r', '3'); }
  }

  function update(looked = false) {
    if (!labels.length) return; const cam = V.camera; _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (place === 'beside') {
      if (V.flying()) { if (!away) { hide(true); drawTitle(null); } return; }
      if (away) { hide(false); dirty = true; ownAt = -1; labels.forEach(L => { L.at = -1; }); } // chosen anew for the view it has arrived at
    }
    const moved = seenMorph !== hooks.morph() || !_m.equals(seenFrom); if (!dirty && !moved) return; if (place === 'map' && !looked) { if (moved) lookSoon(); else if (looking && labels.some(L => L.at >= 0)) return; } /* the look will place them anew */ seenFrom.copy(_m); seenMorph = hooks.morph(); dirty = false; // the flowing dashes redraw the figure without moving it
    const { W, H, rects, middle } = hooks.covers(); mid = middle ?? [W / 2, H / 2];
    if (place === 'column') { if ('station' in labels[0].spec.hit) stations(W, H, rects); return; }
    if (place === 'map') { inColumns(fresh ? labels : labels.filter(L => L.at >= 0), W, H, rects, MAP[room()], !fresh); return; }
    const own = labels.find(L => L.spec.own), line = own ? titleLine(own, W, H, rects) : null; drawTitle(line, own?.spec.color);
    if (own && line) { own.el.classList.add('hide'); lead(own, false); }
    const o = BESIDE[room()], lit = named(W), rest = lit && figure(W, p => p._st === 'solid' && !tissue.includes(p)), free = rest && [lit[0] - o.gap! <= rest[0], lit[1] + o.gap! >= rest[1]]; // what is not faded round the parts: the names go where the ground is empty, if one side is
    inColumns(line ? labels.filter(L => L !== own) : labels, W, H, line ? [...rects, ...along(line)] : rects, { ...o, chief: !!own && !line, through: true, lit, first: free && free[0] !== free[1] ? free[0] ? -1 : 1 : undefined });
  }
  function hide(on: boolean) { if (away !== on) { away = on; layer.classList.toggle('moving', on); } }

  /** The figure from its left to its right edge, as far as it is in the picture. */
  function figure(W: number, only?: (p: Part) => boolean): [x0: number, x1: number] | undefined {
    const m = hooks.morph(); let x0 = Infinity, x1 = -Infinity;
    for (const p of hooks.parts()) { if (only && !only(p)) continue; _v.set(p.c[0] + (p.cf[0] - p.c[0]) * m, p.c[1] + (p.cf[1] - p.c[1]) * m, p.c[2] + (p.cf[2] - p.c[2]) * m).applyMatrix4(_m); const x = (_v.x * 0.5 + 0.5) * W; if (_v.z < 1 && Math.abs(_v.y) < 1) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); } }
    return x0 < x1 ? [x0, x1] : undefined;
  }
  /** The same for the parts in front, by some points all over each: so that the names begin beside them, not on them. */
  function named(W: number): [x0: number, x1: number] | undefined {
    const m = hooks.morph(); let x0 = Infinity, x1 = -Infinity;
    const at = () => { _v.applyMatrix4(_m); if (_v.z < 1 && Math.abs(_v.y) < 1) { const x = (_v.x * 0.5 + 0.5) * W; x0 = Math.min(x0, x); x1 = Math.max(x1, x); } };
    for (const { spec } of labels) for (const d of spec.dots) { _v.copy(d.pm).lerp(d.pf, m); at(); }
    for (const p of tissue) for (const i of spread(p)) { const o = i * 3, { pm, pf } = p; _v.set(pm[o] + (pf[o] - pm[o]) * m, pm[o + 1] + (pf[o + 1] - pm[o + 1]) * m, pm[o + 2] + (pf[o + 2] - pm[o + 2]) * m); at(); }
    return x0 < x1 ? [Math.max(0, x0), Math.min(W, x1)] : undefined;
  }
  /** The stations of a line. The one that is gone to comes first; of a movement only those that work are named, and that one. */
  function stations(W: number, H: number, rects: Rect[]) {
    const step = hooks.step(), on = (L: Label) => 'station' in L.spec.hit && L.spec.hit.station === step;
    labels.forEach(L => { if (L.el.classList.contains('on') !== on(L)) { L.el.classList.toggle('on', on(L)); L.w = 0; } }); // it may show more text now: measured again
    const all = labels.filter(L => !L.spec.faint || on(L)), near = room() === 'phone' ? nearest(all, W, H, rects, on) : null;
    labels.forEach(L => { if (L.el.classList.contains('near') !== (L === near)) L.el.classList.toggle('near', L === near); });
    const first = (L: Label) => +on(L) * 2 + +(L === near), some = all.sort((a, b) => first(b) - first(a));
    labels.forEach(L => { if (!some.includes(L)) { L.at = -1; L.el.classList.add('hide'); lead(L, false); } });
    const box = nameNear(near); inColumns(some, W, H, box ? [...rects, box] : rects, { ...COLUMN[room()], chief: !!some[0] && first(some[0]) > 0, through: true, figure: figure(W) });
  }
  /** Where only the numbers fit, one name is written as well: that of the station that was gone to while it is in view, otherwise of the one nearest to the middle of the picture. */
  function nearest(all: Label[], W: number, H: number, rects: Rect[], on: (L: Label) => boolean): Label | null {
    let best: Label | null = null, least = Infinity; const now = all.find(L => L.el.classList.contains('near'));
    for (const L of all) {
      const d = seen(L.spec.dots[0], W, H, rects); if (d.off) continue; if (on(L)) return L;
      const far = Math.hypot(d.x - mid[0], d.y - mid[1]) + (d.facing < 0 ? W : 0) - (L === now ? STAY : 0); if (far < least) { least = far; best = L; } // those on the far side come last
    }
    return best;
  }
  /** Its name in a corner of the picture: beside the number it would push the others onto the figure. Returns what it covers. */
  function nameNear(L: Label | null): Rect | null {
    const key = L ? L.spec.mark + L.spec.text : ''; if (key === nearKey) return nearBox; nearKey = key; nearBox = null; if (!L) { corner.remove(); return null; } layer.append(corner);
    corner.style.setProperty('--lc', L.spec.color); nearHit = L.spec.hit; const c = canvas.getBoundingClientRect(); let b!: DOMRect;
    for (const n of L.spec.full ?? [L.spec.text]) { corner.innerHTML = `<span class="k">${L.spec.mark}</span><span class="n">${n}</span>`; b = corner.getBoundingClientRect(); if (b.height <= CORNER * (hooks.covers().middle ? Math.min(c.height, TALL) : c.height)) break; }
    return nearBox = [b.left - c.left - 4, b.top - c.top - 4, b.right - c.left + 4, b.bottom - c.top + 4];
  }

  function inColumns(some: Label[], W: number, H: number, rects: Rect[], o?: PlaceOptions, hold = false) { // hold: every name stays at its place or goes
    const { over } = hooks.covers();
    const chips = some.map((L): MapChip => { measure(L, 40); return { w: L.w, h: L.h, at: L.at, side: L.side, dots: L.spec.dots.map((d, k): Seen => hold && k !== L.at ? AWAY : seen(d, W, H, rects)) }; });
    placeNames(chips, W, H, rects, o).forEach((at, i) => {
      const L = some[i], c = chips[i], dot = c.dots[c.at]; L.at = c.at; L.side = c.side;
      if (!at) { L.el.classList.add('hide'); lead(L, false); return; }
      const top = at.y - c.h / 2, x2 = at.x - c.side * (c.w / 2 + 2), y2 = top + Math.min(FIRST, c.h / 2), under = !!over && (at.x + c.w / 2 > over[0] && at.x - c.w / 2 < over[2] && top + c.h > over[1] && top < over[3] || crosses(dot.x, dot.y, x2, y2, over)); L.el.classList.toggle('hide', under); // its place is kept for when the words over it fold again
      L.el.classList.toggle('left', c.side < 0); L.el.style.transform = `translate(${(at.x - c.w / 2).toFixed(1)}px,${top.toFixed(1)}px)`;
      lead(L, !under, dot.x, dot.y, x2, y2, 'station' in L.spec.hit && dot.facing < -0.05 ? 0.5 : 0.9); // fainter to a station on the far side
    });
  }

  /* ---- the line that leaves the title of the facts (#card-h) for the selected part ---- */
  type Line = [x: number, y: number][]; // a rule at the title, its bend, the part
  const stage = document.querySelector<HTMLElement>('#stage')!, card = document.querySelector<HTMLElement>('#card')!, title = document.querySelector<HTMLElement>('#card-h')!, keyBox = document.querySelector<HTMLElement>('#lpop')!;
  const halo = svg('path', 'hl'), rule = svg('path', 'ld'), end = svg('circle', 'dt'), tlead = svg('svg', 'tlead', halo, rule, end); tlead.setAttribute('aria-hidden', 'true'); tlead.setAttribute('visibility', 'hidden'); canvas.parentElement!.appendChild(tlead);
  let titleAt: { x: number; end: number; top: number; low: number; right: number; foot: number } | null | undefined, ownAt = -1, drawn = false; // titleAt: the title, the right edge of the facts and the lower edge of the stage, in pixels of the canvas; undefined = not measured, null = the facts are closed. ownAt: the dot the line goes to
  function drawTitle(line: Line | null, color = '') {
    if (!line && !drawn) return; drawn = !!line; tlead.setAttribute('visibility', line ? 'visible' : 'hidden'); if (!line) return;
    const d = 'M' + line.map(p => p.map(v => v.toFixed(1)).join(' ')).join('L'), [x, y] = line[line.length - 1]; tlead.style.setProperty('--lc', color);
    halo.setAttribute('d', d); rule.setAttribute('d', d); end.setAttribute('cx', x.toFixed(1)); end.setAttribute('cy', y.toFixed(1)); end.setAttribute('r', '5');
  }
  function measureTitle() {
    if (!card.classList.contains('on')) return null; const c = canvas.getBoundingClientRect(), t = title.getBoundingClientRect(); if (!t.width) return null;
    return { x: t.left - c.left, end: t.right - c.left, top: t.top - c.top, low: t.bottom - c.top, right: card.getBoundingClientRect().right - c.left, foot: stage.getBoundingClientRect().bottom - c.top };
  }
  /** Null where no line can go: the title is out of sight, also behind the open key, or the part is. On a phone the views stand between the two. */
  function titleLine(own: Label, W: number, H: number, rects: Rect[]): Line | null {
    const m = mode(); if (m === 'phone' || m === 'mid' && keyBox.classList.contains('on')) return null; if (titleAt === undefined) titleAt = measureTitle(); if (!titleAt) return null;
    const { x, end, top, low, right, foot } = titleAt, across = x >= W; let from = x, bend: number, y = low - 1; // across: the facts stand at the right of the figure
    if (m === 'wide' || across) { bend = across ? x - 14 : right + 14; if (across) from = end; if (top < 0 || y > foot) return null; }
    else { // the title stands right under the figure: the rule is the lower edge of the stage, past the views that stand there
      if (top < foot - 2 || top > foot + 60) return null;
      y = foot - 1; bend = rects.filter(r => r[3] > H - 4 && r[0] < x + 200).reduce((far, r) => Math.max(far, r[2] + 8), x + 200); if (bend > W * 0.7) return null;
    }
    const dots = own.spec.dots.map(d => seen(d, W, H, rects)), ok = (d?: Seen) => !!d && !d.off && (m !== 'wide' || d.x > bend);
    if (!ok(dots[ownAt]) || dots[ownAt].facing < 0) { let i = dots.findIndex(d => ok(d) && d.facing > 0.3); if (i < 0) i = dots.findIndex(ok); ownAt = i; }
    return ownAt < 0 ? null : [[from, y], [bend, y], [dots[ownAt].x, dots[ownAt].y]];
  }
  /** What the free part of the line covers: no name goes there. */
  function along([, a, b]: Line): Rect[] {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 16)); return Array.from({ length: n + 1 }, (_, i): Rect => { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n; return [x - 6, y - 6, x + 6, y + 6]; });
  }
  window.addEventListener('scroll', () => { if (place === 'beside' && labels.length && mode() === 'mid') { titleAt = undefined; dirty = true; update(); } }, { passive: true }); // the facts scroll under the figure; nothing of it is drawn anew

  return { refresh, update: () => update(), stale(resized) { dirty = true; titleAt = undefined; if (resized) { nearKey = '-'; labels.forEach(L => { L.w = 0; }); } } };
}
