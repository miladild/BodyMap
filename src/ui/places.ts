// Area d: the places of the atlas (the names in the header, on a phone the menu in the sheet) and their pages in the facts column.
// A page is a [role=tabpanel] with the id "tab-" + place; what stands in it is drawn by the module of that place:
//   lines src/ui/lines.ts · mus src/muscle/list.ts · nerves src/nerve/panel.ts · train src/train/index.ts · move src/movement/panel.ts ·
//   session src/session/panel.ts · learn src/learn/index.ts
import { isNarrow, onSheet, scrollRow } from './layout';

export type Place = 'lines' | 'mus' | 'nerves' | 'train' | 'move' | 'session' | 'learn';
export interface PlacesHooks {
  asked(place: Place): void;               // the reader pressed the name of a place, before its page opens: what covers the page makes room
  list(place: Place): void;                // they pressed the name that was marked already: from the page of one thing back to the list
  opened(place: Place, was: Place): void;  // its page is there now, also when it was there already
}
export interface Places {
  open(place: string): void; now(): Place;
  front(place: Place | null): void;        // the facts of a part lie over the page: its name in the header is the one that is marked. null: they are gone
}

/** Movements has two pages: the list with how to do an exercise ("train"), and what a movement does ("move"). Its name stands for both and opens the one that was there last. */
const UNDER: Partial<Record<Place, Place>> = { move: 'train' };
/** What scrolls the pages: the column, on a narrow page the document, on a phone the page in the sheet. */
export const scroller = (): Element => onSheet() ? document.querySelector('#facts')! : (isNarrow() && document.scrollingElement) || document.querySelector('aside.panel')!;

export function createPlaces(hooks: PlacesHooks): Places {
  const tabs = [...document.querySelectorAll<HTMLElement>('[role=tab]')], pages = [...document.querySelectorAll<HTMLElement>('[role=tabpanel]')];
  const top: Partial<Record<Place, number>> = {}; // the pages share one scroller, on a narrow page the document: each keeps its own place in it
  const last: Partial<Record<Place, Place>> = {}, tabOf = (p: Place) => UNDER[p] ?? p;
  let place = (tabs.find(t => t.getAttribute('aria-selected') === 'true') ?? tabs[0])?.dataset.tab as Place, over: Place | null = null; const now = () => place, seen = scrollRow(document.querySelector<HTMLElement>('.tablist')!, '[aria-selected=true]');
  function mark() { tabs.forEach(t => { const on = t.dataset.tab === tabOf(over ?? place); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; }); seen(); }
  function open(id: string) {
    const was = place, box = scroller(), at = box.scrollTop; place = id as Place; last[tabOf(place)] = place; mark();
    pages.forEach(p => { p.hidden = p.id !== 'tab-' + place; });
    if (place !== was) { top[was] = at; box.scrollTop = top[place] ?? 0; }
    hooks.opened(place, was);
  }
  function ask(t: HTMLElement) {
    const id = t.dataset.tab as Place, again = onSheet() || !over && id === tabOf(place); // from the menu of a phone always to the list
    hooks.asked(id); open(again ? id : last[id] ?? id); if (again) hooks.list(id);
  }
  tabs.forEach(t => t.addEventListener('click', () => ask(t)));
  document.querySelector('.tablist')!.addEventListener('keydown', ev => {
    const e = ev as KeyboardEvent, i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
    const n = { ArrowRight: tabs[(i + 1) % tabs.length], ArrowLeft: tabs[(i + tabs.length - 1) % tabs.length], Home: tabs[0], End: tabs[tabs.length - 1] }[e.key]; if (!n) return;
    if (onSheet()) { const at = tabs.indexOf(e.target as HTMLElement), to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[e.key]!; e.preventDefault(); tabs[(to + tabs.length) % tabs.length].focus(); return; } // the menu goes when one is opened: a key only points
    e.preventDefault(); ask(n); n.focus(); // Home and End would scroll the page
  });
  return { open, now, front(p) { if (p === over) return; over = p; mark(); } };
}
