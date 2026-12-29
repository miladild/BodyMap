// The fascia cards of the phone view: the grid of 11 figures (replaces the body), one line (240) and its stops (522).
// Each returns what the shell puts in the card, above the dock. The shell owns the card box, the grabber and the dock.
import { h, btn } from '../../dom';
import type { GridView, LineView, StopsView, Stop } from '../types';
import { GRID } from '../content/lines';
import THUMB_SFL from '../content/thumbs/thumb_SFL.webp';
import THUMB_SBL from '../content/thumbs/thumb_SBL.webp';
import THUMB_LL from '../content/thumbs/thumb_LL.webp';
import THUMB_SPL from '../content/thumbs/thumb_SPL.webp';
import THUMB_DFL from '../content/thumbs/thumb_DFL.webp';
import THUMB_FFL from '../content/thumbs/thumb_FFL.webp';
import THUMB_BFL from '../content/thumbs/thumb_BFL.webp';
import THUMB_SFAL from '../content/thumbs/thumb_SFAL.webp';
import THUMB_DFAL from '../content/thumbs/thumb_DFAL.webp';
import THUMB_SBAL from '../content/thumbs/thumb_SBAL.webp';
import THUMB_DBAL from '../content/thumbs/thumb_DBAL.webp';

const THUMB: Record<string, string> = {
  SFL: THUMB_SFL, SBL: THUMB_SBL, LL: THUMB_LL, SPL: THUMB_SPL, DFL: THUMB_DFL, FFL: THUMB_FFL,
  BFL: THUMB_BFL, SFAL: THUMB_SFAL, DFAL: THUMB_DFAL, SBAL: THUMB_SBAL, DBAL: THUMB_DBAL,
};

const NS = 'http://www.w3.org/2000/svg';
/** A chevron as in the screens: 2 px round stroke on a 24 grid. */
function chevron(dir: 'left' | 'right', size: number, width: number): SVGSVGElement {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('fill', 'none'); s.setAttribute('aria-hidden', 'true'); s.classList.add('ph-line-chev');
  p.setAttribute('d', dir === 'left' ? 'M14.5 5.5 8 12l6.5 6.5' : 'M9.5 5.5 16 12l-6.5 6.5');
  p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', String(width));
  p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  s.append(p);
  return s;
}

/** The 4 x 3 grid: heading cell, then the eleven figures in grid order. */
export function gridCard(view: GridView): HTMLElement {
  const head = h('div', 'ph-line-head',
    h('h1', 'ph-name', 'Fascial lines'),
    h('p', 'ph-line-quiet', 'Eleven chains of linked muscle. Pick one.'));
  const figs = view.lines.map(l => {
    const img = h('img', 'ph-line-thumb');
    img.src = THUMB[l.id] ?? ''; img.alt = '';
    return btn('ph-line-fig', () => l.go(), img, h('span', 'ph-line-figname', l.label), h('span', 'ph-line-code', l.id));
  });
  return h('div', 'ph-line-grid', head, ...figs);
}

/** One line: name, from and to, "Follow its N stops", previous, "N of 11", next. Card 240. */
export function lineCard(view: LineView): HTMLElement[] {
  const follow = btn('ph-btn ph-primary ph-line-follow', () => view.follow(), `Follow its ${view.stops} stops`);
  const prev = btn('ph-line-step', () => view.prev(), chevron('left', 20, 2));
  prev.setAttribute('aria-label', 'Previous line');
  const next = btn('ph-line-step', () => view.next(), chevron('right', 20, 2.25));
  next.setAttribute('aria-label', 'Next line');
  const count = h('span', 'ph-line-count', `${view.at} of ${GRID.length}`);
  return [h('div', 'ph-line-body',
    h('h1', 'ph-name ph-line-title', view.name),
    h('p', 'ph-line-from', view.fromTo),
    h('div', 'ph-line-actions', follow, h('div', 'ph-line-steps', prev, count, next)))];
}

/** Evidence: one capsule per tested link, solid when confirmed, outlined when not; then the sentence. None when nothing was tested. */
function evidence(e: StopsView['evidence']): HTMLElement {
  const row = h('div', 'ph-line-ev');
  if (e.tested) {
    const wide = e.tested > 5, on = e.confirmed ?? 0;
    const caps = h('span', 'ph-line-caps' + (wide ? ' wide' : ''));
    caps.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < e.tested; i++) caps.append(h('span', 'ph-line-cap' + (i < on ? ' on' : '')));
    row.append(caps);
  }
  row.append(h('span', 'ph-line-evtext', e.text));
  return row;
}

/** One stop: a white dot on the blue strip (the current one a disc), plain name left, Latin right. The current one opens with its note and muscles. */
function stopItem(s: Stop): HTMLElement {
  const row = btn('ph-line-row', () => s.go(),
    h('span', 'ph-line-dot' + (s.current ? ' cur' : '')),
    h('span', 'ph-line-plain' + (s.current ? ' cur' : ''), s.plain),
    h('span', 'ph-line-latin', s.latin));
  row.setAttribute('aria-label', s.latin && s.latin !== s.plain ? `${s.plain}, ${s.latin}` : s.plain);
  if (s.current) row.setAttribute('aria-current', 'step');
  const li = h('li', 'ph-line-item' + (s.current ? ' cur' : ''), row);
  if (s.current) {
    if (s.note) li.append(h('p', 'ph-line-note', s.note));
    if (s.muscles.length) li.append(h('div', 'ph-line-chips', ...s.muscles.map(m => btn('ph-line-chip', () => m.go(), m.label))));
  }
  return li;
}

/** The stops view with the app's own sections for the line ("Training this line", the nerves), put after "Try this". A view of types.ts that carries them. */
export type StopsWithMore = StopsView & { more?: HTMLElement[] };

/** Name, what it does, evidence, then the stops in list order with the blue strip, then "When it's tight", "Try this" and view.more. Card 522, the list scrolls. */
export function stopsCard(view: StopsWithMore): HTMLElement[] {
  const head = h('div', 'ph-line-shead',
    h('h1', 'ph-name ph-line-title', view.name),
    h('p', 'ph-line-does', view.does),
    evidence(view.evidence));
  const items = view.stops.map(stopItem), current = items[view.stops.findIndex(s => s.current)];
  const track = h('div', 'ph-line-track', h('span', 'ph-line-strip'), h('ol', 'ph-line-stops', ...items));
  const tail: (HTMLElement | null)[] = [
    view.tight ? h('section', 'ph-line-sec', h('h2', 'ph-line-h', "When it's tight"), h('p', 'ph-line-p', view.tight)) : null,
    view.cue ? h('section', 'ph-line-sec', h('h2', 'ph-line-h', 'Try this'), h('p', 'ph-line-p', view.cue)) : null,
  ];
  const scroll = h('div', 'ph-line-scroll', track, ...tail.filter((t): t is HTMLElement => !!t), ...(view.more?.length ? [h('div', 'ph-line-more', ...view.more)] : []));
  // the current stop sits in the middle of the list when it opens (the prototype's scrollStopIntoView). After the card has grown (600 ms, phone-shell.css): the list is only as tall as the card then
  setTimeout(() => { if (current) scroll.scrollTop = Math.max(0, current.offsetTop + current.offsetHeight / 2 - scroll.clientHeight / 2); }, 650);
  return [h('div', 'ph-line-stopsbody', head, scroll)];
}
