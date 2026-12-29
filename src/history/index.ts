// Getting back: Back and Forward over what was looked at, favourites and recent views for the search box, and the URL hash.
import { badHash, fromHash, HOME, isFav, inFront, isNetwork, readKept, same, onCard, starrable, toggleFav, toHash, Trail, visit, type Pressed, type View, type Where } from './model';
import { DATA } from '../train/data';
import { levelName, nerveOf } from '../nerve/model';
import type { AppApi } from '../app-api';
import type { Exercise } from '../info/schema';
import type { Line, LineId, Part, Row } from '../types';
import { slug } from '../dom';

export interface ViewHooks {
  api: AppApi; lines: readonly Line[];
  openCard(part: Part, side: 'L' | 'R' | 'B'): void; // without adding to the card's own back list
  closeCard(): void; selectTab(id: string): void;
  session(shared?: string): void; movement(ex: Exercise): void; compare(a: Exercise, b: Exercise): void; learn(line: LineId, step: number): void; nerve(id: string): void; level(id: string): void;
  where(): Where;                                   // what the reader has in front now
  home(at: Where | null, focus: boolean, under: (() => void) | null): void; // the figure as at the start, or as under() puts it, and the list that was open; focus: the row that was opened gets it
  homeName(at: Where | null): string;               // what the start is called: the list that was open there
  line(id: LineId): void;                           // the page of a line, its heading gets the focus as on the other pages
  behind(at: Where): void;                          // a card opens over this place again
  scroll(at: Where): void;                          // as far down as it was
  network(on: boolean): void;                       // the whole nerve network over what is shown, or taken off it
  deadLink(): void;                                 // the address names nothing the atlas has
}
export interface Mine { view: View; text: string; sub: string; run(): void }
export interface Views {
  before(): string | null;      // the name of what Back leads to; null: nowhere
  back(): void;
  seen(v: View): void;          // the reader is looking at this now
  mute(f: () => void): void;    // what f shows is not noted (a tour showing its line)
  closed(): void;               // the reader closed the muscle card
  netGone(): void;              // the whole nerve network was taken off the figure
  star(v: View): HTMLElement;   // the favourite button of a muscle or movement
  mine(): Mine[];               // favourites, then recently viewed, for the empty search box
  start(): void;                // the panels are there: go to what the URL names
  loaded(): void;               // the model has arrived
}

const KEY = 'bodymap.views';
const SHOWN_FAVS = 6, SHOWN_RECENT = 5;

