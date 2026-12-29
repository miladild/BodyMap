// The search card (screens/7-search.png, screens-source/search.html). The field and its close button belong to the shell. Before anything is
// typed: the eight body regions, then favourites and what was opened before. A region open: its muscles, with a way back to the regions.
// Typed: the results stacked above the field, a row each.
import { h, btn } from '../../dom';
import type { Link, SearchRow, SearchView } from '../types';

/** A body region opened from the list before typing: its muscles, and back to the regions. Set by modes/search.ts on the view. */
export interface SearchRegion { title: string; rows: SearchRow[]; back(): void }
export type SearchCardView = SearchView & { region?: SearchRegion };

const KIND: Record<string, string> = { muscle: 'Muscle', fascia: 'Fascia', line: 'Fascial line', map: 'Fascial lines', station: 'Station', nerve: 'Nerve', movement: 'Movement', bone: 'Bone', level: 'Root level', region: 'Body region' };
const kindWord = (k: string) => KIND[k] ?? k;
const NONE = 'Nothing in the atlas is called “%”. Try an anatomical name, a movement or a root level such as C6.';

const SVG = (body: string) => `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="flex:none;display:block">${body}</svg>`;
/** The mark of each kind, as the screen draws it: a muscle a short spindle, a line a thick curve, a nerve a fork. */
const ICON: Record<string, string> = {
  muscle: SVG('<path d="M3 21l3.5-3.5M17.5 6.5 21 3" stroke="#000" stroke-width="2.25" stroke-linecap="round"/><ellipse cx="12" cy="12" rx="8" ry="4.1" transform="rotate(-45 12 12)" fill="#000"/>'),
  fascia: SVG('<path d="M5 19c3-2 11-2 14-14" stroke="#000" stroke-width="3" stroke-linecap="round" fill="none"/>'),
  line: SVG('<path d="M6.5 19.5c0-6.5 11-8.5 11-15" stroke="#000" stroke-width="5" stroke-linecap="round" fill="none"/>'),
  map: SVG('<path d="M6.5 19.5c0-6.5 11-8.5 11-15" stroke="#000" stroke-width="5" stroke-linecap="round" fill="none"/>'),
  station: SVG('<circle cx="12" cy="12" r="4.5" fill="#000"/>'),
  nerve: SVG('<path d="M12 2.5V9m0 0c0 5.5-6 5.5-6 12.5M12 9c0 5.5 6 5.5 6 12.5M12 13v8.5" stroke="#000" stroke-width="1.75" stroke-linecap="round" fill="none"/>'),
  movement: SVG('<path d="M5 12h12m-4.5-4.5L17 12l-4.5 4.5" stroke="#000" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'),
  bone: SVG('<path d="M8 7.5c-1.6-1.6-4.2.6-2.9 2.5L12 16.5l6.9-6.5c1.3-1.9-1.3-4.1-2.9-2.5L12 13.5 8 7.5Z" fill="#000"/>'),
  level: SVG('<path d="M12 3v18" stroke="#000" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7" r="2" fill="#000"/><circle cx="12" cy="12" r="2" fill="#000"/><circle cx="12" cy="17" r="2" fill="#000"/>'),
  region: SVG('<path d="M4 6.5h16M4 12h16M4 17.5h10" stroke="#000" stroke-width="2.25" stroke-linecap="round"/>'),
};
const CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="flex:none;display:block"><path d="M9.5 5.5 16 12l-6.5 6.5" stroke="#8A9099" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BACK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="flex:none;display:block"><path d="M14.5 5.5 8 12l6.5 6.5" stroke="#8A9099" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const icon = (kind: string) => { const s = h('span', 'ph-se-ico'); s.innerHTML = ICON[kind] ?? ''; return s; };
const chevron = () => { const s = h('span', 'ph-se-go'); s.innerHTML = CHEVRON; return s; };

/** One row: its mark, the name, a quiet second line (latin, else what kind it is), and a chevron. The whole row is the button. */
function rowOf(kind: string, name: string, sub: string | undefined, go: () => void) {
  return btn('ph-se-row', go, icon(kind), h('span', 'ph-se-text', h('span', 'ph-se-name', name), sub ? h('span', 'ph-se-sub', sub) : null), chevron());
}
const listOf = (cls: string, rows: HTMLElement[]) => h('ul', cls, ...rows.map(r => h('li', '', r)));
const rowsOf = (rows: SearchRow[]) => rows.map(r => rowOf(r.kind, r.name, r.latin ?? kindWord(r.kind), r.go));

export function searchCard(view: SearchCardView): HTMLElement[] {
  const wrap = (...kids: Node[]) => [h('div', 'ph-se', ...kids)];
  if (view.query.trim()) {
    if (!view.rows.length) return wrap(h('p', 'ph-se-none', NONE.replace('%', view.query.trim())));
    return wrap(listOf('ph-se-list', rowsOf(view.rows)));
  }
  if (view.region) { // a region's muscles: a way back to the regions, then the list
    const mark = h('span', 'ph-se-ico'); mark.innerHTML = BACK;
    const back = btn('ph-se-back', () => view.region?.back(), mark, h('span', 'ph-se-backtext', 'Body regions'));
    return wrap(back, h('h3', 'ph-se-head', view.region.title), listOf('ph-se-list', rowsOf(view.region.rows)));
  }
  // nothing typed: the eight regions, then what the person kept or opened
  const out: Node[] = [];
  if (view.regions.length) out.push(h('h3', 'ph-se-head', 'Body regions'), listOf('ph-se-list', view.regions.map((r: Link) => rowOf('region', r.label, r.latin, r.go))));
  if (view.recent.length) out.push(h('h3', 'ph-se-head', 'Favourites and recent'), listOf('ph-se-list', rowsOf(view.recent)));
  return wrap(...out);
}
