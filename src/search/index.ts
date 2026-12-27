// The search box in the page header: one search for everything in the atlas. What is found opens in its own view, on the figure.
import { combo, type Group, type Option, type Suggestions } from './combo';
import { findAll, type FoundGroup, type Found, type Target } from './find';
import { noLevel, searchNerves } from '../nerve/model';
import type { MoveUI } from '../movement/panel';
import type { AppApi } from '../app-api';
import type { Line } from '../types';

export interface SearchHooks {
  lines: readonly Line[]; movement: MoveUI;
  open(t: Exclude<Target, { kind: 'movement' }>): void; // its view, and the thing on the figure
}
export interface SearchUI {
  loaded(): void;   // the model has arrived: muscles, fascia and bones can be found now
  shut(): boolean;  // closes the list. False when it was not open
}

const FIRST = 6, OTHERS = 3; // suggestions of the best kind and of each other one, before "Show all"
const EXAMPLES: [text: string, kind: string][] = [['chest press', 'movement'], ['soleus', 'muscle'], ['sciatic nerve', 'nerve'], ['C6', 'root level'], ['Spiral Line', 'fascial line'], ['plantar fascia', 'fascia'], ['scapula', 'bone']];
const KINDS = 'movements, muscles, nerves, fascial lines, fascia and bones';

export function initSearch(api: AppApi, hooks: SearchHooks): SearchUI {
  const { movement } = hooks, input = document.querySelector<HTMLInputElement>('#mv-q')!, list = document.querySelector<HTMLElement>('#mv-list')!;
  let whole = '', wholeFor = '';         // the kind whose hits are all listed, and the text that was for
  let waiting = '';                      // Enter pressed before the model was there
  const coming = () => !!api.V && !api.parts().length && !window.FAIL;
  const find = (q: string) => findAll(q, { rows: api.rows().values(), parts: api.parts(), lines: hooks.lines, nameOf: api.nameOf, movements: movement.hits });

  function open(f: Found, q: string) {
    waiting = ''; const t = f.target;
    if (t.kind === 'movement') { movement.choose(t.id, q); return; }
    input.value = t.kind === 'level' ? q : f.text; hooks.open(t);
  }
  const option = (f: Found, q: string): Option => ({ text: f.text, sub: f.sub, run: () => open(f, q) });
  function grouped(found: FoundGroup[], q: string): Group[] {
    if (wholeFor !== q) whole = '';
    return found.map(({ label, list }, i) => {
      const max = found.length === 1 ? FIRST + 2 : i ? OTHERS : FIRST, cut = label !== whole && list.length > max + 1; // one more takes no more room than the button
      const options = (cut ? list.slice(0, max) : list).map(f => option(f, q));
      if (cut) options.push({ text: `Show all ${list.length}`, sub: label.toLowerCase(), stay: true, run: () => { whole = label; wholeFor = q; } });
      return { label, options };
    });
  }
  const LOADING = 'The figure is still loading. Muscles, fascia and bones follow in a moment.';
  function suggestions(q: string): Suggestions {
    if (!q) {
      const mine = (api.views?.mine() ?? []).map(({ text, sub, run }) => ({ text, sub, run })); // favourites and recently viewed
      return { groups: [{ label: '', options: [...mine, ...EXAMPLES.filter(([text]) => !mine.some(m => m.text.toLowerCase() === text.toLowerCase())).map(([text, kind]) => ({ text, sub: `example · ${kind}`, run: () => submit(text) }))] }], note: `Search everything: ${KINDS}` };
    }
    const vs = movement.versus(q); if (vs) return vs;
    const found = find(q), missing = strong(found) || found.some(g => g.label === 'Movements') ? null : movement.missing(q), groups = grouped(found, q), wait = coming() ? LOADING : '';
    if (missing) return { groups: [missing.group, ...groups], note: missing.note };
    const bad = !found.length && searchNerves(q, () => undefined).badLevel; if (bad) return { groups: [], note: noLevel(bad) };
    if (!found.length) return { groups: [], note: wait || (q.length < 2 ? 'Type a little more' : `Nothing matches. Search for ${KINDS}.`) };
    return { groups, note: [found[0].list[0].close && 'No exact match. Closest names:', wait].filter(Boolean).join(' ') };
  }
  /** The best hit is what was asked for, not something that only has to do with it. */
  const strong = (found: FoundGroup[]) => !!found.length && !found[0].list[0].close && found[0].list[0].rank >= 75;
  /** Enter, or an example: the best hit of all. */
  function submit(text: string) {
    const q = text.trim(); waiting = ''; if (!q) return;
    input.value = q;
    if (movement.versus(q)) { box.shut(); movement.submit(q); return; }
    const found = find(q);
    if (coming() && !strong(found)) { waiting = q; api.announce(LOADING); return; } // it may be a muscle: wait for the names, with the list open
    box.shut();
    if (found.length && (strong(found) || !movement.missing(q))) open(found[0].list[0], q); else movement.submit(q);
  }
  const box = combo(input, list, 'mv-opt-', api.announce, suggestions, submit);
  input.addEventListener('input', () => { waiting = ''; });
  document.addEventListener('keydown', e => { // "/" from anywhere
    const at = e.target as Element | null;
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (at && ['INPUT', 'TEXTAREA', 'SELECT'].includes(at.tagName))) return;
    e.preventDefault(); input.focus(); input.select?.();
  });
  return { shut() { const on = !list.hidden; if (on) { box.shut(); input.blur(); } return on; }, loaded() { const q = waiting; if (q && input.value.trim() === q) submit(q); else if (input.value.trim()) box.refresh(); } };
}
