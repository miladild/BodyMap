// The list of the Muscles tab: rows by region, each region under a heading that opens it (src/ui/fold.ts), with its layer and the buttons for side, show and isolate. The name opens the facts and moves the camera.
import { NOT_IN_MODEL, REGIONS } from '../dissect-data';
import { h } from '../dom';
import type { Explore } from '../state';
import type { Row, SideChoice } from '../types';
import { createFolds, type Fold } from '../ui/fold';
import { rowParts, sideTxt } from './rows';

export const ICON = {
  eye: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>',
  solo: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>',
};
const COLUMNS = '<p class="mcols" aria-hidden="true"><span>Layer</span><span>Side</span><span>Shown</span><span>Isolate</span></p>'; // each control says it in its own name
export interface MuscleListHooks {
  S: { solo: Set<number>; hidden: Set<number>; peel: number; mus: Explore | null };
  rows: Map<string, Row>;                 // empty until the model has loaded
  hasViewer(): boolean;
  find(q: string): { hits: Row[]; fuzzy: boolean };
  open(r: Row, side: SideChoice, from: HTMLElement): void;
  toggleHidden(r: Row, side: SideChoice): void;
  isolate(r: Row, side: SideChoice): void;
  cardState(): void;                      // the buttons of the open card say the same as the rows
  chipLosesFocus(chip: HTMLElement): void; // the isolation chip is about to be hidden
  announce(text: string): void;
}

export function createMuscleList(hooks: MuscleListHooks) {
  const { S, rows: ROWS } = hooks;
  const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
  const mlist = $('#mlist'), mfind = $('#mfind') as HTMLInputElement;
  const musTab = $('#tab-mus');
  let listDue = true; // the rows are drawn when the tab is first shown
  const folds = createFolds('bodymap.muscles.open'); let seen: Explore | null = null, bring: Row | null = null; // seen: the muscle whose region was opened last; bring: chosen while another page was there, so its row comes into view with the list
  function render() {
    listDue = musTab.hidden && !!ROWS.size; if (listDue) { sync(); return; }
    if (!ROWS.size) { mlist.innerHTML = `<p class="mnote">${hooks.hasViewer() ? 'The muscles are listed once the model has loaded.' : 'The muscle list needs the 3D view, which is not available here.'}</p>`; return; }
    const q = mfind.value; const { hits, fuzzy } = hooks.find(q); const set = new Set(hits);
    const parts: Fold[] = [];
    REGIONS.forEach(reg => {
      const rs = [...ROWS.values()].filter(r => r.region === reg && set.has(r)).sort((a, b) => a.depth - b.depth || b.size - a.size);
      if (!rs.length) return;
      const body = h('div'); parts.push({ name: reg, note: String(rs.length), body });
      body.innerHTML = COLUMNS + '<ul class="mrows">' + rs.map(r => {
        const hasSides = r.parts.some(p => p.s !== 'C');
        return `<li class="mrow" data-r="${r.id}"><button type="button" class="mname">${r.name}</button><span class="lv l${r.depth}" title="Layer ${r.depth} of 4, counted from the skin"><span class="sr">layer </span>${r.depth}</span>` +
          (hasSides ? `<button type="button" class="mside" aria-label="L+R: ${r.name}, both sides">L+R</button>` : '<span class="mside na" aria-hidden="true">mid</span>') +
          `<button type="button" class="mi eye" aria-pressed="true" aria-label="Show ${r.name}">${ICON.eye}</button><button type="button" class="mi solo" aria-pressed="false" aria-label="Isolate ${r.name}">${ICON.solo}</button></li>`;
      }).join('') + '</ul>';
    });
    if (!q) parts.push({ name: 'Not in this model', note: String(NOT_IN_MODEL.length), body: h('ul', 'nim', ...NOT_IN_MODEL.map(t => h('li', '', t))) });
    mlist.replaceChildren(...(fuzzy && hits.length ? [h('p', 'mnote', `No exact match for “${q}”. Closest names:`)] : []), ...folds.draw(parts, !!q.trim(), 'regions'));
    if (!hits.length) none(q.trim());
    mlist.querySelectorAll<HTMLElement>('.mrow').forEach(li => {
      const r = ROWS.get(li.dataset.r!)!;
      li.querySelector<HTMLElement>('.mname')!.addEventListener('click', e => hooks.open(r, r.side, e.currentTarget as HTMLElement));
      const sb = li.querySelector<HTMLElement>('button.mside');
      if (sb) sb.addEventListener('click', () => { r.side = r.side === 'B' ? 'L' : r.side === 'L' ? 'R' : 'B'; sync(); hooks.announce(`${r.name}: ${sideTxt(r.side)}`); });
      li.querySelector<HTMLElement>('.eye')!.addEventListener('click', () => hooks.toggleHidden(r, r.side));
      li.querySelector<HTMLElement>('.solo')!.addEventListener('click', () => hooks.isolate(r, r.side));
    });
    sync();
  }
  /** Nothing is called that here. It may be a nerve, a bone or a movement, which the search in the header finds. */
  function none(q: string) {
    const b = h('button', 'frame', `Search the whole atlas for “${q}”`); b.type = 'button';
    b.addEventListener('click', () => { const all = $('#mv-q') as HTMLInputElement; all.value = q; all.focus(); all.dispatchEvent(new Event('input', { bubbles: true })); });
    mlist.replaceChildren(h('p', 'mnote', `No muscle of the model is called “${q}”.`), b);
  }
  /** Marks on the rows, the card and the isolation chip what is hidden, isolated and peeled. */
  function sync() {
    hooks.cardState(); const chip = $('#solo-chip'); if (!S.solo.size) hooks.chipLosesFocus(chip); chip.hidden = !S.solo.size;
    const x = S.mus; if (x && x !== seen && !x.quiet && x.main[0].grp === 'm') { seen = x; const r = x.main[0].rowRef; folds.reveal(r.region); bring = musTab.hidden ? r : null; } // where it stands in the list
    if (musTab.hidden) return;
    const off = new Map<string, number>(), of = new Map<string, number>();
    mlist.querySelectorAll<HTMLElement>('.mrow').forEach(li => {
      const r = ROWS.get(li.dataset.r!)!; const ps = rowParts(r, r.side);
      const sb = li.querySelector<HTMLElement>('button.mside'); if (sb) { sb.textContent = r.side === 'B' ? 'L+R' : r.side; sb.setAttribute('aria-label', `${sb.textContent}: ${r.name}, ${sideTxt(r.side)}`); }
      const gone = ps.every(p => S.hidden.has(p.gid)); of.set(r.region, (of.get(r.region) ?? 0) + 1); if (gone) off.set(r.region, (off.get(r.region) ?? 0) + 1);
      li.querySelector<HTMLElement>('.eye')!.setAttribute('aria-pressed', String(!gone));
      li.querySelector<HTMLElement>('.solo')!.setAttribute('aria-pressed', String(ps.length && ps.every(p => S.solo.has(p.gid))));
      li.classList.toggle('peeled', r.depth <= S.peel);
    });
    of.forEach((n, reg) => folds.note(reg, off.has(reg) ? `${n}, ${off.get(reg)} hidden` : String(n))); // a closed region says so too
  }
  /** The tab has been selected. */
  function show() {
    if (listDue) render(); else sync();
    const r = bring; bring = null; if (r) mlist.querySelector<HTMLElement>(`.mrow[data-r="${r.id}"]`)?.scrollIntoView({ block: 'center' });
  }
  return { render, sync, show };
}
