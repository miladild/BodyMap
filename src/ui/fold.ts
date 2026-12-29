// The sections of a long list that open and close under their headings: the muscles by region, the nerves by part of the body, the movements by kind.
// Closed at first, so that every section can be seen at once. What the reader opens stays open, also on the next visit.
import { h } from '../dom';
import { scroller } from './places';

export interface Fold { name: string; note: string; body: HTMLElement }
export interface Folds {
  /** The sections anew. found: they hold what a search found, so all are open and what is closed is not kept. what: for the button that opens them all, such as "regions". */
  draw(list: Fold[], found?: boolean, what?: string): HTMLElement[];
  reveal(name: string | null): void;       // open for now, because something in it is in front: the one revealed before closes again. Nothing moves when it is open already
  note(name: string, text: string): void;  // the words beside the heading
}
let made = 0; // for the ids

export function createFolds(store: string): Folds {
  const kept = new Set<string>(); let revealed: string | null = null, searching = false, shut = new Set<string>();
  try { const was: unknown = JSON.parse(localStorage.getItem(store) || '[]'); if (Array.isArray(was)) was.forEach(x => { if (typeof x === 'string') kept.add(x); }); } catch { /* no storage, or not ours: all closed */ }
  const save = () => { try { localStorage.setItem(store, JSON.stringify([...kept])); } catch { /* kept for this visit */ } };
  let parts: (Fold & { button: HTMLButtonElement; says: HTMLElement })[] = [], all: HTMLButtonElement | null = null, whatAll = '';
  const isOpen = (name: string) => searching ? !shut.has(name) : kept.has(name) || revealed === name;
  function sync() {
    for (const p of parts) { const on = isOpen(p.name); p.button.setAttribute('aria-expanded', String(on)); p.body.hidden = !on; }
    if (all) all.textContent = `${parts.every(p => isOpen(p.name)) ? 'Close' : 'Open'} all ${whatAll}`;
  }
  /** The heading of an open section stays in view while its rows scroll under it. Closed from there, it keeps its place and the rows after it follow. */
  function inPlace(b: HTMLElement, act: () => void) { const was = b.getBoundingClientRect().top; act(); const by = b.getBoundingClientRect().top - was; if (by) scroller().scrollTop += by; }
  function toggle(name: string, button: HTMLElement) {
    const on = !isOpen(name);
    if (searching) { if (on) shut.delete(name); else shut.add(name); }
    else { if (on) kept.add(name); else { kept.delete(name); if (revealed === name) revealed = null; } save(); }
    inPlace(button, sync); if (on) peek(parts.find(p => p.name === name)!.body);
  }
  /** Opened at the lower edge of the page nothing would seem to happen: its first rows come into view. */
  function peek(body: HTMLElement) { const rows = body.querySelectorAll('li,p'); (rows[2] ?? rows[rows.length - 1])?.scrollIntoView({ block: 'nearest' }); }
  function toggleAll() {
    const on = !parts.every(p => isOpen(p.name)); revealed = null; parts.forEach(p => { if (on) kept.add(p.name); else kept.delete(p.name); }); save(); sync();
  }
  return {
    draw(list, found = false, what = 'sections') {
      searching = found; shut = new Set(); whatAll = what; all = null;
      parts = list.map(f => {
        const says = h('span', '', f.note), button = h('button', '', h('span', 'fname', f.name), ' ', says); button.type = 'button';
        f.body.id ||= `fold-${++made}`; button.setAttribute('aria-controls', f.body.id); button.addEventListener('click', () => toggle(f.name, button));
        return { ...f, button, says };
      });
      if (!found && parts.length > 1) { const b = all = h('button', 'mvall'); b.type = 'button'; b.addEventListener('click', () => inPlace(b, toggleAll)); }
      sync();
      return [...(all ? [all] : []), ...parts.map(p => h('div', 'fold', h('h3', 'mreg', p.button), p.body))];
    },
    reveal(name) { if (name === revealed || name && kept.has(name)) return; revealed = name; sync(); },
    note(name, text) { const p = parts.find(x => x.name === name); if (p && p.says.textContent !== text) p.says.textContent = text; },
  };
}
