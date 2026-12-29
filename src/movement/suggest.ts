// What the search boxes offer for movements: matches, "squat vs lunge", movements the atlas does not have, and the box for a second movement.
import aliasData from './aliases.json';
import { searchMovements, missingMovement, type Aliases, type MatchReason, type SearchHit } from './search';
import { DATA } from '../train/data';
import type { AppApi } from '../app-api';
import type { Exercise } from '../info/schema';
import { btn, h } from '../dom';
import { combo, type Option, type Suggestions } from '../search/combo';

const SHOWN = 7; // suggestions
export const ALIASES = aliasData as unknown as Aliases;

export interface SuggestHooks { choose(ex: Exercise, q: string, hits: SearchHit[]): void; compare(a: Exercise, b: Exercise): void }
export function createSuggest(api: AppApi, { choose, compare }: SuggestHooks) {
  const byId = new Map(DATA.exercises.map(e => [e.id, e]));
  const find = (q: string) => searchMovements(q, DATA.exercises, ALIASES, api.nameOf);

  function why(r: MatchReason | undefined, ex: Exercise, typedText: string) {
    const typed = !r || r.kind === 'name' || (r.kind === 'alias' && r.matched === typedText.trim().toLowerCase()); // repeating what was typed says nothing: name the muscles
    const t = typed ? ex.primary.slice(0, 2).map(api.nameOf).join(', ') + (ex.primary.length > 2 ? ' …' : '') : r.kind === 'alias' ? `for “${r.matched}”` : r.kind === 'muscle' ? `${r.role === 'main' ? 'main' : 'assists'}: ${r.matched}` : r.matched;
    return r?.typo ? t + ' · spelling' : t;
  }
  const hitOption = (id: string, sub: string, q: string): Option => { const ex = byId.get(id)!; return { text: ex.name, sub, run: () => choose(ex, q, find(q)) }; };
  /** Exercises to set against a, best first. With nothing typed: others of the same pattern. */
  const seconds = (a: Exercise, q: string): { ex: Exercise; sub: string }[] => q
    ? find(q).filter(x => x.id !== a.id).slice(0, SHOWN).map(x => ({ ex: byId.get(x.id)!, sub: why(x.why[0], byId.get(x.id)!, q) }))
    : DATA.exercises.filter(e => e.pattern === a.pattern && e.id !== a.id).slice(0, 5).map(ex => ({ ex, sub: ex.pattern }));
  const noMatch = (q: string) => { const m = missingMovement(q, ALIASES); return m ? `“${m.name}” is not in the atlas.` : q.length < 2 ? 'Type a little more' : 'No exercise matches. Try a movement or a muscle.'; };
  const plain = (options: Option[], note: string): Suggestions => ({ groups: options.length ? [{ label: '', options }] : [], note });
  function versusSuggestions([x, y]: [string, string]): Suggestions {
    const first = find(x)[0]; if (!first) return plain([], noMatch(x));
    const a = byId.get(first.id)!, list = seconds(a, y);
    return plain(list.map(s => ({ text: `${a.name} vs ${s.ex.name}`, sub: 'compare', run: () => compare(a, s.ex) })), list.length ? y ? '' : 'Type the second movement' : y ? noMatch(y) : 'Type the second movement');
  }
  function missing(q: string) {
    const m = missingMovement(q, ALIASES); if (!m) return null;
    return { note: `“${m.name}” is not in the atlas. Closest:`, group: { label: 'Movements', options: m.closest.filter(id => byId.has(id)).map(id => hitOption(id, byId.get(id)!.pattern, byId.get(id)!.name)) } };
  }
  /** A button that opens a second search box, for the movement to set against a. */
  function picker(a: Exercise, label: string): [HTMLButtonElement, HTMLElement] {
    const field = h('input'); field.type = 'search'; field.id = 'mv-cmp-q'; field.autocomplete = 'off'; field.spellcheck = false; field.placeholder = 'Second movement, e.g. push up';
    for (const [k, v] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-expanded', 'false'], ['aria-controls', 'mv-cmp-list']]) field.setAttribute(k, v);
    const list = h('div', 'mslist'); list.id = 'mv-cmp-list'; list.hidden = true; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Movements to compare with');
    const name = h('label', 'flabel', `Compare ${a.name} with`); name.htmlFor = field.id;
    const wrap = h('div', 'mvpick', name, h('div', 'msfield', field), list); wrap.hidden = true;
    const close = () => { wrap.hidden = true; open.setAttribute('aria-expanded', 'false'); field.value = ''; };
    const open = btn('frame', () => {
      if (!wrap.hidden) return close();
      wrap.hidden = false; open.setAttribute('aria-expanded', 'true'); field.focus();
    }, label);
    open.classList.add('cmpopen'); open.setAttribute('aria-expanded', 'false');
    const second = combo(field, list, 'mv-cmp-opt-', api.announce, q => {
      const found = seconds(a, q);
      return plain(found.map(s => ({ text: s.ex.name, sub: s.sub, run: () => compare(a, s.ex) })), found.length ? q ? '' : 'Type a movement or a muscle' : q ? noMatch(q) : 'Type a movement or a muscle');
    }, q => {
      const text = q.trim(); if (!text) return;
      const hit = find(text)[0];
      if (hit && hit.id !== a.id) { second.shut(); compare(a, byId.get(hit.id)!); } else api.announce(hit ? `That is ${a.name} already. Pick another movement.` : noMatch(text));
    }, () => { close(); open.focus(); });
    return [open, wrap];
  }
  return { byId, find, why, versusSuggestions, missing, picker };
}