export function createViews(hooks: ViewHooks): Views {
  const { api } = hooks, trail = new Trail(), byId = new Map(DATA.exercises.map(e => [e.id, e]));
  let stored: string | null = null; try { stored = localStorage.getItem(KEY); } catch { /* kept for this visit only */ }
  const kept = readKept(stored);
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* kept for this visit only */ } };
  let muted = 0, pending: View | null = null, dead = false; // dead: a link that names nothing, said once the figure can be seen
  // Where the reader is before what they press changes the page: views are noted while it changes. Only the first view of an action leaves a place.
  // While the search in the header is used it is where they were when they went to it: the keyboard of a phone makes the page smaller and moves it.
  let before: Where | null = null, asking: Where | null = null; const inSearch = (e: Event) => !!(e.target as Element | null)?.closest?.('.msearch');
  for (const type of ['click', 'keydown', 'pointerup']) document.addEventListener(type, e => { if (!muted) before = inSearch(e) ? asking ??= hooks.where() : (asking = null, { ...hooks.where(), pressed: type === 'click' ? pressedOn(e) : undefined }); }, true);
  document.addEventListener('focusout', e => { if (inSearch(e) && !(e.relatedTarget as Element | null)?.closest?.('.msearch')) asking = null; });

  /** The button of a page that a click is on. A key on it makes a click as well. */
  const alike = (page: Element, text: string) => [...page.querySelectorAll<HTMLElement>('button')].filter(b => b.textContent === text);
  function pressedOn(e: Event): Pressed | undefined {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('button'), page = el?.closest('[role=tabpanel]'); if (!el || !page) return;
    const text = el.textContent!; return { el, page, text, nth: alike(page, text).indexOf(el) };
  }
  /** Gives it the focus again, on the page that is open. False when it is gone or folded away. */
  function toPressed(p?: Pressed): boolean {
    const b = p && (p.el.isConnected ? p.el : alike(p.page, p.text)[p.nth]); if (!b || b.closest('[hidden]')) return false;
    b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' }); return true;
  }

  /* ---- the things a view names ---- */
  const row = (id: string): Row | undefined => { const rows = api.rows(), all = [...rows.values()]; return rows.get(id) ?? all.find(r => r.key.toLowerCase() === id.toLowerCase()) ?? all.find(r => r.id.startsWith(id.toLowerCase() + '-')); };
  const bone = (id: string) => api.parts().find(p => p.grp === 'b' && slug(p.n) === id);
  const line = (id: string) => hooks.lines.find(l => l.id === id);
  /** The view as the app itself names it, from a link or from storage. Undefined when the atlas has no such thing, or not yet. */
  function resolve(v: View): View | undefined {
    if (v.kind === 'muscle') { const r = row(v.id); return r && (v.side && r.parts.some(p => p.s === v.side) ? { kind: v.kind, id: r.id, side: v.side } : { kind: v.kind, id: r.id }); }
    if (v.kind === 'learn') { const l = line(v.id); return l && { ...v, step: Math.min(v.step ?? 0, l.st.length - 1) }; }
    return v.kind === 'home' || label(v) ? v : undefined;
  }
  function label(v: View): string | undefined {
    if (v.kind === 'session') return 'My session';
    if (v.kind === 'muscle') return row(v.id)?.name;
    if (v.kind === 'bone') return bone(v.id)?.n;
    if (v.kind === 'nerve') return isNetwork(v) ? 'Whole nerve network' : nerveOf(v.id)?.name;
    if (v.kind === 'level') return levelName(v.id);
    if (v.kind === 'line' || v.kind === 'learn') return line(v.id)?.name;
    if (v.kind === 'compare') { const a = byId.get(v.id), b = byId.get(v.b!); return a && b && `${a.name} vs ${b.name}`; }
    return byId.get(v.id)?.name;
  }
  /** Shows a view. False when it names nothing the atlas has, or the model it needs is not there. */
  function apply(v: View, at: Where | null = null, focus = false): boolean {
    if (v.kind !== 'home' && !label(v)) return false;
    muted++;
    try {
      if (v.kind !== 'learn' && document.querySelector<HTMLElement>('#tab-learn')?.hidden === false) hooks.selectTab('lines'); // the quiz hides names
      if ((at || v.kind === 'home') && !at?.net && !isNetwork(v)) hooks.network(false); // it stays over what is opened next, but was not there before
      if (at && (v.kind === 'muscle' || v.kind === 'bone')) hooks.behind(at);
      if (v.kind === 'muscle') { const r = row(v.id)!, side = v.side ?? 'B'; hooks.openCard(r.parts.find(p => p.s === (side === 'B' ? 'L' : side)) ?? r.parts[0], side); }
      else if (v.kind === 'bone') { const p = bone(v.id)!; hooks.openCard(p, p.s === 'C' ? 'B' : p.s); }
      else {
        if (document.querySelector('#card')?.classList.contains('on')) hooks.closeCard();
        if (v.kind === 'session') hooks.session(v.b);
        else if (v.kind === 'movement') hooks.movement(byId.get(v.id)!);
        else if (v.kind === 'compare') hooks.compare(byId.get(v.id)!, byId.get(v.b!)!);
        else if (v.kind === 'nerve') hooks.nerve(v.id);
        else if (v.kind === 'level') hooks.level(v.id);
        else if (v.kind === 'learn') { hooks.selectTab('learn'); hooks.learn(v.id as LineId, v.step ?? 0); }
        else if (v.kind === 'line') hooks.line(v.id as LineId);
        else { const under = at?.under; hooks.home(at, focus, under ? () => { apply(under); } : null); }
      }
      if (at?.net) hooks.network(true);
      if (at) hooks.scroll(at);
    } finally { muted--; }
    return true;
  }

  /* ---- the URL: replaced, never pushed, so that there is one history. The path is given in full: the .NET pages have <base href="/">. ---- */
  const shows = () => trail.left?.under ?? trail.here; // a list that was gone to by hand has the figure of the view before it
  function address(v: View) {
    try { const hash = toHash(v); if (location.hash !== hash) history.replaceState(history.state, '', location.pathname + location.search + hash); }
    catch { /* a sandbox may refuse: the address stays as it was */ }
  }
  const named = (): View | null => { try { return fromHash(location.hash); } catch { return null; } };
  const drop = () => address(shows()); // the address named nothing: it says again what is shown
  const dropBad = () => { try { if (badHash(location.hash)) deadLink(); } catch { /* no address to read */ } };
  function deadLink() { drop(); if (api.V && !api.parts().length && !window.FAIL) dead = true; else hooks.deadLink(); }

  /* ---- Back and Forward ---- */
  const back = document.querySelector<HTMLButtonElement>('#h-back'), fwd = document.querySelector<HTMLButtonElement>('#h-fwd');
  function buttons() { // not `disabled`: that drops the keyboard focus
    back?.setAttribute('aria-disabled', String(!trail.canBack)); fwd?.setAttribute('aria-disabled', String(!trail.canForward));
  }
  function travel(d: -1 | 1, keyed = false) { // keyed: with a key on the button itself
    const at = document.activeElement as HTMLElement | null, from = trail.here, now: Where = { ...hooks.where(), pressed: trail.left?.pressed }, again = at === back || at === fwd;
    if (d < 0 || inFront(trail.here, now)) trail.leave(now); // Forward must not lose what is ahead
    let v: View | null; do v = d < 0 ? trail.back() : trail.forward(); while (v && !apply(v, trail.left, !again));
    if (!v) { buttons(); return; }
    pending = before = asking = null; address(shows()); buttons();
    api.announce(`${d < 0 ? 'Back' : 'Forward'}: ${v.kind === 'home' ? document.querySelector('[role=tab][aria-selected=true]')?.textContent ?? 'the start' : label(v)}`);
    if (d < 0 && !keyed && onCard(from) && !onCard(v) && toPressed(trail.left?.pressed)) return;
    if (at && again) at.focus({ preventScroll: true }); // to press it again: a second Enter goes on, it must not open the card anew
  }
  back?.addEventListener('click', e => travel(-1, !e.detail)); fwd?.addEventListener('click', e => travel(1, !e.detail));
  document.addEventListener('keydown', e => {
    const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (/Mac/.test(navigator.platform) && (e.target as Element | null)?.matches?.('input')) return; // there it moves by a word
    if (!d || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !(d < 0 ? trail.canBack : trail.canForward)) return; // nothing to go to: the browser's own
    e.preventDefault(); e.stopPropagation(); travel(d);
  }, true);
  for (const type of ['mousedown', 'mouseup'] as const) window.addEventListener(type, e => { // the side buttons of a mouse
    const d = e.button === 3 ? -1 : e.button === 4 ? 1 : 0;
    if (!d || !(d < 0 ? trail.canBack : trail.canForward)) return;
    e.preventDefault(); if (type === 'mouseup') travel(d);
  });
  window.addEventListener('hashchange', () => { // typed, or a bookmark of this page
    const v = named(); if (!v) dropBad(); else if (v.kind === 'session' && v.b || toHash(v) !== toHash(trail.here)) show(v);
  });
  buttons();

  function note(v: View) { if (before && !same(v, trail.here)) trail.leave(before); before = asking = null; trail.push(v); visit(kept, v); save(); address(v); buttons(); }
  function seen(v: View) { if (muted) return; pending = null; note(v); }
  function show(what: View) {
    const v = resolve(what); before = hooks.where();
    if (v && apply(v)) { pending = null; note(v.kind === 'session' ? { kind: v.kind, id: '' } : v); } // a link's list is taken once
    else if (api.parts().length || what.kind !== 'muscle' && what.kind !== 'bone') deadLink(); // without the model a muscle cannot be told from a wrong name
  }
  function loaded() { const v = pending; pending = null; if (v) show(v); else if (dead) hooks.deadLink(); dead = false; }

  return {
    before() { const p = trail.before; return !p ? null : p.v.kind !== 'home' ? label(p.v) ?? null : hooks.homeName(p.left); },
    back() { travel(-1); },
    seen,
    mute(f) { muted++; try { f(); } finally { muted--; } },
    closed() { trail.closed(); if (isNetwork(shows()) && !hooks.where().net) trail.push(HOME); address(shows()); buttons(); }, // it may have been taken off while the card was open
    netGone() { if (!muted && isNetwork(shows())) note(HOME); },
    star(v) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fav';
      const draw = () => { const on = isFav(kept, v); b.textContent = on ? '★ Favourite' : '☆ Favourite'; b.setAttribute('aria-pressed', String(on)); };
      b.addEventListener('click', () => { const on = toggleFav(kept, v); save(); draw(); api.announce(`${label(v)} ${on ? 'added to' : 'removed from'} favourites`); });
      if (starrable(v)) draw(); else b.hidden = true;
      return b;
    },
    mine() {
      const entry = (sub: string) => (view: View): Mine[] => { const text = label(view); return text ? [{ view, text, sub, run: () => show(view) }] : []; };
      return [...kept.favs.flatMap(entry('★ favourite')).slice(0, SHOWN_FAVS), ...kept.recent.filter(v => !isFav(kept, v)).flatMap(entry('recent')).slice(0, SHOWN_RECENT)];
    },
    start() { pending = named(); if (!pending) dropBad(); else if (!api.V || api.parts().length) loaded(); }, // without WebGL nothing is waited for
    loaded,
  };
}
