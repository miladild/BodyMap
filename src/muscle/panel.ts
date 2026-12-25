// The folding sections of the muscle card: "Layers here", "Connects to" and the fascial lines. All text goes in as text nodes.
import { COVER, type Attachments, type BoneGroup } from './anatomy';
import type { Layering, Near } from './geometry';
import type { Part } from '../types';

export interface PanelHooks {
  go(p: Part, keep?: string): void;   // open the card of p; keep: selector of the control that gets the focus again
  preview(p: Part | null): void;      // light p up on the figure while its entry is hovered or focused
}
export interface Station { part: Part | null; name: string }
export interface LineRow { id: string; name: string; color: string; text: string; prev?: Station; next?: Station; select(): void }
export interface CardData { part: Part; layers: Layering; near: Near[]; attach: Attachments | null }

type Kid = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k): k is Node | string => !!k)); return e;
}
const percent = (share: number) => share < 0.1 ? 'edge' : Math.round(share * 20) * 5 + ' %'; // to 5 %: the surfaces are measured at samples
const partName = (p: Part) => p.grp === 'b' ? p.n : p.row;

// pointermove, not pointerenter: after a step the card changes under a resting pointer, and that is no wish to see the next part
function previews(b: HTMLElement, p: Part, hooks: PanelHooks) {
  for (const on of ['pointermove', 'focus']) b.addEventListener(on, () => hooks.preview(p));
  for (const off of ['pointerleave', 'blur']) b.addEventListener(off, () => hooks.preview(null));
}
/** A button that stands for a part: lights it up on the figure, moves to it when pressed. */
function partButton(p: Part, from: Part, hooks: PanelHooks, cls = 'go', label = partName(p), extra = '') {
  const side = p.s !== 'C' && p.s !== from.s && !/\b(left|right)\b/i.test(label) ? (p.s === 'L' ? 'left' : 'right') : '';
  const b = h('button', cls, p.grp === 'm' && h('span', 'lv l' + p.depth, 'L' + p.depth), h('span', 'n', label), (side || extra) && h('small', '', [side, extra].filter(Boolean).join(' · ')));
  b.type = 'button'; b.dataset.go = partName(p);
  b.addEventListener('click', () => hooks.go(p));
  previews(b, p, hooks);
  return b;
}
export const STACK = 3, TOUCHING = 8; // entries shown before "more": the nearest ones
type Sec = 'layers' | 'connects' | 'lines';
const STORE = 'bodymap.card';
let kept: Record<Sec, boolean> | null = null; // which sections are open, also after the next visit
function opened(): Record<Sec, boolean> {
  if (kept) return kept;
  kept = { layers: true, connects: true, lines: false };
  try { const was = JSON.parse(localStorage.getItem(STORE) || '{}'); for (const k of Object.keys(kept) as Sec[]) if (typeof was?.[k] === 'boolean') kept[k] = was[k]; } catch { /* no storage here */ }
  return kept;
}
/** A part of the card that folds away. note: what is inside, readable while it is closed. */
function section(key: Sec, title: string, note: string, body: (Node | false)[]) {
  const d = h('details', 'sec', h('summary', '', h('h4', '', title), note && h('small', '', note)), ...body);
  d.dataset.sec = key; d.open = opened()[key];
  d.addEventListener('toggle', () => { if (opened()[key] === d.open) return; opened()[key] = d.open; try { localStorage.setItem(STORE, JSON.stringify(kept)); } catch { /* kept for this visit only */ } });
  return d;
}
/** A list of which only `max` entries show, with a button for the rest. fromEnd: the last entries are the nearest ones. */
function list(tag: 'ul' | 'ol', cls: string, items: HTMLElement[], max = Infinity, fromEnd = false) {
  const el = h(tag, cls, ...items);
  const cut = items.length - max; if (cut < 2) return el; // one more entry takes no more room than the button
  const hidden = fromEnd ? items.slice(0, cut) : items.slice(max); hidden.forEach(li => li.hidden = true);
  const b = h('button', 'more', `${cut} more`); b.type = 'button';
  const li = h('li', '', b);
  b.addEventListener('click', () => { hidden.forEach(x => x.hidden = false); li.hidden = true; hidden[fromEnd ? hidden.length - 1 : 0].querySelector('button')?.focus(); });
  if (fromEnd) el.prepend(li); else el.append(li);
  return el;
}
/** Several bones of one kind as numbered buttons: Ribs 5 6 7. */
function boneRun(g: BoneGroup, from: Part, hooks: PanelHooks) {
  const run = h('div', 'run', h('span', 'n', g.label), ...g.bones.map(b => { const x = partButton(b.part, from, hooks, 'go', b.short); x.setAttribute('aria-label', b.part.n); x.title = b.part.n; return x; }));
  run.setAttribute('role', 'group'); run.setAttribute('aria-label', g.label); return run;
}
const entries = (buttons: HTMLElement[]) => buttons.map(b => h('li', '', b));

