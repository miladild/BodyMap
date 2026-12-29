// The layers card behind the round layers button (DESIGN.md section 4, "Layers and depth"; screens/8-view.png). Phone view only: styled in
// src/styles/phone-layers.css under .ph. The shell owns the card box, grabber and dock; this returns the body.
// "Also show" holds two real checkboxes, Depth a real range input (only in Muscles), then Male or Female, About and the More links.
import { h, btn } from '../../dom';
import type { Kid } from '../../dom';
import type { LayersView, Link } from '../types';

const DEPTH = ['Surface muscles', 'Second layer', 'Third layer', 'Deepest layer', 'Bones'] as const;
const SEX = [['m', 'Male'], ['f', 'Female']] as const;

/** An inline svg, built from constant markup only. */
function icon(markup: string): SVGSVGElement {
  const t = h('template'); t.innerHTML = markup; return t.content.firstElementChild as unknown as SVGSVGElement;
}
const chevron = () => icon('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5" stroke="#8A9099" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>');

/** A pill with a round checkbox: the checkbox is the real control, the label is its name. */
function addCheck(a: LayersView['adds'][number]): HTMLElement {
  const box = h('input', 'ph-round'); box.type = 'checkbox'; box.checked = a.checked;
  box.addEventListener('change', () => a.set(box.checked));
  return h('label', 'ph-check', box, h('span', '', a.label));
}

/** One slider, five stops (the app's peel levels 0 to 4). The readout and the black fill follow the thumb while it is dragged. */
function depthBlock(d: NonNullable<LayersView['depth']>): HTMLElement {
  const now = h('span', 'ph-depth-now'), fill = h('span', 'ph-depth-fill');
  const range = h('input', 'ph-depth-range'); range.type = 'range'; range.min = '0'; range.max = '4'; range.step = '1';
  range.setAttribute('aria-label', 'Depth');
  // the thumb's centre runs from 14 px to (width - 14) px: the marks and the fill use the same sum
  const at = (k: number, px: number) => `calc(${14 + px}px + (100% - 28px) * ${k / 4})`;
  const paint = (v: number) => { now.textContent = DEPTH[v]; range.setAttribute('aria-valuetext', DEPTH[v]); fill.style.width = at(v, 0); };
  range.value = String(d.value); paint(d.value);
  range.addEventListener('input', () => { const v = Number(range.value); paint(v); d.set(v); });
  const marks = [1, 2, 3, 4].map(k => { const m = h('span', 'ph-depth-mark'); m.style.left = at(k, -2); return m; });
  const box = h('div', 'ph-depth-box', h('span', 'ph-depth-rail'), fill, ...marks, range);
  return h('section', 'ph-depth', h('div', 'ph-depth-head', h('h2', 'ph-layers-h', 'Depth'), now), box,
    h('div', 'ph-depth-ends', h('span', '', 'Surface'), h('span', '', 'Bones')));
}

/** Male or Female: two buttons, the one in use is pressed. */
function sexGroup(view: LayersView): HTMLElement {
  let cur = view.sex;
  const bs = SEX.map(([s, t]) => btn('ph-seg-b', () => { cur = s; view.setSex(s); paint(); }, t));
  const paint = () => bs.forEach((b, i) => { const on = SEX[i][0] === cur; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on); });
  paint();
  const g = h('div', 'ph-sex', ...bs); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Form');
  return g;
}

/** A row that goes somewhere: a name on the left, a chevron at the end. */
const goRow = (l: Link) => btn('ph-row ph-layers-row', () => l.go(), h('span', '', l.label), chevron());

export function layersCard(view: LayersView): HTMLElement[] {
  const parts: Kid[] = [
    h('div', 'ph-layers-head', h('h2', 'ph-layers-h', 'Also show'), h('div', 'ph-layers-adds', ...view.adds.map(addCheck))),
  ];
  if (view.depth) parts.push(depthBlock(view.depth));
  parts.push(h('div', 'ph-layers-form', sexGroup(view), btn('ph-layers-about', () => view.about(), h('span', '', 'About'), chevron())));
  // the More links scroll below the card's content (ph-m-more: the shell does not count them in the card's height, as 8-view.png has the card at its height without them)
  if (view.more.length) parts.push(h('div', 'ph-layers-more ph-m-more', h('h2', 'ph-layers-h', 'More'), ...view.more.map(goRow)));
  return [h('div', 'ph-layers-card', ...parts)];
}
