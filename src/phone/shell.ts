// The phone's bottom card: the dock (or the search field), the shoulder row (back pill, Front | Back, layers), the rest prompt and the card's swipes. Phone view only; every rule is scoped under .ph.
import { h, btn } from '../dom';
import { reduceMotion } from '../viewer';
import { sideways } from './camera';
import { muscleCard } from './cards/muscle';
import { gridCard, lineCard, stopsCard } from './cards/line';
import { nerveCard } from './cards/nerve';
import { searchCard } from './cards/search';
import { layersCard } from './cards/layers';
import type { CardView, Shell, ShellHooks, Tab } from './types';

const HOLD_MS = 500;           // a held dock tab adds its layer
const SWIPE_PX = 6;            // less than this is a tap
const EDGE_PX = 24;            // swipes never start this close to the bottom of the screen
const REST_H = 82, LINE_H = 240, STOPS_H = 522, SEARCH_H = 370; // card heights from DESIGN.md section 4; search: five results, the rest scroll
const MAX_SHARE = 0.66;        // a card never takes more than two thirds of the screen by itself; longer text scrolls inside
const GRAB_H = 24;             // the handle's row; its hit area reaches further down (phone-shell.css)
const TOP_ROOM = 150;          // dragged to the top, this much stays free for the shoulder row
const SNAP_PX = 24;            // let go this near the closed height and the card closes
const HANDLE = new Set<CardView['kind']>(['muscle', 'line', 'nerve', 'stops', 'layers']);
const TABS: [Tab | 'search', string][] = [['mus', 'Muscles'], ['fas', 'Fascia'], ['nerve', 'Nerves'], ['search', 'Search']];
const NAME: Partial<Record<CardView['kind'], string>> = { rest: 'Explore', grid: 'Fascial lines', stops: 'Stops of the line', search: 'Search results', layers: 'View options' };