export function layerStack(d: CardData, hooks: PanelHooks): Node[] {
  const { part, layers: { over, under, next, floor } } = d, cover = COVER[part.row];
  const step = (dir: -1 | 1, to: Part | undefined) => {
    const word = dir < 0 ? '‹ Shallower' : 'Deeper ›';
    const b = h('button', '', h('span', '', word), h('small', '', to ? partName(to) : dir < 0 ? cover ? 'the ' + cover.toLowerCase() : 'nothing over it' : floor ? 'the ' + floor.n.toLowerCase() : 'nothing under it'));
    b.type = 'button'; b.dataset.d = String(dir); b.setAttribute('aria-label', to ? `One layer ${dir < 0 ? 'shallower' : 'deeper'}: ${partName(to)}` : `Nothing ${dir < 0 ? 'over' : 'under'} it`);
    if (!to) { b.setAttribute('aria-disabled', 'true'); return b; } // not `disabled`: that drops the keyboard focus
    b.addEventListener('click', () => hooks.go(to, `[data-d="${dir}"]`));
    previews(b, to, hooks);
    return b;
  };
  const here = h('li', 'here', h('span', 'lv l' + part.depth, 'L' + part.depth), h('span', 'n', part.row), h('small', '', 'this muscle'));
  here.setAttribute('aria-current', 'true');
  const row = (n: Near) => partButton(n.part, part, hooks, 'go', partName(n.part), percent(n.share)), above = list('ul', 'stack', entries(over.map(row)), STACK, true), below = list('ul', 'stack', entries(under.map(row)), STACK);
  above.setAttribute('aria-label', 'Over this muscle, the outermost first'); below.setAttribute('aria-label', 'Under this muscle, the nearest first');
  const stack = h('div', 'layers', above, h('ul', 'stack', here), below);
  const nodes: (HTMLElement | false)[] = [
    h('div', 'depth', step(-1, next[0]), step(1, next[1])),
    h('p', 'end', cover ? `The ${cover.toLowerCase()} lies over it` : over.length ? 'Towards the skin' : 'No muscle lies over it'), stack,
    h('p', 'end', floor ? `Then bone: ${floor.n.toLowerCase()}` : under.length ? 'Towards the bone' : 'No muscle lies under it'),
    (over.length + under.length > 0) && h('p', 'end fine', '% = how much of this muscle each one covers or lies under, measured on this model. Organs and vessels are not in it.')];
  return [section('layers', 'Layers here', `${over.length} over · ${under.length} under`, nodes)];
}

export function connections(d: CardData, hooks: PanelHooks): Node[] {
  const { part, attach, near } = d, out: Node[] = [];
  if (attach) {
    const one = (words: string, groups: BoneGroup[]) => groups.length && out.push(h('h5', '', words), h('ul', 'chips', ...groups.map(g => h('li', '', g.label ? boneRun(g, part, hooks) : partButton(g.bones[0].part, part, hooks, 'go lit bone')))));
    const bone = part.d === 0 ? 'Bones it starts from (origin)' : 'Fixed to'; one(bone, attach.start); one(part.d === 0 ? 'Bones it ends on (insertion)' : attach.start.length ? 'and to' : 'Fixed to', attach.end);
    if (attach.note) out.push(h('p', 'end', attach.note));
  }
  if (near.length) out.push(h('h5', '', 'Touching muscles, blue on the figure'), list('ul', 'chips', entries(near.map((n, i) => partButton(n.part, part, hooks, i < TOUCHING ? 'go lit' : 'go'))), TOUCHING));
  const bones = attach ? [...attach.start, ...attach.end].reduce((s, g) => s + g.bones.length, 0) : 0;
  return out.length ? [section('connects', 'Connects to', [bones && `${bones} bone${bones > 1 ? 's' : ''}`, near.length && `${near.length} muscle${near.length > 1 ? 's' : ''}`].filter(Boolean).join(' · '), out)] : [];
}

export function lineList(part: Part, rows: LineRow[], hooks: PanelHooks): Node[] {
  return [section('lines', 'Along its fascial lines', rows.map(r => r.id).join(' · '), [h('ul', 'flines', ...rows.map(r => {
    const id = h('button', 'ln', r.id); id.type = 'button'; id.dataset.l = r.id; id.style.color = r.color; id.style.borderColor = r.color + '55'; id.setAttribute('aria-label', `Show the line: ${r.name}`); id.addEventListener('click', r.select);
    const station = (word: string, s?: Station) => s && h('div', 'st', h('span', 'w', word), s.part ? partButton(s.part, part, hooks, 'go', s.name) : h('span', '', s.name));
    return h('li', '', id, h('div', '', h('b', '', r.name), h('span', 't', r.text), station('Previous', r.prev), station('Next', r.next)));
  }))])];
}
