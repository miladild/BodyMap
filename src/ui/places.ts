// Area d: the places of the atlas (the names in the header, on a phone the bar at the bottom) and their pages in the facts column.
// A page is a [role=tabpanel] with the id "tab-" + place; what stands in it is drawn by the module of that place:
//   lines src/ui/lines.ts · mus src/muscle/list.ts · nerves src/nerve/panel.ts · train src/train/index.ts · move src/movement/panel.ts ·
//   session src/session/panel.ts · learn src/learn/index.ts
import { isNarrow } from './layout';

export type Place = 'lines' | 'mus' | 'nerves' | 'train' | 'move' | 'session' | 'learn';
export interface PlacesHooks {
  asked(place: Place): void;               // the reader pressed the name of a place, before its page opens: what covers the page makes room
  opened(place: Place, was: Place): void;  // its page is there now, also when it was there already
}
export interface Places {
  open(place: string): void; now(): Place;
  front(place: Place | null): void;        // the facts of a part lie over the page: its name in the header is the one that is marked. null: they are gone
}

export function createPlaces(hooks: PlacesHooks): Places {
  const panel = document.querySelector<HTMLElement>('aside.panel')!, tabs = [...document.querySelectorAll<HTMLElement>('[role=tab]')], pages = [...document.querySelectorAll<HTMLElement>('[role=tabpanel]')];
  const top: Partial<Record<Place, number>> = {}; // the pages share one scroller, on a narrow page the document: each keeps its own place in it
  const scroller = (): Element => (isNarrow() && document.scrollingElement) || panel;
  let place = (tabs.find(t => t.getAttribute('aria-selected') === 'true') ?? tabs[0])?.dataset.tab as Place, over: Place | null = null; const now = () => place;
  function mark() { tabs.forEach(t => { const on = t.dataset.tab === (over ?? place); t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; }); }
  function open(id: string) {
    const was = place, box = scroller(), at = box.scrollTop; place = id as Place; mark();
    pages.forEach(p => { p.hidden = p.id !== 'tab-' + place; });
    if (place !== was) { top[was] = at; box.scrollTop = top[place] ?? 0; }
    hooks.opened(place, was);
  }
  const ask = (t: HTMLElement) => { hooks.asked(t.dataset.tab as Place); open(t.dataset.tab!); };
  tabs.forEach(t => t.addEventListener('click', () => ask(t)));
  document.querySelector('.tablist')!.addEventListener('keydown', ev => {
    const e = ev as KeyboardEvent, there = tabs.filter(t => !t.hidden), i = there.findIndex(t => t.getAttribute('aria-selected') === 'true');
    const n = { ArrowRight: there[(i + 1) % there.length], ArrowLeft: there[(i + there.length - 1) % there.length], Home: there[0], End: there[there.length - 1] }[e.key]; if (!n) return;
    e.preventDefault(); ask(n); n.focus(); // Home and End would scroll the page
  });
  return { open, now, front(p) { if (p === over) return; over = p; mark(); } };
}