const ICON = {
  sheets: '<svg width="22" height="22" viewBox="0 -0.9 24 24" fill="none" aria-hidden="true"><path d="M12 4 3.5 8.75 12 13.5l8.5-4.75L12 4Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 13.5 12 18.25l8.5-4.75" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  search: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.75" cy="10.75" r="6.75" stroke="currentColor" stroke-width="2"/><path d="m15.75 15.75 4.75 4.75" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chevron: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
/** Static icon strings only: never user text. */
const icon = (svg: string) => { const t = document.createElement('template'); t.innerHTML = svg; return t.content.firstElementChild!; };

export function createShell(root: HTMLElement, hooks: ShellHooks): Shell {
  const el = h('div', 'ph');
  let kind: CardView['kind'] = 'rest', cur = REST_H, last: CardView | null = null, grabDir: 'up' | 'down' = 'up';
  let tabNow: Tab = 'mus', addedNow: Tab[] = [], searching = false;
  // The height the person dragged or tapped the card to; null = the card's own. carry: it survives the change from a line to its stops and back.
  let own: number | null = null, carry = false;

  // Shoulder row: back pill left; layers button above Front | Back at right.
  const back = btn('ph-back', () => hooks.back(), icon(ICON.chevron), h('span', 'ph-back-name'));
  back.hidden = true;
  const layersBtn = btn('ph-layers', () => hooks.layers(), icon(ICON.sheets));
  layersBtn.setAttribute('aria-label', 'Layers and depth');
  const seg = (side: 'front' | 'back', label: string) => btn('ph-seg', () => hooks.face(side), label);
  const sides = { front: seg('front', 'Front'), back: seg('back', 'Back') };
  const face = h('div', 'ph-face', sides.front, sides.back);
  face.setAttribute('role', 'group'); face.setAttribute('aria-label', 'Side of the body shown');
  const shoulder = h('div', 'ph-shoulder', back, h('div', 'ph-right', layersBtn, face));
  const prompt = h('p', 'ph-prompt', 'Tap a muscle to see what it connects to.');

  // Figure grid of the Fascia state: it sits over the stage, above the card.
  const over = h('div', 'ph-over');

  // Card: handle, body (the card module's children), footer (dock or search row).
  // a press on the handle is not a drag: a scrolled list of stops is put back to its top first, so the handle always closes it (controller: fascia swipe)
  let dragged = false; // the click that follows a drag of the handle is not a tap
  const grab = btn('ph-grab', () => { if (dragged) { dragged = false; return; } tapGrab(); }, h('span', 'ph-grab-bar'));
  grab.hidden = true;
  const body = h('div', 'ph-body');
  const tabs = {} as Record<Tab | 'search', HTMLButtonElement>;
  const dock = h('nav', 'ph-dock');
  dock.setAttribute('aria-label', 'Layers');
  for (const [t, label] of TABS) {
    const b = t === 'search' ? btn('ph-tab ph-tab-search', () => hooks.tab('search'), icon(ICON.search)) : tabBtn(t, label);
    if (t === 'search') b.setAttribute('aria-label', label);
    if (t !== 'search') b.append(h('i', 'ph-dot')); // small black dot: this layer is added
    tabs[t] = b; dock.append(b);
  }
  const q = h('input', 'ph-q');
  q.type = 'search'; q.autocomplete = 'off'; q.spellcheck = false; q.setAttribute('aria-label', 'Search muscles, lines and nerves');
  q.addEventListener('input', () => hooks.query(q.value));
  q.addEventListener('keydown', e => { if (e.key === 'Escape') hooks.closeSearch(); });
  const closeX = btn('ph-x', () => hooks.closeSearch(), icon(ICON.close));
  closeX.setAttribute('aria-label', 'Close search');
  const srow = h('div', 'ph-srow', h('div', 'ph-qbox', icon(ICON.search), q), closeX);
  const foot = h('div', 'ph-foot', dock);
  const card = h('section', 'ph-card', grab, body, foot);
  card.setAttribute('aria-label', NAME.rest!);
  card.tabIndex = -1; // a focus that was in the card moves here when its content is replaced
  // Card changes are announced politely; the text is the card's name (the same as its aria-label).
  const live = h('div', 'ph-live'); live.setAttribute('aria-live', 'polite');
  let said = '';

  el.append(over, shoulder, prompt, card, live);
  root.append(el);

  function tabBtn(t: Tab, label: string) {
    let timer = 0, held = false;
    const b = btn('ph-tab', () => { if (held) { held = false; return; } hooks.tab(t); }, label);
    b.addEventListener('pointerdown', () => { held = false; clearTimeout(timer); timer = window.setTimeout(() => { held = true; hooks.hold(t); }, HOLD_MS); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => clearTimeout(timer));
    b.addEventListener('contextmenu', e => e.preventDefault());
    return b;
  }

  function paintDock() {
    for (const t of Object.keys(tabs) as (Tab | 'search')[]) {
      const on = t === 'search' ? searching : !searching && t === tabNow;
      if (on) tabs[t].setAttribute('aria-current', 'page'); else tabs[t].removeAttribute('aria-current');
      const d = tabs[t].querySelector<HTMLElement>('.ph-dot');
      const added = t !== 'search' && addedNow.includes(t as Tab);
      if (d) d.hidden = !added;
      if (t !== 'search') tabs[t].setAttribute('aria-description', added ? 'Layer added' : ''); // the black dot, said aloud
    }
  }
  /** reduceMotion is read when it is needed: it can change at run time (the Smooth motion button). */
  const still = () => el.classList.toggle('ph-still', reduceMotion);

  const inset = () => Math.max(0, parseFloat(getComputedStyle(foot).paddingBottom) - 20); // env(safe-area-inset-bottom)
  const setH = (px: number) => { cur = px; el.style.setProperty('--ph-h', px + 'px'); };
  const side = () => sideways(); // landscape phone: the card is at the right, full height (phone-shell.css)
  /** The height the card wants for what is in it: measured with the height released, then put back so the next change animates from here. */
  function natural(): number {
    card.style.height = 'auto'; body.style.flex = 'none';
    const more = body.querySelector<HTMLElement>('.ph-m-more'); // a muscle's extras (the app's own blocks) scroll below the card's content: they do not set its height
    const n = (grab.hidden ? 0 : GRAB_H) + body.offsetHeight - (more ? more.offsetHeight + parseFloat(getComputedStyle(more).marginTop) : 0) + foot.offsetHeight;
    body.style.flex = ''; card.style.height = ''; void card.offsetHeight;
    return n;
  }
  function fit() {
    still();
    const max = Math.floor(el.clientHeight * MAX_SHARE); // the stage, not the window: the card is 10 px from its bottom
    let want: number;
    switch (kind) {
      case 'rest': case 'grid': want = REST_H; break;
      case 'line': case 'nerve': want = LINE_H; break; // the nerve's facts scroll inside the card
      case 'stops': want = STOPS_H; break;
      case 'search': want = Math.min(SEARCH_H, natural()); break; // as tall as its results, at most 370; the list scrolls inside (ph-body)
      default: want = natural();
    }
    if (own != null && HANDLE.has(kind) && !side()) setH(clamp(own));
    else setH(Math.max(REST_H, Math.min(max, want)));
    paintGrab();
    body.style.touchAction = body.scrollHeight > body.clientHeight + 1 ? 'pan-y' : 'none'; // a scrolling body keeps vertical drags
  }
  /** Closed: the handle, the card's name and the dock. */
  function closedH(): number {
    const t = body.querySelector<HTMLElement>('h1,h2'); body.scrollTop = 0;
    return GRAB_H + (t ? t.getBoundingClientRect().bottom - body.getBoundingClientRect().top + 8 : 0) + foot.offsetHeight - inset();
  }
  const clamp = (px: number) => Math.max(closedH(), Math.min(el.clientHeight - TOP_ROOM, px));
  const isClosed = () => !grab.hidden && !side() && cur <= closedH() + 1;
  function paintGrab() {
    const closed = isClosed();
    card.toggleAttribute('data-closed', closed); // nothing scrolls in a closed card
    grab.setAttribute('aria-label', closed ? 'Show more' : kind === 'layers' ? 'Close' : kind === 'line' ? 'Show the stops' : 'Show less');
  }
  /** A scrolled list of stops is put back to its top first: only there does a swipe down close it, and the handle always should. */
  const topOfList = () => card.querySelector<HTMLElement>('.ph-line-scroll')?.scrollTo({ top: 0, behavior: 'instant' });
  /** One tap: a closed card opens; an open one closes. A line's card opens its stops instead, and the stops and layers cards go back. */
  function tapGrab() {
    const closed = isClosed();
    topOfList();
    if (!closed && (kind === 'line' || kind === 'stops' || kind === 'layers' || side())) { own = null; hooks.swipe(grabDir); return; }
    own = closed ? null : closedH();
    fit(); hooks.resized();
  }
  // Dragging the handle: the card follows the finger and stays where it is let go.
  let dg: { y: number; h: number; id: number } | null = null;
  grab.addEventListener('pointerdown', e => {
    if (e.button !== 0 || side()) return;
    dragged = false; dg = { y: e.clientY, h: cur, id: e.pointerId }; grab.setPointerCapture(e.pointerId);
  });
  grab.addEventListener('pointermove', e => {
    if (!dg || e.pointerId !== dg.id) return;
    if (!dragged && Math.abs(e.clientY - dg.y) < SWIPE_PX) return;
    dragged = true; el.classList.add('ph-drag'); card.removeAttribute('data-closed');
    setH(clamp(dg.h + dg.y - e.clientY));
  });
  const endDrag = (e: PointerEvent) => {
    if (!dg || e.pointerId !== dg.id) return;
    dg = null; el.classList.remove('ph-drag');
    if (!dragged) return;
    const low = closedH();
    own = cur <= low + SNAP_PX ? low : cur;
    if (kind === 'line' && own > LINE_H + 30) { carry = true; hooks.swipe('up'); return; }     // pulled up from a line: its stops, at that height
    if (kind === 'stops' && own < LINE_H + 30) { carry = own < LINE_H - 30; if (!carry) own = null; topOfList(); hooks.swipe('down'); return; }
    fit(); hooks.resized();
  };
  grab.addEventListener('pointerup', endDrag);
  grab.addEventListener('pointercancel', endDrag);
  const onResize = () => { if (last) fit(); };
  window.addEventListener('resize', onResize);

  // Swipes on the card: 6 px decides, the bottom screen edge belongs to the phone.
  let g: { x: number; y: number; id: number; moved: boolean; ex: number; ey: number } | null = null;
  card.addEventListener('pointerdown', e => {
    if (e.button !== 0 || (e.target as Element).closest('input,textarea') || grab.contains(e.target as Node)) return; // the handle drags the card itself
    if (innerHeight - e.clientY < EDGE_PX) return;
    g = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, ex: e.clientX, ey: e.clientY };
  });
  card.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    g.ex = e.clientX; g.ey = e.clientY;
    if (Math.hypot(g.ex - g.x, g.ey - g.y) >= SWIPE_PX) g.moved = true;
  });
  const endSwipe = (e: PointerEvent) => {
    if (!g || e.pointerId !== g.id) return;
    const d = g; g = null; if (!d.moved) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    hooks.swipe(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down'));
  };
  card.addEventListener('pointerup', endSwipe);
  card.addEventListener('pointercancel', () => { g = null; });

  function show(view: CardView) {
    const prev = kind; kind = view.kind; last = view;
    if (prev !== kind && !carry) own = null; // another sort of card starts at its own height
    carry = false;
    const hadFocus = card.contains(document.activeElement);
    searching = view.kind === 'search';
    shoulder.hidden = searching;
    prompt.hidden = view.kind !== 'rest';
    const footNow = searching ? srow : dock;
    if (foot.firstElementChild !== footNow) foot.replaceChildren(footNow); // the dock keeps its node, so its focus stays
    grab.hidden = !HANDLE.has(view.kind);
    grabDir = view.kind === 'stops' || view.kind === 'layers' ? 'down' : 'up';
    card.setAttribute('aria-label', view.kind === 'page' ? view.title : view.kind === 'line' || view.kind === 'nerve' || view.kind === 'muscle' ? view.name : NAME[view.kind] ?? 'Explore');
    paintDock();
    if (card.getAttribute('aria-label') !== said) { said = card.getAttribute('aria-label')!; live.textContent = prev === view.kind && live.textContent === said ? '' : said; }

    card.dataset.kind = view.kind;
    over.replaceChildren();
    let kids: Node[] = [];
    switch (view.kind) {
      case 'rest': break;
      case 'grid': over.append(gridCard(view)); break;
      case 'muscle': kids = muscleCard(view); break;
      case 'line': kids = lineCard(view); break;
      case 'stops': kids = stopsCard(view); break;
      case 'nerve': kids = nerveCard(view); break;
      case 'search': kids = searchCard(view); break;
      case 'layers': kids = layersCard(view); break;
      case 'page': kids = [h('h2', 'ph-name ph-page-title', view.title), h('div', 'ph-page', view.body)]; break;
    }
    body.replaceChildren(...kids);
    if (view.kind === 'search') {
      if (document.activeElement !== q && q.value !== view.query) q.value = view.query;
      if (prev !== 'search') q.focus({ preventScroll: true });
    }
    // a button that was focused in the card was just removed: the focus goes to the card's name, not to nothing
    if (hadFocus && !card.contains(document.activeElement) && !searching) { const t = body.querySelector<HTMLElement>('h1,h2') ?? card; t.tabIndex = -1; t.focus({ preventScroll: true }); }
    fit();
  }

  function tab(t: Tab, added: Tab[]) { tabNow = t; addedNow = added; paintDock(); }

  return {
    show,
    dock: tab,
    back(label) {
      back.hidden = label === null;
      if (label !== null) { back.querySelector('.ph-back-name')!.textContent = label; back.setAttribute('aria-label', 'Back to ' + label); }
    },
    facing(side) {
      sides.front.setAttribute('aria-pressed', String(side === 'front'));
      sides.back.setAttribute('aria-pressed', String(side === 'back'));
    },
    layersOn(custom) { layersBtn.classList.toggle('on', custom); },
    height() { return side() ? 0 : Math.round(cur + 10 + inset()); }, // from the bottom of the screen to the top of the card, safe area included; sideways the card covers no bottom
    destroy() { window.removeEventListener('resize', onResize); el.remove(); },
  };
}
