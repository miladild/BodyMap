// The search box in the page header: one search for everything in the atlas. What is found opens in its own view, on the figure.
// With nothing typed it lists the favourites and what was opened before.
import { combo, type Group, type Option, type Suggestions } from './combo';
import { findAll, isFascia, marks, type FoundGroup, type Found, type Target } from './find';
import { noLevel, searchNerves } from '../nerve/model';
import { h } from '../dom';
import { isNetwork } from '../history/model';
import type { Mine } from '../history';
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
const KIND: Partial<Record<Mine['view']['kind'], string>> = { muscle: 'muscle', bone: 'bone', movement: 'movement', compare: 'comparison', line: 'fascial line', nerve: 'nerve', level: 'root level' };

export function initSearch(api: AppApi, hooks: SearchHooks): SearchUI {
  const { movement } = hooks, input = document.querySelector<HTMLInputElement>('#mv-q')!, list = document.querySelector<HTMLElement>('#mv-list')!;
  let whole = '', wholeFor = '';         // the kind whose hits are all listed, and the text that was for
  let waiting = '';                      // Enter pressed before the model was there
  const coming = () => !!api.V && !api.parts().length && !window.FAIL;
  const find = (q: string) => findAll(q, { rows: api.rows().values(), parts: api.parts(), lines: hooks.lines, nameOf: api.nameOf, movements: movement.hits });

  /* ---- the panel around the list: a listbox may hold nothing but its options, so "Close search" stands above it ---- */
  const count = h('span', 'mscount'), close = h('button', 'msclose', 'Close search'); close.type = 'button'; count.setAttribute('aria-hidden', 'true'); // the number of suggestions is announced
  const panel = h('div', 'mspanel', h('div', 'mshead', count, close)); panel.hidden = true; list.before(panel); panel.append(list); list.tabIndex = -1; // else a list that scrolls is a tab stop
  /** How far down the page can be seen: the keyboard of a phone covers the rest. */
  function room() { const v = window.visualViewport; if (v && v.scale === 1) panel.style.setProperty('--seen', `${Math.round(v.offsetTop + v.height)}px`); else panel.style.removeProperty('--seen'); }
  for (const type of ['resize', 'scroll']) window.visualViewport?.addEventListener(type, () => { if (!list.hidden) room(); });

  /** Something was chosen. On a phone the keyboard would cover it. */
  function chosen(go: () => void) { waiting = ''; go(); if (document.activeElement === input && window.matchMedia('(pointer:coarse)').matches) input.blur(); }
  function open(f: Found, q: string) {
    const t = f.target;
    chosen(() => { if (t.kind === 'movement') { movement.choose(t.id, q); return; } input.value = t.kind === 'level' ? q : f.text; hooks.open(t); });
  }
  const option = (f: Found, q: string): Option => ({ text: f.text, sub: f.sub, marks: f.close ? [] : marks(q, f.text, f.weak), run: () => open(f, q) });
  function grouped(found: FoundGroup[], q: string): Group[] {
    if (wholeFor !== q) whole = '';
    const long = (i: number) => !i || i === 1 && found[0].list.length < 3; // "C6": the level itself, then its nerves
    return found.map(({ label, list }, i) => {
      const max = found.length === 1 ? FIRST + 2 : long(i) ? FIRST : OTHERS, cut = label !== whole && list.length > max + 1; // one more takes no more room than the button
      const options = (cut ? list.slice(0, max) : list).map(f => option(f, q));
      if (cut) options.push({ text: `Show all ${list.length}`, sub: label.toLowerCase(), stay: true, run: () => { whole = label; wholeFor = q; } });
      return { label, options };
    });
  }

  /** Nothing typed: favourites, what was opened before, and an example of each kind. */
  function kept(): Suggestions {
    const favs: Option[] = [], before: Option[] = [], there = new Set<string>();
    for (const { view, text, sub, run } of api.views?.mine() ?? []) {
      const row = view.kind === 'muscle' ? api.rows().get(view.id) : null, kind = row && isFascia(row) ? 'fascia' : isNetwork(view) ? 'all nerves' : KIND[view.kind] ?? '', key = `${kind} ${text}`;
      if (there.has(key)) continue; there.add(key); // a movement and its entry in the Movements list are two views of one thing
      (sub === 'recent' ? before : favs).push({ text, sub: kind, run: () => chosen(run) });
    }
    const names = new Set([...favs, ...before].map(o => o.text.toLowerCase()));
    const examples = EXAMPLES.filter(([text]) => !names.has(text.toLowerCase())).map(([text, sub]) => ({ text, sub, run: () => submit(text) }));
    return {
      groups: [{ label: 'Favourites', options: favs }, { label: 'Opened before', options: before }, { label: 'Examples', options: examples }].filter(g => g.options.length),
      note: coming() ? LOADING : names.size ? '' : 'Type a name. Favourites and what you opened before will be listed here.',
    };
  }
  const LOADING = 'The figure is still loading. Muscles, fascia and bones follow in a moment.';
  function suggestions(q: string): Suggestions {
    room(); count.textContent = '';
    if (!q) return kept();
    const vs = movement.versus(q); if (vs) return vs;
    const found = find(q), missing = strong(found) || found.some(g => g.label === 'Movements') ? null : movement.missing(q), groups = grouped(found, q), wait = coming() ? LOADING : '';
    if (missing) return { groups: [missing.group, ...groups], note: missing.note };
    const bad = !found.length && searchNerves(q, () => undefined).badLevel; if (bad) return { groups: [], note: noLevel(bad) };
    if (!found.length) return { groups: [], note: wait || (q.length < 2 ? 'Type a little more' : `Nothing in the atlas is called “${q}”. Try an anatomical name, a movement or a root level such as C6.`) };
    const near = found[0].list[0].close; if (!near && !wait) count.textContent = `${found.reduce((n, g) => n + g.list.length, 0)} found`;
    return { groups, note: [near && 'No exact match. Closest names:', wait].filter(Boolean).join(' ') };
  }
  /** The best hit is what was asked for, not something that only has to do with it. */
  const strong = (found: FoundGroup[]) => !!found.length && !found[0].list[0].close && found[0].list[0].rank >= 75;
  /** Enter, or an example: the best hit of all. */
  function submit(text: string) {
    const q = text.trim(); waiting = ''; if (!q) return;
    input.value = q;
    if (movement.versus(q)) { box.shut(); chosen(() => movement.submit(q)); return; }
    const found = find(q);
    if (coming() && !strong(found)) { waiting = q; api.announce(LOADING); return; } // it may be a muscle: wait for the names, with the list open
    box.shut();
    if (found.length && (strong(found) || !movement.missing(q))) open(found[0].list[0], q); else chosen(() => movement.submit(q));
  }
  const box = combo(input, list, 'mv-opt-', api.announce, suggestions, submit, undefined, panel);
  input.addEventListener('input', () => { waiting = ''; });
  close.addEventListener('click', e => { waiting = ''; input.value = ''; if (e.detail) { box.shut(); input.blur(); } else box.rest(); }); // detail 0: pressed with a key, which goes on from the field
  document.addEventListener('keydown', e => { // "/" from anywhere
    const at = e.target as Element | null;
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (at && ['INPUT', 'TEXTAREA', 'SELECT'].includes(at.tagName))) return;
    e.preventDefault(); input.focus(); input.select?.();
  });
  return { shut() { const on = !list.hidden; if (on) { box.shut(); input.blur(); } return on; }, loaded() { const q = waiting; if (q && input.value.trim() === q) submit(q); else box.refresh(); } };
}
