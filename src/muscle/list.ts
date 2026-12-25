// The list of the Muscles tab: rows by region, with side, show, isolate and focus buttons.
import { NOT_IN_MODEL, REGIONS } from '../dissect-data';
import type { Row, SideChoice } from '../types';
import { rowParts, sideTxt } from './rows';

export const ICON = {
  eye: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>',
  solo: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>',
  focus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
};
export interface MuscleListHooks {
  S: { solo: Set<number>; hidden: Set<number>; peel: number };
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
  const musTab = $('#tab-mus'); let listDue = true; // the rows are drawn when the tab is first shown
  function render() {
    listDue = musTab.hidden && !!ROWS.size; if (listDue) { sync(); return; }
    if (!ROWS.size) { mlist.innerHTML = `<p class="mnote">${hooks.hasViewer() ? 'The muscles are listed once the model has loaded.' : 'The muscle list needs the 3D view, which is not available here.'}</p>`; return; }
    const q = mfind.value; const { hits, fuzzy } = hooks.find(q); const set = new Set(hits);
    let html = fuzzy ? `<p class="mnote">No exact match for “${q.replace(/[<>&]/g, '')}”. Closest names:</p>` : '';
    REGIONS.forEach(reg => {
      const rs = [...ROWS.values()].filter(r => r.region === reg && set.has(r)).sort((a, b) => a.depth - b.depth || b.size - a.size);
      if (!rs.length) return;
      html += `<h3 class="mreg">${reg}<span>${rs.length}</span></h3><ul class="mrows">` + rs.map(r => {
        const hasSides = r.parts.some(p => p.s !== 'C');
        return `<li class="mrow" data-r="${r.id}"><button type="button" class="mname" title="Open ${r.name}">${r.name}</button><span class="lv l${r.depth}" title="Dissection layer ${r.depth} of 4">L${r.depth}</span>` +
          (hasSides ? `<button type="button" class="mside" aria-label="L+R: ${r.name}, both sides">L+R</button>` : '<span class="mside na" aria-hidden="true">mid</span>') +
          `<button type="button" class="mi eye" aria-pressed="true" aria-label="Show ${r.name}">${ICON.eye}</button><button type="button" class="mi solo" aria-pressed="false" aria-label="Isolate ${r.name}">${ICON.solo}</button><button type="button" class="mi foc" aria-label="Focus camera on ${r.name}">${ICON.focus}</button></li>`;
      }).join('') + '</ul>';
    });
    if (!hits.length) html += '<p class="mnote">No muscle matches. Try another name.</p>';
    if (!q) html += `<h3 class="mreg">Not in this model</h3><ul class="nim">${NOT_IN_MODEL.map(t => `<li>${t}</li>`).join('')}</ul>`;
    mlist.innerHTML = html;
    mlist.querySelectorAll<HTMLElement>('.mrow').forEach(li => {
      const r = ROWS.get(li.dataset.r!)!;
      li.querySelector<HTMLElement>('.mname')!.addEventListener('click', e => hooks.open(r, r.side, e.currentTarget as HTMLElement));
      const sb = li.querySelector<HTMLElement>('button.mside');
      if (sb) sb.addEventListener('click', () => { r.side = r.side === 'B' ? 'L' : r.side === 'L' ? 'R' : 'B'; sync(); hooks.announce(`${r.name}: ${sideTxt(r.side)}`); });
      li.querySelector<HTMLElement>('.eye')!.addEventListener('click', () => hooks.toggleHidden(r, r.side));
      li.querySelector<HTMLElement>('.solo')!.addEventListener('click', () => hooks.isolate(r, r.side));
      li.querySelector<HTMLElement>('.foc')!.addEventListener('click', e => hooks.open(r, r.side, e.currentTarget as HTMLElement));
    });
    sync();
  }
  /** Marks on the rows, the card and the isolation chip what is hidden, isolated and peeled. */
  function sync() {
    hooks.cardState(); const chip = $('#solo-chip'); if (!S.solo.size) hooks.chipLosesFocus(chip); chip.hidden = !S.solo.size;
    if (musTab.hidden) return;
    mlist.querySelectorAll<HTMLElement>('.mrow').forEach(li => {
      const r = ROWS.get(li.dataset.r!)!; const ps = rowParts(r, r.side);
      const sb = li.querySelector<HTMLElement>('button.mside'); if (sb) { sb.textContent = r.side === 'B' ? 'L+R' : r.side; sb.setAttribute('aria-label', `${sb.textContent}: ${r.name}, ${sideTxt(r.side)}`); }
      li.querySelector<HTMLElement>('.eye')!.setAttribute('aria-pressed', String(!ps.every(p => S.hidden.has(p.gid))));
      li.querySelector<HTMLElement>('.solo')!.setAttribute('aria-pressed', String(ps.length && ps.every(p => S.solo.has(p.gid))));
      li.classList.toggle('peeled', r.depth <= S.peel);
    });
  }
  /** The tab has been selected. */
  function show() { if (listDue) render(); else sync(); }
  return { render, sync, show };
}
