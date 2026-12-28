// The muscle card of the phone view (DESIGN.md section 4, Muscle; screens/5-muscle.png, screens-source/muscle.html): name, what it does,
// "Connects to" (its lines and its nerve), "Nearby" as a row of chips, then the app's own extra blocks (view.more) further down the card.
// The shell owns the card box, the dock and the pills; this returns the children of the card body. Styles: styles/phone-muscle.css.
import { btn, h } from '../../dom';
import type { Link, MuscleView } from '../types';

const NS = 'http://www.w3.org/2000/svg';
const LINE_ICON = 'M6.5 19.5c0-6.5 11-8.5 11-15';                                  // a fascial line: one thick stroke
const NERVE_ICON = 'M12 2.5V9m0 0c0 5.5-6 5.5-6 12.5M12 9c0 5.5 6 5.5 6 12.5M12 13v8.5'; // a nerve: a trunk that forks
const CHEVRON = 'M9.5 5.5 16 12l-6.5 6.5';
const STOP = /^Stop \d+ of \d+/;                                                    // the lines carry their station as the note ("Stop 4 of 11"); a nerve carries what it does

/** A plain inline icon: the glyph is decoration, the row's words carry the meaning. */
function icon(size: number, colour: string, d: string, width: number, cls = 'ph-m-ico'): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', cls);
  p.setAttribute('d', d); p.setAttribute('stroke', colour); p.setAttribute('stroke-width', String(width)); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  s.append(p); return s;
}

/** One "Connects to" row: a line or a nerve. Its whole row is the link; the words are read as they are. */
function row(l: Link, first: boolean) {
  const nerve = !STOP.test(l.note || '');
  const text = h('span', 'ph-m-rtext', h('span', 'ph-m-rname', l.label), l.latin && h('span', 'ph-m-rsub', l.latin), l.note && h('span', 'ph-m-rsub', l.note));
  return btn('ph-m-row' + (first ? '' : ' ph-m-rowb'), () => l.go(),
    nerve ? icon(24, '#000000', NERVE_ICON, 1.75) : icon(24, '#000000', LINE_ICON, 5), text, icon(16, '#8A9099', CHEVRON, 2.25));
}

/** The chips of "Nearby": one row that scrolls sideways, running out to the edge of the card. */
const chip = (l: Link) => btn('ph-chip', () => l.go(), l.label);

export function muscleCard(view: MuscleView): HTMLElement[] {
  const head = h('div', 'ph-m-head', h('h1', 'ph-name ph-m-title', view.name), view.star);
  const latin = view.latin && view.latin.toLowerCase() !== view.name.toLowerCase() ? h('p', 'ph-quiet ph-m-latin', view.latin) : null;
  const what = view.what ? h('p', 'ph-quiet ph-m-what', view.what) : null;
  const connects = view.connects.length ? h('section', 'ph-m-sec', h('h2', 'ph-m-h', 'Connects to'), h('div', 'ph-m-rows', ...view.connects.map((l, i) => row(l, i === 0)))) : null;
  if (connects) connects.setAttribute('aria-label', 'Connects to');
  const near = view.nearby.length ? h('section', 'ph-m-sec ph-m-near', h('h2', 'ph-m-h', 'Nearby'), h('div', 'ph-m-chips', ...view.nearby.map(chip))) : null;
  if (near) near.setAttribute('aria-label', 'Nearby');
  const more = view.more?.length ? h('div', 'ph-m-more', ...view.more) : null; // the app's own blocks: how to train it, layers, sources; read by scrolling the card
  return [head, latin, what, connects, near, more].filter((x): x is HTMLElement => !!x);
}
