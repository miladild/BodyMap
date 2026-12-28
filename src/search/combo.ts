// A search field with a list of suggestions under it (ARIA combobox), in groups with a heading when there are several kinds.
import { h } from '../dom';

export interface Option { text: string; sub: string; marks?: [from: number, to: number][]; stay?: boolean; run(): void } // marks: the typed letters in the text. stay: the list is drawn again instead of closed (a "Show all")
export interface Group { label: string; options: Option[] }     // label '' : no heading
export interface Suggestions { groups: Group[]; note: string }
export interface Combo {
  shut(): void;
  refresh(): void; // new suggestions while the list is open
  rest(): void;    // closes the list and puts the focus in the field, without opening it again
}

function marked({ text, marks = [] }: Option): Node[] {
  let at = 0; const out: Node[] = [], plain = (to: number) => { if (to > at) out.push(document.createTextNode(text.slice(at, to))); };
  for (const [from, to] of marks) { plain(from); out.push(h('mark', '', text.slice(from, to))); at = to; }
  plain(text.length); return out;
}

/** submit: Enter without a marked suggestion. leave: Escape when the list is closed and the field empty.
    panel: what is shown and hidden with the list, when there is more in it than the list. The focus may move into it. */
export function combo(input: HTMLInputElement, listEl: HTMLElement, id: string, announce: (text: string, wait?: number) => void, suggestions: (q: string) => Suggestions, submit: (q: string) => void, leave?: () => void, panel: HTMLElement = listEl): Combo {
  let options: Option[] = [], active = -1, resting = false;
  const shut = () => { listEl.hidden = panel.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  function pick(o: Option) {
    if (!o.stay) { shut(); o.run(); return; }
    const at = options.indexOf(o), top = listEl.scrollTop; o.run(); suggest(); listEl.scrollTop = top; if (options.length) mark(Math.min(at, options.length - 1)); // where the button was, the first of the rest is now
  }
  function suggest() {
    const q = input.value.trim(), { groups, note } = suggestions(q); options = groups.flatMap(g => g.options);
    active = -1; input.removeAttribute('aria-activedescendant');
    let i = 0;
    const row = (o: Option) => {
      const b = h('div', 'msopt', h('span', '', ...marked(o)), h('small', '', o.sub)); if (o.stay) b.classList.add('more'); b.id = id + i++; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', 'false');
      b.addEventListener('click', () => pick(o)); return b;
    };
    const hint = h('div', 'msnote', note); hint.setAttribute('aria-hidden', 'true'); // not an option, and it is announced
    listEl.replaceChildren(...(note ? [hint] : []), ...groups.flatMap((g, n) => {
      if (!g.label) return g.options.map(row);
      const head = h('div', 'msgrp', g.label), box = h('div', '', head, ...g.options.map(row)); head.id = `${id}g${n}`; head.setAttribute('role', 'presentation');
      box.setAttribute('role', 'group'); box.setAttribute('aria-labelledby', head.id); return [box];
    }));
    listEl.hidden = panel.hidden = false; listEl.scrollTop = 0; input.setAttribute('aria-expanded', 'true');
    if (q) announce([options.length && `${options.length} suggestion${options.length === 1 ? '' : 's'}${groups.length > 1 ? ': ' + groups.map(g => g.label).join(', ') : ''}`, note].filter(Boolean).join('. '), 600);
  }
  function mark(i: number) {
    active = i;
    listEl.querySelectorAll<HTMLElement>('.msopt').forEach((o, n) => { o.setAttribute('aria-selected', String(n === i)); o.classList.toggle('on', n === i); if (n === i && n) o.scrollIntoView({ block: 'nearest' }); });
    if (!i) listEl.scrollTop = 0; // the first with its heading and the note
    if (i >= 0) input.setAttribute('aria-activedescendant', id + i); else input.removeAttribute('aria-activedescendant');
  }
  function rest() { shut(); resting = true; input.focus(); resting = false; }
  const stays = (e: FocusEvent) => { const to = e.relatedTarget as Node | null; return !!to && (to === input || panel.contains(to)); };
  input.addEventListener('input', suggest);
  input.addEventListener('focus', () => { if (!resting) suggest(); });
  input.addEventListener('click', () => { if (listEl.hidden) suggest(); });
  input.addEventListener('blur', e => { if (!stays(e)) shut(); });
  panel.addEventListener('mousedown', e => e.preventDefault()); // also on its scrollbar: the field keeps the focus
  if (panel !== listEl) {
    panel.addEventListener('focusout', e => { if (!stays(e)) shut(); });
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); rest(); } });
  }
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (listEl.hidden) suggest();
      const n = options.length; if (n) mark(e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n : active) - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault(); if (!listEl.hidden && options[active]) pick(options[active]); else submit(input.value);
    } else if (e.key === 'Escape' && (leave || !listEl.hidden || input.value)) { // first the list, then the text; the figure stays
      e.preventDefault(); e.stopPropagation(); if (!listEl.hidden) shut(); else if (input.value) input.value = ''; else leave!();
    }
  });
  return { shut, rest, refresh() { if (listEl.hidden) return; const at = active, top = listEl.scrollTop; suggest(); if (at >= 0 && at < options.length) mark(at); listEl.scrollTop = top; } };
}
